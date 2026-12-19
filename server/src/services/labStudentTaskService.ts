/**
 * Lab tasks given to chosen students (2026-12-19). See models/LabStudentTask.
 *
 *  - personalItemsFor: a student's tasks for a day, as extra items for the lab's "today".
 *  - giveTask / cancelTask / removeStudent: what staff do on Daily Lab Tracks → Student tasks.
 *  - progressFor: who did it, who is still to, who missed it.
 *  - givenInRange: the weekly / custom report's "tasks given to you".
 */
import mongoose from 'mongoose';
import LabStudentTask, { LabKind } from '../models/LabStudentTask';
import User from '../models/User';
import CommunicationChallenge from '../models/CommunicationChallenge';
import CommunicationAttempt from '../models/CommunicationAttempt';
import ThinkingQuestion from '../models/ThinkingQuestion';
import DailyChallenge from '../models/DailyChallenge';
import { createNotifications } from '../notifications/notificationService';
import { EmailService } from './emailService';
import { CODEBEGUN_LOGO_URL, appBase, escapeHtml } from './assessmentEmailTemplate';

export const MAX_TASK_STUDENTS = 500;
/** How far ahead a task can be given. */
export const MAX_DAYS_AHEAD = 60;
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const THINKING_DONE = ['submitted', 'solved'];

export const LAB_PATH: Record<LabKind, string> = { communication: '/ai-communication-lab', thinking: '/thinking-lab' };
export const LAB_NAME: Record<LabKind, string> = { communication: 'Communication Lab', thinking: 'Thinking Lab' };

export class TaskError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/** Today and the time now in IST, as the labs use them. */
export const istNow = () => {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  return {
    date: `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}-${String(ist.getUTCDate()).padStart(2, '0')}`,
    hm: `${String(ist.getUTCHours()).padStart(2, '0')}:${String(ist.getUTCMinutes()).padStart(2, '0')}`,
  };
};
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Same rule as the labs: open, not open yet, or over. Null = no window (open all day). */
export function windowOf(t: { date: string; startTime?: string | null; endTime?: string | null }, now = istNow()): 'upcoming' | 'open' | 'closed' | null {
  if (t.date > now.date) return 'upcoming';
  if (t.date < now.date) return 'closed';
  if (!t.startTime && !t.endTime) return null;
  if (t.startTime && now.hm < t.startTime) return 'upcoming';
  if (t.endTime && now.hm > t.endTime) return 'closed';
  return 'open';
}

export interface PersonalItem {
  contentId: mongoose.Types.ObjectId;
  contentKind: 'challenge' | 'question';
  personalTaskId: string;
  givenBy: string;
  note: string;
  date: string;
  startTime?: string;
  endTime?: string;
}

/** A student's active tasks for the day, oldest given first, one per question. */
export async function personalItemsFor(tenantId: string, studentId: string, lab: LabKind, date: string): Promise<PersonalItem[]> {
  if (!mongoose.isValidObjectId(studentId)) return [];
  const rows: any[] = await LabStudentTask.find({
    tenantId: String(tenantId), lab, date, status: 'active', studentIds: new mongoose.Types.ObjectId(studentId),
  }).sort({ createdAt: 1 }).lean();
  const seen = new Set<string>();
  const out: PersonalItem[] = [];
  for (const r of rows) {
    const k = String(r.contentId);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({
      contentId: r.contentId, contentKind: r.contentKind, personalTaskId: String(r._id),
      givenBy: r.createdByName || 'your trainer', note: r.note || '', date: r.date,
      startTime: r.startTime || undefined, endTime: r.endTime || undefined,
    });
  }
  return out;
}

/** Any task today or later — keeps the lab in the student's sidebar when the batch has none. */
export async function hasUpcomingTask(tenantId: string, studentId: string, lab: LabKind): Promise<boolean> {
  if (!mongoose.isValidObjectId(studentId)) return false;
  return !!(await LabStudentTask.exists({
    tenantId: String(tenantId), lab, status: 'active', date: { $gte: istNow().date }, studentIds: new mongoose.Types.ObjectId(studentId),
  }));
}

/** The question behind a task, checked against the lab: a live challenge, or a published bank question. */
async function contentFor(tenantId: string, lab: LabKind, contentId: string): Promise<{ title: string; kind: 'challenge' | 'question' }> {
  if (!mongoose.isValidObjectId(contentId)) throw new TaskError('Pick a question.');
  if (lab === 'communication') {
    const c: any = await CommunicationChallenge.findOne({ _id: contentId, tenantId, active: true, isCoach: { $ne: true }, pendingReview: { $ne: true } }).select('title').lean();
    if (!c) throw new TaskError('That challenge is not live in your Communication Lab.', 404);
    return { title: c.title, kind: 'challenge' };
  }
  const q: any = await ThinkingQuestion.findOne({ _id: contentId, status: 'PUBLISHED' }).select('title').lean();
  if (!q) throw new TaskError('That question is not in the published Thinking Lab bank.', 404);
  return { title: q.title, kind: 'question' };
}

export interface GiveInput {
  lab: string; contentId: string; date: string; startTime?: string; endTime?: string;
  studentIds: string[]; note?: string; email?: boolean;
}

/** Validates, saves, and tells the students (bell always; email when asked). */
export async function giveTask(tenantId: string, by: { id?: string; name?: string }, b: GiveInput, mailer?: Pick<EmailService, 'sendGenericEmail'>) {
  const lab = b.lab as LabKind;
  if (lab !== 'communication' && lab !== 'thinking') throw new TaskError('lab must be communication or thinking.');
  const now = istNow();
  if (!YMD.test(String(b.date || '')) || isNaN(Date.parse(`${b.date}T00:00:00Z`))) throw new TaskError('Pick the day it opens.');
  if (b.date < now.date) throw new TaskError('The day has already passed. Pick today or a later day.');
  if (b.date > addDays(now.date, MAX_DAYS_AHEAD)) throw new TaskError(`Pick a day within the next ${MAX_DAYS_AHEAD} days.`);
  const startTime = b.startTime ? String(b.startTime) : undefined;
  const endTime = b.endTime ? String(b.endTime) : undefined;
  if ((startTime && !HM.test(startTime)) || (endTime && !HM.test(endTime))) throw new TaskError('Times must be HH:MM.');
  if (startTime && endTime && endTime <= startTime) throw new TaskError('The end time must be after the start time.');
  if (b.date === now.date && endTime && endTime <= now.hm) throw new TaskError('That time has already passed today.');
  const note = String(b.note || '').trim().slice(0, 300);

  const asked = [...new Set((Array.isArray(b.studentIds) ? b.studentIds : []).map(String).filter((x) => mongoose.isValidObjectId(x)))];
  if (!asked.length) throw new TaskError('Pick at least one student.');
  if (asked.length > MAX_TASK_STUDENTS) throw new TaskError(`Up to ${MAX_TASK_STUDENTS} students at a time.`);
  // LMS students of this institute only: active, with a batch (a CareerPilot member has none).
  const students: any[] = await User.find({
    _id: { $in: asked }, tenantId, role: 'STUDENT', isActive: true, batchId: { $ne: null },
  }).select('_id firstName email').lean();
  if (!students.length) throw new TaskError('None of the chosen people are active students of a batch here.');

  const content = await contentFor(tenantId, lab, b.contentId);
  const task: any = await LabStudentTask.create({
    tenantId: String(tenantId), lab, contentId: b.contentId, contentKind: content.kind, title: content.title,
    date: b.date, startTime, endTime, studentIds: students.map((s) => s._id), note: note || undefined,
    emailed: !!b.email, createdBy: by.id && mongoose.isValidObjectId(by.id) ? by.id : undefined, createdByName: by.name || undefined,
  });

  const when = whenText(task);
  createNotifications(String(tenantId), students.map((s) => String(s._id)), 'general',
    `New ${LAB_NAME[lab]} task for you`,
    `${content.title} — ${when}${note ? `. ${note}` : ''}`,
    LAB_PATH[lab],
  ).catch(() => undefined);

  let emailed = 0;
  if (b.email) {
    const m = mailer || new EmailService(String(tenantId));
    for (const s of students) {
      if (!s.email) continue;
      const ok = await m.sendGenericEmail(s.email, `A ${LAB_NAME[lab]} task for you — CodeBegun`, taskEmailHtml(task, s.firstName, by.name), taskEmailText(task, s.firstName, by.name)).catch(() => false);
      if (ok) emailed++;
    }
  }
  return { task, given: students.length, skipped: asked.length - students.length, emailed };
}

const fmtDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export const whenText = (t: { date: string; startTime?: string; endTime?: string }) => {
  const day = t.date === istNow().date ? 'today' : fmtDay(t.date);
  if (t.startTime && t.endTime) return `${day}, ${t.startTime}–${t.endTime} IST`;
  if (t.startTime) return `${day}, from ${t.startTime} IST`;
  if (t.endTime) return `${day}, until ${t.endTime} IST`;
  return day;
};

function taskEmailHtml(t: any, firstName: string, byName?: string) {
  const link = `${appBase()}${LAB_PATH[t.lab as LabKind]}`;
  return `<!DOCTYPE html><html><body style="margin:0;background:#F4F8FC;font-family:Arial,Helvetica,sans-serif;color:#33475B;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F8FC;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;border:1px solid #E2EAF2;">
<tr><td style="background:#051D64;border-radius:14px 14px 0 0;padding:18px 24px;"><img src="${CODEBEGUN_LOGO_URL}" alt="CodeBegun" height="28" style="display:block;height:28px;"></td></tr>
<tr><td style="padding:24px;">
<div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;font-weight:700;color:#359AAD;">${LAB_NAME[t.lab as LabKind]}</div>
<div style="font-size:20px;line-height:27px;font-weight:800;color:#051D64;margin-top:6px;">A task for you, ${escapeHtml(firstName || 'there')}</div>
<p style="font-size:14px;line-height:21px;margin:12px 0 0;">${escapeHtml(byName || 'Your trainer')} has given you this question, on top of your batch's question for the day.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background:#EEF8FA;border:1px solid #CBE8EE;border-radius:10px;">
<tr><td style="padding:14px 16px;">
<div style="font-size:15px;line-height:21px;font-weight:800;color:#102A4F;">${escapeHtml(t.title)}</div>
<div style="font-size:13px;line-height:19px;margin-top:4px;color:#33475B;">Open: <b>${escapeHtml(whenText(t))}</b></div>
${t.note ? `<div style="font-size:13px;line-height:19px;margin-top:8px;color:#33475B;"><b>Note:</b> ${escapeHtml(t.note)}</div>` : ''}
</td></tr></table>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:18px;"><tr><td bgcolor="#051D64" style="border-radius:9px;">
<a href="${link}" style="display:inline-block;padding:11px 18px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;">Open ${LAB_NAME[t.lab as LabKind]} &rarr;</a>
</td></tr></table>
</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #E2EAF2;font-size:12px;line-height:18px;color:#64748B;">CodeBegun · contact@codebegun.com · +91 63010 99587</td></tr>
</table></td></tr></table></body></html>`;
}
function taskEmailText(t: any, firstName: string, byName?: string) {
  return [
    `Hi ${firstName || 'there'},`, '',
    `${byName || 'Your trainer'} has given you a ${LAB_NAME[t.lab as LabKind]} task, on top of your batch's question for the day.`, '',
    `${t.title}`, `Open: ${whenText(t)}`, ...(t.note ? [`Note: ${t.note}`] : []), '',
    `${appBase()}${LAB_PATH[t.lab as LabKind]}`,
  ].join('\n');
}

export type TaskState = 'done' | 'pending' | 'missed';

/** Per student of each task: done, still to do, or missed (the day or its window is over). */
export async function progressFor(tasks: any[]): Promise<Map<string, Map<string, TaskState>>> {
  const out = new Map<string, Map<string, TaskState>>();
  if (!tasks.length) return out;
  const now = istNow();
  const comm = tasks.filter((t) => t.lab === 'communication');
  const think = tasks.filter((t) => t.lab === 'thinking');
  const done = new Set<string>();
  if (comm.length) {
    const rows: any[] = await CommunicationAttempt.find({
      tenantId: comm[0].tenantId, status: 'completed',
      $or: comm.map((t) => ({ studentId: { $in: t.studentIds }, practiceDate: t.date, challengeId: t.contentId })),
    }).select('studentId practiceDate challengeId').lean();
    for (const r of rows) done.add(`communication|${r.studentId}|${r.practiceDate}|${r.challengeId}`);
  }
  if (think.length) {
    const rows: any[] = await DailyChallenge.find({
      tenantId: think[0].tenantId, status: { $in: THINKING_DONE },
      $or: think.map((t) => ({ studentId: { $in: t.studentIds }, date: t.date, problemId: t.contentId })),
    }).select('studentId date problemId').lean();
    for (const r of rows) done.add(`thinking|${r.studentId}|${r.date}|${r.problemId}`);
  }
  for (const t of tasks) {
    const over = windowOf(t, now) === 'closed';
    const m = new Map<string, TaskState>();
    for (const s of t.studentIds) {
      const k = `${t.lab}|${s}|${t.date}|${t.contentId}`;
      m.set(String(s), done.has(k) ? 'done' : over ? 'missed' : 'pending');
    }
    out.set(String(t._id), m);
  }
  return out;
}

/** Staff: take the task back (it disappears for everyone who has not done it). */
export async function cancelTask(tenantId: string, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new TaskError('Task not found.', 404);
  const t: any = await LabStudentTask.findOne({ _id: id, tenantId: String(tenantId) });
  if (!t) throw new TaskError('Task not found.', 404);
  if (t.status === 'cancelled') return t;
  if (t.date < istNow().date) throw new TaskError('That day is over, so the task stays in the record.');
  t.status = 'cancelled'; t.cancelledAt = new Date();
  await t.save();
  return t;
}

/** Staff: take one student off a task. The last one off cancels it. */
export async function removeStudent(tenantId: string, id: string, studentId: string) {
  if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(studentId)) throw new TaskError('Task not found.', 404);
  const t: any = await LabStudentTask.findOne({ _id: id, tenantId: String(tenantId) });
  if (!t) throw new TaskError('Task not found.', 404);
  if (t.date < istNow().date) throw new TaskError('That day is over, so the task stays in the record.');
  t.studentIds = t.studentIds.filter((s: any) => String(s) !== String(studentId));
  if (!t.studentIds.length) { t.status = 'cancelled'; t.cancelledAt = new Date(); }
  await t.save();
  return t;
}

/** A student's tasks in a date range, for the reports: given, done, missed. */
export async function givenInRange(tenantId: string, studentId: string, lab: LabKind, first: string, last: string) {
  if (!mongoose.isValidObjectId(studentId)) return { total: 0, done: 0, missed: 0, dates: [] as string[] };
  const tasks: any[] = await LabStudentTask.find({
    tenantId: String(tenantId), lab, status: 'active', date: { $gte: first, $lte: last }, studentIds: new mongoose.Types.ObjectId(studentId),
  }).lean();
  if (!tasks.length) return { total: 0, done: 0, missed: 0, dates: [] as string[] };
  const p = await progressFor(tasks.map((t) => ({ ...t, studentIds: [new mongoose.Types.ObjectId(studentId)] })));
  let done = 0, missed = 0;
  for (const t of tasks) {
    const st = p.get(String(t._id))?.get(String(studentId));
    if (st === 'done') done++; else if (st === 'missed') missed++;
  }
  return { total: tasks.length, done, missed, dates: [...new Set(tasks.map((t) => t.date))] };
}
