/**
 * leadFirstCallService.ts — "called X min after assigned", per owner (owner decision 2026-12-15).
 *
 * A lead keeps its whole history; what is measured is each owner's own speed:
 *   - assignment.assignedAt    when the current owner got the lead
 *   - assignment.firstCallAt   the current owner's first call after that (their own call, the Call
 *                              button counts, a Callyzer outgoing call counts; AI calls and missed
 *                              incoming calls do not)
 *   - assignment.previousAssignees[]  each earlier owner: from, to, and their firstCallAt
 * telecallerMetrics.firstCallAt ("first call ever") is left exactly as it was.
 *
 * Minutes follow saved office hours like the Live Dashboard: a lead assigned at 11 pm starts
 * counting when the office opens.
 */
import mongoose from 'mongoose';
import Lead from '../models/Lead';
import { clockStart, OfficeHours } from './workflow/officeHours';

export const FIRST_CALL_AMBER_MIN = 5;
export const FIRST_CALL_RED_MIN = 15;

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const minutes = (ms: number) => Math.max(0, Math.round(ms / 60_000));

/** A call activity that is a person calling out (not a missed incoming call, not the AI). */
export function isOwnerCallActivity(a: any): boolean {
  if (!a || a.type !== 'call') return false;
  const m = a.metadata || {};
  if (m.automation || m.workflowId) return false;
  if (m.direction && m.direction !== 'outgoing') return false;
  if (m.outperoCallId || m.aiCall || m.source === 'outpero' || m.source === 'ai') return false;
  // Outpero's AI call is filed under the owner's name with no marker but its wording.
  if (/^(🤖|📞 AI call)/.test(String(a.description || ''))) return false;
  return true;
}

/**
 * A call by `userId` at `at`: the first one by the current owner since they got the lead is kept.
 * An earlier call that arrives late (Callyzer sync) replaces a later one. Never throws.
 */
export async function markOwnerCall(tenantId: any, leadId: any, userId: any, at: Date): Promise<void> {
  try {
    if (!userId || !mongoose.isValidObjectId(String(userId))) return;
    await Lead.updateOne(
      {
        _id: oid(leadId), tenantId: oid(tenantId), assignedTo: oid(userId),
        $and: [
          { $or: [{ 'assignment.assignedAt': null }, { 'assignment.assignedAt': { $lte: at } }] },
          { $or: [{ 'assignment.firstCallAt': null }, { 'assignment.firstCallAt': { $gt: at } }] },
        ],
      },
      { $set: { 'assignment.firstCallAt': at } },
    );
  } catch (e: any) {
    console.error('[first-call] mark failed:', e?.message);
  }
}

/**
 * The update for giving a lead to `to` (null = unassign): the new owner's clock starts now, and
 * the old owner's period (with their first call) goes into the history. Merge it into the caller's update.
 */
export function ownerChange(lead: any, to: any, at: Date, reason: string, by?: any): { $set: Record<string, any>; $push?: Record<string, any> } {
  const toId = to ? oid(to) : null;
  const from = lead?.assignedTo ? String(lead.assignedTo?._id || lead.assignedTo) : null;
  // The same person again: nothing restarts.
  if (from && from === String(toId || '')) return { $set: { assignedTo: toId, 'assignment.assignedTo': toId } };
  const $set: Record<string, any> = {
    assignedTo: toId, 'assignment.assignedTo': toId, 'assignment.assignedAt': at, 'assignment.firstCallAt': null, 'assignment.bulkRunId': null,
    ...(by && mongoose.isValidObjectId(String(by)) ? { 'assignment.assignedBy': oid(by) } : {}),
  };
  if (!from) return { $set };
  return {
    $set,
    $push: {
      'assignment.previousAssignees': {
        userId: oid(from), from: lead.assignment?.assignedAt || lead.createdAt || at, to: at, reason,
        firstCallAt: lead.assignment?.firstCallAt || null,
      },
    },
  };
}

/**
 * The current owner's first call. A lead not touched since this was added has no
 * assignment.firstCallAt at all (not even null): its first call ever stands in when it came after
 * the assignment, until the backfill script fills it in.
 */
export function ownerFirstCallAt(lead: any): Date | null {
  const a = lead?.assignment;
  if (a && a.firstCallAt !== undefined) return a.firstCallAt ? new Date(a.firstCallAt) : null;
  const ever = lead?.telecallerMetrics?.firstCallAt;
  if (!ever) return null;
  const since = a?.assignedAt || lead?.createdAt;
  return !since || new Date(ever) >= new Date(since) ? new Date(ever) : null;
}

/** Mongo filter: the current owner's first call falls in `range` (with the same old-lead stand-in). */
export const ownerFirstCallIn = (range: any) => ({
  $or: [
    { 'assignment.firstCallAt': range },
    { 'assignment.firstCallAt': { $exists: false }, 'telecallerMetrics.firstCallAt': range },
  ],
});

export interface FirstCallInfo {
  assignedAt: Date | null;
  calledAt: Date | null;
  /** Minutes from assignment (office hours) to the first call. */
  minutes: number | null;
  /** Not called yet: minutes waiting so far. */
  waitingMin: number | null;
  /** Assigned out of office hours and not called: when the clock starts. */
  clockStartsAt: Date | null;
  level: 'ok' | 'amber' | 'red';
}

const level = (m: number | null) => (m === null ? 'ok' : m >= FIRST_CALL_RED_MIN ? 'red' : m >= FIRST_CALL_AMBER_MIN ? 'amber' : 'ok');

/** The current owner's time to first call, for the Lead Dashboard. Null when nobody owns the lead. */
export function firstCallInfo(lead: any, oh: OfficeHours | null, now = new Date()): FirstCallInfo | null {
  if (!lead?.assignedTo) return null;
  const assignedRaw = lead.assignment?.assignedAt || lead.createdAt;
  if (!assignedRaw) return null;
  const assignedAt = new Date(assignedRaw);
  const from = clockStart(assignedAt, oh);
  const calledAt = ownerFirstCallAt(lead);
  if (calledAt) {
    const m = minutes(calledAt.getTime() - from.getTime());
    return { assignedAt, calledAt, minutes: m, waitingMin: null, clockStartsAt: null, level: level(m) };
  }
  const waiting = from > now ? 0 : minutes(now.getTime() - from.getTime());
  return { assignedAt, calledAt: null, minutes: null, waitingMin: waiting, clockStartsAt: from > now ? from : null, level: level(waiting) };
}

export interface OwnerPeriod {
  userId: string | null; name: string; current: boolean;
  assignedAt: Date | null; until: Date | null; firstCallAt: Date | null; minutes: number | null; reason?: string;
}

/** Every owner the lead has had, newest first, with their own first call — the lead page's "Owners". */
export function ownerPeriods(lead: any, names: Map<string, string>, oh: OfficeHours | null): OwnerPeriod[] {
  const nameOf = (id: any) => (id ? names.get(String(id?._id || id)) || 'Former staff member' : 'Nobody');
  const mins = (from: any, call: any) => (from && call ? minutes(new Date(call).getTime() - clockStart(new Date(from), oh).getTime()) : null);
  const out: OwnerPeriod[] = [];
  if (lead.assignedTo) {
    const assignedAt = lead.assignment?.assignedAt || lead.createdAt || null;
    out.push({
      userId: String(lead.assignedTo?._id || lead.assignedTo), name: nameOf(lead.assignedTo), current: true,
      assignedAt, until: null, firstCallAt: ownerFirstCallAt(lead), minutes: mins(assignedAt, ownerFirstCallAt(lead)),
    });
  }
  const past = [...(lead.assignment?.previousAssignees || [])].sort((a: any, b: any) => new Date(b.to || 0).getTime() - new Date(a.to || 0).getTime());
  for (const p of past) {
    out.push({
      userId: p.userId ? String(p.userId?._id || p.userId) : null, name: nameOf(p.userId), current: false,
      assignedAt: p.from || null, until: p.to || null, firstCallAt: p.firstCallAt || null, minutes: mins(p.from, p.firstCallAt), reason: p.reason,
    });
  }
  return out;
}

/**
 * From the history alone: each owner's first call in their own period (for the backfill script and
 * for leads saved before this existed). Returns the current owner's first call and one per past period.
 */
export function firstCallsFromHistory(lead: any): { current: Date | null; past: (Date | null)[] } {
  const calls = (lead.activities || []).filter(isOwnerCallActivity)
    .map((a: any) => ({ by: String(a.createdBy || ''), at: new Date(a.metadata?.startedAt || a.createdAt) }))
    .sort((x: any, y: any) => x.at.getTime() - y.at.getTime());
  const firstBy = (user: any, from: any, to: any) => {
    if (!user) return null;
    const u = String(user); const f = from ? new Date(from).getTime() : -Infinity; const t = to ? new Date(to).getTime() : Infinity;
    return calls.find((c: any) => c.by === u && c.at.getTime() >= f && c.at.getTime() <= t)?.at || null;
  };
  return {
    current: lead.assignedTo ? firstBy(lead.assignedTo, lead.assignment?.assignedAt || lead.createdAt, null) : null,
    past: (lead.assignment?.previousAssignees || []).map((p: any) => firstBy(p.userId, p.from, p.to)),
  };
}
