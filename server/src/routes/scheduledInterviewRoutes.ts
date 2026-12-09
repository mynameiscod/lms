import express from 'express';
import {
  createInterview,
  getInterviews,
  getInterviewById,
  updateInterview,
  deleteInterview,
  addStudents,
  submitFeedback,
  getFeedback,
  releaseFeedback,
  releaseAllFeedback,
  getMyInterviews,
  getMyFeedback,
  getMyFeedbackForInterview,
  resendInvites,
  getStudentInterviewsAdmin,
} from '../controllers/scheduledInterviewController';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';

const router = express.Router();

const adminGuard = roleGuard(['manage_tenant_courses', 'manage_leads', 'manage_tenant', 'assign_interviews']);
/**
 * Staff who run scheduled interviews: the same keys as the "Scheduled Interviews" menu item, plus
 * evaluate_interviews for interviewers giving feedback. Before 2026-12-09 these routes only needed a
 * login, so a student could create, edit or release interviews (permission audit).
 */
const staffGuard = roleGuard([
  'assign_interviews', 'evaluate_interviews', 'manage_tenant_users', 'create_courses', 'edit_courses',
  'manage_own_courses', 'manage_tenant', 'manage_tenant_courses', 'manage_leads',
]);

// ── Student routes (all authenticated users) ─────────────────────────────────
router.get('/my', authMiddleware, tenantResolver, getMyInterviews);
router.get('/my-feedback', authMiddleware, tenantResolver, getMyFeedback);
router.get('/:id/my-feedback', authMiddleware, tenantResolver, getMyFeedbackForInterview);

// ── Admin / Staff routes ──────────────────────────────────────────────────────
router.post('/', authMiddleware, tenantResolver, staffGuard, createInterview);
router.get('/', authMiddleware, tenantResolver, staffGuard, getInterviews);
router.get('/:id', authMiddleware, tenantResolver, staffGuard, getInterviewById);
router.put('/:id', authMiddleware, tenantResolver, staffGuard, updateInterview);
router.delete('/:id', authMiddleware, tenantResolver, adminGuard, deleteInterview);
router.post('/:id/students', authMiddleware, tenantResolver, staffGuard, addStudents);
router.post('/:id/resend-email', authMiddleware, tenantResolver, staffGuard, resendInvites);
router.get('/student/:studentId', authMiddleware, tenantResolver, staffGuard, getStudentInterviewsAdmin);

// Feedback management
router.post('/:id/feedback/:studentId', authMiddleware, tenantResolver, staffGuard, submitFeedback);
router.get('/:id/feedback/:studentId', authMiddleware, tenantResolver, staffGuard, getFeedback);
router.patch('/:id/feedback/:studentId/release', authMiddleware, tenantResolver, staffGuard, releaseFeedback);
router.patch('/:id/release-all', authMiddleware, tenantResolver, staffGuard, releaseAllFeedback);

export default router;
