/**
 * Read-only leads feed for ad tools (GET /api/v1/external/leads): needs the leads:read scope
 * (never given by default), stays inside the key's institute, filters by date, and returns
 * attribution + stage + milestones with no personal details. Real database.
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);

import LeadStage from '../../models/LeadStage';
import Lead from '../../models/Lead';
import externalApiRoutes from '../../routes/externalApiRoutes';
import { createClient } from '../../services/externalApiService';

const app = express();
app.use(express.json());
app.use('/external', externalApiRoutes);

const T1 = new mongoose.Types.ObjectId();
const T2 = new mongoose.Types.ObjectId();
let leadsKey = '', defaultKey = '';

const lead = (tenantId: any, stageId: any, createdAt: string, extra: any = {}) => ({
  tenantId, stageId, createdAt: new Date(createdAt), updatedAt: new Date(createdAt),
  name: 'Ravi Kumar', email: 'ravi@example.com', phone: '+919876543210', notes: 'private note',
  source: 'meta_ads', ...extra,
});

beforeAll(async () => { await startMongo(); });
afterAll(async () => { await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  const [s1, won] = await LeadStage.collection.insertMany([
    { tenantId: T1, name: 'New', order: 1, category: 'new', milestone: 'new' },
    { tenantId: T1, name: 'Joined', order: 9, category: 'converted', milestone: 'enrolled' },
  ]).then((r) => Object.values(r.insertedIds));
  await Lead.collection.insertMany([
    lead(T1, s1, '2026-12-01T10:00:00+05:30', {
      sourceDetails: { platform: 'meta', campaignName: 'Java Dec', metaCampaignId: '120001', adSetName: 'Hyd 21-28', metaAdSetId: '120002', adId: '120003', adName: 'Reel 1', formId: '777' },
    }),
    lead(T1, won, '2026-12-05T10:00:00+05:30', {
      utmParams: { source: 'google', medium: 'cpc', campaign: 'brand' },
      milestones: { contactingAt: new Date('2026-12-05T12:00:00Z'), enrolledAt: new Date('2026-12-10T12:00:00Z') },
      paymentStatus: 'full_paid',
    }),
    lead(T1, s1, '2026-10-01T10:00:00+05:30'),
    lead(T2, s1, '2026-12-02T10:00:00+05:30'),
  ]);
  leadsKey = (await createClient({ tenantId: String(T1), userId: 'u1' }, { name: 'Puppy', scopes: ['leads:read'] })).key;
  defaultKey = (await createClient({ tenantId: String(T1), userId: 'u1' }, { name: 'College portal' })).key;
});

it('returns only this institute\'s leads in the date range, with attribution and no personal details', async () => {
  const r = await request(app).get('/external/leads?from=2026-12-01&to=2026-12-31').set('Authorization', `Bearer ${leadsKey}`);
  expect(r.status).toBe(200);
  expect(r.body.total).toBe(2);
  expect(r.body.hasMore).toBe(false);
  const [first, second] = r.body.data;
  expect(first).toMatchObject({
    platform: 'meta', campaignId: '120001', campaignName: 'Java Dec', adSetId: '120002', adSetName: 'Hyd 21-28',
    adId: '120003', adName: 'Reel 1', formId: '777', stage: 'New', isCustomer: false,
  });
  expect(second).toMatchObject({
    utmSource: 'google', utmCampaign: 'brand', campaignName: 'brand', stage: 'Joined', stageMilestone: 'enrolled',
    isCustomer: true, paymentStatus: 'full_paid', enrolledAt: '2026-12-10T12:00:00.000Z',
  });
  const body = JSON.stringify(r.body);
  for (const secret of ['Ravi', 'ravi@example.com', '9876543210', 'private note']) expect(body).not.toContain(secret);
});

it('defaults to the last 90 days and accepts the key in X-API-Key', async () => {
  const r = await request(app).get('/external/leads').set('X-API-Key', leadsKey);
  expect(r.status).toBe(200);
  expect(r.body.range.by).toBe('created');
});

it('a key made without choosing scopes cannot read leads', async () => {
  const r = await request(app).get('/external/leads').set('X-API-Key', defaultKey);
  expect(r.status).toBe(403);
  expect(r.body.error.code).toBe('insufficient_scope');
});

it('rejects bad dates and too-long ranges', async () => {
  const bad = await request(app).get('/external/leads?from=yesterday').set('X-API-Key', leadsKey);
  expect(bad.status).toBe(400);
  const long = await request(app).get('/external/leads?from=2024-01-01&to=2026-12-01').set('X-API-Key', leadsKey);
  expect(long.status).toBe(400);
});

it('pages through results', async () => {
  const r = await request(app).get('/external/leads?from=2026-09-01&to=2026-12-31&limit=2&page=1').set('X-API-Key', leadsKey);
  expect(r.body.total).toBe(3);
  expect(r.body.data).toHaveLength(2);
  expect(r.body.hasMore).toBe(true);
});

it('adds the counsellor, first call, lost reason, stage time, Meta lead id and gclid', async () => {
  const counsellor = new mongoose.Types.ObjectId();
  await mongoose.connection.collection('users').insertOne({ _id: counsellor, tenantId: T1, firstName: 'Sunil', lastName: 'Rao', email: 'sunil@example.com', role: 'STAFF' });
  const lostStage = (await LeadStage.collection.insertOne({ tenantId: T1, name: 'Lost', order: 20, category: 'lost', isLostStage: true })).insertedId;
  const reason = (await mongoose.connection.collection('leadreasons').insertOne({ tenantId: T1, name: 'Fee too high' })).insertedId;
  await Lead.collection.insertMany([
    lead(T1, lostStage, '2026-12-20T10:00:00+05:30', {
      assignedTo: counsellor, reasonId: reason, stageEnteredAt: new Date('2026-12-21T09:00:00Z'),
      telecallerMetrics: { firstCallAt: new Date('2026-12-20T05:10:00Z') },
      assignment: { firstCallAt: new Date('2026-12-21T05:00:00Z'), previousAssignees: [{ firstCallAt: new Date('2026-12-20T04:45:00Z') }] },
      metaSubmissionIds: ['9001', '9002'], customFields: { gclid: 'Cj0KCQ' },
    }),
    // Not lost now: an old reason must not be reported.
    lead(T1, (await LeadStage.findOne({ tenantId: T1, name: 'New' }))!._id, '2026-12-21T10:00:00+05:30', { reasonId: reason, lostReason: 'Old reason' }),
  ]);
  const r = await request(app).get('/external/leads?from=2026-12-20&to=2026-12-31').set('X-API-Key', leadsKey);
  const [lostLead, openLead] = r.body.data;
  expect(lostLead).toMatchObject({
    counselorName: 'Sunil Rao', firstCallAt: '2026-12-20T04:45:00.000Z', lostReason: 'Fee too high',
    stageUpdatedAt: '2026-12-21T09:00:00.000Z', metaLeadId: '9001', gclid: 'Cj0KCQ',
  });
  expect(openLead).toMatchObject({ counselorName: null, firstCallAt: null, lostReason: null, metaLeadId: null, gclid: null });
  expect(JSON.stringify(r.body)).not.toContain('sunil@example.com');
});
