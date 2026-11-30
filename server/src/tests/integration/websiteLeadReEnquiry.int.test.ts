/**
 * A repeat website enquiry for an existing lead whose old timeline has an entry without
 * `createdBy` used to fail with a 500 ("activities.9.createdBy: Path `createdBy` is required"),
 * because the controller re-saved the whole lead just to un-archive it.
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(120_000);

import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import { submitWebsiteLead } from '../../controllers/publicLeadController';

const app = express();
app.use(express.json());
app.post('/public/:tenantSlug/website-lead', submitWebsiteLead);

let tenantId: any;
beforeAll(async () => {
  await startMongo();
  const t: any = await Tenant.create({ name: 'Acme', slug: 'acme-web', domain: 'acme-web.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = t._id;
  await LeadStage.create({ tenantId, name: 'New', isDefault: true, order: 1 } as any).catch(() => undefined);
});
afterAll(stopMongo);

it('accepts a repeat enquiry for an archived lead with a legacy timeline entry', async () => {
  // Written straight to the collection, as old data was: one activity has no createdBy.
  const _id = new mongoose.Types.ObjectId();
  await Lead.collection.insertOne({
    _id, tenantId, name: 'Old Lead', phone: '9010397797', email: 'old@x.test', source: 'website', priority: 'cold',
    createdBy: new mongoose.Types.ObjectId(), archivedAt: new Date(), archiveReason: 'stale',
    activities: [{ type: 'note', description: 'imported long ago', createdAt: new Date() }],
    createdAt: new Date(), updatedAt: new Date(),
  } as any);

  const r = await request(app).post('/public/acme-web/website-lead').send({ name: 'Old Lead', phone: '9010397797', message: 'Syllabus download' });
  expect(r.status).toBe(200);
  expect(r.body.isExisting).toBe(true);

  const lead: any = await Lead.findById(_id).lean();
  expect(lead.archivedAt).toBeNull();
  expect(lead.archiveReason).toBeUndefined();
  expect(lead.activities.length).toBeGreaterThan(1); // the re-enquiry note was added
});

it('a new number still creates a new lead', async () => {
  const r = await request(app).post('/public/acme-web/website-lead').send({ name: 'Fresh', phone: '9876501234', email: 'fresh@x.test' });
  expect(r.status).toBe(201);
  expect(await Lead.countDocuments({ phone: '+919876501234' })).toBe(1);
});
