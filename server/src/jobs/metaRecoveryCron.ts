import { syncConnectedMetaSources, checkMetaSyncHealth } from '../services/metaRecoveryService';

/** A run still going after this long is treated as stuck; the next tick starts fresh. */
export const RUN_WATCHDOG_MS = 6 * 60000;
const EVERY_MS = 5 * 60000;

/**
 * Resolves when the work finishes or the watchdog fires, whichever is first — never later.
 * Exported for tests.
 */
export function withWatchdog(work: Promise<unknown>, ms: number, onStuck: () => void): Promise<void> {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(() => { onStuck(); resolve(); }, ms);
    work.catch((e: any) => console.error('[META-RECOVERY]', e?.message))
      .finally(() => { clearTimeout(timer); resolve(); });
  });
}

export function startMetaRecoveryScheduler() {
  // Before 2026-12-03 one run that never finished left `running` true forever, so every later tick
  // skipped and new Meta leads waited until a restart or a manual Sync (up to 10 h). The watchdog
  // releases the flag; the stuck run's 5-min sync lock then lapses and the next run takes over.
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    await withWatchdog(syncConnectedMetaSources(), RUN_WATCHDOG_MS, () =>
      console.error(`[META-RECOVERY] run still going after ${RUN_WATCHDOG_MS / 60000} min — treating it as stuck; next run starts fresh`));
    running = false;
  };
  setTimeout(tick, 20000);
  setInterval(tick, EVERY_MS);

  // Separate timer on purpose: it must still fire when the sync itself is frozen.
  const health = () => { checkMetaSyncHealth().catch((e: any) => console.error('[META-HEALTH]', e?.message)); };
  setTimeout(health, 90000);
  setInterval(health, EVERY_MS);
  console.log('Meta recovery sync scheduled every 5 minutes (with stuck-run watchdog and health alerts)');
}
