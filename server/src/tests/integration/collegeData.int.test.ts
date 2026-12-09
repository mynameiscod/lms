/**
 * College Data end to end on a real MongoDB: imports (clean, de-duplicate, reject, colleges by name),
 * undo, last connected, STOP opts out, convert to lead, the WhatsApp send's safety rules (opted out,
 * quiet days, first batch then Continue, daily limit), the intake API key, and the permissions.
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'college-data-integration-test-secret-0123456789abcdef';

const mockSend = jest.fn();
jest.mock('../../services/whatsAppTemplateService', () => ({ sendTemplateTo: (...a: any[]) => mockSend(...a) }));

import User from '../../models/User';
import Role from '../../models/Role';
import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import WhatsAppTemplate from '../../models/WhatsAppTemplate';
import { CollegeContact, CollegeCampaign, DataCollege, CollegeDataConfig } from '../../models/CollegeData';
import collegeDataRoutes, { publicCollegeDataRoutes } from '../../routes/collegeDataRoutes';
import * as svc from '../../services/collegeDataService';
import * as send from '../../services/collegeCampaignService';

const app = express();
app.use(express.json());
app.use('/college-data', collegeDataRoutes);
app.use('/public/college-data', publicCollegeDataRoutes);

const tokens: Record<string, string> = {};
let tenantId = '';
let templateId = '';
const admin: svc.Actor = { id: '', name: 'Admin' };
const call = (method: string, path: string, who: string, body: any = {}) =>
  (request(app) as any)[method](path).set('Authorization', `Bearer ${tokens[who]}`).set('X-Tenant-Id', tenantId).send(body);

beforeAll(async () => {
  await startMongo();
  const t = await Tenant.create({ name: 'CD', slug: 'cd', domain: 'cd.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  const viewer = await Role.create({ name: 'Viewer', permissions: ['view_college_data'], tenantId: t._id } as any);
  const mk = async (who: string, role: string, extra: any = {}) => {
    const u: any = await User.create({ tenantId: t._id, firstName: who, lastName: 'T', email: `${who}@cd.test`, password: 'x', role, isActive: true, ...extra });
    tokens[who] = jwt.sign({ id: String(u._id), email: u.email, role, tenantId }, process.env.JWT_SECRET as string);
    return String(u._id);
  };
  admin.id = await mk('admin', 'TENANT_ADMIN');
  await mk('viewer', 'STAFF', { customRoleId: viewer._id });
  await mk('plain', 'STAFF');
  await LeadStage.collection.insertOne({ tenantId: t._id, name: 'New', order: 1 } as any);
  const tpl: any = await WhatsAppTemplate.collection.insertOne({ tenantId: t._id, name: 'course_launch', language: 'en', category: 'MARKETING', status: 'APPROVED', body: 'Hi {{1}}', buttons: [] } as any);
  templateId = String(tpl.insertedId);
  await User.create({ tenantId: t._id, firstName: 'Joined', lastName: 'Student', email: 'j@cd.test', password: 'x', role: 'STUDENT', phone: '+91 98480 00003' });
});
afterAll(stopMongo);
beforeEach(() => {
  mockSend.mockReset();
  let n = 0;
  mockSend.mockImplementation(async () => ({ ok: true, messageId: `wamid.${Date.now()}.${++n}` }));
});

describe('cleaning', () => {
  it('keeps real mobile numbers and passout years only', () => {
    expect(svc.cleanPhone('098480 12345')).toBe('919848012345');
    expect(svc.cleanPhone('+91-98480-12345')).toBe('919848012345');
    expect(svc.cleanPhone('9848012345.0')).toBe('919848012345');
    expect(svc.cleanPhone('12345')).toBe('');
    expect(svc.cleanPhone('4012345678')).toBe(''); // landline-looking
    expect(svc.cleanYear('Batch of 2026')).toBe(2026);
    expect(svc.cleanYear('1890')).toBeUndefined();
  });
});

let importId = '';
describe('importing', () => {
  it('adds, de-duplicates, rejects, and creates colleges named in the rows', async () => {
    const r = await svc.importChunk(tenantId, admin, {
      method: 'paste', source: 'TPO – ABC', firstRow: 2, rows: [
        { name: 'Ravi Kumar', phone: '9848000001', college: 'ABC Engineering College', passoutYear: '2026', branch: 'CSE' },
        { name: 'Ravi again', phone: '+91 98480 00001', college: 'ABC Engineering College' },
        { name: 'Sita', phone: '9848000002', college: 'abc engineering  college', passoutYear: 2025, tags: 'java, fresher' },
        { name: 'No phone', phone: '', college: 'ABC Engineering College' },
        { name: 'Bad', phone: '12345', college: 'ABC Engineering College' },
        { name: 'No college', phone: '9848000009' },
        { name: 'Joined', phone: '9848000003', college: 'XYZ Institute', passoutYear: 2024 },
      ],
    });
    importId = r.importId;
    expect(r.chunk).toEqual({ total: 7, added: 3, updated: 0, duplicates: 1, rejected: 3 });
    expect(await DataCollege.countDocuments({ tenantId })).toBe(2); // ABC typed two ways = one college
    const imp: any = await svc.getImport(tenantId, importId);
    expect(imp.rejected.map((x: any) => x.row)).toEqual([5, 6, 7]);
  });

  it('a second upload fills gaps without overwriting, and records both sources', async () => {
    const r = await svc.importChunk(tenantId, admin, { method: 'json', source: 'Job fair Dec', rows: [{ name: 'Different Name', phone: '9848000002', email: 'sita@x.com', college: 'ABC Engineering College' }], done: true });
    expect(r.chunk.updated).toBe(1);
    const c: any = await CollegeContact.findOne({ phoneKey: '9848000002' }).lean();
    expect(c.name).toBe('Sita');
    expect(c.email).toBe('sita@x.com');
    expect(c.sources.map((s: any) => s.source)).toEqual(['TPO – ABC', 'Job fair Dec']);
    expect(c.tags).toEqual(['java', 'fresher']);
  });

  it('undo removes only the untouched contacts it created', async () => {
    const extra = await svc.importChunk(tenantId, admin, { method: 'paste', source: 'Oops', rows: [
      { name: 'Temp One', phone: '9848000011', college: 'XYZ Institute' },
      { name: 'Temp Two', phone: '9848000012', college: 'XYZ Institute' },
    ], done: true });
    const two: any = await CollegeContact.findOne({ phoneKey: '9848000012' });
    await svc.logTouch(tenantId, admin, String(two._id), { kind: 'call', text: 'Called, interested' });
    const u = await svc.undoImport(tenantId, extra.importId);
    expect(u).toEqual({ deleted: 1, kept: 1 });
    expect(await CollegeContact.exists({ phoneKey: '9848000011' })).toBeNull();
    expect(await CollegeContact.exists({ phoneKey: '9848000012' })).not.toBeNull();
    await expect(svc.undoImport(tenantId, extra.importId)).rejects.toThrow(/already undone/);
  });
});

describe('contacts', () => {
  it('lists with filters, shows last connected, and spots who already joined', async () => {
    const abc: any = await DataCollege.findOne({ nameKey: 'abc engineering college' }).lean();
    const r = await svc.listContacts(tenantId, { collegeIds: [String(abc._id)], passoutYears: [2026] });
    expect(r.rows.map((x: any) => x.name)).toEqual(['Ravi Kumar']);
    const called = await svc.listContacts(tenantId, { search: '9848000012' });
    expect(called.rows[0].last).toMatchObject({ how: 'call', what: 'Called, interested' });
    const joined = await svc.listContacts(tenantId, { search: 'Joined' });
    expect(joined.rows[0].student).toMatchObject({ name: 'Joined Student' });
  });

  it('STOP on WhatsApp opts out; any other reply is recorded', async () => {
    await svc.onInboundWhatsApp(tenantId, '919848000001', 'Is there a weekend batch?');
    await svc.onInboundWhatsApp(tenantId, '919848000002', ' STOP ');
    const ravi: any = await CollegeContact.findOne({ phoneKey: '9848000001' }).lean();
    const sita: any = await CollegeContact.findOne({ phoneKey: '9848000002' }).lean();
    expect(ravi.lastContactKind).toBe('reply');
    expect(ravi.optedOut).toBeUndefined();
    expect(sita.optedOut.reason).toMatch(/STOP/);
    expect((await svc.listContacts(tenantId, {})).rows.map((x: any) => x.name)).not.toContain('Sita');
    expect((await svc.listContacts(tenantId, { status: 'opted_out' })).rows.map((x: any) => x.name)).toEqual(['Sita']);
  });

  it('converts to a lead once, with the college details', async () => {
    const ravi: any = await CollegeContact.findOne({ phoneKey: '9848000001' }).lean();
    const r = await svc.convertToLead(tenantId, admin, String(ravi._id), { course: 'Java Full Stack' });
    expect(r.linked).toBe(false);
    const lead: any = await Lead.findById(r.leadId).lean();
    expect(lead.source).toBe('college_data');
    expect(lead.phone).toMatch(/9848000001$/); // the lead's own hook adds +91
    expect(lead.customFields.college || lead.customFields.get?.('college')).toBe('ABC Engineering College');
    await expect(svc.convertToLead(tenantId, admin, String(ravi._id))).rejects.toThrow(/already a lead/);
  });
});

describe('WhatsApp sends', () => {
  beforeAll(async () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ name: `Bulk ${i}`, phone: `97000000${String(i).padStart(2, '0')}`, college: 'Bulk College', passoutYear: 2027 }));
    await svc.importChunk(tenantId, admin, { method: 'paste', source: 'Bulk list', rows, done: true });
  });

  it('previews who it reaches and what it may cost', async () => {
    const bulk: any = await DataCollege.findOne({ nameKey: 'bulk college' }).lean();
    const p = await send.preview(tenantId, { filter: { collegeIds: [String(bulk._id)] } });
    expect(p.count).toBe(12);
    expect(p.cost).toEqual({ low: 10, high: 11 });
  });

  it('sends a first batch, waits for Continue, then finishes; respects the daily limit; skips opted out', async () => {
    await svc.saveSettings(tenantId, { dailyLimit: 8, quietDays: 7, firstBatch: 3 });
    const bulk: any = await DataCollege.findOne({ nameKey: 'bulk college' }).lean();
    const victim: any = await CollegeContact.findOne({ phoneKey: '9700000005' }).lean();
    const c: any = await send.createCampaign(tenantId, admin, { name: 'Launch', templateId, values: ['{name}'], filter: { collegeIds: [String(bulk._id)] }, purpose: 'update' });
    await send.tick();
    let s: any = await send.getCampaign(tenantId, String(c._id));
    expect(s.status).toBe('check');
    expect(s.sent).toBe(3);
    expect(mockSend.mock.calls[0][3].body).toEqual(['Bulk']); // {name} → first name

    // Opted out after the send was set up: never messaged.
    await svc.setOptOut(tenantId, admin, [String(victim._id)], true, 'asked us');
    await send.campaignAction(tenantId, admin, String(c._id), 'continue');
    await send.tick();
    s = await send.getCampaign(tenantId, String(c._id));
    expect(s.sent).toBe(8); // daily limit 8
    expect(s.status).toBe('running');
    expect(s.note).toMatch(/Daily limit/);

    // Next day: carries on.
    await CollegeCampaign.updateOne({ _id: c._id }, { $set: { day: '2000-01-01', lockedUntil: null } });
    await send.tick();
    s = await send.getCampaign(tenantId, String(c._id));
    expect(s.status).toBe('done');
    expect(s.sent).toBe(11);
    expect(s.skipped).toBe(1);
    expect(mockSend.mock.calls.map((x) => x[2])).not.toContain('919700000005');
    const one: any = await CollegeContact.findOne({ phoneKey: '9700000000' }).lean();
    expect(one.lastContactKind).toBe('whatsapp');
    expect(one.touches.at(-1).text).toMatch(/Launch/);
  });

  it('nobody gets a second message within the quiet days', async () => {
    const bulk: any = await DataCollege.findOne({ nameKey: 'bulk college' }).lean();
    const p = await send.preview(tenantId, { filter: { collegeIds: [String(bulk._id)] } });
    expect(p.count).toBe(0);
    await expect(send.createCampaign(tenantId, admin, { name: 'Again', templateId, filter: { collegeIds: [String(bulk._id)] } })).rejects.toThrow(/Nobody to send to/);
  });
});

describe('API and permissions', () => {
  it('takes contacts with a valid key only', async () => {
    const { key } = await svc.createApiKey(tenantId, admin, { name: 'Website form', source: 'Website' });
    const ok = await request(app).post('/public/college-data/contacts').set('X-Api-Key', key)
      .send({ college: 'API College', contacts: [{ name: 'Api One', phone: '9600000001', passoutYear: 2026 }, { phone: 'x' }] });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ added: 1, rejected: 1 });
    const c: any = await CollegeContact.findOne({ phoneKey: '9600000001' }).lean();
    expect(c.sources[0].source).toBe('Website');
    const bad = await request(app).post('/public/college-data/contacts').set('X-Api-Key', 'cdk_' + 'a'.repeat(48)).send({ contacts: [{ phone: '9600000002' }] });
    expect(bad.status).toBe(401);
    const cfg: any = await CollegeDataConfig.findOne({ tenantId }).lean();
    await svc.revokeApiKey(tenantId, String(cfg.apiKeys[0]._id));
    expect((await request(app).post('/public/college-data/contacts').set('X-Api-Key', key).send({ contacts: [{ phone: '9600000003' }] })).status).toBe(401);
  });

  it('view-only can read but not import, send or export; no permission sees nothing', async () => {
    expect((await call('get', '/college-data/contacts', 'viewer')).status).toBe(200);
    expect((await call('post', '/college-data/imports', 'viewer', { method: 'paste', source: 'x', rows: [] })).status).toBe(403);
    expect((await call('post', '/college-data/campaigns/preview', 'viewer', { filter: {} })).status).toBe(403);
    expect((await call('get', '/college-data/contacts/export', 'viewer')).status).toBe(403);
    expect((await call('get', '/college-data/contacts', 'plain')).status).toBe(403);
    const csv = await call('get', '/college-data/contacts/export', 'admin');
    expect(csv.status).toBe(200);
    expect(csv.text).toMatch(/^﻿Name,Phone/);
    const cfg: any = await CollegeDataConfig.findOne({ tenantId }).lean();
    expect(cfg.exports.length).toBe(1);
  });
});
