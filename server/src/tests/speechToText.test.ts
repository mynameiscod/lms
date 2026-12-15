/**
 * Speech to text (2026-12-15). A camera answer is video, and OpenAI's speech service refuses files over 25 MB:
 * a third of Communication Lab answers were over 20 MB, and every refused one was reported to the student as
 * "we could not hear your voice". transcribeFile now sends the voice alone, tries once more on a passing
 * failure, and says what went wrong.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

jest.mock('axios', () => ({ __esModule: true, default: { post: jest.fn() } }));
jest.mock('../services/aiGateway', () => ({ recordUsage: jest.fn(async () => undefined) }));
jest.mock('../services/settingsService', () => ({ getStr: (_k: string, d: string) => d }));
jest.mock('../services/aiClients', () => ({ getAnthropic: () => null, getOpenAI: () => null, isAnthropicEnabled: () => false }));

import axios from 'axios';
import { transcribeFile, extractVoice, TranscribeError, isNoAudio } from '../services/speakingService';

const post = (axios as any).post as jest.Mock;
const tmp = (bytes: number) => { const p = path.join(os.tmpdir(), `stt-${Date.now()}-${Math.random()}.webm`); fs.writeFileSync(p, Buffer.alloc(bytes, 1)); return p; };
const ok = { data: { text: 'An API is like a waiter.', duration: 12.4 } };
const httpErr = (status: number, message = 'x') => Object.assign(new Error(`status ${status}`), { response: { status, data: { error: { message } } } });

const FFMPEG = process.env.FFMPEG_PATH;
let warn: jest.SpyInstance;
beforeEach(() => {
  post.mockReset();
  process.env.OPENAI_API_KEY = 'test-key';
  process.env.FFMPEG_PATH = path.join(os.tmpdir(), 'no-ffmpeg-here.exe'); // these tests run without ffmpeg
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => { warn.mockRestore(); if (FFMPEG) process.env.FFMPEG_PATH = FFMPEG; else delete process.env.FFMPEG_PATH; });

test('a small recording is transcribed as before', async () => {
  post.mockResolvedValue(ok);
  const r = await transcribeFile(tmp(1000), 't1', 'communication_stt');
  expect(r).toEqual({ text: 'An API is like a waiter.', durationSec: 12 });
  expect(post).toHaveBeenCalledTimes(1);
});

test('a passing failure (server error, timeout, too many requests) is tried once more', async () => {
  post.mockRejectedValueOnce(httpErr(503)).mockResolvedValueOnce(ok);
  await expect(transcribeFile(tmp(1000))).resolves.toMatchObject({ text: 'An API is like a waiter.' });
  expect(post).toHaveBeenCalledTimes(2);
  post.mockReset();
  post.mockRejectedValueOnce(Object.assign(new Error('timeout of 300000ms exceeded'), { code: 'ECONNABORTED' })).mockResolvedValueOnce(ok);
  await expect(transcribeFile(tmp(1000))).resolves.toMatchObject({ durationSec: 12 });
});

test('a refusal is not retried, is logged with its reason, and is a service error, never "no audio"', async () => {
  post.mockRejectedValue(httpErr(413, 'Maximum content size limit exceeded'));
  const e = await transcribeFile(tmp(1000)).catch((x) => x);
  expect(e).toBeInstanceOf(TranscribeError);
  expect(e.kind).toBe('service');
  expect(isNoAudio(e)).toBe(false);
  expect(post).toHaveBeenCalledTimes(1);
  expect(warn.mock.calls.flat().join(' ')).toMatch(/413 Maximum content size limit exceeded/);
});

test('two failures in a row give up', async () => {
  post.mockRejectedValue(httpErr(500));
  await expect(transcribeFile(tmp(1000))).rejects.toMatchObject({ kind: 'service' });
  expect(post).toHaveBeenCalledTimes(2);
});

test('without ffmpeg, a file over the limit is never sent and says why', async () => {
  const e = await transcribeFile(tmp(25 * 1024 * 1024)).catch((x) => x);
  expect(e).toMatchObject({ kind: 'too_big' });
  expect(post).not.toHaveBeenCalled();
});

test('no key configured is a service error', async () => {
  delete process.env.OPENAI_API_KEY;
  await expect(transcribeFile(tmp(1000))).rejects.toMatchObject({ kind: 'service' });
});

test('extractVoice gives up quietly when ffmpeg is not installed', async () => {
  await expect(extractVoice(tmp(1000))).resolves.toBeNull();
});
