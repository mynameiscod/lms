import express, { Response } from 'express';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import XLSX from 'xlsx';
import { roleGuard, permissionsOf } from '../middleware/roleGuard';
import { buildLeadScopeFilter } from '../middleware/leadScope';
import { AuthenticatedRequest } from '../types';
import { admissionsReport } from '../services/admissionsReportService';
import { leadDashboard } from '../services/leadDashboardService';
import { campaignList, campaignReport, AnalysisInput } from '../services/leadsAnalysisService';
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

// ── Leads Analysis (2026-12-24) ──────────────────────────────────────────────

/** Dates + who may see spend. Default range: last 30 days. At most a year (366 days). */
async function analysisInput(req: AuthenticatedRequest): Promise<AnalysisInput | string> {
  const q = req.query as Record<string, string>;
  const ok = (d?: string) => !d || /^\d{4}-\d{2}-\d{2}$/.test(d);
  if (!ok(q.from) || !ok(q.to)) return 'Invalid date range';
  const to = q.to ? new Date(`${q.to}T23:59:59.999+05:30`) : new Date();
  const from = q.from ? new Date(`${q.from}T00:00:00.000+05:30`) : new Date(to.getTime() - 29 * 86_400_000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) return 'Invalid date range';
  if (to.getTime() - from.getTime() > 366 * 86_400_000) return 'Pick at most one year';
  const perms = await permissionsOf(req.user as any);
  return {
    tenantId: String(req.tenantId), from, to, scope: await buildLeadScopeFilter(req),
    source: q.source || undefined, course: q.course || undefined,
    showSpend: perms.includes('view_leads_analysis_spend'), canExport: perms.includes('export_leads_analysis'),
  };
}

/** GET /analysis/campaigns?from&to — every campaign with leads in the dates. */
router.get('/analysis/campaigns', authMiddleware, tenantResolver, roleGuard(['view_leads_analysis']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const input = await analysisInput(req);
    if (typeof input === 'string') return res.status(400).json({ success: false, message: input });
    res.json({ success: true, data: await campaignList(input) });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to build the analysis' });
  }
});

/** GET /analysis/campaign?key=&from&to&compare=1 — one campaign's full report. */
router.get('/analysis/campaign', authMiddleware, tenantResolver, roleGuard(['view_leads_analysis']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const input = await analysisInput(req);
    if (typeof input === 'string') return res.status(400).json({ success: false, message: input });
    const key = String(req.query.key || '').slice(0, 300);
    if (!key) return res.status(400).json({ success: false, message: 'Pick a campaign' });
    res.json({ success: true, data: await campaignReport({ ...input, key, compare: req.query.compare !== '0' }) });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to build the report' });
  }
});

/** GET /analysis/campaign.xlsx?key=&from&to — the same report as an Excel workbook, one sheet per table. */
router.get('/analysis/campaign.xlsx', authMiddleware, tenantResolver, roleGuard(['view_leads_analysis']), roleGuard(['export_leads_analysis']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const input = await analysisInput(req);
    if (typeof input === 'string') return res.status(400).json({ success: false, message: input });
    const key = String(req.query.key || '').slice(0, 300);
    if (!key) return res.status(400).json({ success: false, message: 'Pick a campaign' });
    const r: any = await campaignReport({ ...input, key, compare: false });
    const day = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
    const p = (v: number | null) => (v === null || v === undefined ? '' : `${v}%`);
    const wb = XLSX.utils.book_new();
    const t = r.totals;
    const summary: any[][] = [
      ['Campaign', r.name], ['From', day(new Date(r.range.from))], ['To', day(new Date(r.range.to))],
      ['Counted', 'Leads that came in, or came back through this campaign, between these dates, with where they are today'], [],
      ['Measure', 'Count', '% of leads'],
      ['Leads', t.leads, ''], ['  New leads', t.newLeads, ''], ['  Came back (already a lead)', t.cameBack, ''], ['Contacted', t.contacted, p(t.contactedPct)], ['Connected', t.connected, p(t.connectedPct)],
      ['Qualified', t.qualified, p(t.qualifiedPct)], ['Demo booked', t.demoBooked, ''], ['Demo attended', t.demoAttended, p(t.demoAttendedPct)],
      ['Seat reserved', t.seatReserved, p(t.seatReservedPct)], ['Enrolled', t.enrolled, p(t.enrolledPct)],
      ['Lost', t.lost, p(t.lostPct)], ['Still open', t.open, p(t.openPct)],
      ['Median minutes to first call', t.medianFirstCallMin ?? '', ''],
    ];
    if (r.cost) summary.push([], ['Ad spend (₹)', r.cost.spend ?? 'not synced'], ['Cost per lead', r.cost.costPerLead ?? ''], ['Cost per connected', r.cost.costPerConnected ?? ''], ['Cost per seat reserved', r.cost.costPerSeat ?? ''], ['Cost per admission', r.cost.costPerAdmission ?? '']);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), 'Summary');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Reason', 'Lost leads', '% of lost'], ...r.lossReasons.map((x: any) => [x.label, x.count, p(x.pct)]), [], ['What the counsellor wrote', 'Put under', 'Leads'], ...r.reasonTexts.map((x: any) => [x.text, x.group, x.count])]), 'Lost reasons');
    const groupSheet = (rows: any[], first: string) => [[first, 'Leads', 'Connected', 'Connected %', 'Qualified', 'Seat reserved', 'Enrolled', 'Lost', 'Lost %', 'Main lost reason'],
      ...rows.map((x: any) => [x.label, x.leads, x.connected, p(x.connectedPct), x.qualified, x.seatReserved, x.enrolled, x.lost, p(x.lostPct), x.topLostReason || ''])];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(groupSheet(r.education, 'Education')), 'Education');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(groupSheet(r.passoutYear, 'Pass-out year')), 'Pass-out year');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(groupSheet(r.location, 'Location')), 'Location');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(groupSheet(r.priority, 'Lead score')), 'Lead score');
    const ads = groupSheet(r.ads, 'Ad');
    if (r.showSpend) { ads[0].push('Spend (₹)', 'Cost per lead', 'Cost per admission'); r.ads.forEach((a: any, i: number) => ads[i + 1].push(a.spend ?? '', a.costPerLead ?? '', a.costPerAdmission ?? '')); }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ads), 'Ads');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(groupSheet(r.trend.rows, r.trend.unit === 'day' ? 'Day' : 'Week')), r.trend.unit === 'day' ? 'By day' : 'By week');
    const cs = groupSheet(r.counsellors, 'Counsellor'); cs[0].push('Median minutes to first call'); r.counsellors.forEach((c: any, i: number) => cs[i + 1].push(c.medianFirstCallMin ?? ''));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cs), 'Counsellors');
    const safe = String(r.name).replace(/[^A-Za-z0-9 _-]+/g, '').trim().slice(0, 60) || 'campaign';
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Leads analysis - ${safe} - ${day(input.from)} to ${day(input.to)}.xlsx"`);
    res.send(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to build the download' });
  }
});

export default router;
