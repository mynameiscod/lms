/**
 * Website Requests (2026-12-03): "Join our team" and "Hire from us" from www.codebegun.com,
 * through the real public route and the real LMS routes against a real database.
 *   - both examples from the website team are saved, each only in its own tab
 *   - missing / wrong fields → 400 with the field names
 *   - a filled hidden "website" field saves nothing; test mode saves nothing
 *   - the same form twice within 10 minutes is saved once
 *   - the 6th try in an hour → 429
 *   - HR cannot open hiring requests (not even by id); placement cannot open job applications
 *   - status, assign, notes, history, search, filters, CSV (formula-safe), alert emails
 *   - a failing alert never loses the entry
 */
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'website-requests-integration-secret-0123456789';

import User from '../../models/User';
import Tenant from '../../models/Tenant';
import Role from '../../models/Role';
import Lead from '../../models/Lead';
import { WebsiteRequest } from '../../models/WebsiteRequest';
import { __resetRateLimits } from '../../middleware/rateLimit';
import publicLeadRoutes from '../../routes/publicLeadRoutes';
import websiteRequestRoutes from '../../routes/websiteRequestRoutes';
import { outbound, alertNew, csvCell } from '../../services/websiteRequestService';

const app = express();
app.set('trust proxy', true);
app.use(express.json());
app.use('/api/v1/public', publicLeadRoutes);
app.use('/api/v1/website-requests', websiteRequestRoutes);

const JOIN = {
  name: 'Test Person', email: 'test@example.com', phone: '9876543210', role: 'Technical Trainer', experience: '3-6 years',
  profileUrl: 'https://linkedin.com/in/test', message: 'I can teach Java and Spring Boot.', pageUrl: 'https://www.codebegun.com/about', website: '',
};
const HIRE = {
  company: 'Test Company', hrName: 'Test HR', positions: 5, email: 'hr@example.com', phone: '+91 98765 43210',
  address: 'Hyderabad, Telangana', jobDescription: 'Java developer, 0-2 years, Spring Boot and SQL.', pageUrl: 'https://www.codebegun.com/hire-from-us', website: '',
};

let tenantId = '';
const tokens: Record<string, string> = {};
const ids: Record<string, string> = {};
const emails: { to: string; subject: string }[] = [];
const bells: { userIds: string[]; title: string; link: string }[] = [];
let ipN = 0;
const freshIp = () => `10.0.0.${++ipN}`;

const post = (path: string, body: any, ip = freshIp()) =>
  request(app).post(`/api/v1/public/cbtest/${path}`).set('X-Forwarded-For', ip).send(body);
const as = (who: string) => ({
  get: (p: string) => request(app).get(`/api/v1/website-requests${p}`).set('Authorization', `Bearer ${tokens[who]}`).set('x-tenant-id', tenantId),
  patch: (p: string, b: any) => request(app).patch(`/api/v1/website-requests${p}`).set('Authorization', `Bearer ${tokens[who]}`).set('x-tenant-id', tenantId).send(b),
  post: (p: string, b: any) => request(app).post(`/api/v1/website-requests${p}`).set('Authorization', `Bearer ${tokens[who]}`).set('x-tenant-id', tenantId).send(b),
  put: (p: string, b: any) => request(app).put(`/api/v1/website-requests${p}`).set('Authorization', `Bearer ${tokens[who]}`).set('x-tenant-id', tenantId).send(b),
});
const waitFor = async (fn: () => boolean) => { for (let i = 0; i < 50 && !fn(); i++) await new Promise((r) => setTimeout(r, 50)); };

beforeAll(async () => {
  await startMongo();
  (outbound as any).email = async (_t: string, to: string, subject: string) => { emails.push({ to, subject }); return true; };
  (outbound as any).bell = async (_t: string, userIds: string[], title: string, _b: string, link: string) => { bells.push({ userIds, title, link }); };
  const t = await Tenant.create({ name: 'CB Test', slug: 'cbtest', domain: 'cbtest.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  const hrRole = await Role.create({ tenantId, name: 'HR', permissions: ['view_job_applications'] });
  const plRole = await Role.create({ tenantId, name: 'Placement team', permissions: ['view_hiring_requests'] });
  const mk = async (key: string, firstName: string, role: string, extra: any = {}) => {
    const u = await User.create({ tenantId, email: `${key}@example.com`, password: 'Passw0rd!xyz', firstName, lastName: 'T', role, isActive: true, ...extra } as any);
    ids[key] = String(u._id);
    tokens[key] = jwt.sign({ id: String(u._id), email: u.email, role, tenantId }, process.env.JWT_SECRET as string);
  };
  await mk('admin', 'Siva', 'TENANT_ADMIN');
  await mk('hr', 'Hema', 'STAFF', { customRoleId: hrRole._id });
  await mk('pl', 'Pavan', 'STAFF', { customRoleId: plRole._id });
  await mk('staff', 'Sam', 'STAFF');
});
afterAll(stopMongo);
// Alerts go out after the reply; let the last test's finish before counting this test's.
const settled = async () => {
  for (let i = 0; i < 100 && await WebsiteRequest.countDocuments({ 'alerts.bell': { $in: ['', null] } }); i++) await new Promise((r) => setTimeout(r, 50));
};
beforeEach(async () => { await settled(); emails.length = 0; bells.length = 0; });

describe('public forms', () => {
  it('saves both website examples, each in its own kind, and never as a lead', async () => {
    const a = await post('job-applications', JOIN);
    expect(a.status).toBe(201);
    expect(a.body).toEqual({ success: true, message: 'Thanks! We received your details.', data: { id: expect.any(String) } });
    const b = await post('hiring-requests', HIRE);
    expect(b.status).toBe(201);
    const ja: any = await WebsiteRequest.findById(a.body.data.id).lean();
    const hr: any = await WebsiteRequest.findById(b.body.data.id).lean();
    expect(ja).toMatchObject({ kind: 'join_team', status: 'new', name: 'Test Person', role: 'Technical Trainer', experience: '3-6 years' });
    expect(hr).toMatchObject({ kind: 'hire', status: 'new', company: 'Test Company', positions: 5, address: 'Hyderabad, Telangana' });
    expect(ja.website).toBeUndefined();
    expect(await Lead.countDocuments({})).toBe(0);
  });

  it('alerts HR for a job application and placement for a hiring request (not each other)', async () => {
    await post('job-applications', { ...JOIN, email: 'alert1@example.com' });
    await waitFor(() => bells.length > 0 && emails.length > 0);
    expect(bells[0].userIds).toEqual([ids.hr]);
    expect(bells[0].link).toMatch(/^\/website-requests\?tab=join-team&open=/);
    expect(emails.map((e) => e.to)).toEqual(['hr@example.com']);
    bells.length = 0; emails.length = 0;
    await post('hiring-requests', { ...HIRE, email: 'alert2@example.com' });
    await waitFor(() => bells.length > 0 && emails.length > 0);
    expect(bells[0].userIds).toEqual([ids.pl]);
    expect(emails.map((e) => e.to)).toEqual(['pl@example.com']);
    expect(emails[0].subject).toBe('New hiring request: Test Company (5 positions)');
  });

  it('gives 400 with the field names for missing or wrong fields', async () => {
    const r = await post('job-applications', { name: 'A', email: 'nope', phone: 'abc', role: 'Pilot', experience: '2 years', profileUrl: 'ftp://x', message: 'x'.repeat(3001) });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ success: false, message: 'Please check the form.', code: 'validation_error' });
    expect(Object.keys(r.body.data.fields).sort()).toEqual(['email', 'experience', 'message', 'name', 'phone', 'profileUrl', 'role']);
    const h = await post('hiring-requests', { company: 'X', positions: 2.5, phone: '12', jobDescription: 'short' });
    expect(h.status).toBe(400);
    expect(Object.keys(h.body.data.fields).sort()).toEqual(['address', 'company', 'email', 'hrName', 'jobDescription', 'phone', 'positions']);
    const n = await post('hiring-requests', { ...HIRE, positions: 1001 });
    expect(n.body.data.fields).toEqual({ positions: 'Enter a whole number from 1 to 1000.' });
  });

  it('accepts an en dash in experience and ignores unknown fields', async () => {
    const r = await post('job-applications', { ...JOIN, email: 'dash@example.com', experience: '1–3 years', isAdmin: true, status: 'selected' });
    expect(r.status).toBe(201);
    const d: any = await WebsiteRequest.findById(r.body.data.id).lean();
    expect(d.experience).toBe('1-3 years');
    expect(d.status).toBe('new');
    expect(d.isAdmin).toBeUndefined();
  });

  it('saves nothing when the hidden website field is filled, or in test mode', async () => {
    const before = await WebsiteRequest.countDocuments({});
    const bot = await post('job-applications', { ...JOIN, email: 'bot@example.com', website: 'http://spam' });
    expect(bot.status).toBe(201);
    expect(bot.body.success).toBe(true);
    const test = await post('hiring-requests', { ...HIRE, email: 'test-mode@example.com', test: true });
    expect(test.status).toBe(201);
    expect(test.body.data).toEqual({ id: 'test', test: true });
    const testBad = await post('hiring-requests', { ...HIRE, email: 'bad', test: true });
    expect(testBad.status).toBe(400);
    expect(await WebsiteRequest.countDocuments({})).toBe(before);
    await new Promise((r) => setTimeout(r, 200));
    expect(bells).toEqual([]);
  });

  it('saves the same form once within 10 minutes, but a changed field is a new entry', async () => {
    const body = { ...JOIN, email: 'twice@example.com' };
    const [a, b] = await Promise.all([post('job-applications', body), post('job-applications', body)]);
    expect(a.status).toBe(201); expect(b.status).toBe(201);
    expect(a.body.data.id).toBe(b.body.data.id);
    expect(await WebsiteRequest.countDocuments({ email: 'twice@example.com' })).toBe(1);
    await post('job-applications', { ...body, message: 'Also Python.' });
    expect(await WebsiteRequest.countDocuments({ email: 'twice@example.com' })).toBe(2);
  });

  it('refuses the 6th try in an hour from one address, per form', async () => {
    __resetRateLimits();
    const ip = '10.9.9.9';
    for (let i = 0; i < 5; i++) expect((await post('job-applications', { ...JOIN, email: `rl${i}@example.com` }, ip)).status).toBe(201);
    const sixth = await post('job-applications', { ...JOIN, email: 'rl6@example.com' }, ip);
    expect(sixth.status).toBe(429);
    expect(sixth.body).toEqual({ success: false, message: 'Please try again in a few minutes.', code: 'rate_limited' });
    // The other form has its own allowance.
    expect((await post('hiring-requests', { ...HIRE, email: 'rl-hire@example.com' }, ip)).status).toBe(201);
  });

  it('keeps the entry when the alert fails', async () => {
    const saved = (outbound as any).email;
    (outbound as any).email = async () => { throw new Error('SES down'); };
    const r = await post('hiring-requests', { ...HIRE, email: 'ses-down@example.com' });
    expect(r.status).toBe(201);
    await alertNew(tenantId, r.body.data.id);
    const d: any = await WebsiteRequest.findById(r.body.data.id).lean();
    expect(d).toBeTruthy();
    expect(d.alerts.email).toBe('sent to 0 of 1');
    (outbound as any).email = saved;
  });
});

describe('LMS page', () => {
  it('admin sees every tab (Join, Hire and the three student forms); HR only Join Our Team; placement only Hire From Us; plain staff nothing', async () => {
    expect((await as('admin').get('/meta')).body.data.kinds).toEqual(['join_team', 'hire', 'internship', 'campus2career', 'project']);
    expect((await as('hr').get('/meta')).body.data.kinds).toEqual(['join_team']);
    expect((await as('pl').get('/meta')).body.data.kinds).toEqual(['hire']);
    expect((await as('staff').get('/meta')).status).toBe(403);
    expect((await as('hr').get('/meta')).body.data.counts.join_team).toBeGreaterThan(0);
  });

  it('HR cannot open hiring requests even by URL; placement cannot open job applications', async () => {
    const hire: any = await WebsiteRequest.findOne({ kind: 'hire' }).lean();
    const join: any = await WebsiteRequest.findOne({ kind: 'join_team' }).lean();
    expect((await as('hr').get('/?kind=hire')).status).toBe(403);
    expect((await as('hr').get(`/${hire._id}`)).status).toBe(403);
    expect((await as('hr').patch(`/${hire._id}`, { status: 'closed' })).status).toBe(403);
    expect((await as('hr').get('/export.csv?kind=hire')).status).toBe(403);
    expect((await as('pl').get(`/${join._id}`)).status).toBe(403);
    expect((await as('pl').post(`/${join._id}/notes`, { text: 'x' })).status).toBe(403);
    expect((await as('hr').get(`/${join._id}`)).status).toBe(200);
  });

  it('lists newest first, searches by phone digits, and filters', async () => {
    const all = (await as('admin').get('/?kind=join_team')).body.data;
    expect(all.rows.length).toBeGreaterThan(3);
    const times = all.rows.map((r: any) => new Date(r.createdAt).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    expect(all.rows.every((r: any) => r.kind === 'join_team')).toBe(true);
    const byPhone = (await as('pl').get(`/?kind=hire&q=${encodeURIComponent('9876543210')}`)).body.data;
    expect(byPhone.total).toBeGreaterThan(0);
    const byCompany = (await as('pl').get('/?kind=hire&q=test%20comp')).body.data;
    expect(byCompany.rows[0].company).toBe('Test Company');
    expect((await as('hr').get('/?kind=join_team&experience=1-3%20years')).body.data.rows.map((r: any) => r.email)).toEqual(['dash@example.com']);
    expect((await as('hr').get('/?kind=join_team&role=Operations')).body.data.total).toBe(0);
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    expect((await as('hr').get(`/?kind=join_team&from=${today}&to=${today}`)).body.data.total).toBe(all.total);
    expect((await as('hr').get('/?kind=join_team&to=2020-01-01')).body.data.total).toBe(0);
  });

  it('changes status, assigns, adds notes, keeps history, and tells the assignee', async () => {
    const hire: any = await WebsiteRequest.findOne({ kind: 'hire', email: 'hr@example.com' }).lean();
    const r = await as('admin').patch(`/${hire._id}`, { status: 'contacted', assignedTo: ids.pl });
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ status: 'contacted', assignedTo: { _id: ids.pl, name: 'Pavan T' } });
    expect(bells).toEqual([expect.objectContaining({ userIds: [ids.pl], link: `/website-requests?tab=hire-from-us&open=${hire._id}` })]);
    // HR cannot be assigned a hiring request (cannot open that tab).
    expect((await as('admin').patch(`/${hire._id}`, { assignedTo: ids.hr })).status).toBe(400);
    expect((await as('pl').patch(`/${hire._id}`, { status: 'bogus' })).status).toBe(400);
    const n = await as('pl').post(`/${hire._id}/notes`, { text: 'Shared 4 profiles on mail.' });
    expect(n.status).toBe(201);
    expect(n.body.data.notes[0]).toMatchObject({ byName: 'Pavan T', text: 'Shared 4 profiles on mail.' });
    const changes = n.body.data.history.map((h: any) => `${h.byName}: ${h.change}`);
    expect(changes).toEqual(expect.arrayContaining(['Siva T: Status: New → Contacted', 'Siva T: Assigned to Pavan T', 'Pavan T: Added a note', 'Website: Received from the website form']));
    expect((await as('pl').get(`/?kind=hire&assignedTo=${ids.pl}`)).body.data.total).toBe(1);
    expect((await as('pl').get('/?kind=hire&status=contacted')).body.data.total).toBe(1);
  });

  it('downloads CSV with formulas made harmless', async () => {
    await post('job-applications', { ...JOIN, name: '=HYPERLINK("http://x")', email: 'csv@example.com', message: '@SUM(A1)' });
    const r = await as('hr').get('/export.csv?kind=join_team&q=csv%40example');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/text\/csv/);
    expect(r.text).toContain('"\'=HYPERLINK(""http://x"")"');
    expect(r.text).toContain('"\'@SUM(A1)"');
    expect(csvCell('+91 98765')).toBe('"\'+91 98765"');
    expect(csvCell('-5')).toBe('"\'-5"');
  });

  it('alert emails: each team edits its own; typed addresses replace the default', async () => {
    expect((await as('hr').put('/settings', { hireEmails: ['x@example.com'] })).status).toBe(403);
    expect((await as('hr').put('/settings', { joinTeamEmails: 'not-an-email' })).status).toBe(400);
    const s = await as('hr').put('/settings', { joinTeamEmails: 'jobs@codebegun.com, Hr2@CodeBegun.com' });
    expect(s.body.data).toEqual({ joinTeamEmails: ['jobs@codebegun.com', 'hr2@codebegun.com'] });
    await post('job-applications', { ...JOIN, email: 'typed@example.com' });
    await waitFor(() => emails.length >= 2);
    expect(emails.map((e) => e.to).sort()).toEqual(['hr2@codebegun.com', 'jobs@codebegun.com']);
  });
});
