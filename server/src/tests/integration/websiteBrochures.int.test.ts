/**
 * Course brochure PDFs over HTTP (2026-12-03): the admin upload route and the public link the
 * website uses. Stored on disk here (no Bunny in tests), in a temp folder.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'website-brochures-integration-secret-0123456789';

import User from '../../models/User';
import Tenant from '../../models/Tenant';
import websiteContentRoutes from '../../routes/websiteContentRoutes';
import publicLeadRoutes from '../../routes/publicLeadRoutes';
import * as sec from '../../services/websiteSectionsService';

const app = express();
app.use(express.json());
app.use('/api/v1/website-content', websiteContentRoutes);
app.use('/api/v1/public', publicLeadRoutes);

let tenantId = '';
let admin = '';
let staff = '';
const cwd = process.cwd();
let tmp = '';
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n1 0 obj\n'), Buffer.alloc(4096, 32), Buffer.from('\n%%EOF\n')]);

const upload = (token: string, buf: Buffer, name = 'brochure.pdf', key = 'java_full_stack') =>
  request(app).post(`/api/v1/website-content/courses/${key}/brochure`).set('Authorization', `Bearer ${token}`).set('x-tenant-id', tenantId)
    .attach('file', buf, { filename: name, contentType: 'application/pdf' });

beforeAll(async () => {
  await startMongo();
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brochure-'));
  process.chdir(tmp);
  const t: any = await Tenant.create({ name: 'CodeBegun', slug: 'codebegun', domain: 'cb.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  const a: any = await User.create({ tenantId, email: 'a@example.com', password: 'Passw0rd!xyz', firstName: 'A', lastName: 'D', role: 'TENANT_ADMIN', isActive: true } as any);
  const s: any = await User.create({ tenantId, email: 's@example.com', password: 'Passw0rd!xyz', firstName: 'S', lastName: 'T', role: 'STAFF', isActive: true } as any);
  admin = jwt.sign({ id: String(a._id), email: a.email, role: 'TENANT_ADMIN', tenantId }, process.env.JWT_SECRET as string);
  staff = jwt.sign({ id: String(s._id), email: s.email, role: 'STAFF', tenantId }, process.env.JWT_SECRET as string);
  await sec.adminCourses(tenantId);
});
afterAll(async () => {
  process.chdir(cwd);
  fs.rmSync(tmp, { recursive: true, force: true });
  await stopMongo();
});

it('uploads a PDF and serves it publicly as application/pdf with a readable name', async () => {
  const r = await upload(admin, PDF, 'Java Brochure.pdf');
  expect(r.status).toBe(201);
  expect(r.body.data).toMatchObject({ fileName: expect.stringMatching(/^java_full_stack-[a-f0-9]{6}\.pdf$/), bytes: PDF.length, originalName: 'Java Brochure.pdf' });
  const link: string = r.body.data.url;
  expect(link).toMatch(/\/api\/v1\/public\/codebegun\/brochures\/java_full_stack-[a-f0-9]{6}\.pdf$/);

  await sec.saveCourseSite(tenantId, { id: undefined, name: 'A' }, 'java_full_stack', { title: 'Java Full Stack with AI', brochureUrl: link });
  const path = new URL(link).pathname;
  const g = await request(app).get(path);   // no login
  expect(g.status).toBe(200);
  expect(g.headers['content-type']).toBe('application/pdf');
  expect(g.headers['content-disposition']).toContain('filename="Java Full Stack with AI - Brochure.pdf"');
  expect(g.headers['cache-control']).toContain('immutable');
  expect(Buffer.from(g.body).subarray(0, 5).toString()).toBe('%PDF-');
  expect((await request(app).get('/api/v1/public/codebegun/brochures/java_full_stack-000000.pdf')).status).toBe(404);
  expect((await request(app).get('/api/v1/public/codebegun/brochures/..%2F..%2Fsecret.pdf')).status).toBe(404);
});

it('refuses a renamed non-PDF and a file over 30 MB with a clear message', async () => {
  const fake = await upload(admin, Buffer.from('<html>this is not a pdf</html>'), 'brochure.pdf');
  expect(fake.status).toBe(400);
  expect(fake.body.message).toBe('That file is not a PDF. Upload the brochure as a PDF.');
  const big = await upload(admin, Buffer.concat([PDF, Buffer.alloc(30 * 1024 * 1024 + 10)]), 'huge.pdf');
  expect(big.status).toBe(400);
  expect(big.body.message).toMatch(/larger than 30 MB/);
});

it('only people who can edit website courses can upload', async () => {
  expect((await upload(staff, PDF)).status).toBe(403);
  expect((await request(app).post('/api/v1/website-content/courses/java_full_stack/brochure').attach('file', PDF, 'x.pdf')).status).toBe(401);
  expect((await upload(admin, PDF, 'x.pdf', 'no_such_course')).status).toBe(404);
});
