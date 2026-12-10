/**
 * Landing-page leads (2026-12-10): apply.codebegun.com through the real public route, against a
 * real database. One source per page ("Apply page"), the four answers saved into the lead's existing
 * fields, priority from year + qualification, round-robin assignment, test mode, the honeypot, a
 * repeat enquiry, and the checks.
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);

import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import LeadScoringConfig from '../../models/LeadScoringConfig';
import User from '../../models/User';
import publicLeadRoutes from '../../routes/publicLeadRoutes';
import { saveAssignmentConfig } from '../../services/leadAssignmentService';
import { forgetPrioritySettings } from '../../services/leadPriority/applyPriority';
import { mapAnswers, pageSource } from '../../services/landingLeadService';

const app = express();
app.set('trust proxy', true);
app.use(express.json());
app.use('/api/v1/public', publicLeadRoutes);

let T: any; let A = ''; let B = '';
let ipN = 0;
let phoneN = 0;
const freshPhone = () => `98${String(10000000 + ++phoneN).slice(-8)}`;
// The landing page's form, exactly as it posts (labels as on apply.codebegun.com).
const form = (over: any = {}) => ({
  page: 'apply', name: 'Ravi Kumar', phone: freshPhone(), year: '2026', branch: 'CSE / IT', budget: '₹35,000 to ₹45,000', mode: 'Live online',
  consent: true, honeypot: '', utm_source: 'meta', utm_medium: 'paid_social', utm_campaign: 'java-dec-2026', utm_content: 'reel-1', utm_term: 'hyd-18-24',
  pageUrl: 'https://apply.codebegun.com/?utm_source=meta', ...over,
});
const post = (body: any) => request(app).post('/api/v1/public/cbland/landing-page-leads').set('X-Forwarded-For', `10.9.0.${++ipN}`).send(body);
const leadByPhone = async (phone: string): Promise<any> => Lead.findOne({ tenantId: T, phone: `+91${phone.replace(/\D/g, '').slice(-10)}` }).lean();
const cf = (l: any) => (l.customFields instanceof Map ? Object.fromEntries(l.customFields) : l.customFields || {});
const ownerSoon = async (id: any) => {
  for (let i = 0; i < 80; i++) { const l: any = await Lead.findById(id).select('assignedTo').lean(); if (l?.assignedTo) return String(l.assignedTo); await new Promise((r) => setTimeout(r, 50)); }
  return '';
};

beforeAll(async () => {
  await startMongo();
  const adminId = new mongoose.Types.ObjectId();
  T = (await Tenant.create({ name: 'CB Land', slug: 'cbland', domain: 'cbland.test', isActive: true, adminId } as any))._id;
  const mk = async (email: string) => String((await User.collection.insertOne({ tenantId: T, email, firstName: email.split('@')[0], role: 'TENANT_ADMIN', isActive: true } as any)).insertedId);
  A = await mk('kavitha@x.in'); B = await mk('ameesha@x.in');
  await LeadStage.create({ tenantId: T, name: 'New Lead', isDefault: true, order: 1, color: '#000000' } as any);
  await LeadScoringConfig.create({ tenantId: T, isActive: true, scoringRules: [{ field: 'name', operator: 'not_empty', value: '', points: 1, label: 'Has name' }] } as any);
  await saveAssignmentConfig(String(T), { mode: 'round_robin', members: [{ userId: A }, { userId: B }], rules: [] }, A);
});
afterAll(stopMongo);
beforeEach(() => forgetPrioritySettings());

describe('a landing-page lead', () => {
  it('lands in the CRM as "Apply page" with every answer in the lead\'s fields, Hot, and round-robin assigned', async () => {
    const body = form();
    const r = await post(body);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ success: true, isExisting: false });
    const l = await leadByPhone(body.phone);
    expect(l).toBeTruthy();
    expect(l.source).toBe('apply_page');
    expect(l.name).toBe('Ravi Kumar');
    expect(cf(l)).toMatchObject({ year_of_graduation: '2026', highest_qualification: 'B.Tech CSE / IT', budget_range: '₹35,000 to ₹45,000', landing_page: 'apply.codebegun.com' });
    expect(cf(l).whatsapp_consent).toMatch(/^Yes \(/);
    expect(l.interests.mode).toBe('online');
    expect(l.utmParams).toMatchObject({ source: 'meta', campaign: 'java-dec-2026' });
    expect(l.sourceDetails).toMatchObject({ landingPage: body.pageUrl, campaignName: 'java-dec-2026', adName: 'reel-1', adSetName: 'hyd-18-24' });
    expect(l.activities[0].description).toContain('New lead from apply.codebegun.com. Passout year: 2026 · Branch: CSE / IT');
    expect(l.priority).toBe('hot');
    expect([A, B]).toContain(await ownerSoon(l._id));
  });

  it('round robin hands the next lead to the other counsellor', async () => {
    const first = form(); const second = form();
    await post(first); await post(second);
    const o1 = await ownerSoon((await leadByPhone(first.phone))._id);
    const o2 = await ownerSoon((await leadByPhone(second.phone))._id);
    expect(o1).not.toBe(o2);
  });

  it.each([
    ['2026', 'CSE / IT', 'hot'],
    ['2027', 'MCA / BCA / B.Sc CS', 'hot'],
    ['2026', 'ECE', 'warm'],
    ['2027', 'EEE', 'warm'],
    ['2026', 'Mechanical / Civil', 'warm'],
    ['2026', 'Other engineering', 'cold'],
    ['2026', 'Non-engineering', 'cold'],
    ['2025', 'CSE / IT', 'warm'],
    ['Before 2025', 'CSE / IT', 'cold'],
    ['2028 or later', 'CSE / IT', 'cold'],
  ])('year %s + %s → %s', async (year, branch, want) => {
    const body = form({ year, branch });
    expect((await post(body)).status).toBe(201);
    expect((await leadByPhone(body.phone)).priority).toBe(want);
  });

  it('"Before 2025" is saved as 2024 or earlier, never read as 2025', async () => {
    const body = form({ year: 'Before 2025' });
    await post(body);
    const l = await leadByPhone(body.phone);
    expect(cf(l).year_of_graduation).toBe('2024 or earlier');
    expect(l.priorityAuto.facts.year).toBe(2024);
  });

  it('mode and budget map onto the existing Mode / Budget fields', async () => {
    const a = form({ mode: 'In person in Hyderabad', budget: 'I need instalment options' });
    const b = form({ budget: "I'd like to discuss the cost" });
    await post(a); await post(b);
    const la = await leadByPhone(a.phone); const lb = await leadByPhone(b.phone);
    expect(la.interests).toMatchObject({ mode: 'offline', affordability: 'needs_emi' });
    expect(cf(la).budget_range).toBeUndefined();
    expect(lb.interests.affordability).toBe('budget_concern');
  });

  it('an option label we do not know is still saved as written (the lead is never refused for it)', async () => {
    const body = form({ branch: 'B.Arch', mode: 'Weekend batch', budget: 'Around 50k' });
    expect((await post(body)).status).toBe(201);
    const l = await leadByPhone(body.phone);
    expect(cf(l)).toMatchObject({ highest_qualification: 'B.Arch', mode_preference: 'Weekend batch', budget_range: 'Around 50k' });
  });

  it('another landing page gets its own source', async () => {
    expect(pageSource('java-offer')).toEqual({ page: 'java-offer', source: 'java_offer_page', label: 'Java offer page' });
    const body = form({ page: 'java-offer' });
    await post(body);
    expect((await leadByPhone(body.phone)).source).toBe('java_offer_page');
    expect((await post(form({ page: 'Bad Page!' }))).status).toBe(400);
  });
});

describe('repeat, test mode, bots and checks', () => {
  it('the same number again: no second lead, missing answers filled, nothing a counsellor set is overwritten', async () => {
    const phone = freshPhone();
    await post(form({ phone, year: '', branch: '', mode: '', budget: '' }));
    const first = await leadByPhone(phone);
    await Lead.updateOne({ _id: first._id }, { $set: { 'customFields.budget_range': 'Set by counsellor' } });
    const r = await post(form({ phone: `+91 ${phone}`, year: '2027', branch: 'ECE' }));
    expect(r.status).toBe(200);
    expect(r.body.isExisting).toBe(true);
    expect(await Lead.countDocuments({ tenantId: T, phone: `+91${phone}` })).toBe(1);
    const l = await leadByPhone(phone);
    expect(cf(l)).toMatchObject({ year_of_graduation: '2027', highest_qualification: 'B.Tech ECE', budget_range: 'Set by counsellor' });
    expect(l.reEnquiries?.length).toBe(1);
    expect(l.activities.some((a: any) => /Enquired again via a landing page/.test(a.description))).toBe(true);
  });

  it('test mode checks everything and saves nothing', async () => {
    const body = form({ test: true });
    const r = await post(body);
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({ id: 'test', test: true });
    expect(await leadByPhone(body.phone)).toBeNull();
    expect((await post(form({ test: true, phone: '12345' }))).status).toBe(400);
  });

  it('a filled honeypot gets a normal success and no lead', async () => {
    const body = form({ honeypot: 'http://spam.example' });
    const r = await post(body);
    expect(r.status).toBe(201);
    expect(r.body.success).toBe(true);
    expect(await leadByPhone(body.phone)).toBeNull();
  });

  it.each([
    [{ name: '' }, 'Please enter your name.'],
    [{ phone: '12345' }, 'Enter a valid 10-digit mobile number.'],
    [{ phone: '5876543210' }, 'Enter a valid 10-digit mobile number.'],
    [{ consent: false }, 'Please tick the box to agree to be contacted.'],
  ])('refuses %j', async (over, message) => {
    const r = await post(form(over));
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ success: false, message });
  });

  it('an unknown institute is a 404', async () => {
    const r = await request(app).post('/api/v1/public/nobody/landing-page-leads').send(form());
    expect(r.status).toBe(404);
  });

  it('mapAnswers keeps the visitor\'s wording for the timeline', () => {
    expect(mapAnswers({ year: '2026', branch: 'CSE / IT', mode: 'Live online', budget: 'Up to ₹35,000' }).lines)
      .toEqual(['Passout year: 2026', 'Branch: CSE / IT', 'Mode: Live online', 'Budget: Up to ₹35,000']);
  });
});
