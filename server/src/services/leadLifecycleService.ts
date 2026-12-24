/**
 * The ONE way a lead changes stage.
 *
 * Every path — the stage control on the lead page, list and Kanban, bulk move, manager
 * approval, the edit form, quick update, convert-to-student, re-engage — calls changeStage().
 * It validates against the institute's configured pipeline (stage → sub-stage → reason),
 * applies the lost-stage approval gate, records history and the first time each milestone
 * was reached, and runs the stage side effects (Google Sheet push, WhatsApp drip).
 *
 * Rules (driven by configuration, never by stage names — except the legacy "Not Interested"
 * reason rule kept until institutes move to sub-stage reasons):
 *  - the stage must belong to the institute and be switched on;
 *  - a picked sub-stage must belong to the stage and be on; a picked reason to the sub-stage;
 *  - when the stage has sub-stages, a person moving a single lead must pick one (`strict`);
 *  - sub-stage "reason required" → a reason from its list; reason "ask for details" → text;
 *  - stage "always ask for a reason" (or legacy "Not Interested") → a picked or typed reason;
 *  - stage / sub-stage "note required" → note; sub-stage "follow-up required" → a date (strict);
 *  - current stage's allowedNextStages (when set) and target allowedRoles (when set);
 *  - a lost stage moved by a person (one lead, bulk, edit form) needs a contact attempt on the lead
 *    first (services/leadComebackService.lostContactCheck, 2026-12-11); admins may override.
 */
import mongoose from 'mongoose';
import Lead from '../models/Lead';
import LeadStage from '../models/LeadStage';
import LeadSubStage from '../models/LeadSubStage';
import LeadReason from '../models/LeadReason';
import FollowUpReminder from '../models/FollowUpReminder';
import { closeOpenFollowUps, REPLACED_NOTE, LOST_NOTE } from './leadFollowUpService';
import QualificationQuestionConfig from '../models/QualificationQuestionConfig';
import { recordStageTransition } from '../controllers/leadStageHistoryController';
import { pushLeadStageChange } from './googleSheetSyncService';
import { scheduleDripOnStageEntry } from './whatsAppDripService';
import { milestoneFromLegacy, LeadMilestone } from '../config/leadMilestones';
import { enqueueMilestoneEvents } from './metaCrmEventService';
import { planFor as ladderPlanFor, afterStageChange as ladderAfterStageChange } from './leadFollowUpLadderService';
import { lostContactCheck } from './leadComebackService';
import { sendsSeatEmail, cleanSeatDetails, sendSeatConfirmation, seatRef, SeatDetails, SeatSendOutcome } from './seatConfirmationService';

export type StageChangeSource = 'manual' | 'bulk' | 'approval' | 'outpero' | 'automation' | 'convert' | 'reopen' | 'edit';

export interface StageChangeInput {
  tenantId: string;
  leadId: string;
  stageId: string;
  subStageId?: string | null;
  reasonId?: string | null;
  /** Typed reason text (legacy "Not Interested" box, or a stage-level reason with no list). */
  reasonText?: string | null;
  reasonDetail?: string | null;
  note?: string | null;
  nextFollowUp?: string | Date | null;
  actor: { id: string; role: string };
  source: StageChangeSource;
  /** Extra filter (lead scope for counsellors). */
  scope?: Record<string, any>;
  /** An admin closes a lead as Lost though no call or message is logged on it (written on the lead). */
  overrideNoContact?: boolean;
  /** Seat Reserved › "Reservation paid": student's email, amount paid and course, for the confirmation email. */
  seatDetails?: { email?: string; amountPaid?: number | string; course?: string } | null;
}

export interface StageChangeResult {
  status: 'moved' | 'pending_approval' | 'unchanged';
  lead: any;
  fromStageName: string;
  toStageName: string;
  /** The seat reservation confirmation email, when this move sent one. */
  seatEmail?: SeatSendOutcome;
}

export class LifecycleError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

const ADMIN_ROLES = ['TENANT_ADMIN', 'SUPER_ADMIN'];
const MILESTONE_FIELD: Partial<Record<LeadMilestone, string>> = {
  contacting: 'contactingAt', connected: 'connectedAt', qualified: 'qualifiedAt', demo: 'demoAt',
  seat_reserved: 'seatReservedAt', enrolled: 'enrolledAt', nurture: 'nurtureAt', lost: 'lostAt',
};
/** Active-funnel order: reaching a later milestone also stamps the earlier ones it implies. */
const FUNNEL: LeadMilestone[] = ['contacting', 'connected', 'qualified', 'demo', 'seat_reserved', 'enrolled'];

const isOid = (v: any) => !!v && mongoose.Types.ObjectId.isValid(String(v));
const clean = (v: any, max = 1000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
/** Quotes would break the `Stage changed from "A" to "B"` text the lead page parses. */
const noQuotes = (s: string) => s.replace(/"/g, "'");

/** Stamp the first time each milestone was reached, plus the funnel steps a jump implies. */
export function milestoneStamps(existing: Record<string, any> | undefined, milestone: LeadMilestone, at: Date): Record<string, Date> {
  const set: Record<string, Date> = {};
  const has = (f: string) => !!existing?.[f];
  const idx = FUNNEL.indexOf(milestone);
  const implied = idx >= 0 ? FUNNEL.slice(0, idx + 1) : [milestone];
  for (const m of implied) {
    const f = MILESTONE_FIELD[m];
    if (f && !has(f)) set[`milestones.${f}`] = at;
  }
  return set;
}

/**
 * Write ONLY what this stage change modified, as one atomic update.
 *
 * `lead.save()` re-validates the whole document, so a lead carrying old, unrelated bad data
 * (e.g. a meeting activity saved without `description` by the old createMeeting bug, or an
 * enum value from an import) could not be moved at all — bulk moves reported those leads as
 * "could not be moved". Here the fields we changed are validated, and the activities we add
 * are built by this service, so old entries elsewhere on the lead no longer block a move.
 */
async function persistChanges(lead: any): Promise<void> {
  const paths = (lead.modifiedPaths() as string[]).filter(p => p !== 'activities' && !p.startsWith('activities.'));
  if (paths.length) await lead.validate(paths);
  const delta = lead.getChanges();
  if (delta && Object.keys(delta).length) {
    await Lead.updateOne({ _id: lead._id, tenantId: lead.tenantId }, delta);
  }
}

export async function changeStage(input: StageChangeInput): Promise<StageChangeResult> {
  const { tenantId, actor, source } = input;
  const strict = source === 'manual';
  const tid = new mongoose.Types.ObjectId(tenantId);

  if (!isOid(input.stageId)) throw new LifecycleError(400, 'stageId is required');
  const stage: any = await LeadStage.findOne({ _id: input.stageId, tenantId: tid }).lean();
  if (!stage) throw new LifecycleError(404, 'Stage not found');
  if (stage.isActive === false && source !== 'approval') throw new LifecycleError(400, `"${stage.name}" is switched off`);

  const lead: any = await Lead.findOne({ _id: input.leadId, tenantId: tid, ...(input.scope || {}) });
  if (!lead) throw new LifecycleError(404, 'Lead not found');

  const fromStageId = lead.stageId ? String(lead.stageId) : null;
  const fromStage: any = fromStageId ? await LeadStage.findOne({ _id: fromStageId, tenantId: tid }).lean() : null;
  const sameStage = fromStageId === String(stage._id);
  const fromSubStageId = lead.subStageId ? String(lead.subStageId) : '';

  // ── sub-stage ──
  const subStages: any[] = await LeadSubStage.find({ tenantId: tid, stageId: stage._id, isActive: true }).sort({ order: 1 }).lean();
  let sub: any = null;
  if (input.subStageId) {
    if (!isOid(input.subStageId)) throw new LifecycleError(400, 'Invalid sub-stage');
    sub = await LeadSubStage.findOne({ _id: input.subStageId, tenantId: tid, stageId: stage._id }).lean();
    if (!sub) throw new LifecycleError(400, `That sub-stage is not part of "${stage.name}"`);
    if (sub.isActive === false && source !== 'approval') throw new LifecycleError(400, `"${sub.name}" is switched off`);
  } else if (strict && subStages.length) {
    throw new LifecycleError(400, `Pick a sub-stage of "${stage.name}"`, 'SUB_STAGE_REQUIRED');
  }

  // ── reason ──
  let reason: any = null;
  if (input.reasonId) {
    if (!sub) throw new LifecycleError(400, 'Pick a sub-stage before a reason');
    if (!isOid(input.reasonId)) throw new LifecycleError(400, 'Invalid reason');
    reason = await LeadReason.findOne({ _id: input.reasonId, tenantId: tid, subStageId: sub._id }).lean();
    if (!reason) throw new LifecycleError(400, `That reason is not part of "${sub.name}"`);
    if (reason.isActive === false && source !== 'approval') throw new LifecycleError(400, `"${reason.name}" is switched off`);
  }
  const reasonText = clean(input.reasonText, 500);
  const reasonDetail = clean(input.reasonDetail);
  const note = clean(input.note, 2000);
  const skipsRules = source === 'convert' || source === 'outpero' || source === 'automation' || source === 'reopen';

  // A Lost stage always needs a reason (owner decision 2026-12-24: the lost reason feeds the ad
  // tools and the reports, and 17 leads in a month were marked Lost with none).
  const lostTarget = !!stage.isLostStage || stage.category === 'lost' || stage.milestone === 'lost';
  if (!skipsRules) {
    if (sub && (sub.requiresReason || lostTarget) && !reason) {
      // A sub-stage can require a reason before anyone has added reasons to its list —
      // then a typed reason is accepted instead of leaving people stuck.
      const hasList = await LeadReason.exists({ tenantId: tid, subStageId: sub._id, isActive: true });
      if (hasList) throw new LifecycleError(400, `Pick a reason for "${sub.name}"`, 'REASON_REQUIRED');
      if (!reasonText) throw new LifecycleError(400, `Type a reason for "${sub.name}"`, 'REASON_REQUIRED');
    }
    if (reason?.requiresDetail && !reasonDetail) throw new LifecycleError(400, `Add details for "${reason.name}"`, 'DETAIL_REQUIRED');
    const stageNeedsReason = !!stage.requiresReason || stage.name === 'Not Interested' || lostTarget;
    if (stageNeedsReason && !reason && !reasonText) throw new LifecycleError(400, `A reason is required when moving a lead to "${stage.name}"`, 'REASON_REQUIRED');
    if ((stage.requiresNote || sub?.requiresNote) && !note) throw new LifecycleError(400, 'A note is required here', 'NOTE_REQUIRED');
  }

  let followUpAt: Date | null = null;
  if (input.nextFollowUp) {
    followUpAt = new Date(input.nextFollowUp);
    if (Number.isNaN(followUpAt.getTime())) throw new LifecycleError(400, 'Invalid follow-up date');
  }
  // Follow-up ladder (2026-12-09): a "no answer" / "call back" sub-stage gets its follow-up set
  // automatically, so the date is not required there; a date the counsellor typed still wins.
  const ladderPlan = source === 'automation' ? { kind: 'none' as const } : await ladderPlanFor(tenantId, lead, sub?._id ? String(sub._id) : null);
  // A sub-stage that hands the lead to the System counsellor (e.g. "Looking for placements"):
  // nobody calls it again, so no follow-up is asked for and any date given is dropped.
  const toSystem = !!sub?.assignToSystem;
  if (toSystem) followUpAt = null;
  if (strict && !toSystem && sub?.requiresFollowUp && !followUpAt && ladderPlan.kind === 'none') throw new LifecycleError(400, `Set the next follow-up for "${sub.name}"`, 'FOLLOW_UP_REQUIRED');

  if (!skipsRules && !sameStage) {
    const allowedNext: string[] = (fromStage?.allowedNextStages || []).map(String);
    if (allowedNext.length && !allowedNext.includes(String(stage._id)) && !ADMIN_ROLES.includes(actor.role)) {
      throw new LifecycleError(400, `Leads cannot move from "${fromStage.name}" straight to "${stage.name}"`);
    }
    const roles: string[] = stage.allowedRoles || [];
    if (roles.length && !roles.includes(actor.role) && !ADMIN_ROLES.includes(actor.role)) {
      throw new LifecycleError(403, `Your role cannot move leads to "${stage.name}"`);
    }
  }

  // ── qualification checklist (first time into a "qualified" stage, by a person) ──
  let qualificationEvidence: { questionId: string; question: string; answer: any }[] | undefined;
  if (!sameStage && milestoneFromLegacy(stage) === 'qualified' && !lead.milestones?.qualifiedAt) {
    const cfg: any = await QualificationQuestionConfig.findOne({ tenantId: tid }).lean();
    const required = (cfg?.questions || []).filter((q: any) => q.enabled !== false && q.requiredForQualified);
    if (required.length) {
      const answers: any = lead.qualificationAnswers instanceof Map ? Object.fromEntries(lead.qualificationAnswers) : (lead.qualificationAnswers || {});
      const answerOf = (q: any) => { const a = answers[q.id]; return a && typeof a === 'object' && 'answer' in a ? a.answer : a; };
      const empty = (v: any) => v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length);
      const missing = required.filter((q: any) => empty(answerOf(q)));
      if (missing.length && (source === 'manual' || source === 'edit')) {
        throw new LifecycleError(400, `Answer the qualification checklist first: ${missing.map((q: any) => q.question).join('; ')}`, 'QUALIFICATION_REQUIRED');
      }
      qualificationEvidence = required.map((q: any) => ({ questionId: q.id, question: q.question, answer: answerOf(q) ?? null }));
    }
  }

  // Seat Reserved › "Reservation paid" sends the confirmation email once; the counsellor gives the
  // student's email, the amount paid and the course (owner decision 2026-12-18). A bulk move or the
  // edit form cannot give them per lead, so those must move such leads one at a time.
  let seat: SeatDetails | null = null;
  if (sendsSeatEmail(stage, sub, subStages.length > 0) && !lead.seatConfirmation?.sentAt && ['manual', 'bulk', 'edit'].includes(source)) {
    if (source !== 'manual') {
      throw new LifecycleError(400, `Move leads to "${sub?.name || stage.name}" one at a time from the lead page: the confirmation email needs each student's email and the amount paid.`, 'SEAT_DETAILS_REQUIRED');
    }
    try { seat = cleanSeatDetails(input.seatDetails); }
    catch (e: any) { throw new LifecycleError(400, e.message, 'SEAT_DETAILS_REQUIRED'); }
  }

  // Picking "Call not answered" again is another unanswered call, not "no change".
  const ladderAttempt = ladderPlan.kind === 'no_answer' || ladderPlan.kind === 'lost';
  if (!ladderAttempt && !seat && sameStage && String(lead.subStageId || '') === String(sub?._id || '') && String(lead.reasonId || '') === String(reason?._id || '') && !note && !followUpAt) {
    return { status: 'unchanged', lead, fromStageName: stage.name, toStageName: stage.name };
  }

  const shownReason = reason?.name || reasonText;

  // Moving a lead to a lost stage applies straight away — no manager approval (removed 2026-11-09).
  // But a person may not close a lead nobody has tried to reach (owner decision 2026-12-11).
  let noContactOverride = false;
  if (!sameStage && milestoneFromLegacy(stage) === 'lost' && (source === 'manual' || source === 'bulk' || source === 'edit')) {
    const check = await lostContactCheck(tenantId, lead, stage, sub);
    if (check.blocked) {
      const admin = ADMIN_ROLES.includes(actor.role);
      if (admin && input.overrideNoContact) noContactOverride = true;
      else {
        throw new LifecycleError(400, admin
          ? 'No call, WhatsApp or email is logged on this lead yet. Tick "Mark Lost anyway" to close it without contact.'
          : 'Call or message this lead before marking it Lost: no call, WhatsApp or email is logged on it yet.', 'CONTACT_REQUIRED');
      }
    }
  }

  // ── apply ──
  const now = new Date();
  const milestone = milestoneFromLegacy(stage);
  lead.stageId = stage._id;
  lead.subStageId = sub?._id || undefined;
  lead.reasonId = reason?._id || undefined;
  lead.reasonDetail = reasonDetail || undefined;
  lead.pendingApproval = undefined;
  if (!sameStage) lead.stageEnteredAt = now;
  if (shownReason) lead.notInterestedReason = [shownReason, reasonDetail].filter(Boolean).join(' — ');
  if (milestone === 'lost') { lead.lostAt = lead.lostAt || now; lead.lostReason = shownReason || lead.lostReason; lead.lostReasonDetail = reasonDetail || lead.lostReasonDetail; }
  if (fromStage && milestoneFromLegacy(fromStage) === 'lost' && milestone !== 'lost') {
    // Reopened: the old close stays in history, but the lead no longer reads as lost.
    lead.lostAt = undefined; lead.lostReason = undefined; lead.lostReasonDetail = undefined; lead.lostReasonCategory = undefined;
  }
  const stamped = milestoneStamps(lead.milestones?.toObject?.() || lead.milestones, milestone, now);
  for (const [path, at] of Object.entries(stamped)) lead.set(path, at);
  if (followUpAt) lead.nextFollowUp = followUpAt;
  // A lost lead has no next call: its date goes, and its open follow-ups are closed below
  // (bug 2026-12-17: a lead moved to Lost › "Tried multiple times" still showed "Follow-up overdue").
  const closesFollowUps = (milestone === 'lost' || toSystem) && !followUpAt;
  if (closesFollowUps) lead.nextFollowUp = null;
  // Nurture keeps the owner and remembers when to bring the lead back.
  if (milestone === 'nurture') { if (followUpAt) lead.set('nurture.reactivateAt', followUpAt); }
  else if (lead.nurture?.reactivateAt) lead.set('nurture.reactivateAt', undefined);

  const where = [sub?.name, shownReason, reasonDetail, noContactOverride ? 'closed without a contact attempt (admin override)' : ''].filter(Boolean).map(s => noQuotes(String(s))).join(' · ');
  const fromName = fromStage?.name || 'Unknown';
  lead.activities.push({
    type: 'status_change',
    // Keep this wording: LeadDetailV2 parses it to colour visited stages.
    description: sameStage
      ? `Sub-stage set in "${stage.name}"${where ? ` — ${where}` : ''}`
      : `Stage changed from "${fromName}" to "${stage.name}"${where ? ` — ${where}` : ''}`,
    createdBy: actor.id, createdAt: now,
    metadata: {
      from: fromName, to: stage.name, fromStageId, toStageId: String(stage._id),
      subStageId: sub?._id ? String(sub._id) : undefined, subStage: sub?.name,
      reasonId: reason?._id ? String(reason._id) : undefined, reason: shownReason || undefined, reasonDetail: reasonDetail || undefined,
      source, ...(noContactOverride ? { noContactOverride: true } : {}),
    },
  });
  if (note) lead.activities.push({ type: 'note', description: note, createdBy: actor.id, createdAt: now });

  if (seat) {
    lead.set('seatConfirmation', {
      email: seat.email, amountPaid: seat.amountPaid, course: seat.course, ref: seatRef(lead._id),
      enteredBy: actor.id, enteredAt: now, attempts: 0, error: null,
    });
    // The address the counsellor confirmed becomes the lead's email.
    if (String(lead.email || '').toLowerCase() !== seat.email) lead.email = seat.email;
  }

  if (toSystem) {
    const { systemCounsellorId } = await import('./systemCounsellorService');
    const systemId = await systemCounsellorId(tenantId);
    const prev = lead.assignedTo ? String(lead.assignedTo) : null;
    if (prev !== systemId) {
      if (prev) {
        lead.assignment = lead.assignment || {};
        lead.assignment.previousAssignees = lead.assignment.previousAssignees || [];
        lead.assignment.previousAssignees.push({
          userId: prev, from: lead.assignment.assignedAt || lead.createdAt, to: now,
          reason: `handed to System (${sub.name})`, firstCallAt: lead.assignment.firstCallAt || null,
        });
      }
      lead.assignedTo = new mongoose.Types.ObjectId(systemId);
      lead.set('assignment.assignedTo', lead.assignedTo);
      lead.set('assignment.assignedBy', actor.id);
      lead.set('assignment.assignedAt', now);
      lead.set('assignment.firstCallAt', null);
      lead.activities.push({
        type: 'assignment', createdBy: actor.id, createdAt: now,
        description: `Lead handed to the System counsellor ("${noQuotes(sub.name)}"). Open follow-ups closed.`,
        metadata: { from: prev, to: systemId, system: true },
      });
    }
  }

  await persistChanges(lead);
  // Meta CRM events for milestones reached for the first time (never blocks; off by default).
  enqueueMilestoneEvents(tenantId, lead, Object.keys(stamped), stage);

  if (closesFollowUps) {
    await closeOpenFollowUps(tid, lead._id, null, toSystem ? 'Closed: the lead was handed to the System counsellor' : LOST_NOTE)
      .catch(err => console.error('[lifecycle] closing follow-ups of a lost lead failed:', err?.message));
  }

  if (followUpAt) {
    const owner = lead.assignedTo || actor.id;
    await FollowUpReminder.create({
      tenantId: tid, leadId: lead._id, assignedTo: owner, createdBy: actor.id, type: 'call',
      title: `Follow up: ${sub?.name || stage.name}`, description: note || undefined, scheduledAt: followUpAt,
    })
      // One open follow-up per lead: this one replaces the older open ones.
      .then(created => closeOpenFollowUps(tid, lead._id, created._id, REPLACED_NOTE))
      .catch(err => console.error('[lifecycle] follow-up create failed:', err?.message));
  }

  if (source !== 'automation' && !toSystem) {
    await ladderAfterStageChange({ tenantId, leadId: lead._id, subStageId: sub?._id ? String(sub._id) : null, actorId: String(actor.id), counsellorPickedAt: followUpAt })
      .catch(err => console.error('[lifecycle] follow-up ladder failed:', err?.message));
  }

  if (!sameStage) {
    await recordStageTransition(
      lead._id, fromStageId ? new mongoose.Types.ObjectId(fromStageId) : null, stage._id, stage.name,
      new mongoose.Types.ObjectId(actor.id), tid,
      {
        source,
        ...(sub ? { subStageId: sub._id, subStageName: sub.name } : {}),
        ...(reason ? { reasonId: reason._id, reasonName: reason.name } : {}),
        ...(reasonDetail ? { reasonDetail } : {}),
        ...(note ? { note } : {}),
        ...(noContactOverride ? { noContactOverride: true } : {}),
        ...(qualificationEvidence ? { qualificationEvidence } : {}),
      },
    );
    pushLeadStageChange(tenantId, { _id: lead._id, name: lead.name, phone: lead.phone, email: lead.email, assignedTo: lead.assignedTo?.toString() }, fromName, stage.name)
      .catch(err => console.error('[lifecycle] pushLeadStageChange failed:', err));
    scheduleDripOnStageEntry(tenantId, String(lead._id), stage.name)
      .catch(err => console.error('[lifecycle] scheduleDripOnStageEntry failed:', err));
  }

  /*
   * Workflows: "Lead moves to a stage or sub-stage". Also fires when only the sub-stage changed
   * (Contacted → "Call not answered" again), so a workflow can send the CNA template after every
   * unanswered call. The engine starts workflows that picked only a stage on a real stage change
   * alone, so those behave exactly as before. A workflow's own change starts none (no loops).
   */
  const subChanged = String(fromSubStageId || '') !== String(sub?._id || '');
  if (source !== 'automation' && (!sameStage || subChanged)) {
    import('./workflow/engine')
      .then((m) => m.fire({ tenantId, type: 'stage_changed', leadId: lead._id, data: {
        stageId: String(stage._id), stageName: stage.name, fromStageId, stageChanged: !sameStage,
        subStageId: sub?._id ? String(sub._id) : '', subStageName: sub?.name || '', fromSubStageId: fromSubStageId ? String(fromSubStageId) : '',
      } }))
      .catch(err => console.error('[lifecycle] workflow trigger failed:', err?.message));
  }

  const seatEmail = seat ? await sendSeatConfirmation(tenantId, lead._id, String(actor.id)) : undefined;
  return { status: 'moved', lead, fromStageName: fromName, toStageName: stage.name, ...(seatEmail ? { seatEmail } : {}) };
}

/** The stage a converted lead moves to: first active "enrolled" stage, else the legacy "Converted". */
export async function enrolledStageFor(tenantId: string): Promise<any | null> {
  const tid = new mongoose.Types.ObjectId(tenantId);
  return (await LeadStage.findOne({ tenantId: tid, milestone: 'enrolled', isActive: true }).sort({ order: 1 }).lean())
    || (await LeadStage.findOne({ tenantId: tid, name: 'Converted' }).lean());
}

/** Outpero moves stages with its own atomic update; this records the milestones it reached. */
export async function stampMilestonesAfterExternalMove(tenantId: string, leadId: any, stage: any): Promise<void> {
  const lead: any = await Lead.findOne({ _id: leadId, tenantId }).select('milestones').lean();
  if (!lead) return;
  const set = milestoneStamps(lead.milestones, milestoneFromLegacy(stage), new Date());
  // The old sub-stage/reason belonged to the previous stage, so they are cleared.
  await Lead.updateOne({ _id: leadId, tenantId }, { $set: { ...set, stageEnteredAt: new Date() }, $unset: { subStageId: 1, reasonId: 1, reasonDetail: 1 } });
  if (Object.keys(set).length) {
    const fresh: any = await Lead.findOne({ _id: leadId, tenantId }).select('milestones metaSubmissionIds createdAt sourceDetails').lean();
    if (fresh) enqueueMilestoneEvents(String(tenantId), fresh, Object.keys(set), stage);
  }
}
