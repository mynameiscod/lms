import mongoose from 'mongoose';
import { WorkflowRun, WorkflowSettings } from '../../models/Workflow';
import WhatsAppThread from '../../models/WhatsAppThread';
import AutomationSend from '../../models/AutomationSend';
import { normalizeTo } from '../assessmentOtpService';

/**
 * Conversation control (2026-12-05): one automated responder per WhatsApp chat.
 *
 * Before a workflow sends an automatic message, gate() checks, for "conversation" workflows (a new
 * lead's welcome, replies to their messages, workflows run from those):
 *   - automation is not paused for the institute, and not stopped for this chat
 *   - no counsellor has taken the chat over (unless the workflow is set to run anyway)
 *   - the enquiry is under its message limit (all workflows together), and the run under its own
 *   - no other live conversation run owns the chat — the first one to send owns it until it ends
 * and then claims the chat and reserves a send key (run + send number, unique), so a run retried
 * after a crash never sends the same message twice. Reminder-type workflows (demo reminders, stage
 * sequences) are not counted and never blocked by the owner.
 *
 * Switched off (the default) everything works as before this existed.
 */

export interface ControlSettings { enabled: boolean; paused: boolean; maxPerEnquiry: number; enquiryResetDays: number }
export const DEFAULT_CONTROL: ControlSettings = { enabled: false, paused: false, maxPerEnquiry: 8, enquiryResetDays: 7 };
const DAY = 24 * 3600 * 1000;
const oid = (id: any) => new mongoose.Types.ObjectId(String(id));

const cache = new Map<string, { at: number; v: ControlSettings }>();
export async function controlFor(tenantId: string): Promise<ControlSettings> {
  const c = cache.get(tenantId);
  if (c && Date.now() - c.at < 15_000) return c.v;
  const s: any = mongoose.isValidObjectId(tenantId) ? await WorkflowSettings.findOne({ tenantId: oid(tenantId) }).select('control').lean() : null;
  const v: ControlSettings = { ...DEFAULT_CONTROL, ...(s?.control || {}) };
  cache.set(tenantId, { at: Date.now(), v });
  return v;
}
export const forgetControl = (tenantId: string) => cache.delete(tenantId);

/** Workflows that talk with the person (and so own the chat while they run). */
export const CONVERSATION_TRIGGERS = ['lead_created', 'message_received', 'manual'];
export const isConversation = (triggerType?: string) => CONVERSATION_TRIGGERS.includes(String(triggerType || ''));

export interface GateInput {
  tenantId: string;
  phone: string;
  runId: any;
  stepId?: string;
  workflowId: any;
  workflowName: string;
  triggerType: string;
  /** "Also runs when a person on our side has taken over the chat". */
  runWhenHumanTakenOver?: boolean;
  /** Workflow setting: at most this many from this run (0 = no limit). */
  maxPerRun?: number;
  /** Messages this run has sent so far. */
  runSent: number;
  /** The closing "a counsellor will call you" message: allowed past the limit (still not to a human-held chat). */
  final?: boolean;
}
export type GateResult =
  | { ok: true; key: string | null }
  | { ok: false; reason: string; duplicate?: boolean; limitReached?: boolean };

/**
 * Does this run hold the conversation right now? While it sends, or while it waits for their answer
 * (or for a workflow it started). Not while it waits on a timer (a follow-up days later must not
 * silence the other bots meanwhile), and not a list merely kept open.
 */
const isLive = async (runId: any) => !!runId && !!(await WorkflowRun.exists({
  _id: runId,
  // A welcome waiting for a tap on its template's button does not hold it either: the bot answers meanwhile.
  $or: [{ status: 'running' }, { status: 'waiting', waitingFor: { $in: ['reply', 'child'] }, phase: { $ne: 'menu', $not: /^reply:/ } }],
}));

export async function gate(g: GateInput): Promise<GateResult> {
  const control = await controlFor(g.tenantId);
  if (!control.enabled) return { ok: true, key: null };
  if (control.paused) return { ok: false, reason: 'all automatic messages are paused (Workflows → Conversations)' };
  const conversation = isConversation(g.triggerType);
  const phone = normalizeTo(g.phone);
  const q = { tenantId: oid(g.tenantId), phone };

  if (conversation) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const t: any = await WhatsAppThread.findOneAndUpdate(q, { $setOnInsert: { botPaused: false } }, { upsert: true, new: true }).select('botPaused automation').lean();
      const a = t?.automation || {};
      if (t?.botPaused && !g.runWhenHumanTakenOver) return { ok: false, reason: 'a counsellor has taken over this chat' };
      // The closing message may follow a stop for the limit; any other stop holds everything.
      const limitStop = a.stoppedAt && /^reached /.test(String(a.stoppedReason || ''));
      if (a.stoppedAt && !(g.final && limitStop)) return { ok: false, reason: `automation is stopped for this chat (${a.stoppedReason || 'stopped'}) — a person can resume it` };
      // A new enquiry after a quiet spell starts its count again.
      const fresh = !a.lastSentAt || Date.now() - new Date(a.lastSentAt).getTime() > control.enquiryResetDays * DAY;
      const sent = fresh ? 0 : Number(a.sent || 0);
      if (!g.final && sent >= control.maxPerEnquiry) {
        await WhatsAppThread.updateOne(q, { $set: { 'automation.stoppedAt': new Date(), 'automation.stoppedReason': `reached ${control.maxPerEnquiry} automatic messages` } });
        return { ok: false, limitReached: true, reason: `this enquiry has had its ${control.maxPerEnquiry} automatic messages — handed to a person` };
      }
      if (!g.final && g.maxPerRun && g.runSent >= g.maxPerRun) return { ok: false, reason: `this workflow may send ${g.maxPerRun} message${g.maxPerRun === 1 ? '' : 's'} per person` };
      const owner = a.runId ? String(a.runId) : '';
      if (!g.final && owner && owner !== String(g.runId) && await isLive(owner)) return { ok: false, reason: `"${a.workflowName || 'another workflow'}" is talking to them right now — held back so they never get two bots at once` };
      // Claim the chat (compare-and-set on the owner we saw, so two runs cannot both win).
      const claim = await WhatsAppThread.updateOne({ ...q, 'automation.runId': a.runId ?? null }, {
        $set: {
          'automation.runId': oid(g.runId), 'automation.workflowId': oid(g.workflowId), 'automation.workflowName': g.workflowName.slice(0, 120),
          ...(owner !== String(g.runId) ? { 'automation.since': new Date() } : {}),
          ...(fresh ? { 'automation.sent': 0, 'automation.enquiryAt': new Date() } : {}),
        },
      });
      if (claim.modifiedCount || claim.matchedCount) break;
      if (attempt === 2) return { ok: false, reason: 'another workflow claimed the chat at the same moment — held back' };
    }
  }

  // One send key per run and send number: a retried run finds its key and does not send again.
  const key = `${g.runId}:${g.runSent + 1}`;
  try {
    await AutomationSend.create({ key, tenantId: oid(g.tenantId), phone, runId: oid(g.runId), stepId: g.stepId });
  } catch (e: any) {
    if (e?.code === 11000) return { ok: false, duplicate: true, reason: 'already sent before a restart — not sent again' };
    throw e;
  }
  return { ok: true, key };
}

/** After the send: count it (or free the key so a later retry may send it). */
export async function afterSend(g: GateInput, key: string | null, ok: boolean): Promise<void> {
  if (!key) return;
  if (!ok) { await AutomationSend.deleteOne({ key }); return; }
  await AutomationSend.updateOne({ key }, { $set: { status: 'sent' } });
  await WorkflowRun.updateOne({ _id: g.runId }, { $inc: { 'vars.sent': 1 } });
  if (isConversation(g.triggerType)) {
    await WhatsAppThread.updateOne({ tenantId: oid(g.tenantId), phone: normalizeTo(g.phone) }, { $inc: { 'automation.sent': 1 }, $set: { 'automation.lastSentAt': new Date() } });
  }
}

/** A run ended: it no longer owns the chat. */
export async function releaseChat(runId: any): Promise<void> {
  await WhatsAppThread.updateMany({ 'automation.runId': oid(runId) }, { $set: { 'automation.runId': null } });
}

/** Is a workflow sending to this number at this moment? (Its incoming messages wait until it is done.) */
export async function busySending(tenantId: string, phone: string): Promise<boolean> {
  return !!(await WorkflowRun.exists({ tenantId: oid(tenantId), phone: normalizeTo(phone), status: 'running', lockedAt: { $gt: new Date(Date.now() - 2 * 60_000) } }));
}

/** Is automation stopped or paused for this chat (so nothing should start answering it)? */
export async function chatClosed(tenantId: string, phone: string): Promise<string | null> {
  const control = await controlFor(tenantId);
  if (!control.enabled) return null;
  if (control.paused) return 'paused';
  const t: any = await WhatsAppThread.findOne({ tenantId: oid(tenantId), phone: normalizeTo(phone) }).select('automation.stoppedAt').lean();
  return t?.automation?.stoppedAt ? 'stopped' : null;
}

/* ── The chat's owner, for people ─────────────────────────────────────────── */
export type OwnerState = 'OPTED_OUT' | 'HUMAN_COUNSELLOR' | 'BOT_PAUSED' | 'BOT_STOPPED' | 'WORKFLOW' | 'FREE';
export async function ownerOf(thread: any, control: ControlSettings): Promise<{ state: OwnerState; workflowName?: string }> {
  const a = thread?.automation || {};
  if (thread?.automationOptOutAt) return { state: 'OPTED_OUT' };
  if (thread?.botPaused) return { state: 'HUMAN_COUNSELLOR' };
  if (control.paused) return { state: 'BOT_PAUSED' };
  if (a.stoppedAt) return { state: 'BOT_STOPPED' };
  if (a.runId && await isLive(a.runId)) return { state: 'WORKFLOW', workflowName: a.workflowName };
  return { state: 'FREE' };
}

/** A person resumes automation for a chat: counsellor hold, stop and the count are cleared. */
export async function resumeChat(tenantId: string, phone: string): Promise<void> {
  await WhatsAppThread.updateOne({ tenantId: oid(tenantId), phone: normalizeTo(phone) }, {
    $set: { botPaused: false, 'automation.stoppedAt': null, 'automation.stoppedReason': '', 'automation.sent': 0, 'automation.enquiryAt': new Date(), 'automation.runId': null },
  });
}

/** A test run starts fresh for its lead: the count and any stop from earlier tests are cleared. */
export async function resetForTest(tenantId: string, phone: string): Promise<void> {
  if (!phone) return;
  await WhatsAppThread.updateOne({ tenantId: oid(tenantId), phone: normalizeTo(phone) }, {
    $set: { 'automation.stoppedAt': null, 'automation.stoppedReason': '', 'automation.sent': 0, 'automation.runId': null },
  });
}
