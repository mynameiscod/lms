/**
 * LEADS ANALYSIS (2026-12-24) — campaign by campaign: how many leads came, how far they got, why the
 * lost ones were lost, and who the leads are.
 *
 * DEFINITIONS (shown on the page too):
 *  - The leads are those that CAME IN between the dates (createdAt). Every number is where those
 *    leads are today: a lead that came in on 3 Dec and reserved a seat on 20 Dec counts as a seat.
 *  - A lead "reached" a step if Lead.milestones.<step>At is set (written once, never undone).
 *  - Lost = the lead's stage is a Lost stage now. Open = neither lost nor enrolled.
 *  - A campaign is its name (Meta campaign name, else utm_campaign), case ignored, so the same
 *    campaign from a Meta form and from the website is one row. Leads with neither = "No campaign".
 *  - Spend is Meta spend synced for the same days (AdSpendDaily), matched on the Meta campaign id,
 *    else the name. Shown only to people allowed to see spend.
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
export const campaignKeyOf = (l: any) => { const n = campaignNameOf(l); return n ? `n:${n.toLowerCase()}` : NO_CAMPAIGN; };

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
  + 'telecallerMetrics.firstCallAt assignment.firstCallAt assignment.assignedAt';

function baseFilter(i: AnalysisInput) {
  const f: any = { tenantId: new mongoose.Types.ObjectId(i.tenantId), ...i.scope, createdAt: { $gte: i.from, $lte: i.to } };
  if (i.source) f.source = String(i.source).slice(0, 60);
  if (i.course) f.courseInterest = new RegExp(String(i.course).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  return f;
}

async function loadLeads(i: AnalysisInput, extra: any = {}, select = SELECT) {
  const rows = await Lead.find({ ...baseFilter(i), ...extra }).select(select).limit(MAX_LEADS + 1).lean();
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
  const { leads, truncated } = await loadLeads(i, {}, 'createdAt stageId source milestones customFields sourceDetails.campaignName sourceDetails.metaCampaignId sourceDetails.platform utmParams.campaign');
  const spend = i.showSpend ? await getSpendByCampaign(i.tenantId, i.from, i.to).catch(() => [] as Spend[]) : [];
  const groups = new Map<string, { name: string; ids: Set<string>; sources: Map<string, number>; leads: any[] }>();
  for (const l of leads) {
    const key = campaignKeyOf(l);
    const g = groups.get(key) || { name: campaignNameOf(l) || 'No campaign', ids: new Set<string>(), sources: new Map(), leads: [] };
    if (l.sourceDetails?.metaCampaignId) g.ids.add(String(l.sourceDetails.metaCampaignId));
    // Show the Meta spelling of the name when there is one (utm_campaign is often lower case).
    if (l.sourceDetails?.campaignName && !g.leads.some((x) => x.sourceDetails?.campaignName)) g.name = String(l.sourceDetails.campaignName).trim();
    g.sources.set(l.source || 'other', (g.sources.get(l.source || 'other') || 0) + 1);
    g.leads.push(l);
    groups.set(key, g);
  }
  const used = new Set<string>();
  const rows = [...groups.entries()].map(([key, g]) => {
    const t = tally(g.leads, c);
    const sp = key === NO_CAMPAIGN || !i.showSpend ? null : spendFor(g.ids, g.name, spend, used);
    const fit = g.leads.filter((l) => FIT.has(educationOf(l.customFields))).length;
    const known = g.leads.filter((l) => educationOf(l.customFields) !== 'unknown').length;
    return {
      key, name: key === NO_CAMPAIGN ? 'No campaign' : g.name,
      sources: [...g.sources.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s).slice(0, 3),
      leads: t.leads, connected: t.connected, connectedPct: pct(t.connected, t.leads),
      lost: t.lost, lostPct: pct(t.lost, t.leads),
      seatReserved: t.seatReserved, seatReservedPct: pct(t.seatReserved, t.leads),
      enrolled: t.enrolled, enrolledPct: pct(t.enrolled, t.leads), open: t.open,
      fitPct: pct(fit, known), educationKnown: known,
      ...(i.showSpend ? { spend: sp, costPerLead: per(sp, t.leads), costPerAdmission: per(sp, t.enrolled) } : {}),
    };
  }).sort((a, b) => (a.key === NO_CAMPAIGN ? 1 : b.key === NO_CAMPAIGN ? -1 : b.leads - a.leads));
  return { range: { from: i.from, to: i.to }, truncated, showSpend: i.showSpend, canExport: !!i.canExport, total: tally(leads, c), campaigns: rows };
}

// ── One campaign ─────────────────────────────────────────────────────────────

function campaignFilter(key: string) {
  if (key === NO_CAMPAIGN) {
    return { $and: [{ $or: [{ 'sourceDetails.campaignName': { $in: [null, ''] } }, { 'sourceDetails.campaignName': { $exists: false } }] }, { $or: [{ 'utmParams.campaign': { $in: [null, ''] } }, { 'utmParams.campaign': { $exists: false } }] }] };
  }
  const name = key.replace(/^n:/, '');
  const re = new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
  return { $or: [{ 'sourceDetails.campaignName': re }, { 'sourceDetails.campaignName': { $in: [null, ''] }, 'utmParams.campaign': re }, { 'sourceDetails.campaignName': { $exists: false }, 'utmParams.campaign': re }] };
}

const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

export async function campaignReport(i: AnalysisInput & { key: string; compare?: boolean }) {
  const key = i.key === NO_CAMPAIGN ? NO_CAMPAIGN : `n:${i.key.replace(/^n:/, '').trim().toLowerCase()}`;
  const c = await context(i.tenantId);
  const { leads: all, truncated } = await loadLeads(i, campaignFilter(key));
  // The regex is a superset (a Meta name beats a utm one): keep exactly this campaign's leads.
  const leads = all.filter((l) => campaignKeyOf(l) === key);
  const t = tally(leads, c);
  // The campaign's first lead ever (for "Since campaign started").
  const first: any = await Lead.findOne({ tenantId: new mongoose.Types.ObjectId(i.tenantId), ...i.scope, ...campaignFilter(key) }).sort({ createdAt: 1 }).select('createdAt').lean();
  const name = key === NO_CAMPAIGN ? 'No campaign' : (leads.map((l) => String(l.sourceDetails?.campaignName || '').trim()).find(Boolean) || leads.map(campaignNameOf).find(Boolean) || key.slice(2));
  const ids = new Set<string>(leads.map((l) => l.sourceDetails?.metaCampaignId).filter(Boolean).map(String));

  // Previous period of the same length, for ▲/▼.
  let previous: ReturnType<typeof tally> | null = null;
  if (i.compare !== false) {
    const len = i.to.getTime() - i.from.getTime();
    const p = await loadLeads({ ...i, from: new Date(i.from.getTime() - len - 1), to: new Date(i.from.getTime() - 1) }, campaignFilter(key), 'stageId milestones sourceDetails.campaignName utmParams.campaign');
    previous = tally(p.leads.filter((l) => campaignKeyOf(l) === key), c);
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
    const id = String(l.sourceDetails?.adId || ''); const nm = String(l.sourceDetails?.adName || '').trim();
    const k = id || (nm ? `n:${nm.toLowerCase()}` : 'none');
    const a = adMap.get(k) || { name: nm || (id ? `Ad ${id}` : 'Ad not known'), adSet: String(l.sourceDetails?.adSetName || ''), ids: new Set<string>(), leads: [] };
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
  const trend = buckets.map((b) => groupRow(b.label, b.label, leads.filter((l) => l.createdAt >= b.start && l.createdAt <= b.end), c));

  // Counsellors (the current owner).
  const owners = byGroup((l) => (l.assignedTo ? String(l.assignedTo) : 'unassigned'));
  const people: any[] = await mongoose.model('User').find({ _id: { $in: [...owners.keys()].filter((k) => k !== 'unassigned') } }).select('firstName lastName').lean();
  const nameOf = new Map(people.map((u) => [String(u._id), `${u.firstName || ''} ${u.lastName || ''}`.trim() || 'Someone']));
  const counsellors = [...owners.entries()].map(([k, ls]) => {
    const mins = ls.map((l) => { const at = l.telecallerMetrics?.firstCallAt; return at ? (new Date(at).getTime() - new Date(l.createdAt).getTime()) / 60_000 : null; }).filter((m): m is number => m !== null && m >= 0);
    const m = median(mins);
    return { ...groupRow(k, k === 'unassigned' ? 'Not assigned' : nameOf.get(k) || 'Someone', ls, c), medianFirstCallMin: m === null ? null : Math.round(m) };
  }).sort((a, b) => b.leads - a.leads);

  const firstCallMins = leads.map((l) => { const at = l.telecallerMetrics?.firstCallAt; return at ? (new Date(at).getTime() - new Date(l.createdAt).getTime()) / 60_000 : null; }).filter((m): m is number => m !== null && m >= 0);
  const mfc = median(firstCallMins);

  return {
    key, name, range: { from: i.from, to: i.to }, truncated, showSpend: i.showSpend, canExport: !!i.canExport, startedAt: first?.createdAt || null,
    sources: [...new Set(leads.map((l) => l.source).filter(Boolean))].slice(0, 4),
    totals: {
      ...t,
      connectedPct: pct(t.connected, t.leads), contactedPct: pct(t.contacted, t.leads), qualifiedPct: pct(t.qualified, t.leads),
      demoAttendedPct: pct(t.demoAttended, t.leads), seatReservedPct: pct(t.seatReserved, t.leads), enrolledPct: pct(t.enrolled, t.leads),
      lostPct: pct(t.lost, t.leads), openPct: pct(t.open, t.leads), medianFirstCallMin: mfc === null ? null : Math.round(mfc),
    },
    previous: previous ? { leads: previous.leads, connected: previous.connected, seatReserved: previous.seatReserved, enrolled: previous.enrolled, lost: previous.lost } : null,
    ...(i.showSpend ? { cost: {
      spend: campaignSpend,
      costPerLead: per(campaignSpend, t.leads), costPerConnected: per(campaignSpend, t.connected),
      costPerSeat: per(campaignSpend, t.seatReserved), costPerAdmission: per(campaignSpend, t.enrolled),
    } } : {}),
    funnel, lossReasons, reasonTexts, lostTotal: lostLeads.length,
    education, passoutYear, location, priority, ads, trend: { unit, rows: trend }, counsellors,
  };
}
