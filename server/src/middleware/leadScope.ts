import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../types';
import User from '../models/User';
import Role from '../models/Role';
import { ROLE_PERMISSIONS } from './roleGuard';
import { accessOfUser, campaignScopeFilter } from '../services/leadAccess';

/** CAMPAIGNS = only leads of chosen campaigns (an outside agency) — services/leadAccess.ts. */
export type DataScope = 'ALL' | 'TEAM' | 'OWN' | 'CAMPAIGNS';

/**
 * Resolve the user's effective lead data scope.
 * Priority: user.leadDataScope (explicit) > the custom role's "Lead access" setting > inference from
 * the role's permissions (unchanged: roles without a Lead access setting behave exactly as before).
 *
 * ALL  — sees every lead in the tenant (Admin)
 * TEAM — sees leads assigned to self + users who report to them (Manager)
 * OWN  — sees only leads assigned to self (Telecaller)
 */
export async function resolveLeadScope(req: AuthenticatedRequest): Promise<DataScope> {
  const user = req.user!;

  // 1. Explicit scope override on user document
  // Fetch fresh user to get leadDataScope
  const fullUser = await User.findById(user.id).select('leadDataScope leadCampaigns role customRoleId').lean();
  const access = await accessOfUser(fullUser as any);
  if (access.mode === 'all') return 'ALL';
  if (access.mode === 'team') return 'TEAM';
  if (access.mode === 'own') return 'OWN';
  if (access.mode === 'campaigns') return 'CAMPAIGNS';

  // 2. Check effective permissions to infer scope
  let permissions: string[];
  if (fullUser?.customRoleId) {
    const customRole = await Role.findById(fullUser.customRoleId);
    permissions = customRole?.permissions || [];
  } else {
    permissions = ROLE_PERMISSIONS[user.role] || [];
  }

  // manage_leads = full admin = ALL
  if (permissions.includes('manage_leads')) return 'ALL';
  // assign_leads = manager-level = TEAM
  if (permissions.includes('assign_leads')) return 'TEAM';
  // view_leads or any lead permission = OWN
  return 'OWN';
}

/**
 * Build a MongoDB filter condition that restricts lead visibility by scope.
 * Returns an object to merge into the query filter.
 */
/** Members of the Sales Teams this person manages (services/salesTeamService.ts). */
async function salesTeamMemberIds(req: AuthenticatedRequest): Promise<mongoose.Types.ObjectId[]> {
  try {
    const { managedMemberIds } = await import('../services/salesTeamService');
    return await managedMemberIds(String(req.tenantId || req.user!.tenantId), String(req.user!.id));
  } catch (e: any) {
    console.error('[lead-scope] sales team lookup failed', e?.message);
    return [];
  }
}

export async function buildLeadScopeFilter(req: AuthenticatedRequest): Promise<Record<string, any>> {
  const scope = await resolveLeadScope(req);

  if (scope === 'ALL') {
    // Admin: see everything in tenant
    return {};
  }

  // Campaign-limited (an outside agency): their campaigns' leads plus leads they created or were given.
  // Never widened by an @tag — the database filter (leadScopePlugin) would refuse it anyway.
  if (scope === 'CAMPAIGNS') {
    const u: any = await User.findById(req.user!.id).select('leadDataScope leadCampaigns customRoleId').lean();
    const access = await accessOfUser(u);
    return campaignScopeFilter(String(req.user!.id), access);
  }

  // A teammate tagged this person on this one lead ("@Kavitha please follow up"): they may open and
  // work it, though it is not theirs. Only for routes about one lead (/:leadId); lists stay as they are.
  const leadId = (req.params as any)?.leadId;
  if (typeof leadId === 'string' && /^[a-f0-9]{24}$/i.test(leadId)) {
    try {
      const { isTaggedOn } = await import('../services/leadMentionService');
      if (await isTaggedOn(String(req.tenantId || req.user!.tenantId), leadId, String(req.user!.id))) return {};
    } catch (e: any) {
      console.error('[lead-scope] tag lookup failed', e?.message);
    }
  }

  if (scope === 'TEAM') {
    // Manager: see leads assigned to self + direct reports
    const teamMembers = await User.find({
      tenantId: req.tenantId,
      managerId: req.user!.id,
      isActive: true
    }).select('_id').lean();

    const teamIds = teamMembers.map(m => m._id);
    teamIds.push(new mongoose.Types.ObjectId(String(req.user!.id)) as any); // include self
    teamIds.push(...(await salesTeamMemberIds(req)) as any[]);

    return { assignedTo: { $in: teamIds } };
  }

  // OWN: only leads assigned to this user — plus, for a Sales Teams manager, their members' leads
  // (they review those leads every day).
  const members = await salesTeamMemberIds(req);
  if (members.length) return { assignedTo: { $in: [new mongoose.Types.ObjectId(String(req.user!.id)), ...members] } };
  return { assignedTo: new mongoose.Types.ObjectId(String(req.user!.id)) };
}

/**
 * Middleware that attaches leadScope and leadScopeFilter to the request
 * so controllers can use them without re-computing.
 */
export const attachLeadScope = () => {
  return async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    try {
      const scope = await resolveLeadScope(req);
      const scopeFilter = await buildLeadScopeFilter(req);
      (req as any).leadScope = scope;
      (req as any).leadScopeFilter = scopeFilter;
      next();
    } catch (error) {
      next(error);
    }
  };
};
