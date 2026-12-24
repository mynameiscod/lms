/**
 * Live Dashboard → TV mode (2026-12-22). The slides need a little more than the normal page: what
 * each counsellor is doing right now, what they missed today, their calls by hour, and today's
 * funnel. Asked for only by the TV (GET /leads/live?tv=1), so the normal page costs what it did.
 *
 * "Right now" is read from what the app records, not from the phone:
 *   on call     pressed Call less than 30 min ago and has not saved the outcome yet
 *   following up  sent / opened WhatsApp or email in the last 3 min
 *   idle        in today (online) but no call, note, message or stage change for `idleMin` minutes
 *   offline     not seen in the app for 3 min (or not at all today)
 *   free        anything else
 *
 * "Missed today" per counsellor: their new leads waiting 15+ min, follow-ups that were due today
 * and are still open, and first calls made 15+ min after they were given the lead.
 *
 * Counsellors shown (v2, 2026-12-23): only the members of Leads → Lead Assignment who are switched on
 * as available. An institute that has not set Lead Assignment up sees everyone who can take leads.
 * The team totals (new leads, called, funnel, waiting) still count every lead.
 *
 * SLA (2026-12-23): every new lead gets its first call within SLA_MIN (5) minutes of being given to
 * someone (after-hours leads: of the office opening). Compliance = called in time ÷ (all first calls
 * today + leads still waiting past the limit). A lead still inside its 5 minutes is not counted yet.
 *
 * The whole answer is kept for 5 s per institute and viewer scope, so many screens share one read.
 */
import mongoose from 'mongoose';
import Lead from '../models/Lead';
import LeadLiveTvConfig from '../models/LeadLiveTvConfig';
import LeadAssignmentConfig from '../models/LeadAssignmentConfig';
import { liveSnapshot, liveWindow, RED_MIN, AMBER_MIN } from './leadLive';
import { savedOfficeHours } from './workflow/officeHoursStore';
import { ownerFirstCallAt, ownerFirstCallIn } from './leadFirstCallService';
import { clockStart, localParts } from './workflow/officeHours';

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const minutes = (ms: number) => Math.max(0, Math.round(ms / 60_000));
const OPEN_CALL_MS = 30 * 60_000;
const FOLLOW_MS = 3 * 60_000;
const ONLINE_MS = 3 * 60_000;
const CACHE_MS = 5_000;

/* ── Settings ─────────────────────────────────────────────────────────────── */
export type TvSound = 'buzzer' | 'chime' | 'off';
export interface TvSettings {
  callTargetOn: boolean; callTarget: number; idleMin: number; popupOn: boolean; chimeOn: boolean;
  sound: TvSound; volume: number; repeatBuzz: boolean; quotesOn: boolean; quotes: string[];
  slides: { team: number; now: number; board: number; sla: number; waiting: number; person: number };
}
export const DEFAULT_TV_SETTINGS: TvSettings = {
  callTargetOn: false, callTarget: 20, idleMin: 15, popupOn: true, chimeOn: true,
  sound: 'buzzer', volume: 80, repeatBuzz: true, quotesOn: true, quotes: [],
  slides: { team: 20, now: 20, board: 15, sla: 15, waiting: 15, person: 12 },
};
const settingsCache = new Map<string, { at: number; v: TvSettings }>();
export const forgetTvSettings = (tenantId: any) => settingsCache.delete(String(tenantId));

export async function tvSettings(tenantId: any): Promise<TvSettings> {
  const k = String(tenantId);
  const hit = settingsCache.get(k);
  if (hit && Date.now() - hit.at < 30_000) return hit.v;
  const d: any = await LeadLiveTvConfig.findOne({ tenantId: oid(tenantId) }).lean();
  const v: TvSettings = d ? {
    callTargetOn: !!d.callTargetOn, callTarget: d.callTarget ?? 20, idleMin: d.idleMin ?? 15,
    popupOn: d.popupOn !== false, chimeOn: d.chimeOn !== false,
    // A screen saved before v2 with the chime off stays silent.
    sound: d.sound || (d.chimeOn === false ? 'off' : 'buzzer'),
    volume: d.volume ?? 80, repeatBuzz: d.repeatBuzz !== false, quotesOn: d.quotesOn !== false,
    quotes: Array.isArray(d.quotes) ? d.quotes : [],
    slides: { ...DEFAULT_TV_SETTINGS.slides, ...(d.slides || {}) },
  } : DEFAULT_TV_SETTINGS;
  settingsCache.set(k, { at: Date.now(), v });
  return v;
}

const int = (v: any, min: number, max: number, dflt: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};

/** Saves what was sent (unknown keys ignored, numbers kept in range) and returns the result. */
export async function saveTvSettings(tenantId: any, body: any, by?: any): Promise<TvSettings> {
  const cur = await tvSettings(tenantId);
  const b = body || {};
  const s = b.slides || {};
  const sound: TvSound = ['buzzer', 'chime', 'off'].includes(b.sound) ? b.sound : cur.sound;
  const quotes = Array.isArray(b.quotes)
    ? b.quotes.filter((q: any) => typeof q === 'string').map((q: string) => q.replace(/\s+/g, ' ').trim().slice(0, 160)).filter(Boolean).slice(0, 50)
    : cur.quotes;
  const next: TvSettings = {
    callTargetOn: typeof b.callTargetOn === 'boolean' ? b.callTargetOn : cur.callTargetOn,
    callTarget: b.callTarget !== undefined ? int(b.callTarget, 1, 500, cur.callTarget) : cur.callTarget,
    idleMin: b.idleMin !== undefined ? int(b.idleMin, 3, 240, cur.idleMin) : cur.idleMin,
    popupOn: typeof b.popupOn === 'boolean' ? b.popupOn : cur.popupOn,
    chimeOn: sound !== 'off',
    sound,
    volume: b.volume !== undefined ? int(b.volume, 0, 100, cur.volume) : cur.volume,
    repeatBuzz: typeof b.repeatBuzz === 'boolean' ? b.repeatBuzz : cur.repeatBuzz,
    quotesOn: typeof b.quotesOn === 'boolean' ? b.quotesOn : cur.quotesOn,
    quotes,
    slides: Object.fromEntries((Object.keys(DEFAULT_TV_SETTINGS.slides) as (keyof TvSettings['slides'])[])
      .map((k) => [k, s[k] !== undefined ? int(s[k], 5, 300, cur.slides[k]) : cur.slides[k]])) as TvSettings['slides'],
  };
  await LeadLiveTvConfig.updateOne(
    { tenantId: oid(tenantId) },
    { $set: { ...next, ...(by && mongoose.isValidObjectId(String(by)) ? { updatedBy: oid(by) } : {}) } },
    { upsert: true },
  );
  settingsCache.delete(String(tenantId));
  return next;
}

/* ── The TV snapshot ──────────────────────────────────────────────────────── */
export type TvStatus = 'call' | 'follow' | 'idle' | 'free' | 'off';
const ACTION_TYPES = ['call', 'note', 'whatsapp', 'email', 'meeting', 'status_change'];
const snapCache = new Map<string, { at: number; v: Promise<any> }>();

export function tvSnapshot(tenantId: any, scope: Record<string, any>, viewer: { id: string; personal: boolean }, now?: Date) {
  // Tests pass `now`; the live page never does, so only live reads are shared.
  if (now) return buildTv(tenantId, scope, viewer, now);
  const key = `${tenantId}|${viewer.personal ? viewer.id : 'all'}|${JSON.stringify(scope)}`;
  const hit = snapCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.v;
  const v = buildTv(tenantId, scope, viewer, new Date());
  snapCache.set(key, { at: Date.now(), v });
  v.catch(() => snapCache.delete(key));
  if (snapCache.size > 200) for (const [k, e] of snapCache) if (Date.now() - e.at > CACHE_MS) snapCache.delete(k);
  return v;
}

/** The members of Lead Assignment who are switched on, or null when the institute has none set up. */
async function assignmentTeam(tenantId: any): Promise<Set<string> | null> {
  const cfg: any = await LeadAssignmentConfig.findOne({ tenantId: oid(tenantId) }).select('members').lean();
  const on = ((cfg?.members || []) as any[]).filter((m) => m.available !== false).map((m) => String(m.userId));
  // Members listed but all on leave: nobody to show (not everyone).
  return (cfg?.members || []).length ? new Set(on) : null;
}

async function buildTv(tenantId: any, scope: Record<string, any>, viewer: { id: string; personal: boolean }, now: Date) {
  const [full, settings, oh, team] = await Promise.all([
    // The TV is a daily report: only leads that came in today (follow-ups due today still show).
    liveSnapshot(tenantId, scope, viewer, now, { todayOnly: true }), tvSettings(tenantId), savedOfficeHours(String(tenantId)), assignmentTeam(tenantId),
  ]);
  // Only the Lead Assignment team (when there is one); a counsellor's own view is always their own card.
  const live = team && !viewer.personal ? { ...full, counsellors: full.counsellors.filter((c: any) => team.has(c.id)) } : full;
  const w = liveWindow(now, oh);
  const t = oid(tenantId);
  const base: Record<string, any> = { tenantId: t, archivedAt: null, ...(Object.keys(scope).length ? { $and: [scope] } : {}) };
  const win = { $gte: w.start, $lte: now };
  const ids = live.counsellors.map((c: any) => oid(c.id));
  const tz = w.timezone;
  const dayEnd = w.close && w.close > now ? w.close : new Date(w.start.getTime() + 36 * 3_600_000);

  const cohort = { ...base, createdAt: win };
  const [fCalled, fConnected, fQualified, fDemo, fEnrolled, firstCalls, recent, hourRows, dueRows, laterRows] = await Promise.all([
    Lead.countDocuments({ ...cohort, 'telecallerMetrics.firstCallAt': { $ne: null } }),
    Lead.countDocuments({ ...cohort, 'milestones.connectedAt': { $ne: null } }),
    Lead.countDocuments({ ...cohort, 'milestones.qualifiedAt': { $ne: null } }),
    Lead.countDocuments({ ...cohort, $or: [{ demoBookedAt: { $ne: null } }, { 'milestones.demoAt': { $ne: null } }] }),
    Lead.countDocuments({ ...cohort, 'milestones.enrolledAt': { $ne: null } }),
    // Each owner's first call today on today's leads, with how long the lead waited for it.
    Lead.find({ ...cohort, $and: [...(base.$and || []), ownerFirstCallIn(win)] })
      .select('name assignedTo createdAt assignment.assignedAt assignment.firstCallAt telecallerMetrics.firstCallAt').limit(3000).lean(),
    // The last two actions of each counsellor today (what they are doing, and what they did before).
    Lead.aggregate([
      { $match: { ...base, updatedAt: { $gte: w.start } } },
      { $unwind: '$activities' },
      { $match: { 'activities.createdAt': { $gte: w.start, $lte: now }, 'activities.createdBy': { $in: ids }, 'activities.type': { $in: ACTION_TYPES } } },
      { $sort: { 'activities.createdAt': -1 } },
      { $group: { _id: '$activities.createdBy', acts: { $push: {
        at: '$activities.createdAt', type: '$activities.type', dialed: '$activities.metadata.dialed', outcome: '$activities.callOutcome',
        leadId: '$_id', lead: '$name', course: { $arrayElemAt: ['$courseInterest', 0] }, priority: '$priority',
      } } } },
      { $project: { acts: { $slice: ['$acts', 2] } } },
    ]),
    // Calls each counsellor logged today, by local hour.
    Lead.aggregate([
      { $match: { ...base, updatedAt: { $gte: w.start } } },
      { $unwind: '$activities' },
      { $match: { 'activities.createdAt': { $gte: w.start, $lte: now }, 'activities.createdBy': { $in: ids }, 'activities.type': 'call' } },
      { $group: { _id: { u: '$activities.createdBy', h: { $hour: { date: '$activities.createdAt', timezone: tz } } }, n: { $sum: 1 } } },
    ]),
    // Follow-ups that were due today and are still open (missed), and the ones still to come today.
    Lead.aggregate([
      { $match: { ...base, assignedTo: { $in: ids }, nextFollowUp: { $gte: w.start, $lt: now }, 'milestones.lostAt': null, 'milestones.enrolledAt': null } },
      { $sort: { nextFollowUp: 1 } },
      { $group: { _id: '$assignedTo', n: { $sum: 1 }, first: { $push: { name: '$name', at: '$nextFollowUp' } } } },
      { $project: { n: 1, first: { $slice: ['$first', 2] } } },
    ]),
    Lead.aggregate([
      { $match: { ...base, assignedTo: { $in: ids }, nextFollowUp: { $gte: now, $lt: dayEnd }, 'milestones.lostAt': null, 'milestones.enrolledAt': null } },
      { $group: { _id: '$assignedTo', n: { $sum: 1 }, next: { $min: '$nextFollowUp' } } },
    ]),
  ]);

  // First calls: the team's by hour, and each owner's late ones.
  const hourlyCalled = Array.from({ length: 24 }, () => 0);
  const late = new Map<string, { name: string; waited: number }[]>();
  const SLA_MIN = AMBER_MIN;
  const slaBy = new Map<string, { met: number; total: number }>();
  const slaRows: any[] = [];
  const nameOf = new Map((full.counsellors as any[]).map((c) => [c.id, c.name]));
  const tally = (owner: string, met: boolean) => {
    if (!owner) return;
    const x = slaBy.get(owner) || { met: 0, total: 0 };
    x.total++; if (met) x.met++;
    slaBy.set(owner, x);
  };
  const waitsBy = new Map<string, number[]>();
  for (const l of firstCalls as any[]) {
    const at = ownerFirstCallAt(l);
    if (!at || at < w.start || at > now) continue;
    hourlyCalled[localParts(at, tz).hh]++;
    const owner = l.assignedTo ? String(l.assignedTo) : '';
    if (!owner) continue;
    const received = new Date(l.assignment?.assignedAt || l.createdAt);
    const waited = minutes(at.getTime() - clockStart(received, oh).getTime());
    tally(owner, waited <= SLA_MIN);
    slaRows.push({ id: String(l._id), lead: l.name || 'Lead', ownerId: owner, owner: nameOf.get(owner) || null, receivedAt: received, firstCallAt: at, responseMin: waited, status: waited <= SLA_MIN ? 'met' : 'violated' });
    if (!waitsBy.has(owner)) waitsBy.set(owner, []);
    waitsBy.get(owner)!.push(waited);
    if (waited >= RED_MIN) {
      if (!late.has(owner)) late.set(owner, []);
      late.get(owner)!.push({ name: l.name || 'Lead', waited });
    }
  }

  // Still waiting: past the limit is already a miss; inside it, not counted yet.
  for (const l of live.waiting as any[]) {
    if (!l.ownerId || l.clockStartsAt) continue;
    const over = l.waitMin > SLA_MIN;
    if (over) tally(l.ownerId, false);
    slaRows.push({ id: l.id, lead: l.name, ownerId: l.ownerId, owner: l.owner, receivedAt: l.assignedAt || l.createdAt, firstCallAt: null, responseMin: l.waitMin, status: over ? 'violated' : 'waiting' });
  }
  const slaTeam = [...slaBy.values()].reduce((a, x) => ({ met: a.met + x.met, total: a.total + x.total }), { met: 0, total: 0 });
  const pct = (x?: { met: number; total: number }) => (x && x.total ? Math.round((x.met / x.total) * 100) : null);
  slaRows.sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());

  const R = new Map((recent as any[]).map((r) => [String(r._id), r.acts as any[]]));
  const H = new Map<string, number[]>();
  for (const r of hourRows as any[]) {
    const u = String(r._id.u);
    if (!H.has(u)) H.set(u, Array.from({ length: 24 }, () => 0));
    H.get(u)![r._id.h] = r.n;
  }
  const D = new Map((dueRows as any[]).map((r) => [String(r._id), r]));
  const L = new Map((laterRows as any[]).map((r) => [String(r._id), r]));

  const people: Record<string, any> = {};
  for (const c of live.counsellors as any[]) {
    const acts = R.get(c.id) || [];
    const last = acts[0] || null;
    const lastMs = last ? now.getTime() - new Date(last.at).getTime() : Infinity;
    const seenMs = c.lastSeenAt ? now.getTime() - new Date(c.lastSeenAt).getTime() : Infinity;
    const online = seenMs < ONLINE_MS || lastMs < ONLINE_MS;
    let status: TvStatus;
    let quietMin: number | null = last ? minutes(lastMs) : null;
    if (last && last.type === 'call' && last.dialed === true && !last.outcome && lastMs < OPEN_CALL_MS) status = 'call';
    else if (!online) status = 'off';
    else if (last && (last.type === 'whatsapp' || last.type === 'email') && lastMs < FOLLOW_MS) status = 'follow';
    else {
      // Quiet since their last action, or since the office opened (or since they came in) when there is none.
      const from = last ? new Date(last.at) : w.open && w.open < now ? w.open : null;
      const quiet = from ? minutes(now.getTime() - from.getTime()) : 0;
      quietMin = quiet;
      status = w.officeOpenNow && quiet >= settings.idleMin ? 'idle' : 'free';
    }
    const mineWaiting = (live.waiting as any[]).filter((l) => l.ownerId === c.id);
    const lateNew = mineWaiting.filter((l) => l.waitMin >= RED_MIN);
    const lateFirst = late.get(c.id) || [];
    const due: any = D.get(c.id);
    const later: any = L.get(c.id);
    const waits = waitsBy.get(c.id) || [];
    const fmt = (d: any) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: tz });
    const missedItems = [
      lateNew.length && { kind: 'new', n: lateNew.length, label: `New lead${lateNew.length > 1 ? 's' : ''} not called in ${RED_MIN} min`, detail: lateNew.slice(0, 2).map((l) => `${l.name} · ${l.waitMin} min`).join(', ') },
      due && { kind: 'followup', n: due.n, label: `Follow-up${due.n > 1 ? 's' : ''} not done on time`, detail: (due.first || []).map((f: any) => `${f.name} · due ${fmt(f.at)}`).join(', ') },
      lateFirst.length && { kind: 'late', n: lateFirst.length, label: `First call${lateFirst.length > 1 ? 's' : ''} after ${RED_MIN}+ min`, detail: lateFirst.slice(0, 2).map((l) => `${l.name} · ${l.waited} min`).join(', ') },
    ].filter(Boolean);
    people[c.id] = {
      status,
      online,
      inToday: !!c.lastSeenAt || !!last,
      since: last ? last.at : null,
      quietMin,
      now: last ? { leadId: String(last.leadId), lead: last.lead || 'Lead', course: last.course || '', priority: last.priority || '', type: last.type, at: last.at } : null,
      before: acts[1] ? { lead: acts[1].lead || 'Lead', type: acts[1].type, at: acts[1].at } : null,
      callsByHour: H.get(c.id) || Array.from({ length: 24 }, () => 0),
      sla: { ...(slaBy.get(c.id) || { met: 0, total: 0 }), pct: pct(slaBy.get(c.id)) },
      avgFirstCallMin: waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : null,
      missed: { total: lateNew.length + (due?.n || 0) + lateFirst.length, lateNew: lateNew.length, followUps: due?.n || 0, lateFirst: lateFirst.length },
      missedItems,
      followUpsLeft: later?.n || 0,
      nextFollowUpAt: later?.next || null,
    };
  }

  return {
    ...live,
    tv: {
      settings,
      funnel: [
        { key: 'created', label: 'New leads', n: live.totals.created },
        { key: 'called', label: 'Called', n: fCalled },
        { key: 'connected', label: 'Connected', n: fConnected },
        { key: 'qualified', label: 'Interested', n: fQualified },
        { key: 'demo', label: 'Demo booked', n: fDemo },
        { key: 'enrolled', label: 'Joined', n: fEnrolled },
      ],
      hourlyCalled,
      sla: { minutes: SLA_MIN, ...slaTeam, pct: pct(slaTeam), rows: slaRows.slice(0, 40) },
      missedFollowUps: Object.values(people).reduce((a: number, p: any) => a + p.missed.followUps, 0),
      people,
    },
  };
}
