/**
 * Lost leads that come back, and "no Lost without a contact attempt" (owner decisions 2026-12-11).
 *
 * COMING BACK. A lead in a Lost stage enquires again — Meta form, website, landing page, enquiry
 * form, Google Ads, a WhatsApp message, the skill assessment (leadReEnquiryService.recordReEnquiry).
 * Depending on CRM automation → "When a Lost lead comes back":
 *   reopen (default)     moved to the reopen stage (default: the first "New lead" stage), with the old
 *                        close written in the note ("Was Lost (Not interested · Wrong audience) on
 *                        7 Jul, 160 days ago"), and a follow-up due now for the owner;
 *   reopen_after_days    the same, only when it was lost at least N days ago;
 *   flag_only            the old behaviour: flagged "Enquired again", stage stays Lost.
 *   Owner: the same counsellor, unless they have left, nobody owns it, or it was lost at least
 *   reassignAfterDays ago — then Lead Assignment picks (round robin / rules). If Lead Assignment
 *   picks nobody (manual mode), a still-working owner keeps it.
 *   An Enrolled lead is never reopened; it is only flagged.
 *
 * NO LOST WITHOUT CONTACT. A person moving a lead to a Lost stage (one lead, bulk, edit form) is
 * refused while nothing on the lead shows a contact attempt: a call (logged, dialled, Callyzer, AI,
 * recording), a WhatsApp or email sent by a person, a meeting, an unanswered-call sub-stage, or the
 * lead having reached Contacting/Connected. Automated messages (welcome template, drip) do not count.
 * Admins can close it anyway (overrideNoContact); that is written on the lead. Closes like "Wrong
 * number" or "Duplicate" are exempt. The follow-up ladder's own move to Lost is never blocked.
 */
import mongoose from 'mongoose';
import Lead from '../models/Lead';
import LeadStage from '../models/LeadStage';
import LeadSubStage from '../models/LeadSubStage';
import User from '../models/User';
import SalesCallRecording from '../models/SalesCallRecording';
import CallyzerCall from '../models/CallyzerCall';
import LeadComebackConfig, { ComebackMode } from '../models/LeadComebackConfig';
import { milestoneFromLegacy } from '../config/leadMilestones';

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const isOid = (v: any) => !!v && mongoose.Types.ObjectId.isValid(String(v));
const DAY = 86_400_000;

export class ComebackError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export interface ComebackSettings {
  mode: ComebackMode;
  afterDays: number;
  reopenStageId: string | null;
  reassignAfterDays: number;
  lostNeedsContact: boolean;
  exemptStageIds: string[];
  exemptSubStageIds: string[];
  exemptSaved: boolean;
}

/** Closes that need no call first: the number is wrong, or the lead is not a real one. */
export const EXEMPT_NAME = /wrong\s*(number|no\b|num)|invalid\s*(number|no\b|num)|not\s*a\s*valid|duplicate|junk|spam|fake|test\s*lead/i;

const cache = new Map<string, { at: number; v: ComebackSettings }>();
export const forgetComeback = (tenantId?: string) => { if (tenantId) cache.delete(String(tenantId)); else cache.clear(); };

export async function getComebackSettings(tenantId: string): Promise<ComebackSettings> {
  const hit = cache.get(String(tenantId));
  if (hit && Date.now() - hit.at < 30_000) return hit.v;
  const d: any = await LeadComebackConfig.findOne({ tenantId: oid(tenantId) }).lean();
  const v: ComebackSettings = {
    mode: (['reopen', 'reopen_after_days', 'flag_only'].includes(d?.mode) ? d.mode : 'reopen') as ComebackMode,
    afterDays: Number(d?.afterDays) || 7,
    reopenStageId: d?.reopenStageId ? String(d.reopenStageId) : null,
    reassignAfterDays: d?.reassignAfterDays === undefined || d?.reassignAfterDays === null ? 90 : Number(d.reassignAfterDays),
    lostNeedsContact: d ? d.lostNeedsContact !== false : true,
    exemptStageIds: (d?.exemptStageIds || []).map(String),
    exemptSubStageIds: (d?.exemptSubStageIds || []).map(String),
    exemptSaved: !!d?.exemptSaved,
  };
  cache.set(String(tenantId), { at: Date.now(), v });
  return v;
}

/** The first active "New lead" stage — where a returning lead goes unless the admin picked another. */
async function defaultReopenStage(tenantId: string): Promise<any | null> {
  const stages: any[] = await LeadStage.find({ tenantId: oid(tenantId), isActive: { $ne: false } }).select('name order milestone category isLostStage').sort({ order: 1 }).lean();
  return stages.find((s) => milestoneFromLegacy(s) === 'new') || null;
}

async function reopenStage(tenantId: string, s: ComebackSettings): Promise<any | null> {
  if (s.reopenStageId) {
    const st: any = await LeadStage.findOne({ _id: s.reopenStageId, tenantId: oid(tenantId), isActive: { $ne: false } }).lean();
    if (st && !['lost', 'enrolled'].includes(milestoneFromLegacy(st))) return st;
  }
  return defaultReopenStage(tenantId);
}

// ── settings page ───────────────────────────────────────────────────────────

export async function comebackSettingsView(tenantId: string) {
  const tid = oid(tenantId);
  const s = await getComebackSettings(tenantId);
  const stages: any[] = await LeadStage.find({ tenantId: tid, isActive: { $ne: false } }).select('name order isLostStage category milestone').sort({ order: 1 }).lean();
  const subs: any[] = await LeadSubStage.find({ tenantId: tid, isActive: true }).select('name stageId order').sort({ order: 1 }).lean();
  const lostStages = stages.filter((x) => milestoneFromLegacy(x) === 'lost');
  const lostIds = new Set(lostStages.map((x) => String(x._id)));
  let { exemptStageIds, exemptSubStageIds } = s;
  if (!s.exemptSaved) {
    // Never saved: suggest the closes that obviously need no call (Wrong number, Duplicate…).
    exemptStageIds = lostStages.filter((x) => EXEMPT_NAME.test(x.name)).map((x) => String(x._id));
    exemptSubStageIds = subs.filter((x) => lostIds.has(String(x.stageId)) && EXEMPT_NAME.test(x.name)).map((x) => String(x._id));
  }
  const fallback = await defaultReopenStage(tenantId);
  const current = s.reopenStageId && stages.some((x) => String(x._id) === s.reopenStageId && !['lost', 'enrolled'].includes(milestoneFromLegacy(x)));
  return {
    ...s, exemptStageIds, exemptSubStageIds,
    reopenStageId: current ? s.reopenStageId : (fallback ? String(fallback._id) : null),
    stages: stages.map((x) => ({
      _id: String(x._id), name: x.name, milestone: milestoneFromLegacy(x),
      subStages: lostIds.has(String(x._id)) ? subs.filter((y) => String(y.stageId) === String(x._id)).map((y) => ({ _id: String(y._id), name: y.name })) : [],
    })),
  };
}

export async function saveComebackSettings(tenantId: string, userId: string, b: any) {
  const tid = oid(tenantId);
  const mode: ComebackMode = ['reopen', 'reopen_after_days', 'flag_only'].includes(b?.mode) ? b.mode : 'reopen';
  const afterDays = Math.min(365, Math.max(1, Math.round(Number(b?.afterDays) || 7)));
  const reassignAfterDays = Math.min(1000, Math.max(0, Math.round(Number(b?.reassignAfterDays ?? 90))));
  let reopenStageId: mongoose.Types.ObjectId | null = null;
  if (b?.reopenStageId) {
    if (!isOid(b.reopenStageId)) throw new ComebackError('Pick the stage returning leads go to.');
    const st: any = await LeadStage.findOne({ _id: b.reopenStageId, tenantId: tid }).lean();
    if (!st) throw new ComebackError('That stage is not in your pipeline.');
    if (['lost', 'enrolled'].includes(milestoneFromLegacy(st))) throw new ComebackError('Pick an open stage, not a Lost or Enrolled one.');
    reopenStageId = st._id;
  }
  const lostStageIds = new Set((await LeadStage.find({ tenantId: tid }).select('milestone category isLostStage').lean())
    .filter((x: any) => milestoneFromLegacy(x) === 'lost').map((x: any) => String(x._id)));
  const exemptStageIds = [...new Set((Array.isArray(b?.exemptStageIds) ? b.exemptStageIds : []).map(String))].filter((x) => lostStageIds.has(x as string)) as string[];
  const subRows: any[] = await LeadSubStage.find({ tenantId: tid, stageId: { $in: [...lostStageIds].map(oid) } }).select('_id').lean();
  const subIds = new Set(subRows.map((x) => String(x._id)));
  const exemptSubStageIds = [...new Set((Array.isArray(b?.exemptSubStageIds) ? b.exemptSubStageIds : []).map(String))].filter((x) => subIds.has(x as string)) as string[];
  await LeadComebackConfig.updateOne({ tenantId: tid }, { $set: {
    mode, afterDays, reopenStageId, reassignAfterDays, lostNeedsContact: b?.lostNeedsContact !== false,
    exemptStageIds: exemptStageIds.map(oid), exemptSubStageIds: exemptSubStageIds.map(oid), exemptSaved: true, updatedBy: oid(userId),
  } }, { upsert: true });
  forgetComeback(tenantId);
  return comebackSettingsView(tenantId);
}

// ── no Lost without a contact attempt ───────────────────────────────────────

const PERSON_SENT = (a: any, lead: any, tenantId: string) => {
  const by = a.createdBy ? String(a.createdBy) : '';
  // Messages the system sends (welcome template, drip, broadcasts, the lead's own replies) are
  // written as the lead's creator or the institute; a person's own send carries their id or a marker.
  if (a.metadata && (a.metadata.opened !== undefined || a.metadata.resources || a.metadata.manual)) return true;
  return !!by && by !== String(lead.createdBy || '') && by !== String(tenantId);
};

/** Something on the lead shows somebody tried to reach the person. */
export async function contactAttempted(tenantId: string, lead: any): Promise<boolean> {
  if (lead.lastContactedAt || lead.telecallerMetrics?.firstCallAt) return true;
  if ((lead.noAnswer?.count || 0) > 0) return true;
  const m = lead.milestones || {};
  if (m.contactingAt || m.connectedAt || m.qualifiedAt || m.demoAt || m.seatReservedAt) return true;
  for (const a of (lead.activities || []) as any[]) {
    if (a.type === 'call' || a.type === 'meeting') return true;
    if ((a.type === 'whatsapp' || a.type === 'email' || a.type === 'content_shared') && PERSON_SENT(a, lead, tenantId)) {
      // The lead's own messages arrive as "WhatsApp: …" / "Lead created from WhatsApp…".
      if (/^WhatsApp(:| qualification)|^Lead created from WhatsApp/i.test(String(a.description || ''))) continue;
      return true;
    }
  }
  const tid = oid(tenantId);
  const [rec, cz] = await Promise.all([
    SalesCallRecording.exists({ tenantId: tid, leadId: lead._id }),
    CallyzerCall.exists({ tenantId: tid, leadId: lead._id }),
  ]);
  return !!rec || !!cz;
}

export interface LostCheck { blocked: boolean; exempt: boolean; enforced: boolean }

/** Would moving this lead to this Lost stage (and sub-stage) be refused for lack of contact? */
export async function lostContactCheck(tenantId: string, lead: any, stage: any, sub: any | null): Promise<LostCheck> {
  const s = await getComebackSettings(tenantId);
  if (!s.lostNeedsContact) return { blocked: false, exempt: false, enforced: false };
  let exempt: boolean;
  if (s.exemptSaved) {
    exempt = s.exemptStageIds.includes(String(stage._id)) || (!!sub && s.exemptSubStageIds.includes(String(sub._id)));
  } else {
    exempt = EXEMPT_NAME.test(String(stage.name || '')) || (!!sub && EXEMPT_NAME.test(String(sub.name || '')));
  }
  if (exempt) return { blocked: false, exempt: true, enforced: true };
  return { blocked: !(await contactAttempted(tenantId, lead)), exempt: false, enforced: true };
}

/** For the stage dialog: would Lost be refused for this lead right now? */
export async function lostCheckForLead(tenantId: string, leadId: string, scope: Record<string, any> = {}) {
  const lead: any = await Lead.findOne({ $and: [{ _id: leadId, tenantId: oid(tenantId) }, scope] })
    .select('createdBy lastContactedAt telecallerMetrics noAnswer milestones activities.type activities.createdBy activities.metadata activities.description').lean();
  if (!lead) throw new ComebackError('Lead not found', 404);
  const s = await getComebackSettings(tenantId);
  if (!s.lostNeedsContact) return { enforced: false, contacted: true, exemptStageIds: [], exemptSubStageIds: [] };
  const view = s.exemptSaved ? s : await comebackSettingsView(tenantId);
  return { enforced: true, contacted: await contactAttempted(tenantId, lead), exemptStageIds: view.exemptStageIds, exemptSubStageIds: view.exemptSubStageIds };
}

// ── coming back ─────────────────────────────────────────────────────────────

export interface ComebackOutcome {
  /** The lead was in a Lost stage when it came back. */
  wasLost?: { stageName: string; reason?: string; at?: Date; days?: number };
  reopened?: boolean;
  toStageName?: string;
  /** A new owner was picked by Lead Assignment (id), or null when nobody could be picked. */
  reassignedTo?: string | null;
  ownerId?: string | null;
  /** Enrolled leads are never reopened. */
  enrolled?: boolean;
  /** It was parked with the System counsellor and is now a fresh lead for a real one. */
  fromSystem?: boolean;
}

const fmtDay = (d: Date) => new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' });

/** How long ago, in words: "today", "1 day ago", "160 days ago". */
export const daysAgoText = (days?: number) => (days === undefined ? '' : days < 1 ? 'today' : `${days} day${days === 1 ? '' : 's'} ago`);

async function ownerStillWorks(tenantId: string, userId: any): Promise<boolean> {
  if (!isOid(userId)) return false;
  const u: any = await User.findOne({ _id: userId, tenantId: oid(tenantId), isActive: { $ne: false } }).select('role').lean();
  return !!u && u.role !== 'STUDENT';
}

/**
 * A lead enquired again. When it sits in a Lost stage, reopen it as the settings say. Never throws:
 * the enquiry itself must still succeed.
 */
export async function handleComeback(tenantId: string, leadId: any, how: string, now = new Date()): Promise<ComebackOutcome> {
  try {
    const lead: any = await Lead.findOne({ _id: leadId, tenantId: oid(tenantId) })
      .select('name stageId subStageId assignedTo assignment lostAt lostReason lostReasonDetail stageEnteredAt createdBy updatedAt archivedAt').lean();
    if (!lead || !lead.stageId) return {};
    const stage: any = await LeadStage.findOne({ _id: lead.stageId, tenantId: oid(tenantId) }).lean();
    if (!stage) return {};
    const { isSystemCounsellor } = await import('./systemCounsellorService');
    if (lead.assignedTo && await isSystemCounsellor(tenantId, lead.assignedTo)) return await comebackFromSystem(tenantId, lead, stage, how, now);
    const m = milestoneFromLegacy(stage);
    if (m === 'enrolled') return { enrolled: true, ownerId: lead.assignedTo ? String(lead.assignedTo) : null };
    if (m !== 'lost') return { ownerId: lead.assignedTo ? String(lead.assignedTo) : null };

    const lostAt: Date | undefined = lead.lostAt || lead.stageEnteredAt || undefined;
    const days = lostAt ? Math.max(0, Math.floor((now.getTime() - new Date(lostAt).getTime()) / DAY)) : undefined;
    const reason = [lead.lostReason, lead.lostReasonDetail].filter(Boolean).join(' — ') || undefined;
    const wasLost = { stageName: stage.name, reason, at: lostAt, days };
    const out: ComebackOutcome = { wasLost, reopened: false, ownerId: lead.assignedTo ? String(lead.assignedTo) : null };

    const s = await getComebackSettings(tenantId);
    if (s.mode === 'flag_only') return out;
    if (s.mode === 'reopen_after_days' && days !== undefined && days < s.afterDays) return out;
    const target = await reopenStage(tenantId, s);
    if (!target) return out;

    // Owner: the same one, unless they left, nobody owns it, or it was lost long ago.
    const prev = lead.assignedTo ? String(lead.assignedTo) : null;
    const ownerOk = prev ? await ownerStillWorks(tenantId, prev) : false;
    const longAgo = s.reassignAfterDays > 0 && days !== undefined && days >= s.reassignAfterDays;
    if (!ownerOk || longAgo) {
      const before: any = await Lead.findById(lead._id).select('assignedTo assignment createdAt').lean();
      await Lead.updateOne({ _id: lead._id }, { $set: { assignedTo: null, 'assignment.assignedTo': null } });
      const { assignLead } = await import('./leadAssignmentService');
      const picked = await assignLead(tenantId, String(lead._id));
      if (picked) out.reassignedTo = picked;
      // Someone new has it: the old owner's time (and their first call) goes into the owner history.
      if (picked && prev && picked !== prev) {
        await Lead.updateOne({ _id: lead._id }, { $push: { 'assignment.previousAssignees': {
          userId: oid(prev), from: before?.assignment?.assignedAt || before?.createdAt || now, to: now, reason: 'came back after Lost',
          firstCallAt: before?.assignment?.firstCallAt || null,
        } } });
      }
      else if (prev && ownerOk) {
        // Lead Assignment picks nobody (manual mode): the counsellor who had it keeps it.
        await Lead.updateOne({ _id: lead._id }, { $set: { assignedTo: oid(prev), 'assignment.assignedTo': oid(prev) } });
      } else out.reassignedTo = null;
      out.ownerId = picked || (ownerOk ? prev : null);
    }

    const closed = `${stage.name}${reason ? ` · ${reason}` : ''}`.replace(/"/g, "'");
    const note = `🔁 Came back via ${how}. Was Lost (${closed})${lostAt ? ` on ${fmtDay(lostAt)}` : ''}${days !== undefined ? `, ${daysAgoText(days)}` : ''}. Reopened automatically.`;
    const actorId = out.ownerId || (lead.createdBy ? String(lead.createdBy) : String(tenantId));
    const { changeStage } = await import('./leadLifecycleService');
    await changeStage({
      tenantId, leadId: String(lead._id), stageId: String(target._id), note: note.slice(0, 2000), nextFollowUp: now,
      actor: { id: actorId, role: 'SYSTEM' }, source: 'reopen',
    });
    out.reopened = true;
    out.toStageName = target.name;
    return out;
  } catch (e: any) {
    console.warn('[lead-comeback] could not reopen the lead:', e?.message);
    return {};
  }
}

/**
 * A lead parked with the System counsellor enquired again (owner decision 2026-12-18): it goes to a
 * real counsellor as a fresh lead. Its notes and history stay; Lead Assignment picks the owner
 * (nobody, in manual mode, so it shows as unassigned) and it starts again in the reopen stage.
 */
async function comebackFromSystem(tenantId: string, lead: any, stage: any, how: string, now: Date): Promise<ComebackOutcome> {
  const systemId = String(lead.assignedTo);
  const out: ComebackOutcome = { reopened: false, ownerId: null, fromSystem: true };
  const before: any = await Lead.findById(lead._id).select('assignment createdAt').lean();
  await Lead.updateOne({ _id: lead._id }, {
    $set: { assignedTo: null, 'assignment.assignedTo': null, 'assignment.firstCallAt': null },
    $push: { 'assignment.previousAssignees': { userId: oid(systemId), from: before?.assignment?.assignedAt || before?.createdAt || now, to: now, reason: 'came back from System', firstCallAt: null } },
  });
  const { assignLead } = await import('./leadAssignmentService');
  const picked = await assignLead(tenantId, String(lead._id)).catch(() => null);
  out.reassignedTo = picked || null;
  out.ownerId = picked || null;

  const target = await reopenStage(tenantId, await getComebackSettings(tenantId));
  const sub: any = lead.subStageId ? await LeadSubStage.findById(lead.subStageId).select('name').lean() : null;
  const was = `${stage.name}${sub?.name ? ` › ${sub.name}` : ''}`.replace(/"/g, "'");
  const note = `🔁 Came back via ${how}. Was parked with the System counsellor (${was}). Given to a counsellor as a fresh lead.`;
  if (target) {
    const { changeStage } = await import('./leadLifecycleService');
    await changeStage({
      tenantId, leadId: String(lead._id), stageId: String(target._id), note, nextFollowUp: now,
      actor: { id: picked || (lead.createdBy ? String(lead.createdBy) : String(tenantId)), role: 'SYSTEM' }, source: 'reopen',
    });
    out.reopened = true;
    out.toStageName = target.name;
  } else {
    await Lead.updateOne({ _id: lead._id }, { $push: { activities: { type: 'note', description: note, createdAt: now } } });
  }
  return out;
}

// ── report ──────────────────────────────────────────────────────────────────

/**
 * "Came back after Lost" on the Lead Dashboard: comebacks in the dates, by campaign (or by channel
 * when there was no ad), how many were reopened, and how many of those leads have enrolled since.
 */
export async function comebackReport(tenantId: string, scope: Record<string, any>, from?: Date, to?: Date) {
  const tid = oid(tenantId);
  const at: any = from || to ? { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } : { $exists: true };
  const rows: any[] = await Lead.aggregate([
    { $match: { tenantId: tid, ...scope, 'reEnquiries.wasLost': true } },
    { $unwind: '$reEnquiries' },
    { $match: { 'reEnquiries.wasLost': true, 'reEnquiries.at': at } },
    { $project: {
      key: { $ifNull: ['$reEnquiries.campaignName', { $concat: ['channel:', { $ifNull: ['$reEnquiries.channel', 'other'] }] }] },
      reopened: { $cond: ['$reEnquiries.reopened', 1, 0] },
      enrolled: { $cond: [{ $and: ['$milestones.enrolledAt', { $gt: ['$milestones.enrolledAt', '$reEnquiries.at'] }] }, 1, 0] },
      days: '$reEnquiries.lostDays',
    } },
    { $group: { _id: '$key', count: { $sum: 1 }, reopened: { $sum: '$reopened' }, enrolled: { $sum: '$enrolled' }, avgDays: { $avg: '$days' } } },
    { $sort: { count: -1 } },
    { $limit: 50 },
  ]);
  const total = rows.reduce((n, r) => n + r.count, 0);
  return {
    total,
    reopened: rows.reduce((n, r) => n + r.reopened, 0),
    enrolled: rows.reduce((n, r) => n + r.enrolled, 0),
    rows: rows.map((r) => {
      const id = String(r._id || '');
      const isChannel = id.startsWith('channel:');
      return { campaign: isChannel ? null : id, channel: isChannel ? id.slice(8) : null, count: r.count, reopened: r.reopened, enrolled: r.enrolled, avgDaysLost: r.avgDays === null || r.avgDays === undefined ? null : Math.round(r.avgDays) };
    }),
  };
}
