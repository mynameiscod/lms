import mongoose from 'mongoose';
import Lead from '../models/Lead';
import LeadStage from '../models/LeadStage';
import LeadSubStage from '../models/LeadSubStage';
import LeadProbable from '../models/LeadProbable';
import User from '../models/User';
import WhatsAppChatMessage from '../models/WhatsAppChatMessage';
import WhatsAppThread from '../models/WhatsAppThread';
import { phoneCandidates } from '../utils/leadPhone';
import { istDay, istRange } from '../utils/istTime';
import { milestoneFromLegacy } from '../config/leadMilestones';
import { isSystemEntry, groupEntries } from './salesDayAnalysis';
import { lossGroupOf, LOSS_GROUPS } from './leadsAnalysisService';
import { mainCourseNames } from './leadCourseCodes';

/*
 * COUNSELLOR REPORT (2026-12-31) — Leads › Counsellor Report: every counsellor's work and every
 * probable on one page, for a date range or all time. No teams: everyone who owns leads is listed.
 * Sales Teams (My day, Mark probable, manager reviews) is separate and unchanged.
 *
 * Every lead is counted for the counsellor who owns it NOW (a lead that moved shows "Reassigned").
 *   NEW            arrived (createdAt) in the dates. All time: every lead.
 *   OLD WORKED     arrived before the dates, and someone worked it in the dates (a call, WhatsApp,
 *                  email, note, meeting or stage change — automatic entries don't count).
 *   CALLED         at least one call in the dates (Call-button presses within 10 minutes are one call).
 *   CONNECTED      a call marked "connected" in the dates, or the lead reached Connected in the dates.
 *   NOT REACHED    new, called, not connected.   NOT CALLED  new, no call in the dates.
 *   LOST           in a Lost stage now, marked lost in the dates (all time: every lost lead), with
 *                  its reason (the counsellor's text) and one main reason group (as Leads Analysis).
 *   PROBABLES      marked probable in the dates (all time: every probable); JOINED = now enrolled.
 *   NOTES          notes written in the dates, newest first, plus remarks typed on calls.
 *   WA REPLIES     (2026-12-31) leads who sent us at least one WhatsApp message in the dates — leads, not
 *                  messages. ANSWERED = someone on our side wrote back (or marked the chat dealt with)
 *                  after the lead's last message. Chats from numbers that are not leads are left out.
 *   FOLLOW-UPS     (2026-12-31) right now, whatever the dates: open leads (not lost, not enrolled) whose
 *                  next follow-up is today, and OVERDUE ones whose follow-up was before today
 *                  (the same rule as Sales Teams).
 */

const MAX_LEADS = 30_000;
const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const nameOf = (u: any) => `${u?.firstName || ''} ${u?.lastName || ''}`.trim() || u?.email || 'Someone';
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : null);
const WORK = ['call', 'whatsapp', 'email', 'note', 'status_change', 'meeting'];
/** Call entries the dialler writes on its own — not a remark the counsellor typed. */
const CALL_BOILERPLATE = /^(📞\s*)?(call started|calling|call (initiated|placed|attempt)|dialler|dialer)|^call:\s*[a-z /'-]{0,40}$/i;

export interface CounsellorReportInput {
  tenantId: string;
  /** Both empty = all time. */
  from?: Date | null; to?: Date | null;
  scope?: Record<string, any>;
  userId?: string; course?: string; source?: string;
}

export const LEAD_KINDS = ['new', 'called', 'connected', 'notReached', 'notCalled', 'old', 'lost', 'probables', 'waReplied', 'dueToday', 'overdue'] as const;
export type LeadKind = typeof LEAD_KINDS[number];

interface Ctx { lostStages: Set<string>; enrolledStages: Set<string>; stageName: Map<string, { name: string; color: string }>; subName: Map<string, string> }

async function context(tenantId: string): Promise<Ctx> {
  const t = oid(tenantId);
  const [stages, subs] = await Promise.all([
    LeadStage.find({ tenantId: t }).select('name color milestone category isLostStage').lean(),
    LeadSubStage.find({ tenantId: t }).select('name').lean(),
  ]);
  const ctx: Ctx = { lostStages: new Set(), enrolledStages: new Set(), stageName: new Map(), subName: new Map() };
  for (const s of stages as any[]) {
    const m = milestoneFromLegacy(s);
    if (m === 'lost') ctx.lostStages.add(String(s._id));
    if (m === 'enrolled') ctx.enrolledStages.add(String(s._id));
    ctx.stageName.set(String(s._id), { name: s.name, color: s.color || '#64748b' });
  }
  for (const s of subs as any[]) ctx.subName.set(String(s._id), s.name);
  return ctx;
}

const inRange = (d: any, i: CounsellorReportInput) => {
  if (!d) return false;
  const t = +new Date(d);
  return (!i.from || t >= +i.from) && (!i.to || t <= +i.to);
};
const allTime = (i: CounsellorReportInput) => !i.from && !i.to;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Leads of the institute (in the viewer's lead scope), narrowed by counsellor / course / source. */
function leadFilter(i: CounsellorReportInput): Record<string, any> {
  const f: Record<string, any> = { ...(i.scope || {}), tenantId: oid(i.tenantId), archivedAt: null, assignedTo: { $ne: null } };
  if (i.userId && mongoose.Types.ObjectId.isValid(i.userId)) f.assignedTo = oid(i.userId);
  if (i.source) f.source = i.source;
  if (i.course) f.courseInterest = new RegExp(`^\\s*${esc(i.course.trim())}\\s*$`, 'i');
  return f;
}

/** The activities that matter here, only those in the dates, with just the fields used. */
function activityProjection(i: CounsellorReportInput) {
  const conds: any[] = [{ $in: ['$$a.type', WORK] }];
  if (i.from) conds.push({ $gte: ['$$a.createdAt', i.from] });
  if (i.to) conds.push({ $lte: ['$$a.createdAt', i.to] });
  return {
    $map: {
      input: { $filter: { input: { $ifNull: ['$activities', []] }, as: 'a', cond: { $and: conds } } },
      as: 'a',
      in: {
        type: '$$a.type', description: '$$a.description', createdAt: '$$a.createdAt', createdBy: '$$a.createdBy',
        callOutcome: '$$a.callOutcome', callDuration: '$$a.callDuration',
        metadata: { automation: '$$a.metadata.automation', workflowId: '$$a.metadata.workflowId' },
      },
    },
  };
}

async function loadLeads(i: CounsellorReportInput) {
  const base = leadFilter(i);
  // NEW: arrived in the dates. OLD: arrived before, and has a work entry in the dates.
  const match: any = allTime(i) ? base : {
    ...base,
    $or: [
      { createdAt: { ...(i.from ? { $gte: i.from } : {}), ...(i.to ? { $lte: i.to } : {}) } },
      { activities: { $elemMatch: { type: { $in: WORK }, createdAt: { ...(i.from ? { $gte: i.from } : {}), ...(i.to ? { $lte: i.to } : {}) } } } },
      { lostAt: { ...(i.from ? { $gte: i.from } : {}), ...(i.to ? { $lte: i.to } : {}) } },
    ],
  };
  const rows = await Lead.aggregate([
    { $match: match },
    { $sort: { createdAt: -1 } },
    { $limit: MAX_LEADS + 1 },
    {
      $project: {
        name: 1, phone: 1, source: 1, courseInterest: 1, assignedTo: 1, stageId: 1, subStageId: 1, createdAt: 1,
        'assignment.assignedAt': 1, milestones: 1, nextFollowUp: 1, lostReason: 1, lostReasonCategory: 1, lostReasonDetail: 1, lostAt: 1,
        acts: activityProjection(i),
      },
    },
  ]).allowDiskUse(true);
  return { leads: rows.slice(0, MAX_LEADS), truncated: rows.length > MAX_LEADS };
}

/** One lead, worked out for the report. */
function analyse(l: any, i: CounsellorReportInput, c: Ctx) {
  const acts: any[] = (l.acts || []).filter((a: any) => !isSystemEntry(a));
  const calls = groupEntries(acts.filter((a) => a.type === 'call'), String(l._id));
  const isNew = allTime(i) || inRange(l.createdAt, i);
  const connectedCall = calls.some((g) => g.outcome === 'connected');
  const connected = connectedCall || (allTime(i) ? !!l.milestones?.connectedAt : inRange(l.milestones?.connectedAt, i));
  const stageId = l.stageId ? String(l.stageId) : '';
  const lostNow = c.lostStages.has(stageId);
  const lost = lostNow && (allTime(i) || inRange(l.lostAt, i));
  const notes = acts
    .filter((a) => a.type === 'note' || (a.type === 'call' && a.description && !CALL_BOILERPLATE.test(a.description)))
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .map((a) => ({ at: a.createdAt, by: a.createdBy ? String(a.createdBy) : '', text: String(a.description || '').slice(0, 500), kind: a.type }));
  const lastCall = calls[calls.length - 1];
  return {
    l, isNew, worked: acts.length > 0, called: calls.length > 0, calls: calls.length, connected, lost, lostNow,
    lastCall: lastCall ? { at: lastCall.at, outcome: lastCall.outcome } : null,
    notes,
    // Reassigned: given to the owner well after it arrived (an hour, so the first assignment isn't counted).
    reassigned: !!l.assignment?.assignedAt && !!l.createdAt && +new Date(l.assignment.assignedAt) - +new Date(l.createdAt) > 3600_000,
    enrolled: c.enrolledStages.has(stageId) || !!l.milestones?.enrolledAt,
  };
}
type Row = ReturnType<typeof analyse>;

const kindOf: Record<LeadKind, (r: Row) => boolean> = {
  new: (r) => r.isNew,
  called: (r) => r.isNew && r.called,
  connected: (r) => r.isNew && r.connected,
  notReached: (r) => r.isNew && r.called && !r.connected,
  notCalled: (r) => r.isNew && !r.called && !r.connected,
  old: (r) => !r.isNew && r.worked,
  lost: (r) => r.lost,
  probables: () => false, // listed from LeadProbable, see probablesOf()
  waReplied: () => false,  // from the WhatsApp inbox, see waRepliesOf()
  dueToday: () => false,   // current state, see followUpFilter()
  overdue: () => false,
};

// ── WhatsApp replies ──────────────────────────────────────────────────────────

interface WaReply { messages: number; firstAt: Date; lastAt: Date; lastText: string; answered: boolean; ownerId?: string }

/** Leads (in the filters) who wrote to us on WhatsApp in the dates → what they sent and whether we answered. */
async function waRepliesOf(i: CounsellorReportInput): Promise<Map<string, WaReply>> {
  const t = oid(i.tenantId);
  const match: any = { tenantId: t, direction: 'in' };
  if (!allTime(i)) match.createdAt = { ...(i.from ? { $gte: i.from } : {}), ...(i.to ? { $lte: i.to } : {}) };
  const byPhone: any[] = await WhatsAppChatMessage.aggregate([
    { $match: match },
    { $sort: { createdAt: 1 } },
    { $group: { _id: '$phone', messages: { $sum: 1 }, firstAt: { $first: '$createdAt' }, lastAt: { $last: '$createdAt' }, lastText: { $last: '$body' }, lastKind: { $last: '$kind' } } },
  ]).allowDiskUse(true);
  if (!byPhone.length) return new Map();
  const phones = byPhone.map((p) => p._id);
  const threads: any[] = await WhatsAppThread.find({ tenantId: t, phone: { $in: phones } }).select('phone links.leadId lastStaffReplyAt handledAt').lean();
  const thread = new Map(threads.map((x) => [x.phone, x]));
  // Chats not linked to a lead yet: find the lead by number (newest lead for the number).
  const unlinked = phones.filter((ph) => !thread.get(ph)?.links?.leadId);
  const byNumber = new Map<string, string>();
  if (unlinked.length) {
    const forms = [...new Set(unlinked.flatMap((ph) => phoneCandidates(ph)))];
    const found: any[] = await Lead.find({ tenantId: t, archivedAt: null, phone: { $in: forms } }).select('phone createdAt').sort({ createdAt: 1 }).lean();
    for (const l of found) byNumber.set(String(l.phone).replace(/\D/g, '').slice(-10), String(l._id));
  }
  const leadOf = (ph: string) => {
    const linked = thread.get(ph)?.links?.leadId;
    return linked ? String(linked) : byNumber.get(String(ph).replace(/\D/g, '').slice(-10)) || '';
  };
  const raw = new Map<string, WaReply>();
  for (const p of byPhone) {
    const id = leadOf(p._id);
    if (!id) continue;
    const th = thread.get(p._id);
    const ours = Math.max(+new Date(th?.lastStaffReplyAt || 0), +new Date(th?.handledAt || 0));
    const text = String(p.lastText || '').trim() || (p.lastKind && p.lastKind !== 'text' ? `(${p.lastKind})` : '');
    const prev = raw.get(id);
    const cur: WaReply = { messages: p.messages, firstAt: p.firstAt, lastAt: p.lastAt, lastText: text.slice(0, 300), answered: ours >= +new Date(p.lastAt) };
    if (!prev) { raw.set(id, cur); continue; }
    const later = +cur.lastAt > +prev.lastAt ? cur : prev;
    raw.set(id, { messages: prev.messages + cur.messages, firstAt: +cur.firstAt < +prev.firstAt ? cur.firstAt : prev.firstAt, lastAt: later.lastAt, lastText: later.lastText, answered: later.answered });
  }
  if (!raw.size) return raw;
  // Only leads inside the report's filters (scope, counsellor, course, source, not archived).
  const keep: any[] = await Lead.find({ ...leadFilter(i), _id: { $in: [...raw.keys()].map(oid) } }).select('_id assignedTo').lean();
  const owner = new Map(keep.map((l) => [String(l._id), String(l.assignedTo)]));
  return new Map([...raw].filter(([id]) => owner.has(id)).map(([id, w]) => [id, { ...w, ownerId: owner.get(id) }]));
}

// ── Follow-ups (now, whatever the dates) ──────────────────────────────────────

function todayBounds() {
  const d = istDay();
  return istRange(d, d);
}
function followUpFilter(i: CounsellorReportInput, c: Ctx, which: 'dueToday' | 'overdue') {
  const { start, end } = todayBounds();
  const closed = [...c.lostStages, ...c.enrolledStages].map(oid);
  return { ...leadFilter(i), stageId: { $nin: closed }, nextFollowUp: which === 'dueToday' ? { $gte: start, $lte: end } : { $lt: start } };
}
async function followUpCounts(i: CounsellorReportInput, c: Ctx) {
  const by = new Map<string, { dueToday: number; overdue: number }>();
  for (const which of ['dueToday', 'overdue'] as const) {
    const rows: any[] = await Lead.aggregate([{ $match: followUpFilter(i, c, which) }, { $group: { _id: '$assignedTo', n: { $sum: 1 } } }]);
    for (const r of rows) { const k = String(r._id); const e = by.get(k) || { dueToday: 0, overdue: 0 }; e[which] = r.n; by.set(k, e); }
  }
  return by;
}

/** Leads by id or filter, worked out over all their history (for lists outside the dates' leads). */
async function loadByFilter(i: CounsellorReportInput, c: Ctx, match: Record<string, any>, sort: Record<string, 1 | -1>) {
  const leads = await Lead.aggregate([
    { $match: match }, { $sort: sort }, { $limit: 5000 },
    { $project: {
      name: 1, phone: 1, source: 1, courseInterest: 1, assignedTo: 1, stageId: 1, subStageId: 1, createdAt: 1, nextFollowUp: 1,
      'assignment.assignedAt': 1, milestones: 1, lostReason: 1, lostReasonCategory: 1, lostReasonDetail: 1, lostAt: 1,
      acts: activityProjection({ tenantId: i.tenantId }),
    } },
  ]);
  return leads.map((l) => analyse(l, { tenantId: i.tenantId }, c));
}

async function probablesOf(i: CounsellorReportInput, c: Ctx) {
  const pf: any = { tenantId: oid(i.tenantId) };
  if (!allTime(i)) pf.updatedAt = { ...(i.from ? { $gte: i.from } : {}), ...(i.to ? { $lte: i.to } : {}) };
  const probs: any[] = await LeadProbable.find(pf).lean();
  if (!probs.length) return [];
  const leads: any[] = await Lead.find({ ...leadFilter(i), _id: { $in: probs.map((p) => p.leadId) } })
    .select('name phone source courseInterest assignedTo stageId subStageId createdAt milestones').lean();
  const byId = new Map(leads.map((l) => [String(l._id), l]));
  return probs.filter((p) => byId.has(String(p.leadId))).map((p) => {
    const l = byId.get(String(p.leadId));
    return { p, l, joined: c.enrolledStages.has(String(l.stageId || '')) || !!l.milestones?.enrolledAt };
  });
}

async function names(ids: string[]) {
  const users: any[] = ids.length ? await User.find({ _id: { $in: [...new Set(ids)].filter((x) => mongoose.Types.ObjectId.isValid(x)).map(oid) } }).select('firstName lastName email').lean() : [];
  return new Map(users.map((u) => [String(u._id), nameOf(u)]));
}

async function build(i: CounsellorReportInput) {
  const c = await context(i.tenantId);
  const [{ leads, truncated }, probs, wa, fu] = await Promise.all([loadLeads(i), probablesOf(i, c), waRepliesOf(i), followUpCounts(i, c)]);
  const rows = leads.map((l) => analyse(l, i, c));
  const who = await names([...rows.map((r) => String(r.l.assignedTo)), ...[...wa.values()].map((w) => w.ownerId || ''), ...fu.keys(), ...probs.map((x) => String(x.l.assignedTo)), ...probs.map((x) => String(x.p.markedBy)), ...rows.flatMap((r) => r.notes.map((n) => n.by))]);
  return { c, rows, probs, who, truncated, wa, fu };
}

function counts(rows: Row[]) {
  const n = (k: LeadKind) => rows.filter(kindOf[k]).length;
  const nw = n('new'); const conn = n('connected');
  return { new: nw, called: n('called'), connected: conn, connectedPct: pct(conn, nw), notReached: n('notReached'), notCalled: n('notCalled'), old: n('old'), lost: n('lost') };
}

function lostGroups(rows: Row[]) {
  const by = new Map<string, number>();
  for (const r of rows) if (r.lost) { const g = lossGroupOf(r.l.lostReason, r.l.lostReasonCategory); by.set(g, (by.get(g) || 0) + 1); }
  return LOSS_GROUPS.filter((g) => by.has(g.key)).map((g) => ({ key: g.key, label: g.label, count: by.get(g.key)! })).sort((a, b) => b.count - a.count);
}

/** What the filters offer: everyone who owns a lead, the main courses, the sources in use. */
async function options(i: CounsellorReportInput) {
  const base = { ...(i.scope || {}), tenantId: oid(i.tenantId), archivedAt: null };
  const [owners, sources, courses] = await Promise.all([
    Lead.distinct('assignedTo', { ...base, assignedTo: { $ne: null } }),
    Lead.distinct('source', base),
    mainCourseNames(i.tenantId),
  ]);
  const who = await names(owners.map(String));
  return {
    counsellors: [...who.entries()].map(([userId, name]) => ({ userId, name })).sort((a, b) => a.name.localeCompare(b.name)),
    courses, sources: (sources as string[]).filter(Boolean).sort(),
  };
}

/** The summary: tiles, one row per counsellor, lost reasons, probables per batch. */
export async function counsellorReport(i: CounsellorReportInput) {
  const [{ rows, probs, who, truncated, wa, fu }, opts] = await Promise.all([build(i), options(i)]);
  const people = new Map<string, Row[]>();
  for (const r of rows) { const k = String(r.l.assignedTo); if (!people.has(k)) people.set(k, []); people.get(k)!.push(r); }
  const probBy = new Map<string, { n: number; high: number; joined: number }>();
  for (const x of probs) {
    const k = String(x.l.assignedTo); const e = probBy.get(k) || { n: 0, high: 0, joined: 0 };
    e.n++; if (x.p.chance === 'high') e.high++; if (x.joined) e.joined++; probBy.set(k, e);
  }
  const waBy = new Map<string, { n: number; unanswered: number }>();
  for (const w of wa.values()) {
    const k = w.ownerId || ''; const e = waBy.get(k) || { n: 0, unanswered: 0 };
    e.n++; if (!w.answered) e.unanswered++; waBy.set(k, e);
  }
  const ids = new Set([...people.keys(), ...probBy.keys(), ...waBy.keys(), ...fu.keys()]);
  const counsellors = [...ids].filter(Boolean).map((id) => {
    const pr = probBy.get(id) || { n: 0, high: 0, joined: 0 };
    const w = waBy.get(id) || { n: 0, unanswered: 0 };
    const f = fu.get(id) || { dueToday: 0, overdue: 0 };
    return {
      userId: id, name: who.get(id) || 'Someone', ...counts(people.get(id) || []), probables: pr.n, probablesHigh: pr.high, joined: pr.joined,
      waReplied: w.n, waUnanswered: w.unanswered, dueToday: f.dueToday, overdue: f.overdue,
    };
  }).sort((a, b) => b.new - a.new || b.old - a.old || a.name.localeCompare(b.name));
  const sum = (k: 'dueToday' | 'overdue') => [...fu.values()].reduce((n, e) => n + e[k], 0);
  const batches = new Map<string, { batchId: string; name: string; startDate: Date; count: number; high: number; joined: number }>();
  for (const x of probs) {
    const k = String(x.p.batchId);
    const e = batches.get(k) || { batchId: k, name: x.p.batchName, startDate: x.p.batchStart, count: 0, high: 0, joined: 0 };
    e.count++; if (x.p.chance === 'high') e.high++; if (x.joined) e.joined++; batches.set(k, e);
  }
  return {
    range: { from: i.from || null, to: i.to || null, allTime: allTime(i) },
    totals: {
      ...counts(rows), waReplied: wa.size, waUnanswered: [...wa.values()].filter((w) => !w.answered).length, dueToday: sum('dueToday'), overdue: sum('overdue'),
      probables: probs.length, probablesHigh: probs.filter((x) => x.p.chance === 'high').length, joined: probs.filter((x) => x.joined).length },
    counsellors,
    lostReasons: lostGroups(rows),
    batches: [...batches.values()].sort((a, b) => +new Date(a.startDate) - +new Date(b.startDate)),
    options: opts,
    truncated,
  };
}

function leadView(r: Row, c: Ctx, who: Map<string, string>, wa?: WaReply) {
  const l = r.l;
  const st = l.stageId ? c.stageName.get(String(l.stageId)) : null;
  return {
    leadId: String(l._id), name: l.name, phone: l.phone, source: l.source || '', course: (l.courseInterest || []).slice(-1)[0] || '',
    owner: who.get(String(l.assignedTo)) || '', ownerId: String(l.assignedTo || ''), arrivedAt: l.createdAt, reassigned: r.reassigned, isNew: r.isNew,
    stage: st ? { name: st.name, color: st.color } : null, subStage: l.subStageId ? c.subName.get(String(l.subStageId)) || null : null,
    calls: r.calls, connected: r.connected, lastCall: r.lastCall, followUpAt: l.nextFollowUp || null,
    wa: wa ? { messages: wa.messages, firstAt: wa.firstAt, lastAt: wa.lastAt, lastText: wa.lastText, answered: wa.answered } : null,
    notes: r.notes.slice(0, 5).map((n) => ({ ...n, byName: who.get(n.by) || '' })), notesCount: r.notes.length,
    lost: r.lost ? {
      at: l.lostAt || null, reason: l.lostReason || '', detail: l.lostReasonDetail || '',
      group: LOSS_GROUPS.find((g) => g.key === lossGroupOf(l.lostReason, l.lostReasonCategory))!.label,
      groupKey: lossGroupOf(l.lostReason, l.lostReasonCategory),
    } : null,
  };
}

function probableView(x: any, c: Ctx, who: Map<string, string>) {
  const st = x.l.stageId ? c.stageName.get(String(x.l.stageId)) : null;
  return {
    leadId: String(x.l._id), name: x.l.name, phone: x.l.phone, course: (x.l.courseInterest || []).slice(-1)[0] || '',
    owner: who.get(String(x.l.assignedTo)) || '', ownerId: String(x.l.assignedTo || ''),
    stage: st ? { name: st.name, color: st.color } : null, subStage: x.l.subStageId ? c.subName.get(String(x.l.subStageId)) || null : null,
    batchId: String(x.p.batchId), batchName: x.p.batchName, batchStart: x.p.batchStart, chance: x.p.chance, note: x.p.note || '',
    markedBy: x.p.markedByName || who.get(String(x.p.markedBy)) || '', markedAt: x.p.updatedAt || x.p.createdAt, joined: x.joined,
  };
}

export interface LeadListInput extends CounsellorReportInput { kind: LeadKind; ownerId?: string; lossGroup?: string; batchId?: string; chance?: string; page?: number; pageSize?: number }

/** The leads behind one number: a kind, optionally one counsellor / one lost reason / one batch. */
export async function counsellorLeads(i: LeadListInput, all = false) {
  const { c, rows, probs, who, wa } = await build(i);
  const owner = i.ownerId && mongoose.Types.ObjectId.isValid(i.ownerId) ? i.ownerId : '';
  const ownerMatch = owner ? { assignedTo: oid(owner) } : {};
  let list: any[];
  if (i.kind === 'waReplied') {
    const ids = [...wa.entries()].filter(([, w]) => !owner || w.ownerId === owner).map(([id]) => oid(id));
    const got = ids.length ? await loadByFilter(i, c, { ...leadFilter(i), ...ownerMatch, _id: { $in: ids } }, { createdAt: -1 }) : [];
    const more = await names(got.flatMap((r) => r.notes.map((n) => n.by)));
    more.forEach((v, k) => who.set(k, v));
    list = got
      .sort((a, b) => Number(wa.get(String(a.l._id))!.answered) - Number(wa.get(String(b.l._id))!.answered) || +new Date(wa.get(String(b.l._id))!.lastAt) - +new Date(wa.get(String(a.l._id))!.lastAt))
      .map((r) => leadView(r, c, who, wa.get(String(r.l._id))));
  } else if (i.kind === 'dueToday' || i.kind === 'overdue') {
    const got = await loadByFilter(i, c, { ...followUpFilter(i, c, i.kind), ...ownerMatch }, { nextFollowUp: 1 });
    const more = await names([...got.map((r) => String(r.l.assignedTo)), ...got.flatMap((r) => r.notes.map((n) => n.by))]);
    more.forEach((v, k) => who.set(k, v));
    list = got.map((r) => leadView(r, c, who));
  } else if (i.kind === 'probables') {
    list = probs
      .filter((x) => (!owner || String(x.l.assignedTo) === owner) && (!i.batchId || String(x.p.batchId) === i.batchId) && (!i.chance || x.p.chance === i.chance))
      .sort((a, b) => +new Date(a.p.batchStart) - +new Date(b.p.batchStart) || +new Date(b.p.updatedAt) - +new Date(a.p.updatedAt))
      .map((x) => probableView(x, c, who));
  } else {
    list = rows
      .filter((r) => kindOf[i.kind](r) && (!owner || String(r.l.assignedTo) === owner)
        && (!i.lossGroup || lossGroupOf(r.l.lostReason, r.l.lostReasonCategory) === i.lossGroup))
      .sort((a, b) => i.kind === 'lost' ? +new Date(b.l.lostAt || 0) - +new Date(a.l.lostAt || 0) : +new Date(b.l.createdAt) - +new Date(a.l.createdAt))
      .map((r) => leadView(r, c, who));
  }
  if (all) return { total: list.length, rows: list, page: 1, pages: 1 };
  const size = Math.min(Math.max(Number(i.pageSize) || 50, 10), 200);
  const pages = Math.max(1, Math.ceil(list.length / size));
  const page = Math.min(Math.max(Number(i.page) || 1, 1), pages);
  return { total: list.length, rows: list.slice((page - 1) * size, page * size), page, pages };
}
