/**
 * Read-only calls feed for coaching tools (GET /api/v1/external/calls): needs the calls:read
 * scope (never given by default), stays inside the key's institute, filters by the call's start,
 * and sends the transcript and a working recording link, never the student's details.
 */
import express from 'express';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'external-calls-test-secret-0123456789abcdef0123456789';

import SalesCallRecording from '../../models/SalesCallRecording';
import User from '../../models/User';
import externalApiRoutes from '../../routes/externalApiRoutes';
import { createClient } from '../../services/externalApiService';
import { playRecording } from '../../controllers/salesCallRecordingController';

const app = express();
app.use(express.json());
app.use('/external', externalApiRoutes);
app.get('/api/v1/public/sales-call-recordings/:id/audio.:ext([a-z0-9]{2,5})', playRecording as any);

const T1 = new mongoose.Types.ObjectId();
const T2 = new mongoose.Types.ObjectId();
const dir = path.join(process.cwd(), 'uploads', 'sales-calls');
const name = `ext-calls-${Date.now()}.wav`;
let callsKey = '', leadsKey = '';
let counsellorId: any;
const leadId = new mongoose.Types.ObjectId();

const rec = (tenantId: any, extra: any) => ({
  tenantId, leadId, recordedBy: counsellorId, audioUrl: `uploads/sales-calls/${name}`,
  fileName: '+919876543210 2026-12-23 16-32-00.wav', fileSize: 4000, mimeType: 'audio/wav', status: 'processed', ...extra,
});

beforeAll(async () => { await startMongo(); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), Buffer.alloc(4000, 3)); });
afterAll(async () => { fs.rmSync(path.join(dir, name), { force: true }); await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  counsellorId = (await User.collection.insertOne({ tenantId: T1, firstName: 'Swarna', lastName: 'S', email: 'swarna@example.com', role: 'COUNSELOR' })).insertedId;
  await SalesCallRecording.collection.insertMany([
    rec(T1, { callStartedAt: new Date('2026-12-23T16:32:00+05:30'), createdAt: new Date('2026-12-23T18:00:00+05:30'), durationSeconds: 247.6, analysis: { transcript: 'Namaste, CodeBegun nundi... Fee entha?' } }),
    // Uploaded before callStartedAt existed: dated by the upload.
    rec(T1, { createdAt: new Date('2026-12-20T10:00:00+05:30'), durationSeconds: 60, analysis: { transcript: 'Hello' } }),
    // Still being transcribed: recording only.
    rec(T1, { callStartedAt: new Date('2026-12-22T09:00:00+05:30'), createdAt: new Date('2026-12-22T09:30:00+05:30'), status: 'processing' }),
    // Audio gone and no transcript: nothing to send.
    rec(T1, { callStartedAt: new Date('2026-12-21T09:00:00+05:30'), createdAt: new Date('2026-12-21T09:30:00+05:30'), audioUrl: 'uploads/sales-calls/gone.wav' }),
    rec(T1, { callStartedAt: new Date('2026-11-01T09:00:00+05:30'), createdAt: new Date('2026-11-01T09:30:00+05:30'), analysis: { transcript: 'old' } }),
    rec(T2, { callStartedAt: new Date('2026-12-23T11:00:00+05:30'), createdAt: new Date('2026-12-23T11:30:00+05:30'), analysis: { transcript: 'other institute' } }),
  ]);
  callsKey = (await createClient({ tenantId: String(T1), userId: 'u1' }, { name: 'Puppy', scopes: ['leads:read', 'calls:read'] })).key;
  leadsKey = (await createClient({ tenantId: String(T1), userId: 'u1' }, { name: 'Leads only', scopes: ['leads:read'] })).key;
});

it('lists this institute\'s calls by start time, with transcript and recording, and no student details', async () => {
  const r = await request(app).get('/external/calls?from=2026-12-15&to=2026-12-24').set('X-API-Key', callsKey);
  expect(r.status).toBe(200);
  expect(r.body.data.map((c: any) => c.startedAt)).toEqual(['2026-12-20T10:00:00+05:30', '2026-12-22T09:00:00+05:30', '2026-12-23T16:32:00+05:30']);
  const last = r.body.data[2];
  expect(last).toMatchObject({ leadId: String(leadId), counsellor: 'Swarna S', durationSeconds: 248, transcript: 'Namaste, CodeBegun nundi... Fee entha?', source: 'upload' });
  expect(last.callId).toMatch(/^[a-f0-9]{24}$/);
  expect(last.recordingUrl).toMatch(/^https:\/\/.+\/api\/v1\/public\/sales-call-recordings\/[a-f0-9]{24}\/audio\.wav\?exp=\d+&sig=[a-f0-9]{40}$/);
  expect(r.body.data[1].transcript).toBeNull();
  const body = JSON.stringify(r.body);
  for (const secret of ['9876543210', 'swarna@example.com', 'other institute', 'old']) expect(body).not.toContain(secret);

  // The link plays without a login, and is good for at least 24 hours.
  const u = new URL(last.recordingUrl);
  expect(Number(u.searchParams.get('exp')) - Date.now()).toBeGreaterThan(24 * 3_600_000);
  const play = await request(app).get(u.pathname + u.search);
  expect(play.status).toBe(200);
  expect(play.headers['content-type']).toMatch(/audio\/wav/);
});

it('keeps the same callId across reads and pages', async () => {
  const a = await request(app).get('/external/calls?from=2026-12-15&to=2026-12-24&limit=2').set('X-API-Key', callsKey);
  expect(a.body).toMatchObject({ total: 3, hasMore: true });
  const b = await request(app).get('/external/calls?from=2026-12-15&to=2026-12-24&limit=2&page=2').set('X-API-Key', callsKey);
  const all = await request(app).get('/external/calls?from=2026-12-15&to=2026-12-24').set('X-API-Key', callsKey);
  expect([...a.body.data, ...b.body.data].map((c: any) => c.callId)).toEqual(all.body.data.map((c: any) => c.callId));
});

it('needs the calls:read scope and rejects a bad range', async () => {
  expect((await request(app).get('/external/calls').set('X-API-Key', leadsKey)).status).toBe(403);
  expect((await request(app).get('/external/calls')).status).toBe(401);
  expect((await request(app).get('/external/calls?from=2026-01-01&to=2026-12-24').set('X-API-Key', callsKey)).status).toBe(400);
});
