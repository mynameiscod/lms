/**
 * Website Requests (2026-12-09): the three student forms on www.codebegun.com — Internship,
 * Campus2Career and Academic Projects — through the real public routes and the real LMS routes,
 * against a real database. They stay in Website Requests and never become leads (owner decision).
 */
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'website-student-forms-integration-secret-0123456789';

import User from '../../models/User';
import Tenant from '../../models/Tenant';
import Role from '../../models/Role';
import Lead from '../../models/Lead';
import { WebsiteRequest } from '../../models/WebsiteRequest';
import publicLeadRoutes from '../../routes/publicLeadRoutes';
import websiteRequestRoutes from '../../routes/websiteRequestRoutes';
import { outbound } from '../../services/websiteRequestService';

const app = express();
app.set('trust proxy', true);
app.use(express.json());
app.use('/api/v1/public', publicLeadRoutes);
app.use('/api/v1/website-requests', websiteRequestRoutes);

// The fields exactly as on the website's three forms.
const INTERNSHIP = { name: 'Ravi Kumar', phone: '9876543210', email: 'ravi@example.com', college: 'JNTU Hyderabad', course: 'Java Full Stack', yearOfStudy: '3rd year', mode: 'online', pageUrl: 'https://www.codebegun.com/internship-program', website: '' };
const C2C = { name: 'Sita Devi', phone: '+91 98765 43211', email: 'sita@example.com', college: 'CBIT', yearOfStudy: '2nd year', course: 'Agentic AI · ₹9,999', pageUrl: 'https://www.codebegun.com/campus2career/agentic-ai', website: '' };
const PROJECT = { name: 'Arjun Rao', phone: '9876543212', degree: 'B.Tech', domain: 'Machine Learning', college: 'VNR VJIET', projectIdea: 'Crop disease detection from leaf images', pageUrl: 'https://www.codebegun.com/academic-projects', website: '' };

let tenantId = '';
const tokens: Record<string, string> = {};
const ids: Record<string, string> = {};
const emails: { to: string; subject: string }[] = [];
const bells: { userIds: string[]; title: string; link: string }[] = [];
let ipN = 0;
const freshIp = () => `10.1.0.${++ipN}`;
const post = (path: string, body: any, ip = freshIp()) => request(app).post(`/api/v1/public/cbforms/${path}`).set('X-Forwarded-For', ip).send(body);
const as = (who: string) => ({
  get: (p: string) => request(app).get(`/api/v1/website-requests${p}`).set('Authorization', `Bearer ${tokens[who]}`).set('x-tenant-id', tenantId),
  put: (p: string, b: any) => request(app).put(`/api/v1/website-requests${p}`).set('Authorization', `Bearer ${tokens[who]}`).set('x-tenant-id', tenantId).send(b),
  patch: (p: string, b: any) => request(app).patch(`/api/v1/website-requests${p}`).set('Authorization', `Bearer ${tokens[who]}`).set('x-tenant-id', tenantId).send(b),
});
const waitFor = async (fn: () => boolean) => { for (let i = 0; i < 60 && !fn(); i++) await new Promise((r) => setTimeout(r, 50)); };
const settled = async () => { for (let i = 0; i < 100 && await WebsiteRequest.countDocuments({ 'alerts.bell': { $in: ['', null] } }); i++) await new Promise((r) => setTimeout(r, 50)); };

beforeAll(async () => {
  await startMongo();
  (outbound as any).email = async (_t: string, to: string, subject: string) => { emails.push({ to, subject }); return true; };
  (outbound as any).bell = async (_t: string, userIds: string[], title: string, _b: string, link: string) => { bells.push({ userIds, title, link }); };
  const t = await Tenant.create({ name: 'CB Forms', slug: 'cbforms', domain: 'cbforms.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  const intern = await Role.create({ tenantId, name: 'Internship desk', permissions: ['view_internship_requests'] });
  const mk = async (key: string, role: string, extra: any = {}) => {
    const u = await User.create({ tenantId, email: `${key}@example.com`, password: 'Passw0rd!xyz', firstName: key, lastName: 'T', role, isActive: true, ...extra } as any);
    ids[key] = String(u._id);
    tokens[key] = jwt.sign({ id: String(u._id), email: u.email, role, tenantId }, process.env.JWT_SECRET as string);
  };
  await mk('admin', 'TENANT_ADMIN');
  await mk('intern', 'STAFF', { customRoleId: intern._id });
});
afterAll(stopMongo);
beforeEach(async () => { await settled(); emails.length = 0; bells.length = 0; });

describe('public forms', () => {
  it('saves all three forms as they are on the website, each in its own tab, never as a lead', async () => {
    const a = await post('internship-applications', INTERNSHIP);
    const b = await post('campus2career-enquiries', C2C);
    const c = await post('project-enquiries', PROJECT);
    for (const r of [a, b, c]) expect(r.status).toBe(201);
    expect(a.body).toEqual({ success: true, message: 'Thanks! We received your details.', data: { id: expect.any(String) } });
    expect(await WebsiteRequest.findById(a.body.data.id).lean()).toMatchObject({ kind: 'internship', status: 'new', name: 'Ravi Kumar', phone: '+91 9876543210', college: 'JNTU Hyderabad', course: 'Java Full Stack', yearOfStudy: '3rd year', mode: 'online' });
    expect(await WebsiteRequest.findById(b.body.data.id).lean()).toMatchObject({ kind: 'campus2career', phone: '+91 9876543211', course: 'Agentic AI · ₹9,999', yearOfStudy: '2nd year' });
    expect(await WebsiteRequest.findById(c.body.data.id).lean()).toMatchObject({ kind: 'project', email: '', degree: 'B.Tech', domain: 'Machine Learning', message: 'Crop disease detection from leaf images' });
    expect(await Lead.countDocuments({})).toBe(0);
  });

  it('reads the mode from the radio value or its label; the project form needs no email or college', async () => {
    const r = await post('internship-applications', { ...INTERNSHIP, email: 'm2@example.com', mode: 'Offline (classroom) · ₹5,999' });
    expect(((await WebsiteRequest.findById(r.body.data.id).lean()) as any).mode).toBe('offline');
    const p = await post('project-enquiries', { name: 'No College', phone: '9123456780', degree: 'MCA', domain: 'Web' });
    expect(p.status).toBe(201);
  });

  it('400 with the field names for missing or wrong fields', async () => {
    const i = await post('internship-applications', { name: 'R', phone: '12345', email: 'bad' });
    expect(i.status).toBe(400);
    expect(Object.keys(i.body.data.fields).sort()).toEqual(['college', 'course', 'email', 'mode', 'name', 'phone', 'yearOfStudy']);
    expect(i.body.data.fields.phone).toBe('Enter a valid 10-digit mobile number.');
    const c = await post('campus2career-enquiries', { ...C2C, email: '', course: '' });
    expect(Object.keys(c.body.data.fields).sort()).toEqual(['course', 'email']);
    const m = await post('internship-applications', { ...INTERNSHIP, mode: 'hybrid' });
    expect(m.body.data.fields).toEqual({ mode: 'Choose online or offline.' });
    const p = await post('project-enquiries', { name: 'A B', phone: '5876543210', degree: '', domain: 'AI', projectIdea: 'x'.repeat(3001) });
    expect(Object.keys(p.body.data.fields).sort()).toEqual(['degree', 'phone', 'projectIdea']);
  });

  it('the same form twice within 10 minutes is saved once; test mode saves nothing', async () => {
    const body = { ...C2C, email: 'twice@example.com' };
    const a = await post('campus2career-enquiries', body);
    const b = await post('campus2career-enquiries', body);
    expect(b.body.data.id).toBe(a.body.data.id);
    const before = await WebsiteRequest.countDocuments({});
    const t = await post('project-enquiries', { ...PROJECT, phone: '9000000099', test: true });
    expect(t.body.data).toEqual({ id: 'test', test: true });
    expect(await WebsiteRequest.countDocuments({})).toBe(before);
  });

  it('20 tries an hour from one address, per form (a college network is shared)', async () => {
    const ip = '10.9.9.9';
    for (let n = 0; n < 20; n++) await post('project-enquiries', { ...PROJECT, phone: `98000000${String(n).padStart(2, '0')}` }, ip);
    const blocked = await post('project-enquiries', { ...PROJECT, phone: '9800000099' }, ip);
    expect(blocked.status).toBe(429);
    const otherForm = await post('internship-applications', { ...INTERNSHIP, email: 'rate@example.com' }, ip);
    expect(otherForm.status).toBe(201);
  });
});

describe('LMS tabs', () => {
  it('admins see all five tabs; a role given only Internship sees only that, not even a project by id', async () => {
    const m = await as('admin').get('/meta');
    expect(m.body.data.kinds).toEqual(['join_team', 'hire', 'internship', 'campus2career', 'project']);
    const mi = await as('intern').get('/meta');
    expect(mi.body.data.kinds).toEqual(['internship']);
    expect((await as('intern').get('/?kind=internship')).status).toBe(200);
    expect((await as('intern').get('/?kind=project')).status).toBe(403);
    const proj: any = await WebsiteRequest.findOne({ kind: 'project' }).lean();
    expect((await as('intern').get(`/${proj._id}`)).status).toBe(403);
  });

  it('lists with the form\'s own fields, searches college and course, moves through the enquiry statuses', async () => {
    const list = await as('admin').get('/?kind=internship&q=jntu');
    expect(list.body.data.rows[0]).toMatchObject({ kind: 'internship', name: 'Ravi Kumar', college: 'JNTU Hyderabad', course: 'Java Full Stack', mode: 'online' });
    const id = list.body.data.rows[0].id;
    expect((await as('admin').patch(`/${id}`, { status: 'follow_up' })).body.data.status).toBe('follow_up');
    expect((await as('admin').patch(`/${id}`, { status: 'enrolled' })).body.data.status).toBe('enrolled');
    expect((await as('admin').patch(`/${id}`, { status: 'profiles_shared' })).status).toBe(400); // a Hire status
    const meta = await as('admin').get('/meta');
    expect(meta.body.data.statuses.project.map((s: any) => s.label)).toEqual(['New', 'Contacted', 'Follow up', 'Enrolled', 'Not interested']);
  });

  it('alert emails per tab: the addresses set for the tab, or else the people who can open it', async () => {
    await post('internship-applications', { ...INTERNSHIP, email: 'alert-a@example.com' });
    await waitFor(() => emails.length > 0 && bells.length > 0);
    expect(emails.map((e) => e.to)).toEqual(['intern@example.com']);
    expect(emails[0].subject).toBe('New internship application: Ravi Kumar (Java Full Stack, Online (recorded))');
    expect(bells[0].link).toMatch(/^\/website-requests\?tab=internship&open=/);
    const saved = await as('admin').put('/settings', { campus2careerEmails: ['admissions@codebegun.test'] });
    expect(saved.body.data.campus2careerEmails).toEqual(['admissions@codebegun.test']);
    emails.length = 0;
    await post('campus2career-enquiries', { ...C2C, email: 'alert-b@example.com' });
    await waitFor(() => emails.length > 0);
    expect(emails.map((e) => e.to)).toEqual(['admissions@codebegun.test']);
    expect((await as('intern').put('/settings', { projectEmails: ['x@codebegun.test'] })).status).toBe(403);
  });

  it('CSV with the form\'s columns', async () => {
    const r = await as('admin').get('/export.csv?kind=project');
    expect(r.headers['content-disposition']).toMatch(/academic-projects-\d{4}-\d{2}-\d{2}\.csv/);
    const head = r.text.replace(/^﻿/, '').split('\r\n')[0];
    expect(head).toBe('"Date","Name","Phone","Degree","Domain","College","Project idea","Status","Assigned to","Notes","Page"');
  });
});
