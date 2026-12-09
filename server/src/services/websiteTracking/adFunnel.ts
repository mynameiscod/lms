/**
 * Website & Advertising Funnel (OpenAI Ads PR C) and a lead's visitor journey.
 *
 * Two kinds of numbers, never mixed in one rate without saying so:
 *   website stages (visitors, engagement, form starts, OTP, submissions) — from web_sessions /
 *     web_events of sessions that STARTED in the range; counted in sessions, or in unique visitors
 *     where the label says "visitors". Test-key data never counts.
 *   CRM stages (leads, qualified, admissions, revenue) — leads CREATED BY A WEBSITE ENQUIRY in the
 *     range (lead.attribution.enquiryAt); qualified/admission = the lead ever reached that milestone;
 *     revenue = fees paid by the student the lead was converted into (Fee.paidAmount, ₹).
 *   visitor → lead = website leads ÷ unique visitors; lead → admission = admissions ÷ leads.
 *   course engagement = visitors who viewed a course page or course content, clicked a course
 *     button or started an enquiry form.
 *   form abandonment = sessions with a form start, no form_submit, and the start older than the
 *     observation window (default 30 min) ÷ sessions with a form start older than the window.
 *
 * No spend is invented: cost per lead / ROAS are not computed (no reliable ChatGPT or Google spend).
 */
import mongoose from 'mongoose';
import Lead from '../../models/Lead';
import Fee from '../../models/Fee';
import AdConversion from '../../models/AdConversion';
import { WebsiteCourse } from '../../models/WebsiteBatch';
import { WebSession, WebEvent } from '../../models/WebTracking';
import { WEBSITE_COURSES } from '../../config/websiteCourses';
import { CHANNEL_LABELS, CHANNELS, AcquisitionChannel } from '../adAttribution';
import { rangeOf } from './reports';

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const clean = (v: unknown, n = 120) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const COURSE_PAGE = /(^|\/)(courses?|programs?)(\/|$)|full-stack|data-(science|analytics)|genai|fde/i;
const FUNNEL_TYPES = ['page_view', 'content_view', 'cta_click', 'form_start', 'form_invalid', 'otp_request', 'otp_verify', 'otp_fail', 'form_submit', 'form_error'];
const MAX_SESSIONS = 300_000;

export interface FunnelFilters {
  from?: string; to?: string; course?: string; channel?: string; campaign?: string; landing?: string; device?: string;
  /** Minutes after a form start without a submit before it counts as abandoned (5–1440, default 30). */
  abandonMinutes?: number;
}

interface SessionFlags {
  visitorId: string; channel: string; courses: Set<string>;
  coursePage: boolean; engaged: boolean; formStart?: Date; otpRequest: boolean; otpVerify: boolean; otpFail: boolean;
  submit: boolean; error: boolean; invalid: boolean;
}

async function courseNames(tenantId: string): Promise<Record<string, string>> {
  const rows: any[] = await WebsiteCourse.find({ tenantId: oid(tenantId) }).select('key name').lean().catch(() => []);
  const out: Record<string, string> = {};
  for (const c of Object.values(WEBSITE_COURSES)) out[c.key] = c.name;
  for (const r of rows) if (r.key) out[r.key] = r.name || r.key;
  return out;
}

export async function adFunnel(tenantId: string, f: FunnelFilters, now = new Date()) {
  const r = rangeOf(f.from, f.to);
  const t = oid(tenantId);
  const channel = (CHANNELS as string[]).includes(String(f.channel)) ? String(f.channel) : '';
  const campaign = clean(f.campaign, 200);
  const landing = clean(f.landing, 300);
  const device = clean(f.device, 20).toLowerCase();
  const course = clean(f.course, 40).toLowerCase();
  const abandonMs = Math.max(5, Math.min(1440, Math.round(Number(f.abandonMinutes) || 30))) * 60_000;

  // ── Website side ──
  const sm: Record<string, any> = { tenantId: t, test: { $ne: true }, startedAt: { $gte: r.start, $lte: r.end } };
  if (channel) sm.channel = channel;
  if (campaign) sm.utmCampaign = campaign;
  if (landing) sm.landingPage = new RegExp(`^${esc(landing)}`);
  if (device) sm.deviceType = device;
  const sessions: any[] = await WebSession.find(sm).select('sessionId visitorId channel pageViews activeSeconds').limit(MAX_SESSIONS).lean();
  const flags = new Map<string, SessionFlags>();
  for (const s of sessions) {
    flags.set(s.sessionId, {
      visitorId: s.visitorId, channel: s.channel || 'unknown', courses: new Set(), coursePage: false,
      engaged: (s.pageViews || 0) >= 2 || (s.activeSeconds || 0) >= 30,
      otpRequest: false, otpVerify: false, otpFail: false, submit: false, error: false, invalid: false,
    });
  }
  if (flags.size) {
    // Events of those sessions (a session's events can run a little past the range's end).
    const evs: any[] = await WebEvent.aggregate([
      { $match: { tenantId: t, test: { $ne: true }, ts: { $gte: r.start, $lte: new Date(r.end.getTime() + 86_400_000) }, type: { $in: FUNNEL_TYPES } } },
      { $group: { _id: { s: '$sessionId', ty: '$type' }, first: { $min: '$ts' }, courses: { $addToSet: '$props.course' }, paths: { $addToSet: '$path' } } },
    ]).allowDiskUse(true);
    for (const e of evs) {
      const fl = flags.get(e._id.s);
      if (!fl) continue;
      for (const c of e.courses || []) if (typeof c === 'string' && c) fl.courses.add(c.toLowerCase());
      const ty = e._id.ty;
      if (ty === 'page_view' && (e.paths || []).some((p: string) => COURSE_PAGE.test(p))) fl.coursePage = true;
      if (ty === 'content_view') { fl.coursePage = true; fl.engaged = true; }
      // A course button or an enquiry form counts as engaging with a course too, so the funnel's
      // "course engagement" stage always contains the form starts after it.
      if (ty === 'cta_click') { fl.engaged = true; fl.coursePage = true; }
      if (ty === 'form_start') { fl.engaged = true; fl.coursePage = true; fl.formStart = e.first; }
      if (ty === 'otp_request') fl.otpRequest = true;
      if (ty === 'otp_verify') fl.otpVerify = true;
      if (ty === 'otp_fail') fl.otpFail = true;
      if (ty === 'form_submit') fl.submit = true;
      if (ty === 'form_error') fl.error = true;
      if (ty === 'form_invalid') fl.invalid = true;
    }
  }
  let all = [...flags.values()];
  if (course) all = all.filter((s) => s.courses.has(course));

  const visitorsOf = (rows: SessionFlags[]) => new Set(rows.map((s) => s.visitorId)).size;
  const cutoff = now.getTime() - abandonMs;
  const observable = all.filter((s) => s.formStart && s.formStart.getTime() <= cutoff);
  const abandoned = observable.filter((s) => !s.submit);
  const web = {
    sessions: all.length,
    visitors: visitorsOf(all),
    coursePageVisitors: visitorsOf(all.filter((s) => s.coursePage)),
    engagedSessions: all.filter((s) => s.engaged).length,
    formStarts: all.filter((s) => s.formStart).length,
    formStartVisitors: visitorsOf(all.filter((s) => s.formStart)),
    validationFailures: all.filter((s) => s.invalid).length,
    otpRequested: all.filter((s) => s.otpRequest).length,
    otpVerified: all.filter((s) => s.otpVerify).length,
    otpFailed: all.filter((s) => s.otpFail).length,
    submissions: all.filter((s) => s.submit).length,
    submissionVisitors: visitorsOf(all.filter((s) => s.submit)),
    technicalFailures: all.filter((s) => s.error).length,
    abandoned: abandoned.length,
    abandonmentRate: pct(abandoned.length, observable.length),
    otpVerificationRate: pct(all.filter((s) => s.otpVerify).length, all.filter((s) => s.otpRequest).length),
  };

  // ── CRM side ──
  const lm: Record<string, any> = { tenantId: t, source: 'website', 'attribution.enquiryAt': { $gte: r.start, $lte: r.end } };
  const and: any[] = [];
  if (channel) lm['attribution.channel'] = channel;
  if (campaign) and.push({ $or: [{ 'attribution.lastTouch.campaign': campaign }, { 'attribution.firstTouch.campaign': campaign }] });
  if (landing) and.push({ 'attribution.lastTouch.landingUrl': new RegExp(esc(landing)) });
  if (course) and.push({ $or: [{ 'attribution.courseKey': course }, { courseInterest: new RegExp(esc(course.replace(/[_-]+/g, ' ')), 'i') }] });
  if (and.length) lm.$and = and;
  const leads: any[] = await Lead.find(lm).select('attribution.channel attribution.courseKey courseInterest milestones.qualifiedAt milestones.enrolledAt convertedStudentId').lean();
  const studentIds = leads.map((l) => l.convertedStudentId).filter(Boolean);
  const fees: any[] = studentIds.length
    ? await Fee.aggregate([{ $match: { tenantId: t, studentId: { $in: studentIds } } }, { $group: { _id: '$studentId', paid: { $sum: '$paidAmount' } } }])
    : [];
  const paidBy = new Map(fees.map((x) => [String(x._id), Number(x.paid) || 0]));
  const revenueOf = (rows: any[]) => rows.reduce((n, l) => n + (l.convertedStudentId ? paidBy.get(String(l.convertedStudentId)) || 0 : 0), 0);
  const crmOf = (rows: any[]) => {
    const qualified = rows.filter((l) => l.milestones?.qualifiedAt).length;
    const admissions = rows.filter((l) => l.milestones?.enrolledAt).length;
    return { leads: rows.length, qualified, admissions, revenue: revenueOf(rows) };
  };
  const crm = crmOf(leads);

  const kpis = {
    ...web, ...crm,
    visitorToLeadRate: pct(crm.leads, web.visitors),
    leadToAdmissionRate: pct(crm.admissions, crm.leads),
  };

  // Funnel: website stages in unique visitors, then CRM stages in leads.
  const stages = [
    { key: 'visitors', label: 'Website visitors', unit: 'visitors', count: web.visitors },
    { key: 'engaged', label: 'Course engagement', unit: 'visitors', count: web.coursePageVisitors },
    { key: 'form_starts', label: 'Form starts', unit: 'visitors', count: web.formStartVisitors },
    { key: 'submissions', label: 'Successful submissions', unit: 'visitors', count: web.submissionVisitors },
    { key: 'leads', label: 'CRM leads', unit: 'leads', count: crm.leads },
    { key: 'qualified', label: 'Qualified leads', unit: 'leads', count: crm.qualified },
    { key: 'admissions', label: 'Admissions', unit: 'leads', count: crm.admissions },
  ].map((s, i, arr) => {
    const prev = i ? arr[i - 1].count : s.count;
    return { ...s, fromPrevious: i ? pct(s.count, prev) : 100, dropOff: i ? Math.max(0, prev - s.count) : 0 };
  });

  // Courses.
  const names = await courseNames(tenantId);
  const courseKeys = new Set<string>();
  for (const s of all) for (const c of s.courses) courseKeys.add(c);
  for (const l of leads) if (l.attribution?.courseKey) courseKeys.add(String(l.attribution.courseKey));
  const courses = [...courseKeys].map((k) => {
    const ss = all.filter((s) => s.courses.has(k));
    const ls = leads.filter((l) => l.attribution?.courseKey === k);
    const starts = ss.filter((s) => s.formStart);
    const c = crmOf(ls);
    return {
      key: k, name: names[k] || k, visitors: visitorsOf(ss), formStarts: starts.length, ...c,
      conversionRate: pct(c.leads, visitorsOf(ss)), dropOffRate: pct(starts.filter((s) => !s.submit).length, starts.length),
    };
  }).sort((a, b) => b.leads - a.leads || b.visitors - a.visitors);

  // Channels.
  const channelKeys = new Set<string>([...all.map((s) => s.channel), ...leads.map((l) => l.attribution?.channel || 'unknown')]);
  const channels = [...channelKeys].map((k) => {
    const ss = all.filter((s) => s.channel === k);
    const ls = leads.filter((l) => (l.attribution?.channel || 'unknown') === k);
    const c = crmOf(ls);
    return {
      key: k, label: CHANNEL_LABELS[k as AcquisitionChannel] || 'Not known', sessions: ss.length, visitors: visitorsOf(ss),
      formStarts: ss.filter((s) => s.formStart).length, ...c, conversionRate: pct(c.leads, visitorsOf(ss)),
    };
  }).sort((a, b) => b.leads - a.leads || b.sessions - a.sessions);

  return {
    range: { from: r.fromDay, to: r.toDay, clipped: r.clipped },
    filters: { course, channel, campaign, landing, device, abandonMinutes: abandonMs / 60_000 },
    truncated: sessions.length >= MAX_SESSIONS,
    kpis, stages, courses, channels,
    channelOptions: CHANNELS.map((k) => ({ key: k, label: CHANNEL_LABELS[k] })),
    courseOptions: Object.entries(names).map(([key, name]) => ({ key, name })),
    notes: [
      'Website stages count sessions that started in the range (unique visitors where marked). CRM stages count leads created by a website enquiry in the range.',
      'Device filters website numbers only; leads are not filtered by device.',
      'Cost per lead and ROAS are not shown: there is no reliable spend data for ChatGPT or Google ads in the CRM.',
    ],
  };
}

// ─────────────────────────── one lead's journey ───────────────────────────

const LABEL: Record<string, string> = {
  session_start: 'Website visited', page_view: 'Page viewed', content_view: 'Course details viewed', cta_click: 'Course button clicked',
  form_start: 'Enquiry started', form_invalid: 'Form check failed', otp_request: 'OTP requested', otp_verify: 'OTP verified', otp_fail: 'OTP failed',
  form_submit: 'Enquiry sent', form_error: 'Enquiry failed to send', whatsapp_click: 'WhatsApp clicked', call_click: 'Phone clicked',
};

/**
 * The lead page's "Where they came from": attribution (no click references), conversion delivery,
 * and a timeline (website steps, lead created, conversion, first counsellor contact).
 * `canSeeDelivery`: the caller may see conversion details (view_ad_conversions / manage_ad_integrations).
 */
export async function leadJourney(tenantId: string, leadId: string, o: { canSeeDelivery: boolean }) {
  const t = oid(tenantId);
  const lead: any = await Lead.findOne({ _id: oid(leadId), tenantId: t })
    .select('source createdAt attribution utmParams sourceDetails.campaignName courseInterest visitorId activities.type activities.createdAt activities.createdBy')
    .lean();
  if (!lead) return null;
  const a = lead.attribution || null;
  const conv: any = await AdConversion.findOne({ tenantId: t, leadId: lead._id, provider: 'openai' })
    .select('status deliveredAt lastAttemptAt validateOnly attempts lastError').lean();

  const sessions: any[] = await WebSession.find({ tenantId: t, leadId: lead._id, test: { $ne: true } })
    .sort({ startedAt: 1 }).select('sessionId startedAt endedAt source channel landingPage utmCampaign').limit(50).lean();
  const events: any[] = sessions.length
    ? await WebEvent.find({ tenantId: t, sessionId: { $in: sessions.map((s) => s.sessionId) }, type: { $in: Object.keys(LABEL) } })
      .sort({ ts: 1 }).select('type ts path props.course props.label').limit(400).lean()
    : [];

  type Item = { at: Date; kind: string; text: string };
  const items: Item[] = [];
  const seenPage = new Set<string>();
  for (const s of sessions) items.push({ at: s.startedAt, kind: 'visit', text: `Website visited — ${s.source || 'Direct'}${s.utmCampaign ? ` · “${s.utmCampaign}”` : ''}` });
  for (const e of events) {
    if (e.type === 'page_view') { const k = `${e.path}`; if (seenPage.has(k)) continue; seenPage.add(k); }
    items.push({ at: e.ts, kind: e.type, text: `${LABEL[e.type]}${e.type === 'page_view' ? ` — ${e.path}` : e.props?.label ? ` — ${String(e.props.label).slice(0, 60)}` : ''}` });
  }
  items.push({ at: lead.createdAt, kind: 'lead_created', text: 'CRM lead created' });
  if (conv) {
    const when = conv.deliveredAt || conv.lastAttemptAt;
    const what = conv.status === 'delivered' ? 'OpenAI conversion delivered'
      : conv.status === 'validated' ? 'OpenAI conversion checked (validation-only)'
        : conv.status === 'skipped' ? 'OpenAI conversion not sent' : conv.status === 'failed' ? 'OpenAI conversion failed' : 'OpenAI conversion queued';
    if (when || conv.status === 'pending') items.push({ at: when || lead.createdAt, kind: 'conversion', text: what });
  }
  const contact = (lead.activities || []).filter((x: any) => ['call', 'whatsapp', 'meeting', 'email'].includes(x.type) && new Date(x.createdAt) >= new Date(lead.createdAt))
    .sort((x: any, y: any) => new Date(x.createdAt).getTime() - new Date(y.createdAt).getTime())[0];
  if (contact) items.push({ at: contact.createdAt, kind: 'contacted', text: `Counsellor contacted the student (${contact.type})` });
  items.sort((x, y) => new Date(x.at).getTime() - new Date(y.at).getTime());

  const label = (k?: string) => (k ? CHANNEL_LABELS[k as AcquisitionChannel] || k : undefined);
  return {
    acquisition: a ? {
      channel: a.channel, channelLabel: label(a.channel), latestChannel: a.latestChannel, latestChannelLabel: label(a.latestChannel),
      platform: ({ chatgpt_ads: 'OpenAI (ChatGPT)', google_ads: 'Google Ads', meta_ads: 'Meta' } as Record<string, string>)[a.channel] || null,
      campaign: a.lastTouch?.campaign || a.firstTouch?.campaign || lead.utmParams?.campaign || null,
      campaignId: o.canSeeDelivery ? (a.lastTouch?.campaignId || a.firstTouch?.campaignId || null) : null,
      firstTouch: a.firstTouch || null, lastTouch: a.lastTouch || null,
      form: a.form || null, courseKey: a.courseKey || null,
      adConsent: a.consent?.adMeasurement === true, consentWithdrawnAt: a.consent?.withdrawnAt || null,
      enquiryAt: a.enquiryAt || null, lastEnquiryAt: a.lastEnquiryAt || null,
    } : null,
    source: lead.source, courseInterest: lead.courseInterest || [],
    firstVisitAt: sessions[0]?.startedAt || a?.firstTouch?.at || null,
    lastVisitAt: sessions.length ? (sessions[sessions.length - 1].endedAt || sessions[sessions.length - 1].startedAt) : null,
    conversion: conv ? {
      status: conv.status, at: conv.deliveredAt || conv.lastAttemptAt || null, validateOnly: !!conv.validateOnly,
      ...(o.canSeeDelivery ? { attempts: conv.attempts, error: conv.lastError || null } : {}),
    } : null,
    timeline: items.slice(-80).map((x) => ({ ...x, at: x.at })),
  };
}
