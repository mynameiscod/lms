/**
 * Who can own (be assigned) leads — the "counsellors" every lead screen lists.
 *
 * Owner decision (2026-11-07): Super Admin, Tenant Admin ("System Admin"), and staff whose
 * custom role's NAME contains "BDM" (BDM, Senior BDM, BDM Lead…).
 *
 * Owner decision (2026-12-12): managers handle leads too, so the institute chooses which roles
 * receive leads on Lead Assignment ("Who can receive leads"). Until a Super Admin / System Admin
 * saves that list, the BDM-name rule above still applies, so nothing changes by itself.
 */
import mongoose from 'mongoose';
import User from '../models/User';
import Role from '../models/Role';
import Lead from '../models/Lead';
import LeadStage from '../models/LeadStage';
import LeadAssignmentConfig from '../models/LeadAssignmentConfig';
import { milestoneFromLegacy } from '../config/leadMilestones';
import { istDay, istRange } from '../utils/istTime';

const ADMIN_ROLES = ['SUPER_ADMIN', 'TENANT_ADMIN'];
const COUNSELLOR_ROLE_NAME = /bdm/i;
const oid = (v: any) => new mongoose.Types.ObjectId(String(v));

/** The institute's custom roles (its own and the shared ones). */
async function tenantRoles(tenantId: string): Promise<any[]> {
  return Role.find({ $or: [{ tenantId: oid(tenantId) }, { tenantId: null }] }).select('name').sort({ name: 1 }).lean();
}

/** Role ids that receive leads: the saved list, else every role named like "BDM". */
async function receiverRoleIds(tenantId: string): Promise<{ ids: mongoose.Types.ObjectId[]; custom: boolean }> {
  const cfg: any = await LeadAssignmentConfig.findOne({ tenantId: oid(tenantId) }).select('receiverRoleIds').lean();
  if (Array.isArray(cfg?.receiverRoleIds)) return { ids: cfg.receiverRoleIds.map(oid), custom: true };
  const roles = await tenantRoles(tenantId);
  return { ids: roles.filter((r: any) => COUNSELLOR_ROLE_NAME.test(r.name || '')).map((r: any) => r._id), custom: false };
}

/** Every custom role with whether it receives leads — for the "Who can receive leads" setting. */
export async function leadReceiverRoles(tenantId: string) {
  const [roles, { ids, custom }] = await Promise.all([tenantRoles(tenantId), receiverRoleIds(tenantId)]);
  const on = new Set(ids.map(String));
  return { custom, roles: roles.map((r: any) => ({ _id: String(r._id), name: r.name, receives: on.has(String(r._id)) })) };
}

/** Save which roles receive leads. Unknown ids are dropped. */
export async function saveLeadReceiverRoles(tenantId: string, roleIds: string[]): Promise<void> {
  const known = new Set((await tenantRoles(tenantId)).map((r: any) => String(r._id)));
  const ids = [...new Set((roleIds || []).map(String))].filter((id) => known.has(id)).map(oid);
  await LeadAssignmentConfig.updateOne({ tenantId: oid(tenantId) }, { $set: { receiverRoleIds: ids } }, { upsert: true });
}

/** Active counsellors of an institute, admins first, then by name. */
export async function listCounsellors(tenantId: string) {
  const { ids: roleIds } = await receiverRoleIds(tenantId);
  const users = await User.find({
    tenantId: oid(tenantId),
    isActive: { $ne: false },
    $or: [{ role: { $in: ADMIN_ROLES } }, ...(roleIds.length ? [{ customRoleId: { $in: roleIds } }] : [])],
  }).select('firstName lastName email role customRoleId').populate('customRoleId', 'name').lean();
  const rank = (u: any) => (u.role === 'SUPER_ADMIN' ? 0 : u.role === 'TENANT_ADMIN' ? 1 : 2);
  return users
    .map((u: any) => ({
      _id: String(u._id), firstName: u.firstName, lastName: u.lastName, email: u.email, role: u.role,
      roleName: u.customRoleId?.name || (u.role === 'SUPER_ADMIN' ? 'Super Admin' : u.role === 'TENANT_ADMIN' ? 'System Admin' : u.role),
    }))
    .sort((a, b) => rank(a) - rank(b) || `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`));
}

/** Can this user be assigned leads? */
export async function isCounsellor(tenantId: string, userId: string): Promise<boolean> {
  if (!mongoose.Types.ObjectId.isValid(userId)) return false;
  const u: any = await User.findOne({ _id: userId, tenantId: oid(tenantId) }).select('role customRoleId isActive isSystemUser').lean();
  if (!u) return false;
  // The System counsellor cannot log in but can always be given leads.
  if (u.isSystemUser) return true;
  if (u.isActive === false) return false;
  if (ADMIN_ROLES.includes(u.role)) return true;
  if (!u.customRoleId) return false;
  const { ids } = await receiverRoleIds(tenantId);
  return ids.some((id) => String(id) === String(u.customRoleId));
}

export const COUNSELLOR_RULE_TEXT = 'This person cannot be assigned leads. Super Admin, System Admin and the roles ticked under Lead Assignment → "Who can receive leads" can.';

export interface CounsellorLoad {
  toCall: number;     // new leads they still have to call, right now
  dueToday: number;   // open leads with a follow-up due today, not done yet
  overdue: number;    // open leads with a follow-up before today
  pending: number;    // the three counts above added up: all the calls waiting for them
  newToday: number;   // leads assigned to them today (IST), called or not: only for the daily cap
}

const NO_LOAD: CounsellorLoad = { toCall: 0, dueToday: 0, overdue: 0, pending: 0, newToday: 0 };

/**
 * The work each person still has to do at this moment, so whoever assigns can pick the one with the
 * least (owner decision 2026-12-12: what is left to call, not how many were assigned).
 *
 * "New to call" = an open lead nobody has worked since this person got it: no call and no stage move by
 * them. So an old lead reassigned to them counts until they call it. A lead that enquired again and was
 * not worked since counts too. A lead already spoken to that has a follow-up date is a follow-up, not a
 * new call; a date in the future means nothing is due now. Each lead is in one count only (a new lead
 * with a date set on it is still "new to call").
 *
 * Calls are read from the activities, not telecallerMetrics.firstCallAt: a call recorded by hand does not
 * set that field, and it says nothing about calls after a reassign. Follow-up dates are read as on
 * the Follow-up page (IST days, Lead.nextFollowUp, open stages).
 */
export async function counsellorWorkload(tenantId: string, userIds: string[]): Promise<Map<string, CounsellorLoad>> {
  const out = new Map<string, CounsellorLoad>(userIds.map((id) => [id, { ...NO_LOAD }]));
  const ids = userIds.filter((id) => mongoose.Types.ObjectId.isValid(id)).map(oid);
  if (!ids.length) return out;
  const t = oid(tenantId);
  const stages: any[] = await LeadStage.find({ tenantId: t }).select('milestone category isLostStage name').lean();
  const closed = stages.filter((s) => ['lost', 'enrolled'].includes(milestoneFromLegacy(s))).map((s) => s._id);
  const { start, end } = istRange(istDay(), istDay());

  const acts = { $ifNull: ['$activities', []] };
  const none = (v: string) => ({ $eq: [{ $ifNull: [v, null] }, null] });
  // A real call: not a missed incoming call, which Callyzer also logs.
  const isCall = { $and: [{ $eq: ['$$a.type', 'call'] }, none('$$a.metadata.automation')] };
  const movedByOwner = { $and: [
    { $eq: ['$$a.type', 'status_change'] }, { $eq: ['$$a.createdBy', '$assignedTo'] },
    none('$$a.metadata.automation'), none('$$a.metadata.workflowId'),
  ] };
  const some = (cond: any) => ({ $anyElementTrue: [{ $map: { input: acts, as: 'a', in: cond } }] });
  const count = (cond: any) => ({ $sum: { $cond: [cond, 1, 0] } });

  const rows = await Lead.aggregate([
    { $match: { tenantId: t, archivedAt: null, assignedTo: { $in: ids } } },
    { $project: {
      assignedTo: 1,
      open: { $not: [{ $in: ['$stageId', closed] }] },
      since: { $ifNull: ['$assignment.assignedAt', '$createdAt'] },
      bulk: { $ne: [{ $ifNull: ['$assignment.bulkRunId', null] }, null] },
      follow: { $ifNull: ['$nextFollowUp', null] },
      back: { $eq: ['$reEnquiryUnseen', true] },
      everCalled: { $or: [{ $not: [none('$telecallerMetrics.firstCallAt')] }, some(isCall)] },
      worked: some({ $and: [
        { $gte: ['$$a.createdAt', { $ifNull: ['$assignment.assignedAt', '$createdAt'] }] },
        { $or: [isCall, movedByOwner] },
      ] }),
    } },
    { $project: {
      assignedTo: 1,
      // A bulk reassignment is not a new lead (it does not count towards the daily limit either).
      newToday: { $and: [{ $not: ['$bulk'] }, { $gte: ['$since', start] }, { $lte: ['$since', end] }] },
      dueToday: { $and: ['$open', { $gte: ['$follow', start] }, { $lte: ['$follow', end] }] },
      overdue: { $and: ['$open', { $ne: ['$follow', null] }, { $lt: ['$follow', start] }] },
      toCall: { $and: ['$open', { $or: [
        '$back',
        { $and: [{ $not: ['$worked'] }, { $or: [
          { $eq: ['$follow', null] },
          { $and: [{ $not: ['$everCalled'] }, { $lte: ['$follow', end] }] },
        ] }] },
      ] }] },
    } },
    { $group: {
      _id: '$assignedTo',
      toCall: count('$toCall'), newToday: count('$newToday'),
      dueToday: count({ $and: ['$dueToday', { $not: ['$toCall'] }] }),
      overdue: count({ $and: ['$overdue', { $not: ['$toCall'] }] }),
      pending: count({ $or: ['$toCall', '$dueToday', '$overdue'] }),
    } },
  ]);
  for (const { _id, ...load } of rows as any[]) out.set(String(_id), load);
  return out;
}

/** Counsellors with the work waiting for them and their Lead Assignment availability, least waiting first. */
export async function listCounsellorsWithLoad(tenantId: string) {
  const people = await listCounsellors(tenantId);
  const [load, cfg] = await Promise.all([
    counsellorWorkload(tenantId, people.map((p) => p._id)),
    LeadAssignmentConfig.findOne({ tenantId: oid(tenantId) }).select('members').lean() as Promise<any>,
  ]);
  const member = new Map<string, any>(((cfg?.members || []) as any[]).map((m) => [String(m.userId), m]));
  const ranked = people
    .map((p) => {
      const l = load.get(p._id)!;
      const m = member.get(p._id);
      const maxPerDay = m?.maxPerDay ?? null;
      return {
        ...p,
        load: l,
        available: m ? m.available !== false : true,
        maxPerDay,
        atCap: maxPerDay !== null && l.newToday >= maxPerDay,
      };
    })
    .sort((a, b) => Number(!a.available || a.atCap) - Number(!b.available || b.atCap) || a.load.pending - b.load.pending || a.load.toCall - b.load.toCall
      || `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`));
  // Always last: the System counsellor, for leads nobody should work (no workload of its own).
  const { systemCounsellorId, SYSTEM_FIRST_NAME, SYSTEM_LAST_NAME } = await import('./systemCounsellorService');
  const systemId = await systemCounsellorId(tenantId);
  return [...ranked, {
    _id: systemId, firstName: SYSTEM_FIRST_NAME, lastName: SYSTEM_LAST_NAME, email: '', role: 'STAFF', roleName: 'No follow-ups',
    load: { ...NO_LOAD }, available: true, maxPerDay: null, atCap: false, isSystem: true,
  }];
}
