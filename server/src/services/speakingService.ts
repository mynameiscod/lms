import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawn, ChildProcess } from 'child_process';
import FormData from 'form-data';
import axios from 'axios';
import { getAnthropic, getOpenAI, isAnthropicEnabled } from './aiClients';
import * as settings from './settingsService';
import { recordUsage } from './aiGateway';

/**
 * speakingService — occurrence scheduling, Whisper transcription and AI evaluation
 * for the recurring speaking-practice tasks.
 */

const DAY_KEYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Compute the task's due occurrences (as YYYY-MM-DD) from `days`, over a window of
// the last ~10 days through the next ~7 days, bounded by the task's start/end.
export function computeOccurrences(task: { days: string[]; startDate?: Date | string; endDate?: Date | string }): { date: string; overdue: boolean }[] {
  const days = new Set((task.days || []).map((d) => d.toLowerCase().slice(0, 3)));
  const start = task.startDate ? new Date(task.startDate) : null;
  const end = task.endDate ? new Date(task.endDate) : null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const out: { date: string; overdue: boolean }[] = [];
  for (let offset = -10; offset <= 7; offset++) {
    const d = new Date(today); d.setDate(today.getDate() + offset);
    if (!days.has(DAY_KEYS[d.getDay()].toLowerCase())) continue;
    if (start && d < new Date(new Date(start).setHours(0, 0, 0, 0))) continue;
    if (end && d > new Date(new Date(end).setHours(23, 59, 59, 999))) continue;
    out.push({ date: ymd(d), overdue: d < today });
  }
  return out;
}

// The prompt for a given occurrence — rotates through `topics` one per week if set.
export function promptForOccurrence(task: { prompt: string; topics?: string[]; startDate?: Date | string; createdAt?: Date | string }, dateStr: string): string {
  const topics = (task.topics || []).filter(Boolean);
  if (!topics.length) return task.prompt;
  const startBase = task.startDate || task.createdAt || new Date();
  const start = new Date(new Date(startBase).setHours(0, 0, 0, 0)).getTime();
  const d = new Date(`${dateStr}T00:00:00`).getTime();
  const weeks = Math.max(0, Math.floor((d - start) / (7 * 86400000)));
  return topics[weeks % topics.length] || task.prompt;
}

// Monday-anchored ISO-ish week key (YYYY-Www) for streak/leaderboard grouping.
export function weekKey(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  const day = (d.getDay() + 6) % 7; // Mon=0
  const monday = new Date(d); monday.setDate(d.getDate() - day);
  const y = monday.getFullYear();
  const firstJan = new Date(y, 0, 1);
  const wk = Math.ceil(((monday.getTime() - firstJan.getTime()) / 86400000 + firstJan.getDay() + 1) / 7);
  return `${y}-W${String(wk).padStart(2, '0')}`;
}

// ── Speech to text ────────────────────────────────────────────────────────────

/**
 * Why a transcription failed, so a caller never has to guess:
 *   - no_audio: the recording has no sound track at all (no microphone reached the browser).
 *   - too_big:  the file is over the speech service's size limit and ffmpeg is not here to shrink it.
 *   - service:  the speech service refused or failed (a key, a quota, an outage, a timeout).
 * Only `no_audio` means "we could not hear you". Everything else is our problem, not the student's.
 */
export class TranscribeError extends Error {
  constructor(message: string, public kind: 'no_audio' | 'too_big' | 'service') { super(message); this.name = 'TranscribeError'; }
}

/** Is this failure the student's microphone (record again, check the mic) rather than our service? */
export const isNoAudio = (e: any) => e instanceof TranscribeError && e.kind === 'no_audio';

/**
 * OpenAI's speech service takes files up to 25 MB, and the limit is theirs, not ours. A camera answer is
 * video: 90 seconds from an HD webcam is already 20 to 30 MB, and the service refused it. Every such take
 * used to come back as "we could not hear your voice". It only needs the voice, so the voice is all it gets.
 */
const SPEECH_MAX_BYTES = 24 * 1024 * 1024;
const ffmpegBin = () => process.env.FFMPEG_PATH || 'ffmpeg';

function runFfmpeg(args: string[]): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve) => {
    let stderr = '';
    let child: ChildProcess;
    try { child = spawn(ffmpegBin(), args, { windowsHide: true }); } catch (e: any) { resolve({ code: -1, stderr: String(e?.message || e) }); return; }
    child.stderr?.on('data', (d: Buffer) => { stderr = (stderr + d.toString()).slice(-4000); });
    child.on('error', (e: any) => resolve({ code: -1, stderr: String(e?.message || e) }));
    child.on('close', (code: number | null) => resolve({ code: code ?? -1, stderr }));
  });
}

/**
 * The recording's voice alone: mono, 16 kHz, small. About 0.25 MB a minute, so even a ten-minute answer is
 * far under the limit. Returns null when ffmpeg is not available or cannot read the file; the caller then
 * sends the original if it is small enough.
 */
export async function extractVoice(filePath: string): Promise<string | null> {
  const out = path.join(os.tmpdir(), `voice-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.webm`);
  const base = ['-hide_banner', '-nostdin', '-y', '-i', filePath, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '16000'];
  // Opus in webm is what the browser itself records and what the service already takes every day; MP3 is
  // the fallback for an ffmpeg built without Opus.
  for (const [codec, file] of [[['-c:a', 'libopus', '-b:a', '32k'], out], [['-c:a', 'libmp3lame', '-b:a', '48k'], out.replace(/\.webm$/, '.mp3')]] as [string[], string][]) {
    const r = await runFfmpeg([...base, ...codec, file]);
    if (r.code === 0 && fs.existsSync(file) && fs.statSync(file).size > 0) return file;
    try { fs.unlinkSync(file); } catch { /* never written */ }
    if (r.code === -1) return null; // ffmpeg is not installed here
    if (/matches no streams|does not contain any stream|Output file is empty/i.test(r.stderr)) {
      throw new TranscribeError('The recording has no sound track.', 'no_audio');
    }
    if (/Invalid data found|could not find codec parameters|moov atom not found|EBML header parsing failed/i.test(r.stderr)) {
      console.warn('[stt] ffmpeg could not read the recording:', r.stderr.split('\n').filter(Boolean).slice(-2).join(' | '));
      return null;
    }
  }
  return null;
}

/** A failure worth one more try: no answer at all, a timeout, too many requests, or the service's own error. */
const isTransient = (e: any) => {
  const st = e?.response?.status;
  return !st || st === 408 || st === 409 || st === 429 || st >= 500;
};
const sttReason = (e: any) => {
  const st = e?.response?.status;
  const msg = e?.response?.data?.error?.message || e?.message || String(e);
  return st ? `${st} ${msg}` : msg;
};

// Transcribe a recorded file (audio or video) via OpenAI Whisper. Sends the voice only, tries once more on
// a passing failure, and throws a TranscribeError that says what actually went wrong.
export async function transcribeFile(filePath: string, tenantId?: string, module = 'whisper', opts: { words?: boolean } = {}): Promise<{ text: string; durationSec: number; words?: { word: string; start: number; end: number }[] }> {
  const apiKey = settings.getStr('OPENAI_API_KEY', process.env.OPENAI_API_KEY || '');
  if (!apiKey) throw new TranscribeError('OPENAI_API_KEY is not configured (needed for speech-to-text).', 'service');
  const voice = await extractVoice(filePath);
  const send = voice || filePath;
  try {
    const size = fs.statSync(send).size;
    if (size > SPEECH_MAX_BYTES) {
      console.warn(`[stt] ${module}: recording is ${(size / 1048576).toFixed(1)} MB and ffmpeg is not available to take the voice out of it.`);
      throw new TranscribeError('The recording is too large for speech-to-text.', 'too_big');
    }
    let r: any;
    for (let attempt = 1; ; attempt++) {
      const form = new FormData();
      form.append('file', fs.createReadStream(send));
      form.append('model', 'whisper-1');
      form.append('response_format', 'verbose_json');
      if (opts.words) form.append('timestamp_granularities[]', 'word'); // when each word starts and ends: the pauses
      try {
        r = await axios.post('https://api.openai.com/v1/audio/transcriptions', form, {
          headers: { ...form.getHeaders(), Authorization: `Bearer ${apiKey}` },
          maxContentLength: Infinity, maxBodyLength: Infinity, timeout: 300_000,
        });
        break;
      } catch (e: any) {
        console.warn(`[stt] ${module}: speech-to-text failed (try ${attempt}): ${sttReason(e)}`);
        if (attempt >= 2 || !isTransient(e)) throw new TranscribeError(`Speech-to-text failed: ${sttReason(e)}`, 'service');
        await new Promise((res) => setTimeout(res, 2000));
      }
    }
    const durationSec = Math.round(r.data?.duration || 0);
    await recordUsage({ tenantId, module, provider: 'whisper', model: 'whisper-1', audioSeconds: durationSec });
    const words = Array.isArray(r.data?.words) ? r.data.words.map((w: any) => ({ word: String(w.word || ''), start: Number(w.start), end: Number(w.end) })) : undefined;
    return { text: r.data?.text || '', durationSec, ...(words ? { words } : {}) };
  } finally {
    if (voice) { try { fs.unlinkSync(voice); } catch { /* already gone */ } }
  }
}

/** What a student is told when the speech service, not their microphone, is the problem. */
export const STT_BUSY_MESSAGE = 'We could not score your answer just now. This is a problem on our side, not your microphone. Your take was not used, so please record again in a few minutes.';

const stripJson = (s: string) => (s || '').replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();

// Evaluate a spoken answer's transcript for a given topic → per-dimension scores + feedback.
export async function evaluateSpeaking(topic: string, transcript: string, durationSec: number): Promise<any> {
  const sys = 'You are a warm but honest communication coach evaluating a student\'s spoken practice answer (transcribed from audio/video). Output ONLY raw JSON.';
  const usr = `Topic the student was asked to speak on: "${topic}"
Spoken length: ~${durationSec}s.

Transcript of what they said:
"""${(transcript || '').slice(0, 4000)}"""

Score each 0-100 and give specific, encouraging, actionable feedback grounded in what they actually said.
Return JSON exactly:
{"overall":<0-100>,"fluency":<0-100>,"clarity":<0-100>,"structure":<0-100>,"confidence":<0-100>,"vocabulary":<0-100>,"summary":"<2-3 sentence overall assessment>","strengths":["<what they did well>"],"improvements":["<specific things to work on for next time>"]}`;

  let parsed: any = {};
  try {
    if (isAnthropicEnabled()) {
      const anth = getAnthropic();
      if (anth) {
        const model = settings.getStr('INTERVIEW_AI_MODEL', 'claude-sonnet-4-6');
        const r: any = await anth.messages.create({ model, max_tokens: 1200, system: sys, messages: [{ role: 'user', content: usr }] });
        parsed = JSON.parse(stripJson((r.content || []).map((b: any) => (b.type === 'text' ? b.text : '')).join('')));
      }
    }
    if (!parsed.overall) {
      const openai = getOpenAI();
      if (openai) {
        const model = settings.getStr('OPENAI_MODEL', 'gpt-4o-mini');
        const r = await openai.chat.completions.create({ model, max_tokens: 1200, messages: [{ role: 'system', content: sys }, { role: 'user', content: usr }] });
        parsed = JSON.parse(stripJson(r.choices?.[0]?.message?.content || '{}'));
      }
    }
  } catch { parsed = {}; }

  const clamp = (n: any) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
  const arr = (v: any) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).slice(0, 6) : []);
  return {
    score: {
      overall: clamp(parsed.overall), fluency: clamp(parsed.fluency), clarity: clamp(parsed.clarity),
      structure: clamp(parsed.structure), confidence: clamp(parsed.confidence), vocabulary: clamp(parsed.vocabulary),
    },
    feedback: {
      summary: typeof parsed.summary === 'string' ? parsed.summary : 'Keep practising — consistency is what builds fluent, confident speaking.',
      strengths: arr(parsed.strengths),
      improvements: arr(parsed.improvements),
    },
  };
}
