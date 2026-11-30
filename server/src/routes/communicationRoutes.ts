import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { authMiddleware } from '../middleware/auth';
import { tenantMiddleware } from '../middleware/tenantMiddleware';
import { roleGuard } from '../middleware/roleGuard';
import * as ctrl from '../controllers/communicationController';
import * as coach from '../controllers/communicationCoachController';

const router = express.Router();
const tmpDir = path.join(process.cwd(), 'uploads', 'communication-tmp');
try { fs.mkdirSync(tmpDir, { recursive: true }); } catch { /* exists */ }
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, tmpDir),
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname) || '.webm'}`),
  }),
  limits: { fileSize: 200 * 1024 * 1024 }, // 200 MB per recording
});
// Seeing progress is its own permission, so a placement officer can follow who is ready without managing challenges.
const VIEW = roleGuard(['view_communication_progress', 'manage_communication_lab', 'view_reports', 'manage_tenant']);
const ADMIN = roleGuard(['manage_communication_lab', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_tenant']);
// Writing challenges: managers, and staff given add_communication_questions (their challenges stay drafts).
const WRITE = roleGuard(['manage_communication_lab', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_tenant', 'add_communication_questions']);

router.use(authMiddleware, tenantMiddleware);

// Admin — monitoring + challenge management (declared before /:id student routes)
router.get('/admin/coach/overview', VIEW, coach.adminCoachOverview);
router.get('/admin/coach/readiness/:studentId', VIEW, coach.adminStudentReadiness);
router.get('/admin/coach/students/:studentId', VIEW, coach.adminCoachStudent);
router.post('/admin/coach/override', ADMIN, coach.adminReadinessOverride);
router.get('/admin/dashboard', ADMIN, ctrl.adminDashboard);
router.get('/admin/students', ADMIN, ctrl.adminStudents);
router.get('/admin/students/:studentId', ADMIN, ctrl.adminStudentDetail);
router.get('/admin/attempts/:id/feedback', ADMIN, ctrl.getInstructorFeedback);
router.post('/admin/attempts/:id/feedback', ADMIN, ctrl.instructorFeedback);
router.get('/admin/challenges', WRITE, ctrl.listChallenges);
router.get('/admin/challenges/duplicates', ADMIN, ctrl.commDuplicates);
router.post('/admin/challenges/duplicates/remove', ADMIN, ctrl.removeCommDuplicatesHandler);
router.post('/admin/challenges', WRITE, ctrl.createChallenge);
router.post('/admin/challenges/reorder', ADMIN, ctrl.reorderChallenges);
router.patch('/admin/challenges/:id', WRITE, ctrl.updateChallenge);
router.delete('/admin/challenges/:id', ADMIN, ctrl.deleteChallenge);
router.get('/admin/schedule', ADMIN, ctrl.listCommSchedule);
router.post('/admin/schedule', ADMIN, ctrl.scheduleCommChallenge);
router.delete('/admin/schedule/:id', ADMIN, ctrl.deleteCommSchedule);

// Student
router.get('/coach', coach.getCoach);
router.get('/coach/compare', coach.getCoachCompare);
router.post('/coach/submit', upload.single('recording'), coach.submitCoach);
router.get('/today', ctrl.getToday);
router.get('/profile', ctrl.getProfile);
router.put('/profile', ctrl.updateProfile);
router.post('/submit', upload.single('recording'), ctrl.submit);
router.get('/jobs/:id', ctrl.getJob);
router.get('/history', ctrl.getHistory);
router.get('/progress', ctrl.getProgress);
router.get('/achievements', ctrl.getAchievements);
router.get('/leaderboard', ctrl.getLeaderboard);
router.get('/attempts/:id', ctrl.getAttempt);
router.get('/play/:id', ctrl.playRecording);

export default router;
