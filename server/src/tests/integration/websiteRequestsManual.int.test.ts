/**
 * Website Requests (2026-12-16): Internship, Campus2Career and Academic Projects entries typed in
 * by staff (a walk-in, a phone call). Real routes, real database.
 */
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'website-requests-manual-integration-secret-0123456789';

import User from '../../models/User';
import Tenant from '../../models/Tenant';
import Role from '../../models/Role';
import Lead from '../../models/Lead';
import { WebsiteRequest } from '../../models/WebsiteRequest';
import websiteRequestRoutes from '../../routes/websiteRequestRoutes';
import { outbound } from '../../services/websiteRequestService';

const app = express();
app.use(express.json());
app.use('/api/v1/website-requests', websiteRequestRoutes);

let tenantId = '';
const tokens: Record<string, string> = {};
const ids: Record<string, string> = {};
const bells: { userIds: string[]; title: string; link: string }[] = [];
const as = (who: string) => ({
  get: (p: string) => request(app).get(`/api/v1/website-requests${p}`).set('Authorization', `Bearer ${tokens[who]}`).set('x-tenant-id', tenantId),
  post: (b: any) => request(app).post('/api/v1/website-requests').set('Authorization', `Bearer ${tokens[who]}`).set('x-tenant-id', tenantId).send(b),
});

beforeAll(async () => {
  await startMongo();
  (outbound as any).email = async () => true;
  (outbound as any).bell = async (_t: string, userIds: string[], title: string, _b: string, link: string) => { bells.push({ userIds, title, link }); };
  const t = await Tenant.create({ name: 'CB Manual', slug: 'cbmanual', domain: 'cbmanual.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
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

it('adds an Internship entry with just a name and mobile; marked manual, with who added it', async () => {
  const r = await as('intern').post({ kind: 'internship', name: 'Walk-in Ravi', phone: '98765 43210' });
  expect(r.status).toBe(201);
  expect(r.body.data).toMatchObject({ kind: 'internship', status: 'new', name: 'Walk-in Ravi', phone: '+91 9876543210', manual: true, email: '' });
  expect(r.body.data.history[0]).toMatchObject({ byName: 'intern T', change: 'Added by hand (not from the website)' });
  const doc: any = await WebsiteRequest.findById(r.body.data.id).lean();
  expect(doc).toMatchObject({ source: 'manual', addedBy: new mongoose.Types.ObjectId(ids.intern) });
  const list = await as('intern').get('/?kind=internship');
  expect(list.body.data.rows[0]).toMatchObject({ name: 'Walk-in Ravi', manual: true });
  expect(await Lead.countDocuments({})).toBe(0);
});

it('takes every field, the status, an assignee (who is told) and a note', async () => {
  const r = await as('admin').post({
    kind: 'internship', name: 'Priya S', phone: '+91 91234 56789', email: 'Priya@Example.com', college: 'CBIT', course: 'Java Full Stack',
    yearOfStudy: '3rd year', mode: 'offline', status: 'contacted', assignedTo: ids.intern, note: 'Came to the office with her father',
  });
  expect(r.status).toBe(201);
  expect(r.body.data).toMatchObject({ email: 'priya@example.com', college: 'CBIT', course: 'Java Full Stack', yearOfStudy: '3rd year', mode: 'offline', status: 'contacted', assignedTo: { _id: ids.intern } });
  expect(r.body.data.notes[0].text).toBe('Came to the office with her father');
  expect(bells.some((b) => b.userIds.includes(ids.intern) && b.link.includes(r.body.data.id))).toBe(true);
});

it('Campus2Career and Academic Projects too, each with its own fields', async () => {
  const c = await as('admin').post({ kind: 'campus2career', name: 'Sita Devi', phone: '9876500001', course: 'Agentic AI', yearOfStudy: '2nd year', college: 'VNR' });
  expect(c.status).toBe(201);
  expect(c.body.data).toMatchObject({ kind: 'campus2career', course: 'Agentic AI', yearOfStudy: '2nd year', manual: true });
  const p = await as('admin').post({ kind: 'project', name: 'Arjun Rao', phone: '9876500002', degree: 'B.Tech', domain: 'Machine Learning', message: 'Crop disease detection' });
  expect(p.status).toBe(201);
  expect(p.body.data).toMatchObject({ kind: 'project', degree: 'B.Tech', domain: 'Machine Learning', message: 'Crop disease detection', course: '' });
  const s = await as('admin').get('/suggestions?kind=project');
  expect(s.body.data).toMatchObject({ degrees: ['B.Tech'], domains: ['Machine Learning'] });
});

it('the same mobile on the tab is refused with the existing entry, unless "add anyway"', async () => {
  const first = await as('admin').post({ kind: 'campus2career', name: 'Kiran', phone: '9000011111' });
  const again = await as('admin').post({ kind: 'campus2career', name: 'Kiran B', phone: '+91 90000 11111' });
  expect(again.status).toBe(409);
  expect(again.body.message).toMatch(/already on this tab: Kiran, added/);
  expect(again.body.existingId).toBe(first.body.data.id);
  const forced = await as('admin').post({ kind: 'campus2career', name: 'Kiran B', phone: '9000011111', force: true });
  expect(forced.status).toBe(201);
  // Another tab is not a duplicate.
  expect((await as('admin').post({ kind: 'internship', name: 'Kiran', phone: '9000011111' })).status).toBe(201);
});

it('checks the fields, the tab permission, and refuses the HR / placement tabs', async () => {
  const bad = await as('admin').post({ kind: 'internship', name: 'A', phone: '12345', email: 'not-an-email', mode: 'hybrid' });
  expect(bad.status).toBe(400);
  expect(Object.keys(bad.body.data.fields).sort()).toEqual(['email', 'mode', 'name', 'phone']);
  expect((await as('intern').post({ kind: 'project', name: 'Arjun', phone: '9876500003' })).status).toBe(403);
  expect((await as('admin').post({ kind: 'hire', name: 'Acme', phone: '9876500004' })).status).toBe(400);
  expect((await as('admin').post({ kind: 'join_team', name: 'Rahul', phone: '9876500005' })).status).toBe(400);
});
