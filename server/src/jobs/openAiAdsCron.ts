import { loadAll } from '../services/settingsService';
import { processDueConversions, reconcile, config, configProblems, scrub } from '../services/openAiConversionService';

/**
 * OpenAI Ads conversions (services/openAiConversionService.ts). Runs in the job-runner process only
 * (see server.ts), like the Meta CRM events job.
 *  - every 30 s: send due conversions (claims are atomic, so a second runner could not double-send);
 *  - every 10 min: the reconciler queues eligible leads of the last 7 days that have no row.
 * Does nothing while OPENAI_ADS_CONVERSION_ENABLED is not "true".
 */
const INTERVAL_MS = 30_000;
const RECONCILE_MS = 10 * 60_000;

export function startOpenAiAdsScheduler(): void {
  let running = false;
  let lastReconcile = 0;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await loadAll();
      const c = config();
      if (!c.enabled || configProblems(c).length) return;
      if (Date.now() - lastReconcile >= RECONCILE_MS) {
        lastReconcile = Date.now();
        const q = await reconcile();
        if (q) console.log(`[OPENAI-ADS] reconciler queued ${q} conversion(s)`);
      }
      await processDueConversions();
    } catch (err: any) {
      console.error('[OPENAI-ADS-CRON] Error:', scrub(err?.message));
    } finally {
      running = false;
    }
  };
  setInterval(tick, INTERVAL_MS);
  setTimeout(tick, 45_000);
  console.log('🎯 OpenAI Ads conversions scheduled (inactive until switched on)');
}
