/**
 * LEADS ANALYSIS (2026-12-24) — campaign by campaign: how many leads came, how far they got, why the
 * lost ones were lost, and who the leads are.
 *
 * DEFINITIONS (shown on the page too):
 *  - A campaign's leads are the people who filled its form between the dates: NEW leads (came in
 *    then) and leads that CAME BACK (already a lead, filled this campaign's form again then — see
 *    campaignVisits). Every number is where those leads are today: a lead that came in on 3 Dec and
 *    reserved a seat on 20 Dec counts as a seat.
 *  - A lead "reached" a step if Lead.milestones.<step>At is set (written once, never undone).
 *  - Lost = the lead's stage is a Lost stage now. Open = neither lost nor enrolled.
 *  - A campaign is its name (Meta campaign name, else utm_campaign), case ignored, so the same
 *    campaign from a Meta form and from the website is one row. Leads with neither = "No campaign".
 *  - Spend is Meta spend synced for the same days (AdSpendDaily) for the Meta campaigns of that
 *    name, plus the campaign ids of new leads that never came back (a returning lead used to keep
 *    its OLD campaign id under the new name, which added another campaign's spend). Shown only to
 *    people allowed to see spend.
 *  - "Since campaign started" = the first day Meta shows spend for it, else its first lead.
 *  - Loss reasons: whatever the counsellor picked or typed is put into ONE main group by the rules
 *    in lossGroupOf (the page lists every original text and the group it went to).
 *  - Education: read from the lead form's answers (the same reading as lead priority).
 */
import mongoose from 'mongoose';
import Lead from '../models/Lead';
import LeadStage from '../models/LeadStage';
import AdSpendDaily from '../models/AdSpendDaily';
import { milestoneFromLegacy } from '../config/leadMilestones';
import { getSpendByCampaign } from './metaAdSpendService';
import { degreeText, readDegree, yearOf } from './leadPriority/priorityRules';

const MAX_LEADS = 50_000;
const DAY = 86_400_000;
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : null);
const money = (n: number) => Math.round(n * 100) / 100;
const istDay = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);

export const STEPS = [
  { key: 'contacted', label: 'Contacted', field: 'contactingAt' },
  { key: 'connected', label: 'Connected', field: 'connectedAt' },
  { key: 'qualified', label: 'Qualified', field: 'qualifiedAt' },
  { key: 'demoBooked', label: 'Demo booked', field: 'demoAt' },
  { key: 'demoAttended', label: 'Demo attended', field: 'demoAttendedAt' },
  { key: 'seatReserved', label: 'Seat reserved', field: 'seatReservedAt' },
  { key: 'enrolled', label: 'Enrolled', field: 'enrolledAt' },
] as const;
type StepKey = typeof STEPS[number]['key'];

// ── Loss reasons: one main group per lost lead ───────────────────────────────

export const LOSS_GROUPS = [
  { key: 'unreachable_wrong', label: 'Unreachable · wrong number', unreachable: true },
  { key: 'unreachable_noanswer', label: 'Unreachable · no answer', unreachable: true },
  { key: 'unreachable_off', label: 'Unreachable · switched off', unreachable: true },
  { key: 'fee', label: "Fee / can't afford" },
  { key: 'eligibility', label: 'Not eligible' },
  { key: 'course', label: 'Course not a fit' },
  { key: 'location', label: 'Location / class mode' },
  { key: 'timing', label: 'Timing / not now' },
  { key: 'joined', label: 'Joined elsewhere' },
  { key: 'invalid', label: 'Duplicate / test lead' },
  { key: 'unclear', label: 'Not interested / unclear' },
] as const;
export type LossGroup = typeof LOSS_GROUPS[number]['key'];

const RULES: [RegExp, LossGroup][] = [
  [/wrong\s*(number|no)|invalid\s*(number|contact|no)|incorrect\s*number|blocked|marked\s*spam|does\s*n.?t\s*exist/i, 'unreachable_wrong'],
  [/duplicate|\btest\b|fake/i, 'invalid'],
  [/switch(ed)?\s*off|not\s*reachable|out\s*of\s*service|unreachable|not\s*in\s*service/i, 'unreachable_off'],
  [/no\s*response|not\s*respond|did\s*n.?t\s*respond|not\s*answer|no\s*answer|\brnr\b|not\s*picking|not\s*lifting|ringing|no\s*reply|not\s*replying|call\s*not\s*connect/i, 'unreachable_noanswer'],
  [/\bfee|afford|\bemi\b|\bcost|budget|money|financ|price|expensive|\bloan/i, 'fee'],
  [/joined|competitor|other\s*institute|another\s*institute|college.*program|university|free\s*alternative|youtube/i, 'joined'],
  [/eligib|not\s*(a\s*)?graduat|still\s*(in|studying)|\bage\b|qualification|10th|12th|\binter\b|intermediate/i, 'eligibility'],
  [/location|\bfar\b|distance|relocat|\bonline\b|\boffline\b|training\s*mode|class\s*mode|\bmode\b/i, 'location'],
  [/timing|\bbatch|\btime\b|job\s*conflict|working|later|not\s*ready|next\s*(month|year)|busy|personal|family|exam/i, 'timing'],
  [/course|relevant|placement|guarantee|job\s*only|only\s*job|different|quality/i, 'course'],
];
const BY_CATEGORY: Record<string, LossGroup> = { financial: 'fee', competitor: 'joined', timing: 'timing', quality: 'course', contact: 'unreachable_noanswer', other: 'unclear' };

/** The one main loss group for a lost lead, from the reason text (then its category). */
export function lossGroupOf(reason?: string | null, category?: string | null): LossGroup {
  const text = String(reason || '').trim();
  if (text) for (const [re, g] of RULES) if (re.test(text)) return g;
  if (category && BY_CATEGORY[category]) return BY_CATEGORY[category];
  return 'unclear';
}

// ── Who the lead is ──────────────────────────────────────────────────────────

export const EDUCATION_GROUPS = [
  { key: 'tenth', label: '10th passed' },
  { key: 'inter', label: 'Inter / 12th' },
  { key: 'diploma', label: 'Diploma' },
  { key: 'btech', label: 'B.Tech / BE / M.Tech' },
  { key: 'computer', label: 'MCA / BCA / B.Sc Computers' },
  { key: 'degree', label: 'Other degree (B.Com, B.Sc, BA…)' },
  { key: 'pg', label: 'PG (MBA, M.Sc, MA…)' },
  { key: 'other', label: 'Other answer' },
  { key: 'unknown', label: 'Not answered' },
] as const;
export type EducationGroup = typeof EDUCATION_GROUPS[number]['key'];

/** The education group from the lead form's answers. */
export function educationOf(customFields: any): EducationGroup {
  const text = degreeText(customFields);
  if (!text.trim()) return 'unknown';
  const w = ` ${text.toLowerCase().replace(/[^a-z0-9+]+/g, ' ')} `;
  const d = readDegree(text);
  if (d.degree === 'MCA' || d.degree === 'BCA' || d.degree === 'B.Sc Computers') return 'computer';
  if (d.degree === 'B.Tech / B.E' || d.degree === 'M.Tech') return 'btech';
  if (/ (diploma|polytechnic) /.test(w)) return 'diploma';
  if (/ (inter|intermediate|12th|puc|hsc|plus two|\+2) /.test(w)) return 'inter';
  if (/ (10th|ssc|tenth|matric|10 th) /.test(w)) return 'tenth';
  if (/ (mba|msc|m sc|ma|mcom|m com|pg|post graduat\w*|masters?) /.test(w)) return 'pg';
  if (d.degree || / (bcom|b com|ba|b a|bba|bsc|b sc|degree|graduat\w*|bachelor\w*|pharm\w*) /.test(w)) return 'degree';
  return 'other';
}

/** Pass-out year bucket, relative to this year. */
export function yearBucketOf(customFields: any, now = new Date()): { key: string; label: string; order: number } {
  const y = yearOf(customFields);
  const cur = Number(istDay(now).slice(0, 4));
  if (y == null) return { key: 'unknown', label: 'Not answered', order: 99 };
  if (y > cur) return { key: 'later', label: `${cur + 1} or later (still studying)`, order: 0 };
  if (y === cur) return { key: String(cur), label: `${cur} (final year)`, order: 1 };
  if (y >= cur - 2) return { key: String(y), label: String(y), order: 1 + (cur - y) };
  return { key: 'older', label: `${cur - 3} or earlier`, order: 10 };
}

const LOCATION_KEY = /city|location|district|town|place|area|state|native|where/i;
const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
/** Where the lead said they are (form answer, else the interests location). Empty = not given. */
export function locationOf(lead: any): string {
  const cf = lead?.customFields instanceof Map ? Object.fromEntries(lead.customFields) : (lead?.customFields || {});
  for (const [k, v] of Object.entries(cf)) {
    if (typeof v !== 'string' || !LOCATION_KEY.test(k) || /course|year|qualif|degree/i.test(k)) continue;
    const t = v.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
    if (t && t.length <= 60) return titleCase(t);
  }
  const loc = String(lead?.interests?.location || '').trim();
  return loc && loc.length <= 60 ? titleCase(loc) : '';
}

// ── Campaign identity ────────────────────────────────────────────────────────

export const NO_CAMPAIGN = 'none';
const campaignNameOf = (l: any) => String(l.sourceDetails?.campaignName || l.utmParams?.campaign || '').trim();
const keyOfName = (n: unknown) => { const t = String(n || '').trim(); return t ? `n:${t.toLowerCase()}` : NO_CAMPAIGN; };
export const campaignKeyOf = (l: any) => keyOfName(campaignNameOf(l));

export interface Visit { kind: 'new' | 'back'; at: Date; adId?: string; adName?: string; adSetName?: string }
/**
 * The campaigns a lead counts for between the dates, and how:
 *  - 'new': it came in then, under its campaign.
 *  - 'back': it was already a lead and filled that campaign's form again then (reEnquiries). A
 *    returning lead takes the new campaign's name but keeps its first date, so without this it was
 *    counted under the new campaign on its OLD date (a lead from May showed up as this campaign's
 *    "first lead") and was missing from the dates it actually came back in.
 * Older returns were sometimes saved without a campaign on the repeat: a lead that came in before
 * the dates, has its campaign name, no repeat naming it, and last enquired in the dates came back then.
 */
export function campaignVisits(l: any, from: Date, to: Date): Map<string, Visit> {
  const out = new Map<string, Visit>();
  const inRange = (d: any) => { if (!d) return false; const t = new Date(d).getTime(); return t >= from.getTime() && t <= to.getTime(); };
  const reps: any[] = Array.isArray(l.reEnquiries) ? l.reEnquiries : [];
  const cur = campaignKeyOf(l);
  const created = new Date(l.createdAt);
  if (inRange(created)) {
    // A repeat renames the lead's campaign; utm_campaign keeps the first one, so when a repeat named
    // the current campaign, the lead first came in through its utm campaign.
    const renamed = reps.some((r) => keyOfName(r.campaignName) === cur);
    const firstKey = renamed && keyOfName(l.utmParams?.campaign) !== NO_CAMPAIGN ? keyOfName(l.utmParams.campaign) : cur;
    const ad = firstKey === cur ? { adId: l.sourceDetails?.adId, adName: l.sourceDetails?.adName, adSetName: l.sourceDetails?.adSetName } : {};
    out.set(firstKey, { kind: 'new', at: created, ...ad });
  }
  for (const r of reps) {
    const k = keyOfName(r.campaignName);
    if (k === NO_CAMPAIGN || !inRange(r.at)) continue;
    const prev = out.get(k);
    if (prev?.kind === 'new') continue;
    // Several returns through one campaign in the dates: one lead, dated by the latest.
    if (!prev || new Date(r.at) > prev.at) out.set(k, { kind: 'back', at: new Date(r.at), adId: r.adId, adName: r.adName });
  }
  if (created < from && cur !== NO_CAMPAIGN && !out.has(cur) && !reps.some((r) => keyOfName(r.campaignName) === cur) && inRange(l.lastEnquiryAt)) {
    out.set(cur, { kind: 'back', at: new Date(l.lastEnquiryAt) });
  }
  return out;
}
/** Leads whose campaign id can be trusted for spend: they came in through it and never came back. */
const trustedCampaignId = (l: any) => (!l.reEnquiryCount && l.sourceDetails?.metaCampaignId ? String(l.sourceDetails.metaCampaignId) : null);

// ── Shared counting ──────────────────────────────────────────────────────────

interface Ctx { lostStages: Set<string>; enrolledStages: Set<string> }
const isLost = (l: any, c: Ctx) => c.lostStages.has(String(l.stageId));
const isEnrolled = (l: any) => !!l.milestones?.enrolledAt;

function tally(leads: any[], c: Ctx) {
  const steps = Object.fromEntries(STEPS.map((s) => [s.key, 0])) as Record<StepKey, number>;
  let lost = 0;
  for (const l of leads) {
    for (const s of STEPS) if (l.milestones?.[s.field]) steps[s.key]++;
    if (isLost(l, c)) lost++;
  }
  const enrolled = steps.enrolled;
  const open = leads.filter((l) => !isLost(l, c) && !isEnrolled(l)).length;
  return { leads: leads.length, ...steps, lost, open, enrolled };
}
/** tally() plus how many were new and how many came back. */
function tallyVisits(rows: { lead: any; visit: Visit }[], c: Ctx) {
  const back = rows.filter((r) => r.visit.kind === 'back').length;
  return { ...tally(rows.map((r) => r.lead), c), newLeads: rows.length - back, cameBack: back };
}

/** One breakdown row: a group of leads and how far they got. */
function groupRow(key: string, label: string, leads: any[], c: Ctx) {
  const t = tally(leads, c);
  const lostLeads = leads.filter((l) => isLost(l, c));
  const counts = new Map<string, number>();
  for (const l of lostLeads) { const g = lossGroupOf(l.lostReason, l.lostReasonCategory); counts.set(g, (counts.get(g) || 0) + 1); }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return {
    key, label, leads: t.leads,
    connected: t.connected, connectedPct: pct(t.connected, t.leads),
    qualified: t.qualified, seatReserved: t.seatReserved, enrolled: t.enrolled,
    lost: t.lost, lostPct: pct(t.lost, t.leads),
    topLostReason: top ? LOSS_GROUPS.find((g) => g.key === top[0])!.label : null,
  };
}

async function context(tenantId: string): Promise<Ctx> {
  const stages = await LeadStage.find({ tenantId: new mongoose.Types.ObjectId(tenantId) }).select('milestone category isLostStage').lean();
  const lostStages = new Set<string>(); const enrolledStages = new Set<string>();
  for (const s of stages as any[]) {
    const m = milestoneFromLegacy(s);
    if (m === 'lost') lostStages.add(String(s._id));
    if (m === 'enrolled') enrolledStages.add(String(s._id));
  }
  return { lostStages, enrolledStages };
}

export interface AnalysisInput { tenantId: string; scope: Record<string, any>; from: Date; to: Date; source?: string; course?: string; showSpend: boolean; canExport?: boolean }

const SELECT = 'name phone createdAt stageId assignedTo source milestones lostReason lostReasonCategory customFields interests.location priority '
  + 'sourceDetails.campaignName sourceDetails.metaCampaignId sourceDetails.adId sourceDetails.adName sourceDetails.adSetName utmParams.campaign '
  + 'telecallerMetrics.firstCallAt assignment.firstCallAt assignment.assignedAt reEnquiries reEnquiryCount lastEnquiryAt';
const VISIT_FIELDS = 'createdAt sourceDetails.campaignName sourceDetails.adId sourceDetails.adName sourceDetails.adSetName utmParams.campaign reEnquiries.at reEnquiries.campaignName reEnquiries.adId reEnquiries.adName reEnquiryCount lastEnquiryAt';

function baseFilter(i: AnalysisInput) {
  const range = { $gte: i.from, $lte: i.to };
  // Came in, or came back, in the dates (campaignVisits decides which campaign each counts for).
  // Each part in its own $and entry, so none can replace another's $or/$and (the role scope has them).
  const parts: any[] = [{ tenantId: new mongoose.Types.ObjectId(i.tenantId) }, { $or: [{ createdAt: range }, { 'reEnquiries.at': range }, { lastEnquiryAt: range }] }];
  if (i.scope && Object.keys(i.scope).length) parts.push(i.scope);
  if (i.source) parts.push({ source: String(i.source).slice(0, 60) });
  if (i.course) parts.push({ courseInterest: new RegExp(String(i.course).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') });
  return parts;
}

async function loadLeads(i: AnalysisInput, extra: any = {}, select = SELECT) {
  const parts = baseFilter(i);
  if (Object.keys(extra).length) parts.push(extra);
  const rows = await Lead.find({ $and: parts }).select(select).limit(MAX_LEADS + 1).lean();
  return { leads: rows.slice(0, MAX_LEADS), truncated: rows.length > MAX_LEADS };
}

type Spend = Awaited<ReturnType<typeof getSpendByCampaign>>[number];
function spendFor(ids: Set<string>, name: string, spend: Spend[], used?: Set<string>) {
  let total = 0; let found = false;
  for (const s of spend) {
    if ((s.campaignId && ids.has(s.campaignId)) || s.campaignName.trim().toLowerCase() === name.toLowerCase()) {
      if (used?.has(s.campaignId)) continue;
      used?.add(s.campaignId); total += s.spend; found = true;
    }
  }
  return found ? money(total) : null;
}
const per = (spend: number | null, n: number) => (spend !== null && n ? money(spend / n) : null);
const FIT = new Set<EducationGroup>(['btech', 'computer', 'degree', 'pg', 'diploma']);

// ── All campaigns ────────────────────────────────────────────────────────────

export async function campaignList(i: AnalysisInput) {
  const c = await context(i.tenantId);
  const { leads, truncated } = await loadLeads(i, {}, `stageId source milestones customFields sourceDetails.metaCampaignId sourceDetails.platform ${VISIT_FIELDS}`);
  // Loaded for everyone (Meta's spelling of a name); the money goes out only with showSpend.
  const spend = await getSpendByCampaign(i.tenantId, i.from, i.to).catch(() => [] as Spend[]);
  const groups = new Map<string, { name: string; metaName: boolean; ids: Set<string>; sources: Map<string, number>; rows: { lead: any; visit: Visit }[] }>();
  const counted: any[] = [];
  for (const l of leads) {
    const visits = campaignVisits(l, i.from, i.to);
    if (visits.size) counted.push(l);
    for (const [key, visit] of visits) {
      const g = groups.get(key) || { name: '', metaName: false, ids: new Set<string>(), sources: new Map(), rows: [] };
      if (visit.kind === 'new') { const id = trustedCampaignId(l); if (id) g.ids.add(id); }
      // Show the Meta spelling of the name when there is one (utm_campaign is often lower case).
      const own = key !== NO_CAMPAIGN && keyOfName(l.sourceDetails?.campaignName) === key ? String(l.sourceDetails.campaignName).trim() : '';
      const fromRep = (l.reEnquiries || []).map((r: any) => String(r.campaignName || '').trim()).find((n: string) => keyOfName(n) === key) || '';
      if (own && !g.metaName) { g.name = own; g.metaName = true; } else if (!g.name) {
        const utm = keyOfName(l.utmParams?.campaign) === key ? String(l.utmParams?.campaign || '').trim() : '';
        g.name = key === NO_CAMPAIGN ? 'No campaign' : own || fromRep || utm || key.slice(2);
      }
      g.sources.set(l.source || 'other', (g.sources.get(l.source || 'other') || 0) + 1);
      g.rows.push({ lead: l, visit });
      groups.set(key, g);
    }
  }
  const used = new Set<string>();
  const rows = [...groups.entries()].map(([key, g]) => {
    const t = tallyVisits(g.rows, c);
    const gl = g.rows.map((r) => r.lead);
    const sp = key === NO_CAMPAIGN || !i.showSpend ? null : spendFor(g.ids, g.name, spend, used);
    const fit = gl.filter((l) => FIT.has(educationOf(l.customFields))).length;
    const known = gl.filter((l) => educationOf(l.customFields) !== 'unknown').length;
    return {
      key, name: key === NO_CAMPAIGN ? 'No campaign' : (g.metaName ? g.name : spend.find((x) => keyOfName(x.campaignName) === key)?.campaignName.trim() || g.name),
      sources: [...g.sources.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s).slice(0, 3),
      leads: t.leads, newLeads: t.newLeads, cameBack: t.cameBack,
      connected: t.connected, connectedPct: pct(t.connected, t.leads),
      lost: t.lost, lostPct: pct(t.lost, t.leads),
      seatReserved: t.seatReserved, seatReservedPct: pct(t.seatReserved, t.leads),
      enrolled: t.enrolled, enrolledPct: pct(t.enrolled, t.leads), open: t.open,
      fitPct: pct(fit, known), educationKnown: known,
      ...(i.showSpend ? { spend: sp, costPerLead: per(sp, t.leads), costPerAdmission: per(sp, t.enrolled) } : {}),
    };
  }).sort((a, b) => (a.key === NO_CAMPAIGN ? 1 : b.key === NO_CAMPAIGN ? -1 : b.leads - a.leads));
  return { range: { from: i.from, to: i.to }, truncated, showSpend: i.showSpend, canExport: !!i.canExport, total: tally(counted, c), campaigns: rows };
}

// ── One campaign ─────────────────────────────────────────────────────────────

function campaignFilter(key: string) {
  if (key === NO_CAMPAIGN) {
    return { $and: [{ $or: [{ 'sourceDetails.campaignName': { $in: [null, ''] } }, { 'sourceDetails.campaignName': { $exists: false } }] }, { $or: [{ 'utmParams.campaign': { $in: [null, ''] } }, { 'utmParams.campaign': { $exists: false } }] }] };
  }
  const name = key.replace(/^n:/, '');
  const re = new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
  return { $or: [{ 'sourceDetails.campaignName': re }, { 'sourceDetails.campaignName': { $in: [null, ''] }, 'utmParams.campaign': re }, { 'sourceDetails.campaignName': { $exists: false }, 'utmParams.campaign': re }, { 'reEnquiries.campaignName': re }] };
}

const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

const exactI = (n: string) => new RegExp(`^\\s*${n.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
/**
 * When the campaign started, for "Since campaign started": the first day Meta shows spend for it,
 * else its first lead (a new one, or the first time somebody came back through it). Not the oldest
 * lead carrying its name: a lead from May that came back through it in December carries the name.
 */
async function campaignStart(i: AnalysisInput, key: string, name: string, ids: Set<string>): Promise<Date | null> {
  const tid = new mongoose.Types.ObjectId(i.tenantId);
  if (key !== NO_CAMPAIGN) {
    const sp: any = await AdSpendDaily.findOne({ tenantId: tid, spend: { $gt: 0 }, $or: [{ campaignName: exactI(name) }, ...(ids.size ? [{ campaignId: { $in: [...ids] } }] : [])] })
      .sort({ day: 1 }).select('day date').lean();
    if (sp?.date) return new Date(sp.date);
    if (sp?.day) return new Date(`${sp.day}T00:00:00+05:30`);
  }
  const scope = i.scope && Object.keys(i.scope).length ? [i.scope] : [];
  const fresh: any = await Lead.findOne({ $and: [{ tenantId: tid }, ...scope, campaignFilter(key), { $or: [{ reEnquiryCount: { $in: [0, null] } }, { reEnquiryCount: { $exists: false } }] }] })
    .sort({ createdAt: 1 }).select('createdAt').lean();
  let at: Date | null = fresh?.createdAt ? new Date(fresh.createdAt) : null;
  if (key !== NO_CAMPAIGN) {
    const rows = await Lead.aggregate([
      { $match: { $and: [{ tenantId: tid }, ...scope, { 'reEnquiries.campaignName': exactI(name) }] } },
      { $unwind: '$reEnquiries' }, { $match: { 'reEnquiries.campaignName': exactI(name) } },
      { $group: { _id: null, at: { $min: '$reEnquiries.at' } } },
    ]);
    const back = rows[0]?.at ? new Date(rows[0].at) : null;
    if (back && (!at || back < at)) at = back;
  }
  return at;
}

export async function campaignReport(i: AnalysisInput & { key: string; compare?: boolean }) {
  const key = i.key === NO_CAMPAIGN ? NO_CAMPAIGN : `n:${i.key.replace(/^n:/, '').trim().toLowerCase()}`;
  const c = await context(i.tenantId);
  const { leads: all, truncated } = await loadLeads(i, campaignFilter(key));
  // The query is a superset: keep the leads that came in, or came back, through this campaign in the dates.
  const visitRows = all.map((lead) => ({ lead, visit: campaignVisits(lead, i.from, i.to).get(key) })).filter((r): r is { lead: any; visit: Visit } => !!r.visit);
  const leads = visitRows.map((r) => r.lead);
  const visitOf = new Map<any, Visit>(visitRows.map((r) => [r.lead, r.visit]));
  const t = tallyVisits(visitRows, c);
  const name = key === NO_CAMPAIGN ? 'No campaign' : (leads.map((l) => String(l.sourceDetails?.campaignName || '').trim()).find((n) => keyOfName(n) === key)
    || leads.flatMap((l) => (l.reEnquiries || []).map((r: any) => String(r.campaignName || '').trim())).find((n) => keyOfName(n) === key)
    || leads.map(campaignNameOf).find(Boolean) || key.slice(2));
  const ids = new Set<string>(visitRows.filter((r) => r.visit.kind === 'new').map((r) => trustedCampaignId(r.lead)).filter((x): x is string => !!x));
  const startedAt = await campaignStart(i, key, name, ids);

  // Previous period of the same length, for ▲/▼.
  let previous: ReturnType<typeof tallyVisits> | null = null;
  if (i.compare !== false) {
    const len = i.to.getTime() - i.from.getTime();
    const pFrom = new Date(i.from.getTime() - len - 1); const pTo = new Date(i.from.getTime() - 1);
    const p = await loadLeads({ ...i, from: pFrom, to: pTo }, campaignFilter(key), `stageId milestones ${VISIT_FIELDS}`);
    previous = tallyVisits(p.leads.map((lead) => ({ lead, visit: campaignVisits(lead, pFrom, pTo).get(key) })).filter((r): r is { lead: any; visit: Visit } => !!r.visit), c);
  }

  // Funnel: every step as a share of all leads.
  const funnel = [{ key: 'leads', label: 'Leads', count: t.leads, pct: t.leads ? 100 : null },
    ...STEPS.map((s) => ({ key: s.key, label: s.label, count: t[s.key], pct: pct(t[s.key], t.leads) }))];

  // Loss reasons, and every original text so the grouping can be checked.
  const lostLeads = leads.filter((l) => isLost(l, c));
  const lossCount = new Map<string, number>();
  const originals = new Map<string, { text: string; group: LossGroup; count: number }>();
  for (const l of lostLeads) {
    const g = lossGroupOf(l.lostReason, l.lostReasonCategory);
    lossCount.set(g, (lossCount.get(g) || 0) + 1);
    const text = String(l.lostReason || '').trim() || (l.lostReasonCategory ? `(category: ${l.lostReasonCategory})` : '(no reason written)');
    const k = `${text.toLowerCase()}|${g}`;
    const o = originals.get(k) || { text, group: g, count: 0 };
    o.count++; originals.set(k, o);
  }
  const lossReasons = LOSS_GROUPS.map((g) => ({ key: g.key, label: g.label, unreachable: 'unreachable' in g, count: lossCount.get(g.key) || 0, pct: pct(lossCount.get(g.key) || 0, lostLeads.length) }))
    .filter((r) => r.count > 0).sort((a, b) => b.count - a.count);
  const groupLabel = (g: LossGroup) => LOSS_GROUPS.find((x) => x.key === g)!.label;
  const reasonTexts = [...originals.values()].sort((a, b) => b.count - a.count).slice(0, 60).map((o) => ({ text: o.text, group: groupLabel(o.group), count: o.count }));

  // Who the leads are.
  const byGroup = <K extends string>(keyOf: (l: any) => K) => { const m = new Map<K, any[]>(); for (const l of leads) { const k = keyOf(l); m.set(k, [...(m.get(k) || []), l]); } return m; };
  const edu = byGroup((l) => educationOf(l.customFields));
  const education = EDUCATION_GROUPS.filter((g) => edu.has(g.key)).map((g) => ({ ...groupRow(g.key, g.label, edu.get(g.key)!, c), share: pct(edu.get(g.key)!.length, t.leads) }));
  const yb = new Map<string, { label: string; order: number; leads: any[] }>();
  for (const l of leads) { const b = yearBucketOf(l.customFields); const cur = yb.get(b.key) || { label: b.label, order: b.order, leads: [] }; cur.leads.push(l); yb.set(b.key, cur); }
  const passoutYear = [...yb.entries()].sort((a, b) => a[1].order - b[1].order).map(([k, v]) => ({ ...groupRow(k, v.label, v.leads, c), share: pct(v.leads.length, t.leads) }));
  const loc = byGroup((l) => locationOf(l) || '');
  const locSorted = [...loc.entries()].filter(([k]) => k).sort((a, b) => b[1].length - a[1].length);
  const location = [
    ...locSorted.slice(0, 8).map(([k, ls]) => groupRow(k, k, ls, c)),
    ...(locSorted.length > 8 ? [groupRow('other', 'Other places', locSorted.slice(8).flatMap(([, ls]) => ls), c)] : []),
    ...(loc.get('') ? [groupRow('unknown', 'Not given', loc.get('')!, c)] : []),
  ];
  const pr = byGroup((l) => (['hot', 'warm', 'cold'].includes(l.priority) ? l.priority : 'none'));
  const priority = (['hot', 'warm', 'cold', 'none'] as const).filter((p) => pr.has(p)).map((p) => groupRow(p, p === 'none' ? 'Not scored' : p[0].toUpperCase() + p.slice(1), pr.get(p)!, c));

  // Ads in this campaign.
  const adMap = new Map<string, { name: string; adSet: string; ids: Set<string>; leads: any[] }>();
  for (const l of leads) {
    // The ad of this visit: the one they came in through, or came back through.
    const v = visitOf.get(l)!;
    const id = String(v.adId || ''); const nm = String(v.adName || '').trim();
    const k = id || (nm ? `n:${nm.toLowerCase()}` : 'none');
    const a = adMap.get(k) || { name: nm || (id ? `Ad ${id}` : 'Ad not known'), adSet: String(v.adSetName || ''), ids: new Set<string>(), leads: [] };
    if (id) a.ids.add(id);
    a.leads.push(l); adMap.set(k, a);
  }
  let adSpend = new Map<string, number>(); let campaignSpend: number | null = null;
  if (i.showSpend && key !== NO_CAMPAIGN) {
    const spend = await getSpendByCampaign(i.tenantId, i.from, i.to).catch(() => [] as Spend[]);
    campaignSpend = spendFor(ids, name, spend);
    const matchIds = spend.filter((s) => (s.campaignId && ids.has(s.campaignId)) || s.campaignName.trim().toLowerCase() === name.toLowerCase()).map((s) => s.campaignId);
    if (matchIds.length) {
      const rows = await AdSpendDaily.aggregate([
        { $match: { tenantId: new mongoose.Types.ObjectId(i.tenantId), campaignId: { $in: matchIds }, day: { $gte: istDay(i.from), $lte: istDay(i.to) } } },
        { $group: { _id: '$adId', spend: { $sum: '$spend' }, name: { $first: '$adName' } } },
      ]);
      adSpend = new Map(rows.map((r: any) => [String(r._id), money(r.spend)]));
    }
  }
  const ads = [...adMap.values()].map((a) => {
    const row = groupRow(a.name, a.name, a.leads, c);
    const sp = i.showSpend ? [...a.ids].reduce<number | null>((s, id) => (adSpend.has(id) ? (s || 0) + adSpend.get(id)! : s), null) : null;
    return { ...row, adSet: a.adSet, ...(i.showSpend ? { spend: sp, costPerLead: per(sp, row.leads), costPerAdmission: per(sp, row.enrolled) } : {}) };
  }).sort((a, b) => b.leads - a.leads);

  // Week by week (by day when the range is a week or less).
  const days = Math.max(1, Math.ceil((i.to.getTime() - i.from.getTime()) / DAY));
  const unit = days <= 7 ? 'day' : 'week';
  const buckets: { label: string; start: Date; end: Date }[] = [];
  for (let s = i.from.getTime(); s <= i.to.getTime(); s += (unit === 'day' ? 1 : 7) * DAY) {
    const start = new Date(s); const end = new Date(Math.min(i.to.getTime(), s + (unit === 'day' ? 1 : 7) * DAY - 1));
    const f = (d: Date) => d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
    buckets.push({ start, end, label: unit === 'day' ? f(start) : `${f(start)} – ${f(end)}` });
    if (buckets.length >= 60) break;
  }
  const trend = buckets.map((b) => groupRow(b.label, b.label, leads.filter((l) => { const at = visitOf.get(l)!.at; return at >= b.start && at <= b.end; }), c));

  // Counsellors (the current owner).
  const owners = byGroup((l) => (l.assignedTo ? String(l.assignedTo) : 'unassigned'));
  const people: any[] = await mongoose.model('User').find({ _id: { $in: [...owners.keys()].filter((k) => k !== 'unassigned') } }).select('firstName lastName').lean();
  const nameOf = new Map(people.map((u) => [String(u._id), `${u.firstName || ''} ${u.lastName || ''}`.trim() || 'Someone']));
  const counsellors = [...owners.entries()].map(([k, ls]) => {
    const mins = ls.filter((l) => visitOf.get(l)!.kind === 'new').map((l) => { const at = l.telecallerMetrics?.firstCallAt; return at ? (new Date(at).getTime() - new Date(l.createdAt).getTime()) / 60_000 : null; }).filter((m): m is number => m !== null && m >= 0);
    const m = median(mins);
    return { ...groupRow(k, k === 'unassigned' ? 'Not assigned' : nameOf.get(k) || 'Someone', ls, c), medianFirstCallMin: m === null ? null : Math.round(m) };
  }).sort((a, b) => b.leads - a.leads);

  // Time to first call only means something for new leads (a returning lead was called long ago).
  const firstCallMins = leads.filter((l) => visitOf.get(l)!.kind === 'new').map((l) => { const at = l.telecallerMetrics?.firstCallAt; return at ? (new Date(at).getTime() - new Date(l.createdAt).getTime()) / 60_000 : null; }).filter((m): m is number => m !== null && m >= 0);
  const mfc = median(firstCallMins);

  return {
    key, name, range: { from: i.from, to: i.to }, truncated, showSpend: i.showSpend, canExport: !!i.canExport, startedAt,
    sources: [...new Set(leads.map((l) => l.source).filter(Boolean))].slice(0, 4),
    totals: {
      ...t,
      connectedPct: pct(t.connected, t.leads), contactedPct: pct(t.contacted, t.leads), qualifiedPct: pct(t.qualified, t.leads),
      demoAttendedPct: pct(t.demoAttended, t.leads), seatReservedPct: pct(t.seatReserved, t.leads), enrolledPct: pct(t.enrolled, t.leads),
      lostPct: pct(t.lost, t.leads), openPct: pct(t.open, t.leads), medianFirstCallMin: mfc === null ? null : Math.round(mfc),
    },
    previous: previous ? { leads: previous.leads, newLeads: previous.newLeads, cameBack: previous.cameBack, connected: previous.connected, seatReserved: previous.seatReserved, enrolled: previous.enrolled, lost: previous.lost } : null,
    ...(i.showSpend ? { cost: {
      spend: campaignSpend,
      costPerLead: per(campaignSpend, t.leads), costPerConnected: per(campaignSpend, t.connected),
      costPerSeat: per(campaignSpend, t.seatReserved), costPerAdmission: per(campaignSpend, t.enrolled),
    } } : {}),
    funnel, lossReasons, reasonTexts, lostTotal: lostLeads.length,
    education, passoutYear, location, priority, ads, trend: { unit, rows: trend }, counsellors,
  };
}
