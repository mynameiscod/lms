import { waitsForOutpero } from '../services/outperoPolicyService';
import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest, ApiResponse } from '../types';
import Lead from '../models/Lead';
import { validCallOutcomeCodes } from '../services/leadPicklistService';
import LeadStage from '../models/LeadStage';
import User from '../models/User';
import FollowUpReminder from '../models/FollowUpReminder';
import { closeOpenFollowUps, REPLACED_NOTE } from '../services/leadFollowUpService';
import Role from '../models/Role';
import AuditLog from '../models/AuditLog';
import { deleteLeadVisitorData, moveVisitorsToLead } from '../services/websiteTracking/link';
import bcryptjs from 'bcryptjs';
import XLSX from 'xlsx';
import { buildLeadScopeFilter, resolveLeadScope } from '../middleware/leadScope';
import { runUnscoped } from '../services/leadAccess';
import { initializeLeadStageHistory, recordStageTransition } from './leadStageHistoryController';
import { linkLeadToCampaign } from './adCampaignController';
import { scoreAndAssignLead } from '../services/leadScoringService';
import { applyPriority } from '../services/leadPriority/applyPriority';
import { sendLeadWelcomeWhatsApp } from '../services/whatsAppWelcomeService';
import { pushLeadStageChange } from '../services/googleSheetSyncService';
import { scheduleDripOnStageEntry } from '../services/whatsAppDripService';
import { changeStage, LifecycleError, StageChangeResult, enrolledStageFor } from '../services/leadLifecycleService';
import { isMilestone, milestoneFromLegacy } from '../config/leadMilestones';
import { LEAD_DATE_FIELDS, LEAD_REACHED_FIELDS, dateFieldForMilestone, ENQUIRED_DATE_FIELD } from '../config/leadDateBasis';
import { onCallLogged } from '../services/leadAutomationService';
import { listCounsellors, listCounsellorsWithLoad, isCounsellor, COUNSELLOR_RULE_TEXT } from '../services/leadCounsellorService';
import { cleanSeatDetails, sendSeatConfirmation } from '../services/seatConfirmationService';
import { isSystemCounsellor, afterHandedToSystem, systemCounsellorId, SYSTEM_FIRST_NAME, SYSTEM_LAST_NAME } from '../services/systemCounsellorService';
import { teamManagerIndex } from '../services/salesTeamService';
import { createMentions, parseMentionIds } from '../services/leadMentionService';
import { markOwnerCall, firstCallInfo, ownerPeriods } from '../services/leadFirstCallService';
import { savedOfficeHours } from '../services/workflow/officeHoursStore';

/** GET /leads/counsellors — who can be assigned leads (Super Admin, System Admin, BDM roles). */
/** GET /leads/team-managers: the Lead Dashboard's "Team manager" filter. */
export const getLeadTeamManagers = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { managers } = await teamManagerIndex(String(req.tenantId));
    res.json({ success: true, message: 'ok', data: managers.map((m) => ({ _id: m._id, name: m.name, team: m.teams.join(', ') })) });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to load team managers', error: error.message });
  }
};

export const getLeadCounsellors = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    // ?load=1 adds today's workload (new today, follow-ups due today, overdue) for the assign pickers.
    const withLoad = ['1', 'true'].includes(String((req.query as any)?.load || ''));
    // ?system=1 (lead list owner filter) adds the System counsellor last, to find the leads parked there.
    const withSystem = ['1', 'true'].includes(String((req.query as any)?.system || ''));
    let data: any[] = withLoad ? await listCounsellorsWithLoad(String(req.tenantId)) : await listCounsellors(String(req.tenantId));
    if (withSystem && !withLoad) {
      data = [...data, { _id: await systemCounsellorId(String(req.tenantId)), firstName: SYSTEM_FIRST_NAME, lastName: SYSTEM_LAST_NAME, email: '', role: 'STAFF', roleName: 'No follow-ups', isSystem: true }];
    }
    res.json({ success: true, message: 'ok', data });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to load counsellors', error: error.message });
  }
};
import leadAIService from '../services/leadAIService';
import { enqueueAICall } from '../services/aiCallQueueService';
import AICallConfig from '../models/AICallConfig';
import { reviveIfArchived } from '../services/leadArchiveService';
import StaffPresence from '../models/StaffPresence';
import { teamOverview, teamPerson } from '../services/teamActivityService';
import { istDay, istMinuteOfDay, istRange } from '../utils/istTime';
import { guessGender } from '../services/nameGender';

// Helper to create audit log entries
const auditLog = async (
  req: AuthenticatedRequest,
  action: string,
  details: string,
  targetId?: any,
  metadata?: Record<string, any>
) => {
  try {
    await AuditLog.create({
      tenantId: req.tenantId,
      userId: req.user!.id,
      action,
      module: 'LEAD',
      targetType: 'Lead',
      targetId,
      details,
      metadata,
      ipAddress: req.ip || req.headers['x-forwarded-for']
    });
  } catch (err) {
    console.error('[AuditLog] Failed to write:', err);
  }
};

// Helper to emit real-time events
const emitLeadEvent = (req: AuthenticatedRequest, event: string, data: any) => {
  const io = req.app.get('io');
  if (io && req.tenantId) {
    io.to(`tenant_${req.tenantId}`).emit(event, data);
  }
};

/**
 * The "which ad" and "enquired again" filters, shared by the list and its counts so both agree.
 * A lead belongs to an ad if it first came from it OR came back through it (a repeat enquiry).
 * adId and the flag are plain strings from the query, matched exactly: never interpreted as operators.
 */
export const adAndReEnquiryMatch = (q: any): Record<string, any> => {
  const out: Record<string, any> = {};
  const adId = typeof q?.adId === 'string' ? q.adId.trim() : '';
  if (adId.startsWith('form:')) {
    // Leads whose ad Meta did not tell us (another ad account): grouped by the lead form they filled in.
    out.$and = [{ 'sourceDetails.formId': adId.slice(5), 'sourceDetails.adId': { $in: [null, ''] } }];
  } else if (adId) out.$and = [{ $or: [{ 'sourceDetails.adId': adId }, { 'reEnquiries.adId': adId }] }];
  if (q?.reEnquiry === 'true') out.reEnquiryUnseen = true;
  return out;
};

/** Adds extra conditions to a filter WITHOUT replacing an $and the scope filter may already carry. */
const mergeMatch = (target: Record<string, any>, extra: Record<string, any>) => {
  const { $and, ...rest } = extra;
  Object.assign(target, rest);
  if ($and) target.$and = [...(target.$and || []), ...$and];
};

// Build common filter from query params, merged with scope filter
export const buildLeadFilter = (query: any, tenantId: string, scopeFilter: Record<string, any> = {}) => {
  const { stageId, source, assignedTo, search, dateFrom, dateTo, priority, hasPendingApproval, adId, reEnquiry, subStageId, course, campaign, followUp, reached, dateField } = query;
  // Archived leads are out of the working lists; Leads → Archive shows them.
  const filter: any = { tenantId, ...scopeFilter, archivedAt: null };
  if (stageId) filter.stageId = stageId;
  // getLeads resolves ?milestone= into these stage ids (needs a lookup, so it is done there).
  // Only ObjectIds the server put there count — strings arriving in the URL are ignored.
  const serverIds = (v: any) => Array.isArray(v) && v.every((x: any) => x instanceof mongoose.Types.ObjectId);
  if (!serverIds(query._milestoneStageIds)) delete query._milestoneStageIds;
  if (!serverIds(query._closedStageIds)) delete query._closedStageIds;
  if (!serverIds(query._lostStageIds)) delete query._lostStageIds;
  if (!serverIds(query._teamOwnerIds)) delete query._teamOwnerIds;
  // ?teamManager= (resolved by withTeamOwners): the leads of that manager and their team. Inside
  // $and, so it narrows what the viewer may see and never widens it.
  if (Array.isArray(query._teamOwnerIds)) mergeMatch(filter, { $and: [{ assignedTo: { $in: query._teamOwnerIds } }] });
  if (!stageId && Array.isArray(query._milestoneStageIds)) filter.stageId = { $in: query._milestoneStageIds };
  if (subStageId && mongoose.Types.ObjectId.isValid(String(subStageId))) filter.subStageId = subStageId;
  // ?gender= male | female | unknown (unknown includes leads not guessed yet).
  const g = String(query.gender || '');
  if (g === 'male' || g === 'female') mergeMatch(filter, { $and: [{ gender: g }] });
  else if (g === 'unknown') mergeMatch(filter, { $and: [{ gender: { $nin: ['male', 'female'] } }] });
  // "Reached Seat Reserved" = ever got there, so leads that went on to Enrolled are included (the funnel's count).
  const reachedPath = LEAD_REACHED_FIELDS[String(reached || '')];
  if (reachedPath) filter[reachedPath] = { $exists: true, $ne: null };
  const esc = (s: any) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (course) filter.courseInterest = new RegExp(esc(course), 'i');
  // Inside $and so the search box's own $or cannot overwrite it.
  // The picked campaign exactly (case and spaces aside), as Leads Analysis counts it: "FDE_Hyderabad" must
  // not also bring in "FDE_Hyderabad_2". Website/Google leads may have only utm_campaign (saved lowercase).
  if (campaign) {
    const rx = new RegExp(`^\\s*${esc(String(campaign).trim())}\\s*$`, 'i');
    const linked = Array.isArray(query._campaignIds) && query._campaignIds.length ? [{ campaignId: { $in: query._campaignIds } }] : [];
    mergeMatch(filter, { $and: [{ $or: [{ 'sourceDetails.campaignName': rx }, { 'utmParams.campaign': rx }, ...linked] }] });
  }
  // getLeads resolves ?openOnly=1 into these (lost / enrolled stages left out).
  // A Lost lead that enquired again and nobody has worked since stays in the open view (2026-12-11).
  if (!stageId && !query._milestoneStageIds && Array.isArray(query._closedStageIds)) {
    const lost = Array.isArray(query._lostStageIds) ? query._lostStageIds : [];
    if (lost.length) mergeMatch(filter, { $and: [{ $or: [{ stageId: { $nin: query._closedStageIds } }, { stageId: { $in: lost }, reEnquiryUnseen: true }] }] });
    else filter.stageId = { $nin: query._closedStageIds };
  }
  if (followUp) {
    const now = new Date();
    // "Today" is the India calendar day, whatever timezone the server runs in.
    const ist = new Date(now.getTime() + 330 * 60_000); ist.setUTCHours(0, 0, 0, 0);
    const dayStart = new Date(ist.getTime() - 330 * 60_000);
    const dayEnd = new Date(dayStart.getTime() + 86_400_000 - 1);
    if (followUp === 'overdue') filter.nextFollowUp = { $lt: now };
    else if (followUp === 'today') filter.nextFollowUp = { $gte: dayStart, $lte: dayEnd };
    else if (followUp === 'upcoming') filter.nextFollowUp = { $gt: dayEnd };
    else if (followUp === 'none') filter.nextFollowUp = null;
  }
  if (source) filter.source = source;
  if (assignedTo) filter.assignedTo = assignedTo;
  if (priority && ['hot', 'warm', 'cold'].includes(priority)) {
    filter.priority = priority;
  }
  if (hasPendingApproval === 'true') {
    filter['pendingApproval.stageId'] = { $exists: true };
  }
  mergeMatch(filter, adAndReEnquiryMatch(query));
  if (search) {
    const searchRegex = new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { name: searchRegex },
      { email: searchRegex },
      { phone: searchRegex },
      { courseInterest: searchRegex }
    ];
  }
  if (dateFrom || dateTo) {
    // What the dates mean: when the lead came in (default), or when a step happened ("Seat reserved on").
    const datePath = LEAD_DATE_FIELDS[String(dateField || '')] || 'createdAt';
    const range: any = {};
    // A bare YYYY-MM-DD is an IST calendar day, the same as the Lead Dashboard counts it —
    // otherwise "Today" in the table would run 05:30 to 05:30 IST and disagree with the cards.
    const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
    if (dateFrom) { const s = String(dateFrom); range.$gte = isDay(s) ? new Date(`${s}T00:00:00.000+05:30`) : new Date(s); }
    if (dateTo) {
      const s = String(dateTo);
      let endDate: Date;
      if (isDay(s)) endDate = new Date(`${s}T23:59:59.999+05:30`);
      else { endDate = new Date(s); endDate.setHours(23, 59, 59, 999); }
      range.$lte = endDate;
    }
    // "Came in or enquired again in these dates": a returning lead shows with today's new ones.
    if (dateField === ENQUIRED_DATE_FIELD) mergeMatch(filter, { $and: [{ $or: [{ createdAt: range }, { reEnquiries: { $elemMatch: { at: range } } }] }] });
    else filter[datePath] = range;
  }
  return filter;
};

/** ?teamManager=<userId> → the ids whose leads count as that manager's team (themselves + members). */
async function withTeamOwners(query: any, tenantId: string) {
  delete query._teamOwnerIds;
  const id = String(query.teamManager || '');
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const index = await teamManagerIndex(tenantId);
  query._teamOwnerIds = [...(index.owners.get(id) || new Set([id]))].map((x) => new mongoose.Types.ObjectId(x));
  return index;
}

/** Each lead's counsellor's team manager, for the list and the export. */
function attachTeamManagers(leads: any[], index: Awaited<ReturnType<typeof teamManagerIndex>>) {
  for (const l of leads) {
    const owner = l.assignedTo?._id || l.assignedTo;
    const ref = owner ? index.byUser.get(String(owner)) : undefined;
    l.teamManager = ref ? { _id: ref._id, name: ref.name, team: ref.teams.join(', ') } : null;
  }
}

/**
 * dateField=auto ("Happened in these dates"): the dates follow the step being looked at — "Reached
 * Seat Reserved" or a stage that means Seat Reserved → when the seat was reserved; no step → created.
 */
async function resolveAutoDateField(query: any, tenantId: string) {
  if (query.dateField !== 'auto') return;
  if (LEAD_REACHED_FIELDS[String(query.reached || '')]) { query.dateField = String(query.reached); return; }
  if (query.stageId && mongoose.Types.ObjectId.isValid(String(query.stageId))) {
    const st = await LeadStage.findOne({ _id: query.stageId, tenantId }).select('milestone category isLostStage').lean();
    query.dateField = st ? dateFieldForMilestone(milestoneFromLegacy(st as any)) : 'created';
    return;
  }
  // No step picked: when the lead came in, or came back (a repeat enquiry happened in the dates too).
  query.dateField = ENQUIRED_DATE_FIELD;
}

/**
 * The Lead Dashboard table's filter (its query params, the viewer's lead scope, archived left out).
 * Shared by the list and by "Bulk reassign → all leads matching the filters", so both pick the
 * same leads.
 */
export async function resolveLeadListFilter(req: AuthenticatedRequest, params: any, scope?: Record<string, any>) {
  const scopeFilter = scope || await buildLeadScopeFilter(req);
  const query: any = { ...(params || {}) };
  // Server-only keys are never taken from the request.
  for (const k of ['_milestoneStageIds', '_closedStageIds', '_lostStageIds', '_teamOwnerIds', '_campaignIds']) delete query[k];
  // A campaign added on the Campaigns page also brings in the leads filed under it there.
  if (query.campaign && typeof query.campaign === 'string') {
    const AdCampaign = (await import('../models/AdCampaign')).default;
    const esc = String(query.campaign).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`^\\s*${esc}\\s*$`, 'i');
    const ids = await AdCampaign.find({ tenantId: req.tenantId, $or: [{ utmCampaign: rx }, { name: rx }] }).distinct('_id');
    if (ids.length) query._campaignIds = ids;
  }
  const milestone = String(query.milestone || '');
  if (milestone && isMilestone(milestone)) {
    // Stages carrying this milestone (or, for stages saved before milestones, the one it is guessed from).
    const all = await LeadStage.find({ tenantId: req.tenantId }).select('milestone category isLostStage').lean();
    query._milestoneStageIds = all.filter((s: any) => milestoneFromLegacy(s) === milestone).map((s: any) => s._id);
  } else if (String(query.openOnly || '') === '1') {
    const all = await LeadStage.find({ tenantId: req.tenantId }).select('milestone category isLostStage').lean();
    query._closedStageIds = all.filter((s: any) => ['lost', 'enrolled'].includes(milestoneFromLegacy(s))).map((s: any) => s._id);
    query._lostStageIds = all.filter((s: any) => milestoneFromLegacy(s) === 'lost').map((s: any) => s._id);
  }
  await resolveAutoDateField(query, String(req.tenantId));
  const teamIndex = await withTeamOwners(query, String(req.tenantId));
  return { filter: buildLeadFilter(query, req.tenantId!, scopeFilter), teamIndex };
}

/** Only plain values reach the filter builder: an object or array (?stageId[$ne]=…) is dropped. */
export function plainListParams(raw: any): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (k.startsWith('_') || k.startsWith('$')) continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') out[k] = String(v);
  }
  return out;
}

const MAX_COUNT_SETS = 20;

/**
 * POST /leads/counts { sets: { <name>: <the list's query params> } } → { counts: { <name>: n } }.
 * The Lead Dashboard's tiles, funnel and tab counts: each one is counted with exactly the filter the
 * list uses for the same params (resolveLeadListFilter), so a number on the board always equals the
 * list you get by clicking it.
 */
export const getLeadCounts = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const sets = req.body?.sets;
    if (!sets || typeof sets !== 'object' || Array.isArray(sets)) return res.status(400).json({ success: false, message: 'sets is required' });
    const names = Object.keys(sets).filter((k) => /^[A-Za-z0-9_-]{1,40}$/.test(k));
    if (!names.length || names.length > MAX_COUNT_SETS) return res.status(400).json({ success: false, message: `Between 1 and ${MAX_COUNT_SETS} sets` });
    const scope = await buildLeadScopeFilter(req);
    const values = await Promise.all(names.map(async (n) => {
      const { filter } = await resolveLeadListFilter(req, plainListParams(sets[n]), scope);
      return Lead.countDocuments(filter);
    }));
    const counts: Record<string, number> = {};
    names.forEach((n, i) => { counts[n] = values[i]; });
    res.json({ success: true, message: 'ok', data: { counts } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to count leads', error: error.message });
  }
};

// Get all leads for tenant with filters + data scope
export const getLeads = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { page = '1', limit = '50', sort, dir } = req.query as Record<string, string>;
    const { filter, teamIndex: picked } = await resolveLeadListFilter(req, req.query);
    const teamIndex = picked || await teamManagerIndex(String(req.tenantId));

    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.min(500, Math.max(1, parseInt(limit as string, 10) || 50));
    const skip = (pageNum - 1) * limitNum;
    // Whitelisted sorts only. Missing values sort last for "soonest follow-up".
    const SORTS: Record<string, string> = {
      createdAt: 'createdAt', name: 'name', nextFollowUp: 'nextFollowUp', lastContactedAt: 'lastContactedAt',
      stageEnteredAt: 'stageEnteredAt', priority: 'score', lastEnquiryAt: 'lastEnquiryAt',
    };
    const sortField = SORTS[sort] || 'createdAt';
    const sortDir = dir === 'asc' ? 1 : -1;
    const sortSpec: Record<string, 1 | -1> = { [sortField]: sortDir, _id: sortDir };

    const [leads, total] = await Promise.all([
      // The timeline and AI-call logs grow with every action and are not shown in the list —
      // leaving them out keeps the page the same size however long a lead's history gets.
      Lead.find(filter)
        .select('-activities -aiCallLogs')
        .populate('stageId', 'name color order')
        .populate('subStageId', 'name color')
        .populate('reasonId', 'name')
        .populate('assignedTo', 'firstName lastName email')
        .populate('createdBy', 'firstName lastName')
        .sort(sortSpec)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Lead.countDocuments(filter)
    ]);

    const scope = await resolveLeadScope(req);
    attachTeamManagers(leads, teamIndex);
    // "Called 12 min after assigned" under Last contact: the current owner's own speed.
    const oh = await savedOfficeHours(String(req.tenantId)).catch(() => null);
    const now = new Date();
    for (const l of leads as any[]) l.firstCall = firstCallInfo(l, oh, now);

    res.json({
      success: true,
      message: 'Leads fetched',
      data: { leads, total, page: pageNum, totalPages: Math.ceil(total / limitNum), scope }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to fetch leads', error: error.message });
  }
};

// Export leads as CSV (scope-filtered)
export const exportLeads = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scopeFilter = await buildLeadScopeFilter(req);
    const exportQuery: any = { ...req.query };
    await resolveAutoDateField(exportQuery, String(req.tenantId));
    const teamIndex = (await withTeamOwners(exportQuery, String(req.tenantId))) || await teamManagerIndex(String(req.tenantId));
    const filter = buildLeadFilter(exportQuery, req.tenantId!, scopeFilter);

    const leads = await Lead.find(filter)
      .populate('stageId', 'name')
      .populate('assignedTo', 'firstName lastName email')
      .populate('createdBy', 'firstName lastName')
      .sort({ createdAt: -1 })
      .lean();
    attachTeamManagers(leads, teamIndex);

    // P5: Enhanced export headers
    const headers = [
      'Name', 'Email', 'Phone', 'Source', 'Course Interest',
      'Stage', 'Priority', 'Score',
      'Assigned To', 'Team Manager', 'Next Follow-up', 'Notes',
      'Language', 'Payment Status', 'Fee Quote (₹)', 'Discount (₹)',
      'Activity Count', 'Last Contact Date',
      'Total Calls', 'Connected Calls',
      'Created At', 'Updated At',
    ];

    const rows = leads.map((lead: any) => {
      const activities = lead.activities || [];
      const callActivities = activities.filter((a: any) => a.type === 'call');
      const connectedCalls = callActivities.filter((a: any) => a.callOutcome === 'connected').length;
      const lastActivity = activities.length > 0 ? activities[activities.length - 1]?.createdAt : undefined;

      return [
        lead.name || '',
        lead.email || '',
        lead.phone || '',
        lead.source || '',
        (lead.courseInterest || []).join('; '),
        lead.stageId?.name || '',
        lead.priority || '',
        lead.score || 0,
        lead.assignedTo ? `${lead.assignedTo.firstName} ${lead.assignedTo.lastName}` : '',
        lead.teamManager?.name || '',
        lead.nextFollowUp ? new Date(lead.nextFollowUp).toISOString().split('T')[0] : '',
        lead.notes || '',
        lead.language || 'english',
        lead.paymentStatus || 'not_started',
        lead.feeQuote || '',
        lead.feeDiscount || '',
        activities.length,
        lastActivity ? new Date(lastActivity).toISOString().split('T')[0] : '',
        callActivities.length,
        connectedCalls,
        new Date(lead.createdAt).toISOString().split('T')[0],
        new Date(lead.updatedAt).toISOString().split('T')[0],
      ];
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);

    // Auto-width columns
    const colWidths = headers.map((h, i) => ({
      wch: Math.max(h.length, ...rows.map(r => String(r[i] || '').length), 10)
    }));
    ws['!cols'] = colWidths;

    // P5: Add a summary sheet
    const total = leads.length;
    const converted = leads.filter((l: any) => l.convertedStudentId).length;
    const byStage: Record<string, number> = {};
    leads.forEach((l: any) => {
      const s = l.stageId?.name || 'Unknown';
      byStage[s] = (byStage[s] || 0) + 1;
    });
    const summaryData = [
      ['Export Summary', ''],
      ['Generated At', new Date().toISOString()],
      ['Total Leads', total],
      ['Converted', converted],
      ['Conversion Rate', total > 0 ? `${((converted / total) * 100).toFixed(1)}%` : '0%'],
      ['', ''],
      ['Stage Breakdown', ''],
      ...Object.entries(byStage).map(([stage, count]) => [stage, count]),
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
    wsSummary['!cols'] = [{ wch: 25 }, { wch: 20 }];

    XLSX.utils.book_append_sheet(wb, ws, 'Leads');
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename=leads_export_${new Date().toISOString().split('T')[0]}.xlsx`);
    res.end(buf);
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to export leads', error: error.message });
  }
};

// Import leads from CSV
export const importLeads = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { csvData } = req.body;
    if (!csvData || typeof csvData !== 'string') {
      return res.status(400).json({ success: false, message: 'CSV data is required' });
    }

    // Parse CSV
    const lines = csvData.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) {
      return res.status(400).json({ success: false, message: 'CSV must have a header row and at least one data row' });
    }

    // Parse header
    const headerLine = lines[0];
    const headers = parseCSVLine(headerLine).map(h => h.toLowerCase().trim());

    // Map header names to field keys
    const fieldMap: Record<string, string> = {
      'name': 'name', 'email': 'email', 'phone': 'phone',
      'source': 'source', 'course interest': 'courseInterest',
      'notes': 'notes', 'next follow-up': 'nextFollowUp', 'next followup': 'nextFollowUp'
    };

    // Get first stage for default
    const firstStage = await LeadStage.findOne({ tenantId: req.tenantId, isActive: true }).sort({ order: 1 });
    if (!firstStage) {
      return res.status(400).json({ success: false, message: 'No lead stages configured' });
    }

    let imported = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (let i = 1; i < lines.length; i++) {
      try {
        const values = parseCSVLine(lines[i]);
        const row: Record<string, string> = {};
        headers.forEach((h, idx) => {
          const key = fieldMap[h];
          if (key && idx < values.length) {
            row[key] = values[idx].trim();
          }
        });

        if (!row.name || !row.phone) {
          skipped++;
          errors.push(`Row ${i + 1}: Missing name or phone`);
          continue;
        }

        await Lead.create({
          name: row.name,
          email: row.email || undefined,
          phone: row.phone,
          source: row.source || 'other',
          courseInterest: row.courseInterest ? row.courseInterest.split(';').map(s => s.trim()).filter(Boolean) : [],
          notes: row.notes || '',
          nextFollowUp: row.nextFollowUp || undefined,
          stageId: firstStage._id,
          tenantId: req.tenantId,
          createdBy: req.user!.id,
          activities: [{ type: 'created', description: 'Imported from CSV', createdBy: req.user!.id, createdAt: new Date() }]
        });
        imported++;
      } catch (rowErr: any) {
        skipped++;
        errors.push(`Row ${i + 1}: ${rowErr.message}`);
      }
    }

    res.json({
      success: true,
      message: `Imported ${imported} leads${skipped > 0 ? `, skipped ${skipped}` : ''}`,
      data: { imported, skipped, errors: errors.slice(0, 10) }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to import leads', error: error.message });
  }
};

// Helper to parse a CSV line respecting quoted fields
function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        result.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
  }
  result.push(current);
  return result;
}

// Get a single lead by ID (scope-enforced)
export const getLeadById = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const scopeFilter = await buildLeadScopeFilter(req);
    const lead = await Lead.findOne({ _id: req.params.leadId, tenantId: req.tenantId, ...scopeFilter })
      .populate('stageId', 'name color order')
      .populate('subStageId', 'name color')
      .populate('reasonId', 'name')
      .populate('assignedTo', 'firstName lastName email')
      .populate('createdBy', 'firstName lastName')
      .populate('activities.createdBy', 'firstName lastName')
      // The lead page's "Lead Assignment" card: who assigned the current owner, and earlier owners.
      .populate('assignment.assignedBy', 'firstName lastName')
      .populate('assignment.previousAssignees.userId', 'firstName lastName');

    if (!lead) {
      return res.status(404).json({ success: false, message: 'Lead not found' });
    }

    // Track first telecaller view + fire-and-forget AI summary on first view
    const isFirstView = !lead.telecallerMetrics?.firstViewedAt;
    if (isFirstView) {
      Lead.findByIdAndUpdate(lead._id, {
        $set: { 'telecallerMetrics.firstViewedAt': new Date() },
      }).exec().catch(console.error);
      // Generate AI summary asynchronously on first view
      leadAIService.getOrGenerateSummary(lead._id as mongoose.Types.ObjectId).catch(console.error);
    }

    // The lead page's "Owners": every owner, when they got it and their own first call.
    const data: any = lead.toJSON();
    const names = new Map<string, string>();
    const addName = (u: any) => { if (u && u._id && (u.firstName || u.lastName)) names.set(String(u._id), `${u.firstName || ''} ${u.lastName || ''}`.trim()); };
    addName(data.assignedTo);
    for (const p of data.assignment?.previousAssignees || []) addName(p.userId);
    const oh = await savedOfficeHours(String(req.tenantId)).catch(() => null);
    data.owners = ownerPeriods(data, names, oh);

    res.json({ success: true, message: 'Lead fetched', data });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to fetch lead', error: error.message });
  }
};

// Create a new lead
export const createLead = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { name, email, phone, courseInterest, source, stageId, assignedTo, nextFollowUp, notes, customFields, utmParams, campaignId, priority } = req.body;

    if (!name || !phone) {
      return res.status(400).json({ success: false, message: 'Name and phone are required' });
    }

    // If no stageId provided, use the first stage (lowest order)
    let resolvedStageId = stageId;
    let resolvedStageName = '';
    if (!resolvedStageId) {
      const firstStage = await LeadStage.findOne({ tenantId: req.tenantId, isActive: true }).sort({ order: 1 });
      if (!firstStage) {
        return res.status(400).json({ success: false, message: 'No lead stages configured. Please set up lead stages first.' });
      }
      resolvedStageId = firstStage._id;
      resolvedStageName = firstStage.name;
    } else {
      const stage = await LeadStage.findById(resolvedStageId);
      resolvedStageName = stage?.name || 'Unknown';
    }

    // Duplicate phone check — last 10 digits match
    const lastTen = phone.replace(/\D/g, '').slice(-10);
    if (lastTen) {
      // Checked against every lead, even for a campaign-limited person (who must not add a second copy of
      // a lead they cannot see) — they are told it exists, nothing more.
      const dup = await runUnscoped(() => Lead.findOne({
        tenantId: req.tenantId,
        phone: { $regex: lastTen + '$' }
      }).lean());
      if (dup && (req as any).leadCampaignLimited) {
        return res.status(409).json({ success: false, message: 'A lead with this phone number already exists' });
      }
      if (dup) {
        // An archived lead with this number comes back rather than being duplicated.
        const restored = (dup as any).archivedAt ? await reviveIfArchived((dup as any)._id, 'added again by hand') : false;
        return res.status(409).json({
          success: false,
          message: restored
            ? 'This number belonged to an archived lead, which has been restored. Open it instead of adding a new one.'
            : 'A lead with this phone number already exists',
          data: { existingLeadId: (dup as any)._id, restored }
        });
      }
    }

    const lead = await Lead.create({
      name,
      email,
      phone,
      courseInterest: courseInterest || [],
      source: source || 'other',
      stageId: resolvedStageId,
      assignedTo,
      nextFollowUp,
      notes: notes || '',
      customFields: customFields || {},
      campaignId: campaignId || undefined,
      utmParams: utmParams || undefined,
      priority: priority || 'cold',
      tenantId: req.tenantId,
      createdBy: req.user!.id,
      activities: [{
        type: 'created',
        description: 'Lead created',
        createdBy: req.user!.id,
        createdAt: new Date()
      }]
    });

    // Initialize stage history for time tracking
    await initializeLeadStageHistory(
      lead._id as mongoose.Types.ObjectId,
      resolvedStageId,
      resolvedStageName,
      req.user!.id as unknown as mongoose.Types.ObjectId,
      req.tenantId as unknown as mongoose.Types.ObjectId
    );

    // Auto-link to campaign based on UTM params
    if (utmParams && (utmParams.source || utmParams.campaign)) {
      await linkLeadToCampaign(
        lead._id as mongoose.Types.ObjectId,
        utmParams,
        req.tenantId as unknown as mongoose.Types.ObjectId
      );
    }

    // Score the lead (priority + eligibility). Assignment is separate — see the Lead create hook.
    try {
      console.log(`[LEAD-CREATE] ===== SCORING START for lead ${lead._id} =====`);
      // Source and priority are what scoring turns on; the name and phone are the person.
      // The id above is enough to find them when a scoring run needs investigating.
      console.log(`[LEAD-CREATE] Lead data: source="${lead.source}", priority="${lead.priority}"`);
      console.log(`[LEAD-CREATE] CustomFields type: ${lead.customFields?.constructor?.name}, value:`, lead.customFields instanceof Map ? Object.fromEntries(lead.customFields) : lead.customFields);
      console.log(`[LEAD-CREATE] TenantId: ${req.tenantId}`);
      const scoringResult = await scoreAndAssignLead(lead, req.tenantId as unknown as mongoose.Types.ObjectId);
      console.log(`[LEAD-CREATE] ===== SCORING RESULT: score=${scoringResult.score}, priority=${scoringResult.priority}, eligibility=${scoringResult.eligibility}${scoringResult.assignedTo ? `, auto-assigned=${scoringResult.assignedTo}` : ''} =====`);
    } catch (scoringError) {
      console.error('[LEAD-CREATE] Scoring FAILED:', scoringError);
    }

    // Send WhatsApp welcome message if configured for this source
    sendLeadWelcomeWhatsApp(name, phone, source || 'other', req.tenantId!).catch(err =>
      console.error('[LEAD-CREATE] WhatsApp welcome failed:', err)
    );

    // Assignment: the Lead model's create hook runs the one assignment engine (leadAssignmentService).

    // AI Voice Qualification call — enqueue if enabled for this tenant (fire-and-forget)
    AICallConfig.findOne({ tenantId: req.tenantId, enabled: true })
      .then(cfg => {
        if (cfg && !waitsForOutpero(lead, req.tenantId!)) {
          Lead.findByIdAndUpdate(lead._id, { aiCallStatus: 'pending' }).exec().catch(() => {});
          enqueueAICall(lead._id.toString(), req.tenantId!, 1).catch(err =>
            console.error('[LEAD-CREATE] AI call enqueue failed:', err)
          );
        }
      })
      .catch(err => console.error('[LEAD-CREATE] AI config lookup failed:', err));

    const populated = await Lead.findById(lead._id)
      .populate('stageId', 'name color order')
      .populate('assignedTo', 'firstName lastName email')
      .populate('createdBy', 'firstName lastName')
      .populate('campaignId', 'name platform');

    // Audit log
    await auditLog(req, 'CREATE', `Lead created: ${name}`, lead._id, { name, phone, source, utmParams });

    // Real-time notification
    emitLeadEvent(req, 'lead_created', populated);

    // Hot lead real-time alert — emit only to the staff room, not to students (the priority as scored, not as typed)
    if (((populated as any)?.priority || lead.priority) === 'hot') {
      const io = req.app.get('io');
      if (io) {
        io.to(`staff_${req.tenantId}`).emit('hot_lead_created', {
          leadId: lead._id,
          leadName: name,
          phone,
          source,
          score: lead.score,
        });
      }
    }

    // Notify assigned user if different from creator
    if (assignedTo && String(assignedTo) !== String(req.user!.id)) {
      const io = req.app.get('io');
      if (io) {
        io.to(`staff_${req.tenantId}`).emit('lead_assigned', {
          leadId: lead._id,
          leadName: name,
          assignedTo,
          assignedBy: req.user!.id
        });
      }
    }

    res.status(201).json({ success: true, message: 'Lead created', data: populated });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to create lead', error: error.message });
  }
};

/** The edit form's "interest" fields, as dotted $set keys — only known keys and values get through. */
function interestSet(i: any): Record<string, any> {
  if (!i || typeof i !== 'object') return {};
  const out: Record<string, any> = {};
  const pick = (k: string, ok: string[]) => { if (ok.includes(i[k])) out[`interests.${k}`] = i[k]; };
  pick('mode', ['online', 'offline', 'hybrid', 'undecided']);
  pick('urgency', ['immediate', 'soon', 'exploring']);
  pick('affordability', ['ready', 'needs_emi', 'budget_concern', 'unknown']);
  for (const k of ['placement', 'demoInterest', 'campusVisitInterest']) if (typeof i[k] === 'boolean') out[`interests.${k}`] = i[k];
  if (typeof i.location === 'string') out['interests.location'] = i.location.trim().slice(0, 120);
  if (Array.isArray(i.technologies)) out['interests.technologies'] = i.technologies.map(String).map((x: string) => x.trim()).filter(Boolean).slice(0, 20);
  return out;
}

// Update a lead (scope-enforced)
/**
 * Gender on an edit: Male / Female is a person's choice and stays; 'auto' hands it back to the
 * name guess. A renamed lead whose gender was guessed is guessed again (the save hook is skipped here).
 */
function genderSet(gender: any, name: any, current: any): Record<string, any> {
  if (gender === 'male' || gender === 'female') return { gender, genderSource: 'set' };
  const renamed = name && String(name) !== String(current?.name || '');
  if (gender === 'auto' || (renamed && current?.genderSource !== 'set')) return { gender: guessGender(String(name || current?.name || '')), genderSource: 'guessed' };
  return {};
}

export const updateLead = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { leadId } = req.params;
    const { name, email, phone, courseInterest, source, stageId, assignedTo, nextFollowUp, notes, interestConcerns, notInterestedReason, customFields, priority, demoBookedAt, demoNotes, interests, language, gender } = req.body;

    const scopeFilter = await buildLeadScopeFilter(req);

    // Fetch the current lead first so we can detect assignedTo changes
    const currentLead = await Lead.findOne({ _id: leadId, tenantId: req.tenantId, ...scopeFilter })
      .populate('assignedTo', 'firstName lastName');

    if (!currentLead) {
      return res.status(404).json({ success: false, message: 'Lead not found' });
    }

    const oldAssignedToId = currentLead.assignedTo ? String((currentLead.assignedTo as any)._id) : null;
    const newAssignedToId = assignedTo !== undefined ? (assignedTo || null) : oldAssignedToId;
    // Edit lead sends the follow-up date on every save. Only a CHANGED date counts (bug 2026-12-19: an
    // untouched form wrote an old date back over the follow-up set with Change, so the list said overdue).
    const fuNew = nextFollowUp ? new Date(nextFollowUp) : null;
    if (fuNew && Number.isNaN(fuNew.getTime())) return res.status(400).json({ success: false, message: 'Invalid follow-up date' });
    const fuOld = currentLead.nextFollowUp ? new Date(currentLead.nextFollowUp).getTime() : null;
    const fuChanged = nextFollowUp !== undefined && (fuNew ? fuOld === null || Math.abs(fuNew.getTime() - fuOld) >= 60_000 : fuOld !== null);
    // A NEW owner must be a counsellor (admins or a BDM role). Keeping the current owner is always fine.
    if (newAssignedToId && String(newAssignedToId) !== String(oldAssignedToId || '') && !(await isCounsellor(String(req.tenantId), String(newAssignedToId)))) {
      return res.status(400).json({ success: false, message: COUNSELLOR_RULE_TEXT });
    }
    const oldStageId = currentLead.stageId ? String(currentLead.stageId) : null;
    const stageChanged = stageId && String(stageId) !== oldStageId;

    // A stage change from the edit form goes through the same rules as everywhere else
    // (tenant check, reason, lost-stage approval, history). Done first so a refused move
    // leaves the rest of the lead untouched.
    let stagePending = false;
    if (stageChanged) {
      try {
        const r = await changeStage({
          tenantId: String(req.tenantId), leadId: String(leadId), stageId: String(stageId),
          reasonText: notInterestedReason, actor: { id: String(req.user!.id), role: req.user!.role },
          source: 'edit', scope: scopeFilter,
        });
        stagePending = r.status === 'pending_approval';
      } catch (e: any) {
        if (e instanceof LifecycleError) return res.status(e.status).json({ success: false, message: e.message });
        throw e;
      }
    }

    const lead = await Lead.findOneAndUpdate(
      { _id: leadId, tenantId: req.tenantId, ...scopeFilter },
      {
        ...(name && { name }),
        ...(email !== undefined && { email }),
        ...(phone && { phone }),
        ...(courseInterest && { courseInterest }),
        ...(source && { source }),
        ...(assignedTo !== undefined && { assignedTo: assignedTo || null }),
        // keep the assignment record in step, so a reassign is never undone by a stale 'assignment.assignedTo'
        ...(assignedTo !== undefined && String(assignedTo || '') !== String(oldAssignedToId || '') && { 'assignment.assignedTo': assignedTo || null, 'assignment.assignedBy': req.user!.id, 'assignment.assignedAt': new Date(), 'assignment.firstCallAt': null, 'assignment.bulkRunId': null }),
        ...(fuChanged && { nextFollowUp: fuNew }),
        ...(notes !== undefined && { notes }),
        ...(interestConcerns !== undefined && { interestConcerns }),
        ...(notInterestedReason !== undefined && { notInterestedReason }),
        ...(customFields !== undefined && { customFields }),
        // Priority: "auto" hands it back to the rules; a changed value is a person's choice and is kept.
        ...(priority !== undefined && priority !== 'auto' && priority !== currentLead.priority && ['hot', 'warm', 'cold'].includes(priority)
          && { priority, score: ({ hot: 3, warm: 2, cold: 1 } as any)[priority], priorityManual: { by: req.user!.id, at: new Date() } }),
        ...(priority === 'auto' && { priorityManual: null }),
        ...(demoBookedAt !== undefined && { demoBookedAt: demoBookedAt || null }),
        ...(demoNotes !== undefined && { demoNotes }),
        ...(language !== undefined && ['english', 'telugu', 'hindi'].includes(language) && { language }),
        ...genderSet(gender, name, currentLead),
        ...interestSet(interests),
        // Owner history (2026-12-12): keep who had the lead before, for the Assignments history.
        ...(assignedTo !== undefined && oldAssignedToId && String(assignedTo || '') !== String(oldAssignedToId) && {
          $push: { 'assignment.previousAssignees': { userId: oldAssignedToId, from: (currentLead as any).assignment?.assignedAt || currentLead.createdAt, to: new Date(), reason: 'reassigned', firstCallAt: (currentLead as any).assignment?.firstCallAt || null } },
        }),
      },
      { new: true, runValidators: true }
    )
      .populate('stageId', 'name color order')
      .populate('assignedTo', 'firstName lastName email')
      .populate('createdBy', 'firstName lastName');

    if (!lead) {
      return res.status(404).json({ success: false, message: 'Lead not found' });
    }

    // A changed follow-up date is a real follow-up: it replaces the open ones (one next step per lead),
    // the same as "Schedule follow-up". Emptied: the open ones are closed. The lead's date then follows
    // the tasks (models/FollowUpReminder.ts → syncLeadNextFollowUp).
    if (fuChanged) {
      try {
        if (fuNew) {
          const owner = (lead.assignedTo as any)?._id || lead.assignedTo || req.user!.id;
          const t = await FollowUpReminder.create({ tenantId: req.tenantId, leadId: lead._id, assignedTo: owner, createdBy: req.user!.id, type: 'call', title: `Follow up with ${lead.name}`, description: 'Set in Edit lead', scheduledAt: fuNew, priority: 'medium', status: 'scheduled' } as any);
          await closeOpenFollowUps(req.tenantId, lead._id, t._id, REPLACED_NOTE);
        } else {
          await closeOpenFollowUps(req.tenantId, lead._id, null, 'Closed: the follow-up date was cleared in Edit lead');
        }
      } catch (e: any) { console.error('[lead] follow-up from Edit lead failed:', e?.message); }
    }

    // Details that decide priority changed, or it was handed back to Automatic: decide again
    // (a hand-picked priority is left alone — applyPriority skips it).
    if (priority === 'auto' || customFields !== undefined || courseInterest) {
      const r = await applyPriority(lead._id, req.tenantId);
      if (r.decision && !r.skipped) {
        const p: any = await Lead.findById(lead._id).select('priority score priorityAuto priorityManual').lean();
        Object.assign(lead, { priority: p?.priority, score: p?.score, priorityAuto: p?.priorityAuto, priorityManual: p?.priorityManual });
      }
    }

    // If assignedTo changed, record it as an activity in the timeline
    if (assignedTo !== undefined && String(newAssignedToId || '') !== String(oldAssignedToId || '')) {
      let assigneeLabel = 'Unassigned';
      if (newAssignedToId) {
        const newUser = await User.findById(newAssignedToId).select('firstName lastName');
        if (newUser) assigneeLabel = `${(newUser as any).firstName} ${(newUser as any).lastName}`;
      }
      const actorUser = await User.findById(req.user!.id).select('firstName lastName');
      const actorName = actorUser ? `${(actorUser as any).firstName} ${(actorUser as any).lastName}` : 'Someone';
      await Lead.findByIdAndUpdate(leadId, {
        $push: {
          activities: {
            type: 'assignment',
            description: newAssignedToId
              ? `Lead assigned to ${assigneeLabel} by ${actorName}`
              : `Lead unassigned by ${actorName}`,
            createdBy: req.user!.id,
            createdAt: new Date(),
            metadata: { from: oldAssignedToId, to: newAssignedToId }
          }
        }
      });
      // Given to the System counsellor: nobody calls it, so its follow-ups end here.
      if (newAssignedToId && await isSystemCounsellor(String(req.tenantId), newAssignedToId)) {
        await afterHandedToSystem(String(req.tenantId), [leadId]);
        (lead as any).nextFollowUp = null;
      }
    }

    await auditLog(req, 'UPDATE', `Lead updated: ${lead.name}`, lead._id);
    emitLeadEvent(req, 'lead_updated', lead);

    res.json({
      success: true,
      message: stagePending ? 'Lead updated. The stage change is waiting for manager approval.' : 'Lead updated',
      data: lead,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to update lead', error: error.message });
  }
};

/** Re-read a lead the way the stage endpoints return it. */
const populateForStage = (id: any) => Lead.findById(id)
  .populate('stageId', 'name color order')
  .populate('subStageId', 'name color')
  .populate('reasonId', 'name')
  .populate('assignedTo', 'firstName lastName email')
  .populate('createdBy', 'firstName lastName');

/** Send a lifecycle result (or error) the way the client expects. */
async function respondStageChange(req: AuthenticatedRequest, res: Response, result: StageChangeResult, approvedByManager = false) {
  const lead = result.lead;
  if (result.status === 'pending_approval') {
    const io = req.app.get('io');
    if (io) {
      io.to(`staff_${req.tenantId}`).emit('stage_approval_requested', {
        leadId: lead._id, leadName: lead.name, requestedStage: result.toStageName,
        requestedBy: req.user!.id, reason: lead.pendingApproval?.reason,
      });
    }
    return res.status(202).json({ success: true, message: `Stage change to "${result.toStageName}" requires manager approval`, data: { pendingApproval: true } });
  }
  const populated = await populateForStage(lead._id);
  if (result.status === 'moved') {
    await auditLog(req, 'STAGE_CHANGE', `Lead "${lead.name}" moved from "${result.fromStageName}" to "${result.toStageName}"${approvedByManager ? ' (manager approved)' : ''}`, lead._id, { from: result.fromStageName, to: result.toStageName });
    emitLeadEvent(req, 'lead_stage_changed', populated);
  }
  const seat = result.seatEmail;
  const message = result.status === 'unchanged' ? 'Nothing changed'
    : seat ? (seat.sent ? `Lead stage updated. Seat confirmation emailed to ${seat.to}.` : `Lead stage updated, but the seat confirmation email failed (${seat.error}). Use Resend on the lead page.`)
    : 'Lead stage updated';
  return res.json({ success: true, message, data: populated, ...(seat ? { seatEmail: seat } : {}) } as any);
}

/** POST /leads/:leadId/seat-confirmation/resend  { email? } — send the seat confirmation again. */
export const resendSeatConfirmation = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const lead: any = await Lead.findOne({ _id: req.params.leadId, tenantId: req.tenantId, ...(await buildLeadScopeFilter(req)) }).select('seatConfirmation').lean();
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });
    if (!lead.seatConfirmation?.amountPaid) return res.status(400).json({ success: false, message: 'This lead has no seat reservation details yet: move it to Seat Reserved › Reservation paid first' });
    let email: string | undefined;
    if (req.body?.email) {
      try { email = cleanSeatDetails({ email: req.body.email, amountPaid: 1, course: 'x' }).email; }
      catch (e: any) { return res.status(400).json({ success: false, message: e.message }); }
    }
    const out = await sendSeatConfirmation(String(req.tenantId), lead._id, String(req.user!.id), email);
    if (!out.sent) return res.status(502).json({ success: false, message: `The email could not be sent: ${out.error}` });
    const fresh: any = await Lead.findById(lead._id).select('seatConfirmation email').lean();
    return res.json({ success: true, message: `Seat confirmation sent to ${out.to}`, data: fresh });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: 'Failed to resend', error: error.message });
  }
};

const stageError = (res: Response, error: any, fallback: string) =>
  error instanceof LifecycleError
    ? res.status(error.status).json({ success: false, message: error.message, ...(error.code ? { code: error.code } : {}) } as any)
    : res.status(500).json({ success: false, message: fallback, error: error.message });

// Change lead stage (scope-enforced). Body: stageId, subStageId?, reasonId?, reasonDetail?,
// note?, nextFollowUp?, and the legacy typed reason as notInterestedReason / reason.
export const changeLeadStage = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { stageId, subStageId, reasonId, reasonDetail, note, nextFollowUp, notInterestedReason, reason } = req.body;
    const result = await changeStage({
      tenantId: String(req.tenantId), leadId: req.params.leadId, stageId, subStageId, reasonId,
      reasonText: notInterestedReason || reason, reasonDetail, note, nextFollowUp,
      actor: { id: String(req.user!.id), role: req.user!.role }, source: 'manual',
      scope: await buildLeadScopeFilter(req), overrideNoContact: req.body.overrideNoContact === true,
      seatDetails: req.body.seatDetails || null,
    });
    // "@Kavitha please follow up" in the note: tell the people tagged.
    if (note && req.body.mentions) {
      await createMentions({ tenantId: String(req.tenantId), leadId: req.params.leadId, fromUserId: String(req.user!.id), userIds: parseMentionIds(req.body.mentions), text: String(note), source: 'stage_change' })
        .catch((e: any) => console.error('[tags] stage-change tag failed', e?.message));
    }
    return respondStageChange(req, res, result);
  } catch (error: any) {
    return stageError(res, error, 'Failed to change stage');
  }
};

// Approve (or reject) a pending stage change requested by a non-admin user
export const approveStageChange = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { leadId } = req.params;
    const { approved, rejectReason } = req.body;

    const lead = await Lead.findOne({ _id: leadId, tenantId: req.tenantId }).populate('stageId', 'name');
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });

    const pending = (lead as any).pendingApproval;
    if (!pending?.stageId) {
      return res.status(400).json({ success: false, message: 'No pending stage change for this lead' });
    }

    if (!approved) {
      (lead as any).pendingApproval = undefined;
      lead.activities.push({
        type: 'status_change',
        description: `Stage change to "${pending.stageName}" was rejected by manager${rejectReason ? `: ${rejectReason}` : ''}`,
        createdBy: req.user!.id as any,
        createdAt: new Date(),
      });
      await lead.save();
      emitLeadEvent(req, 'lead_stage_approval_rejected', { leadId: lead._id, leadName: lead.name, stageName: pending.stageName });
      return res.json({ success: true, message: 'Stage change rejected', data: {} });
    }

    // Apply exactly what the counsellor asked for (sub-stage, reason, note, follow-up).
    const result = await changeStage({
      tenantId: String(req.tenantId), leadId: String(lead._id), stageId: String(pending.stageId),
      subStageId: pending.subStageId ? String(pending.subStageId) : undefined,
      reasonId: pending.reasonId ? String(pending.reasonId) : undefined,
      reasonText: pending.reasonId ? undefined : pending.reason,
      reasonDetail: pending.reasonDetail, note: pending.note, nextFollowUp: pending.nextFollowUp,
      actor: { id: String(req.user!.id), role: req.user!.role }, source: 'approval',
    });
    return respondStageChange(req, res, result, true);
  } catch (error: any) {
    return stageError(res, error, 'Failed to approve stage change');
  }
};

// Add activity to a lead
const OPEN_CALL_WINDOW_MS = 30 * 60 * 1000;
const CLICK_DEDUPE_MS = 2 * 60 * 1000;

/**
 * A button press that counts as one action in Team Activity straight away (labelled as started, not as a result).
 * A second press within two minutes is the same attempt, so a double click cannot inflate the count. Saving the
 * outcome (call) or sending a message (WhatsApp) completes this entry instead of adding another.
 */
const recordClick = (type: 'call' | 'whatsapp', description: string, marker: 'dialed' | 'opened') =>
  async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
    try {
      const { leadId } = req.params;
      const now = new Date();
      const scopeFilter = await buildLeadScopeFilter(req);
      const lead = await Lead.findOne({ _id: leadId, tenantId: req.tenantId, ...scopeFilter }).select('telecallerMetrics activities');
      if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });

      const mine = String(req.user!.id);
      const recent = (lead.activities || []).some((a: any) =>
        a.type === type && a.metadata?.[marker] === true && String(a.createdBy) === mine && now.getTime() - new Date(a.createdAt).getTime() < CLICK_DEDUPE_MS);
      if (recent) return res.json({ success: true, message: 'Already logged', data: { logged: false } });

      const $set: any = { 'telecallerMetrics.lastActionAt': now, reEnquiryUnseen: false };
      if (!lead.telecallerMetrics?.firstActionAt) $set['telecallerMetrics.firstActionAt'] = now;
      if (type === 'call' && !lead.telecallerMetrics?.firstCallAt) $set['telecallerMetrics.firstCallAt'] = now;
      await Lead.updateOne({ _id: leadId, tenantId: req.tenantId }, {
        $push: { activities: { type, description, createdBy: req.user!.id as any, createdAt: now, metadata: { [marker]: true } } },
        $set,
        $inc: { 'telecallerMetrics.totalActions': 1 },
      });
      if (type === 'call') await markOwnerCall(req.tenantId, leadId, req.user!.id, now);
      res.json({ success: true, message: 'Logged', data: { logged: true } });
    } catch (error: any) {
      res.status(500).json({ success: false, message: 'Failed to log the action', error: error.message });
    }
  };

/** POST /leads/:leadId/call-click: the Call button was pressed. */
export const logCallClick = recordClick('call', 'Call started (dialler opened). Outcome not recorded yet.', 'dialed');
/** POST /leads/:leadId/whatsapp-click: the WhatsApp button was pressed. */
export const logWhatsAppClick = recordClick('whatsapp', 'WhatsApp opened. No message sent yet.', 'opened');

/**
 * POST /leads/heartbeat: the app tells us once a minute that this person is really working in it (input in the last
 * two minutes, tab in front). One distinct minute is counted once, so repeated notes cannot inflate the time.
 */
export const staffHeartbeat = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    if (!req.user || (req.user as any).role === 'STUDENT') return res.json({ success: true, message: 'ignored' });
    const now = new Date();
    const day = istDay(now); const minute = istMinuteOfDay(now);
    const leadId = typeof req.body?.leadId === 'string' && /^[a-f0-9]{24}$/.test(req.body.leadId) ? req.body.leadId : '';
    const inc: any = { activeSeconds: 60 };
    if (leadId) inc[`leadSeconds.${leadId}`] = 60;
    try {
      await StaffPresence.updateOne(
        { tenantId: new mongoose.Types.ObjectId(String(req.tenantId)), userId: new mongoose.Types.ObjectId(String(req.user.id)), day, slots: { $ne: minute } },
        { $addToSet: { slots: minute }, $inc: inc, $min: { firstSeenAt: now }, $max: { lastSeenAt: now } },
        { upsert: true },
      );
    } catch (e: any) {
      // The minute was already counted (the unique day row exists): nothing to add.
      if (e?.code !== 11000) throw e;
    }
    res.json({ success: true, message: 'ok' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'heartbeat failed', error: error.message });
  }
};

/** GET /leads/team-activity/overview?from&to: the full per-person report. */
export const getTeamOverview = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { from, to } = req.query as any;
    res.json({ success: true, message: 'Team overview fetched', data: await teamOverview(String(req.tenantId), from, to) });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to build the team overview', error: error.message });
  }
};

/** GET /leads/team-activity/person?userId&date: one person's day. */
export const getTeamPerson = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { userId, date } = req.query as any;
    if (typeof userId !== 'string' || !/^[a-f0-9]{24}$/.test(userId)) return res.status(400).json({ success: false, message: 'userId is required' });
    res.json({ success: true, message: 'Person day fetched', data: await teamPerson(String(req.tenantId), userId, date) });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to build the person day', error: error.message });
  }
};

export const addLeadActivity = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { leadId } = req.params;
    const { type, description, callOutcome, callDuration, callStatus, disposition } = req.body;

    if (!type || !description) {
      return res.status(400).json({ success: false, message: 'Activity type and description are required' });
    }

    const validTypes = ['note', 'call', 'email', 'whatsapp', 'status_change', 'assignment'];
    if (!validTypes.includes(type)) {
      return res.status(400).json({ success: false, message: `Invalid activity type. Must be one of: ${validTypes.join(', ')}` });
    }

    // Built-in outcomes plus the institute's own call-outcome list.
    const validCallOutcomes = await validCallOutcomeCodes(String(req.tenantId));
    if (type === 'call' && callOutcome && !validCallOutcomes.has(callOutcome)) {
      return res.status(400).json({ success: false, message: `Invalid call outcome. Must be one of: ${[...validCallOutcomes].join(', ')}` });
    }

    const activityData: any = {
      type,
      description,
      createdBy: req.user!.id,
      createdAt: new Date()
    };
    if (type === 'call') {
      if (callOutcome) activityData.callOutcome = callOutcome;
      if (callDuration !== undefined) activityData.callDuration = callDuration;
      if (callStatus) activityData.callStatus = callStatus;
    }
    if (disposition) activityData.disposition = disposition;
    // Attach uploaded recording URL if a file was provided
    if (req.file) {
      activityData.recordingUrl = `/uploads/recordings/${req.file.filename}`;
    }

    const now = new Date();
    const scopeFilter = await buildLeadScopeFilter(req);
    // "@Kavitha please follow up" in what they wrote: tell the people tagged (after the activity is saved).
    const tagFromActivity = async (): Promise<number> => {
      if (!req.body.mentions) return 0;
      return createMentions({ tenantId: String(req.tenantId), leadId, fromUserId: String(req.user!.id), userIds: parseMentionIds(req.body.mentions), text: String(description), source: type === 'note' ? 'note' : 'activity' })
        .catch((e: any) => { console.error('[tags] activity tag failed', e?.message); return 0; });
    };

    // Check if firstActionAt needs to be set
    const existing = await Lead.findOne({ _id: leadId, tenantId: req.tenantId, ...scopeFilter }).select('telecallerMetrics activities');

    // A call the person started with the Call button (one entry already counted in Team Activity) is completed
    // in place when they record how it went, so one call is never counted twice.
    if (type === 'call' && existing) {
      const mine = String(req.user!.id);
      const since = now.getTime() - OPEN_CALL_WINDOW_MS;
      let idx = -1;
      (existing.activities || []).forEach((a: any, i: number) => {
        // Also a call Callyzer already filled in from the phone with a guessed outcome: the person's answer wins.
        const open = (a.metadata?.dialed === true && !a.callOutcome) || a.metadata?.callyzerAutoOutcome === true;
        if (a.type === 'call' && open && String(a.createdBy) === mine && new Date(a.createdAt).getTime() >= since) idx = i;
      });
      if (idx >= 0) {
        const prev: any = (existing.activities as any)[idx];
        // Keep what Callyzer attached (its ids for the call and recording); the person's description replaces the guess.
        const meta = { ...(prev.metadata || {}), dialed: false, startedAt: prev.metadata?.startedAt || prev.createdAt, callyzerAutoOutcome: false };
        const $set: any = { [`activities.${idx}.description`]: description, [`activities.${idx}.metadata`]: meta, 'telecallerMetrics.lastActionAt': now, reEnquiryUnseen: false };
        if (activityData.callOutcome) $set[`activities.${idx}.callOutcome`] = activityData.callOutcome;
        if (activityData.callDuration !== undefined) $set[`activities.${idx}.callDuration`] = activityData.callDuration;
        if (activityData.callStatus) $set[`activities.${idx}.callStatus`] = activityData.callStatus;
        if (activityData.recordingUrl) $set[`activities.${idx}.recordingUrl`] = activityData.recordingUrl;
        if (disposition) $set[`activities.${idx}.disposition`] = disposition;
        $set.lastContactedAt = now;
        if (activityData.callOutcome) $set.lastCallOutcome = activityData.callOutcome;
        const done = await Lead.findOneAndUpdate({ _id: leadId, tenantId: req.tenantId, ...scopeFilter }, { $set }, { new: true })
          .populate('stageId', 'name color order')
          .populate('assignedTo', 'firstName lastName email')
          .populate('activities.createdBy', 'firstName lastName');
        if (done) {
          await markOwnerCall(req.tenantId, leadId, req.user!.id, new Date(prev.createdAt));
          if (activityData.callOutcome) onCallLogged(String(req.tenantId), done._id, activityData.callOutcome, (existing.activities as any)[idx]._id).catch(() => {});
          await tagFromActivity();
          return res.json({ success: true, message: 'Activity added', data: done });
        }
      }
    }
    const metricsUpdate: any = { 'telecallerMetrics.lastActionAt': now };
    if (!existing?.telecallerMetrics?.firstActionAt) {
      metricsUpdate['telecallerMetrics.firstActionAt'] = now;
    }
    if (['call', 'whatsapp', 'email'].includes(type)) metricsUpdate.lastContactedAt = now;
    if (type === 'call' && activityData.callOutcome) metricsUpdate.lastCallOutcome = activityData.callOutcome;

    const lead = await Lead.findOneAndUpdate(
      { _id: leadId, tenantId: req.tenantId, ...scopeFilter },
      {
        $push: { activities: activityData },
        // Working the lead after a repeat enquiry clears the "Enquired again" flag.
        $set: { ...metricsUpdate, ...(['call', 'note', 'whatsapp', 'email'].includes(type) ? { reEnquiryUnseen: false } : {}) },
        $inc: { 'telecallerMetrics.totalActions': 1 },
      },
      { new: true }
    )
      .populate('stageId', 'name color order')
      .populate('assignedTo', 'firstName lastName email')
      .populate('activities.createdBy', 'firstName lastName');

    if (!lead) {
      return res.status(404).json({ success: false, message: 'Lead not found' });
    }
    if (type === 'call') await markOwnerCall(req.tenantId, leadId, req.user!.id, now);
    // Automation: schedule the next try after an unanswered call (if switched on).
    if (type === 'call' && activityData.callOutcome) {
      const added: any = lead.activities[lead.activities.length - 1];
      onCallLogged(String(req.tenantId), lead._id, activityData.callOutcome, added?._id).catch(() => {});
    }
    const tagged = await tagFromActivity();
    if (tagged) {
      // Return the lead with the "Tagged …" lines the tags just added.
      const fresh = await Lead.findById(lead._id).populate('stageId', 'name color order').populate('assignedTo', 'firstName lastName email').populate('activities.createdBy', 'firstName lastName');
      return res.json({ success: true, message: 'Activity added', data: fresh || lead });
    }

    res.json({ success: true, message: 'Activity added', data: lead });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to add activity', error: error.message });
  }
};

// Delete a lead (scope-enforced)
export const deleteLead = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const scopeFilter = await buildLeadScopeFilter(req);
    const result = await Lead.findOneAndDelete({ _id: req.params.leadId, tenantId: req.tenantId, ...scopeFilter });
    if (!result) {
      return res.status(404).json({ success: false, message: 'Lead not found' });
    }
    const deletedLead = result as any;
    // Tracked website visits are kept only as long as the lead.
    await deleteLeadVisitorData(req.tenantId, deletedLead._id, deletedLead.visitorId).catch((e) => console.error('[deleteLead] website visits', e));
    await auditLog(req, 'DELETE', `Lead deleted: ${deletedLead.name}`, deletedLead._id);
    emitLeadEvent(req, 'lead_deleted', { _id: deletedLead._id });
    res.json({ success: true, message: 'Lead deleted' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to delete lead', error: error.message });
  }
};

// Get lead analytics/summary (scope-filtered, supports optional UI filters)
export const getLeadAnalytics = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const scopeFilter = await buildLeadScopeFilter(req);
    const baseMatch: any = { tenantId: new mongoose.Types.ObjectId(String(req.tenantId)), ...scopeFilter };
    // All Leads asks for activeOnly so its counts match its (archive-free) table; reports leave it off.
    if ((req.query as any).activeOnly === '1') baseMatch.archivedAt = null;

    // Apply optional UI filters so stats reflect the same subset as the table
    const { stageId, source, assignedTo, priority, search, dateFrom, dateTo } = req.query as Record<string, string>;
    if (stageId) baseMatch.stageId = new (require('mongoose').Types.ObjectId)(stageId);
    if (source) baseMatch.source = source;
    if (assignedTo) baseMatch.assignedTo = new (require('mongoose').Types.ObjectId)(assignedTo);
    if (priority) baseMatch.priority = priority;
    if (search) baseMatch.$or = [
      { name: { $regex: search, $options: 'i' } },
      { phone: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } }
    ];
    mergeMatch(baseMatch, adAndReEnquiryMatch(req.query));
    if (dateFrom || dateTo) {
      baseMatch.createdAt = {};
      if (dateFrom) baseMatch.createdAt.$gte = new Date(dateFrom);
      if (dateTo) baseMatch.createdAt.$lte = new Date(dateTo + 'T23:59:59.999Z');
    }

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const [
      stageStats,
      sourceStats,
      priorityStats,
      totalLeads,
      todayFollowUps,
      newLeadsToday,
      newLeadsTodayBySource,
      callsTodayByAssigneeResult
    ] = await Promise.all([
      Lead.aggregate([
        { $match: baseMatch },
        { $group: { _id: '$stageId', count: { $sum: 1 } } }
      ]),
      Lead.aggregate([
        { $match: baseMatch },
        { $group: { _id: '$source', count: { $sum: 1 } } }
      ]),
      Lead.aggregate([
        { $match: baseMatch },
        { $group: { _id: '$priority', count: { $sum: 1 } } }
      ]),
      Lead.countDocuments(baseMatch),
      Lead.countDocuments({
        ...baseMatch,
        nextFollowUp: {
          $gte: todayStart,
          $lte: todayEnd
        }
      }),
      Lead.countDocuments({
        ...baseMatch,
        createdAt: {
          $gte: todayStart,
          $lte: todayEnd
        }
      }),
      Lead.aggregate([
        { $match: { ...baseMatch, createdAt: { $gte: todayStart, $lte: todayEnd } } },
        { $group: { _id: '$source', count: { $sum: 1 } } }
      ]),
      Lead.aggregate([
        { $match: baseMatch },
        { $unwind: '$activities' },
        { $match: {
          'activities.type': 'call',
          'activities.createdAt': { $gte: todayStart, $lte: todayEnd }
        } },
        { $group: { _id: { $ifNull: ['$assignedTo', 'unassigned'] }, count: { $sum: 1 } } }
      ])
    ]);

    const callsToday = (callsTodayByAssigneeResult || []).reduce((sum: number, c: any) => sum + (c.count || 0), 0);

    // Build stageData from ALL stages (not just those with leads) so every
    // configured stats card gets a count, even if currently 0.
    // stageId is always serialised as a plain string to guarantee lookup matches.
    const stages = await LeadStage.find({ tenantId: req.tenantId }).sort({ order: 1 });
    const stageCountMap: Record<string, number> = stageStats.reduce((acc: Record<string, number>, s: any) => {
      if (s._id) acc[s._id.toString()] = s.count;
      return acc;
    }, {});
    const stageData = stages.map((stage: any) => ({
      stageId: stage._id.toString(),
      name: stage.name,
      color: stage.color,
      count: stageCountMap[stage._id.toString()] || 0
    }));

    res.json({
      success: true,
      message: 'Analytics fetched',
      data: {
        totalLeads,
        todayFollowUps,
        callsToday,
        newLeadsToday,
        stageData,
        sourceStats: sourceStats.map((s: any) => ({ source: s._id || 'other', count: s.count })),
        priorityStats: priorityStats.map((p: any) => ({ priority: p._id || 'unknown', count: p.count })),
        newLeadsTodayBySource: newLeadsTodayBySource.map((s: any) => ({ source: s._id || 'other', count: s.count })),
        callsTodayByAssignee: (callsTodayByAssigneeResult || []).map((c: any) => ({ assignedTo: c._id ? String(c._id) : 'unassigned', count: c.count }))
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to fetch analytics', error: error.message });
  }
};

// Manager Board — per-employee lead stats (scope-filtered)
export const getManagerBoard = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    // Get all stages
    const stages = await LeadStage.find({ tenantId: req.tenantId, isActive: true }).sort({ order: 1 }).lean();

    const scope = await resolveLeadScope(req);

    // Get custom roles that have lead-related permissions
    const leadPermissions = ['view_leads', 'create_leads', 'edit_leads', 'manage_leads', 'assign_leads'];
    const rolesWithLeadPerms = await Role.find({
      tenantId: req.tenantId,
      permissions: { $in: leadPermissions }
    }).select('_id').lean();
    const roleIds = rolesWithLeadPerms.map(r => r._id);

    // Get staff who can have leads assigned — includes:
    // 1. Users with TENANT_ADMIN, INSTRUCTOR, or STAFF roles
    // 2. Users with custom roles that have lead permissions
    let staffFilter: any = {
      tenantId: req.tenantId,
      isActive: true,
      $or: [
        { role: { $in: ['TENANT_ADMIN', 'INSTRUCTOR', 'STAFF'] } },
        { customRoleId: { $in: roleIds } }
      ]
    };
    if (scope === 'TEAM') {
      // Manager sees only their direct reports + themselves
      staffFilter = {
        ...staffFilter,
        $and: [
          { $or: staffFilter.$or },
          { $or: [{ managerId: req.user!.id }, { _id: req.user!.id }] }
        ]
      };
      delete staffFilter.$or;
    } else if (scope === 'OWN' || scope === 'CAMPAIGNS') {
      staffFilter._id = req.user!.id;
    }

    const staffUsers = await User.find(staffFilter).select('firstName lastName email role customRoleId').lean();

    const scopeFilter = await buildLeadScopeFilter(req);
    const baseMatch: any = { tenantId: new mongoose.Types.ObjectId(String(req.tenantId)), ...scopeFilter };

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    // Aggregate leads per assignee per stage
    const leadsByAssignee = await Lead.aggregate([
      { $match: baseMatch },
      {
        $group: {
          _id: { assignedTo: '$assignedTo', stageId: '$stageId' },
          count: { $sum: 1 }
        }
      }
    ]);

    // Count today's follow-ups per assignee
    const followUpsByAssignee = await Lead.aggregate([
      {
        $match: {
          ...baseMatch,
          nextFollowUp: { $gte: today, $lte: todayEnd }
        }
      },
      { $group: { _id: '$assignedTo', count: { $sum: 1 } } }
    ]);

    // Count overdue follow-ups per assignee
    const overdueByAssignee = await Lead.aggregate([
      {
        $match: {
          ...baseMatch,
          nextFollowUp: { $lt: today, $ne: null }
        }
      },
      { $group: { _id: '$assignedTo', count: { $sum: 1 } } }
    ]);

    // Count completed follow-ups today per assignee
    const completedTodayByAssignee = await FollowUpReminder.aggregate([
      {
        $match: {
          tenantId: new mongoose.Types.ObjectId(String(req.tenantId)),
          status: 'completed',
          completedAt: { $gte: today, $lte: todayEnd }
        }
      },
      { $group: { _id: '$assignedTo', count: { $sum: 1 } } }
    ]);

    // Build per-employee data
    const stageMap = stages.reduce((acc: any, s: any) => {
      acc[s._id.toString()] = { name: s.name, color: s.color, order: s.order };
      return acc;
    }, {});

    const followUpMap: Record<string, number> = {};
    followUpsByAssignee.forEach((f: any) => { followUpMap[String(f._id || 'unassigned')] = f.count; });

    const overdueMap: Record<string, number> = {};
    overdueByAssignee.forEach((o: any) => { overdueMap[String(o._id || 'unassigned')] = o.count; });

    const completedTodayMap: Record<string, number> = {};
    completedTodayByAssignee.forEach((c: any) => { if (c._id) completedTodayMap[String(c._id)] = c.count; });

    // Group counts by assignee
    const assigneeData: Record<string, { total: number; stages: Record<string, number> }> = {};
    leadsByAssignee.forEach((item: any) => {
      const aId = String(item._id.assignedTo || 'unassigned');
      const sId = String(item._id.stageId);
      if (!assigneeData[aId]) assigneeData[aId] = { total: 0, stages: {} };
      assigneeData[aId].total += item.count;
      assigneeData[aId].stages[sId] = item.count;
    });

    // Build final response
    const employees = staffUsers.map((user: any) => {
      const uid = user._id.toString();
      const data = assigneeData[uid] || { total: 0, stages: {} };
      return {
        _id: uid,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role: user.role,
        totalLeads: data.total,
        todayFollowUps: followUpMap[uid] || 0,
        overdueFollowUps: overdueMap[uid] || 0,
        completedToday: completedTodayMap[uid] || 0,
        stageBreakdown: stages.map((s: any) => ({
          stageId: s._id.toString(),
          name: s.name,
          color: s.color,
          count: data.stages[s._id.toString()] || 0
        }))
      };
    });

    // Add unassigned bucket
    const unassignedData = assigneeData['unassigned'] || { total: 0, stages: {} };
    if (unassignedData.total > 0) {
      employees.push({
        _id: 'unassigned',
        firstName: 'Unassigned',
        lastName: '',
        email: '',
        role: '',
        totalLeads: unassignedData.total,
        todayFollowUps: followUpMap['unassigned'] || 0,
        overdueFollowUps: overdueMap['unassigned'] || 0,
        completedToday: 0,
        stageBreakdown: stages.map((s: any) => ({
          stageId: s._id.toString(),
          name: s.name,
          color: s.color,
          count: unassignedData.stages[s._id.toString()] || 0
        }))
      });
    }

    // Sort: most leads first
    employees.sort((a: any, b: any) => b.totalLeads - a.totalLeads);

    res.json({
      success: true,
      message: 'Manager board data fetched',
      data: { employees, stages }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to fetch manager board', error: error.message });
  }
};

// Convert lead to student
export const convertToStudent = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { leadId } = req.params;
    const { password } = req.body;

    const lead = await Lead.findOne({ _id: leadId, tenantId: req.tenantId });
    if (!lead) {
      return res.status(404).json({ success: false, message: 'Lead not found' });
    }

    if (lead.convertedStudentId) {
      return res.status(400).json({ success: false, message: 'Lead has already been converted to a student' });
    }

    if (!lead.email) {
      return res.status(400).json({ success: false, message: 'Lead must have an email to convert to student' });
    }

    // Check if user with this email already exists
    const existingUser = await User.findOne({ email: lead.email });
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'A user with this email already exists' });
    }

    // Split name into first and last
    const nameParts = lead.name.trim().split(/\s+/);
    const firstName = nameParts[0];
    const lastName = nameParts.slice(1).join(' ') || firstName;

    // Create student user
    const student = await User.create({
      email: lead.email,
      firstName,
      lastName,
      password: password || 'Welcome@123',
      role: 'STUDENT',
      tenantId: req.tenantId,
      phone: lead.phone,
      isActive: true,
      profileComplete: false
    });

    lead.convertedStudentId = student._id;
    lead.activities.push({
      type: 'note',
      description: `Converted to student: ${student.firstName} ${student.lastName} (${student.email})`,
      createdBy: req.user!.id as any,
      createdAt: new Date(),
      metadata: { studentId: student._id }
    });
    await lead.save();
    // LMS Refer & Earn: a referred lead that becomes a student moves its referral to "joined".
    import('../services/referralService').then((m) => m.syncForStudent(String(student._id))).catch(() => {});

    // Move to the institute's "enrolled" stage (by milestone; legacy name "Converted" as fallback).
    const enrolledStage = await enrolledStageFor(String(req.tenantId));
    if (enrolledStage && String(enrolledStage._id) !== String(lead.stageId)) {
      await changeStage({
        tenantId: String(req.tenantId), leadId: String(lead._id), stageId: String(enrolledStage._id),
        actor: { id: String(req.user!.id), role: req.user!.role }, source: 'convert',
      }).catch(err => console.error('[LEAD] convert stage move failed:', err?.message));
    }

    const populated = await Lead.findById(lead._id)
      .populate('stageId', 'name color order')
      .populate('assignedTo', 'firstName lastName email')
      .populate('createdBy', 'firstName lastName');

    res.json({ success: true, message: 'Lead converted to student successfully', data: { lead: populated, student } });

    await auditLog(req, 'CONVERT', `Lead "${lead.name}" converted to student ${student.email}`, lead._id, { studentId: student._id });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to convert lead', error: error.message });
  }
};

// ===================== AUDIT LOGS =====================

export const getLeadAuditLogs = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { page = '1', limit = '50', leadId } = req.query;
    const pageNum = parseInt(page as string, 10);
    const limitNum = parseInt(limit as string, 10);

    const filter: any = { tenantId: req.tenantId, module: 'LEAD' };
    if (leadId) filter.targetId = leadId;

    const [logs, total] = await Promise.all([
      AuditLog.find(filter)
        .populate('userId', 'firstName lastName email')
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      AuditLog.countDocuments(filter)
    ]);

    res.json({
      success: true,
      message: 'Audit logs fetched',
      data: { logs, total, page: pageNum, totalPages: Math.ceil(total / limitNum) }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to fetch audit logs', error: error.message });
  }
};

// ===================== TELECALLER PERFORMANCE =====================

export const getMyPerformance = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const userId = req.user!.id;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    // This week (Monday start)
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - today.getDay() + 1);
    if (today.getDay() === 0) weekStart.setDate(weekStart.getDate() - 7);

    // This month
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);

    // Aggregation $match does NOT auto-cast strings to ObjectId (unlike Mongoose
    // queries) — cast explicitly or every activity match returns 0.
    const tenantOid = new mongoose.Types.ObjectId(req.tenantId as string);
    const userOid = new mongoose.Types.ObjectId(userId);

    const [
      totalAssigned,
      todayFollowUps,
      overdueFollowUps,
      todayActivities,
      weekActivities,
      monthActivities,
      stageBreakdown,
      recentActivities
    ] = await Promise.all([
      Lead.countDocuments({ tenantId: req.tenantId, assignedTo: userId, archivedAt: null }),
      Lead.countDocuments({ tenantId: req.tenantId, assignedTo: userId, archivedAt: null, nextFollowUp: { $gte: today, $lte: todayEnd } }),
      Lead.countDocuments({ tenantId: req.tenantId, assignedTo: userId, archivedAt: null, nextFollowUp: { $lt: today, $ne: null } }),
      // Count ALL activities today by this user across all tenant leads
      Lead.aggregate([
        { $match: { tenantId: tenantOid } },
        { $unwind: '$activities' },
        { $match: { 'activities.createdBy': userOid, 'activities.createdAt': { $gte: today, $lte: todayEnd } } },
        { $count: 'count' }
      ]),
      Lead.aggregate([
        { $match: { tenantId: tenantOid } },
        { $unwind: '$activities' },
        { $match: { 'activities.createdBy': userOid, 'activities.createdAt': { $gte: weekStart } } },
        { $count: 'count' }
      ]),
      Lead.aggregate([
        { $match: { tenantId: tenantOid } },
        { $unwind: '$activities' },
        { $match: { 'activities.createdBy': userOid, 'activities.createdAt': { $gte: monthStart } } },
        { $count: 'count' }
      ]),
      Lead.aggregate([
        { $match: { tenantId: tenantOid, assignedTo: userOid } },
        { $group: { _id: '$stageId', count: { $sum: 1 } } }
      ]),
      // Last 10 activities by this user across all leads
      Lead.aggregate([
        { $match: { tenantId: tenantOid } },
        { $unwind: '$activities' },
        { $match: { 'activities.createdBy': userOid } },
        { $sort: { 'activities.createdAt': -1 } },
        { $limit: 10 },
        { $project: { leadName: '$name', leadId: '$_id', activity: '$activities' } }
      ])
    ]);

    // Map stage names
    const stages = await LeadStage.find({ tenantId: req.tenantId }).lean();
    const stageMap: Record<string, string> = {};
    stages.forEach((s: any) => { stageMap[s._id.toString()] = s.name; });

    // Today's breakdown by activity type
    const todayTypeBreakdown = await Lead.aggregate([
      { $match: { tenantId: tenantOid } },
      { $unwind: '$activities' },
      { $match: { 'activities.createdBy': userOid, 'activities.createdAt': { $gte: today, $lte: todayEnd } } },
      { $group: { _id: '$activities.type', count: { $sum: 1 } } }
    ]);
    const todayByType: Record<string, number> = {};
    todayTypeBreakdown.forEach((t: any) => {
      const key = t._id || 'other';
      todayByType[key] = (todayByType[key] || 0) + t.count;
    });
    // Alias: widget reads "stage_change" but activities are logged as "status_change"
    if (todayByType.status_change) todayByType.stage_change = (todayByType.stage_change || 0) + todayByType.status_change;

    // Count unique leads touched today
    const uniqueleadsTouchedToday = await Lead.aggregate([
      { $match: { tenantId: tenantOid } },
      { $unwind: '$activities' },
      { $match: { 'activities.createdBy': userOid, 'activities.createdAt': { $gte: today, $lte: todayEnd } } },
      { $group: { _id: '$_id' } },
      { $count: 'count' }
    ]);

    res.json({
      success: true,
      message: 'Performance data fetched',
      data: {
        totalAssigned,
        todayFollowUps,
        overdueFollowUps,
        todayActivities: todayActivities[0]?.count || 0,
        weekActivities: weekActivities[0]?.count || 0,
        monthActivities: monthActivities[0]?.count || 0,
        todayByType,
        uniqueleadsTouchedToday: uniqueleadsTouchedToday[0]?.count || 0,
        stageBreakdown: stageBreakdown.map((s: any) => ({
          stageId: s._id,
          name: stageMap[s._id?.toString()] || 'Unknown',
          count: s.count
        })),
        recentActivities
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to fetch performance data', error: error.message });
  }
};

// ===================== TEAM ACTIVITY REPORT (per-person, daily) =====================

export const getTeamActivity = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const tenantOid = new mongoose.Types.ObjectId(req.tenantId as string);
    const { date, from, to } = req.query as any;

    // Days are Indian days, whatever timezone the server runs in.
    const { start, end } = (from || to) ? istRange(from, to) : istRange(date, date);

    const rows = await Lead.aggregate([
      { $match: { tenantId: tenantOid } },
      { $unwind: '$activities' },
      { $match: { 'activities.createdAt': { $gte: start, $lte: end } } },
      {
        $group: {
          _id: '$activities.createdBy',
          total: { $sum: 1 },
          call: { $sum: { $cond: [{ $eq: ['$activities.type', 'call'] }, 1, 0] } },
          whatsapp: { $sum: { $cond: [{ $eq: ['$activities.type', 'whatsapp'] }, 1, 0] } },
          note: { $sum: { $cond: [{ $eq: ['$activities.type', 'note'] }, 1, 0] } },
          email: { $sum: { $cond: [{ $eq: ['$activities.type', 'email'] }, 1, 0] } },
          stageMoves: { $sum: { $cond: [{ $in: ['$activities.type', ['status_change', 'stage_change']] }, 1, 0] } },
          leads: { $addToSet: '$_id' },
        },
      },
      { $sort: { total: -1 } },
    ]);

    const userIds = rows.map((r: any) => r._id).filter(Boolean);
    const users = await User.find({ _id: { $in: userIds } }).select('firstName lastName email role').lean();
    const userMap: Record<string, any> = {};
    users.forEach((u: any) => { userMap[String(u._id)] = u; });

    const data = rows.map((r: any) => {
      const u = userMap[String(r._id)];
      return {
        userId: r._id ? String(r._id) : null,
        name: u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email : 'Unknown / System',
        email: u?.email || '',
        role: u?.role || '',
        total: r.total,
        call: r.call,
        whatsapp: r.whatsapp,
        note: r.note,
        email_count: r.email,
        stageMoves: r.stageMoves,
        leadsTouched: (r.leads || []).length,
      };
    });

    const totals = data.reduce((acc: any, r: any) => ({
      total: acc.total + r.total, call: acc.call + r.call, whatsapp: acc.whatsapp + r.whatsapp,
      note: acc.note + r.note, stageMoves: acc.stageMoves + r.stageMoves,
    }), { total: 0, call: 0, whatsapp: 0, note: 0, stageMoves: 0 });

    res.json({ success: true, message: 'Team activity fetched', data: { rows: data, totals, range: { start, end } } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to fetch team activity', error: error.message });
  }
};

// ===================== TEAM ACTIVITY DRILL-DOWN =====================
// Returns the individual activities (with lead details) behind a clicked metric
// on the Team Activity page — e.g. clicking a member's "Calls" count lists every
// call they logged in the period, with the lead it was on.

export const getTeamActivityDetails = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const tenantOid = new mongoose.Types.ObjectId(req.tenantId as string);
    const { date, from, to, userId, type } = req.query as any;

    // Days are Indian days, whatever timezone the server runs in.
    const { start, end } = (from || to) ? istRange(from, to) : istRange(date, date);

    // Map the clicked metric to the underlying activity type(s).
    // 'total' / 'leadsTouched' => no type filter (all activities).
    const typeFilter: Record<string, string[]> = {
      call: ['call'],
      whatsapp: ['whatsapp'],
      note: ['note'],
      email: ['email'],
      stageMoves: ['status_change', 'stage_change'],
    };
    const types = typeFilter[type as string];

    const activityMatch: any = { 'activities.createdAt': { $gte: start, $lte: end } };
    // userId may be the string "null" for the "Unknown / System" row.
    if (userId && userId !== 'null') {
      activityMatch['activities.createdBy'] = new mongoose.Types.ObjectId(userId);
    } else {
      activityMatch['activities.createdBy'] = null;
    }
    if (types) {
      activityMatch['activities.type'] = { $in: types };
    }

    // "Leads Touched" → one rich card per DISTINCT lead the member acted on:
    // when the lead entered the portal, its source, current stage & owner, what
    // the member did this period, and the lead's full activity/change timeline.
    if (type === 'leadsTouched') {
      const TYPE_LABEL: Record<string, string> = {
        call: 'Call', whatsapp: 'WhatsApp', note: 'Note', email: 'Email',
        status_change: 'Stage move', stage_change: 'Stage move', assignment: 'Assignment',
        created: 'Created', meeting: 'Meeting', content_shared: 'Content shared',
      };
      // 1) which leads this member touched in the period (+ their period summary)
      const grouped = await Lead.aggregate([
        { $match: { tenantId: tenantOid } },
        { $unwind: '$activities' },
        { $match: activityMatch },
        {
          $group: {
            _id: '$_id',
            count: { $sum: 1 },
            types: { $addToSet: '$activities.type' },
            lastAt: { $max: '$activities.createdAt' },
          },
        },
        { $sort: { lastAt: -1 } },
        { $limit: 200 },
      ]);
      const ids = grouped.map((g: any) => g._id);
      const summaryMap: Record<string, any> = {};
      grouped.forEach((g: any) => { summaryMap[String(g._id)] = g; });

      // 2) full details for those leads (stage, owner, source, entry date, timeline)
      const leads = await Lead.find({ _id: { $in: ids } })
        .select('name phone email source createdAt stageId assignedTo activities')
        .populate('stageId', 'name')
        .populate('assignedTo', 'firstName lastName')
        .populate('activities.createdBy', 'firstName lastName email')
        .lean();

      const items = leads.map((l: any) => {
        const g = summaryMap[String(l._id)] || {};
        const timeline = (l.activities || [])
          .slice()
          .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .slice(0, 50)
          .map((a: any) => {
            const u = a.createdBy;
            return {
              type: a.type,
              typeLabel: TYPE_LABEL[a.type] || a.type,
              description: a.description,
              callOutcome: a.callOutcome,
              byName: u ? (`${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email) : 'System',
              at: a.createdAt,
            };
          });
        return {
          leadId: l._id,
          leadName: l.name,
          phone: l.phone,
          email: l.email,
          source: l.source || '',
          enteredAt: l.createdAt,
          stageName: l.stageId?.name || '',
          assignedToName: l.assignedTo ? `${l.assignedTo.firstName || ''} ${l.assignedTo.lastName || ''}`.trim() : '',
          touchedCount: g.count || 0,
          touchedTypes: Array.from(new Set((g.types || []).map((t: string) => TYPE_LABEL[t] || t))),
          lastAt: g.lastAt || l.createdAt,
          totalActivities: (l.activities || []).length,
          timeline,
        };
      });
      items.sort((a: any, b: any) => new Date(b.lastAt).getTime() - new Date(a.lastAt).getTime());
      return res.json({ success: true, message: 'Leads touched fetched', data: { items, range: { start, end } } });
    }

    const items = await Lead.aggregate([
      { $match: { tenantId: tenantOid } },
      { $unwind: '$activities' },
      { $match: activityMatch },
      { $sort: { 'activities.createdAt': -1 } },
      { $limit: 500 },
      {
        $project: {
          _id: 0,
          leadId: '$_id',
          leadName: '$name',
          phone: '$phone',
          email: '$email',
          activityType: '$activities.type',
          description: '$activities.description',
          callOutcome: '$activities.callOutcome',
          metadata: '$activities.metadata',
          createdAt: '$activities.createdAt',
        },
      },
    ]);

    res.json({ success: true, message: 'Activity details fetched', data: { items, range: { start, end } } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to fetch activity details', error: error.message });
  }
};

// GET /leads/sources — distinct source values actually present on leads, so the
// All-Leads "Source" filter always lists every real source (e.g. google_sheet)
// ===================== MILESTONE SUMMARY + FOLLOW-UP QUEUE =====================

/** Stage ids of this institute grouped by milestone (stages saved before milestones are guessed). */
async function stageIdsByMilestone(tenantId: any): Promise<Record<string, mongoose.Types.ObjectId[]>> {
  const stages = await LeadStage.find({ tenantId }).select('milestone category isLostStage').lean();
  const out: Record<string, mongoose.Types.ObjectId[]> = {};
  for (const s of stages as any[]) (out[milestoneFromLegacy(s)] ||= []).push(s._id);
  return out;
}

/**
 * GET /leads/milestone-summary — how many (scoped, unarchived) leads sit in each milestone right
 * now, plus follow-up and nurture counts. Same filters as the list (except stage), so the strip
 * above the table always agrees with it.
 */
export const getMilestoneSummary = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const scopeFilter = await buildLeadScopeFilter(req);
    const { stageId: _s, milestone: _m, followUp: _f, ...rest } = req.query as any;
    const base = buildLeadFilter(rest, req.tenantId!, scopeFilter);
    const byMilestone = await stageIdsByMilestone(req.tenantId);
    const closed = [...(byMilestone.lost || []), ...(byMilestone.enrolled || [])];
    const now = new Date();
    const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(now); dayEnd.setHours(23, 59, 59, 999);
    const open = { ...base, stageId: { $nin: closed } };

    // countDocuments (not aggregate): Mongoose casts the string ids in the filter (tenant,
    // assignee, scope) for queries, but not inside an aggregation $match.
    const msKeys = Object.keys(byMilestone);
    const [msCounts, total, overdue, dueToday, nurtureDue, unassigned, demoAttended] = await Promise.all([
      Promise.all(msKeys.map(m => Lead.countDocuments({ ...base, stageId: { $in: byMilestone[m] } }))),
      Lead.countDocuments(base),
      Lead.countDocuments({ ...open, nextFollowUp: { $lt: now } }),
      Lead.countDocuments({ ...open, nextFollowUp: { $gte: dayStart, $lte: dayEnd } }),
      Lead.countDocuments({ ...base, 'nurture.reactivateAt': { $lte: now } }),
      Lead.countDocuments({ ...open, assignedTo: null }),
      Lead.countDocuments({ ...base, 'milestones.demoAttendedAt': { $exists: true } }),
    ]);
    const milestones: Record<string, number> = {};
    msKeys.forEach((m, i) => { if (msCounts[i]) milestones[m] = msCounts[i]; });
    res.json({ success: true, message: 'ok', data: { total, milestones, overdue, dueToday, nurtureDue, unassigned, demoAttended } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to load summary', error: error.message });
  }
};

/**
 * GET /leads/queue?tab=today|overdue|upcoming|unassigned|nurture&page=&limit=&stageId=&course=&assignedTo=&search=
 * The follow-up queue. Returns one page of the chosen tab plus the count of every tab (same
 * filters), so the cards and tab badges always agree with the table. "Today" is the India
 * calendar day. Closed leads (lost / enrolled stages) are left out of every tab except nurture.
 */
const QUEUE_TABS = ['came_back', 'today', 'overdue', 'upcoming', 'unassigned', 'nurture'] as const;
export const getFollowUpQueue = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const tab = (QUEUE_TABS as readonly string[]).includes(String(req.query.tab)) ? String(req.query.tab) : 'today';
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(5, parseInt(String(req.query.limit || '25'), 10) || 25));
    const scopeFilter = await buildLeadScopeFilter(req);
    const byMilestone = await stageIdsByMilestone(req.tenantId);
    const closed = [...(byMilestone.lost || []), ...(byMilestone.enrolled || [])];
    const now = new Date();
    const ist = new Date(now.getTime() + 330 * 60_000); ist.setUTCHours(0, 0, 0, 0);
    const dayStart = new Date(ist.getTime() - 330 * 60_000);
    const dayEnd = new Date(dayStart.getTime() + 86_400_000 - 1);
    const weekEnd = new Date(dayEnd.getTime() + 7 * 86_400_000);

    const { stageId, course, assignedTo, search } = req.query as any;
    const q: any = {};
    if (stageId && mongoose.Types.ObjectId.isValid(String(stageId))) q.stageId = String(stageId);
    if (course) q.course = String(course);
    if (assignedTo && assignedTo !== 'unassigned' && mongoose.Types.ObjectId.isValid(String(assignedTo))) q.assignedTo = String(assignedTo);
    if (search) q.search = String(search).slice(0, 80);
    const base: any = buildLeadFilter(q, req.tenantId!, scopeFilter);
    if (assignedTo === 'unassigned') base.assignedTo = null;
    const open = (extra: any) => { const f: any = { ...base, ...extra }; mergeMatch(f, { $and: [{ stageId: { $nin: closed } }] }); return f; };

    const filters: Record<string, { filter: any; sort: Record<string, 1 | -1> }> = {
      today: { filter: open({ nextFollowUp: { $gte: dayStart, $lte: dayEnd } }), sort: { nextFollowUp: 1 } },
      overdue: { filter: open({ nextFollowUp: { $lt: dayStart } }), sort: { nextFollowUp: 1 } },
      upcoming: { filter: open({ nextFollowUp: { $gt: dayEnd, $lte: weekEnd } }), sort: { nextFollowUp: 1 } },
      unassigned: { filter: open({ assignedTo: null }), sort: { createdAt: 1 } },
      nurture: { filter: { ...base, 'nurture.reactivateAt': { $lte: new Date(now.getTime() + 7 * 86_400_000) } }, sort: { 'nurture.reactivateAt': 1 } },
      // Enquired again and not worked since (a call, WhatsApp, email or note clears it). Enrolled leads are left out.
      came_back: { filter: (() => { const f: any = { ...base, reEnquiryUnseen: true }; mergeMatch(f, { $and: [{ stageId: { $nin: byMilestone.enrolled || [] } }] }); return f; })(), sort: { lastReEnquiryAt: -1 } },
    };
    const { filter, sort } = filters[tab];
    const [leads, countList, courses] = await Promise.all([
      Lead.find(filter).select('name phone email courseInterest source stageId subStageId reasonId assignedTo nextFollowUp lastContactedAt lastCallOutcome nurture createdAt priority reEnquiryUnseen lastReEnquiryAt reEnquiryCount reEnquiries')
        .populate('stageId', 'name color').populate('subStageId', 'name').populate('assignedTo', 'firstName lastName')
        .sort({ ...sort, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      Promise.all(QUEUE_TABS.map(t => Lead.countDocuments(filters[t].filter))),
      Lead.distinct('courseInterest', { tenantId: req.tenantId, archivedAt: null }),
    ]);
    // Only the latest return is shown on a row (channel, campaign, how long it had been Lost).
    for (const l of leads as any[]) { l.lastComeback = (l.reEnquiries || []).slice(-1)[0] || null; delete l.reEnquiries; }
    const counts: Record<string, number> = {};
    QUEUE_TABS.forEach((t, i) => { counts[t] = countList[i]; });
    const total = counts[tab];
    res.json({
      success: true, message: 'ok',
      data: {
        leads, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)), counts,
        options: {
          courses: (courses as any[]).filter(c => typeof c === 'string' && c.trim()).sort().slice(0, 200),
          mainCourses: await import('../services/leadCourseCodes').then((m) => m.mainCourseNames(String(req.tenantId))).catch(() => [] as string[]),
        },
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to load the queue', error: error.message });
  }
};

// ===================== BULK ACTIONS =====================

const BULK_MAX = 500;
function bulkIds(body: any): string[] | null {
  const ids = body?.leadIds;
  if (!Array.isArray(ids) || !ids.length || ids.length > BULK_MAX) return null;
  const unique = [...new Set(ids.map(String))];
  return unique.every(id => mongoose.Types.ObjectId.isValid(id)) ? unique : null;
}

/**
 * POST /leads/bulk/stage — move many leads to one stage (optional sub-stage/reason/note).
 * Each lead goes through the lifecycle service, so the same rules apply as for one lead;
 * a sub-stage is optional here (moving old leads into a new pipeline by hand).
 */
export const bulkChangeStage = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const ids = bulkIds(req.body);
    if (!ids) return res.status(400).json({ success: false, message: `Pick between 1 and ${BULK_MAX} leads` });
    const { stageId, subStageId, reasonId, reasonDetail, note, reason } = req.body;
    const scope = await buildLeadScopeFilter(req);
    const summary = { moved: 0, pendingApproval: 0, unchanged: 0, failed: 0, noContact: 0, errors: [] as { leadId: string; message: string }[] };
    for (const leadId of ids) {
      try {
        const r = await changeStage({
          tenantId: String(req.tenantId), leadId, stageId, subStageId, reasonId, reasonDetail, note, reasonText: reason,
          actor: { id: String(req.user!.id), role: req.user!.role }, source: 'bulk', scope, overrideNoContact: req.body.overrideNoContact === true,
        });
        if (r.status === 'moved') summary.moved++;
        else if (r.status === 'pending_approval') summary.pendingApproval++;
        else summary.unchanged++;
      } catch (e: any) {
        // Lost needs a contact attempt: that is about this lead only, so the others still move.
        if (e instanceof LifecycleError && e.code === 'CONTACT_REQUIRED') { summary.noContact++; continue; }
        // A rule that fails for one lead (e.g. stage not found) fails for all — stop early.
        if (e instanceof LifecycleError && e.status !== 404) {
          return res.status(e.status).json({ success: false, message: e.message, data: summary } as any);
        }
        summary.failed++;
        if (summary.errors.length < 20) summary.errors.push({ leadId, message: e.message });
      }
    }
    await auditLog(req, 'STAGE_CHANGE', `Bulk stage move of ${ids.length} lead(s): ${summary.moved} moved, ${summary.pendingApproval} waiting for approval`, undefined, { stageId, count: ids.length });
    emitLeadEvent(req, 'leads_bulk_updated', { count: summary.moved });
    res.json({ success: true, message: `${summary.moved} lead(s) moved${summary.noContact ? `, ${summary.noContact} not moved to Lost (nobody has called or messaged them yet)` : ''}`, data: summary });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Bulk stage move failed', error: error.message });
  }
};

/** POST /leads/bulk/assign — assign (or unassign with assignedTo: null) many leads. */
export const bulkAssignLeads = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const ids = bulkIds(req.body);
    if (!ids) return res.status(400).json({ success: false, message: `Pick between 1 and ${BULK_MAX} leads` });
    const assignedTo = req.body.assignedTo || null;
    let assigneeName = 'Unassigned';
    if (assignedTo) {
      if (!mongoose.Types.ObjectId.isValid(String(assignedTo))) return res.status(400).json({ success: false, message: 'Invalid counsellor' });
      const u: any = await User.findOne({ _id: assignedTo, tenantId: req.tenantId, $or: [{ isActive: { $ne: false } }, { isSystemUser: true }] }).select('firstName lastName role');
      if (!u || u.role === 'STUDENT') return res.status(400).json({ success: false, message: 'Pick an active staff member of this institute' });
      if (!(await isCounsellor(String(req.tenantId), String(assignedTo)))) return res.status(400).json({ success: false, message: COUNSELLOR_RULE_TEXT });
      assigneeName = `${u.firstName || ''} ${u.lastName || ''}`.trim();
    }
    const actor: any = await User.findById(req.user!.id).select('firstName lastName');
    const actorName = actor ? `${actor.firstName || ''} ${actor.lastName || ''}`.trim() : 'Someone';
    const scope = await buildLeadScopeFilter(req);
    const leads = await Lead.find({ _id: { $in: ids }, tenantId: req.tenantId, ...scope }).select('assignedTo assignment.assignedAt assignment.firstCallAt createdAt');
    const now = new Date();
    let changed = 0;
    for (const l of leads) {
      const from = l.assignedTo ? String(l.assignedTo) : null;
      if (String(from || '') === String(assignedTo || '')) continue;
      await Lead.updateOne({ _id: l._id, tenantId: req.tenantId }, {
        $set: { assignedTo, 'assignment.assignedTo': assignedTo, 'assignment.assignedBy': req.user!.id, 'assignment.assignedAt': now, 'assignment.firstCallAt': null, 'assignment.bulkRunId': null },
        $push: {
          activities: {
            type: 'assignment', createdBy: req.user!.id, createdAt: now,
            description: assignedTo ? `Lead assigned to ${assigneeName} by ${actorName} (bulk)` : `Lead unassigned by ${actorName} (bulk)`,
            metadata: { from, to: assignedTo, bulk: true },
          },
          ...(from ? { 'assignment.previousAssignees': { userId: from, from: (l as any).assignment?.assignedAt || (l as any).createdAt, to: now, reason: 'reassigned (bulk)', firstCallAt: (l as any).assignment?.firstCallAt || null } } : {}),
        },
      });
      changed++;
    }
    if (assignedTo && changed && await isSystemCounsellor(String(req.tenantId), assignedTo)) {
      await afterHandedToSystem(String(req.tenantId), leads.map(l => l._id));
    }
    await auditLog(req, 'UPDATE', `Bulk assign: ${changed} lead(s) to ${assigneeName}`, undefined, { assignedTo, count: changed });
    emitLeadEvent(req, 'leads_bulk_updated', { count: changed });
    res.json({ success: true, message: `${changed} lead(s) assigned to ${assigneeName}`, data: { changed, skipped: ids.length - changed } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Bulk assign failed', error: error.message });
  }
};

export const getLeadSources = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const tenantOid = new mongoose.Types.ObjectId(req.tenantId as string);
    const sources = await Lead.distinct('source', { tenantId: tenantOid });
    res.json({ success: true, message: 'Lead sources fetched', data: (sources || []).filter(Boolean).sort() });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to fetch lead sources', error: error.message });
  }
};

/**
 * GET /leads/ads — the ads leads came from, for the "which ad" filter: id, name, campaign and how many
 * leads. Counted over the same leads the person is allowed to see, so the numbers match the list.
 */
export const getLeadAds = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const scopeFilter = await buildLeadScopeFilter(req);
    const base = { tenantId: new mongoose.Types.ObjectId(String(req.tenantId)), ...scopeFilter, archivedAt: null };
    const [rows, formRows] = await Promise.all([
      Lead.aggregate([
        { $match: { ...base, 'sourceDetails.adId': { $nin: [null, ''] } } },
        { $group: { _id: '$sourceDetails.adId', adName: { $last: '$sourceDetails.adName' }, campaignName: { $last: '$sourceDetails.campaignName' }, adSetName: { $last: '$sourceDetails.adSetName' }, leads: { $sum: 1 }, latest: { $max: '$createdAt' } } },
        { $sort: { latest: -1 } },
        { $limit: 300 },
      ]),
      // Form leads Meta sent without any ad (usually an ad account the page token cannot read): one row per form.
      Lead.aggregate([
        { $match: { ...base, source: 'meta_form', 'sourceDetails.formId': { $nin: [null, ''] }, 'sourceDetails.adId': { $in: [null, ''] } } },
        { $group: { _id: '$sourceDetails.formId', leads: { $sum: 1 }, latest: { $max: '$createdAt' } } },
        { $sort: { latest: -1 } },
        { $limit: 50 },
      ]),
    ]);
    res.json({
      success: true, message: 'Ads fetched',
      data: [
        ...rows.map((r: any) => ({ adId: r._id, adName: r.adName || '', campaignName: r.campaignName || '', adSetName: r.adSetName || '', leads: r.leads })),
        ...formRows.map((r: any) => ({ adId: `form:${r._id}`, adName: '', campaignName: '', adSetName: '', formId: r._id, leads: r.leads })),
      ],
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to fetch ads', error: error.message });
  }
};

// ===================== QUICK STATUS UPDATE (Telecaller) =====================

export const quickUpdateLead = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { leadId } = req.params;
    const { stageId, nextFollowUp, activityType, activityDescription, callOutcome, notes } = req.body;

    const scopeFilter = await buildLeadScopeFilter(req);
    const existing = await Lead.findOne({ _id: leadId, tenantId: req.tenantId, ...scopeFilter }).select('stageId');
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Lead not found' });
    }

    // Stage goes through the lifecycle rules (reason, approval, history) like everywhere else.
    if (stageId && String(stageId) !== String(existing.stageId)) {
      try {
        await changeStage({
          tenantId: String(req.tenantId), leadId: String(leadId), stageId: String(stageId),
          reasonText: req.body.reason, actor: { id: String(req.user!.id), role: req.user!.role },
          source: 'edit', scope: scopeFilter,
        });
      } catch (e: any) {
        if (e instanceof LifecycleError) return res.status(e.status).json({ success: false, message: e.message });
        throw e;
      }
    }
    const lead = await Lead.findOne({ _id: leadId, tenantId: req.tenantId, ...scopeFilter });
    if (!lead) {
      return res.status(404).json({ success: false, message: 'Lead not found' });
    }

    // Update follow-up
    if (nextFollowUp !== undefined) {
      lead.nextFollowUp = nextFollowUp ? new Date(nextFollowUp) : undefined;
    }

    // Update notes (telecaller-friendly)
    if (notes !== undefined) {
      (lead as any).notes = notes;
    }

    // Add activity if provided
    if (activityType && activityDescription) {
      const activityData: any = {
        type: activityType,
        description: activityDescription,
        createdBy: req.user!.id,
        createdAt: new Date()
      };
      if (activityType === 'call' && callOutcome) {
        const okOutcomes = await validCallOutcomeCodes(String(req.tenantId));
        if (!okOutcomes.has(callOutcome)) {
          return res.status(400).json({ success: false, message: `Invalid call outcome. Must be one of: ${[...okOutcomes].join(', ')}` });
        }
        activityData.callOutcome = callOutcome;
      }
      lead.activities.push(activityData);
    }

    await lead.save();

    const populated = await Lead.findById(lead._id)
      .populate('stageId', 'name color order')
      .populate('assignedTo', 'firstName lastName email');

    emitLeadEvent(req, 'lead_updated', populated);
    res.json({ success: true, message: 'Lead updated', data: populated });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to update lead', error: error.message });
  }
};

// ===================== LEAD AGING REPORT =====================

export const getAgingLeads = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { stageId, days = '7' } = req.query;
    const daysNum = Math.max(1, parseInt(days as string, 10) || 7);
    const cutoff = new Date(Date.now() - daysNum * 24 * 60 * 60 * 1000);

    const scopeFilter = await buildLeadScopeFilter(req);
    const match: any = {
      tenantId: req.tenantId as any,
      ...scopeFilter,
      updatedAt: { $lte: cutoff },
    };
    if (stageId) {
      match.stageId = new mongoose.Types.ObjectId(stageId as string);
    }

    const leads = await Lead.find(match)
      .select('name phone email priority stageId assignedTo updatedAt createdAt source')
      .populate('stageId', 'name color')
      .populate('assignedTo', 'firstName lastName email')
      .sort({ updatedAt: 1 })
      .limit(200)
      .lean();

    const now = Date.now();
    const annotated = leads.map((l: any) => ({
      ...l,
      daysStuck: Math.floor((now - new Date(l.updatedAt).getTime()) / (1000 * 60 * 60 * 24)),
    }));

    res.json({ success: true, message: 'Aging leads fetched', data: annotated });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to fetch aging leads', error: error.message });
  }
};

// ===================== DUPLICATE LEAD DETECTION =====================

export const getDuplicateLeads = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const groups = await Lead.aggregate([
      { $match: { tenantId: req.tenantId as any, archivedAt: null } },
      {
        $addFields: {
          last10: { $substr: [{ $replaceAll: { input: '$phone', find: ' ', replacement: '' } }, -10, 10] },
        },
      },
      {
        $group: {
          _id: '$last10',
          leads: { $push: { _id: '$_id', name: '$name', phone: '$phone', email: '$email', stageId: '$stageId', createdAt: '$createdAt', source: '$source' } },
          count: { $sum: 1 },
        },
      },
      { $match: { count: { $gt: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 100 },
    ]);

    res.json({ success: true, message: 'Duplicate groups fetched', data: groups });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to detect duplicates', error: error.message });
  }
};

// ===================== MERGE DUPLICATE LEADS =====================

export const mergeDuplicateLeads = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { primaryLeadId, duplicateLeadIds } = req.body as { primaryLeadId: string; duplicateLeadIds: string[] };

    if (!primaryLeadId || !Array.isArray(duplicateLeadIds) || duplicateLeadIds.length === 0) {
      return res.status(400).json({ success: false, message: 'primaryLeadId and duplicateLeadIds[] required' });
    }

    const primary = await Lead.findOne({ _id: primaryLeadId, tenantId: req.tenantId });
    if (!primary) return res.status(404).json({ success: false, message: 'Primary lead not found' });

    const duplicates = await Lead.find({ _id: { $in: duplicateLeadIds }, tenantId: req.tenantId });

    for (const dup of duplicates) {
      for (const act of dup.activities) {
        primary.activities.push(act);
      }
      if (dup.notes) {
        primary.notes = (primary.notes ? primary.notes + '\n' : '') + `[Merged from ${dup.name}] ${dup.notes}`;
      }
    }

    primary.activities.push({
      type: 'note',
      description: `Merged ${duplicates.length} duplicate lead(s): ${duplicates.map((d: any) => d.name).join(', ')}`,
      createdBy: req.user!.id as any,
      createdAt: new Date(),
    });

    await primary.save();
    // Their website visits follow the lead that stays.
    await moveVisitorsToLead(req.tenantId, duplicateLeadIds, primary._id);
    await Lead.deleteMany({ _id: { $in: duplicateLeadIds }, tenantId: req.tenantId });
    await auditLog(req, 'MERGE', `Merged ${duplicates.length} duplicate leads into ${primary.name}`, primary._id as any, { duplicateLeadIds });

    res.json({ success: true, message: `Merged ${duplicates.length} lead(s) into primary`, data: { primaryLeadId } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to merge leads', error: error.message });
  }
};

// ===================== DEEP FUNNEL ANALYTICS =====================
// GET /api/v1/leads/funnel-analytics?dateFrom=&dateTo=&assignedTo=

export const getFunnelAnalytics = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const scopeFilter = await buildLeadScopeFilter(req);
    const { dateFrom, dateTo, assignedTo } = req.query;

    const baseMatch: any = { tenantId: new mongoose.Types.ObjectId(String(req.tenantId)), ...scopeFilter };
    if (dateFrom) baseMatch.createdAt = { ...baseMatch.createdAt, $gte: new Date(String(dateFrom)) };
    if (dateTo) {
      const end = new Date(String(dateTo)); end.setHours(23, 59, 59, 999);
      baseMatch.createdAt = { ...baseMatch.createdAt, $lte: end };
    }
    if (assignedTo) baseMatch.assignedTo = new mongoose.Types.ObjectId(String(assignedTo));

    const stages = await LeadStage.find({ tenantId: req.tenantId, isActive: true }).sort({ order: 1 }).lean();

    const [
      stageCountsRaw,
      sourceStatsRaw,
      priorityStats,
      conversionRate,
      avgDaysInStage,
      callOutcomesRaw,
      teamSLARaw,
    ] = await Promise.all([
      // Per-stage lead counts
      Lead.aggregate([
        { $match: baseMatch },
        { $group: { _id: '$stageId', count: { $sum: 1 } } },
      ]),

      // Per-source conversion snapshot
      Lead.aggregate([
        { $match: baseMatch },
        {
          $group: {
            _id: '$source',
            total: { $sum: 1 },
            converted: { $sum: { $cond: [{ $ifNull: ['$convertedStudentId', false] }, 1, 0] } },
            hot: { $sum: { $cond: [{ $eq: ['$priority', 'hot'] }, 1, 0] } },
          },
        },
        { $sort: { total: -1 } },
      ]),

      // Priority distribution
      Lead.aggregate([
        { $match: baseMatch },
        { $group: { _id: '$priority', count: { $sum: 1 } } },
      ]),

      // Overall conversion count
      Lead.countDocuments({ ...baseMatch, convertedStudentId: { $exists: true, $ne: null } }),

      // Average age (createdAt → now) per stage in days
      Lead.aggregate([
        { $match: baseMatch },
        {
          $group: {
            _id: '$stageId',
            avgAgeDays: {
              $avg: {
                $divide: [
                  { $subtract: [new Date(), '$createdAt'] },
                  1000 * 60 * 60 * 24,
                ],
              },
            },
          },
        },
      ]),

      // Call outcome distribution
      Lead.aggregate([
        { $match: baseMatch },
        { $unwind: '$activities' },
        { $match: { 'activities.type': 'call', 'activities.callOutcome': { $exists: true } } },
        { $group: { _id: '$activities.callOutcome', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),

      // Team SLA — avg hours from createdAt to first activity per assignee
      Lead.aggregate([
        { $match: { ...baseMatch, 'telecallerMetrics.firstActionAt': { $exists: true } } },
        {
          $addFields: {
            responseHours: {
              $divide: [
                { $subtract: ['$telecallerMetrics.firstActionAt', '$createdAt'] },
                1000 * 60 * 60,
              ],
            },
          },
        },
        {
          $group: {
            _id: '$assignedTo',
            avgResponseHours: { $avg: '$responseHours' },
            total: { $sum: 1 },
          },
        },
        { $sort: { avgResponseHours: 1 } },
        { $limit: 20 },
      ]),
    ]);

    // Build stage funnel with drop-off
    const stageMap: Record<string, any> = {};
    stages.forEach((s: any) => { stageMap[s._id.toString()] = s; });

    const stageCounts: Record<string, number> = {};
    stageCountsRaw.forEach((s: any) => { stageCounts[s._id?.toString()] = s.count; });

    const totalLeads = Object.values(stageCounts).reduce((a, b) => a + b, 0);

    const funnelStages = stages.map((s: any, idx: number) => {
      const count = stageCounts[s._id.toString()] || 0;
      const prevCount = idx > 0 ? (stageCounts[stages[idx - 1]._id.toString()] || 0) : totalLeads;
      const dropOff = prevCount > 0 ? Math.round(((prevCount - count) / prevCount) * 100) : 0;
      return {
        stageId: s._id,
        name: s.name,
        color: s.color,
        category: s.category,
        count,
        percentage: totalLeads > 0 ? Math.round((count / totalLeads) * 100) : 0,
        dropOff: idx === 0 ? 0 : dropOff,
        isBottleneck: dropOff > 50 && idx > 0,
      };
    });

    // Avg age per stage
    const avgAgeMap: Record<string, number> = {};
    avgDaysInStage.forEach((s: any) => { avgAgeMap[s._id?.toString()] = Math.round(s.avgAgeDays || 0); });

    // Populate team SLA with names
    const teamUserIds = teamSLARaw.map((t: any) => t._id).filter(Boolean);
    const teamUsers = await User.find({ _id: { $in: teamUserIds } }).select('firstName lastName').lean();
    const userNameMap: Record<string, string> = {};
    teamUsers.forEach((u: any) => { userNameMap[u._id.toString()] = `${u.firstName} ${u.lastName}`; });

    const teamSLA = teamSLARaw.map((t: any) => ({
      userId: t._id,
      name: userNameMap[String(t._id)] || 'Unknown',
      avgResponseHours: Math.round((t.avgResponseHours || 0) * 10) / 10,
      totalLeads: t.total,
      slaStatus: t.avgResponseHours <= 2 ? 'good' : t.avgResponseHours <= 8 ? 'warning' : 'critical',
    }));

    res.json({
      success: true,
      message: 'Funnel analytics fetched',
      data: {
        summary: {
          totalLeads,
          converted: conversionRate,
          conversionRate: totalLeads > 0 ? Math.round((conversionRate / totalLeads) * 100) : 0,
        },
        funnelStages: funnelStages.map((s) => ({
          ...s,
          avgAgeDays: avgAgeMap[s.stageId?.toString()] || 0,
        })),
        sourcePerformance: sourceStatsRaw.map((s: any) => ({
          source: s._id || 'other',
          total: s.total,
          converted: s.converted,
          hot: s.hot,
          conversionRate: s.total > 0 ? Math.round((s.converted / s.total) * 100) : 0,
          hotRate: s.total > 0 ? Math.round((s.hot / s.total) * 100) : 0,
        })),
        priorityDistribution: priorityStats.map((p: any) => ({
          priority: p._id || 'cold',
          count: p.count,
        })),
        callOutcomes: callOutcomesRaw.map((c: any) => ({
          outcome: c._id,
          count: c.count,
        })),
        teamSLA,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to fetch funnel analytics', error: error.message });
  }
};

// ─── P5: Update fee & payment info ──────────────────────────────────────────
export const updateLeadFee = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { leadId } = req.params;
    const lead = await Lead.findOne({ _id: leadId, tenantId: req.tenantId });
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });

    const allowed = ['feeQuote', 'feeDiscount', 'feeDiscountApproved', 'paymentStatus', 'paymentNotes', 'depositAmount', 'depositPaidAt'];
    const update: any = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) update[key] = req.body[key];
    }

    // Track discount approvals
    if (update.feeDiscountApproved === true) {
      update.feeDiscountApprovedBy = req.user!.id;
    }

    Object.assign(lead, update);

    // Log payment status changes as activity
    if (update.paymentStatus) {
      lead.activities.push({
        type: 'status_change',
        description: `Payment status updated to: ${update.paymentStatus}`,
        createdBy: req.user!.id as any,
        createdAt: new Date(),
      });
    }

    await lead.save();
    await auditLog(req, 'UPDATE', `Lead fee/payment updated for "${lead.name}"`, lead._id, update);
    emitLeadEvent(req, 'lead_updated', { _id: lead._id, ...update });

    res.json({ success: true, message: 'Fee updated', data: lead });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to update fee', error: error.message });
  }
};

// ─── STALE FOLLOWUP LEADS ────────────────────────────────────────────────────
// Returns leads in configured stages that have had no logged activity
// for more than `days` days (default 2). Grouped by assigned BDM.
export const getStaleFollowupLeads = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const staleDays = parseInt((req.query.days as string) || '2', 10);
    const cutoff = new Date(Date.now() - staleDays * 24 * 60 * 60 * 1000);
    const rawStageIds = req.query.stageIds as string | undefined;

    let targetStages: any[];
    if (rawStageIds) {
      // Caller explicitly selected stages
      const ids = rawStageIds.split(',').map(id => id.trim()).filter(Boolean);
      targetStages = await LeadStage.find({ tenantId: req.tenantId, _id: { $in: ids } }).select('_id name color');
    } else {
      // Fallback: auto-detect "followup"-named stages
      targetStages = await LeadStage.find({
        tenantId: req.tenantId,
        name: { $regex: /followup|follow.up|follow up/i },
      }).select('_id name color');
    }

    if (targetStages.length === 0) {
      return res.json({ success: true, message: 'No matching stages found', data: { leads: [], byBDM: [], total: 0 } });
    }

    const stageIds = targetStages.map(s => s._id);

    // Leads in followup stages where lastActionAt is null or before cutoff
    const staleLeads = await Lead.find({
      archivedAt: null,
      tenantId: req.tenantId,
      stageId: { $in: stageIds },
      $or: [
        { 'telecallerMetrics.lastActionAt': { $exists: false } },
        { 'telecallerMetrics.lastActionAt': null },
        { 'telecallerMetrics.lastActionAt': { $lt: cutoff } },
      ],
    })
      .populate('stageId', 'name color')
      .populate('assignedTo', 'firstName lastName email')
      .select('name phone email stageId assignedTo telecallerMetrics createdAt updatedAt nextFollowUp')
      .sort({ 'telecallerMetrics.lastActionAt': 1 }) // most stale first
      .limit(200)
      .lean();

    // Compute days stale per lead
    const enriched = staleLeads.map((lead: any) => {
      const lastActivity = lead.telecallerMetrics?.lastActionAt;
      const refDate = lastActivity ? new Date(lastActivity) : new Date(lead.createdAt);
      const daysStale = Math.floor((Date.now() - refDate.getTime()) / (1000 * 60 * 60 * 24));
      return { ...lead, daysStale, lastActivityAt: lastActivity || null };
    });

    // Group by BDM
    const bdmMap: Record<string, any> = {};
    for (const lead of enriched) {
      const bdm = lead.assignedTo as any;
      const key = bdm?._id?.toString() || 'unassigned';
      if (!bdmMap[key]) {
        bdmMap[key] = {
          bdmId: key,
          bdmName: bdm ? `${bdm.firstName} ${bdm.lastName}` : 'Unassigned',
          bdmEmail: bdm?.email || '',
          leads: [],
          maxDaysStale: 0,
        };
      }
      bdmMap[key].leads.push(lead);
      if (lead.daysStale > bdmMap[key].maxDaysStale) bdmMap[key].maxDaysStale = lead.daysStale;
    }

    const byBDM = Object.values(bdmMap).sort((a: any, b: any) => b.maxDaysStale - a.maxDaysStale);

    res.json({
      success: true,
      message: 'Stale followup leads fetched',
      data: { leads: enriched, byBDM, total: enriched.length, staleDays, followupStages: targetStages },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to fetch stale leads', error: error.message });
  }
};
