import mongoose from 'mongoose';
import { LabTrackAssignment } from '../models/LabTrack';
import User from '../models/User';
import Batch from '../models/Batch';
import DailyChallenge from '../models/DailyChallenge';
import CommunicationAttempt from '../models/CommunicationAttempt';
import LabReminder from '../models/LabReminder';
import { createNotifications } from '../notifications/notificationService';
import { EmailService } from './emailService';
import { CODEBEGUN_LOGO_URL, appBase, escapeHtml } from './assessmentEmailTemplate';
import { ymdIn, learningDates, questionsPerDay, questionsDoneByDate } from './labTrackService';

/**
 * One lab day, by name: who finished that day's questions and who did not, per batch, with a bulk
 * reminder for the ones who did not.
 *
 * The Progress tab's date-range report counts days; this answers "who has not done today's lab yet?"
 * and lets staff nudge exactly those people (in-app notification + email), or copy their names into
 * a WhatsApp group.
 *
 * A reminder is only sent for TODAY and only while the day's window is open: a past day's questions
 * cannot be done any more, so reminding about them would only confuse. Only students who are still
 * not complete at the moment of sending are messaged, whatever the screen sent.
 */

export type Lab = 'thinking' | 'communication';
const IST = 'Asia/Kolkata';
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const fullName = (s: any) => `${s.firstName || ''} ${s.lastName || ''}`.trim() || s.email;
const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
export const REMIND_AGAIN_MINUTES = 60;

/** HH:MM now in a time zone. */
export function hhmmIn(date: Date, tz = IST): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const h = parts.find((p) => p.type === 'hour')?.value || '00';
  const m = parts.find((p) => p.type === 'minute')?.value || '00';
  return `${h === '24' ? '00' : h}:${m}`;
}

/** "9:00 pm" from "21:00". */
export function clock12(hhmm: string): string {
  const [h, m] = String(hhmm || '').split(':').map((n) => parseInt(n, 10));
  if (!Number.isFinite(h)) return hhmm;
  const ap = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(Number.isFinite(m) ? m : 0).padStart(2, '0')} ${ap}`;
}

/** When each student finished a day's questions: the time of their last answer that day. */
async function finishTimesOn(lab: Lab, ids: any[], date: string): Promise<Map<string, Date>> {
  if (!ids.length) return new Map();
  const rows: any[] = lab === 'thinking'
    ? await DailyChallenge.aggregate([
      { $match: { studentId: { $in: ids }, date, status: { $in: ['submitted', 'solved'] } } },
      { $group: { _id: '$studentId', at: { $max: { $ifNull: ['$submittedAt', '$updatedAt'] } } } },
    ])
    : await CommunicationAttempt.aggregate([
      { $match: { studentId: { $in: ids }, status: 'completed', kind: { $ne: 'coach' }, practiceDate: date } },
      { $group: { _id: '$studentId', at: { $max: { $ifNull: ['$submittedAt', '$updatedAt'] } } } },
    ]);
  return new Map(rows.map((r) => [String(r._id), r.at]));
}

/** Last time each student did any work in this lab (all time). */
async function lastActivityOf(lab: Lab, ids: any[]): Promise<Map<string, Date>> {
  if (!ids.length) return new Map();
  const rows: any[] = lab === 'thinking'
    ? await DailyChallenge.aggregate([
      { $match: { studentId: { $in: ids }, status: { $in: ['submitted', 'solved'] } } },
      { $group: { _id: '$studentId', at: { $max: '$updatedAt' } } },
    ])
    : await CommunicationAttempt.aggregate([
      { $match: { studentId: { $in: ids }, status: 'completed', kind: { $ne: 'coach' } } },
      { $group: { _id: '$studentId', at: { $max: '$createdAt' } } },
    ]);
  return new Map(rows.map((r) => [String(r._id), r.at]));
}

export interface DayBatch {
  batchId: string; batchName: string; trackName: string;
  /** Whether this batch has a lab on that date at all (working day, not a holiday, its cadence). */
  labDay: boolean; dayIndex: number | null; questions: number;
  window: { start: string; end: string; tz: string };
  /** Only for today: before the window opens, while it is open, or after it has closed. */
  phase: 'past' | 'before' | 'open' | 'closed';
  students: number; completed: number;
}
export interface DayStudent {
  _id: string; name: string; email: string; batchId: string; batchName: string;
  done: number; total: number; finishedAt: Date | null; lastActivity: Date | null;
  /** When this student was last reminded about this lab day, if they were. */
  remindedAt: Date | null;
}

export async function buildDayReport(input: { tenantId: string; lab: Lab; batchId: string; date?: string; now?: Date }) {
  const now = input.now || new Date();
  const all = input.batchId === 'all';
  if (!all && !mongoose.Types.ObjectId.isValid(input.batchId)) throw Object.assign(new Error('batchId is required'), { status: 400 });
  const todayIst = ymdIn(now, IST);
  let date = YMD.test(String(input.date || '')) ? String(input.date) : todayIst;
  if (date > todayIst) date = todayIst;

  const assignments: any[] = await LabTrackAssignment.find({
    tenantId: input.tenantId, lab: input.lab, status: 'active', ...(all ? {} : { batchId: oid(input.batchId) }),
  }).populate('trackId', 'name').lean();
  if (!assignments.length) return { assigned: false, date, isToday: date === todayIst, batches: [], completed: [], notCompleted: [], reminders: [] };

  const batchNames = new Map((await Batch.find({ _id: { $in: assignments.map((a) => a.batchId) } }).select('name').lean())
    .map((b: any) => [String(b._id), b.name]));
  // Students match on batch, the same as the range report (tenantId is stored inconsistently on users).
  const students: any[] = await User.find({ batchId: { $in: assignments.map((a) => a.batchId) }, role: 'STUDENT', isActive: true })
    .select('firstName lastName email batchId').lean();
  const ids = students.map((s) => s._id);
  const [doneMap, finished, last, reminders] = await Promise.all([
    questionsDoneByDate(input.lab, ids, date, date),
    finishTimesOn(input.lab, ids, date),
    lastActivityOf(input.lab, ids),
    LabReminder.find({ tenantId: input.tenantId, lab: input.lab, date }).sort({ createdAt: -1 }).lean(),
  ]);
  const remindedAt = new Map<string, Date>();
  for (const r of reminders as any[]) for (const s of r.studentIds || []) if (!remindedAt.has(String(s))) remindedAt.set(String(s), r.createdAt);

  const batches: DayBatch[] = [];
  const completed: DayStudent[] = [];
  const notCompleted: DayStudent[] = [];
  for (const a of assignments) {
    const tz = a.window?.tz || IST;
    const win = { start: a.window?.startTime || '07:00', end: a.window?.endTime || '23:59', tz };
    const day = learningDates(a, new Date(`${date}T12:00:00Z`)).find((d) => d.date === date) || null;
    const perDay = day ? await questionsPerDay(a.trackId?._id || a.trackId) : new Map();
    const total = day ? Math.max(1, perDay.get(day.dayIndex) || 1) : 0;
    const isTodayHere = date === ymdIn(now, tz);
    const t = hhmmIn(now, tz);
    const phase: DayBatch['phase'] = !isTodayHere ? 'past' : t < win.start ? 'before' : t > win.end ? 'closed' : 'open';
    const mine = students.filter((s) => String(s.batchId) === String(a.batchId));
    const batchName = batchNames.get(String(a.batchId)) || '';
    let doneHere = 0;
    if (day) {
      for (const s of mine) {
        const sid = String(s._id);
        const n = Math.min(doneMap.get(sid)?.get(date) || 0, total);
        const row: DayStudent = {
          _id: sid, name: fullName(s), email: s.email, batchId: String(a.batchId), batchName,
          done: n, total, finishedAt: n >= total ? (finished.get(sid) || null) : null,
          lastActivity: last.get(sid) || null, remindedAt: remindedAt.get(sid) || null,
        };
        if (n >= total) { completed.push(row); doneHere++; } else notCompleted.push(row);
      }
    }
    batches.push({
      batchId: String(a.batchId), batchName, trackName: a.trackId?.name || '',
      labDay: !!day, dayIndex: day?.dayIndex ?? null, questions: total, window: win, phase,
      students: day ? mine.length : 0, completed: doneHere,
    });
  }
  completed.sort((x, y) => (x.finishedAt ? +new Date(x.finishedAt) : Infinity) - (y.finishedAt ? +new Date(y.finishedAt) : Infinity) || x.name.localeCompare(y.name));
  notCompleted.sort((x, y) => x.batchName.localeCompare(y.batchName) || x.name.localeCompare(y.name));
  batches.sort((x, y) => x.batchName.localeCompare(y.batchName));

  return {
    assigned: true, date, isToday: date === todayIst, batches, completed, notCompleted,
    reminders: (reminders as any[]).map((r) => ({
      _id: String(r._id), at: r.createdAt, by: r.sentByName, count: (r.studentIds || []).length,
      emailTotal: r.emailTotal, emailSent: r.emailSent, emailFailed: r.emailFailed, emailDone: r.emailDone,
    })),
  };
}

const LAB_NAME: Record<Lab, string> = { thinking: 'Thinking Lab', communication: 'Communication Lab' };
const LAB_PATH: Record<Lab, string> = { thinking: '/thinking-lab', communication: '/ai-communication-lab' };

export const defaultReminderMessage = (lab: Lab) =>
  `Hi {name}, today's ${LAB_NAME[lab]} is still waiting for you. Please finish it before it closes at {closes}.`;

/** The message for one student: {name}, {lab} and {closes} filled in. */
export function fillMessage(template: string, v: { name: string; lab: Lab; closes: string }): string {
  const first = String(v.name || '').trim().split(/\s+/)[0] || 'there';
  return template.replace(/\{name\}/gi, first).replace(/\{lab\}/gi, LAB_NAME[v.lab]).replace(/\{closes\}/gi, v.closes);
}

function reminderEmail(lab: Lab, text: string) {
  const link = `${appBase()}${LAB_PATH[lab]}`;
  const subject = `Reminder: today's ${LAB_NAME[lab]} is not finished yet`;
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#F4F8FC;font-family:Arial,Helvetica,sans-serif;color:#102A4F">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F8FC;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #DCE5EF">
<tr><td style="background:#051D64;padding:18px 24px"><img src="${CODEBEGUN_LOGO_URL}" alt="CodeBegun" height="28" style="display:block"></td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 12px;font-size:20px;color:#051D64">${escapeHtml(LAB_NAME[lab])} reminder</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6">${escapeHtml(text)}</p>
<a href="${link}" style="display:inline-block;background:#359AAD;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px">Open today's lab</a>
</td></tr></table></td></tr></table></body></html>`;
  return { subject, html, text: `${text}\n\nOpen today's lab: ${link}` };
}

export class ReminderError extends Error {
  constructor(message: string, public status = 400, public extra?: any) { super(message); }
}

/**
 * Remind the chosen students about TODAY's lab. Returns at once: in-app notifications are written
 * before it returns, emails go out afterwards (paced by the mail service) and their count is kept
 * on the reminder record.
 */
export async function sendLabReminder(input: {
  tenantId: string; lab: Lab; batchId: string; studentIds: string[]; message?: string; force?: boolean;
  sentBy: string; sentByName: string; now?: Date; emailService?: Pick<EmailService, 'sendGenericEmail'>;
}) {
  const now = input.now || new Date();
  const report = await buildDayReport({ tenantId: input.tenantId, lab: input.lab, batchId: input.batchId, now });
  if (!report.assigned) throw new ReminderError('No track is attached, so there is nothing to remind about.');
  const wanted = new Set((input.studentIds || []).map(String));
  if (!wanted.size) throw new ReminderError('Choose at least one student.');

  const batchById = new Map(report.batches.map((b) => [b.batchId, b]));
  const open = report.notCompleted.filter((s) => wanted.has(s._id) && batchById.get(s.batchId)?.phase === 'open');
  const closed = report.notCompleted.filter((s) => wanted.has(s._id) && batchById.get(s.batchId)?.phase !== 'open');
  if (!open.length) {
    const why = closed.length
      ? (batchById.get(closed[0].batchId)?.phase === 'before' ? "today's lab has not opened yet" : "today's lab has closed")
      : 'everyone chosen has already finished today\'s lab';
    throw new ReminderError(`No reminder sent: ${why}.`);
  }
  const recent = open.filter((s) => s.remindedAt && +now - +new Date(s.remindedAt) < REMIND_AGAIN_MINUTES * 60_000);
  if (recent.length && !input.force) {
    throw new ReminderError(`${recent.length} of them were reminded less than an hour ago.`, 409, { recent: recent.length });
  }

  const template = String(input.message || '').trim().slice(0, 600) || defaultReminderMessage(input.lab);
  const closesOf = (s: DayStudent) => clock12(batchById.get(s.batchId)!.window.end);
  const doc: any = await LabReminder.create({
    tenantId: input.tenantId, lab: input.lab, date: report.date,
    batchIds: [...new Set(open.map((s) => s.batchId))].map(oid),
    studentIds: open.map((s) => oid(s._id)), message: template,
    sentBy: mongoose.Types.ObjectId.isValid(input.sentBy) ? oid(input.sentBy) : undefined, sentByName: input.sentByName,
    inApp: 0, emailTotal: open.filter((s) => s.email).length,
  });

  // In-app: one notification each, with the student's own name and their batch's closing time.
  let inApp = 0;
  for (const s of open) {
    try {
      await createNotifications(input.tenantId, [s._id], 'general', `${LAB_NAME[input.lab]} reminder`,
        fillMessage(template, { name: s.name, lab: input.lab, closes: closesOf(s) }), LAB_PATH[input.lab]);
      inApp++;
    } catch { /* one bad row does not stop the rest */ }
  }
  await LabReminder.updateOne({ _id: doc._id }, { $set: { inApp } });

  // Email: afterwards, so the screen does not wait on the mail service.
  const mailer = input.emailService || new EmailService(input.tenantId);
  const withEmail = open.filter((s) => s.email);
  void (async () => {
    let sent = 0; let failed = 0;
    for (const s of withEmail) {
      const e = reminderEmail(input.lab, fillMessage(template, { name: s.name, lab: input.lab, closes: closesOf(s) }));
      try { (await mailer.sendGenericEmail(s.email, e.subject, e.html, e.text)) ? sent++ : failed++; } catch { failed++; }
      if ((sent + failed) % 10 === 0) await LabReminder.updateOne({ _id: doc._id }, { $set: { emailSent: sent, emailFailed: failed } }).catch(() => undefined);
    }
    await LabReminder.updateOne({ _id: doc._id }, { $set: { emailSent: sent, emailFailed: failed, emailDone: true } }).catch(() => undefined);
  })();

  return {
    reminderId: String(doc._id), reminded: open.length, inApp, emailing: withEmail.length,
    skipped: { notOpen: closed.length, alreadyDone: [...wanted].filter((id) => report.completed.some((c) => c._id === id)).length },
  };
}
