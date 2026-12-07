/**
 * Playing an uploaded sales call recording from the lead page: the signed link streams the file
 * with seeking (Range), and a wrong, expired or path-escaping link gets nothing.
 */
import express from 'express';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(120_000);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'sales-call-play-test-secret-0123456789abcdef0123456789';

import SalesCallRecording from '../../models/SalesCallRecording';
import { playRecording, playUrlFor } from '../../controllers/salesCallRecordingController';

const app = express();
app.get('/api/v1/public/sales-call-recordings/:id/audio', playRecording as any);

const dir = path.join(process.cwd(), 'uploads', 'sales-calls');
const name = `test-${Date.now()}.mp3`;
const bytes = Buffer.alloc(5000, 7);
let id = '';
let escapeId = '';

beforeAll(async () => {
  await startMongo();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), bytes);
  const base = { tenantId: new mongoose.Types.ObjectId(), leadId: new mongoose.Types.ObjectId(), recordedBy: new mongoose.Types.ObjectId(), fileName: 'a.mp3', fileSize: 5000, mimeType: 'audio/mpeg' };
  id = String((await SalesCallRecording.create({ ...base, audioUrl: `uploads/sales-calls/${name}` } as any))._id);
  escapeId = String((await SalesCallRecording.create({ ...base, audioUrl: 'package.json' } as any))._id);
});
afterAll(async () => { fs.rmSync(path.join(dir, name), { force: true }); await stopMongo(); });

it('plays with a signed link, and supports seeking', async () => {
  const url = playUrlFor(id);
  const full = await request(app).get(url);
  expect(full.status).toBe(200);
  expect(full.headers['content-type']).toMatch(/audio\/mpeg/);
  const part = await request(app).get(url).set('Range', 'bytes=100-199');
  expect(part.status).toBe(206);
  expect(part.headers['content-range']).toBe('bytes 100-199/5000');
});

it('refuses a tampered, expired or escaping link', async () => {
  const url = playUrlFor(id);
  expect((await request(app).get(url.replace(/sig=[a-f0-9]/, 'sig=0').replace(/sig=00/, 'sig=11'))).status).toBe(404);
  expect((await request(app).get(playUrlFor(id, Date.now() - 7 * 3_600_000))).status).toBe(410);
  expect((await request(app).get(playUrlFor(escapeId))).status).toBe(404); // a file outside uploads/sales-calls
});
