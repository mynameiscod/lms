import LearningContentLibrary from '../models/LearningContentLibrary';

/**
 * Mirror Bunny's encode status onto our own content records.
 *
 * WHY THIS EXISTS. A Bunny video that failed to encode and one still transcoding look
 * identical to a viewer: both render the "Processing video" placeholder. So a recording
 * that will never play reads as one that is nearly ready, and nobody finds out until a
 * student asks. Eight recordings were in that state — six of them from the previous two
 * days — all stalled at exactly 5%.
 *
 * The status lives on our record rather than being fetched per view because the Bunny API
 * needs a secret key, is rate-limited, and a class page can render a dozen videos at once.
 * One sweep updates many; every viewer then reads a local field.
 */

export const BUNNY_STATUS = {
  CREATED: 0, UPLOADED: 1, PROCESSING: 2, TRANSCODING: 3,
  FINISHED: 4, ERROR: 5, UPLOAD_FAILED: 6,
} as const;

/** Terminal failure — this video will not play without being uploaded again. */
export const isFailedStatus = (s?: number | null): boolean =>
  s === BUNNY_STATUS.ERROR || s === BUNNY_STATUS.UPLOAD_FAILED;

/** Still working; a viewer should be told to come back, not that it is broken. */
export const isPendingStatus = (s?: number | null): boolean =>
  s === BUNNY_STATUS.CREATED || s === BUNNY_STATUS.UPLOADED
  || s === BUNNY_STATUS.PROCESSING || s === BUNNY_STATUS.TRANSCODING;

interface BunnyVideo { guid: string; status: number; encodeProgress: number; title?: string }

export interface StatusSweepReport {
  scanned: number;
  updated: number;
  failed: { guid: string; title: string; encodeProgress: number }[];
  pending: number;
  libraryId: string;
  error?: string;
}

/**
 * Read every video in the library, in pages.
 *
 * The list endpoint is used rather than one call per video: a per-video sweep of a few
 * hundred recordings is a few hundred requests against a rate limit, for data the list
 * already carries.
 */
async function listLibraryVideos(libraryId: string, apiKey: string): Promise<BunnyVideo[]> {
  const out: BunnyVideo[] = [];
  for (let page = 1; page <= 20; page++) {
    const res = await fetch(
      `https://video.bunnycdn.com/library/${libraryId}/videos?page=${page}&itemsPerPage=100&orderBy=date`,
      { headers: { AccessKey: apiKey, accept: 'application/json' } },
    );
    if (!res.ok) throw new Error(`Bunny list failed: HTTP ${res.status}`);
    const body = await res.json() as { items?: BunnyVideo[] };
    const items = body.items || [];
    out.push(...items);
    if (items.length < 100) break;
  }
  return out;
}

/**
 * Refresh stored status for Bunny videos: one institute's, or with no tenantId every
 * institute's (the scheduler's sweep — one library listing serves them all).
 *
 * Never throws for a caller that just wants the numbers — a Bunny outage must not take a
 * page down. The error is reported in the result instead.
 */
export async function refreshBunnyVideoStatuses(tenantId?: string | null): Promise<StatusSweepReport> {
  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID || '';
  const apiKey = process.env.BUNNY_STREAM_API_KEY || '';

  const report: StatusSweepReport = { scanned: 0, updated: 0, failed: [], pending: 0, libraryId };
  if (!libraryId || !apiKey) {
    report.error = 'Bunny Stream is not configured (BUNNY_STREAM_LIBRARY_ID / BUNNY_STREAM_API_KEY).';
    return report;
  }

  let videos: BunnyVideo[];
  try {
    videos = await listLibraryVideos(libraryId, apiKey);
  } catch (e: any) {
    report.error = e?.message || 'Could not reach Bunny.';
    return report;
  }

  const byGuid = new Map(videos.map(v => [String(v.guid), v]));
  report.scanned = videos.length;

  // A tenant's own request touches only that tenant's rows, even though the library is shared.
  const scope: Record<string, unknown> = { videoSource: 'bunny', bunnyVideoId: { $nin: [null, ''] } };
  if (tenantId) scope.tenantId = tenantId;
  const rows = await LearningContentLibrary
    .find(scope)
    .select('_id title bunnyVideoId bunnyStatus').lean() as any[];

  const now = new Date();
  for (const row of rows) {
    const v = byGuid.get(String(row.bunnyVideoId));
    if (!v) continue;                       // in our DB, not in this library — left alone

    if (isFailedStatus(v.status)) {
      report.failed.push({ guid: v.guid, title: row.title || v.title || '', encodeProgress: v.encodeProgress });
    } else if (isPendingStatus(v.status)) {
      report.pending += 1;
    }

    if (row.bunnyStatus === v.status) continue;
    await LearningContentLibrary.updateOne(
      { _id: row._id },
      { $set: { bunnyStatus: v.status, bunnyStatusAt: now } },
    );
    report.updated += 1;
  }

  return report;
}

/* ─── Relink ──────────────────────────────────────────────────────────────────────────────
 *
 * WHY. A library row stores ONE Bunny video id. When an upload's encode fails, the class is
 * often uploaded again (or straight into Bunny), and the working copy lands under a NEW id —
 * while the row students open still points at the dead one. The edit screen has no Bunny
 * field, so the only fix was a database command. Relink lets an author paste the working
 * video's id (or any Bunny link containing it), and checks it with Bunny before saving, so
 * a typo or another failed video is refused instead of swapping one dead link for another.
 */

const GUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** The Bunny video id inside whatever was pasted: a bare id, a dashboard link or an embed link. */
export function parseBunnyVideoId(input: unknown): string | null {
  const found = String(input ?? '').match(GUID_RE);
  return found ? found[found.length - 1].toLowerCase() : null;
}

export interface RelinkResult {
  ok: boolean;
  status?: number;
  message: string;
  code?: 'BAD_ID' | 'NOT_CONFIGURED' | 'NOT_FOUND' | 'NOT_IN_LIBRARY' | 'FAILED_VIDEO' | 'BUNNY_DOWN';
  item?: unknown;
}

export async function relinkBunnyVideo(tenantId: string, contentId: string, input: unknown): Promise<RelinkResult> {
  const guid = parseBunnyVideoId(input);
  if (!guid) return { ok: false, code: 'BAD_ID', message: 'That is not a Bunny video ID. Copy the Video ID (like 4078a323-edd1-4de2-8b90-b77a7b1a17c9) from the video in the Bunny dashboard.' };

  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID || '';
  const apiKey = process.env.BUNNY_STREAM_API_KEY || '';
  const cdnHost = process.env.BUNNY_STREAM_CDN_HOSTNAME || '';
  if (!libraryId || !apiKey) return { ok: false, code: 'NOT_CONFIGURED', message: 'Bunny Stream is not configured on the server.' };

  const row = await LearningContentLibrary.findOne({ _id: contentId, tenantId }).select('_id type').lean() as any;
  if (!row) return { ok: false, code: 'NOT_FOUND', message: 'Content not found.' };
  if (row.type !== 'video') return { ok: false, code: 'NOT_FOUND', message: 'Only a video can be linked to a Bunny video.' };

  let v: BunnyVideo & { length?: number };
  try {
    const res = await fetch(`https://video.bunnycdn.com/library/${libraryId}/videos/${guid}`,
      { headers: { AccessKey: apiKey, accept: 'application/json' } });
    if (res.status === 404) return { ok: false, code: 'NOT_IN_LIBRARY', message: `No video with ID ${guid} in the Bunny library ${libraryId}. Check you copied the Video ID from this library.` };
    if (!res.ok) return { ok: false, code: 'BUNNY_DOWN', message: `Bunny did not answer (HTTP ${res.status}). Try again in a minute.` };
    v = await res.json() as BunnyVideo & { length?: number };
  } catch {
    return { ok: false, code: 'BUNNY_DOWN', message: 'Could not reach Bunny. Try again in a minute.' };
  }

  if (isFailedStatus(v.status)) {
    return { ok: false, code: 'FAILED_VIDEO', status: v.status, message: `That Bunny video failed too (stopped at ${v.encodeProgress ?? 0}%), so it would not play either. Pick the copy that plays in the Bunny dashboard.` };
  }

  const set: Record<string, unknown> = {
    videoSource: 'bunny', bunnyVideoId: guid, bunnyLibraryId: Number(libraryId),
    bunnyStatus: v.status, bunnyStatusAt: new Date(),
  };
  if (cdnHost) set.videoThumbnail = `https://${cdnHost}/${guid}/thumbnail.jpg`;
  if (v.length && v.length > 0) set.videoDuration = Math.round(v.length);

  const item = await LearningContentLibrary.findOneAndUpdate({ _id: contentId, tenantId }, { $set: set }, { new: true })
    .select('-notesContent -qaItems -practiceQuestions');
  const ready = v.status === BUNNY_STATUS.FINISHED;
  return {
    ok: true, status: v.status, item,
    message: ready ? 'Linked. The video plays now.' : 'Linked. Bunny is still preparing this video; it will play once that finishes.',
  };
}
