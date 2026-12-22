import { retryStuckRecordings } from '../services/salesCallRecordingService';

/** Every 5 minutes: re-run sales call recordings stuck in uploaded/processing (see retryStuckRecordings). */
const EVERY_MIN = 5;

export function startSalesCallSweepScheduler(): NodeJS.Timeout {
  const run = () => {
    retryStuckRecordings()
      .then((n) => { if (n) console.log(`📞 Sales calls: re-ran ${n} stuck recording(s)`); })
      .catch((e) => console.error('[sales-call-sweep]', e?.message || e));
  };
  setTimeout(run, 2 * 60_000);
  const handle = setInterval(run, EVERY_MIN * 60_000);
  console.log(`📞 Sales call stuck-recording sweep started (every ${EVERY_MIN} min)`);
  return handle;
}
