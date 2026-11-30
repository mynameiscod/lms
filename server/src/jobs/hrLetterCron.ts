import mongoose from 'mongoose';
import * as svc from '../services/hrLetterService';

/**
 * HR Letters, every 30 minutes from 9 AM IST:
 *   - joining day: prepare (and, if the institute chose it, send) the appointment letter for new
 *     joiners whose accepted offer says they join today — once per person;
 *   - reminders: one reminder per offer a few days before it expires.
 * Both are idempotent in the database (an existing appointment letter / reminderSentAt), so a
 * restart or a second process never sends twice.
 */

const SEND_FROM_HOUR_IST = 9;
const joiningRun = new Map<string, string>();

async function tick() {
  if (mongoose.connection.readyState !== 1) return;
  const now = new Date();
  const ist = new Date(now.getTime() + 330 * 60_000);
  if (ist.getUTCHours() < SEND_FROM_HOUR_IST) return;
  const day = ist.toISOString().slice(0, 10);
  for (const tenantId of await svc.letterTenants()) {
    if (joiningRun.get(tenantId) !== day) {
      joiningRun.set(tenantId, day);
      try {
        const r = await svc.runJoiningDay(tenantId, day);
        if (r.prepared || r.skipped) console.log(`[hr-letters] joining day ${tenantId}: prepared ${r.prepared}, sent ${r.sent}, skipped ${r.skipped}`);
      } catch (e: any) { console.error('[hr-letters] joining day failed', tenantId, e?.message); }
    }
    try {
      const r = await svc.runReminders(tenantId, now);
      if (r.reminded) console.log(`[hr-letters] reminders ${tenantId}: ${r.reminded}`);
    } catch (e: any) { console.error('[hr-letters] reminders failed', tenantId, e?.message); }
  }
}

export function startHrLetterScheduler() {
  setTimeout(() => { tick().catch(() => undefined); }, 120_000);
  setInterval(() => { tick().catch((e) => console.error('[hr-letters] tick', e?.message)); }, 30 * 60_000);
  console.log('📅 HR letters scheduler started (joining-day appointment letters, offer reminders)');
}
