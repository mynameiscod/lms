/**
 * Live leads (2026-12-07): every change to a lead tells the institute's staff room, so the Live
 * Dashboard updates by itself. Only ids travel ("lead:live" { kind, leadId? }); the page re-reads
 * the numbers through the API, which applies the person's own lead scope.
 *
 * Raised from the Lead model (models/Lead.ts hooks): a new lead at once; other changes at most
 * once every 1.5 s per institute. With no socket server (scripts, tests) it does nothing.
 */
import type { Server } from 'socket.io';

let io: Server | null = null;
export const setLeadLiveIO = (s: Server | null) => { io = s; };

const pending = new Map<string, NodeJS.Timeout>();
const CHANGE_DEBOUNCE_MS = 1500;

export function leadPulse(tenantId: any, kind: 'created' | 'changed', leadId?: any): void {
  if (!io || !tenantId) return;
  const t = String(tenantId);
  if (kind === 'created') {
    io.to(`staff_${t}`).emit('lead:live', { kind, leadId: leadId ? String(leadId) : undefined });
    return;
  }
  if (pending.has(t)) return;
  const timer = setTimeout(() => {
    pending.delete(t);
    io?.to(`staff_${t}`).emit('lead:live', { kind: 'changed' });
  }, CHANGE_DEBOUNCE_MS);
  timer.unref?.();
  pending.set(t, timer);
}
