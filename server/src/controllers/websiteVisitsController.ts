import { Response } from 'express';
import mongoose from 'mongoose';
import Lead from '../models/Lead';
import AuditLog from '../models/AuditLog';
import { AuthenticatedRequest } from '../types';
import { buildLeadScopeFilter } from '../middleware/leadScope';
import { visitsForLead, deleteLeadVisitorData, deleteVisitorData, cleanTrackingId } from '../services/websiteTracking/link';
import { leadJourney } from '../services/websiteTracking/adFunnel';
import { permissionsOf } from '../middleware/roleGuard';

/**
 * Website visits on the lead page (visitor tracking, phase 2). Same access as the lead itself
 * (the lead scope filter), and every view is written to the audit log, as the spec asks.
 */
async function audit(req: AuthenticatedRequest, action: 'VIEW' | 'DELETE', details: string, targetId?: any, metadata?: Record<string, any>) {
  try {
    await AuditLog.create({
      tenantId: req.tenantId, userId: req.user!.id, action, module: 'LEAD', targetType: 'LeadWebsiteVisits',
      targetId, details, metadata, ipAddress: req.ip,
    });
  } catch (e) { console.error('[website-visits audit]', e); }
}

async function leadInScope(req: AuthenticatedRequest) {
  if (!mongoose.isValidObjectId(req.params.leadId)) return null;
  const scope = await buildLeadScopeFilter(req);
  return Lead.findOne({ _id: req.params.leadId, tenantId: req.tenantId, ...scope }).select('_id name visitorId').lean() as any;
}

/** GET /api/v1/leads/:leadId/website-visits */
export async function getLeadWebsiteVisits(req: AuthenticatedRequest, res: Response) {
  try {
    const lead = await leadInScope(req);
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });
    const data = await visitsForLead(req.tenantId, lead._id);
    if (data.linked) await audit(req, 'VIEW', `Viewed website visits of ${lead.name}`, lead._id, { sessions: data.totalSessions });
    return res.json({ success: true, data });
  } catch (e: any) {
    return res.status(500).json({ success: false, message: 'Failed to load website visits', error: e.message });
  }
}

/**
 * GET /api/v1/leads/:leadId/attribution — "Where they came from": channel, campaign, consent,
 * ChatGPT Ads conversion delivery and the visitor journey. Same access as the lead. Never returns
 * click references; delivery attempts/errors and campaign ids only for view_ad_conversions /
 * manage_ad_integrations (or an institute admin without a custom role).
 */
export async function getLeadAttribution(req: AuthenticatedRequest, res: Response) {
  try {
    const lead = await leadInScope(req);
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });
    const u: any = req.user;
    const perms = await permissionsOf(u).catch(() => [] as string[]);
    const canSeeDelivery = u?.role === 'SUPER_ADMIN' || (u?.role === 'TENANT_ADMIN' && !u?.customRoleId)
      || perms.includes('view_ad_conversions') || perms.includes('manage_ad_integrations');
    const data = await leadJourney(String(req.tenantId), String(lead._id), { canSeeDelivery });
    return res.json({ success: true, data });
  } catch (e: any) {
    return res.status(500).json({ success: false, message: 'Failed to load where this lead came from' });
  }
}

/** DELETE /api/v1/leads/:leadId/website-visits — a delete request for everything tracked for a lead. */
export async function deleteLeadWebsiteVisits(req: AuthenticatedRequest, res: Response) {
  try {
    const lead = await leadInScope(req);
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });
    const deleted = await deleteLeadVisitorData(req.tenantId, lead._id, lead.visitorId);
    await audit(req, 'DELETE', `Deleted website visits of ${lead.name}`, lead._id, deleted as any);
    return res.json({ success: true, message: 'Website visit data deleted', data: deleted });
  } catch (e: any) {
    return res.status(500).json({ success: false, message: 'Failed to delete website visits', error: e.message });
  }
}

/** DELETE /api/v1/leads/website-visitors/:visitorId — a delete request by visitor id (no lead needed). */
export async function deleteWebsiteVisitorById(req: AuthenticatedRequest, res: Response) {
  try {
    const visitorId = cleanTrackingId(req.params.visitorId);
    if (!visitorId) return res.status(400).json({ success: false, message: 'Invalid visitor id' });
    const deleted = await deleteVisitorData(req.tenantId, [visitorId]);
    await audit(req, 'DELETE', `Deleted website visitor ${visitorId}`, undefined, { visitorId, ...deleted });
    return res.json({ success: true, message: 'Website visitor data deleted', data: deleted });
  } catch (e: any) {
    return res.status(500).json({ success: false, message: 'Failed to delete visitor data', error: e.message });
  }
}
