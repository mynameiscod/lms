import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import SalesCallRecording from '../models/SalesCallRecording';
import CallyzerCall from '../models/CallyzerCall';
import User from '../models/User';
import { IApiClient } from '../models/ApiClient';
import { PbError } from './problemBankService';
import * as settings from './settingsService';
import { playUrlFor, audioExtFor } from '../controllers/salesCallRecordingController';
import { recordingPathFor } from './callyzerService';

/**
 * Read-only feed of recorded sales calls for call-coaching tools (e.g. Puppy). The route is
 * GET /api/v1/external/calls.
 *
 * Each call carries the counsellor, the start time, the length, a recording link and the
 * transcript as it was spoken (not a summary or translation). It carries nothing else about the
 * student: no name, phone or email. File names hold the student's number, so they are never sent.
 * The transcript is still what the student said, so the key needs its own `calls:read` scope,
 * which is never granted by default.
 *
 * There are two sources:
 *   - recordings counsellors upload on the lead page (SalesCallRecording, transcribed by the coach);
 *   - calls on a counsellor's own SIM reported by Callyzer, when a recording arrived.
 * AI-agent calls (Outpero) are left out: they have no counsellor.
 */

const MAX_RANGE_DAYS = 92;
const DEFAULT_LIMIT = 500;
const MAX_LIMIT = 2000;
/** Recording links work for two days, so a tool reading once an hour always has a live one. */
const LINK_HOURS = 48;

const publicBase = () => (settings.getStr('API_PUBLIC_URL', '') || settings.getStr('FRONTEND_URL', 'https://platform.codebegun.com')).replace(/\/$/, '');

/** `2026-12-01` = that whole day in IST; anything else must be a full ISO timestamp. */
function parseDate(raw: unknown, name: string, endOfDay: boolean): Date | undefined {
  const s = String(raw ?? '').trim();
  if (!s) return undefined;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s)
    ? new Date(`${s}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}+05:30`)
    : new Date(s);
  if (Number.isNaN(d.getTime())) throw new PbError(`"${name}" must be a date like 2026-12-01 or an ISO timestamp.`, 400);
  return d;
}

/** 2026-12-23T16:32:00+05:30 */
export function istIso(d: Date): string {
  return new Date(new Date(d).getTime() + 330 * 60_000).toISOString().slice(0, 19) + '+05:30';
}

const wholeSeconds = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : null);

interface CallRow { callId: string; leadId: string | null; counsellor: string | null; startedAt: string; durationSeconds: number | null; recordingUrl: string | null; transcript: string | null; source: 'upload' | 'callyzer'; at: number }

export async function listCalls(client: IApiClient, q: Record<string, any>) {
  if (!mongoose.isValidObjectId(client.tenantId)) throw new PbError('This key is not linked to an institute.', 403);

  const to = parseDate(q.to, 'to', true) || new Date();
  const from = parseDate(q.from, 'from', false) || new Date(to.getTime() - 14 * 864e5);
  if (from > to) throw new PbError('"from" must be before "to".', 400);
  if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * 864e5) throw new PbError(`The date range can be at most ${MAX_RANGE_DAYS} days.`, 400);
  const limit = Math.min(Math.max(parseInt(String(q.limit), 10) || DEFAULT_LIMIT, 1), MAX_LIMIT);
  const page = Math.max(parseInt(String(q.page), 10) || 1, 1);

  const tenantId = new mongoose.Types.ObjectId(String(client.tenantId));
  const range = { $gte: from, $lte: to };
  // Recordings uploaded before callStartedAt existed are dated by their upload time.
  const uploadFilter = { tenantId, $or: [{ callStartedAt: range }, { callStartedAt: null, createdAt: range }] };
  const callyzerFilter = { tenantId, callAt: range, $or: [{ recordingKey: { $nin: [null, ''] } }, { recordingUrl: { $nin: [null, ''] } }] };

  // The whole range is listed with light fields first (a few thousand rows at most), so the
  // order, the total and the pages are exact; transcripts are loaded for the returned page only.
  const [uploads, sims] = await Promise.all([
    SalesCallRecording.aggregate([
      { $match: uploadFilter },
      { $project: { leadId: 1, recordedBy: 1, audioUrl: 1, durationSeconds: 1, callStartedAt: 1, createdAt: 1,
        hasTranscript: { $gt: [{ $strLenCP: { $trim: { input: { $ifNull: ['$analysis.transcript', ''] } } } }, 0] },
        analysedSeconds: '$analysis.callDurationSeconds' } },
    ]),
    CallyzerCall.find(callyzerFilter).select('leadId userId empName durationSec callAt').lean(),
  ]);

  const userIds = [...new Set([...uploads.map((r: any) => r.recordedBy), ...sims.map((c: any) => c.userId)].filter(Boolean).map(String))];
  const users = await User.find({ _id: { $in: userIds } }).select('firstName lastName').lean();
  // Same spelling as counselorName in the leads feed: first and last name.
  const userName = new Map(users.map((u: any) => [String(u._id), [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || null]));

  const root = path.join(process.cwd(), 'uploads', 'sales-calls');
  const base = publicBase();
  const rows: CallRow[] = [];

  for (const r of uploads as any[]) {
    const file = r.audioUrl ? path.resolve(process.cwd(), r.audioUrl) : '';
    const hasAudio = !!file && file.startsWith(root + path.sep) && fs.existsSync(file);
    if (!hasAudio && !r.hasTranscript) continue;
    const at: Date = r.callStartedAt || r.createdAt;
    rows.push({
      callId: String(r._id),
      leadId: r.leadId ? String(r.leadId) : null,
      counsellor: r.recordedBy ? userName.get(String(r.recordedBy)) || null : null,
      startedAt: istIso(at),
      durationSeconds: wholeSeconds(r.durationSeconds ?? r.analysedSeconds),
      recordingUrl: hasAudio ? base + playUrlFor(String(r._id), Date.now(), LINK_HOURS, audioExtFor(r.audioUrl)) : null,
      transcript: r.hasTranscript ? '' : null,   // filled in below for the returned page
      source: 'upload',
      at: new Date(at).getTime(),
    });
  }
  for (const c of sims as any[]) {
    rows.push({
      callId: String(c._id),
      leadId: c.leadId ? String(c.leadId) : null,
      counsellor: (c.userId && userName.get(String(c.userId))) || c.empName || null,
      startedAt: istIso(c.callAt),
      durationSeconds: wholeSeconds(c.durationSec),
      recordingUrl: '',   // filled in below for the returned page
      transcript: null,
      source: 'callyzer',
      at: new Date(c.callAt).getTime(),
    });
  }

  rows.sort((a, b) => a.at - b.at || a.callId.localeCompare(b.callId));
  const pageRows = rows.slice((page - 1) * limit, page * limit);
  const wanted = pageRows.filter((r) => r.source === 'upload' && r.transcript !== null).map((r) => new mongoose.Types.ObjectId(r.callId));
  const texts = wanted.length ? await SalesCallRecording.find({ _id: { $in: wanted }, tenantId }).select('analysis.transcript').lean() : [];
  const textById = new Map(texts.map((t: any) => [String(t._id), String(t.analysis?.transcript || '').trim() || null]));
  for (const r of pageRows) {
    if (r.source === 'upload' && r.transcript !== null) r.transcript = textById.get(r.callId) || null;
    // A signed link that does not expire (the lead page plays the same one).
    if (r.source === 'callyzer') r.recordingUrl = base + await recordingPathFor(String(tenantId), r.callId);
  }
  const data = pageRows.map(({ at: _at, ...row }) => row);
  const total = rows.length;
  return {
    data,
    range: { from: from.toISOString(), to: to.toISOString() },
    page, limit, total, hasMore: page * limit < total,
  };
}
