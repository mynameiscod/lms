/**
 * Permission audit fixes (2026-12-09):
 *  1. Student skill profile / content gaps — real Roles-screen keys, read from the person's role.
 *  2. Content — only content staff create it; institute admins may edit others'; never across institutes.
 *  3. Profile and photo — your own, or someone in your institute when you manage users.
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import path from 'path';
import fs from 'fs';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(180_000);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'access-fixes-integration-test-secret-0123456789abcdef';

import User from '../../models/User';
import Role from '../../models/Role';
import Tenant from '../../models/Tenant';
import Content from '../../models/Content';
import adaptiveRoutes from '../../routes/adaptiveCurriculumRoutes';
import contentRoutes from '../../routes/contentRoutes';
import userRoutes from '../../routes/userRoutes';

const app = express();
app.use(express.json());
app.use('/adaptive', adaptiveRoutes);
app.use('/content', contentRoutes);
app.use('/users', userRoutes);

const tokens: Record<string, string> = {};
const ids: Record<string, string> = {};
let tenantId = '';
let otherTenantId = '';
const call = (method: string, p: string, who: string, body: any = {}, tenant = tenantId) =>
  (request(app) as any)[method](p).set('Authorization', `Bearer ${tokens[who]}`).set('X-Tenant-Id', tenant).send(body);

beforeAll(async () => {
  await startMongo();
  const t = await Tenant.create({ name: 'AF', slug: 'af', domain: 'af.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  const t2 = await Tenant.create({ name: 'AF2', slug: 'af2', domain: 'af2.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id); otherTenantId = String(t2._id);
  const skillViewer = await Role.create({ name: 'Skill viewer', permissions: ['view_student_skill_profile'], tenantId: t._id } as any);
  const leadsOnly = await Role.create({ name: 'Leads only', permissions: ['view_leads'], tenantId: t._id } as any);
  const mk = async (who: string, role: string, tid: any, extra: any = {}) => {
    const u: any = await User.create({ tenantId: tid, firstName: who, lastName: 'T', email: `${who}@af.test`, password: 'x', role, isActive: true, phone: '9000000000', ...extra });
    ids[who] = String(u._id);
    tokens[who] = jwt.sign({ id: String(u._id), email: u.email, role, tenantId: String(tid) }, process.env.JWT_SECRET as string);
  };
  await mk('admin', 'TENANT_ADMIN', t._id);
  await mk('instructor', 'INSTRUCTOR', t._id);
  await mk('skillViewer', 'STAFF', t._id, { customRoleId: skillViewer._id });
  await mk('leadsOnly', 'STAFF', t._id, { customRoleId: leadsOnly._id });
  await mk('student', 'STUDENT', t._id);
  await mk('student2', 'STUDENT', t._id);
  await mk('outsider', 'TENANT_ADMIN', t2._id);
});
afterAll(stopMongo);

describe('1 · student skill profile and content gaps', () => {
  it('opens to the new key and to learning-plan managers, not to other staff', async () => {
    const p = `/adaptive/students/${ids.student}/direction`;
    expect((await call('get', p, 'leadsOnly')).status).toBe(403);
    expect((await call('get', p, 'skillViewer')).status).not.toBe(403);
    expect((await call('get', p, 'admin')).status).not.toBe(403);
    expect((await call('get', p, 'student2')).status).toBe(403);
    expect((await call('get', p, 'student')).status).not.toBe(403);
    const gaps = `/adaptive/curricula/${new mongoose.Types.ObjectId()}/content-gaps`;
    expect((await call('get', gaps, 'leadsOnly')).status).toBe(403);
    expect((await call('get', gaps, 'admin')).status).toBe(404); // allowed in; that curriculum does not exist
  });
});

describe('2 · content', () => {
  let contentId = '';
  beforeAll(async () => {
    const r = await Content.collection.insertOne({
      tenant: new mongoose.Types.ObjectId(tenantId), title: 'Notes', type: 'note', content: 'x', status: 'published', course: { courseId: new mongoose.Types.ObjectId(), name: 'Java' },
      author: { userId: new mongoose.Types.ObjectId(ids.instructor), name: 'instructor T' }, attachments: [], createdAt: new Date(), updatedAt: new Date(),
    } as any);
    contentId = String(r.insertedId);
  });
  it('students cannot create or list admin content', async () => {
    expect((await call('post', '/content/admin', 'student', { title: 'Hack' })).status).toBe(403);
    expect((await call('get', '/content/admin', 'student')).status).toBe(403);
  });
  it("an institute admin may edit or delete someone else's content; another institute may not", async () => {
    expect((await call('put', `/content/admin/${contentId}`, 'outsider', { title: 'Mine now' }, otherTenantId)).status).toBe(404);
    expect((await call('get', `/content/${contentId}`, 'outsider', {}, otherTenantId)).status).toBe(404);
    const put = await call('put', `/content/admin/${contentId}`, 'admin', { title: 'Edited by admin' });
    expect(put.status).not.toBe(403);
    expect(put.status).toBeLessThan(500);
    expect((await call('delete', `/content/admin/${contentId}`, 'admin')).status).toBe(200);
  });
});

describe('3 · profile and photo', () => {
  it("only you, or a user manager in your institute, may change a profile", async () => {
    const p = `/users/${ids.student}/profile`;
    expect((await call('patch', p, 'leadsOnly', { phone: '9111111111' })).status).toBe(404);
    expect((await call('patch', p, 'student2', { phone: '9111111111' })).status).toBe(404);
    expect((await call('patch', p, 'outsider', { phone: '9111111111' }, otherTenantId)).status).toBe(404);
    expect((await call('patch', p, 'student', { bio: 'me' })).status).toBe(200);
    expect((await call('patch', p, 'admin', { bio: 'set by admin' })).status).toBe(200);
    const u: any = await User.findById(ids.student).select('phone bio').lean();
    expect(u.phone).toBe('9000000000');
  });
  it("a student cannot replace someone else's photo", async () => {
    const png = path.join(__dirname, 'af-test.png');
    fs.writeFileSync(png, Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fe0def46b80000000049454e44ae426082', 'hex'));
    try {
      const r = await (request(app) as any).post(`/users/${ids.admin}/avatar`).set('Authorization', `Bearer ${tokens.student}`).set('X-Tenant-Id', tenantId).attach('avatar', png);
      expect(r.status).toBe(404);
      const admin: any = await User.findById(ids.admin).select('avatar').lean();
      expect(admin.avatar || '').not.toMatch(/uploads\/avatars/);
    } finally { fs.rmSync(png, { force: true }); }
  });
});
