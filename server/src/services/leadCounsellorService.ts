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
  const u: any = await User.findOne({ _id: userId, tenantId: oid(tenantId), isActive: { $ne: false } }).select('role customRoleId').lean();
  if (!u) return false;
  if (ADMIN_ROLES.includes(u.role)) return true;
  if (!u.customRoleId) return false;
  const { ids } = await receiverRoleIds(tenantId);
  return ids.some((id) => String(id) === String(u.customRoleId));
}

export const COUNSELLOR_RULE_TEXT = 'This person cannot be assigned leads. Super Admin, System Admin and the roles ticked under Lead Assignment → "Who can receive leads" can.';

export interface CounsellorLoad {
  newToday: number;   // leads assigned to them today (IST)
  dueToday: number;   // open leads with a follow-up due today
  overdue: number;    // open leads with a follow-up before today
  open: number;       // all their open leads (not enrolled / lost / archived)
}

/**
 * Today's workload of each person, so whoever assigns can pick the least busy.
 * The same definitions as the Sales Team lead report (IST days, Lead.nextFollowUp, open stages).
 */
export async function counsellorWorkload(tenantId: string, userIds: string[]): Promise<Map<string, CounsellorLoad>> {
  const out = new Map<string, CounsellorLoad>(userIds.map((id) => [id, { newToday: 0, dueToday: 0, overdue: 0, open: 0 }]));
  const ids = userIds.filter((id) => mongoose.Types.ObjectId.isValid(id)).map(oid);
  if (!ids.length) return out;
  const t = oid(tenantId);
  const stages: any[] = await LeadStage.find({ tenantId: t }).select('milestone category isLostStage name').lean();
  const closed = stages.filter((s) => ['lost', 'enrolled'].includes(milestoneFromLegacy(s))).map((s) => s._id);
  const { start, end } = istRange(istDay(), istDay());
  const base = { tenantId: t, archivedAt: null, assignedTo: { $in: ids } };
  const open = { ...base, stageId: { $nin: closed } };
  const [rows] = await Lead.aggregate([
    { $match: base },
    {
      $facet: {
        newToday: [
          { $match: { $or: [
            { 'assignment.assignedAt': { $gte: start, $lte: end } },
            { 'assignment.assignedAt': { $exists: false }, createdAt: { $gte: start, $lte: end } },
          ] } },
          { $group: { _id: '$assignedTo', n: { $sum: 1 } } },
        ],
        dueToday: [{ $match: { stageId: open.stageId, nextFollowUp: { $gte: start, $lte: end } } }, { $group: { _id: '$assignedTo', n: { $sum: 1 } } }],
        overdue: [{ $match: { stageId: open.stageId, nextFollowUp: { $lt: start } } }, { $group: { _id: '$assignedTo', n: { $sum: 1 } } }],
        open: [{ $match: { stageId: open.stageId } }, { $group: { _id: '$assignedTo', n: { $sum: 1 } } }],
      },
    },
  ]);
  for (const key of ['newToday', 'dueToday', 'overdue', 'open'] as const) {
    for (const r of (rows?.[key] || []) as any[]) {
      const e = out.get(String(r._id));
      if (e) e[key] = r.n;
    }
  }
  return out;
}

/** Counsellors with today's workload and their Lead Assignment availability, least busy first. */
export async function listCounsellorsWithLoad(tenantId: string) {
  const people = await listCounsellors(tenantId);
  const [load, cfg] = await Promise.all([
    counsellorWorkload(tenantId, people.map((p) => p._id)),
    LeadAssignmentConfig.findOne({ tenantId: oid(tenantId) }).select('members').lean() as Promise<any>,
  ]);
  const member = new Map<string, any>(((cfg?.members || []) as any[]).map((m) => [String(m.userId), m]));
  return people
    .map((p) => {
      const l = load.get(p._id)!;
      const m = member.get(p._id);
      const maxPerDay = m?.maxPerDay ?? null;
      return {
        ...p,
        load: l,
        busy: l.newToday + l.dueToday + l.overdue,
        available: m ? m.available !== false : true,
        maxPerDay,
        atCap: maxPerDay !== null && l.newToday >= maxPerDay,
      };
    })
    .sort((a, b) => Number(!a.available || a.atCap) - Number(!b.available || b.atCap) || a.busy - b.busy || a.load.open - b.load.open
      || `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`));
}
