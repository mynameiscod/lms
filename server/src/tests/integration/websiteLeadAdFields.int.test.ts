/**
 * Website enquiries carry their ad details (2026-12-24): UTMs, click ids, degree / year and a
 * leadEventId. The campaign shows as the lead's Campaign, click ids are kept exactly, a repeated
 * leadEventId is ignored, nothing new is ever rejected, and `test: true` saves nothing.
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(120_000);

import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import { submitWebsiteLead } from '../../controllers/publicLeadController';
import { websiteAdFieldsFrom } from '../../services/websiteLeadAttribution';

const app = express();
app.set('trust proxy', true);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.post('/public/:tenantSlug/website-lead', submitWebsiteLead);

const GCLID = 'Cj0KCQiA_Mixed-Case.Value==  ';   // trailing spaces are part of what was sent
const OPPREF = 'OpP_Ref-XyZ.123';
// Each request from its own address: the endpoint allows 10 a minute per address.
let ip = 0;
const post = () => request(app).post('/public/acme-utm/website-lead').set('X-Forwarded-For', `10.0.0.${++ip % 250}`);
const send = (body: any) => post().send(body);
const FULL = {
  name: 'Test User', phone: '9876543210', email: 'test@example.com', courseInterest: 'java_full_stack',
  message: 'Java Full Stack course enquiry Â· Degree: B.Tech Â· Year of graduation: 2022 Â· WhatsApp verified',
  phoneVerified: true, verificationToken: 'tok',
  utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'JFS_Dec_Search', utm_content: 'video_v2', utm_term: 'java course',
  gclid: GCLID, gbraid: 'GB-1', wbraid: 'WB-1', fbclid: 'IwAR_Abc', oppref: OPPREF,
  degree: 'B.Tech', graduationYear: 2022, leadEventId: 'lead_5715381c-1ba1-4203-a418-554bc27f42d7',
  pageUrl: 'https://www.codebegun.com/courses/java-full-stack?utm_source=google',
  someFieldWeDoNotKnow: { nested: true },
};

let tenantId: any;
beforeAll(async () => { await startMongo(); });
afterAll(stopMongo);
beforeEach(async () => {
  await clearCollections();
  const t: any = await Tenant.create({ name: 'Acme', slug: 'acme-utm', domain: 'acme-utm.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = t._id;
  await LeadStage.create({ tenantId, name: 'New', isDefault: true, order: 1 } as any);
});

describe('a new website enquiry with ad details', () => {
  it('stores everything and shows utm_campaign as the Campaign', async () => {
    const r = await send(FULL);
    expect(r.status).toBe(201);
    const lead: any = await Lead.findOne({ tenantId }).lean();
    expect(lead.source).toBe('google_ads');   // google / cpc = a Google ad click (2026-12-28)
    expect(lead.sourceDetails.campaignName).toBe('JFS_Dec_Search');   // case kept for display
    expect(lead.sourceDetails.adName).toBe('video_v2');
    expect(lead.utmParams).toMatchObject({ source: 'google', medium: 'cpc', campaign: 'jfs_dec_search', content: 'video_v2', term: 'java course' });
    expect(lead.sourceDetails.clickIds).toEqual({ gclid: GCLID, gbraid: 'GB-1', wbraid: 'WB-1', fbclid: 'IwAR_Abc', oppref: OPPREF });
    expect(lead.sourceDetails.leadEventId).toBe(FULL.leadEventId);
    expect(lead.leadEventIds).toEqual([FULL.leadEventId]);
    expect(lead.customFields).toMatchObject({ degree: 'B.Tech', graduationYear: '2022' });
  });

  it('without utm_campaign the lead stays plain "website"', async () => {
    const r = await send({ name: 'Plain', phone: '9876500001' });
    expect(r.status).toBe(201);
    const lead: any = await Lead.findOne({ tenantId }).lean();
    expect(lead.sourceDetails.campaignName).toBeUndefined();
    expect(lead.sourceDetails.clickIds).toBeUndefined();
    expect(lead.leadEventIds).toBeUndefined();
  });

  it('never rejects odd values: they are dropped and the lead is still created', async () => {
    const r = await send({ name: 'Odd', phone: '9876500002', graduationYear: 'twenty', gclid: { a: 1 }, leadEventId: 'has spaces <x>', utm_campaign: 42 });
    expect(r.status).toBe(201);
    const lead: any = await Lead.findOne({ tenantId }).lean();
    expect(lead.customFields?.graduationYear).toBeUndefined();
    expect(lead.sourceDetails.clickIds).toBeUndefined();
    expect(lead.leadEventIds).toBeUndefined();
    expect(lead.sourceDetails.campaignName).toBe('42');
  });

  it('accepts a form post (all strings) the same way', async () => {
    const r = await post().type('form')
      .send({ name: 'Form', phone: '9876500003', utm_campaign: 'Form_Camp', graduationYear: '2023', leadEventId: 'lead_form-1' });
    expect(r.status).toBe(201);
    const lead: any = await Lead.findOne({ tenantId }).lean();
    expect(lead.sourceDetails.campaignName).toBe('Form_Camp');
    expect(lead.customFields.graduationYear).toBe('2023');
  });
});

describe('leadEventId', () => {
  it('the same leadEventId twice makes one lead and one entry, nothing more', async () => {
    expect((await send(FULL)).status).toBe(201);
    const before: any = await Lead.findOne({ tenantId }).lean();
    const again = await send(FULL);
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ success: true, isExisting: true, duplicate: true });
    expect(await Lead.countDocuments({ tenantId })).toBe(1);
    const after: any = await Lead.findOne({ tenantId }).lean();
    expect(after.activities.length).toBe(before.activities.length);   // no "came back" entry
    expect(after.reEnquiries || []).toHaveLength(0);
  });

  it('a new enquiry from a known person keeps the first campaign and logs the new one as a comeback', async () => {
    await send({ ...FULL, clickIds: undefined, gclid: undefined, degree: undefined, graduationYear: undefined });
    const r = await send({ ...FULL, utm_campaign: 'JFS_Jan_Retarget', leadEventId: 'lead_second', degree: 'MCA' });
    expect(r.status).toBe(200);
    expect(r.body.isExisting).toBe(true);
    const lead: any = await Lead.findOne({ tenantId }).lean();
    expect(lead.sourceDetails.campaignName).toBe('JFS_Dec_Search');
    expect(lead.reEnquiries.at(-1).campaignName).toBe('JFS_Jan_Retarget');
    expect(lead.leadEventIds).toEqual([FULL.leadEventId, 'lead_second']);
    expect(lead.sourceDetails.clickIds.gclid).toBe(GCLID);   // filled in, it was missing
    expect(lead.customFields.degree).toBe('MCA');             // filled in, it was missing
    // â€¦and a retry of that second enquiry is ignored too.
    expect((await send({ ...FULL, leadEventId: 'lead_second' })).body.duplicate).toBe(true);
  });

  it('an older lead with no campaign gets the one from its new enquiry', async () => {
    await send({ name: 'Old', phone: '9876500009' });
    await send({ name: 'Old', phone: '9876500009', utm_campaign: 'Late_Camp', utm_source: 'meta' });
    const lead: any = await Lead.findOne({ tenantId }).lean();
    expect(lead.sourceDetails.campaignName).toBe('Late_Camp');
    expect(lead.utmParams.source).toBe('meta');
  });
});

describe('test mode', () => {
  it('checks and echoes the fields but saves nothing', async () => {
    const r = await send({ ...FULL, test: true });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ success: true, test: true });
    expect(r.body.received).toMatchObject({ campaign: 'JFS_Dec_Search', degree: 'B.Tech', graduationYear: 2022, leadEventId: FULL.leadEventId });
    expect(r.body.received.clickIds.gclid).toBe(GCLID);
    expect(await Lead.countDocuments({})).toBe(0);
  });

  it('echoes fbp, fbc and adConsent as a real enquiry would store them', async () => {
    const r = await send({ ...FULL, test: true, fbp: 'fb.1.1766500000000.1234567890', fbc: 'fb.1.1766500000000.IwAR_Abc', adConsent: 'granted' });
    expect(r.body.received).toMatchObject({ fbp: 'fb.1.1766500000000.1234567890', fbc: 'fb.1.1766500000000.IwAR_Abc', adConsent: true });
    expect(r.body.warnings).toBeUndefined();
    // No fbc: built from fbclid, as a real enquiry does. Nothing sent: null.
    const r2 = await send({ ...FULL, test: true });
    expect(r2.body.received.fbc).toMatch(/^fb\.1\.\d{13}\.IwAR_Abc$/);
    expect(r2.body.received).toMatchObject({ fbp: null, adConsent: null });
    expect(await Lead.countDocuments({})).toBe(0);
  });

  it('warns when fbp, fbc or adConsent would be dropped', async () => {
    const { fbclid, ...noClick } = FULL;
    const r = await send({ ...noClick, test: true, fbp: '1234567890', fbc: 'IwAR_only', adConsent: 'maybe' });
    expect(r.body.received).toMatchObject({ fbp: null, fbc: null, adConsent: null });
    expect(r.body.warnings).toHaveLength(3);
    expect(r.body.warnings[0]).toMatch(/^fbp was sent/);
    const r2 = await send({ ...FULL, test: true, fbc: 'not-a-cookie' });
    expect(r2.body.warnings).toEqual([expect.stringMatching(/built from fbclid/)]);
  });

  it('still says what is missing', async () => {
    const r = await send({ test: 'true', phone: '9876543210' });
    expect(r.status).toBe(400);
    expect(r.body.test).toBe(true);
  });
});

describe('websiteAdFieldsFrom', () => {
  it('keeps click ids byte for byte and drops broken ones', () => {
    const f = websiteAdFieldsFrom({ gclid: '  Ab C  ', fbclid: 'x\ny', oppref: 'a'.repeat(1001), wbraid: '' });
    expect(f.clickIds).toEqual({ gclid: '  Ab C  ' });
  });
  it('graduation year must be a sensible year', () => {
    const now = new Date('2026-12-24');
    expect(websiteAdFieldsFrom({ graduationYear: '2022' }, now).graduationYear).toBe(2022);
    expect(websiteAdFieldsFrom({ graduationYear: 1975 }, now).graduationYear).toBeUndefined();
    expect(websiteAdFieldsFrom({ graduationYear: 2040 }, now).graduationYear).toBeUndefined();
  });
});
