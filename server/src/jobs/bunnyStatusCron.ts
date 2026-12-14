import { refreshBunnyVideoStatuses } from '../services/bunnyVideoStatusService';

/**
 * Keep every Bunny video's encode status current, for every institute.
 *
 * WHY. The status sweep existed since August, but only a server script ran it — so new
 * recordings never had a status, and a failed encode kept showing Bunny's "Processing
 * video" for days (four classes on 11 Dec 2026; eight older ones since June). One library
 * listing (~7 Bunny requests for ~700 videos) per run serves every institute.
 */
const EVERY_MIN = 10;
let running = false;

export async function runBunnyStatusSweep(): Promise<void> {
  if (running) return; // a slow Bunny must not stack runs
  if (!process.env.BUNNY_STREAM_LIBRARY_ID || !process.env.BUNNY_STREAM_API_KEY) return; // no Bunny here: nothing to check
  running = true;
  try {
    const r = await refreshBunnyVideoStatuses(null);
    if (r.error) { console.warn('[bunny-status] sweep skipped:', r.error); return; }
    if (r.updated) console.log(`🎞️  Bunny status: ${r.updated} video(s) updated, ${r.pending} processing, ${r.failed.length} failed`);
  } catch (e: any) {
    console.error('[bunny-status] sweep failed:', e?.message || e);
  } finally {
    running = false;
  }
}

export function startBunnyStatusScheduler(): NodeJS.Timeout {
  setTimeout(() => { void runBunnyStatusSweep(); }, 60_000); // first run soon after boot
  const handle = setInterval(() => { void runBunnyStatusSweep(); }, EVERY_MIN * 60_000);
  console.log(`🎞️  Bunny video status scheduler started (every ${EVERY_MIN} min)`);
  return handle;
}
