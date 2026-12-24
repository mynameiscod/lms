/**
 * leadBulkReassignService.ts — "Bulk reassign" on the Lead Dashboard (owner decision 2026-12-15).
 *
 * Old leads, or a counsellor's leads, are shared out between the counsellors picked, and may be
 * moved to a stage at the same time:
 *   - split: round robin (equal turns) or fewest open leads first
 *   - the lead's current owner never gets it back; gender preference when asked
 *   - daily lead limits and "available" do not apply: these are not today's new leads, and the
 *     run does not move the round robin's turn for new leads (it keeps its own count)
 *   - skipped: archived, asked not to be contacted, already enrolled
 *   - the old owner's open follow-up tasks move to the new owner; a lead with none gets a
 *     "call this lead" task for the new owner
 *   - the stage change goes through leadLifecycleService (the same rules as a bulk stage move)
 *   - every lead's before/after is kept on the run, so it can be undone within UNDO_DAYS
 *   - each counsellor gets one bell notice for the whole run
 * A run works in the background; the dialog reads its progress.
 */
import mongoose from 'mongoose';
import Lead from '../models/Lead';
import LeadStage from '../models/LeadStage';
import LeadSubStage from '../models/LeadSubStage';
import LeadReason from '../models/LeadReason';
import User from '../models/User';
import AuditLog from '../models/AuditLog';
import FollowUpReminder from '../models/FollowUpReminder';
import LeadAssignmentConfig from '../models/LeadAssignmentConfig';
import LeadBulkReassign, { BULK_REASSIGN_MAX, BulkSplit, ILeadBulkReassign, IBulkReassignItem, UNDO_DAYS } from '../models/LeadBulkReassign';
import { milestoneFromLegacy } from '../config/leadMilestones';
import { listCounsellors } from './leadCounsellorService';
import { memberGenders } from './leadAssignmentService';
import { guessGender, Gender } from './nameGender';
import { changeStage, LifecycleError } from './leadLifecycleService';
import { createNotifications } from '../notifications/notificationService';
import { clockStart } from './workflow/officeHours';
import { savedOfficeHours } from './workflow/officeHoursStore';

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const isOid = (v: any) => !!v && mongoose.Types.ObjectId.isValid(String(v));
const OPEN_TASK = ['scheduled', 'pending', 'rescheduled'];
const CHUNK = 25;
/** A run still "running" with no progress for this long was cut off (server restart). */
const STALE_MS = 10 * 60_000;
const ADMIN_ROLES = ['SUPER_ADMIN', 'TENANT_ADMIN'];

export class BulkReassignError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export interface Actor { id: string; role: string; name: string }

export interface ReassignInput {
  tenantId: string;
  actor: Actor;
  /** Which leads: a Mongo filter already limited to the tenant and the viewer's lead scope. */
  leadFilter: Record<string, any>;
  pickedLabel: string;
  counsellorIds: string[];
  split: BulkSplit;
  genderPreference: boolean;
  stageId?: string | null;
  subStageId?: string | null;
  /** The sub-stage's reason (from its list) or a typed one, when the stage asks for it. */
  reasonId?: string | null;
  reasonText?: string | null;
  reasonDetail?: string | null;
  note?: string | null;
}

interface PlannedLead {
  leadId: string; name: string; from: string | null; to: string; fromSince: Date | null;
  fromStageId: string | null; fromSubStageId: string | null;
  fromReasonId: string | null; fromReasonDetail: string | null;
}

export interface ReassignPlan {
  total: number;
  planned: PlannedLead[];
  perCounsellor: { userId: string; name: string; count: number; openBefore: number }[];
  skipped: { reason: string; count: number }[];
  warnings: string[];
  stageName: string | null;
}

const personName = (u: any) => `${u?.firstName || ''} ${u?.lastName || ''}`.trim() || u?.email || 'Someone';

/** Open (not lost / enrolled, not archived) leads each person owns now. */
async function openLeadCounts(tenantId: string, userIds: string[]): Promise<Map<string, number>> {
  const t = oid(tenantId);
  const stages: any[] = await LeadStage.find({ tenantId: t }).select('milestone category isLostStage').lean();
  const closed = stages.filter((s) => ['lost', 'enrolled'].includes(milestoneFromLegacy(s))).map((s) => s._id);
  const rows: any[] = await Lead.aggregate([
    { $match: { tenantId: t, archivedAt: null, assignedTo: { $in: userIds.map(oid) }, stageId: { $nin: closed } } },
    { $group: { _id: '$assignedTo', n: { $sum: 1 } } },
  ]);
  const out = new Map(userIds.map((id) => [id, 0]));
  for (const r of rows) out.set(String(r._id), r.n);
  return out;
}

/** Counsellors to choose from in the dialog, with their open leads and Lead Assignment settings. */
export async function reassignOptions(tenantId: string) {
  const people = await listCounsellors(tenantId);
  const [cfg, open] = await Promise.all([
    LeadAssignmentConfig.findOne({ tenantId: oid(tenantId) }).select('mode members genderPreference').lean() as Promise<any>,
    openLeadCounts(tenantId, people.map((p) => p._id)),
  ]);
  const member = new Map<string, any>(((cfg?.members || []) as any[]).map((m) => [String(m.userId), m]));
  const counsellors = people.map((p) => {
    const m = member.get(p._id);
    return {
      _id: p._id, name: personName(p), roleName: p.roleName, openLeads: open.get(p._id) || 0,
      inRoundRobin: !!m, available: m ? m.available !== false : true,
    };
  });
  // Ticked to start with: the round robin's members who are switched on as available.
  const defaultIds = cfg && cfg.mode !== 'manual' ? counsellors.filter((c) => c.inRoundRobin && c.available).map((c) => c._id) : [];
  return { counsellors, defaultIds, genderPreference: cfg?.genderPreference === 'opposite', maxLeads: BULK_REASSIGN_MAX, undoDays: UNDO_DAYS };
}

const clip = (v: any, n = 1000) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

/**
 * What the picked stage asks for (the same rules as moving one lead): a reason, its details, a note.
 * Checked before anything changes, so a run never reassigns the leads and then refuses every
 * stage move. (Bug 2026-12-16: "New Lead › Re-Assigned" needs a reason; the dialog had no box,
 * so 23 leads changed owner and none moved.) Returns the stage label with the reason added.
 */
async function checkStageAsks(t: mongoose.Types.ObjectId, stage: any, input: ReassignInput, label: string): Promise<string> {
  const sub: any = input.subStageId ? await LeadSubStage.findOne({ _id: input.subStageId, tenantId: t, stageId: stage._id }).lean() : null;
  if (sub && sub.isActive === false) throw new BulkReassignError(400, `"${sub.name}" is switched off`);
  let reason: any = null;
  if (input.reasonId) {
    if (!sub) throw new BulkReassignError(400, 'Pick a sub-stage before a reason');
    reason = isOid(input.reasonId) ? await LeadReason.findOne({ _id: input.reasonId, tenantId: t, subStageId: sub._id }).lean() : null;
    if (!reason || reason.isActive === false) throw new BulkReassignError(400, `That reason is not part of "${sub.name}"`);
  }
  const typed = clip(input.reasonText, 500);
  // A Lost stage always needs a reason, as when moving one lead (leadLifecycleService).
  const lostTarget = !!stage.isLostStage || stage.category === 'lost' || stage.milestone === 'lost';
  if (sub && (sub.requiresReason || lostTarget) && !reason) {
    const hasList = await LeadReason.exists({ tenantId: t, subStageId: sub._id, isActive: true });
    if (hasList) throw new BulkReassignError(400, `"${sub.name}" needs a reason: pick one`);
    if (!typed) throw new BulkReassignError(400, `"${sub.name}" needs a reason: type one`);
  }
  if ((stage.requiresReason || stage.name === 'Not Interested' || lostTarget) && !reason && !typed) {
    throw new BulkReassignError(400, `"${stage.name}" needs a reason`);
  }
  if (reason?.requiresDetail && !clip(input.reasonDetail)) throw new BulkReassignError(400, `"${reason.name}" needs details`);
  if ((stage.requiresNote || sub?.requiresNote) && !clip(input.note)) throw new BulkReassignError(400, `"${sub?.requiresNote ? sub.name : stage.name}" needs a note`);
  const why = reason?.name || typed;
  return why ? `${label} · ${why}` : label;
}

/** Work out who gets which lead. Nothing is changed. */
export async function planReassign(input: ReassignInput): Promise<ReassignPlan> {
  const { tenantId } = input;
  const t = oid(tenantId);
  const picked = [...new Set((input.counsellorIds || []).map(String))];
  if (!picked.length) throw new BulkReassignError(400, 'Pick at least one counsellor to give the leads to');
  const counsellors = await listCounsellors(tenantId);
  const byId = new Map(counsellors.map((c) => [c._id, c]));
  const bad = picked.filter((id) => !byId.has(id));
  if (bad.length) throw new BulkReassignError(400, 'One of the people picked cannot be assigned leads (not active, or their role does not receive leads)');

  let stageName: string | null = null;
  if (input.stageId) {
    if (!isOid(input.stageId)) throw new BulkReassignError(400, 'Pick a valid stage');
    const stage: any = await LeadStage.findOne({ _id: input.stageId, tenantId: t }).lean();
    if (!stage || stage.isActive === false) throw new BulkReassignError(400, 'That stage is not available');
    if (milestoneFromLegacy(stage) === 'enrolled') throw new BulkReassignError(400, 'Leads cannot be enrolled in bulk. Pick another stage');
    stageName = stage.name;
    if (input.subStageId) {
      const sub: any = isOid(input.subStageId) ? await LeadSubStage.findOne({ _id: input.subStageId, tenantId: t, stageId: stage._id }).lean() : null;
      if (!sub) throw new BulkReassignError(400, 'That sub-stage is not part of the stage picked');
      stageName = `${stage.name} › ${sub.name}`;
    }
    stageName = await checkStageAsks(t, stage, input, stageName);
  }

  const leads: any[] = await Lead.find(input.leadFilter)
    .select('name gender assignedTo stageId subStageId reasonId reasonDetail archivedAt aiFeedback.doNotContact assignment.assignedAt createdAt')
    .sort({ createdAt: 1, _id: 1 }).limit(BULK_REASSIGN_MAX + 1).lean();
  if (leads.length > BULK_REASSIGN_MAX) {
    throw new BulkReassignError(400, `More than ${BULK_REASSIGN_MAX} leads match. Narrow the filters (for example by counsellor or dates) and run it in parts`);
  }
  if (!leads.length) throw new BulkReassignError(400, 'No leads match');

  const stages: any[] = await LeadStage.find({ tenantId: t }).select('milestone category isLostStage').lean();
  const enrolled = new Set(stages.filter((s) => milestoneFromLegacy(s) === 'enrolled').map((s) => String(s._id)));

  const skip = new Map<string, number>();
  const skipOne = (reason: string) => skip.set(reason, (skip.get(reason) || 0) + 1);
  const movable: any[] = [];
  for (const l of leads) {
    if (l.archivedAt) skipOne('Archived');
    else if (l.aiFeedback?.doNotContact) skipOne('Asked not to be contacted');
    else if (l.stageId && enrolled.has(String(l.stageId))) skipOne('Already enrolled');
    else movable.push(l);
  }

  // Starting load: 0 each for equal turns; open leads for "fewest first" — minus the picked leads
  // they own now, which are about to leave them.
  const base = new Map(picked.map((id) => [id, 0]));
  const openBefore = await openLeadCounts(tenantId, picked);
  if (input.split === 'least_loaded') {
    const leaving = new Map<string, number>();
    for (const l of movable) { const o = String(l.assignedTo || ''); if (base.has(o)) leaving.set(o, (leaving.get(o) || 0) + 1); }
    for (const id of picked) base.set(id, Math.max(0, (openBefore.get(id) || 0) - (leaving.get(id) || 0)));
  }

  let genders = new Map<string, Gender>();
  if (input.genderPreference) {
    const cfg: any = await LeadAssignmentConfig.findOne({ tenantId: t }).select('members').lean();
    const set = new Map<string, any>(((cfg?.members || []) as any[]).map((m) => [String(m.userId), m.gender]));
    genders = await memberGenders(tenantId, { members: picked.map((id) => ({ userId: oid(id), gender: set.get(id) || null })) } as any);
  }

  const order = new Map(picked.map((id, i) => [id, i]));
  const given = new Map(picked.map((id) => [id, 0]));
  let last = -1;
  const planned: PlannedLead[] = [];
  for (const l of movable) {
    const from = l.assignedTo ? String(l.assignedTo) : null;
    let pool = picked.filter((id) => id !== from);
    if (!pool.length) { skipOne('Already with the only counsellor picked'); continue; }
    if (input.genderPreference) {
      const g: Gender | null = l.gender === 'male' || l.gender === 'female' ? l.gender : guessGender(String(l.name || ''));
      if (g === 'male' || g === 'female') {
        const want = g === 'male' ? 'female' : 'male';
        const mine = pool.filter((id) => genders.get(id) === want);
        if (mine.length) pool = mine;
      }
    }
    // Lowest load wins; a tie goes to the next one in turn after the last person given a lead.
    const load = (id: string) => (base.get(id) || 0) + (given.get(id) || 0);
    const low = Math.min(...pool.map(load));
    const ties = pool.filter((id) => load(id) === low);
    const n = picked.length;
    const to = ties.sort((a, b) => ((order.get(a)! - last - 1 + n) % n) - ((order.get(b)! - last - 1 + n) % n))[0];
    given.set(to, (given.get(to) || 0) + 1);
    last = order.get(to)!;
    planned.push({
      leadId: String(l._id), name: String(l.name || ''), from, to, fromSince: l.assignment?.assignedAt || l.createdAt || null,
      fromStageId: l.stageId ? String(l.stageId) : null, fromSubStageId: l.subStageId ? String(l.subStageId) : null,
      fromReasonId: l.reasonId ? String(l.reasonId) : null, fromReasonDetail: l.reasonDetail ? String(l.reasonDetail) : null,
    });
  }

  const cfg: any = await LeadAssignmentConfig.findOne({ tenantId: t }).select('members').lean();
  const member = new Map<string, any>(((cfg?.members || []) as any[]).map((m) => [String(m.userId), m]));
  const off = picked.filter((id) => member.get(id)?.available === false).map((id) => personName(byId.get(id)));
  const warnings: string[] = [];
  if (off.length) warnings.push(`${off.join(', ')} ${off.length === 1 ? 'is' : 'are'} switched off as unavailable on Lead Assignment. They will still get leads in this reassignment.`);
  warnings.push('Daily lead limits do not apply here: these leads do not use up anyone\'s limit for today\'s new leads.');

  return {
    total: leads.length,
    planned,
    perCounsellor: picked.map((id) => ({ userId: id, name: personName(byId.get(id)), count: given.get(id) || 0, openBefore: openBefore.get(id) || 0 })),
    skipped: [...skip.entries()].map(([reason, count]) => ({ reason, count })),
    warnings,
    stageName,
  };
}

/** Start a run: plan it, save it, and work through it in the background. `done` settles when it ends. */
export async function startReassign(input: ReassignInput): Promise<{ run: ILeadBulkReassign; done: Promise<void> }> {
  const plan = await planReassign(input);
  if (!plan.planned.length) throw new BulkReassignError(400, 'None of these leads can be reassigned (see the skipped list)');
  const run = await LeadBulkReassign.create({
    tenantId: oid(input.tenantId), createdBy: oid(input.actor.id), createdByName: input.actor.name, status: 'running',
    pickedLabel: input.pickedLabel, split: input.split, genderPreference: input.genderPreference,
    counsellorIds: input.counsellorIds.map(oid), stageId: input.stageId ? oid(input.stageId) : null,
    subStageId: input.subStageId ? oid(input.subStageId) : null, stageName: plan.stageName || undefined,
    note: input.note ? String(input.note).trim().slice(0, 1000) : undefined,
    total: plan.planned.length, skipped: plan.skipped,
    perCounsellor: plan.perCounsellor.map((p) => ({ userId: oid(p.userId), name: p.name, count: p.count })),
  });
  const done = executeRun(run, plan, input).catch(async (e: any) => {
    console.error('[bulk-reassign] run failed:', e?.message);
    await LeadBulkReassign.updateOne({ _id: run._id }, { $set: { status: 'failed', error: String(e?.message || e), finishedAt: new Date() } });
  });
  return { run, done };
}

async function executeRun(run: ILeadBulkReassign, plan: ReassignPlan, input: ReassignInput): Promise<void> {
  const { tenantId, actor } = input;
  const t = oid(tenantId);
  const runId = run._id as mongoose.Types.ObjectId;
  const splitLabel = input.split === 'least_loaded' ? 'fewest open leads first' : 'round robin';
  const ids = [...new Set(plan.planned.flatMap((p) => [p.from, p.to]).filter(Boolean) as string[])];
  const users: any[] = await User.find({ _id: { $in: ids.map(oid) } }).select('firstName lastName email').lean();
  const names = new Map(users.map((u) => [String(u._id), personName(u)]));
  const nameOf = (id: string | null) => (id ? names.get(id) || 'a former counsellor' : 'nobody');
  const officeHours = await savedOfficeHours(tenantId).catch(() => null);
  const note = input.note ? String(input.note).trim().slice(0, 1000) : '';

  let buffer: IBulkReassignItem[] = [];
  const counts = { reassigned: 0, moved: 0, pendingApproval: 0, unchanged: 0, failed: 0, ownerChanged: 0 };
  const received = new Map<string, { n: number; from: Set<string> }>();
  const stageErrors = new Map<string, number>();
  const flush = async (processed: number) => {
    if (!buffer.length) return;
    await LeadBulkReassign.updateOne({ _id: runId }, {
      $push: { items: { $each: buffer } },
      $set: {
        processed, reassigned: counts.reassigned,
        stage: { moved: counts.moved, pendingApproval: counts.pendingApproval, unchanged: counts.unchanged, failed: counts.failed },
      },
    });
    buffer = [];
  };

  let processed = 0;
  for (const p of plan.planned) {
    processed++;
    const now = new Date();
    const item: IBulkReassignItem = {
      leadId: oid(p.leadId), fromOwner: p.from ? oid(p.from) : null, toOwner: oid(p.to),
      fromStageId: p.fromStageId ? oid(p.fromStageId) : null, fromSubStageId: p.fromSubStageId ? oid(p.fromSubStageId) : null,
      fromReasonId: p.fromReasonId ? oid(p.fromReasonId) : null, fromReasonDetail: p.fromReasonDetail || undefined,
      stageResult: '', movedTaskIds: [], contactTaskId: null, applied: false,
    };
    // The old owner keeps their own first call in the history (leadFirstCallService).
    const cur: any = p.from ? await Lead.findById(item.leadId).select('assignment.firstCallAt').lean() : null;
    // Only if the owner is still the one planned: someone may have reassigned it meanwhile.
    const res = await Lead.updateOne(
      { _id: item.leadId, tenantId: t, assignedTo: p.from ? oid(p.from) : null },
      {
        $set: {
          assignedTo: oid(p.to), 'assignment.assignedTo': oid(p.to), 'assignment.assignedBy': oid(actor.id), 'assignment.assignedAt': now,
          'assignment.bulkRunId': runId, 'assignment.firstCallAt': null,
          // The one-hour "no call yet" note is for a fresh lead; a pile of old leads would flood it.
          untouchedAlertAt: now,
        },
        $push: {
          activities: {
            $each: [
              {
                type: 'assignment', createdBy: oid(actor.id), createdAt: now,
                description: p.from
                  ? `Reassigned from ${nameOf(p.from)} to ${nameOf(p.to)} by ${actor.name} (bulk, ${splitLabel})`
                  : `Assigned to ${nameOf(p.to)} by ${actor.name} (bulk, ${splitLabel})`,
                metadata: { from: p.from, to: p.to, bulk: true, bulkRunId: String(runId) },
              },
              // With a stage change the note goes in with the move (the lifecycle adds it).
              ...(note && !input.stageId ? [{ type: 'note', description: note, createdBy: oid(actor.id), createdAt: now }] : []),
            ],
          },
          ...(p.from ? { 'assignment.previousAssignees': { userId: oid(p.from), from: p.fromSince || now, to: now, reason: 'reassigned (bulk)', firstCallAt: cur?.assignment?.firstCallAt || null } } : {}),
        },
      },
    );
    if (!res.modifiedCount) {
      counts.ownerChanged++;
      buffer.push(item);
      if (buffer.length >= CHUNK) await flush(processed);
      continue;
    }
    item.applied = true;
    counts.reassigned++;
    const r = received.get(p.to) || { n: 0, from: new Set<string>() };
    r.n++; if (p.from) r.from.add(nameOf(p.from));
    received.set(p.to, r);

    // The old owner's open follow-ups go with the lead.
    if (p.from) {
      const open = await FollowUpReminder.find({ tenantId: t, leadId: item.leadId, assignedTo: oid(p.from), status: { $in: OPEN_TASK } }).select('_id').lean();
      if (open.length) {
        item.movedTaskIds = open.map((x: any) => x._id);
        await FollowUpReminder.updateMany({ _id: { $in: item.movedTaskIds } }, { $set: { assignedTo: oid(p.to) } });
      }
    }
    // Nothing to do on it yet: the new owner gets a "call this lead" task (one working day).
    if (!item.movedTaskIds.length) {
      const anyOpen = await FollowUpReminder.exists({ tenantId: t, leadId: item.leadId, assignedTo: oid(p.to), status: { $in: OPEN_TASK } });
      if (!anyOpen) {
        const start = clockStart(now, officeHours).getTime();
        const task = await FollowUpReminder.create({
          tenantId: t, leadId: item.leadId, assignedTo: oid(p.to), createdBy: oid(actor.id), type: 'call',
          automationKey: `bulk-reassign:${runId}:${p.leadId}`,
          title: `Call ${p.name || 'this lead'} (reassigned to you)`,
          description: `${actor.name} reassigned this lead to you${p.from ? ` from ${nameOf(p.from)}` : ''}. Call within a working day and log the call or a note on the lead.`,
          scheduledAt: new Date(start + 24 * 3_600_000), reminderAt: new Date(start + 23 * 3_600_000),
          priority: 'medium', status: 'scheduled',
        });
        item.contactTaskId = task._id as mongoose.Types.ObjectId;
      }
    }

    if (input.stageId) {
      try {
        const sr = await changeStage({
          tenantId, leadId: p.leadId, stageId: input.stageId, subStageId: input.subStageId || null, note: note || null,
          reasonId: input.reasonId || null, reasonText: input.reasonText || null, reasonDetail: input.reasonDetail || null,
          actor: { id: actor.id, role: actor.role }, source: 'bulk',
        });
        item.stageResult = sr.status;
        if (sr.status === 'moved') counts.moved++;
        else if (sr.status === 'pending_approval') counts.pendingApproval++;
        else counts.unchanged++;
      } catch (e: any) {
        item.stageResult = 'failed';
        item.stageError = e instanceof LifecycleError ? e.message : 'Could not change the stage';
        stageErrors.set(item.stageError, (stageErrors.get(item.stageError) || 0) + 1);
        counts.failed++;
      }
    }
    buffer.push(item);
    if (buffer.length >= CHUNK) await flush(processed);
  }
  await flush(processed);

  const skipped = [...plan.skipped];
  if (counts.ownerChanged) skipped.push({ reason: 'Someone else reassigned it while this ran', count: counts.ownerChanged });
  const perCounsellor = plan.perCounsellor.map((c) => ({ userId: oid(c.userId), name: c.name, count: received.get(c.userId)?.n || 0 }));
  await LeadBulkReassign.updateOne({ _id: runId }, {
    $set: {
      status: 'done', finishedAt: new Date(), processed, reassigned: counts.reassigned, skipped, perCounsellor,
      stageErrors: [...stageErrors.entries()].map(([message, count]) => ({ message, count })),
      stage: { moved: counts.moved, pendingApproval: counts.pendingApproval, unchanged: counts.unchanged, failed: counts.failed },
    },
  });

  // One notice per counsellor for the whole run, not one per lead.
  for (const [userId, r] of received) {
    const from = [...r.from];
    await createNotifications(tenantId, [userId], 'general', `${r.n} lead${r.n === 1 ? '' : 's'} reassigned to you`,
      `${actor.name} gave you ${r.n} lead${r.n === 1 ? '' : 's'}${from.length ? ` from ${from.slice(0, 3).join(', ')}${from.length > 3 ? ` and ${from.length - 3} more` : ''}` : ''}${input.stageId && plan.stageName ? `, moved to ${plan.stageName}` : ''}. Find them under My Leads.`,
      '/leads').catch((e: any) => console.error('[bulk-reassign] notice failed:', e?.message));
  }
  await AuditLog.create({
    tenantId: t, userId: oid(actor.id), action: 'UPDATE', module: 'LEAD', targetType: 'Lead',
    details: `Bulk reassign: ${counts.reassigned} lead(s) shared between ${plan.perCounsellor.length} counsellor(s) (${splitLabel})${plan.stageName ? `, moved to ${plan.stageName}` : ''}`,
    metadata: { bulkRunId: String(runId), reassigned: counts.reassigned, stage: counts },
  }).catch(() => {});
}

/** The run, with a run cut off by a restart reported as stopped. Items are left out. */
export async function getRun(tenantId: string, runId: string) {
  if (!isOid(runId)) throw new BulkReassignError(404, 'Reassignment not found');
  const run: any = await LeadBulkReassign.findOne({ _id: runId, tenantId: oid(tenantId) }).select('-items').lean();
  if (!run) throw new BulkReassignError(404, 'Reassignment not found');
  if (['running', 'undoing'].includes(run.status) && Date.now() - new Date(run.updatedAt).getTime() > STALE_MS) {
    const status = run.status === 'running' ? 'failed' : 'done';
    const error = run.status === 'running' ? 'Stopped part-way (the server restarted). The leads done so far are reassigned; you can undo them.' : 'Undo stopped part-way (the server restarted). Press Undo again to finish it.';
    await LeadBulkReassign.updateOne({ _id: run._id, status: run.status }, { $set: { status, error } });
    Object.assign(run, { status, error });
  }
  return { ...run, canUndo: canUndo(run) };
}

function canUndo(run: any): boolean {
  return ['done', 'failed'].includes(run.status) && (run.reassigned || 0) > 0 && !run.undoneAt
    && Date.now() - new Date(run.createdAt).getTime() <= UNDO_DAYS * 86_400_000;
}

/** Recent runs (admins: everyone's; others: their own). */
export async function listRuns(tenantId: string, actor: Actor) {
  const q: any = { tenantId: oid(tenantId) };
  if (!ADMIN_ROLES.includes(actor.role)) q.createdBy = oid(actor.id);
  const runs: any[] = await LeadBulkReassign.find(q).select('-items').sort({ createdAt: -1 }).limit(15).lean();
  return runs.map((r) => ({ ...r, canUndo: canUndo(r) }));
}

/**
 * Put the leads back: owner, stage and the tasks that moved; cancel the "call this lead" tasks.
 * A lead worked on since (reassigned again, or its stage moved by someone) is left as it is.
 */
export async function startUndo(tenantId: string, runId: string, actor: Actor): Promise<{ done: Promise<void> }> {
  if (!isOid(runId)) throw new BulkReassignError(404, 'Reassignment not found');
  const run: any = await LeadBulkReassign.findOne({ _id: runId, tenantId: oid(tenantId) }).select('-items').lean();
  if (!run) throw new BulkReassignError(404, 'Reassignment not found');
  if (!ADMIN_ROLES.includes(actor.role) && String(run.createdBy) !== String(actor.id)) throw new BulkReassignError(403, 'Only the person who ran it, or an admin, can undo it');
  if (!canUndo(run)) {
    throw new BulkReassignError(400, run.undoneAt ? 'This reassignment was already undone'
      : ['running', 'undoing'].includes(run.status) ? 'Wait for it to finish first' : `It can only be undone within ${UNDO_DAYS} days`);
  }
  const claimed = await LeadBulkReassign.findOneAndUpdate(
    { _id: run._id, status: run.status }, { $set: { status: 'undoing', processed: 0, error: undefined } }, { new: true },
  );
  if (!claimed) throw new BulkReassignError(409, 'It is already being undone');
  const done = executeUndo(claimed, actor).catch(async (e: any) => {
    console.error('[bulk-reassign] undo failed:', e?.message);
    await LeadBulkReassign.updateOne({ _id: run._id }, { $set: { status: 'done', error: `Undo stopped: ${e?.message || e}. Press Undo again to finish it.` } });
  });
  return { done };
}

async function executeUndo(run: ILeadBulkReassign, actor: Actor): Promise<void> {
  const tenantId = String(run.tenantId);
  const t = run.tenantId;
  const runId = run._id as mongoose.Types.ObjectId;
  const ids = [...new Set(run.items.flatMap((i) => [i.fromOwner, i.toOwner]).filter(Boolean).map(String))];
  const users: any[] = await User.find({ _id: { $in: ids.map(oid) } }).select('firstName lastName email').lean();
  const names = new Map(users.map((u) => [String(u._id), personName(u)]));
  const stats = { restored: run.undo?.restored || 0, leftAlone: 0, stageFailed: 0 };

  let processed = 0;
  for (const item of run.items) {
    processed++;
    if (processed % CHUNK === 0) await LeadBulkReassign.updateOne({ _id: runId }, { $set: { processed } });
    if (!item.applied || item.undone) continue;
    const lead: any = await Lead.findOne({ _id: item.leadId, tenantId: t }).select('assignedTo stageId assignment.bulkRunId assignment.assignedAt assignment.firstCallAt').lean();
    const leftAs = item.stageResult === 'moved' ? run.stageId : item.fromStageId;
    if (!lead || String(lead.assignedTo || '') !== String(item.toOwner) || String(lead.assignment?.bulkRunId || '') !== String(runId)
      || String(lead.stageId || '') !== String(leftAs || '')) {
      stats.leftAlone++;
      continue;
    }
    if (item.stageResult === 'moved' && item.fromStageId) {
      try {
        await changeStage({
          tenantId, leadId: String(item.leadId), stageId: String(item.fromStageId), subStageId: item.fromSubStageId ? String(item.fromSubStageId) : null,
          reasonId: item.fromReasonId ? String(item.fromReasonId) : null, reasonDetail: item.fromReasonDetail || null,
          note: 'Stage put back: bulk reassignment undone', actor: { id: actor.id, role: actor.role }, source: 'bulk', overrideNoContact: true,
        });
      } catch { stats.stageFailed++; }
    }
    const now = new Date();
    const back = item.fromOwner ? oid(item.fromOwner) : null;
    await Lead.updateOne({ _id: item.leadId, tenantId: t, assignedTo: item.toOwner }, {
      $set: { assignedTo: back, 'assignment.assignedTo': back, 'assignment.assignedBy': oid(actor.id), 'assignment.assignedAt': now, 'assignment.bulkRunId': null, 'assignment.firstCallAt': null },
      $push: {
        activities: {
          type: 'assignment', createdBy: oid(actor.id), createdAt: now,
          description: `Bulk reassignment undone by ${actor.name}: back to ${item.fromOwner ? names.get(String(item.fromOwner)) || 'the previous owner' : 'unassigned'}`,
          metadata: { from: String(item.toOwner), to: item.fromOwner ? String(item.fromOwner) : null, bulk: true, bulkRunId: String(runId), undo: true },
        },
        'assignment.previousAssignees': { userId: item.toOwner, from: lead.assignment?.assignedAt || now, to: now, reason: 'bulk reassignment undone', firstCallAt: lead.assignment?.firstCallAt || null },
      },
    });
    if (item.movedTaskIds?.length && back) {
      await FollowUpReminder.updateMany({ _id: { $in: item.movedTaskIds }, assignedTo: item.toOwner, status: { $in: OPEN_TASK } }, { $set: { assignedTo: back } });
    }
    if (item.contactTaskId) {
      await FollowUpReminder.updateOne({ _id: item.contactTaskId, status: { $in: OPEN_TASK } }, { $set: { status: 'cancelled' } });
    }
    item.undone = true;
    stats.restored++;
  }
  await LeadBulkReassign.updateOne({ _id: runId }, {
    $set: {
      status: 'undone', undoneAt: new Date(), undoneBy: oid(actor.id), processed, undo: stats,
      items: run.items,
    },
  });
  await AuditLog.create({
    tenantId: t, userId: oid(actor.id), action: 'UPDATE', module: 'LEAD', targetType: 'Lead',
    details: `Bulk reassignment undone: ${stats.restored} lead(s) put back, ${stats.leftAlone} left as they were (worked on since)`,
    metadata: { bulkRunId: String(runId), ...stats },
  }).catch(() => {});
}
