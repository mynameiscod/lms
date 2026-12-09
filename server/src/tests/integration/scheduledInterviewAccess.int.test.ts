/**
 * Scheduled interviews: a student may read their own interviews and feedback, but not create, edit,
 * list, add students to or release feedback on interviews (these routes only needed a login before 2026-12-09).
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(120_000);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'scheduled-interview-access-test-secret-0123456789abcdef';

import User from '../../models/User';
import Tenant from '../../models/Tenant';
import routes from '../../routes/scheduledInterviewRoutes';

const app = express();
app.use(express.json());
app.use('/scheduled-interviews', routes);
const tokens: Record<string, string> = {};
let tenantId = '';
const call = (method: string, path: string, who: string, body: any = {}) =>
  (request(app) as any)[method](path).set('Authorization', `Bearer ${tokens[who]}`).set('X-Tenant-Id', tenantId).send(body);

beforeAll(async () => {
  await startMongo();
  const t = await Tenant.create({ name: 'SI', slug: 'si', domain: 'si.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  for (const [who, role] of [['student', 'STUDENT'], ['instructor', 'INSTRUCTOR']]) {
    const u: any = await User.create({ tenantId: t._id, firstName: who, lastName: 'T', email: `${who}@si.test`, password: 'x', role, isActive: true });
    tokens[who] = jwt.sign({ id: String(u._id), email: u.email, role, tenantId }, process.env.JWT_SECRET as string);
  }
});
afterAll(stopMongo);

it('refuses students on the staff routes, keeps their own', async () => {
  const id = String(new mongoose.Types.ObjectId());
  const sid = String(new mongoose.Types.ObjectId());
  expect((await call('post', '/scheduled-interviews', 'student', { title: 'x' })).status).toBe(403);
  expect((await call('get', '/scheduled-interviews', 'student')).status).toBe(403);
  expect((await call('put', `/scheduled-interviews/${id}`, 'student', { status: 'completed' })).status).toBe(403);
  expect((await call('post', `/scheduled-interviews/${id}/students`, 'student', { studentIds: [sid] })).status).toBe(403);
  expect((await call('patch', `/scheduled-interviews/${id}/release-all`, 'student')).status).toBe(403);
  expect((await call('get', '/scheduled-interviews/my', 'student')).status).toBe(200);
  expect((await call('get', '/scheduled-interviews', 'instructor')).status).toBe(200);
});
