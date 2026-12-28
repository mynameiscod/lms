/**
 * Resend invite (2026-12-28): a fresh 24-hour setup link for someone already invited.
 * Inviting the same email twice is refused, so this is the only way to help someone who missed the first link.
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(180_000);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'resend-invite-integration-test-secret-0123456789abcdef';

const sendWelcomeEmail = jest.fn();
jest.mock('../../services/emailService', () => ({
  EmailService: jest.fn().mockImplementation(() => ({ sendWelcomeEmail: (...a: any[]) => sendWelcomeEmail(...a) })),
}));

import User from '../../models/User';
import Tenant from '../../models/Tenant';
import userRoutes from '../../routes/userRoutes';

const app = express();
app.use(express.json());
app.use('/users', userRoutes);

const tokens: Record<string, string> = {};
const ids: Record<string, string> = {};
let tenantId = '';
const resend = (userId: string, who: string) =>
  request(app).post(`/users/${userId}/resend-invite`).set('Authorization', `Bearer ${tokens[who]}`).set('X-Tenant-Id', tenantId).send({});

beforeAll(async () => {
  await startMongo();
  const t = await Tenant.create({ name: 'RI', slug: 'ri', domain: 'ri.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  const t2 = await Tenant.create({ name: 'RI2', slug: 'ri2', domain: 'ri2.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  const mk = async (who: string, role: string, tid: any, extra: any = {}) => {
    const u: any = await User.create({ tenantId: tid, firstName: who, lastName: 'T', email: `${who}@ri.test`, password: 'x', role, isActive: true, phone: '9000000000', ...extra });
    ids[who] = String(u._id);
    tokens[who] = jwt.sign({ id: String(u._id), email: u.email, role, tenantId: String(tid) }, process.env.JWT_SECRET as string);
  };
  await mk('admin', 'TENANT_ADMIN', t._id);
  await mk('instructor', 'INSTRUCTOR', t._id);
  await mk('invited', 'STAFF', t._id);
  await mk('seen', 'STUDENT', t._id, { lastLoginAt: new Date('2026-12-20T10:00:00Z') });
  await mk('gone', 'STUDENT', t._id, { isActive: false });
  await mk('outsider', 'STAFF', t2._id);
});
afterAll(stopMongo);
beforeEach(() => sendWelcomeEmail.mockReset().mockResolvedValue(undefined));

it('emails a fresh 24-hour setup link that /setup-password accepts', async () => {
  const before = Date.now();
  const r = await resend(ids.invited, 'admin');
  expect(r.status).toBe(200);
  expect(r.body.emailSent).toBe(true);
  expect(sendWelcomeEmail).toHaveBeenCalledTimes(1);
  expect(sendWelcomeEmail.mock.calls[0][0]).toBe('invited@ri.test');
  const link: string = r.body.data.setupLink;
  expect(sendWelcomeEmail.mock.calls[0][2]).toBe(link);
  expect(r.body.data.lastLoginAt).toBeNull();

  const u: any = await User.findById(ids.invited).lean();
  const token = new URL(link).searchParams.get('token');
  expect(u.resetToken).toBe(token);
  const hours = (new Date(u.resetTokenExpires).getTime() - before) / 3600_000;
  expect(hours).toBeGreaterThan(23.9);
  expect(hours).toBeLessThan(24.1);

  const set = await request(app).post('/users/setup-password').send({ email: 'invited@ri.test', token, password: 'newpass123' });
  expect(set.status).toBe(200);
});

it('a second resend replaces the earlier link', async () => {
  const a = (await resend(ids.invited, 'admin')).body.data.setupLink;
  const b = (await resend(ids.invited, 'admin')).body.data.setupLink;
  expect(a).not.toBe(b);
  const old = await request(app).post('/users/setup-password').send({ email: 'invited@ri.test', token: new URL(a).searchParams.get('token'), password: 'newpass123' });
  expect(old.status).toBe(400);
});

it('still gives the link back when the email fails', async () => {
  sendWelcomeEmail.mockRejectedValueOnce(new Error('SMTP down'));
  const r = await resend(ids.invited, 'admin');
  expect(r.status).toBe(200);
  expect(r.body.emailSent).toBe(false);
  expect(r.body.emailError).toMatch(/SMTP down/);
  expect(r.body.data.setupLink).toContain('/setup-password?token=');
});

it('reports when the person has already logged in', async () => {
  const r = await resend(ids.seen, 'admin');
  expect(r.status).toBe(200);
  expect(new Date(r.body.data.lastLoginAt).toISOString()).toBe('2026-12-20T10:00:00.000Z');
});

it('refuses deactivated accounts, other institutes and people without user management', async () => {
  expect((await resend(ids.gone, 'admin')).status).toBe(400);
  expect((await resend(ids.outsider, 'admin')).status).toBe(404);
  expect((await resend(ids.invited, 'instructor')).status).toBe(403);
  expect((await resend('not-an-id', 'admin')).status).toBe(404);
  expect(sendWelcomeEmail).not.toHaveBeenCalled();
});
