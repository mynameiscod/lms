import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import {
  listTracks, createTrack, updateTrack, deleteTrack, getTrack,
  libraryFor, setTrackItems, autofillTrack,
  listAssignments, upsertAssignment, bulkAssign, deleteAssignment, previewToday,
  myGate, studentGate, setBypass, labProgress, labStudentProgress, xpLeaderboard, labDayProgress, remindLabDay,
} from '../controllers/labTrackController';
import {
  listStudentTasks, getStudentTask, createStudentTask, cancelStudentTask, removeTaskStudent, studentPicker, pickerBatches,
} from '../controllers/labStudentTaskController';

const router = Router();

/**
 * Authoring a track and attaching it to a batch both use the existing lab-management
 * permissions, so nobody gains reach they did not already have over these modules.
 * Reading is deliberately wider than writing: an instructor may need to see which day a
 * batch is on without being able to rewrite the plan under them.
 */
const MANAGE = roleGuard(['manage_thinking_lab', 'manage_communication_lab', 'manage_tenant']);
const VIEW = roleGuard(['manage_thinking_lab', 'manage_communication_lab', 'manage_tenant', 'view_reports']);

// Content library for the builder's picker
router.get('/library', authMiddleware, tenantResolver, VIEW, libraryFor);

// Tracks
router.get('/', authMiddleware, tenantResolver, VIEW, listTracks);
router.post('/', authMiddleware, tenantResolver, MANAGE, createTrack);
/* Literal single-segment routes MUST sit above '/:id'. Express matches in declaration
 * order, so with '/:id' first a request for /leaderboard was routed into getTrack with
 * id='leaderboard' and answered 404 — which the dashboard widget swallowed, showing an
 * empty space rather than an error. Same for /progress. */
// Everyone sees the board — it is a motivator, so it needs no admin permission.
router.get('/leaderboard', authMiddleware, tenantResolver, xpLeaderboard);
router.get('/progress', authMiddleware, tenantResolver, VIEW, labProgress);
router.get('/progress/student', authMiddleware, tenantResolver, VIEW, labStudentProgress);
router.get('/progress/day', authMiddleware, tenantResolver, VIEW, labDayProgress);
router.post('/progress/remind', authMiddleware, tenantResolver, VIEW, remindLabDay);

// Student tasks (2026-12-19): a lab question for one or more chosen students, on top of the batch's day.
// Before '/:id' so these paths are not read as a track id.
router.get('/student-tasks', authMiddleware, tenantResolver, VIEW, listStudentTasks);
router.post('/student-tasks', authMiddleware, tenantResolver, MANAGE, createStudentTask);
router.get('/student-tasks/:id', authMiddleware, tenantResolver, VIEW, getStudentTask);
router.delete('/student-tasks/:id', authMiddleware, tenantResolver, MANAGE, cancelStudentTask);
router.delete('/student-tasks/:id/students/:studentId', authMiddleware, tenantResolver, MANAGE, removeTaskStudent);
router.get('/student-picker', authMiddleware, tenantResolver, MANAGE, studentPicker);
router.get('/student-picker/batches', authMiddleware, tenantResolver, MANAGE, pickerBatches);

router.get('/:id', authMiddleware, tenantResolver, VIEW, getTrack);
router.put('/:id', authMiddleware, tenantResolver, MANAGE, updateTrack);
router.delete('/:id', authMiddleware, tenantResolver, MANAGE, deleteTrack);
router.put('/:id/items', authMiddleware, tenantResolver, MANAGE, setTrackItems);
router.post('/:id/autofill', authMiddleware, tenantResolver, MANAGE, autofillTrack);

// Batch assignments + config
router.get('/assignments/list', authMiddleware, tenantResolver, VIEW, listAssignments);
router.post('/assignments', authMiddleware, tenantResolver, MANAGE, upsertAssignment);
router.post('/assignments/bulk', authMiddleware, tenantResolver, MANAGE, bulkAssign);
router.delete('/assignments/:id', authMiddleware, tenantResolver, MANAGE, deleteAssignment);
router.get('/assignments/preview', authMiddleware, tenantResolver, VIEW, previewToday);


// Gate: the student's own state needs no admin permission, only a session.
router.get('/gate/me', authMiddleware, tenantResolver, myGate);
router.get('/gate/student/:userId', authMiddleware, tenantResolver, VIEW, studentGate);
router.post('/gate/bypass', authMiddleware, tenantResolver, MANAGE, setBypass);

export default router;
