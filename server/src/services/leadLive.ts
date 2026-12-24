/**
 * Live Leads Dashboard (2026-12-07): today, right now — what is arriving, who has not been called,
 * what each counsellor is doing. "Today" follows the institute's office hours (Workflows → Office
 * Hours): it starts when the office closed on the previous working day, so leads that came in
 * overnight are part of today's work. A lead that arrived after hours starts waiting when the office
 * opens (clockStart); from then the wait is plain elapsed time.
 *
 * Everything is limited by the viewer's lead scope (buildLeadScopeFilter): an admin sees the whole
 * institute, a counsellor only their own leads and their own card.
 */
import mongoose from 'mongoose';
import Lead from '../models/Lead';
import User from '../models/User';
import StaffPresence from '../models/StaffPresence';
import { savedOfficeHours } from './workflow/officeHoursStore';
import { ownerFirstCallAt, ownerFirstCallIn } from './leadFirstCallService';
import { OfficeHours, DEFAULT_OFFICE_HOURS, dayWindow, localParts, zonedTimeToUtc, clockStart } from './workflow/officeHours';
import { listCounsellors } from './leadCounsellorService';
import { istDay } from '../utils/istTime';

export const AMBER_MIN = 5;
export const RED_MIN = 15;
const WAIT_LOOKBACK_DAYS = 3;
const ONLINE_MS = 3 * 60_000;
const RANK: Record<string, number> = { hot: 3, warm: 2, cold: 1 };

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const minutes = (ms: number) => Math.max(0, Math.round(ms / 60_000));

/* ── The office-hours day ─────────────────────────────────────────────────── */
interface Day { start: Date; end: Date }
function addDays(y: number, m: number, d: number, n: number) {
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}
/** The working day (office window) on or before the local date, looking back up to 14 days. */
function workingDayOnOrBefore(oh: OfficeHours, y: number, m: number, d: number): (Day & { y: number; m: number; d: number }) | null {
  for (let i = 0; i < 14; i++) {
    const x = addDays(y, m, d, -i);
    const w = dayWindow(oh, x.y, x.m, x.d);
    if (w) return { ...w, ...x };
  }
  return null;
}

export interface LiveWindow {
  start: Date;              // previous working day's close (or local midnight)
  open: Date | null;        // today's opening (the anchor working day)
  close: Date | null;
  officeOpenNow: boolean;
  prevStart: Date;          // the comparable window one working day earlier
  prevOpen: Date | null;
  timezone: string;
  usesOfficeHours: boolean;
}

export function liveWindow(now: Date, oh: OfficeHours | null): LiveWindow {
  const hours = oh && oh.enabled !== false ? oh : null;
  const tz = (oh || DEFAULT_OFFICE_HOURS).timezone;
  const p = localParts(now, tz);
  if (!hours) {
    const start = zonedTimeToUtc(p.y, p.m, p.d, 0, 0, tz);
    return { start, open: null, close: null, officeOpenNow: true, prevStart: new Date(start.getTime() - 86_400_000), prevOpen: null, timezone: tz, usesOfficeHours: false };
  }
  const anchor = workingDayOnOrBefore(hours, p.y, p.m, p.d);
  if (!anchor) {
    const start = zonedTimeToUtc(p.y, p.m, p.d, 0, 0, tz);
    return { start, open: null, close: null, officeOpenNow: false, prevStart: new Date(start.getTime() - 86_400_000), prevOpen: null, timezone: tz, usesOfficeHours: true };
  }
  const b = addDays(anchor.y, anchor.m, anchor.d, -1);
  const prev = workingDayOnOrBefore(hours, b.y, b.m, b.d);
  const start = prev ? prev.end : zonedTimeToUtc(anchor.y, anchor.m, anchor.d, 0, 0, tz);
  let prevStart = new Date(start.getTime() - 86_400_000);
  if (prev) {
    const c = addDays(prev.y, prev.m, prev.d, -1);
    const prev2 = workingDayOnOrBefore(hours, c.y, c.m, c.d);
    prevStart = prev2 ? prev2.end : zonedTimeToUtc(prev.y, prev.m, prev.d, 0, 0, tz);
  }
  return {
    start, open: anchor.start, close: anchor.end, officeOpenNow: now >= anchor.start && now < anchor.end,
    prevStart, prevOpen: prev ? prev.start : null, timezone: tz, usesOfficeHours: true,
  };
}

/* ── The snapshot ─────────────────────────────────────────────────────────── */
const ownerName = (u: any) => (u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email || 'Someone' : null);

/**
 * `todayOnly` (TV mode, 2026-12-24): every lead number — calls, connects, demos, joins, first-call
 * times, the waiting list and each counsellor's counts — is about leads that came in today. Older
 * leads (reassigned, called again, moved on) stay out. Calls and actions logged today still count
 * all of the counsellor's work, follow-ups on older leads included.
 */
export async function liveSnapshot(tenantId: any, scope: Record<string, any>, viewer: { id: string; personal: boolean }, now = new Date(), opts: { todayOnly?: boolean } = {}) {
  const t = oid(tenantId);
  const oh = await savedOfficeHours(String(tenantId));
  const w: LiveWindow = liveWindow(now, oh);
  // The scope sits inside $and, so the $or / assignedTo conditions below can never replace it.
  const base: Record<string, any> = { tenantId: t, archivedAt: null, ...(Object.keys(scope).length ? { $and: [scope] } : {}) };
  const inWin = (from: Date, to: Date) => ({ $gte: from, $lte: to });
  const win = inWin(w.start, now);
  // "Yesterday by this time": as far past the previous working day's opening as now is past today's
  // (without office hours: as far into the previous day).
  const cutAt = w.open && w.prevOpen ? w.prevOpen.getTime() + (now.getTime() - w.open.getTime()) : w.prevStart.getTime() + (now.getTime() - w.start.getTime());
  const prevCut = new Date(Math.max(w.prevStart.getTime(), Math.min(cutAt, w.start.getTime())));
  const prevWin = inWin(w.prevStart, prevCut);
  // Today-only: the lead itself came in today (the comparison: came in the previous working day).
  const todayOnly = !!opts.todayOnly;
  const ofToday: Record<string, any> = todayOnly ? { createdAt: win } : {};
  const ofPrev: Record<string, any> = todayOnly ? { createdAt: inWin(w.prevStart, w.start) } : {};

  const count = (q: Record<string, any>) => Lead.countDocuments({ ...base, ...q });
  const [created, createdPrev, called, calledPrev, connected, connectedPrev, demos, enrolled, prioRows] = await Promise.all([
    count({ createdAt: win }), count({ createdAt: prevWin }),
    count({ 'telecallerMetrics.firstCallAt': win, ...ofToday }), count({ 'telecallerMetrics.firstCallAt': prevWin, ...ofPrev }),
    count({ 'milestones.connectedAt': win, ...ofToday }), count({ 'milestones.connectedAt': prevWin, ...ofPrev }),
    count({ $or: [{ demoBookedAt: win }, { 'milestones.demoAt': win }], ...ofToday }),
    count({ 'milestones.enrolledAt': win, ...ofToday }),
    Lead.aggregate([{ $match: { ...base, createdAt: win } }, { $group: { _id: '$priority', n: { $sum: 1 } } }]),
  ]);
  // Existing leads that enquired again today (came in before today): beside "new", never inside it.
  const reEnquired = await count({ createdAt: { $lt: w.start }, reEnquiries: { $elemMatch: { at: win } } });
  const priority = { hot: 0, warm: 0, cold: 0 } as Record<string, number>;
  for (const r of prioRows) if (r._id in priority) priority[r._id] = r.n;

  // Time to first call, counted in office hours only: each owner's own first call, from the time
  // they were given the lead (a reassigned old lead counts from the reassignment, not from the enquiry).
  const firstCalls: any[] = await Lead.find({ ...base, ...ofToday, $and: [...(base.$and || []), ownerFirstCallIn(win)] })
    .select('createdAt assignment.assignedAt assignment.firstCallAt telecallerMetrics.firstCallAt').limit(3000).lean();
  const waits = firstCalls.map((l) => {
    const at = ownerFirstCallAt(l);
    return at ? minutes(at.getTime() - clockStart(new Date(l.assignment?.assignedAt || l.createdAt), oh).getTime()) : null;
  }).filter((m): m is number => m !== null).sort((a, b) => a - b);
  const avgFirstCallMin = waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : null;
  const medianFirstCallMin = waits.length ? waits[Math.floor(waits.length / 2)] : null;

  // Waiting to be called: open, not called by its current owner yet, given to them (or enquired)
  // in the last few days. Hot first, then the longest wait. A reassigned lead waits from the reassignment.
  // Today-only: just today's leads (an older lead reassigned today is not on the board).
  const lookback = { $gte: todayOnly ? w.start : new Date(now.getTime() - WAIT_LOOKBACK_DAYS * 86_400_000) };
  const waitingRows: any[] = (await Lead.find({
    ...base, ...(todayOnly ? { createdAt: { $gte: w.start } } : {}), 'milestones.lostAt': null, 'milestones.enrolledAt': null,
    $or: [
      { 'telecallerMetrics.firstCallAt': null, createdAt: lookback },
      { assignedTo: { $ne: null }, 'assignment.firstCallAt': null, 'assignment.assignedAt': lookback },
    ],
  }).select('name phone priority courseInterest source sourceDetails.campaignName utmParams.campaign assignedTo createdAt assignment.assignedAt assignment.firstCallAt telecallerMetrics.firstCallAt')
    .populate('assignedTo', 'firstName lastName email isSystemUser').limit(500).lean())
    // Leads parked with the System counsellor are nobody's call.
    .filter((l: any) => !l.assignedTo?.isSystemUser)
    .filter((l: any) => (l.assignedTo ? !ownerFirstCallAt(l) : !l.telecallerMetrics?.firstCallAt));
  const waiting = waitingRows.map((l) => {
    const since = new Date((l.assignedTo && l.assignment?.assignedAt) || l.createdAt);
    const reassigned = since.getTime() - new Date(l.createdAt).getTime() > 60_000 && !!l.telecallerMetrics?.firstCallAt;
    const from = clockStart(since, oh);
    const waitMin = from > now ? 0 : minutes(now.getTime() - from.getTime());
    return {
      assignedAt: since, reassigned,
      id: String(l._id), name: l.name || 'New lead', phone: l.phone || '', priority: l.priority || 'warm', course: (l.courseInterest || [])[0] || '',
      source: l.source || '', campaign: l.sourceDetails?.campaignName || l.utmParams?.campaign || '', ownerId: l.assignedTo?._id ? String(l.assignedTo._id) : null,
      owner: ownerName(l.assignedTo), createdAt: l.createdAt, waitMin, clockStartsAt: from > now ? from : null,
      // The exact moment the wait began (after-hours leads: the office opening), so a screen can count seconds.
      waitStartsAt: from,
      level: waitMin >= RED_MIN ? 'red' : waitMin >= AMBER_MIN ? 'amber' : 'ok',
    };
  }).sort((a, b) => (RANK[b.priority] || 0) - (RANK[a.priority] || 0) || b.waitMin - a.waitMin || new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  // The feed: today's newest leads.
  // Today's new leads and the old leads that enquired again today ("Re-enquired"), newest first.
  const feedRows: any[] = await Lead.find({ ...base, $or: [{ createdAt: win }, { lastReEnquiryAt: win }] })
    .select('name priority courseInterest source sourceDetails.campaignName utmParams.campaign assignedTo createdAt lastReEnquiryAt reEnquiries telecallerMetrics.firstCallAt priorityAuto.facts')
    .populate('assignedTo', 'firstName lastName email').sort({ lastEnquiryAt: -1, createdAt: -1 }).limit(30).lean();
  const feed = feedRows.map((l) => {
    const back = !!l.lastReEnquiryAt && new Date(l.lastReEnquiryAt) >= w.start && new Date(l.createdAt) < w.start;
    const last: any = back ? (l.reEnquiries || []).slice(-1)[0] : null;
    return {
      id: String(l._id), name: l.name || 'New lead', priority: l.priority || 'warm', course: (l.courseInterest || [])[0] || '', source: l.source || '',
      campaign: (back && last?.campaignName) || l.sourceDetails?.campaignName || l.utmParams?.campaign || '', owner: ownerName(l.assignedTo),
      createdAt: back ? l.lastReEnquiryAt : l.createdAt,
      // Their first call was on the old enquiry; today's return has its own "Re-enquired" pill.
      calledAt: back ? null : l.telecallerMetrics?.firstCallAt || null, year: l.priorityAuto?.facts?.year || null, degree: l.priorityAuto?.facts?.degree || null,
      ...(back ? { reEnquired: { firstAt: l.createdAt, channel: last?.channel || null, wasLost: !!last?.wasLost, lostDays: last?.lostDays ?? null, reopened: !!last?.reopened } } : {}),
    };
  }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  // Leads by hour (local), today against the previous working day's window.
  const hourOf = (d: Date) => localParts(d, w.timezone).hh;
  const [todayTimes, prevTimes] = await Promise.all([
    Lead.find({ ...base, createdAt: win }).select('createdAt').limit(5000).lean(),
    Lead.find({ ...base, createdAt: inWin(w.prevStart, w.start) }).select('createdAt').limit(5000).lean(),
  ]);
  const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: h, today: 0, previous: 0 }));
  for (const l of todayTimes as any[]) hourly[hourOf(new Date(l.createdAt))].today++;
  for (const l of prevTimes as any[]) hourly[hourOf(new Date(l.createdAt))].previous++;

  // Sources and campaigns of today's leads.
  const sources = (await Lead.aggregate([
    { $match: { ...base, createdAt: win } },
    { $group: { _id: { source: { $ifNull: ['$source', 'other'] }, campaign: { $ifNull: ['$sourceDetails.campaignName', { $ifNull: ['$utmParams.campaign', ''] }] } }, n: { $sum: 1 }, hot: { $sum: { $cond: [{ $eq: ['$priority', 'hot'] }, 1, 0] } } } },
    { $sort: { n: -1 } }, { $limit: 15 },
  ])).map((r: any) => ({ source: r._id.source, campaign: r._id.campaign || '', leads: r.n, hot: r.hot }));

  // Counsellor cards: everyone who takes leads (admin view); for a manager their team; else just the viewer.
  const scoped = scope.assignedTo;
  const scopedIds: string[] = !scoped ? [] : scoped.$in ? scoped.$in.map(String) : [String(scoped)];
  const people: any[] = !viewer.personal
    ? (await listCounsellors(String(tenantId))) as any[]
    : await User.find({ _id: { $in: (scopedIds.length ? scopedIds : [viewer.id]).map(oid) } }).select('firstName lastName email').lean();
  const ids = people.map((u) => oid(u._id));
  const [assignedRows, firstCallRows, connectedRows, actionRows, presence] = await Promise.all([
    Lead.aggregate([{ $match: { ...base, assignedTo: { $in: ids }, ...(todayOnly ? { createdAt: win } : { $or: [{ 'assignment.assignedAt': win }, { createdAt: win }] }) } }, { $group: { _id: '$assignedTo', n: { $sum: 1 } } }]),
    Lead.aggregate([{ $match: { ...base, ...ofToday, assignedTo: { $in: ids }, $and: [...(base.$and || []), ownerFirstCallIn(win)] } }, { $group: { _id: '$assignedTo', n: { $sum: 1 } } }]),
    Lead.aggregate([{ $match: { ...base, ...ofToday, assignedTo: { $in: ids }, 'milestones.connectedAt': win } }, { $group: { _id: '$assignedTo', n: { $sum: 1 } } }]),
    Lead.aggregate([
      { $match: { ...base, updatedAt: { $gte: w.start } } },
      { $unwind: '$activities' },
      { $match: { 'activities.createdAt': { $gte: w.start }, 'activities.createdBy': { $in: ids }, 'activities.type': { $in: ['call', 'note', 'whatsapp', 'email', 'meeting', 'status_change'] } } },
      { $sort: { 'activities.createdAt': -1 } },
      { $group: { _id: '$activities.createdBy', calls: { $sum: { $cond: [{ $eq: ['$activities.type', 'call'] }, 1, 0] } }, actions: { $sum: 1 },
        lastAt: { $first: '$activities.createdAt' }, lastType: { $first: '$activities.type' }, lastLead: { $first: '$name' } } },
    ]),
    StaffPresence.find({ tenantId: t, userId: { $in: ids }, day: istDay(now) }).select('userId lastSeenAt activeSeconds').lean(),
  ]);
  const by = (rows: any[]) => new Map(rows.map((r) => [String(r._id), r]));
  const A = by(assignedRows), F = by(firstCallRows), C = by(connectedRows), X = by(actionRows);
  const P = new Map((presence as any[]).map((r) => [String(r.userId), r]));
  const counsellors = people.map((u) => {
    const id = String(u._id); const x: any = X.get(id); const pr: any = P.get(id);
    const mine = waiting.filter((l) => l.ownerId === id);
    return {
      id, name: ownerName(u), online: !!(pr?.lastSeenAt && now.getTime() - new Date(pr.lastSeenAt).getTime() < ONLINE_MS),
      lastSeenAt: pr?.lastSeenAt || null, activeMinutes: pr ? Math.round((pr.activeSeconds || 0) / 60) : 0,
      assigned: A.get(id)?.n || 0, firstCalls: F.get(id)?.n || 0, calls: x?.calls || 0, actions: x?.actions || 0, connected: C.get(id)?.n || 0,
      waiting: mine.length, overdue: mine.filter((l) => l.level === 'red').length,
      last: x ? { at: x.lastAt, type: x.lastType, lead: x.lastLead } : null,
    };
  }).sort((a, b) => Number(b.online) - Number(a.online) || b.overdue - a.overdue || b.calls - a.calls || String(a.name).localeCompare(String(b.name)));

  return {
    now, personal: viewer.personal,
    window: { start: w.start, open: w.open, close: w.close, officeOpenNow: w.officeOpenNow, usesOfficeHours: w.usesOfficeHours, timezone: w.timezone },
    thresholds: { amber: AMBER_MIN, red: RED_MIN },
    totals: {
      created, createdPrev, reEnquired, called, calledPrev, connected, connectedPrev, demos, enrolled, priority,
      notCalled: waiting.filter((l) => new Date(l.createdAt) >= w.start).length,
      waitingAll: waiting.length, overdue: waiting.filter((l) => l.level === 'red').length,
      avgFirstCallMin, medianFirstCallMin, afterHours: w.open ? await count({ createdAt: inWin(w.start, w.open < now ? w.open : now) }) : 0,
    },
    waiting: waiting.slice(0, 60),
    feed, hourly, sources, counsellors,
  };
}
