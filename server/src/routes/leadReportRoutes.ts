import express, { Response } from 'express';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import { buildLeadScopeFilter } from '../middleware/leadScope';
import { AuthenticatedRequest } from '../types';
import { admissionsReport } from '../services/admissionsReportService';
import { leadDashboard } from '../services/leadDashboardService';
import { resolveLeadListFilter, plainListParams } from '../controllers/leadController';

/** Query keys of /dashboard that are not part of the Lead Dashboard's filter row. */
const NOT_ROW_FILTERS = ['from', 'to', 'countBy', 'dateFrom', 'dateTo', 'dateField', 'page', 'limit', 'sort', 'dir', 'followUp', 'openOnly', 'milestone', 'tab'];

/** Admissions reports — mounted at /lead-reports. */
const router = express.Router();

/** GET /admissions?from=YYYY-MM-DD&to=YYYY-MM-DD&assignedTo=&source= (max 366 days) */
router.get('/admissions', authMiddleware, tenantResolver, roleGuard(['view_lead_analytics', 'manage_leads']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const q = req.query as Record<string, string>;
    const to = q.to ? new Date(`${q.to}T23:59:59.999+05:30`) : new Date();
    const from = q.from ? new Date(`${q.from}T00:00:00.000+05:30`) : new Date(to.getTime() - 29 * 86_400_000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
      return res.status(400).json({ success: false, message: 'Invalid date range' });
    }
    if (to.getTime() - from.getTime() > 366 * 86_400_000) return res.status(400).json({ success: false, message: 'Pick at most one year' });
    const data = await admissionsReport({
      tenantId: String(req.tenantId), from, to, scope: await buildLeadScopeFilter(req),
      assignedTo: q.assignedTo || undefined, source: q.source || undefined, course: q.course || undefined,
    });
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to build the report' });
  }
});

/**
 * GET /dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD&countBy=created|activity — Lead Dashboard (dates optional = all time;
 * countBy: dates mean when the lead was created, or when each step happened).
 * Anyone who can see leads; numbers are limited to the leads they may see.
 */
router.get('/dashboard', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const q = req.query as Record<string, string>;
    const from = q.from ? new Date(`${q.from}T00:00:00.000+05:30`) : undefined;
    const to = q.to ? new Date(`${q.to}T23:59:59.999+05:30`) : undefined;
    if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime())) || (from && to && from > to)) {
      return res.status(400).json({ success: false, message: 'Invalid date range' });
    }
    const scope = await buildLeadScopeFilter(req);
    // The filter row (stage, course, source, counsellor, search…): the list's own filter, without dates.
    const rowParams = plainListParams(q);
    for (const k of NOT_ROW_FILTERS) delete rowParams[k];
    const narrow = Object.values(rowParams).some(Boolean) ? (await resolveLeadListFilter(req, rowParams, scope)).filter : null;
    const data = await leadDashboard({ tenantId: String(req.tenantId), scope, userId: String(req.user!.id), from, to, countBy: q.countBy === 'activity' ? 'activity' : 'created', narrow });
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load the dashboard' });
  }
});

export default router;
