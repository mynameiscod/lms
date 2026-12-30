import { websiteLeadSource, withUrlTags, websiteVia } from './websiteLeadAttribution';
/**
 * Landing-page leads (2026-12-10) — POST /api/v1/public/:tenantSlug/landing-page-leads
 *
 * For ad landing pages run by the agency that manages CodeBegun's Meta ads, starting with
 * apply.codebegun.com. Separate from the website's own forms (website-lead) so nothing there moves.
 *
 * ONE SOURCE PER PAGE. The page sends `page` ("apply"); its leads get the source `apply_page`,
 * shown as "Apply page". A new landing page needs no code — it sends its own name.
 *
 * THE ANSWERS GO INTO FIELDS THE CRM ALREADY HAS, written so the priority rules read them:
 *   year    → customFields.year_of_graduation   ("Before 2025" is saved as "2024 or earlier", so it
 *                                                is never read as 2025)
 *   branch  → customFields.highest_qualification ("CSE / IT" → "B.Tech CSE / IT" …)
 *   mode    → interests.mode                     (In person → offline, Live online → online)
 *   budget  → interests.affordability for instalments / discuss the cost; the three amounts, which
 *             that field cannot hold, → customFields.budget_range
 *   consent → customFields.whatsapp_consent
 * A label we do not know (the agency renamed an option) is still SAVED as written — a paid lead is
 * never refused for that — it just does not count for priority until the mapping learns it.
 *
 * Bots: a filled `honeypot` gets the normal success reply and nothing is saved.
 * Testing: `test: true` checks everything and replies as usual, and saves nothing.
 */
import Tenant from '../models/Tenant';
import Lead from '../models/Lead';
import LeadStage from '../models/LeadStage';
import { normalizeLeadPhone, phoneTail } from '../utils/leadPhone';
import { recordReEnquiry } from './leadReEnquiryService';
import { applyPriority } from './leadPriority/applyPriority';
import { recordWebsiteEnquiry } from './metaCrmEventService';
import { websiteTrackingFrom, browserEventId } from './metaWebsiteTracking';
import { linkVisitorToLead } from './websiteTracking/link';

export class LandingLeadError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

/** Compared without case, spaces, ₹, commas or punctuation: "₹35,000 to ₹45,000" → "35000to45000". */
const key = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const clip = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);

export const YEAR_OPTIONS: Record<string, string> = {
  before2025: '2024 or earlier', '2025': '2025', '2026': '2026', '2027': '2027', '2028orlater': '2028 or later',
};
/** Written in the words the priority rules know (priorityRules.readDegree). */
export const BRANCH_OPTIONS: Record<string, string> = {
  cseit: 'B.Tech CSE / IT',
  mcabcabsccs: 'MCA / BCA / B.Sc CS',
  ece: 'B.Tech ECE',
  eee: 'B.Tech EEE',
  mechanicalcivil: 'B.Tech Mechanical / Civil',
  otherengineering: 'B.Tech (other engineering branch)',
  nonengineering: 'Non-engineering degree',
};
export const MODE_OPTIONS: Record<string, 'offline' | 'online'> = { inpersoninhyderabad: 'offline', liveonline: 'online' };
const BUDGET_RANGE: Record<string, string> = { upto35000: 'Up to ₹35,000', '35000to45000': '₹35,000 to ₹45,000', above45000: 'Above ₹45,000' };
const BUDGET_KIND: Record<string, 'needs_emi' | 'budget_concern'> = {
  ineedinstalmentoptions: 'needs_emi', ineedinstallmentoptions: 'needs_emi', idliketodiscussthecost: 'budget_concern',
};

const PAGE_RE = /^[a-z0-9][a-z0-9-]{0,29}$/;
/** "apply" → source "apply_page", label "Apply page". */
export function pageSource(page: unknown): { page: string; source: string; label: string } {
  const p = String(page ?? '').trim().toLowerCase() || 'apply';
  if (!PAGE_RE.test(p)) throw new LandingLeadError('page must be a short name in lowercase letters, digits or dashes, like "apply".');
  return { page: p, source: `${p.replace(/-/g, '_')}_page`, label: `${p[0].toUpperCase()}${p.slice(1).replace(/-/g, ' ')} page` };
}

export interface LandingAnswers {
  customFields: Record<string, string>;
  mode?: 'offline' | 'online';
  affordability?: 'needs_emi' | 'budget_concern';
  /** The answers as the visitor saw them, for the timeline. */
  lines: string[];
}

/** The four answers, mapped (see the header). Unknown labels are kept as written. */
export function mapAnswers(b: any): LandingAnswers {
  const cf: Record<string, string> = {};
  const lines: string[] = [];
  const out: LandingAnswers = { customFields: cf, lines };
  const year = clip(b?.year, 60);
  if (year) { cf.year_of_graduation = YEAR_OPTIONS[key(year)] || year; lines.push(`Passout year: ${year}`); }
  const branch = clip(b?.branch, 80);
  if (branch) { cf.highest_qualification = BRANCH_OPTIONS[key(branch)] || branch; lines.push(`Branch: ${branch}`); }
  const mode = clip(b?.mode, 60);
  if (mode) {
    if (MODE_OPTIONS[key(mode)]) out.mode = MODE_OPTIONS[key(mode)];
    else cf.mode_preference = mode;
    lines.push(`Mode: ${mode}`);
  }
  const budget = clip(b?.budget, 80);
  if (budget) {
    if (BUDGET_KIND[key(budget)]) out.affordability = BUDGET_KIND[key(budget)];
    else cf.budget_range = BUDGET_RANGE[key(budget)] || budget;
    lines.push(`Budget: ${budget}`);
  }
  return out;
}

const isTrue = (v: unknown) => v === true || ['true', 'yes', 'on', '1'].includes(String(v ?? '').trim().toLowerCase());

export interface LandingResult { status: 200 | 201; id?: string; isExisting: boolean; test?: boolean }

export async function submitLandingLead(tenantSlug: string, req: { body: any; ip?: string; headers: any }): Promise<LandingResult> {
  const b = req.body || {};
  const tenant: any = await Tenant.findOne({ slug: tenantSlug, isActive: true }).select('_id adminId').lean();
  if (!tenant) throw new LandingLeadError('Invalid form endpoint.', 404);

  // A bot filled the hidden field: answer like a success, keep nothing.
  if (clip(b.honeypot, 200)) return { status: 201, isExisting: false };

  const { source, label } = pageSource(b.page);
  const name = clip(b.name, 200);
  if (!name) throw new LandingLeadError('Please enter your name.');
  const ph = normalizeLeadPhone(b.phone ?? b.mobile);
  if (ph.kind !== 'india') throw new LandingLeadError('Enter a valid 10-digit mobile number.');
  if (!isTrue(b.consent)) throw new LandingLeadError('Please tick the box to agree to be contacted.');

  const answers = mapAnswers(b);
  if (isTrue(b.test)) return { status: 201, id: 'test', isExisting: false, test: true };

  const tenantId = tenant._id;
  const adminId = tenant.adminId;
  const now = new Date();
  const consentText = `Yes (${now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })})`;
  const pageUrl = clip(b.pageUrl, 500) || clip(req.headers?.referer, 500);
  let host = '';
  try { host = pageUrl ? new URL(pageUrl).host : ''; } catch { /* not a URL */ }
  const where = host || label;
  const summary = answers.lines.join(' · ');
  const web = websiteTrackingFrom(req as any);
  // Ad tags the form left out are read from the page address (?utm_campaign=…&gclid=…).
  const tg = withUrlTags(b, b.pageUrl, req.headers?.referer);
  const utm = {
    source: clip(tg.utm_source, 100) || undefined, medium: clip(tg.utm_medium, 100) || undefined, campaign: clip(tg.utm_campaign, 200) || undefined,
    content: clip(tg.utm_content, 200) || undefined, term: clip(tg.utm_term, 200) || undefined,
  };

  const existing: any = await Lead.findOne({ tenantId, phone: { $regex: `${phoneTail(ph.phone)}$` } }).select('_id archivedAt customFields interests').lean();
  if (existing) {
    // Fill only what the lead does not have yet; a counsellor's edits are never overwritten.
    const have = existing.customFields instanceof Map ? Object.fromEntries(existing.customFields) : (existing.customFields || {});
    const set: Record<string, any> = {};
    for (const [k, v] of Object.entries({ ...answers.customFields, whatsapp_consent: consentText })) if (!have[k]) set[`customFields.${k}`] = v;
    if (answers.mode && (!existing.interests?.mode || existing.interests.mode === 'undecided')) set['interests.mode'] = answers.mode;
    if (answers.affordability && (!existing.interests?.affordability || existing.interests.affordability === 'unknown')) set['interests.affordability'] = answers.affordability;
    if (existing.archivedAt) set.archivedAt = null;   // an archived lead comes back
    const update: Record<string, any> = {};
    if (Object.keys(set).length) update.$set = set;
    if (existing.archivedAt) update.$unset = { archivedBy: 1, archiveReason: 1, archiveRunId: 1 };
    if (Object.keys(update).length) await Lead.updateOne({ _id: existing._id }, update);
    await recordReEnquiry(String(tenantId), existing._id, { channel: 'landing_page', campaignName: utm.campaign, note: `${label}${summary ? ` — ${summary}` : ''}`.slice(0, 300) });
    await applyPriority(existing._id, tenantId);
    await recordWebsiteEnquiry(String(tenantId), existing._id, web, { isNew: false });
    await linkVisitorToLead(tenantId, existing._id, b.visitorId, b.sessionId);
    return { status: 200, id: String(existing._id), isExisting: true };
  }

  const stage: any = await LeadStage.findOne({ tenantId, isDefault: true }).select('_id').lean()
    || await LeadStage.findOne({ tenantId, isActive: { $ne: false } }).sort({ order: 1 }).select('_id').lean();
  if (!stage) throw new LandingLeadError('Lead pipeline not configured. Please contact support.', 500);

  const lead = new Lead({
    // Came from a Google ad → "Google Ads"; otherwise the page's own source (apply_page ...).
    tenantId, createdBy: adminId, name, phone: ph.phone, source: websiteLeadSource(source, b, b.pageUrl, req.headers?.referer),
    sourceDetails: {
      platform: 'website', landingPage: pageUrl || undefined, referrerUrl: clip(req.headers?.referer, 500) || undefined, ...websiteVia(b, b.pageUrl, req.headers?.referer),
      campaignName: utm.campaign, adSetName: utm.term, adName: utm.content, ...(web ? { metaWeb: web } : {}),
    },
    priority: 'warm', stageId: stage._id,
    customFields: { ...answers.customFields, whatsapp_consent: consentText, landing_page: where },
    interests: { ...(answers.mode ? { mode: answers.mode } : {}), ...(answers.affordability ? { affordability: answers.affordability } : {}) },
    activities: [{ type: 'created', description: `New lead from ${where}.${summary ? ` ${summary}` : ''}`.slice(0, 600), createdBy: adminId, createdAt: now }],
    utmParams: utm,
  });
  await lead.save();
  const { linkLeadToCampaign } = await import('../controllers/adCampaignController');
  await linkLeadToCampaign(lead._id as any, utm, tenantId as any);
  // Hot / warm / cold from year + qualification. Assignment (round robin) and the lead_created
  // workflows start from the Lead model's save hook, like every other source.
  await applyPriority(lead._id, tenantId);
  await recordWebsiteEnquiry(String(tenantId), lead._id, web, { isNew: true, browserId: browserEventId(b) });
  await linkVisitorToLead(tenantId, lead._id, b.visitorId, b.sessionId);
  return { status: 201, id: String(lead._id), isExisting: false };
}
