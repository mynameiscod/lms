/**
 * OpenAI Ads PR B — server-side `lead_created` (services/openAiConversionService.ts).
 * Real routes and database; OpenAI's HTTP API is a mock — nothing leaves the machine.
 *
 * Queueing: only a new, consented, oppref-carrying website lead of the configured institute, only
 * while delivery is on; never a repeat enquiry, a failed submission, a manual lead, another
 * institute. Sending: payload (no personal data, oppref unchanged, stable id), validation-only,
 * delivered, temporary / permanent / rate-limited failures, retry exhaustion, concurrent workers,
 * stuck claims, consent withdrawn while queued, the reconciler, credentials never stored.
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
  setMany: jest.fn(async (entries: { key: string; value: string }[]) => { for (const e of entries) { if (e.value === '') delete values[e.key]; else values[e.key] = e.value; } }),
}));
jest.mock('../../services/googleSheetSyncService', () => ({ pushLeadStageChange: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../services/whatsAppDripService', () => ({ scheduleDripOnStageEntry: jest.fn().mockResolvedValue(undefined) }));
const fetchMock = jest.fn();
(global as any).fetch = (...a: any[]) => fetchMock(...a);

import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import LeadAdIdentifier from '../../models/LeadAdIdentifier';
import AdConversion from '../../models/AdConversion';
import WebsiteVerification from '../../models/WebsiteVerification';
import publicLeadRoutes from '../../routes/publicLeadRoutes';
import { __resetRateLimits } from '../../middleware/rateLimit';
import * as svc from '../../services/openAiConversionService';

const API_KEY = 'oa-conv-key-0123456789abcdefSECRET';
const PIXEL = 'MCqNyCjDhNdXTixTw8J4F2';
const OPPREF = 'opp_AbC-123.xyz~ZZ';
const OBREF = 'ob_9f8e7d6c5b4a';
const TRACK_KEY = 'live-key-0123456789abcdef';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb', verify: (req, _res, buf) => { (req as any).rawBody = buf; } }));
app.use('/api/v1/public', publicLeadRoutes);

let A: any, B: any;
let phoneN = 0;
const nextPhone = () => `98765${String(10000 + ++phoneN).slice(-5)}`;

const answer = (status = 200, body = '{}', headers: Record<string, string> = {}) => ({
  ok: status >= 200 && status < 300, status, text: async () => body, headers: { get: (h: string) => headers[h.toLowerCase()] ?? null },
});
const sent = () => fetchMock.mock.calls.filter((c) => String(c[0]).startsWith('https://bzr.openai.com')).map((c) => ({ url: String(c[0]), init: c[1], body: JSON.parse(c[1].body) }));

const touch = { at: new Date().toISOString(), landingUrl: 'https://www.codebegun.com/courses/java-full-stack?utm_source=chatgpt&utm_medium=paid&phone=98765&oppref=LEAK', utm_source: 'chatgpt', utm_medium: 'paid', hasOppref: true };
const attribution = (over: any = {}) => ({ consent: { analytics: true, adMeasurement: true, version: '2026-12' }, visitorId: `v_${phoneN}`, firstTouch: touch, lastTouch: touch, openai: { oppref: OPPREF, obref: OBREF }, ...over });
// Each enquiry from its own IP: the form keeps an in-memory limit of 10 a minute per IP.
const enquire = (over: any = {}, slug = 'codebegun', phone = nextPhone()) => request(app).post(`/api/v1/public/${slug}/website-lead`).set('X-Forwarded-For', `10.9.${Math.floor(phoneN / 200)}.${phoneN % 200 + 1}`)
  .send({ name: 'Priya', phone, email: `p${phone}@example.com`, attribution: attribution(), ...over });
const leadOf = async (phone: string) => Lead.findOne({ phone: { $regex: `${phone}$` } }).lean() as any;

beforeAll(async () => { await startMongo(); process.env.WEBSITE_TRACKING_KEY = TRACK_KEY; });
afterAll(async () => { await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  __resetRateLimits?.();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(answer(200, '{"ok":true}'));
  for (const k of Object.keys(values)) delete values[k];
  const mk = async (slug: string) => {
    const t: any = await Tenant.create({ name: slug, slug, domain: `${slug}.test`, isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
    await LeadStage.create({ tenantId: t._id, name: 'New Lead', order: 0, color: '#000000', isActive: true, milestone: 'new', isDefault: true } as any);
    return t;
  };
  A = await mk('codebegun');
  B = await mk('other-inst');
  Object.assign(values, {
    OPENAI_ADS_TENANT_ID: String(A._id), OPENAI_ADS_CONVERSION_ENABLED: 'true', OPENAI_ADS_PIXEL_ID: PIXEL,
    OPENAI_ADS_CONVERSION_API_KEY: API_KEY, OPENAI_ADS_VALIDATE_ONLY: 'false', OPENAI_ADS_MAX_RETRIES: '3',
  });
});

describe('queueing', () => {
  it('a new consented ChatGPT-ad website lead is queued once, with a stable id and the lead’s time', async () => {
    const phone = nextPhone();
    expect((await enquire({}, 'codebegun', phone)).status).toBe(201);
    const lead = await leadOf(phone);
    const rows: any[] = await AdConversion.find({}).lean();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ provider: 'openai', eventType: 'lead_created', status: 'pending', eventId: `cb-lead-${lead._id}-lead_created`, queuedBy: 'lead' });
    expect(new Date(rows[0].eventTime).getTime()).toBe(new Date(lead.createdAt).getTime());
    expect(JSON.stringify(rows[0])).not.toContain(OPPREF); // the outbox holds no reference
    // Queueing again changes nothing.
    expect(await svc.queueLeadConversion(String(A._id), lead._id)).toBe(false);
    expect(await AdConversion.countDocuments({})).toBe(1);
  });

  it('a repeat enquiry (duplicate lead) never queues', async () => {
    const phone = nextPhone();
    await enquire({}, 'codebegun', phone);
    await AdConversion.deleteMany({});
    const r = await enquire({}, 'codebegun', phone);
    expect(r.status).toBe(200);
    expect(r.body.isExisting).toBe(true);
    expect(await AdConversion.countDocuments({})).toBe(0);
  });

  it('nothing without advertising consent, without oppref, or for organic traffic', async () => {
    await enquire({ attribution: attribution({ consent: { analytics: true, adMeasurement: false, version: '1' } }) });
    await enquire({ attribution: attribution({ openai: { obref: OBREF } }) });
    await enquire({ attribution: { consent: { analytics: true, adMeasurement: true, version: '1' }, lastTouch: { landingUrl: 'https://www.codebegun.com/?utm_source=chatgpt.com', utm_source: 'chatgpt.com' } } });
    await enquire({ attribution: undefined, utm_source: 'google', utm_medium: 'cpc' });
    expect(await Lead.countDocuments({ tenantId: A._id })).toBe(4);
    expect(await AdConversion.countDocuments({})).toBe(0);
  });

  it('nothing for another institute, even with consent and oppref', async () => {
    expect((await enquire({}, 'other-inst')).status).toBe(201);
    expect(await LeadAdIdentifier.countDocuments({ tenantId: B._id })).toBe(1);
    expect(await AdConversion.countDocuments({})).toBe(0);
    const lead: any = await Lead.findOne({ tenantId: B._id }).lean();
    expect((await svc.eligibility(String(B._id), lead._id)).ok).toBe(false);
  });

  it('nothing while delivery is off', async () => {
    values.OPENAI_ADS_CONVERSION_ENABLED = 'false';
    await enquire();
    expect(await AdConversion.countDocuments({})).toBe(0);
    expect(await svc.processDueConversions()).toBe(0);
  });

  it('nothing for a failed submission (course form without OTP)', async () => {
    const r = await request(app).post('/api/v1/public/codebegun/course-lead').send({
      course: 'fde', name: 'X', email: 'x@example.com', phone: nextPhone(), degree: 'B.Tech', designation: 'Student', graduationYear: 2025, attribution: attribution(),
    });
    expect(r.status).toBe(401);
    expect(await AdConversion.countDocuments({})).toBe(0);
  });

  it('a verified course enquiry is queued', async () => {
    const phone = nextPhone();
    const token = crypto.randomBytes(16).toString('hex');
    await WebsiteVerification.create({ tenantId: String(A._id), requestId: `r${phone}`, phone, tokenHash: crypto.createHash('sha256').update(token).digest('hex'), tokenExpiresAt: new Date(Date.now() + 600_000), expiresAt: new Date(Date.now() + 600_000) } as any);
    const r = await request(app).post('/api/v1/public/codebegun/course-lead').send({
      course: 'fde', name: 'X', email: 'x@example.com', phone, degree: 'B.Tech', designation: 'Student', graduationYear: 2025, verificationToken: token, attribution: attribution(),
    });
    expect(r.status).toBe(201);
    expect(await AdConversion.countDocuments({ status: 'pending' })).toBe(1);
  });

  it('a manual lead is never eligible, even with a reference stored', async () => {
    const lead: any = await Lead.create({ tenantId: A._id, createdBy: new mongoose.Types.ObjectId(), name: 'Manual', phone: '9000000001', source: 'manual', stageId: (await LeadStage.findOne({ tenantId: A._id }))!._id } as any);
    await LeadAdIdentifier.create({ tenantId: A._id, leadId: lead._id, provider: 'openai', oppref: OPPREF, capturedAt: new Date(), expireAt: new Date(Date.now() + 86_400_000) } as any);
    expect(await svc.queueLeadConversion(String(A._id), lead._id)).toBe(false);
    expect(await svc.reconcile()).toBe(0);
  });

  it('the reconciler queues an eligible lead whose row was never written', async () => {
    const phone = nextPhone();
    await enquire({}, 'codebegun', phone);
    await AdConversion.deleteMany({}); // as if the process died between saving the lead and queueing
    expect(await svc.reconcile()).toBe(1);
    expect(await AdConversion.countDocuments({ queuedBy: 'reconcile' })).toBe(1);
    expect(await svc.reconcile()).toBe(0);
  });
});

describe('sending', () => {
  const queueOne = async (over: any = {}) => { const phone = nextPhone(); await enquire(over, 'codebegun', phone); return leadOf(phone); };

  it('delivers the documented payload — oppref unchanged, obref in user, no personal data', async () => {
    const lead = await queueOne();
    expect(await svc.processDueConversions()).toBe(1);
    const [call] = sent();
    expect(call.url).toBe(`https://bzr.openai.com/v1/events?pid=${PIXEL}`);
    expect(call.init.method).toBe('POST');
    expect(call.init.headers.Authorization).toBe(`Bearer ${API_KEY}`);
    expect(call.body).toEqual({
      validate_only: false,
      events: [{
        id: `cb-lead-${lead._id}-lead_created`, type: 'lead_created', timestamp_ms: new Date(lead.createdAt).getTime(),
        source_url: 'https://www.codebegun.com/courses/java-full-stack?utm_source=chatgpt&utm_medium=paid',
        action_source: 'web', oppref: OPPREF, user: { obref: OBREF }, data: { type: 'customer_action' },
      }],
    });
    const raw = call.init.body as string;
    for (const pii of ['Priya', lead.phone, lead.email, '98765', 'LEAK']) expect(raw).not.toContain(pii);
    const row: any = await AdConversion.findOne({}).lean();
    expect(row).toMatchObject({ status: 'delivered', attempts: 1, httpStatus: 200, validateOnly: false });
    expect(row.deliveredAt).toBeTruthy();
    // Nothing more to send.
    expect(await svc.processDueConversions()).toBe(0);
    expect(sent()).toHaveLength(1);
  });

  it('server-side only: an oppref from the landing URL (with + / = ~) goes unchanged, no user block without obref', async () => {
    const raw = 'gAAAA+b/12=_x-y~z';
    await queueOne({ attribution: attribution({ openai: { oppref: raw } }) });
    await svc.processDueConversions();
    const [call] = sent();
    expect(call.body.events[0].oppref).toBe(raw);
    expect(call.body.events[0].user).toBeUndefined();
    expect(Object.keys(call.body.events[0]).sort()).toEqual(['action_source', 'data', 'id', 'oppref', 'source_url', 'timestamp_ms', 'type']);
  });

  it('validation-only mode sends validate_only and records "validated"', async () => {
    values.OPENAI_ADS_VALIDATE_ONLY = 'true';
    await queueOne();
    await svc.processDueConversions();
    expect(sent()[0].body.validate_only).toBe(true);
    expect((await AdConversion.findOne({}).lean() as any).status).toBe('validated');
  });

  it('validation-only is the default when the setting is absent', () => {
    delete values.OPENAI_ADS_VALIDATE_ONLY;
    expect(svc.config().validateOnly).toBe(true);
  });

  it('a temporary failure is retried later with the same event id', async () => {
    await queueOne();
    fetchMock.mockResolvedValueOnce(answer(503, 'unavailable'));
    await svc.processDueConversions();
    let row: any = await AdConversion.findOne({}).lean();
    expect(row.status).toBe('retry_scheduled');
    expect(row.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 40_000);
    // Due now: sent again, same id.
    await AdConversion.updateOne({ _id: row._id }, { $set: { nextAttemptAt: new Date(Date.now() - 1000) } });
    await svc.processDueConversions();
    row = await AdConversion.findOne({}).lean();
    expect(row.status).toBe('delivered');
    expect(row.attempts).toBe(2);
    const ids = sent().map((s) => s.body.events[0].id);
    expect(ids[0]).toBe(ids[1]);
  });

  it('a rate limit waits at least as long as Retry-After', async () => {
    await queueOne();
    fetchMock.mockResolvedValueOnce(answer(429, '{"error":{"message":"slow down"}}', { 'retry-after': '1800' }));
    await svc.processDueConversions();
    const row: any = await AdConversion.findOne({}).lean();
    expect(row.status).toBe('retry_scheduled');
    expect(row.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(Date.now() + 1790_000);
    expect(row.lastError).toMatch(/429/);
  });

  it('a permanent failure is not retried, and the key never reaches the stored error', async () => {
    await queueOne();
    fetchMock.mockResolvedValueOnce(answer(400, `{"error":{"message":"bad event; header Bearer ${API_KEY}"}}`));
    await svc.processDueConversions();
    const row: any = await AdConversion.findOne({}).lean();
    expect(row.status).toBe('failed');
    expect(row.attempts).toBe(1);
    expect(JSON.stringify(row)).not.toContain(API_KEY);
    expect(row.lastError).toMatch(/400/);
  });

  it('gives up after the configured retries', async () => {
    values.OPENAI_ADS_MAX_RETRIES = '1';
    await queueOne();
    fetchMock.mockResolvedValue(answer(500, 'boom'));
    await svc.processDueConversions();
    await AdConversion.updateMany({}, { $set: { nextAttemptAt: new Date(Date.now() - 1000) } });
    await svc.processDueConversions();
    const row: any = await AdConversion.findOne({}).lean();
    expect(row.status).toBe('failed');
    expect(row.attempts).toBe(2);
    expect(row.lastError).toMatch(/gave up after 2/);
  });

  it('a network timeout counts as temporary', async () => {
    await queueOne();
    fetchMock.mockRejectedValueOnce(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    await svc.processDueConversions();
    expect((await AdConversion.findOne({}).lean() as any).status).toBe('retry_scheduled');
  });

  it('two workers at once never send the same row twice', async () => {
    for (let i = 0; i < 6; i++) await queueOne();
    fetchMock.mockImplementation(async () => { await new Promise((r) => setTimeout(r, 15)); return answer(200, '{}'); });
    await Promise.all([svc.processDueConversions(), svc.processDueConversions(), svc.processDueConversions()]);
    const ids = sent().map((s) => s.body.events[0].id);
    expect(ids).toHaveLength(6);
    expect(new Set(ids).size).toBe(6);
    expect(await AdConversion.countDocuments({ status: 'delivered', attempts: 1 })).toBe(6);
  });

  it('a claim stuck in processing is taken back after its lock passes', async () => {
    await queueOne();
    const claimed = await svc.claimNext(String(A._id));
    expect(claimed?.status).toBe('processing');
    expect(await svc.claimNext(String(A._id))).toBeNull(); // locked
    await AdConversion.updateOne({ _id: claimed!._id }, { $set: { lockedUntil: new Date(Date.now() - 1000) } });
    await svc.processDueConversions();
    const row: any = await AdConversion.findOne({}).lean();
    expect(row.status).toBe('delivered');
    expect(row.attempts).toBe(2);
  });

  it('consent withdrawn while queued: skipped, nothing sent', async () => {
    const lead = await queueOne();
    const r = await request(app).post('/api/v1/public/codebegun/website-consent').set('X-Tracking-Key', TRACK_KEY)
      .send({ visitorId: lead.attribution.visitorId, consent: { adMeasurement: false } });
    expect(r.body.withdrawn).toBe(1);
    await svc.processDueConversions();
    expect(sent()).toHaveLength(0);
    const row: any = await AdConversion.findOne({}).lean();
    expect(row.status).toBe('skipped');
    expect(row.lastError).toMatch(/withdrawn/);
  });

  it('a lead older than 7 days is skipped, not sent', async () => {
    const lead = await queueOne();
    const old = new Date(Date.now() - 8 * 86_400_000);
    await Lead.collection.updateOne({ _id: lead._id }, { $set: { createdAt: old, 'attribution.enquiryAt': old } });
    await svc.processDueConversions();
    expect(sent()).toHaveLength(0);
    expect((await AdConversion.findOne({}).lean() as any).lastError).toMatch(/7-day/);
  });

  it('missing credentials: nothing is sent, the row waits, the status says why', async () => {
    await queueOne();
    delete values.OPENAI_ADS_CONVERSION_API_KEY;
    expect(await svc.processDueConversions()).toBe(0);
    expect(sent()).toHaveLength(0);
    expect((await AdConversion.findOne({}).lean() as any).status).toBe('pending');
    const st = await svc.statusFor(String(A._id));
    expect(st.credentialConfigured).toBe(false);
    expect(st.problems.join(' ')).toMatch(/API key/);
    expect(JSON.stringify(st)).not.toContain(API_KEY);
  });

  it('the key is only ever sent to an https openai.com address', () => {
    values.OPENAI_ADS_CONVERSION_API_URL = 'https://evil.example.com/v1/events';
    expect(svc.configProblems(svc.config()).join(' ')).toMatch(/openai\.com/);
    values.OPENAI_ADS_CONVERSION_API_URL = 'http://bzr.openai.com/v1/events';
    expect(svc.configProblems(svc.config()).join(' ')).toMatch(/openai\.com/);
  });

  it('backoff grows, has jitter, and honours Retry-After', () => {
    const mid = () => 0.5;
    expect(svc.backoffMs(1, 0, mid)).toBe(60_000);
    expect(svc.backoffMs(3, 0, mid)).toBe(240_000);
    expect(svc.backoffMs(1, 0, () => 0)).toBe(48_000);
    expect(svc.backoffMs(1, 0, () => 1)).toBe(72_000);
    expect(svc.backoffMs(1, 900_000, mid)).toBe(900_000);
    expect(svc.backoffMs(30, 0, mid)).toBe(6 * 3600_000);
  });
});

describe('admin', () => {
  it('status, history and retry — never the key, never a reference', async () => {
    const phone = nextPhone();
    await enquire({}, 'codebegun', phone);
    fetchMock.mockResolvedValueOnce(answer(400, '{"error":{"message":"invalid"}}'));
    await svc.processDueConversions();
    let st = await svc.statusFor(String(A._id));
    expect(st).toMatchObject({ configuredForThisInstitute: true, enabled: true, validateOnly: false, credentialConfigured: true, pixelId: 'MCqN…J4F2' });
    expect(st.counts.failed).toBe(1);
    expect(st.lastFailed?.error).toMatch(/400/);
    const list = await svc.listConversions(String(A._id), { status: 'failed' });
    expect(list.total).toBe(1);
    expect(JSON.stringify(list)).not.toContain(OPPREF);
    expect(await svc.retry(String(A._id))).toBe(1);
    await svc.processDueConversions();
    st = await svc.statusFor(String(A._id));
    expect(st.counts.delivered).toBe(1);
    expect(sent().map((s) => s.body.events[0].id).every((id, _i, all) => id === all[0])).toBe(true);
    // Another institute sees nothing of it.
    const other = await svc.statusFor(String(B._id));
    expect(other.configuredForThisInstitute).toBe(false);
    expect(other.counts.delivered).toBe(0);
  });

  it('validate configuration sends one validation-only event without a click reference', async () => {
    const r = await svc.validateConfiguration(String(A._id));
    expect(r.ok).toBe(true);
    const [call] = sent();
    expect(call.body.validate_only).toBe(true);
    expect(call.body.events[0].oppref).toBeUndefined();
    expect(call.body.events[0].id).toMatch(/^cb-config-check-/);
    expect(await AdConversion.countDocuments({})).toBe(0);
    expect((await svc.validateConfiguration(String(B._id))).ok).toBe(false);
  });
});
