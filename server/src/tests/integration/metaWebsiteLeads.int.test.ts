/**
 * Website enquiries → Meta (the "website" channel of the Meta CRM events): the form endpoint stores
 * the browser ids and ad consent, a server-side "Lead" is queued with the pixel's eventID, later
 * stages follow, and nothing goes without consent or with the switch off. Real database; settings
 * and Meta's HTTP API are stood in for.
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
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
const fetchMock = jest.fn();
(global as any).fetch = (...a: any[]) => fetchMock(...a);

import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import MetaCrmEvent from '../../models/MetaCrmEvent';
import { submitWebsiteLead } from '../../controllers/publicLeadController';
import { changeStage } from '../../services/leadLifecycleService';
import { processDueMetaEvents, sha256 } from '../../services/metaCrmEventService';
import { websiteTrackingFrom, parseConsent, browserEventId } from '../../services/metaWebsiteTracking';

const app = express();
app.set('trust proxy', 1);
app.use(express.json());
app.post('/public/:tenantSlug/website-lead', submitWebsiteLead);

const ADMIN = { id: String(new mongoose.Types.ObjectId()), role: 'TENANT_ADMIN' };
const FBP = 'fb.1.1764000000000.1234567890';
const FBC = 'fb.1.1764000000000.IwAR_abc123';
const UA = 'Mozilla/5.0 (Linux; Android 14) Chrome/131';
let T: any, qualified: any;

beforeAll(async () => { await startMongo(); });
afterAll(async () => { await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  for (const k of Object.keys(values)) delete values[k];
  fetchMock.mockReset();
  Object.assign(values, {
    META_CRM_MODE: 'live', META_CRM_DATASET_ID: '999888777', META_CRM_ACCESS_TOKEN: 'EAAtoken', META_CRM_SOURCE_NAME: 'CodeBegun LMS',
    META_WEBSITE_EVENTS: 'on',
  });
  const t: any = await Tenant.create({ name: 'Acme', slug: 'acme-meta', domain: 'acme-meta.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  T = t._id;
  await LeadStage.create({ tenantId: T, name: 'New Lead', order: 0, color: '#000000', isActive: true, milestone: 'new', isDefault: true } as any);
  qualified = await LeadStage.create({ tenantId: T, name: 'Qualified', order: 2, color: '#000000', isActive: true, milestone: 'qualified' } as any);
});

const enquire = (extra: any = {}) => request(app).post('/public/acme-meta/website-lead')
  .set('User-Agent', UA).set('X-Forwarded-For', '49.37.10.20')
  .send({ name: 'Priya', phone: '9876512345', email: 'Priya@Example.com', pageUrl: 'https://www.codebegun.com/courses/java', ...extra });
const settle = async (n: number) => { for (let i = 0; i < 50; i++) { if (await MetaCrmEvent.countDocuments({}) >= n) return; await new Promise(r => setTimeout(r, 20)); } };
const answer = () => fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '{"events_received":1}' });
const sentBodies = () => fetchMock.mock.calls.map(c => JSON.parse(c[1].body).data[0]);

describe('reading the form', () => {
  it('keeps fbp/fbc, builds fbc from fbclid, reads consent, IP and browser', () => {
    const now = new Date('2026-12-01T10:00:00Z');
    const req: any = { ip: '1.2.3.4', headers: { 'user-agent': UA, referer: 'https://www.codebegun.com/' }, body: { fbp: FBP, fbclid: 'IwAR_xyz', adConsent: 'true' } };
    expect(websiteTrackingFrom(req, now)).toEqual({
      fbp: FBP, fbc: `fb.1.${now.getTime()}.IwAR_xyz`, clientIp: '1.2.3.4', userAgent: UA,
      pageUrl: 'https://www.codebegun.com/', adConsent: true, capturedAt: now,
    });
  });
  it('stores nothing when the website sent no Meta data (an old form)', () => {
    expect(websiteTrackingFrom({ ip: '1.2.3.4', headers: {}, body: { name: 'x' } } as any)).toBeUndefined();
    expect(websiteTrackingFrom({ ip: '1.2.3.4', headers: {}, body: { fbp: 'not-a-cookie' } } as any)).toBeUndefined();
  });
  it('parses consent and the browser event id strictly', () => {
    expect(parseConsent(true)).toBe(true);
    expect(parseConsent('denied')).toBe(false);
    expect(parseConsent(undefined)).toBeUndefined();
    expect(browserEventId({ metaEventId: 'lead-7f3a9c' })).toBe('lead-7f3a9c');
    expect(browserEventId({ metaEventId: 'bad id with spaces' })).toBeUndefined();
    // The website sends leadEventId (2026-12-24); it wins over the older name.
    expect(browserEventId({ leadEventId: 'lead_5715381c-1ba1-4203-a418-554bc27f42d7' })).toBe('lead_5715381c-1ba1-4203-a418-554bc27f42d7');
    expect(browserEventId({ leadEventId: 'lead_new', metaEventId: 'lead-old' })).toBe('lead_new');
  });
});

describe('the website sends leadEventId', () => {
  it('is used as the event_id of the Lead the LMS sends', async () => {
    const r = await enquire({ fbclid: 'IwAR_abc123', adConsent: true, leadEventId: 'lead_5715381c-1ba1' });
    expect(r.status).toBe(201);
    await settle(1);
    const ev: any = await MetaCrmEvent.findOne({}).lean();
    expect(ev).toMatchObject({ milestone: 'lead', eventName: 'Lead', eventId: 'lead_5715381c-1ba1', channel: 'website' });
  });
});

describe('a consented website enquiry', () => {
  it('stores the Meta data, queues a Lead with the pixel eventID, and sends it as a website event', async () => {
    const r = await enquire({ fbp: FBP, fbc: FBC, adConsent: true, metaEventId: 'lead-7f3a9c' });
    expect(r.status).toBe(201);
    const lead: any = await Lead.findOne({ tenantId: T }).lean();
    expect(lead.sourceDetails.metaWeb).toMatchObject({ fbp: FBP, fbc: FBC, clientIp: '49.37.10.20', userAgent: UA, adConsent: true });

    await settle(1);
    const ev: any = await MetaCrmEvent.findOne({}).lean();
    expect(ev).toMatchObject({ milestone: 'lead', eventName: 'Lead', eventId: 'lead-7f3a9c', channel: 'website', status: 'pending' });

    answer();
    await processDueMetaEvents();
    const [sent] = sentBodies();
    expect(sent).toMatchObject({
      event_name: 'Lead', event_id: 'lead-7f3a9c', action_source: 'website', event_source_url: 'https://www.codebegun.com/courses/java',
      custom_data: { lead_source: 'website', lead_event_source: 'CodeBegun LMS' },
    });
    expect(sent.user_data).toMatchObject({
      fbp: FBP, fbc: FBC, client_ip_address: '49.37.10.20', client_user_agent: UA,
      ph: [sha256('919876512345')], em: [sha256('priya@example.com')], external_id: [sha256(String(lead._id))],
    });
    expect(sent.user_data.lead_id).toBeUndefined();
    expect(sent.custom_data.event_source).toBeUndefined(); // not a Lead Ads (crm) event
  });

  it('later stages go too, as CRM-side (system_generated) events with the same ids', async () => {
    await enquire({ fbp: FBP, adConsent: true });
    const lead: any = await Lead.findOne({ tenantId: T }).lean();
    await changeStage({ tenantId: String(T), leadId: String(lead._id), stageId: String(qualified._id), actor: ADMIN, source: 'bulk' });
    await settle(4); // lead + contacting + connected + qualified
    const evs = await MetaCrmEvent.find({}).lean();
    expect(evs.map(e => e.milestone).sort()).toEqual(['connected', 'contacting', 'lead', 'qualified']);
    expect(evs.every(e => e.channel === 'website' && e.status === 'pending')).toBe(true);

    answer();
    await processDueMetaEvents();
    const q = sentBodies().find(b => b.event_name === 'Qualified Lead');
    expect(q).toMatchObject({ action_source: 'system_generated', user_data: { fbp: FBP } });
    expect(q.event_source_url).toBeUndefined();
  });
});

describe('what is not sent', () => {
  it('no consent: recorded as skipped with the reason, never sent', async () => {
    await enquire({ fbp: FBP, adConsent: false });
    await settle(1);
    const ev: any = await MetaCrmEvent.findOne({}).lean();
    expect(ev.status).toBe('skipped');
    expect(ev.lastError).toMatch(/advertising cookies/);
    await processDueMetaEvents();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('with consent no longer required, the same enquiry is sent', async () => {
    values.META_WEBSITE_REQUIRE_CONSENT = 'false';
    await enquire({ fbp: FBP, adConsent: false });
    await settle(1);
    expect((await MetaCrmEvent.findOne({}).lean())!.status).toBe('pending');
  });

  it('website events switched off: the Meta data is kept, but no event is queued', async () => {
    values.META_WEBSITE_EVENTS = 'off';
    await enquire({ fbp: FBP, adConsent: true });
    await new Promise(r => setTimeout(r, 150));
    expect(await MetaCrmEvent.countDocuments({})).toBe(0);
    expect((await Lead.findOne({ tenantId: T }).lean() as any).sourceDetails.metaWeb.fbp).toBe(FBP);
  });

  it('switched off after queueing: the waiting event is skipped at send time', async () => {
    await enquire({ fbp: FBP, adConsent: true });
    await settle(1);
    values.META_WEBSITE_EVENTS = 'off';
    await processDueMetaEvents();
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await MetaCrmEvent.findOne({}).lean())!.status).toBe('skipped');
  });

  it('an old website form (no Meta data) behaves as before: nothing stored, nothing queued', async () => {
    await enquire();
    await new Promise(r => setTimeout(r, 150));
    expect((await Lead.findOne({ tenantId: T }).lean() as any).sourceDetails.metaWeb).toBeUndefined();
    expect(await MetaCrmEvent.countDocuments({})).toBe(0);
  });

  it('a repeat enquiry fills in Meta data the lead lacked, without a second Lead event', async () => {
    await enquire();
    await enquire({ fbp: FBP, adConsent: true });
    await new Promise(r => setTimeout(r, 150));
    expect((await Lead.findOne({ tenantId: T }).lean() as any).sourceDetails.metaWeb.fbp).toBe(FBP);
    expect(await MetaCrmEvent.countDocuments({})).toBe(0);
  });
});
