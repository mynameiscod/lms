/** No successful Meta sync for this long = new leads are probably waiting at Meta. */
export const SYNC_STALE_MS = 15 * 60000;

/** True when automatic Meta sync has not succeeded recently. */
export function isMetaSyncStale(state: { lastSuccessAt?: Date | string | null; createdAt?: Date | string | null } | null | undefined, now = Date.now()): boolean {
  const last = state?.lastSuccessAt || state?.createdAt;
  if (!last) return false; // never checked yet: nothing to compare against
  return now - new Date(last).getTime() > SYNC_STALE_MS;
}
