import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import FormData from 'form-data';
import axios from 'axios';
import SalesCallRecording from '../models/SalesCallRecording';
import User from '../models/User';
import * as settings from './settingsService';
import { aiComplete, recordUsage } from './aiGateway';
import { playbookText, vocabularyHint } from './salesPlaybookService';
import { isAccountLimit } from './outperoCallAnalysisService';

/**
 * Sales call coach v2 (docs/design/sales-call-coach.md).
 *
 * The old analysis forced English speech-to-text and asked a small model for generic tips. This
 * keeps the call in the language it was spoken, and coaches it against the institute's own sales
 * playbook: what was said at each weak moment, why it was weak, and the better line to use, with
 * only playbook facts in it. Quotes the AI cannot point to in the transcript are dropped.
 */

const MAX_AUDIO_BYTES = 24 * 1024 * 1024; // the speech-to-text service takes up to 25 MB
export const MAX_ATTEMPTS = 3;
const MIN_SECONDS = 20;
const MIN_WORDS = 15;

const ffmpegBin = () => process.env.FFMPEG_PATH || 'ffmpeg';

function runFfmpeg(args: string[]): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve) => {
    let stderr = '';
    let child;
    try { child = spawn(ffmpegBin(), args, { windowsHide: true }); } catch (e: any) { resolve({ code: -1, stderr: String(e?.message || e) }); return; }
    child.stderr?.on('data', (d: Buffer) => { stderr = (stderr + d.toString()).slice(-8000); });
    child.on('error', (e: any) => resolve({ code: -1, stderr: String(e?.message || e) }));
    child.on('close', (code: number) => resolve({ code: code ?? -1, stderr }));
  });
}

/** Length of the audio in seconds, from ffmpeg's description of the file; null when unknown. */
export async function audioSeconds(file: string): Promise<number | null> {
  const r = await runFfmpeg(['-hide_banner', '-i', file]);
  const m = r.stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

/** A file the speech-to-text service will take: the original, or a small mono copy when it is too big. */
async function sendableAudio(file: string): Promise<{ file: string; cleanup: () => void }> {
  if (fs.statSync(file).size <= MAX_AUDIO_BYTES) return { file, cleanup: () => {} };
  const out = path.join(os.tmpdir(), `sales-call-${Date.now()}-${Math.random().toString(36).slice(2)}.mp3`);
  const r = await runFfmpeg(['-hide_banner', '-y', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '32k', out]);
  const cleanup = () => { try { fs.unlinkSync(out); } catch { /* gone */ } };
  if (r.code !== 0 || !fs.existsSync(out)) { cleanup(); throw new Error('The recording is over 24 MB and could not be made smaller (is ffmpeg installed?).'); }
  if (fs.statSync(out).size > MAX_AUDIO_BYTES) { cleanup(); throw new Error('The recording is too long to transcribe (over about 100 minutes).'); }
  return { file: out, cleanup };
}

export interface Transcript { text: string; durationSec: number | null; segments: { start: number; text: string }[]; model: string }

/**
 * A transcript that is far too short for the audio: gpt-4o-transcribe sometimes stops after the
 * first words (trial 22 Dec 2026: a 75 s fee call came back as "Hello?"). Real calls run 8-12
 * characters a second; under 4 means most of the call is missing.
 */
export const looksCut = (text: string, durationSec: number | null) => durationSec != null && durationSec >= 30 && String(text || '').length / durationSec < 4;

async function sttCall(tenantId: string, apiKey: string, file: string, model: string, vocab: string, english: boolean) {
  const form = new FormData();
  form.append('file', fs.createReadStream(file));
  form.append('model', model);
  // whisper-1 gives timings (verbose_json); the gpt-4o models answer json only.
  form.append('response_format', model === 'whisper-1' ? 'verbose_json' : 'json');
  if (english) form.append('language', 'en');
  form.append('prompt', `Sales call from ${vocab}. The speakers may mix Telugu, Hindi and English.`);
  const r = await axios.post('https://api.openai.com/v1/audio/transcriptions', form, {
    headers: { ...form.getHeaders(), Authorization: `Bearer ${apiKey}` }, maxContentLength: Infinity, maxBodyLength: Infinity, timeout: 300_000,
  });
  const segments = Array.isArray(r.data?.segments) ? r.data.segments.map((x: any) => ({ start: Number(x.start) || 0, text: String(x.text || '').trim() })) : [];
  return { text: String(r.data?.text || '').trim(), duration: typeof r.data?.duration === 'number' ? r.data.duration : null, segments };
}

/**
 * Speech to text in the language spoken (no forced English). When that comes back cut short,
 * try again with whisper-1 in English (the old way, which never dropped content) and keep the longer.
 */
export async function transcribe(tenantId: string, file: string, vocab: string): Promise<Transcript> {
  const apiKey = settings.getStr('OPENAI_API_KEY', process.env.OPENAI_API_KEY || '');
  if (!apiKey) throw new Error('OPENAI_API_KEY is not configured (needed for speech-to-text).');
  const model = settings.getStr('SALES_COACH_STT_MODEL', '') || 'gpt-4o-transcribe';
  const audio = await sendableAudio(file);
  try {
    const first = await sttCall(tenantId, apiKey, audio.file, model, vocab, false);
    const durationSec = first.duration ?? await audioSeconds(file);
    await recordUsage({ tenantId, module: 'sales_coach', provider: 'whisper', model, audioSeconds: Math.round(durationSec || 0) }).catch(() => {});
    if (model !== 'whisper-1' && looksCut(first.text, durationSec)) {
      const again = await sttCall(tenantId, apiKey, audio.file, 'whisper-1', vocab, true);
      await recordUsage({ tenantId, module: 'sales_coach', provider: 'whisper', model: 'whisper-1', audioSeconds: Math.round(durationSec || 0) }).catch(() => {});
      if (again.text.length > first.text.length) return { text: again.text, durationSec: again.duration ?? durationSec, segments: again.segments, model: 'whisper-1 (English, retry)' };
    }
    return { text: first.text, durationSec, segments: first.segments, model };
  } finally {
    audio.cleanup();
  }
}

// ── Checking what the AI says against the transcript ─────────────────────────

/** Lower case, letters and digits of any script, single spaces. */
export const norm = (s: string) => String(s || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Is this quote (loosely) in the transcript? Exact after normalising, or most of its words in one stretch. */
export function quoteInTranscript(quote: string, transcript: string): boolean {
  const q = norm(quote);
  const t = norm(transcript);
  if (!q) return false;
  if (t.includes(q)) return true;
  const qw = q.split(' ');
  if (qw.length < 3) return false;
  const tw = t.split(' ');
  const want = new Set(qw);
  const win = qw.length + 4;
  for (let i = 0; i + 1 <= tw.length; i++) {
    const seen = new Set(tw.slice(i, i + win).filter((w) => want.has(w)));
    if (seen.size / want.size >= 0.75) return true;
  }
  return false;
}

/** Where in the audio a quote is, from the speech-to-text timings (the segment sharing the most words). */
export function secondsOf(quote: string | undefined, segments: { start: number; text: string }[]): number | undefined {
  if (!quote || !segments?.length) return undefined;
  const qw = new Set(norm(quote).split(' ').filter((w) => w.length > 1));
  if (!qw.size) return undefined;
  let best = -1; let at: number | undefined;
  for (const s of segments) {
    const hit = norm(s.text).split(' ').filter((w) => qw.has(w)).length;
    if (hit > best) { best = hit; at = s.start; }
  }
  return best >= Math.min(2, qw.size) ? Math.max(0, Math.floor(at || 0)) : undefined;
}

/** Clock times (6 PM, 11:30 am) are fine in a suggestion; other numbers must come from the call or the playbook. */
const TIME = /\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/gi;
const numbersIn = (s: string) => (String(s || '').replace(TIME, ' ').match(/\d[\d,.]*/g) || []).map((n) => n.replace(/[,.]+$/, '').replace(/,/g, ''));
/** A suggested line that states a number (fee, %, count, date) found in neither the call nor the playbook is made up. */
export function inventsNumbers(line: string, known: string): boolean {
  const have = new Set(numbersIn(known));
  return numbersIn(line).some((n) => Number(n) >= 10 && !have.has(n));
}

const txt = (v: unknown, max = 600) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const arr = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);
const score = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0; };
const MOMENT_KINDS = ['objection', 'missed_question', 'weak_close', 'wrong_info', 'tone', 'talked_over', 'other'];
const STEP_STATUS = ['done', 'partly', 'missed'];
const CALL_TYPES = ['first_call', 'after_demo', 'fee_discussion', 'follow_up', 'other'];

/**
 * Read the coach's JSON and keep only what is grounded: a moment needs a quote that is in the
 * transcript, and so does a wrong-info alert. Returns null when the answer cannot be read.
 */
export function parseCoach(raw: string, transcript: string, segments: { start: number; text: string }[] = [], playbook = ''): any | null {
  let j: any;
  try { j = JSON.parse(String(raw || '').replace(/^```(?:json)?/i, '').replace(/```\s*$/i, '').trim()); } catch { return null; }
  if (!j || typeof j !== 'object' || !txt(j.summary)) return null;
  const s = j.scores || {};
  const scores = { opening: score(s.opening), needsDiscovery: score(s.needsDiscovery), productKnowledge: score(s.productKnowledge), objectionHandling: score(s.objectionHandling), closingAttempt: score(s.closingAttempt), professionalism: score(s.professionalism) };
  const avg = Math.round(Object.values(scores).reduce((a, b) => a + b, 0) / 6);
  const grounded = (q: string) => !!q && quoteInTranscript(q, transcript);
  const known = `${transcript}\n${playbook}`;

  const moments = arr(j.moments, 6).map((m: any) => {
    const leadSaid = txt(m?.leadSaid, 400); const agentSaid = txt(m?.agentSaid, 400);
    return {
      kind: MOMENT_KINDS.includes(m?.kind) ? m.kind : 'other',
      leadSaid: grounded(leadSaid) ? leadSaid : '',
      agentSaid: grounded(agentSaid) ? agentSaid : '',
      why: txt(m?.why, 500), betterLine: txt(m?.betterLine, 600), betterLineEnglish: txt(m?.betterLineEnglish, 600), playbookRef: txt(m?.playbookRef, 200),
      atSec: secondsOf(agentSaid || leadSaid, segments),
    };
  }).filter((m) => (m.leadSaid || m.agentSaid) && m.why && m.betterLine && !inventsNumbers(`${m.betterLine} ${m.betterLineEnglish}`, known)).slice(0, 4);

  return {
    summary: txt(j.summary, 1500),
    language: txt(j.language, 60),
    callType: CALL_TYPES.includes(j.callType) ? j.callType : 'other',
    scores,
    qualityScore: j.qualityScore != null ? score(j.qualityScore) : avg,
    topTip: txt(j.topTip, 400),
    strengths: arr(j.strengths, 4).map((x: any) => ({ quote: txt(x?.quote, 400), why: txt(x?.why, 400) })).filter((x) => x.why && (!x.quote || grounded(x.quote))).slice(0, 2),
    moments,
    playbookSteps: arr(j.playbookSteps, 15).map((x: any) => ({ step: txt(x?.step, 120), status: STEP_STATUS.includes(x?.status) ? x.status : 'missed', note: txt(x?.note, 300) })).filter((x) => x.step),
    wrongInfo: arr(j.wrongInfo, 5).map((x: any) => ({ said: txt(x?.said, 400), correct: txt(x?.correct, 400) })).filter((x) => x.correct && grounded(x.said)),
    nextCall: inventsNumbers(txt(j.nextCall, 500), known) ? '' : txt(j.nextCall, 500),
    leadInterestLevel: ['high', 'medium', 'low', 'unknown'].includes(j.leadInterest) ? j.leadInterest : 'unknown',
    sentimentOverall: ['positive', 'neutral', 'negative'].includes(j.sentiment) ? j.sentiment : 'neutral',
    objectionsRaised: arr(j.objectionsRaised, 8).map((x) => txt(x, 120)).filter(Boolean),
  };
}

const SYSTEM = `You are the sales coach of CodeBegun, a software-training institute in India. You listen to a counsellor's phone call with a prospective student (as a transcript) and coach the counsellor against the institute's own SALES PLAYBOOK.

Rules:
- The transcript has no speaker labels. Work out from context who is the counsellor (calls from CodeBegun, explains courses) and who is the student.
- leadSaid / agentSaid must be copied EXACTLY from the transcript, in the same script and words. Never paraphrase a quote.
- betterLine is what the counsellor should have said instead. Write it the way our counsellors speak: if the call is in Telugu or Hindi, write it in that language using English letters (e.g. "Meeru cheppindi correct, kani..."), mixed with English words as they naturally do; if the call is in English, write English. betterLineEnglish is its English meaning.
- A betterLine may only use facts from the playbook or the call. Never invent a fee, discount, offer, statistic (e.g. "60+ companies"), date, salary or promise. If the playbook has no offer, do not suggest one.
- For a callback or visit, suggest a relative time the student can accept ("tomorrow evening", "this Saturday 11 AM"); never a calendar date or weekday-and-date.
- The counsellor's name is given below. Use it if the line needs a name; never make up a name.
- wrongInfo: only when the counsellor stated a fee, offer, duration or promise and the playbook states something DIFFERENT, or it is in the NEVER SAY list. If the playbook says nothing about that fact, it is NOT wrong info.
- Speech-to-text often misspells the institute's name (CodeBegin, Code Beacon, CodeBeginner...). That is never the counsellor's mistake: ignore it.
- Pick the moments that matter most for winning this student (max 4), most important first. Be specific to this call, not generic advice.
- Be fair: also note up to 2 things done well.
- Output ONLY raw JSON.`;

export function coachPrompt(playbook: string, transcript: string, leadName: string, durationSec: number | null, counsellor = ''): string {
  return `SALES PLAYBOOK
"""
${playbook}
"""

Counsellor: ${counsellor || 'unknown'}
Lead name: ${leadName || 'unknown'}
Call length: ${durationSec ? `${Math.round(durationSec)} seconds` : 'unknown'}

TRANSCRIPT
"""
${transcript.slice(0, 24_000)}
"""

Return JSON with exactly these keys:
{
  "language": "language(s) spoken, e.g. Telugu + English",
  "callType": "first_call | after_demo | fee_discussion | follow_up | other",
  "summary": "3-4 sentences in English: who the student is, what they want, how the call went",
  "scores": {"opening":0-100,"needsDiscovery":0-100,"productKnowledge":0-100,"objectionHandling":0-100,"closingAttempt":0-100,"professionalism":0-100},
  "qualityScore": 0-100,
  "topTip": "the ONE thing this counsellor should practise, one sentence, specific to this call",
  "strengths": [{"quote":"exact words from the transcript","why":"why it was good"}],
  "moments": [{"kind":"objection | missed_question | weak_close | wrong_info | tone | talked_over | other","leadSaid":"exact student words, or empty","agentSaid":"exact counsellor words, or empty","why":"why this was weak, one or two sentences","betterLine":"what to say instead","betterLineEnglish":"English meaning","playbookRef":"which playbook step or objection this is about"}],
  "playbookSteps": [{"step":"each CALL STEP name from the playbook, in order","status":"done | partly | missed","note":"short reason"}],
  "wrongInfo": [{"said":"exact counsellor words","correct":"what the playbook says"}],
  "nextCall": "the opening line for the next call with this student",
  "leadInterest": "high | medium | low | unknown",
  "sentiment": "positive | neutral | negative",
  "objectionsRaised": ["each concern the student raised, short, in English"]
}`;
}

/** Coach one call: transcript in, grounded coaching out. Throws on service errors. */
export async function coach(tenantId: string, pb: any, transcript: string, leadName: string, durationSec: number | null, segments: { start: number; text: string }[], counsellor = '') {
  const model = settings.getStr('SALES_COACH_MODEL', '') || 'claude-sonnet-4-6';
  const raw = await aiComplete({ tenantId, module: 'sales_coach', prefer: 'anthropic', anthropicModel: model, maxTokens: 3000, system: SYSTEM, user: coachPrompt(playbookText(pb), transcript, leadName, durationSec, counsellor) });
  const a = parseCoach(raw, transcript, segments, playbookText(pb));
  if (!a) throw new Error('The coach answer could not be read.');
  return { ...a, model };
}

export const wordCount = (t: string) => String(t || '').trim().split(/\s+/).filter(Boolean).length;
export const tooShortToCoach = (text: string, durationSec: number | null) => wordCount(text) < MIN_WORDS || (durationSec != null && durationSec < MIN_SECONDS);

/**
 * Run the v2 coach on a recording and save it. Marks the recording processed/failed; a refusal
 * for credits or rate limits waits 10 minutes without using up a try.
 */
export async function coachRecording(recording: any, pb: any): Promise<void> {
  const id = recording._id;
  const tenantId = String(recording.tenantId);
  const localPath = path.join(process.cwd(), recording.audioUrl);
  if (!fs.existsSync(localPath)) {
    await SalesCallRecording.updateOne({ _id: id }, { $set: { status: 'failed', errorMessage: 'Audio file not found on disk', processingProgress: 0 } });
    return;
  }
  try {
    await SalesCallRecording.updateOne({ _id: id }, { $set: { status: 'processing', processingProgress: 10 }, $inc: { attempts: 1 } });
    const t = await transcribe(tenantId, localPath, vocabularyHint(pb));
    await SalesCallRecording.updateOne({ _id: id }, { $set: { processingProgress: 55 } });
    const base = {
      version: 2, playbookVersion: pb.version || 0, transcript: t.text, segments: t.segments, callDurationSeconds: t.durationSec || 0,
      wordsPerMinute: t.durationSec ? Math.round((wordCount(t.text) / t.durationSec) * 60) : 0, processedAt: new Date(),
    };
    if (tooShortToCoach(t.text, t.durationSec)) {
      await SalesCallRecording.updateOne({ _id: id }, { $set: {
        status: 'processed', processingProgress: 100, durationSeconds: t.durationSec || undefined,
        analysis: { ...base, tooShort: true, summary: 'Not enough was said on this call to coach it.', qualityScore: 0, model: t.model },
      }, $unset: { errorMessage: '', retryAt: '' } });
      return;
    }
    const leadName = recording.leadId?.name || '';
    const who: any = await User.findById(recording.recordedBy).select('firstName').lean();
    const a = await coach(tenantId, pb, t.text, leadName, t.durationSec, t.segments, who?.firstName || '');
    await SalesCallRecording.updateOne({ _id: id }, { $set: {
      status: 'processed', processingProgress: 100, durationSeconds: t.durationSec || undefined,
      analysis: { ...base, ...a, keyMoments: [], improvements: a.topTip ? [a.topTip] : [], competitorsMentioned: [] },
    }, $unset: { errorMessage: '', retryAt: '' } });
  } catch (e: any) {
    const detail = String(e?.response?.data?.error?.message || e?.message || 'Processing failed').slice(0, 300);
    console.error('[sales-coach]', String(id), detail);
    if (isAccountLimit(e)) {
      await SalesCallRecording.updateOne({ _id: id }, { $set: { status: 'uploaded', processingProgress: 0, errorMessage: `AI service refused (will retry): ${detail}`, retryAt: new Date(Date.now() + 10 * 60_000) }, $inc: { attempts: -1 } });
    } else {
      await SalesCallRecording.updateOne({ _id: id }, { $set: { status: 'failed', processingProgress: 0, errorMessage: detail } });
    }
  }
}

/** English translation of a v2 transcript, made once on request. */
export async function translateTranscript(tenantId: string, recordingId: string): Promise<string> {
  const rec: any = await SalesCallRecording.findOne({ _id: recordingId, tenantId }).select('analysis.transcript analysis.transcriptEnglish').lean();
  if (!rec) throw Object.assign(new Error('Recording not found'), { status: 404 });
  if (rec.analysis?.transcriptEnglish) return rec.analysis.transcriptEnglish;
  const t = String(rec.analysis?.transcript || '').trim();
  if (!t) throw Object.assign(new Error('There is no transcript to translate.'), { status: 400 });
  const english = (await aiComplete({
    tenantId, module: 'sales_coach', prefer: 'anthropic', maxTokens: 4000,
    system: 'Translate this phone-call transcript (it may mix Telugu, Hindi and English) into plain, natural English. Keep the meaning and the order. Output only the translation.',
    user: t.slice(0, 24_000),
  })).trim();
  await SalesCallRecording.updateOne({ _id: recordingId }, { $set: { 'analysis.transcriptEnglish': english } });
  return english;
}
