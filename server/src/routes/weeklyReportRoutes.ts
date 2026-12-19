import express from 'express';
import {
  getBatchSummaries,
  getStudentReport,
  getStudentReportHtml,
  sendToStudent,
  sendToBatch,
  getBatches,
  estimateBatch,
  sendToAll,
  sendToBatches,
  getSettings,
  updateSettings,
  searchStudentsForReport,
  getStudentPeriodReport,
  getBatchPeriodReport,
  startPeriodExport,
  getPeriodExport,
  downloadPeriodExport,
} from '../controllers/weeklyReportController';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';

const router = express.Router();

router.use(authMiddleware);
router.use(tenantResolver);

// Admin/instructor reporting surface — gated on the standard reporting permission.
const canReport = roleGuard(['view_reports', 'manage_tenant', 'view_analytics']);

router.get('/batches', canReport, getBatches);
router.get('/summaries', canReport, getBatchSummaries);
router.get('/student/:studentId', canReport, getStudentReport);
router.get('/student/:studentId/preview', canReport, getStudentReportHtml);
router.post('/send', canReport, sendToStudent);
router.post('/send-batch', canReport, sendToBatch);
router.post('/send-batches', canReport, sendToBatches);
router.post('/send-all', canReport, sendToAll);
router.get('/estimate', canReport, estimateBatch);
router.get('/settings', canReport, getSettings);
router.put('/settings', canReport, updateSettings);
router.get('/students', canReport, searchStudentsForReport);
router.get('/period/student/:studentId', canReport, getStudentPeriodReport);
router.get('/period/batch', canReport, getBatchPeriodReport);
router.post('/period/export', canReport, startPeriodExport);
router.get('/period/export/:id', canReport, getPeriodExport);
router.get('/period/export/:id/file', canReport, downloadPeriodExport);

export default router;
