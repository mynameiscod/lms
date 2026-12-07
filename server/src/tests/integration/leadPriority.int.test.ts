/**
 * Lead priority by the fixed rules (2026-12-07), through the real paths: a website enquiry (no
 * details → Warm, no longer always Hot), a Meta-style lead scored on create, the bot learning the
 * year and degree, a counsellor's hand-picked priority (kept) and "Automatic" (back to the rules),
 * a repeat enquiry (no longer forces Hot), re-scoring (preview, then apply), the settings API, and an
 * institute with Lead Scoring switched off (old behaviour untouched).
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(180_000);

import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import LeadScoringConfig from '../../models/LeadScoringConfig';
import User from '../../models/User';
import { WebsiteCourse } from '../../models/WebsiteBatch';
import { submitWebsiteLead } from '../../controllers/publicLeadController';
import { updateLead } from '../../controllers/leadController';
import { getConfig, updateConfig, rescoreAll, tryRules } from '../../controllers/leadScoringController';
import { scoreAndAssignLead } from '../../services/leadScoringService';
import { recordReEnquiry } from '../../services/leadReEnquiryService';
import { saveLearned } from '../../services/workflow/admissionBot';
import { forgetPrioritySettings, rescoreTenant } from '../../services/leadPriority/applyPriority';

let on: any; let off: any; let adminId: any;
let asTenant: any;
const app = express();
app.use(express.json());
app.post('/public/:tenantSlug/website-lead', submitWebsiteLead);
const staff = express.Router();
staff.use((req: any, _res, next) => { req.user = { id: String(adminId), role: 'TENANT_ADMIN', tenantId: String(asTenant) }; req.userId = String(adminId); req.tenantId = String(asTenant); next(); });
staff.put('/leads/:leadId', updateLead as any);
staff.get('/lead-scoring/config', getConfig as any);
staff.put('/lead-scoring/config', updateConfig as any);
staff.post('/lead-scoring/rescore-all', rescoreAll as any);
staff.post('/lead-scoring/try', tryRules as any);
app.use('/api', staff);

const newLead = async (tenantId: any, fields: Record<string, any>) => {
  const stage: any = await LeadStage.findOne({ tenantId }).lean();
  return Lead.create({ tenantId, createdBy: adminId, stageId: stage._id, source: 'facebook', priority: 'warm', activities: [], ...fields } as any);
};
const get = (id: any): Promise<any> => Lead.findById(id).lean() as any;

beforeAll(async () => {
  await startMongo();
  adminId = new mongoose.Types.ObjectId();
  on = (await Tenant.create({ name: 'CodeBegun', slug: 'cb-on', domain: 'cb-on.test', isActive: true, adminId } as any))._id;
  off = (await Tenant.create({ name: 'Other', slug: 'cb-off', domain: 'cb-off.test', isActive: true, adminId } as any))._id;
  await User.collection.insertOne({ _id: adminId, tenantId: on, email: 'admin@x.test', role: 'TENANT_ADMIN', isActive: true } as any);
  for (const t of [on, off]) await LeadStage.create({ tenantId: t, name: 'New', isDefault: true, order: 1 } as any).catch(() => undefined);
  await LeadScoringConfig.create({ tenantId: on, isActive: true, scoringRules: [{ field: 'name', operator: 'not_empty', value: '', points: 1, label: 'Has name' }] } as any);
  await WebsiteCourse.create({ tenantId: String(on), key: 'java_full_stack', name: 'Java Full Stack with AI', active: true } as any);
  await WebsiteCourse.create({ tenantId: String(on), key: 'data_analytics', name: 'Data Analytics with AI', active: true } as any);
  asTenant = on;
});
afterAll(stopMongo);
beforeEach(() => { forgetPrioritySettings(); asTenant = on; });

describe('a lead coming in', () => {
  it('a Meta-style lead: 2026 + B.Tech (no branch) + an offered course → Hot, score 3, with the reason', async () => {
    const l = await newLead(on, { name: 'Ravi', phone: '9000000001', courseInterest: ['Data Analytics'], customFields: { '🎓_passout_year': '2026', 'your_qualification?': 'engineering(b._tech_/_b.e)' } });
    const r = await scoreAndAssignLead(l, on);
    expect(r.priority).toBe('hot');
    const saved = await get(l._id);
    expect(saved).toMatchObject({ priority: 'hot', score: 3 });
    expect(saved.priorityAuto.reason).toContain('passed out 2026');
    expect(saved.priorityAuto.facts).toMatchObject({ year: 2026, degree: 'B.Tech / B.E', courseOffered: true });
  });

  it('a course we do not offer → Warm; 2024 → Cold', async () => {
    const a = await newLead(on, { name: 'A', phone: '9000000002', courseInterest: ['SAP FICO'], customFields: { passoutYear: '2026', qualification: 'B.Tech CSE' } });
    const b = await newLead(on, { name: 'B', phone: '9000000003', customFields: { passoutYear: '2024', qualification: 'B.Tech CSE' } });
    await scoreAndAssignLead(a, on); await scoreAndAssignLead(b, on);
    expect((await get(a._id)).priority).toBe('warm');
    expect((await get(b._id)).priority).toBe('cold');
  });

  it('a website enquiry with no details is Warm (no longer always Hot)', async () => {
    const r = await request(app).post('/public/cb-on/website-lead').send({ name: 'Web One', phone: '9000000010', courseInterest: 'Java Full Stack' });
    expect(r.status).toBe(201);
    const l: any = await Lead.findOne({ name: 'Web One' }).lean();
    expect(l.priority).toBe('warm');
    expect(l.priorityAuto.reason).toMatch(/^Details missing/);
    expect(l.activities[0].description).toBe('New lead from the website.');
  });

  it('the bot learning the year and degree decides it again', async () => {
    const l: any = await Lead.findOne({ name: 'Web One' }).lean();
    await saveLearned(String(on), l, { gradYear: 2026, qualification: 'MCA' } as any);
    const saved = await get(l._id);
    expect(saved.priority).toBe('hot');
    expect(saved.activities.some((a: any) => /^Priority warm → hot/.test(a.description))).toBe(true);
  });
});

describe('a counsellor choosing the priority', () => {
  it('a changed priority is kept, even when details change later; "auto" hands it back to the rules', async () => {
    const l = await newLead(on, { name: 'Manual', phone: '9000000020', customFields: { passoutYear: '2026', qualification: 'BCA' } });
    await scoreAndAssignLead(l, on);
    expect((await get(l._id)).priority).toBe('hot');

    let r = await request(app).put(`/api/leads/${l._id}`).send({ priority: 'cold' });
    expect(r.status).toBe(200);
    let saved = await get(l._id);
    expect(saved).toMatchObject({ priority: 'cold', score: 1 });
    expect(saved.priorityManual.at).toBeTruthy();

    // The edit form sends the priority every time: the same value is not a new choice, and details changing do not override it.
    r = await request(app).put(`/api/leads/${l._id}`).send({ priority: 'cold', customFields: { passoutYear: '2027', qualification: 'MCA' } });
    expect((await get(l._id)).priority).toBe('cold');
    await scoreAndAssignLead(l, on);
    expect((await get(l._id)).priority).toBe('cold');

    r = await request(app).put(`/api/leads/${l._id}`).send({ priority: 'auto' });
    expect(r.body.data.priority).toBe('hot');
    saved = await get(l._id);
    expect(saved.priorityManual).toBeNull();
    expect(saved.priority).toBe('hot');
  });

  it('editing the details of an automatic lead decides it again', async () => {
    const l = await newLead(on, { name: 'Edit', phone: '9000000021', customFields: { passoutYear: '2026', qualification: 'MCA' } });
    await scoreAndAssignLead(l, on);
    const r = await request(app).put(`/api/leads/${l._id}`).send({ priority: 'hot', customFields: { passoutYear: '2023', qualification: 'MCA' } });
    expect(r.body.data.priority).toBe('cold');
  });
});

describe('a repeat enquiry', () => {
  it('no longer forces Hot while the rules are on; still does for an institute without them', async () => {
    const a = await newLead(on, { name: 'Again', phone: '9000000030', priority: 'cold', customFields: { passoutYear: '2022' } });
    await recordReEnquiry(String(on), a._id, { channel: 'website' } as any);
    expect((await get(a._id)).priority).toBe('cold');
    const b = await newLead(off, { name: 'Again Off', phone: '9000000031', priority: 'cold' });
    await recordReEnquiry(String(off), b._id, { channel: 'website' } as any);
    expect((await get(b._id)).priority).toBe('hot');
  });
});

describe('an institute with Lead Scoring switched off', () => {
  it('keeps the old behaviour: website enquiries stay Hot, scoring changes nothing', async () => {
    const r = await request(app).post('/public/cb-off/website-lead').send({ name: 'Off Web', phone: '9000000040' });
    expect(r.status).toBe(201);
    const l: any = await Lead.findOne({ name: 'Off Web' }).lean();
    expect(l.priority).toBe('hot');
    expect(l.priorityAuto?.reason).toBeUndefined();
  });
});

describe('re-scoring every lead', () => {
  it('preview counts the moves and writes nothing; apply writes them; hand-picked leads are left alone', async () => {
    await Lead.updateMany({ tenantId: on }, { $set: { priority: 'cold' } });
    await Lead.updateOne({ name: 'Manual' }, { $set: { priorityManual: { at: new Date() } } });
    const before = await Lead.countDocuments({ tenantId: on, priority: 'hot' });
    const preview = await request(app).post('/api/lead-scoring/rescore-all').send({ apply: false });
    expect(preview.body.data.applied).toBe(false);
    expect(preview.body.data.summary.changed).toBeGreaterThan(0);
    expect(preview.body.data.summary.manual).toBe(1);
    expect(await Lead.countDocuments({ tenantId: on, priority: 'hot' })).toBe(before);
    const done = await request(app).post('/api/lead-scoring/rescore-all').send({ apply: true });
    expect(done.body.data.applied).toBe(true);
    expect(await Lead.countDocuments({ tenantId: on, priority: 'hot' })).toBe(done.body.data.summary.after.hot);
    expect((await get((await Lead.findOne({ name: 'Manual' }))!._id)).priority).toBe('cold');
    const again = await rescoreTenant(on, { apply: true });
    expect(again.changed).toBe(0); // running it again changes nothing
  });
});

describe('the settings API', () => {
  it('returns the rules, the courses we offer, and saves new years (old points kept)', async () => {
    const g = await request(app).get('/api/lead-scoring/config');
    expect(g.body.data.priorityRules).toMatchObject({ hotYears: [2026, 2027], warmYears: [2025] });
    expect(g.body.data.offeredCourses.map((c: any) => c.name)).toEqual(['Java Full Stack with AI', 'Data Analytics with AI']);
    const bad = await request(app).put('/api/lead-scoring/config').send({ ...g.body.data, priorityRules: { hotYears: [], warmYears: [2025], courseNames: [] } });
    expect(bad.status).toBe(400);
    const p = await request(app).put('/api/lead-scoring/config').send({ ...g.body.data, priorityRules: { hotYears: [2027, 2028, 2028], warmYears: [2026, 2027], courseNames: ['DevOps', ' '] } });
    expect(p.status).toBe(200);
    expect(p.body.data.priorityRules).toEqual({ hotYears: [2027, 2028], warmYears: [2026], courseNames: ['DevOps'] });
    expect((await LeadScoringConfig.findOne({ tenantId: on }).lean() as any).scoringRules).toHaveLength(1);
    const t = await request(app).post('/api/lead-scoring/try').send({ passoutYear: '2028', qualification: 'B.Tech IT', course: 'DevOps' });
    expect(t.body.data.priority).toBe('hot');
  });
});
