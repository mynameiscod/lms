import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { authMiddleware } from '../middleware/auth';
import { tenantMiddleware } from '../middleware/tenantMiddleware';
import { roleGuard } from '../middleware/roleGuard';
import * as ctrl from '../controllers/thinkingLabController';
import * as member from '../controllers/thinkingMemberController';
import { requireCareerPilotFeature } from '../middleware/careerPilotEntitlement';

const router = express.Router();
router.use(authMiddleware, tenantMiddleware);

// Voice "Explain to AI" upload (audio/video, transcribed then discarded).
const tmpDir = path.join(process.cwd(), 'uploads', 'thinking-voice-tmp');
if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
const voiceUpload = multer({
  storage: multer.diskStorage({
    destination: (_r, _f, cb) => cb(null, tmpDir),
    filename: (_r, f, cb) => cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(f.originalname) || '.webm'}`),
  }),
  limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB
  fileFilter: (_r, f, cb) => cb(null, /^(audio|video)\//.test(f.mimetype)),
});

// Student — daily challenge loop
// A CareerPilot member needs membership (or a free 'thinking_lab' tier); LMS students are unaffected.
const memberGate = requireCareerPilotFeature('thinking_lab');
// CareerPilot members: the daily set from the shared bank (controllers/thinkingMemberController).
router.get('/member/today', memberGate, member.today);
router.get('/member/history', memberGate, member.history);
router.post('/member/practice', memberGate, member.practice);
router.get('/member/questions/:id', memberGate, member.review);
router.post('/member/questions/:id/answer', memberGate, member.answer);
router.post('/member/questions/:id/hint', memberGate, member.hint);
router.post('/member/questions/:id/run', memberGate, member.run);
router.post('/member/questions/:id/logic', memberGate, member.logic);
router.get('/today', memberGate, ctrl.getToday);
router.get('/assigned', memberGate, ctrl.assigned);
router.post('/next', memberGate, ctrl.nextChallenge);
router.get('/stats', memberGate, ctrl.stats);
router.get('/badges', memberGate, ctrl.badges);
router.get('/leaderboard', memberGate, ctrl.leaderboard);
router.get('/profile', memberGate, ctrl.getProfile);
router.get('/analytics', memberGate, ctrl.analytics);
router.post('/:id/approach', memberGate, ctrl.saveApproach);   // think-first gate (>=30 words)
router.post('/:id/hint', memberGate, ctrl.revealHint);
router.post('/:id/puzzle-answer', memberGate, ctrl.puzzleAnswer);
router.post('/:id/puzzle-hint', memberGate, ctrl.puzzleHint);
router.post('/:id/run', memberGate, ctrl.run);
router.post('/:id/submit', memberGate, ctrl.submit);
router.post('/:id/voice', memberGate, voiceUpload.single('recording'), ctrl.voiceExplain);
router.post('/:id/journal', memberGate, ctrl.saveJournal);
router.post('/:id/explain', memberGate, ctrl.explain);

// Admin / instructor — question bank
// The institute's own problem list and its per-day schedule (/admin/problems, /admin/schedule) were
// retired on 2026-11-30: questions live in the shared bank (Problem Bank → Thinking Lab) and days are
// planned with Daily Lab Tracks. Old problems stay in the database, read-only, for students' history.

export default router;
