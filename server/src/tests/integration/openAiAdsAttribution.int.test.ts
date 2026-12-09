/**
 * OpenAI Ads PR A — campaign attribution and advertising consent on website enquiries
 * (docs/integration/openai-ads-website-contract.md). Real routes, real database.
 *
 * Covers: channel classification (ChatGPT paid vs organic, Google, Meta, direct), URL cleaning,
 * default-denied consent, OpenAI references kept only with consent and only off the lead, first
 * touch kept on a repeat enquiry, consent withdrawal, tenant isolation, the course form with OTP,
 * the funnel events (new types, the contract's names, server-only names refused, references dropped).
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import crypto from 'crypto';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);

const values: Record<string, string> = {};
jest.mock('../../services/settingsService', () => ({
  getStr: (k: string, fallback = '') => values[k] ?? fallback,
  getNum: (k: string, fallback: number) => (values[k] ? Number(values[k]) : fallback),
  getBool: (k: string, fallback = false) => (values[k] === undefined ? fallback : values[k] === 'true'),
  getCredential: (k: string) => values[k] ?? '',
  getPlatformOwnerTenant: () => null,
  isPlatformOwner: () => true,
  loadAll: async () => {},
  setMany: jest.fn(),
}));
jest.mock('../../services/googleSheetSyncService', () => ({ pushLeadStageChange: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../services/whatsAppDripService', () => ({ scheduleDripOnStageEntry: jest.fn().mockResolvedValue(undefined) }));
(global as any).fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '{}', json: async () => ({}) });

import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import LeadAdIdentifier from '../../models/LeadAdIdentifier';
import WebsiteVerification from '../../models/WebsiteVerification';
import { WebVisitor, WebSession, WebEvent } from '../../models/WebTracking';
import publicLeadRoutes from '../../routes/publicLeadRoutes';
import { __resetRateLimits } from '../../middleware/rateLimit';
import { classifyTouch, sanitizeUrl, cleanRef, attributionFrom } from '../../services/adAttribution';

const KEY = 'live-key-0123456789abcdef';
const OPPREF = 'opp_AbC-123.xyz~ZZ';     // opaque: must arrive exactly like this
const OBREF = 'ob_9f8e7d6c5b4a';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb', verify: (req, _res, buf) => { (req as any).rawBody = buf; } }));
app.use('/api/v1/public', publicLeadRoutes);

let n = 0;
const uid = (p: string) => `${p}_${Date.now().toString(36)}_${++n}`;
let A: any, B: any;

beforeAll(async () => {
  await startMongo();
  process.env.WEBSITE_TRACKING_KEY = KEY;
});
afterAll(async () => { await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  __resetRateLimits?.();
  const mk = async (slug: string) => {
    const t: any = await Tenant.create({ name: slug, slug, domain: `${slug}.test`, isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
    await LeadStage.create({ tenantId: t._id, name: 'New Lead', order: 0, color: '#000000', isActive: true, milestone: 'new', isDefault: true } as any);
    return t;
  };
  A = await mk('codebegun');
  B = await mk('other-inst');
});

const paidTouch = { at: new Date(Date.now() - 3600_000).toISOString(), landingUrl: 'https://www.codebegun.com/courses/java-full-stack?utm_source=chatgpt&utm_medium=paid&utm_campaign=dec-java&phone=9876512345&oppref=SHOULD_GO', referrer: 'https://chatgpt.com/c/abc?q=secret', utm_source: 'chatgpt', utm_medium: 'paid', utm_campaign: 'dec-java', hasOppref: true };
const attribution = (over: any = {}) => ({
  consent: { analytics: true, adMeasurement: true, version: '2026-12' },
  visitorId: 'v_abc123', sessionId: 's_abc123',
  firstTouch: paidTouch, lastTouch: paidTouch,
  openai: { oppref: OPPREF, obref: OBREF },
  ...over,
});
const enquire = (body: any, slug = 'codebegun') => request(app).post(`/api/v1/public/${slug}/website-lead`)
  .set('X-Forwarded-For', '49.37.10.20').send({ name: 'Priya', phone: '9876512345', email: 'priya@example.com', pageUrl: 'https://www.codebegun.com/courses/java-full-stack', ...body });

describe('reading attribution', () => {
  it('tells ChatGPT ads from ChatGPT organic, and the other channels', () => {
    expect(classifyTouch({ hasOppref: true })).toBe('chatgpt_ads');
    expect(classifyTouch({ source: 'chatgpt', medium: 'cpc' })).toBe('chatgpt_ads');
    // ChatGPT tags its own citations utm_source=chatgpt.com — organic, not paid.
    expect(classifyTouch({ source: 'chatgpt.com' })).toBe('chatgpt_organic');
    expect(classifyTouch({ referrer: 'https://chatgpt.com/' })).toBe('chatgpt_organic');
    expect(classifyTouch({ source: 'google', medium: 'cpc' })).toBe('google_ads');
    expect(classifyTouch({ hasGclid: true })).toBe('google_ads');
    expect(classifyTouch({ referrer: 'https://www.google.com/' })).toBe('organic_search');
    expect(classifyTouch({ source: 'instagram', medium: 'paid_social' })).toBe('meta_ads');
    expect(classifyTouch({ hasFbclid: true })).toBe('meta_ads');
    expect(classifyTouch({ source: 'facebook' })).toBe('organic_social');
    expect(classifyTouch({ source: 'whatsapp' })).toBe('whatsapp');
    expect(classifyTouch({ referrer: 'https://www.codebegun.com/about' })).toBe('direct');
    expect(classifyTouch({})).toBe('direct');
    expect(classifyTouch({ source: 'quora', medium: 'cpc' })).toBe('other_ads');
  });

  it('keeps only utm_* in URLs, and only origin + path of the referrer', () => {
    expect(sanitizeUrl('https://www.codebegun.com/courses/java?utm_source=chatgpt&phone=98765&oppref=x&email=a@b.c#top'))
      .toBe('https://www.codebegun.com/courses/java?utm_source=chatgpt');
    expect(sanitizeUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeUrl('https://user:pass@codebegun.com/x')).toBe('https://codebegun.com/x');
  });

  it('keeps OpenAI references exactly, refuses spaces or over-long ones', () => {
    expect(cleanRef(OPPREF, 1024)).toBe(OPPREF);
    expect(cleanRef(' padded', 1024)).toBe('');
    expect(cleanRef('a b', 1024)).toBe('');
    expect(cleanRef('x'.repeat(1025), 1024)).toBe('');
  });

  it('denies advertising measurement unless it is an explicit true', () => {
    const p = attributionFrom({ attribution: attribution({ consent: { analytics: true, version: '1' } }) }, { form: 'website' });
    expect(p.attribution?.consent?.adMeasurement).toBe(false);
    expect(p.openai).toBeUndefined();
    expect(attributionFrom({ attribution: attribution({ consent: { adMeasurement: 'yes please' } }) }, { form: 'website' }).openai).toBeUndefined();
    expect(attributionFrom({}, { form: 'website' })).toEqual({});
  });
});

describe('website-lead', () => {
  it('a consented ChatGPT ad enquiry: channel on the lead, references only in their own store', async () => {
    const r = await enquire({ attribution: attribution() });
    expect(r.status).toBe(201);
    const lead: any = await Lead.findOne({ tenantId: A._id }).lean();
    expect(lead.source).toBe('website'); // assignment rules and workflows still match
    expect(lead.attribution.channel).toBe('chatgpt_ads');
    expect(lead.attribution.consent.adMeasurement).toBe(true);
    expect(lead.attribution.hasOpenAiClick).toBe(true);
    expect(lead.attribution.firstTouch.campaign).toBe('dec-java');
    expect(lead.attribution.firstTouch.landingUrl).toBe('https://www.codebegun.com/courses/java-full-stack?utm_source=chatgpt&utm_medium=paid&utm_campaign=dec-java');
    expect(lead.attribution.firstTouch.referrer).toBe('https://chatgpt.com/c/abc');
    expect(JSON.stringify(lead)).not.toContain(OPPREF);
    expect(JSON.stringify(lead)).not.toContain(OBREF);
    const ids: any = await LeadAdIdentifier.findOne({ leadId: lead._id }).lean();
    expect(ids).toMatchObject({ provider: 'openai', oppref: OPPREF, obref: OBREF, form: 'website' });
    expect(String(ids.tenantId)).toBe(String(A._id));
    expect(ids.expireAt.getTime()).toBeGreaterThan(Date.now() + 34 * 86_400_000);
    // The visitor joins the lead (website visits panel).
    expect(await WebVisitor.countDocuments({ tenantId: A._id, visitorId: 'v_abc123', leadId: lead._id })).toBe(1);
  });

  it('a base64-style oppref (with + / = ~) is stored byte for byte, and is never taken from the stored URL', async () => {
    const raw = 'gAAAA+b/12=_x-y~z';
    const r = await enquire({ attribution: attribution({ openai: { oppref: raw }, lastTouch: { ...paidTouch, landingUrl: `https://www.codebegun.com/courses/java-full-stack?oppref=${encodeURIComponent(raw)}&utm_source=chatgpt` } }) });
    expect(r.status).toBe(201);
    const lead: any = await Lead.findOne({ tenantId: A._id }).lean();
    expect((await LeadAdIdentifier.findOne({ leadId: lead._id }).lean() as any).oppref).toBe(raw);
    expect(lead.attribution.lastTouch.landingUrl).toBe('https://www.codebegun.com/courses/java-full-stack?utm_source=chatgpt');
    // A value the browser mangled (+ read as a space) is refused, not "repaired".
    expect(cleanRef('gAAAA b/12=', 1024)).toBe('');
  });

  it('without advertising consent the lead is created and nothing of OpenAI is kept', async () => {
    const r = await enquire({ attribution: attribution({ consent: { analytics: true, adMeasurement: false, version: '2026-12' } }) });
    expect(r.status).toBe(201);
    const lead: any = await Lead.findOne({ tenantId: A._id }).lean();
    expect(lead.attribution.channel).toBe('chatgpt_ads'); // the landing said so (reporting), but…
    expect(lead.attribution.hasOpenAiClick).toBe(false);
    expect(await LeadAdIdentifier.countDocuments({})).toBe(0);
  });

  it('an old website build (flat utm_* only) works exactly as before, consent denied', async () => {
    const r = await enquire({ utm_source: 'chatgpt.com', utm_campaign: 'x' });
    expect(r.status).toBe(201);
    const lead: any = await Lead.findOne({ tenantId: A._id }).lean();
    expect(lead.utmParams.source).toBe('chatgpt.com');
    expect(lead.attribution.channel).toBe('chatgpt_organic');
    expect(lead.attribution.consent.adMeasurement).toBe(false);
    expect(await LeadAdIdentifier.countDocuments({})).toBe(0);
  });

  it('a form with no attribution at all saves no attribution', async () => {
    const r = await request(app).post('/api/v1/public/codebegun/website-lead').send({ name: 'Ravi', phone: '9876500000' });
    expect(r.status).toBe(201);
    const lead: any = await Lead.findOne({ tenantId: A._id }).lean();
    expect(lead.attribution).toBeUndefined();
  });

  it('a multipart form can send attribution as a JSON string', async () => {
    const r = await request(app).post('/api/v1/public/codebegun/website-lead')
      .field('name', 'Sita').field('phone', '9876511111').field('attribution', JSON.stringify(attribution()));
    expect(r.status).toBe(201);
    const lead: any = await Lead.findOne({ tenantId: A._id, name: 'Sita' }).lean();
    expect(lead.attribution.channel).toBe('chatgpt_ads');
    expect(await LeadAdIdentifier.countDocuments({ leadId: lead._id })).toBe(1);
  });

  it('a repeat enquiry keeps the first touch and channel, updates the latest, honours a withdrawal', async () => {
    await enquire({ attribution: attribution() });
    const google = { at: new Date().toISOString(), landingUrl: 'https://www.codebegun.com/?utm_source=google&utm_medium=cpc&utm_campaign=brand', utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'brand' };
    const r = await enquire({ attribution: { consent: { analytics: true, adMeasurement: false, version: '2026-12' }, firstTouch: google, lastTouch: google } });
    expect(r.status).toBe(200);
    expect(r.body.isExisting).toBe(true);
    expect(await Lead.countDocuments({ tenantId: A._id })).toBe(1);
    const lead: any = await Lead.findOne({ tenantId: A._id }).lean();
    expect(lead.attribution.channel).toBe('chatgpt_ads');
    expect(lead.attribution.firstTouch.campaign).toBe('dec-java');
    expect(lead.attribution.lastTouch.campaign).toBe('brand');
    expect(lead.attribution.latestChannel).toBe('google_ads');
    expect(lead.attribution.consent.adMeasurement).toBe(false);
    const ids: any = await LeadAdIdentifier.findOne({ leadId: lead._id }).lean();
    expect(ids.oppref).toBeUndefined();
    expect(ids.withdrawnAt).toBeTruthy();
  });

  it('another institute: its own lead and references, the first institute untouched', async () => {
    await enquire({ attribution: attribution() });
    const r = await enquire({ attribution: attribution({ openai: { oppref: 'opp_other' } }) }, 'other-inst');
    expect(r.status).toBe(201);
    expect(await Lead.countDocuments({ tenantId: A._id })).toBe(1);
    expect(await Lead.countDocuments({ tenantId: B._id })).toBe(1);
    const a: any = await LeadAdIdentifier.findOne({ tenantId: A._id }).lean();
    const b: any = await LeadAdIdentifier.findOne({ tenantId: B._id }).lean();
    expect(a.oppref).toBe(OPPREF);
    expect(b.oppref).toBe('opp_other');
  });
});

describe('course-lead (OTP required)', () => {
  const proof = async (phone: string) => {
    const token = crypto.randomBytes(16).toString('hex');
    await WebsiteVerification.create({ tenantId: String(A._id), requestId: uid('r'), phone, tokenHash: crypto.createHash('sha256').update(token).digest('hex'), tokenExpiresAt: new Date(Date.now() + 600_000), expiresAt: new Date(Date.now() + 600_000), verifiedAt: new Date() } as any);
    return token;
  };
  const course = (body: any) => request(app).post('/api/v1/public/codebegun/course-lead').send({
    course: 'fde', name: 'Priya', email: 'priya@example.com', phone: '9876512345', degree: 'B.Tech', designation: 'Student', graduationYear: 2025,
    pageUrl: 'https://www.codebegun.com/fde?utm_source=chatgpt', ...body,
  });

  it('unverified: refused as before, nothing stored', async () => {
    const r = await course({ attribution: attribution() });
    expect(r.status).toBe(401);
    expect(await LeadAdIdentifier.countDocuments({})).toBe(0);
  });

  it('verified: attribution with the course, visitor linked', async () => {
    const r = await course({ verificationToken: await proof('9876512345'), attribution: attribution() });
    expect(r.status).toBe(201);
    const lead: any = await Lead.findOne({ tenantId: A._id }).lean();
    expect(lead.attribution).toMatchObject({ channel: 'chatgpt_ads', form: 'course', courseKey: 'fde', visitorId: 'v_abc123' });
    expect(lead.customFields.phoneVerified).toBe('yes');
    expect(await LeadAdIdentifier.countDocuments({ leadId: lead._id, oppref: OPPREF })).toBe(1);
    expect(await WebVisitor.countDocuments({ visitorId: 'v_abc123', leadId: lead._id })).toBe(1);
  });
});

describe('consent changes from the website server', () => {
  it('withdrawing advertising measurement removes the references of the visitor’s leads', async () => {
    await enquire({ attribution: attribution() });
    expect((await request(app).post('/api/v1/public/codebegun/website-consent').send({ visitorId: 'v_abc123', consent: { adMeasurement: false } })).status).toBe(401);
    const r = await request(app).post('/api/v1/public/codebegun/website-consent').set('X-Tracking-Key', KEY)
      .send({ visitorId: 'v_abc123', consent: { adMeasurement: false, version: '2026-12' } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, leads: 1, withdrawn: 1 });
    const ids: any = await LeadAdIdentifier.findOne({}).lean();
    expect(ids.oppref).toBeUndefined();
    expect(ids.obref).toBeUndefined();
    const lead: any = await Lead.findOne({}).lean();
    expect(lead.attribution.consent.adMeasurement).toBe(false);
    expect(lead.attribution.consent.withdrawnAt).toBeTruthy();
  });

  it('the other institute’s key path cannot touch this institute’s leads', async () => {
    await enquire({ attribution: attribution() });
    const r = await request(app).post('/api/v1/public/other-inst/website-consent').set('X-Tracking-Key', KEY)
      .send({ visitorId: 'v_abc123', consent: { adMeasurement: false } });
    expect(r.body.leads).toBe(0);
    expect((await LeadAdIdentifier.findOne({}).lean() as any).oppref).toBe(OPPREF);
  });
});

describe('funnel events', () => {
  const post = (events: any[], extra: any = {}) => request(app).post('/api/v1/public/codebegun/website-events').set('Content-Type', 'application/json').set('X-Tracking-Key', KEY).send({
    visitorId: extra.visitorId || uid('v'), sessionId: extra.sessionId || uid('s'), consent: { analytics: true, version: '2026-12' },
    device: { type: 'mobile', os: 'Android', browser: 'Chrome' }, geo: { country: 'IN' }, events,
  });
  const ev = (type: string, props: any = {}, path = '/courses/java-full-stack') => ({ eventId: uid('e'), type, ts: new Date().toISOString(), path, props });

  it('accepts the new funnel types and the contract’s names, stores one name for each', async () => {
    const r = await post([
      ev('form_started', { formId: 'course' }), ev('otp_requested'), ev('otp_failed', { reason: 'wrong_code', attempt: 1 }),
      ev('otp_verified'), ev('form_validation_failed', { field: 'graduationYear', reason: 'out_of_range' }),
      ev('form_submission_failed', { status: 500 }), ev('course_cta_clicked', { label: 'Enquire now', course: 'java' }),
      ev('contents_viewed', { contentId: 'syllabus' }), ev('phone_clicked'), ev('page_viewed'),
    ]);
    expect(r.status).toBe(202);
    expect(r.body.accepted).toBe(10);
    const types = (await WebEvent.find({}).lean()).map((e: any) => e.type).sort();
    expect(types).toEqual(['call_click', 'content_view', 'cta_click', 'form_error', 'form_invalid', 'form_start', 'otp_fail', 'otp_request', 'otp_verify', 'page_view']);
  });

  it('refuses events only the CRM may record', async () => {
    const r = await post([ev('lead_created'), ev('page_view')]);
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/recorded by the CRM/);
    expect(r.body.accepted).toBe(1);
  });

  it('drops OpenAI references and typed values from props; tags the visit’s channel', async () => {
    await post([
      ev('session_start', { utm_source: 'chatgpt', utm_medium: 'paid', hasOppref: true, oppref: OPPREF, __obref: OBREF, referrer: 'https://chatgpt.com/' }, '/courses/java?utm_source=chatgpt'),
      ev('form_invalid', { field: 'phone', value: '98765', email: 'x@y.z' }),
    ], { sessionId: 's_paid' });
    const all = JSON.stringify(await WebEvent.find({}).lean());
    expect(all).not.toContain(OPPREF);
    expect(all).not.toContain(OBREF);
    expect(all).not.toContain('98765');
    const sess: any = await WebSession.findOne({ sessionId: 's_paid' }).lean();
    expect(sess.channel).toBe('chatgpt_ads');
    await post([ev('session_start', { utm_source: 'chatgpt.com', referrer: 'https://chatgpt.com/' })], { sessionId: 's_org' });
    expect((await WebSession.findOne({ sessionId: 's_org' }).lean() as any).channel).toBe('chatgpt_organic');
  });
});
