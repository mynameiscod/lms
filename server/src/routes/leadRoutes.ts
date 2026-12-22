import express from 'express';
import { listLeadAiCalls, streamLeadAiCallRecording } from '../controllers/leadAiCallsController';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import {
  getLeads, getLeadCounts,
  getLeadById,
  createLead,
  updateLead,
  changeLeadStage,
  resendSeatConfirmation,
  bulkChangeStage,
  bulkAssignLeads,
  getMilestoneSummary,
  getLeadCounsellors, getLeadTeamManagers,
  getFollowUpQueue,
  approveStageChange,
  addLeadActivity, logCallClick, logWhatsAppClick, staffHeartbeat, getTeamOverview, getTeamPerson,
  deleteLead,
  getLeadAnalytics,
  convertToStudent,
  exportLeads,
  importLeads,
  getManagerBoard,
  getLeadAuditLogs,
  getMyPerformance,
  getTeamActivity,
  getTeamActivityDetails,
  getLeadSources, getLeadAds,
  quickUpdateLead,
  getAgingLeads,
  getDuplicateLeads,
  mergeDuplicateLeads,
  getFunnelAnalytics,
  updateLeadFee,
  getStaleFollowupLeads,
} from '../controllers/leadController';
import { authMiddleware } from '../middleware/auth';
import { getBulkReassignOptions, previewBulkReassign, runBulkReassign, listBulkReassignRuns, getBulkReassignRun, undoBulkReassign } from '../controllers/leadBulkReassignController';
import { getLeadWebsiteVisits, deleteLeadWebsiteVisits, deleteWebsiteVisitorById } from '../controllers/websiteVisitsController';
import { getLeadLive, getLeadLiveTvSettings, putLeadLiveTvSettings } from '../controllers/leadLiveController';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';

// Ensure recordings directory exists
const recordingsDir = 'uploads/recordings';
if (!fs.existsSync(recordingsDir)) {
  fs.mkdirSync(recordingsDir, { recursive: true });
}

// Multer config: accept audio files only, max 50 MB
const recordingStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, recordingsDir),
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `recording-${unique}${path.extname(file.originalname)}`);
  }
});
// Multer config for call recordings — no file-type filter so all phone
// audio formats work (iOS/Android send various MIME types). Limit 100 MB.
const uploadRecording = multer({
  storage: recordingStorage,
  limits: { fileSize: 100 * 1024 * 1024 } // 100 MB
});

const router = express.Router();

// Analytics & reports (need view_lead_analytics or manage_leads)
router.get('/stale-followups', authMiddleware, tenantResolver, roleGuard(['view_lead_analytics', 'manage_leads']), getStaleFollowupLeads);
router.get('/analytics', authMiddleware, tenantResolver, roleGuard(['view_lead_analytics', 'manage_leads']), getLeadAnalytics);
router.get('/funnel-analytics', authMiddleware, tenantResolver, roleGuard(['view_lead_analytics', 'manage_leads']), getFunnelAnalytics);
router.get('/manager-board', authMiddleware, tenantResolver, roleGuard(['view_lead_analytics', 'manage_leads']), getManagerBoard);
router.get('/audit-logs', authMiddleware, tenantResolver, roleGuard(['manage_leads']), getLeadAuditLogs);

// Telecaller self-performance
router.get('/my-performance', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads', 'create_leads', 'edit_leads']), getMyPerformance);
// Team activity report (per-person, daily) — admins/managers
router.get('/team-activity', authMiddleware, tenantResolver, roleGuard(['manage_leads', 'view_lead_analytics', 'view_reports', 'view_analytics']), getTeamActivity);
router.get('/team-activity/overview', authMiddleware, tenantResolver, roleGuard(['manage_leads', 'view_lead_analytics', 'view_reports', 'view_analytics']), getTeamOverview);
router.get('/team-activity/person', authMiddleware, tenantResolver, roleGuard(['manage_leads', 'view_lead_analytics', 'view_reports', 'view_analytics']), getTeamPerson);
router.post('/heartbeat', authMiddleware, tenantResolver, staffHeartbeat);
router.get('/team-activity/details', authMiddleware, tenantResolver, roleGuard(['manage_leads', 'view_lead_analytics', 'view_reports', 'view_analytics']), getTeamActivityDetails);

// Export / Import (need export_leads or manage_leads)
router.get('/sources', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads']), getLeadSources);
router.get('/ads', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads']), getLeadAds);
router.get('/export', authMiddleware, tenantResolver, roleGuard(['export_leads', 'manage_leads']), exportLeads);
router.post('/import', authMiddleware, tenantResolver, roleGuard(['export_leads', 'manage_leads']), importLeads);

// Lead aging board + duplicate detection. These MUST stay above GET /:leadId, or Express
// treats "aging" / "duplicates" as a lead id and these pages never load.
router.get('/aging', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads']), getAgingLeads);
router.get('/duplicates', authMiddleware, tenantResolver, roleGuard(['manage_leads']), getDuplicateLeads);
router.post('/duplicates/merge', authMiddleware, tenantResolver, roleGuard(['manage_leads']), mergeDuplicateLeads);

// Who can be assigned leads (literal path, above /:leadId)
router.get('/counsellors', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads']), getLeadCounsellors);
router.get('/team-managers', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads']), getLeadTeamManagers);

// Milestone strip + follow-up queue (literal paths, above /:leadId)
router.get('/milestone-summary', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads']), getMilestoneSummary);
router.get('/queue', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads']), getFollowUpQueue);

// Bulk actions (literal paths; POST so they never collide with /:leadId GETs)
router.post('/bulk/stage', authMiddleware, tenantResolver, roleGuard(['manage_leads', 'assign_leads']), bulkChangeStage);
router.post('/bulk/assign', authMiddleware, tenantResolver, roleGuard(['manage_leads', 'assign_leads']), bulkAssignLeads);
// Bulk reassign: share leads between counsellors (round robin / fewest open), optional stage, undo.
const canAssign = roleGuard(['manage_leads', 'assign_leads']);
router.get('/bulk-reassign/options', authMiddleware, tenantResolver, canAssign, getBulkReassignOptions);
router.post('/bulk-reassign/preview', authMiddleware, tenantResolver, canAssign, previewBulkReassign);
router.post('/bulk-reassign', authMiddleware, tenantResolver, canAssign, runBulkReassign);
router.get('/bulk-reassign/runs', authMiddleware, tenantResolver, canAssign, listBulkReassignRuns);
router.get('/bulk-reassign/runs/:runId', authMiddleware, tenantResolver, canAssign, getBulkReassignRun);
router.post('/bulk-reassign/runs/:runId/undo', authMiddleware, tenantResolver, canAssign, undoBulkReassign);

// CRUD — granular permissions
// Live Leads Dashboard: today, right now (own scope; admins see everyone).
router.get('/live', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads', 'view_lead_analytics']), getLeadLive);
router.get('/live/tv-settings', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads', 'view_lead_analytics']), getLeadLiveTvSettings);
router.put('/live/tv-settings', authMiddleware, tenantResolver, roleGuard(['manage_leads']), putLeadLiveTvSettings);

// Website visits (visitor tracking): the lead page's timeline; delete requests are admin-only.
router.delete('/website-visitors/:visitorId', authMiddleware, tenantResolver, roleGuard(['manage_leads']), deleteWebsiteVisitorById);
router.get('/:leadId/website-visits', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads']), getLeadWebsiteVisits);
router.delete('/:leadId/website-visits', authMiddleware, tenantResolver, roleGuard(['manage_leads']), deleteLeadWebsiteVisits);

router.get('/', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads']), getLeads);
// The Lead Dashboard's tiles, funnel and tab counts, counted with the list's own filter.
router.post('/counts', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads']), getLeadCounts);
router.get('/:leadId', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads']), getLeadById);
router.get('/:leadId/ai-calls', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads']), listLeadAiCalls);
router.get('/:leadId/ai-calls/:callId/recording', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads']), streamLeadAiCallRecording);
router.post('/', authMiddleware, tenantResolver, roleGuard(['create_leads', 'manage_leads']), createLead);
router.put('/:leadId', authMiddleware, tenantResolver, roleGuard(['edit_leads', 'manage_leads']), updateLead);
router.delete('/:leadId', authMiddleware, tenantResolver, roleGuard(['delete_leads', 'manage_leads']), deleteLead);

// Quick update (telecaller-friendly single endpoint)
router.patch('/:leadId/quick-update', authMiddleware, tenantResolver, roleGuard(['edit_leads', 'manage_leads', 'create_leads']), quickUpdateLead);

// Stage change (need edit permission or create_leads for telecallers)
router.patch('/:leadId/stage', authMiddleware, tenantResolver, roleGuard(['edit_leads', 'manage_leads', 'create_leads']), changeLeadStage);
router.post('/:leadId/seat-confirmation/resend', authMiddleware, tenantResolver, roleGuard(['edit_leads', 'manage_leads', 'create_leads']), resendSeatConfirmation);

// Approve pending stage change (admins/managers only)
router.post('/:leadId/approve-stage', authMiddleware, tenantResolver, roleGuard(['manage_leads']), approveStageChange);

// Activities (anyone who can view or edit can add activities)
router.post('/:leadId/activities', authMiddleware, tenantResolver, roleGuard(['edit_leads', 'view_leads', 'manage_leads']), uploadRecording.single('recording'), addLeadActivity);
router.post('/:leadId/call-click', authMiddleware, tenantResolver, roleGuard(['edit_leads', 'view_leads', 'manage_leads']), logCallClick);
router.post('/:leadId/whatsapp-click', authMiddleware, tenantResolver, roleGuard(['edit_leads', 'view_leads', 'manage_leads']), logWhatsAppClick);

// Convert to student (need convert_leads or manage_leads)
router.post('/:leadId/convert', authMiddleware, tenantResolver, roleGuard(['convert_leads', 'manage_leads']), convertToStudent);

// P5: Fee & Payment
router.patch('/:leadId/fee', authMiddleware, tenantResolver, roleGuard(['edit_leads', 'manage_leads']), updateLeadFee);

export default router;
