import { resumeDue } from '../services/workflow/engine';
import { sweepInbound } from '../services/workflow/inboundQueue';

const SWEEP_MS = 5 * 1000;

/**
 * Workflow Builder: every minute, continue the runs whose wait is over (timers, demo reminders,
 * office opening) or whose question timed out. Job-runner process only (started in server.ts).
 */
const INTERVAL_MS = 60 * 1000;
let running = false;

export function startWorkflowScheduler(): void {
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const n = await resumeDue();
      if (n) console.log(`[WORKFLOW] continued ${n} run(s)`);
    } catch (err: any) {
      console.error('[WORKFLOW] tick error:', err?.message);
    } finally { running = false; }
  };
  setTimeout(tick, 30_000);
  setInterval(tick, INTERVAL_MS);
  console.log('🔁 Workflow runs checked every minute');

  // Incoming WhatsApp messages still waiting (a workflow was sending, or the server restarted).
  let sweeping = false;
  setInterval(async () => {
    if (sweeping) return;
    sweeping = true;
    try {
      const n = await sweepInbound();
      if (n) console.log(`[WORKFLOW] handled ${n} waiting WhatsApp message(s)`);
    } catch (err: any) {
      console.error('[WORKFLOW] inbound sweep error:', err?.message);
    } finally { sweeping = false; }
  }, SWEEP_MS);
}
