/**
 * Follow-up ladder (owner decision 2026-12-09): automatic follow-ups for unanswered calls.
 *
 *   No answer (Call not answered / Busy / Not connected — the sub-stages picked in settings):
 *     the lead moves one step down the ladder and the next follow-up is set for that step —
 *     today +3 h → tomorrow morning → +3 h → +3 days → +7 days → +21 days (editable). After the last
 *     step, the next no-answer moves the lead to Lost › "Tried multiple times" with the set reason.
 *   Call back requested: the lead answered, so the count starts again; the counsellor picks the
 *     time (next morning is offered, and used if they leave it empty).
 *   Anything else (answered, another stage): the ladder stops and its pending follow-up is closed.
 *
 * Times never fall outside office hours (Workflows → Office hours, else Mon–Sat 9:30–6:30 IST): a
 * "+3 h" that lands at 8 pm becomes the next opening. A date the counsellor picks always wins, and
 * still counts as an attempt. Called by changeStage() for every person-made move (never for the
 * ladder's own move to Lost).
 */
import mongoose from 'mongoose';
import Lead from '../models/Lead';
import LeadStage from '../models/LeadStage';
import LeadSubStage from '../models/LeadSubStage';
import FollowUpReminder, { REAL_FOLLOW_UP } from '../models/FollowUpReminder';
import LeadFollowUpLadder, { ILadderStep, DEFAULT_LADDER_STEPS, DEFAULT_LOST_REASON } from '../models/LeadFollowUpLadder';
import { OPEN_FOLLOW_UP_STATUSES } from './leadFollowUpService';
import { savedOfficeHours } from './workflow/officeHoursStore';
import { OfficeHours, DEFAULT_OFFICE_HOURS, nextOpening, localParts, zonedTimeToUtc, isOpen, describeOpening } from './workflow/officeHours';
import { milestoneFromLegacy } from '../config/leadMilestones';

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const H = 3600_000;
export const LADDER_KEY = 'ladder:';

export interface Ladder {
  enabled: boolean;
  noAnswer: string[];
  callback: string[];
  steps: ILadderStep[];
  lostStageId: string | null;
  lostSubStageId: string | null;
  lostReason: string;
}

const cache = new Map<string, { at: number; v: Ladder }>();
export const forgetLadder = (tenantId?: string) => { if (tenantId) cache.delete(String(tenantId)); else cache.clear(); };

export async function getLadder(tenantId: string): Promise<Ladder> {
  const hit = cache.get(String(tenantId));
  if (hit && Date.now() - hit.at < 30_000) return hit.v;
  const d: any = await LeadFollowUpLadder.findOne({ tenantId: oid(tenantId) }).lean();
  const v: Ladder = {
    enabled: !!d?.enabled,
    noAnswer: (d?.noAnswerSubStageIds || []).map(String),
    callback: (d?.callbackSubStageIds || []).map(String),
    steps: d?.steps?.length ? d.steps.map((s: any) => ({ kind: s.kind, value: Number(s.value) || 0 })) : DEFAULT_LADDER_STEPS,
    lostStageId: d?.lostStageId ? String(d.lostStageId) : null,
    lostSubStageId: d?.lostSubStageId ? String(d.lostSubStageId) : null,
    lostReason: d?.lostReason || DEFAULT_LOST_REASON,
  };
  cache.set(String(tenantId), { at: Date.now(), v });
  return v;
}

/* ── When ──────────────────────────────────────────────────────────────────────────────────── */

async function officeHoursOf(tenantId: string): Promise<OfficeHours> {
  return (await savedOfficeHours(tenantId)) || DEFAULT_OFFICE_HOURS;
}

/** Inside office hours: `t` if open, else the next opening. */
const inHours = (t: Date, oh: OfficeHours) => (isOpen(t, oh) ? t : nextOpening(t, oh) || t);

/** Tomorrow's opening (or the first working day after today), in the institute's timezone. */
function nextMorning(from: Date, oh: OfficeHours): Date {
  const p = localParts(from, oh.timezone);
  const startOfTomorrow = zonedTimeToUtc(p.y, p.m, p.d + 1, 0, 0, oh.timezone);
  return nextOpening(startOfTomorrow, { ...oh, enabled: true }) || new Date(startOfTomorrow.getTime() + 9.5 * H);
}

/** When the follow-up for this step falls. */
export function stepTime(step: ILadderStep, from: Date, oh: OfficeHours): Date {
  if (step.kind === 'next_morning') return nextMorning(from, oh);
  const ms = step.kind === 'hours' ? step.value * H : step.value * 24 * H;
  return inHours(new Date(from.getTime() + ms), { ...oh, enabled: true });
}

export function stepLabel(step: ILadderStep): string {
  if (step.kind === 'next_morning') return 'next morning';
  const n = step.value;
  return step.kind === 'hours' ? `+${n} hour${n === 1 ? '' : 's'}` : `+${n} day${n === 1 ? '' : 's'}`;
}

/* ── What a move means ─────────────────────────────────────────────────────────────────────── */

export type LadderPlan =
  | { kind: 'none' }
  | { kind: 'no_answer'; attempt: number; of: number; at: Date; step: ILadderStep; shifted: boolean }
  | { kind: 'lost'; attempt: number; of: number }
  | { kind: 'callback'; at: Date };

/** What moving this lead to `subStageId` would do now — used by the move itself and by the dialog's preview. */
export async function planFor(tenantId: string, lead: { noAnswer?: { count?: number } } | null, subStageId: string | null | undefined, now = new Date()): Promise<LadderPlan> {
  const ladder = await getLadder(tenantId);
  if (!ladder.enabled || !subStageId) return { kind: 'none' };
  const sub = String(subStageId);
  const oh = await officeHoursOf(tenantId);
  if (ladder.callback.includes(sub)) return { kind: 'callback', at: nextMorning(now, oh) };
  if (!ladder.noAnswer.includes(sub)) return { kind: 'none' };
  const attempt = (Number(lead?.noAnswer?.count) || 0) + 1;
  const of = ladder.steps.length;
  if (attempt > of) return ladder.lostStageId ? { kind: 'lost', attempt, of } : { kind: 'none' };
  const step = ladder.steps[attempt - 1];
  const at = stepTime(step, now, oh);
  // "+3 hours" that fell after closing (or on a holiday) and moved to the next opening.
  const raw = step.kind === 'next_morning' ? at.getTime() : now.getTime() + step.value * (step.kind === 'hours' ? H : 24 * H);
  return { kind: 'no_answer', attempt, of, at, step, shifted: at.getTime() - raw > 60_000 };
}

/** Whether moving to this sub-stage counts as a ladder attempt (so picking "Call not answered" again is not "no change"). */
export async function isAttemptSubStage(tenantId: string, subStageId: any): Promise<boolean> {
  if (!subStageId) return false;
  const l = await getLadder(tenantId);
  return l.enabled && l.noAnswer.includes(String(subStageId));
}

/** The ladder's open follow-up tasks for a lead are closed (the lead answered or moved on). */
async function closeLadderTasks(tenantId: string, leadId: any, note: string) {
  const open: any[] = await FollowUpReminder.find(
    { tenantId: oid(tenantId), leadId: oid(leadId), automationKey: { $regex: `^${LADDER_KEY}` }, status: { $in: OPEN_FOLLOW_UP_STATUSES } },
  ).select('_id scheduledAt').lean();
  if (!open.length) return;
  await FollowUpReminder.updateMany({ _id: { $in: open.map((t) => t._id) } }, { $set: { status: 'cancelled', notes: note } });
  await dropLadderDate(tenantId, leadId, open.map((t) => t.scheduledAt));
}

/**
 * The ladder saved its next call on the lead too (lead.nextFollowUp — the "Next follow-up" card).
 * When its task is closed, that date goes with it: the lead shows the counsellor's own open
 * follow-up if there is one, otherwise none. A date that is not the ladder's is left alone.
 * (Bug 2026-12-15: a lead moved to Lost after "No answer 3 of 6" still showed the 6:02 pm call.)
 */
export async function dropLadderDate(tenantId: string, leadId: any, ladderTimes: (Date | null | undefined)[]) {
  const lead: any = await Lead.findOne({ _id: oid(leadId), tenantId: oid(tenantId) }).select('nextFollowUp').lean();
  const cur = lead?.nextFollowUp ? new Date(lead.nextFollowUp).getTime() : null;
  if (cur === null || !ladderTimes.some((t) => t && Math.abs(new Date(t).getTime() - cur) < 1000)) return;
  const next: any = await FollowUpReminder.findOne({ tenantId: oid(tenantId), leadId: oid(leadId), status: { $in: OPEN_FOLLOW_UP_STATUSES }, ...REAL_FOLLOW_UP })
    .sort({ scheduledAt: 1 }).select('scheduledAt').lean();
  await Lead.updateOne({ _id: oid(leadId) }, { $set: { nextFollowUp: next?.scheduledAt || null } });
}

/** One open follow-up per lead: the ladder's task replaces older open ones. */
async function replaceOpenFollowUps(tenantId: string, leadId: any, keepId: any) {
  await FollowUpReminder.updateMany(
    { tenantId: oid(tenantId), leadId: oid(leadId), _id: { $ne: keepId }, status: { $in: OPEN_FOLLOW_UP_STATUSES } },
    { $set: { status: 'cancelled', notes: 'Replaced by a newer follow-up' } },
  );
}

/**
 * After a person moved a lead (changeStage). `counsellorPickedAt` = the follow-up date they typed
 * (changeStage has already made that task); otherwise the ladder makes one.
 */
export async function afterStageChange(input: {
  tenantId: string; leadId: any; subStageId: string | null; actorId: string; counsellorPickedAt: Date | null;
}): Promise<LadderPlan> {
  const { tenantId, leadId, actorId } = input;
  const ladder = await getLadder(tenantId);
  if (!ladder.enabled) return { kind: 'none' };
  const lead: any = await Lead.findOne({ _id: leadId, tenantId: oid(tenantId) }).select('noAnswer assignedTo assignment createdBy name').lean();
  if (!lead) return { kind: 'none' };
  const plan = await planFor(tenantId, lead, input.subStageId);
  const owner = lead.assignedTo || lead.assignment?.assignedTo || actorId;
  const now = new Date();
  const tz = (await officeHoursOf(tenantId)).timezone;

  if (plan.kind === 'none') {
    // Answered, or moved somewhere the ladder does not cover: stop it (a pending "call back" too).
    if ((lead.noAnswer?.count || 0) > 0) await Lead.updateOne({ _id: lead._id }, { $set: { 'noAnswer.count': 0 } });
    await closeLadderTasks(tenantId, lead._id, 'The lead was reached or moved on');
    return plan;
  }

  if (plan.kind === 'callback') {
    await Lead.updateOne({ _id: lead._id }, { $set: { 'noAnswer.count': 0 } });
    await closeLadderTasks(tenantId, lead._id, 'The lead asked for a call back');
    if (!input.counsellorPickedAt) {
      const t = await FollowUpReminder.create({
        tenantId: oid(tenantId), leadId: lead._id, assignedTo: owner, createdBy: actorId, type: 'call', status: 'scheduled', priority: 'medium',
        title: 'Call back (requested)', description: 'The lead asked to be called back. No time was picked, so the next morning was set.', scheduledAt: plan.at,
        automationKey: `${LADDER_KEY}${lead._id}:callback:${now.getTime()}`,
      });
      await replaceOpenFollowUps(tenantId, lead._id, t._id);
      await Lead.updateOne({ _id: lead._id }, { $set: { nextFollowUp: plan.at } });
    }
    return plan;
  }

  if (plan.kind === 'lost') {
    // The last step was not answered either: Lost › "Tried multiple times", by the automation.
    await closeLadderTasks(tenantId, lead._id, 'Moved to Lost after too many unanswered calls');
    const { changeStage } = await import('./leadLifecycleService');
    try {
      await changeStage({
        tenantId, leadId: String(lead._id), stageId: ladder.lostStageId!, subStageId: ladder.lostSubStageId, reasonText: ladder.lostReason,
        note: `Follow-up ladder: ${plan.attempt - 1} follow-ups were not answered. Moved to Lost automatically.`,
        actor: { id: String(owner), role: 'SYSTEM' }, source: 'automation',
      });
      await Lead.updateOne({ _id: lead._id }, { $set: { 'noAnswer.count': plan.attempt, 'noAnswer.of': plan.of, 'noAnswer.lastAt': now } });
    } catch (e: any) {
      console.error('[follow-up-ladder] could not move to Lost:', e?.message);
    }
    return plan;
  }

  // No answer: one step down.
  const at = input.counsellorPickedAt || plan.at;
  await Lead.updateOne({ _id: lead._id }, { $set: { 'noAnswer.count': plan.attempt, 'noAnswer.of': plan.of, 'noAnswer.lastAt': now, nextFollowUp: at } });
  const label = `No answer: attempt ${plan.attempt} of ${plan.of}`;
  if (!input.counsellorPickedAt) {
    const t = await FollowUpReminder.create({
      tenantId: oid(tenantId), leadId: lead._id, assignedTo: owner, createdBy: actorId, type: 'call', status: 'scheduled',
      priority: plan.attempt >= plan.of ? 'high' : 'medium',
      title: `Call again (${label.toLowerCase()})`,
      description: plan.attempt >= plan.of ? 'Last try: if this call is not answered either, the lead moves to Lost automatically.' : `Set automatically (${stepLabel(plan.step)}).`,
      scheduledAt: at, automationKey: `${LADDER_KEY}${lead._id}:${plan.attempt}:${now.getTime()}`,
    });
    await replaceOpenFollowUps(tenantId, lead._id, t._id);
  }
  await Lead.updateOne({ _id: lead._id }, { $push: { activities: {
    type: 'note', createdBy: oid(actorId), createdAt: now,
    description: `${label}. Next call ${describeOpening(at, now, tz)}${input.counsellorPickedAt ? ' (time picked by the counsellor)' : ' (set automatically)'}.`,
    metadata: { ladder: true, attempt: plan.attempt, of: plan.of },
  } } });
  return { ...plan, at };
}

/* ── Settings ──────────────────────────────────────────────────────────────────────────────── */

export class LadderError extends Error { constructor(message: string, public status = 400) { super(message); } }

/** Sub-stages to choose from, and the lost stage + "Tried multiple times" suggested when none is saved. */
export async function settingsView(tenantId: string) {
  const tid = oid(tenantId);
  const ladder = await getLadder(tenantId);
  const stages: any[] = await LeadStage.find({ tenantId: tid, isActive: { $ne: false } }).select('name order isLostStage category milestone').sort({ order: 1 }).lean();
  const subs: any[] = await LeadSubStage.find({ tenantId: tid, isActive: true }).select('name stageId order').sort({ order: 1 }).lean();
  const lostStages = stages.filter((s) => milestoneFromLegacy(s) === 'lost');
  let { lostStageId, lostSubStageId } = ladder;
  if (!lostStageId && lostStages.length) {
    lostStageId = String(lostStages[0]._id);
    const tried = subs.find((x) => String(x.stageId) === lostStageId && /tried\s*multiple/i.test(x.name));
    lostSubStageId = tried ? String(tried._id) : null;
  }
  return {
    ...ladder, lostStageId, lostSubStageId,
    stages: stages.map((s) => ({ _id: String(s._id), name: s.name, lost: milestoneFromLegacy(s) === 'lost', subStages: subs.filter((x) => String(x.stageId) === String(s._id)).map((x) => ({ _id: String(x._id), name: x.name })) })),
  };
}

export async function saveSettings(tenantId: string, userId: string, b: any) {
  const tid = oid(tenantId);
  const subIds = new Set((await LeadSubStage.find({ tenantId: tid }).select('_id').lean()).map((x: any) => String(x._id)));
  const pick = (a: any) => [...new Set((Array.isArray(a) ? a : []).map(String))].filter((x) => subIds.has(x));
  const noAnswer = pick(b?.noAnswer);
  const callback = pick(b?.callback).filter((x) => !noAnswer.includes(x));
  const steps: ILadderStep[] = (Array.isArray(b?.steps) ? b.steps : []).slice(0, 12).map((s: any) => {
    const kind = ['hours', 'next_morning', 'days'].includes(s?.kind) ? s.kind : 'hours';
    const max = kind === 'hours' ? 72 : 180;
    const value = kind === 'next_morning' ? 0 : Math.min(max, Math.max(1, Math.round(Number(s?.value) || 1)));
    return { kind, value };
  });
  const enabled = !!b?.enabled;
  if (enabled && !noAnswer.length) throw new LadderError('Pick at least one "no answer" sub-stage.');
  if (enabled && !steps.length) throw new LadderError('Add at least one step.');
  let lostStageId: string | null = null; let lostSubStageId: string | null = null;
  if (b?.lostStageId) {
    const st: any = await LeadStage.findOne({ _id: b.lostStageId, tenantId: tid }).lean();
    if (!st || milestoneFromLegacy(st) !== 'lost') throw new LadderError('Pick a lost stage to move leads to.');
    lostStageId = String(st._id);
    if (b?.lostSubStageId) {
      const ss: any = await LeadSubStage.findOne({ _id: b.lostSubStageId, tenantId: tid, stageId: st._id }).lean();
      if (!ss) throw new LadderError('That sub-stage is not part of the lost stage.');
      lostSubStageId = String(ss._id);
    }
  }
  const lostReason = String(b?.lostReason ?? DEFAULT_LOST_REASON).trim().slice(0, 300) || DEFAULT_LOST_REASON;
  await LeadFollowUpLadder.updateOne({ tenantId: tid }, { $set: {
    enabled, noAnswerSubStageIds: noAnswer.map(oid), callbackSubStageIds: callback.map(oid), steps,
    lostStageId: lostStageId ? oid(lostStageId) : null, lostSubStageId: lostSubStageId ? oid(lostSubStageId) : null, lostReason, updatedBy: oid(userId),
  } }, { upsert: true });
  forgetLadder(tenantId);
  return settingsView(tenantId);
}
