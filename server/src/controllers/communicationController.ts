import { Request, Response } from 'express';
import { trialAllowsAnother } from '../services/trialService';
import crypto from 'crypto';
import fs from 'fs';
import mongoose from 'mongoose';
import CommunicationProfile from '../models/CommunicationProfile';
import CommunicationChallenge, { challengeAudienceFilter, CHALLENGE_AUDIENCES } from '../models/CommunicationChallenge';
import { audienceServes, readMemberAudience } from '../models/memberAudience';
import CommunicationSchedule from '../models/CommunicationSchedule';
import { resolveLabDay, labDayStatus } from '../services/labTrackService';
import { labBatchFor } from '../services/placementBatchService';
import CommunicationAttempt from '../models/CommunicationAttempt';
import CommunicationJob from '../models/CommunicationJob';
import CommunicationStreak from '../models/CommunicationStreak';
import User from '../models/User';
import { allowedByRoleOrPermission } from '../middleware/roleGuard';
import * as bunny from '../services/bunnyStorageService';
import { transcribeFile, isNoAudio, STT_BUSY_MESSAGE } from '../services/speakingService';
import { evaluateIntroduction, computeSpeechMetrics, generateTemplate } from '../services/communicationEvalService';
import { ensureSeedChallenges } from '../seed/communicationChallenges';
import { permissionsOf } from '../middleware/roleGuard';
import { findCommDuplicates, removeCommDuplicates } from '../services/labDuplicates';
import { isNoSpeechTranscript, isSilentAudio } from '../services/communicationCoachService';
import { createNotifications } from '../notifications/notificationService';
import { personalItemsFor, PersonalItem } from '../services/labStudentTaskService';
import { evaluateAchievements, getAchievementsForStudent, computeLeaderboard } from '../services/communicationGamificationService';
import CommunicationInstructorFeedback from '../models/CommunicationInstructorFeedback';
import CommunicationAuditLog from '../models/CommunicationAuditLog';
import * as settings from '../services/settingsService';
import { isCareerPilotMember } from '../services/careerPilotPopulation';
import { awardLabDay, labStreakSettingsFor, LabDayAward } from '../services/labRewardService';
import { advanceLabStreak } from '../data/labStreakPolicy';
import { istToday, ymd as planYmd } from '../utils/planSchedule';

const tId = (req: Request) => (req as any).tenantId as string;
const uId = (req: Request) => (req as any).user?.id as string;
const role = (req: Request) => (req as any).user?.role as string;
const isAdminish = (req: Request) =>
  allowedByRoleOrPermission((req as any).user, ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], ['manage_communication_lab', 'view_communication_progress', 'manage_tenant']);

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const validDate = (s: any) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ymd(new Date()));
function ymdMinus(dateStr: string, n: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - n);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}
const arr = (v: any) => (Array.isArray(v) ? v : typeof v === 'string' && v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);
const cleanup = (p?: string) => { if (p) fs.promises.unlink(p).catch(() => {}); };

// ── Scheduled-window helpers (IST) — windows are OPT-IN per (batch, date) ─────
// IST parts computed from a UTC-shifted date so it's tz-independent of the server.
const istParts = () => {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  return {
    date: `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}-${String(ist.getUTCDate()).padStart(2, '0')}`,
    hm: `${String(ist.getUTCHours()).padStart(2, '0')}:${String(ist.getUTCMinutes()).padStart(2, '0')}`,
  };
};
const windowStatus = (sc: any, todayStr: string, nowHM: string): 'upcoming' | 'open' | 'closed' | null => {
  if (!sc || (!sc.startTime && !sc.endTime)) return null;
  if (sc.date > todayStr) return 'upcoming';
  if (sc.date < todayStr) return 'closed';
  if (sc.startTime && nowHM < sc.startTime) return 'upcoming';
  if (sc.endTime && nowHM > sc.endTime) return 'closed';
  return 'open';
};
const windowView = (sc: any, status: string | null) =>
  sc && (sc.startTime || sc.endTime) ? { date: sc.date, startTime: sc.startTime || null, endTime: sc.endTime || null, status } : undefined;

// ── Today's challenge (rotates per student's progress) ────────────────────────
export const getToday = async (req: Request, res: Response) => {
  try {
    const tenantId = tId(req);
    await ensureSeedChallenges(tenantId, uId(req));
    const today = validDate(req.query.date);

    const me: any = await User.findById(uId(req)).select('batchId passport').lean();

    /**
     * CareerPilot members have no batch, so the batch path below can never serve them.
     *
     * They get the challenges an admin tagged for CareerPilot, walked in sequence by day so
     * everybody works through the same ordered set rather than being handed a random one.
     * The order is the admin's `sequenceNumber`, and the position is derived from the
     * member's own start date — no clock beyond the date, no randomness, so a refresh never
     * changes today's task and the roadmap preview and this view agree.
     *
     * Still admin-controlled: an untagged challenge is invisible here, exactly as an
     * unassigned one is invisible to a batch.
     */
    /*
     * An LMS demo student: the challenges chosen on the LMS Demo screen, in that order. Today's is
     * the one already started today, else the first one not tried yet, so a demo of a few days
     * still shows several kinds of speaking task.
     */
    {
      const { lmsDemoScopeFor } = await import('../services/lmsDemoService');
      const demo = await lmsDemoScopeFor(uId(req));
      if (demo) {
        const order = demo.oids('speakingIds');
        // None picked on the LMS Demo screen: the institute's own active questions, in their usual order,
        // so the lab is never empty for a demo student.
        const list = order.length
          ? (await CommunicationChallenge.find({ tenantId, _id: { $in: order }, active: true }).lean())
            .sort((a: any, b: any) => order.findIndex(o => String(o) === String(a._id)) - order.findIndex(o => String(o) === String(b._id)))
          : await CommunicationChallenge.find({ tenantId, active: true }).sort({ sequenceNumber: 1, _id: 1 }).limit(30).lean();
        if (!list.length) return res.json({ challenge: null, status: 'not_started' });
        const attemptToday = await CommunicationAttempt.findOne({ tenantId, studentId: uId(req), practiceDate: today, kind: { $ne: 'coach' } }).sort({ createdAt: -1 }).lean();
        const tried = new Set((await CommunicationAttempt.distinct('challengeId', { tenantId, studentId: uId(req), kind: { $ne: 'coach' } })).map(String));
        const startedId = attemptToday?.challengeId ? String(attemptToday.challengeId) : null;
        const challenge = (startedId && list.find(c => String(c._id) === startedId)) || list.find(c => !tried.has(String(c._id))) || list[tried.size % list.length];
        const streakDoc = await CommunicationStreak.findOne({ tenantId, studentId: uId(req) }).lean();
        return res.json({
          challenge,
          status: attemptToday && String(attemptToday.challengeId) === String(challenge._id) ? (attemptToday.status || 'completed') : 'not_started',
          attempt: attemptToday && String(attemptToday.challengeId) === String(challenge._id) ? attemptToday : null,
          currentStreak: streakDoc?.currentStreak || 0,
          longestStreak: streakDoc?.longestStreak || 0,
          dayNumber: list.findIndex(c => String(c._id) === String(challenge._id)) + 1,
          totalChallenges: list.length,
        });
      }
    }

    if (!me?.batchId) {
      if (!me?.passport?.active) return res.json({ challenge: null, status: 'not_started' });

      const tagged = await CommunicationChallenge.find({
        tenantId, active: true, ...challengeAudienceFilter('careerpilot'),
      }).sort({ sequenceNumber: 1, _id: 1 }).lean();

      /**
       * Narrowed to this member's year, course, branch, role and stage.
       *
       * In memory rather than in the query: "empty means everyone" needs an $or per axis
       * against a field older rows do not have, and five of those in one find() is a query
       * nobody could reason about later. The set is small and read once a day.
       */
      const memberChallenges = tagged.filter(c => audienceServes((c as any).audience, me?.passport));

      if (!memberChallenges.length) return res.json({ challenge: null, status: 'not_started' });

      const streakDoc = await CommunicationStreak.findOne({ tenantId, studentId: uId(req) }).lean();
      const attemptToday = await CommunicationAttempt.findOne({
        tenantId, studentId: uId(req), practiceDate: today, kind: { $ne: 'coach' },
      }).sort({ createdAt: -1 }).lean();

      // Today's task is the one they already started, so a page refresh mid-attempt does
      // not swap the challenge underneath them.
      const startedId = attemptToday?.challengeId ? String(attemptToday.challengeId) : null;
      const started = startedId ? memberChallenges.find(c => String(c._id) === startedId) : null;

      /**
       * Position = days since they joined, wrapped over the set.
       *
       * Counting COMPLETED days instead would stall the whole programme on a missed day;
       * counting elapsed days keeps the schedule moving and lets History show what was
       * skipped, which is the honest record.
       */
      const startedAt = me?.passport?.activatedAt ? new Date(me.passport.activatedAt) : new Date();
      const dayIndex = Math.max(0, Math.floor(
        (Date.parse(`${today}T00:00:00Z`) - Date.UTC(
          startedAt.getUTCFullYear(), startedAt.getUTCMonth(), startedAt.getUTCDate(),
        )) / 86400000,
      ));
      const challenge = started || memberChallenges[dayIndex % memberChallenges.length];

      return res.json({
        challenge,
        status: attemptToday ? (attemptToday.status || 'completed') : 'not_started',
        attempt: attemptToday || null,
        currentStreak: streakDoc?.currentStreak || 0,
        longestStreak: streakDoc?.longestStreak || 0,
        dayNumber: dayIndex + 1,
        totalChallenges: memberChallenges.length,
      });
    }
    // A placement batch that takes over this lab supplies it instead of the home batch.
    me.batchId = await labBatchFor(String(tenantId), uId(req), me.batchId, 'communication');
    // Admin-scheduled batch challenge (may carry a time window) — IST-based.
    const now = istParts();
    let sc: any = await CommunicationSchedule.findOne({ tenantId, batchId: me.batchId, date: now.date }).lean();

    // Fall back to the batch's track when nobody scheduled today by hand. An explicit
    // CommunicationSchedule still wins, so existing rows and one-off overrides are
    // unaffected — this only fills the days that would otherwise be blank.
    // A track day may hold several questions (2026-11-28): the student answers them in order, one take each.
    let multiDay: { items: any[]; answered: Set<string> } | null = null;
    if (!sc) {
      const r: any = await resolveLabDay(String(tenantId), String(me.batchId), 'communication');
      if (r && r.contentId) {
        let pickId: any = r.contentId;
        if ((r.items || []).length > 1) {
          const ids = r.items.map((i: any) => i.contentId);
          const [answered, running] = await Promise.all([
            CommunicationAttempt.distinct('challengeId', { tenantId, studentId: uId(req), practiceDate: today, status: 'completed', kind: { $ne: 'coach' }, challengeId: { $in: ids } }),
            CommunicationJob.findOne({ tenantId, studentId: uId(req), practiceDate: today, status: 'running', challengeId: { $in: ids.map(String) } }).select('challengeId').lean(),
          ]);
          multiDay = { items: r.items, answered: new Set(answered.map(String)) };
          // The one being scored now, else the first not answered yet, else (all done) the last.
          const next = r.items.find((i: any) => !multiDay!.answered.has(String(i.contentId)));
          pickId = (running as any)?.challengeId || next?.contentId || r.items[r.items.length - 1].contentId;
        }
        sc = {
          tenantId, batchId: me.batchId, date: now.date,
          challengeId: pickId,
          startTime: r.assignment?.window?.startTime,
          endTime: r.assignment?.window?.endTime,
          fromTrack: true,
          dayNumber: typeof r.dayIndex === 'number' ? r.dayIndex : undefined, // 1-based already
        };
      }
    }

    /*
     * Tasks given to this student (2026-12-19) come on top of the batch's question(s): the day becomes
     * several questions, batch first. The one up is the first not answered whose window is open now
     * (so a closed batch window does not hide an open task), else the first not answered.
     */
    let personalUp: PersonalItem | null = null;
    {
      const personal = await personalItemsFor(String(tenantId), uId(req), 'communication', now.date);
      if (personal.length) {
        const baseWin = { date: now.date, startTime: sc?.startTime, endTime: sc?.endTime };
        const base: any[] = (multiDay ? multiDay.items : sc ? [{ contentId: sc.challengeId }] : []).map((i: any) => ({ ...i, ...baseWin }));
        const have = new Set(base.map((i) => String(i.contentId)));
        const items: any[] = [...base, ...personal.filter((p) => !have.has(String(p.contentId)))];
        const ids = items.map((i) => i.contentId);
        const [answered, running] = await Promise.all([
          CommunicationAttempt.distinct('challengeId', { tenantId, studentId: uId(req), practiceDate: today, status: 'completed', kind: { $ne: 'coach' }, challengeId: { $in: ids } }),
          CommunicationJob.findOne({ tenantId, studentId: uId(req), practiceDate: today, status: 'running', challengeId: { $in: ids.map(String) } }).select('challengeId').lean(),
        ]);
        const done = new Set(answered.map(String));
        const open = (i: any) => { const w = windowStatus(i, now.date, now.hm); return w !== 'upcoming' && w !== 'closed'; };
        const up = items.find((i) => String(i.contentId) === String((running as any)?.challengeId || ''))
          || items.find((i) => !done.has(String(i.contentId)) && open(i))
          || items.find((i) => !done.has(String(i.contentId)))
          || items[items.length - 1];
        multiDay = { items, answered: done };
        personalUp = up.personalTaskId ? up : null;
        sc = {
          tenantId, batchId: me.batchId, date: now.date, challengeId: up.contentId,
          startTime: up.startTime, endTime: up.endTime, fromTrack: sc?.fromTrack,
          dayNumber: personalUp ? undefined : sc?.dayNumber,
        };
      }
    }

    const batchTagged = await CommunicationChallenge.find({ tenantId, challengeType: 'self_introduction', active: true, batchIds: me.batchId })
      .sort({ sequenceNumber: 1 }).lean();
    // A batch narrows by class; this narrows within it. A batch holding second and final
    // years is exactly where one-size-fits-all shows.
    const challenges = batchTagged.filter(c => audienceServes((c as any).audience, me?.passport));
    // Nothing targeted at this batch AND nothing scheduled → empty until the admin assigns.
    if (!challenges.length && !sc) return res.json({ challenge: null, status: 'not_started' });

    const streak = await CommunicationStreak.findOne({ tenantId, studentId: uId(req) }).lean();

    // Already practised today? then today's challenge is that attempt's challenge. On a several-question day,
    // only an answer to the question now up counts — the others have their own.
    const todaysAttempt = await CommunicationAttempt.findOne({
      tenantId, studentId: uId(req), practiceDate: today, kind: { $ne: 'coach' }, ...(multiDay ? { challengeId: sc.challengeId } : {}),
    }).sort({ createdAt: -1 }).lean();

    const wStatus = windowStatus(sc, now.date, now.hm);

    // Window not open yet / already closed without completing → locked.
    if (!todaysAttempt && (wStatus === 'upcoming' || wStatus === 'closed')) {
      return res.json({
        challenge: null, locked: true, status: 'not_started', window: windowView(sc, wStatus),
        message: wStatus === 'upcoming'
          ? `Today's challenge opens at ${sc.startTime} (IST).`
          : `Today's challenge window (closed ${sc.endTime} IST) has ended.`,
        currentStreak: streak?.currentStreak || 0,
      });
    }

    let challenge: any;
    let status = 'not_started';
    if (todaysAttempt) {
      // Today's answer is for the question it was sent for. A track or scheduled question is usually not
      // tagged to the batch, so look it up by id rather than falling to the first tagged one (or to nothing,
      // which used to break this whole response right after a student answered).
      challenge = challenges.find((c) => String(c._id) === String(todaysAttempt.challengeId))
        || await CommunicationChallenge.findOne({ _id: todaysAttempt.challengeId, tenantId }).lean()
        || challenges[0];
      status = todaysAttempt.status === 'completed' ? 'completed'
        : todaysAttempt.status === 'failed' ? 'not_started' : 'evaluating';
    } else if (sc) {
      // Scheduled challenge overrides rotation for this batch/day.
      challenge = challenges.find((c) => String(c._id) === String(sc.challengeId))
        || await CommunicationChallenge.findOne({ _id: sc.challengeId, tenantId, active: true }).lean()
        || (challenges.length ? challenges[((streak?.totalCompletedDays || 0)) % challenges.length] : null);
    } else {
      const idx = ((streak?.totalCompletedDays || 0)) % challenges.length;
      challenge = challenges[idx];
    }
    if (!challenge) return res.json({ challenge: null, status: 'not_started', currentStreak: streak?.currentStreak || 0 });

    // An answer being scored right now (the page shows its progress bar), or the last one that failed today.
    await expireStaleJobs(String(tenantId), uId(req));
    const job: any = await CommunicationJob.findOne({ tenantId, studentId: uId(req), practiceDate: today, challengeId: String(challenge._id), status: { $in: ['running', 'failed'] } })
      .sort({ createdAt: -1 }).lean();
    const takesUsed = await CommunicationAttempt.countDocuments({ tenantId, studentId: uId(req), challengeId: challenge._id, practiceDate: today });
    const maxTakes = takesAllowed(me, challenge);
    if (job?.status === 'running' && status !== 'completed') status = 'evaluating';

    const lastCompleted = await CommunicationAttempt.findOne({ tenantId, studentId: uId(req), status: 'completed' })
      .sort({ createdAt: -1 }).select('evaluation.overallScore').lean();

    res.json({
      date: today,
      status,
      challenge: {
        _id: challenge._id, title: challenge.title, description: challenge.description,
        instructions: challenge.instructions, suggestedPoints: challenge.suggestedPoints,
        challengeType: challenge.challengeType,
        minSeconds: challenge.minSeconds, targetSeconds: challenge.targetSeconds, maxSeconds: challenge.maxSeconds,
        maxAttempts: challenge.maxAttempts, recordingModes: challenge.recordingModes,
      },
      currentStreak: streak?.currentStreak || 0,
      longestStreak: streak?.longestStreak || 0,
      lastScore: (lastCompleted as any)?.evaluation?.overallScore ?? null,
      todaysAttemptId: todaysAttempt ? String(todaysAttempt._id) : null,
      window: windowView(sc, wStatus),
      maxTakes, takesUsed,
      // Which day of the batch's lab track this is, when the question came from the track.
      dayNumber: sc?.dayNumber || undefined,
      // "Question 2 of 3 today", and where each of today's questions stands.
      ...(multiDay ? { day: await commDayView(multiDay, String(challenge._id), String(tenantId)) } : {}),
      // A question given to this student by staff (not the batch's): who gave it and their note.
      personalTask: personalUp && String(personalUp.contentId) === String(challenge._id)
        ? { _id: personalUp.personalTaskId, givenBy: personalUp.givenBy, note: personalUp.note } : null,
      pendingJob: job && job.status === 'running' ? jobView(job) : null,
      // A failed send shows its reason once, so the student knows the take was not used.
      lastFailure: job && job.status === 'failed' && !todaysAttempt && Date.now() - new Date(job.updatedAt).getTime() < 30 * 60 * 1000 ? job.message : null,
    });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// ── Communication profile ─────────────────────────────────────────────────────
export const getProfile = async (req: Request, res: Response) => {
  try {
    const profile = await CommunicationProfile.findOne({ tenantId: tId(req), studentId: uId(req) }).lean();
    res.json({ profile: profile || null, template: generateTemplate(profile as any) });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

export const updateProfile = async (req: Request, res: Response) => {
  try {
    const b = req.body || {};
    const set: any = {};
    const strFields = ['fullName', 'currentCity', 'nativePlace', 'degree', 'specialization', 'college', 'graduationYear', 'cgpaOrPercentage', 'trainingInstitute', 'internshipDetails', 'projectName', 'projectObjective', 'projectResponsibilities', 'shortTermGoal', 'longTermGoal', 'targetRole'];
    const listFields = ['primarySkills', 'secondarySkills', 'projectTechnologies', 'strengths', 'targetCompanies'];
    strFields.forEach((f) => { if (f in b) set[f] = String(b[f] || '').slice(0, 500); });
    listFields.forEach((f) => { if (f in b) set[f] = arr(b[f]).slice(0, 30); });

    const u: any = await User.findById(uId(req)).select('batchId').lean();
    const profile = await CommunicationProfile.findOneAndUpdate(
      { tenantId: tId(req), studentId: uId(req) },
      { $set: { ...set, batchId: u?.batchId } },
      { upsert: true, new: true }
    ).lean();
    res.json({ profile, template: generateTemplate(profile as any) });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// ── Submit a recording → (background) transcribe → score + store → streak ─────
/**
 * How many answers a student may send for one question in a day. An LMS student gets ONE take (2026-11-27):
 * the daily question is a single honest answer, like an interview. CareerPilot members keep the question's own
 * limit. Silent recordings and failed scoring never count, so a broken microphone does not cost the take.
 */
export const takesAllowed = (user: any, challenge: any) => (user?.batchId ? 1 : (challenge?.maxAttempts || 2));

/** Today's questions of a several-question day, for the student's page. */
async function commDayView(d: { items: any[]; answered: Set<string> }, currentId: string, tenantId: string) {
  const titles = new Map((await CommunicationChallenge.find({ _id: { $in: d.items.map((i: any) => i.contentId) }, tenantId }).select('title').lean())
    .map((c: any) => [String(c._id), c.title]));
  return {
    position: Math.max(1, d.items.findIndex((i: any) => String(i.contentId) === currentId) + 1),
    total: d.items.length,
    done: d.items.filter((i: any) => d.answered.has(String(i.contentId))).length,
    questions: d.items.map((i: any) => ({
      _id: String(i.contentId), title: titles.get(String(i.contentId)) || 'Question',
      status: d.answered.has(String(i.contentId)) ? 'done' : String(i.contentId) === currentId ? 'current' : 'next',
      ...(i.personalTaskId ? { givenBy: i.givenBy } : {}),
    })),
  };
}

/**
 * Does this answer complete the student's day? A several-question track day counts (streak) only once all
 * of its questions are answered; any other day, as before, with its one answer.
 */
async function completesCommDay(tenantId: string, studentId: string, labBatchId: any, practiceDate: string): Promise<boolean> {
  if (!labBatchId || practiceDate !== istParts().date) return true;
  const r: any = await resolveLabDay(String(tenantId), String(labBatchId), 'communication');
  if (!r?.items || r.items.length <= 1) return true;
  return (await labDayStatus('communication', studentId, r, practiceDate)).complete;
}

/** A job older than this without finishing died with a server restart: treat it as failed, so the take is free again. */
const JOB_STALE_MS = 10 * 60 * 1000;
export async function expireStaleJobs(tenantId: string, studentId: string) {
  await CommunicationJob.updateMany(
    { tenantId, studentId, status: 'running', updatedAt: { $lt: new Date(Date.now() - JOB_STALE_MS) } },
    { $set: { status: 'failed', message: 'Scoring took too long and was stopped. Your take was not used: please record again.' } },
  );
}

/** Students sending right now: a double click must not start two jobs. */
const sending = new Set<string>();

export const submit = async (req: Request, res: Response) => {
  const file = (req as any).file as Express.Multer.File | undefined;
  const lockKey = `${tId(req)}:${uId(req)}`;
  let locked = false;
  try {
    const tenantId = tId(req);
    const studentId = uId(req);
    const { challengeId, recordingType } = req.body || {};
    const practiceDate = validDate(req.body?.practiceDate);
    if (!file) return res.status(400).json({ message: 'A recording is required' });
    // Students watch their own takes before sending, so every answer is video with sound — audio-only is no longer taken.
    if (recordingType !== 'video') { cleanup(file.path); return res.status(400).json({ message: 'Please record with your camera and microphone on. Audio-only answers are not accepted.' }); }
    if (!challengeId || !mongoose.isValidObjectId(challengeId)) { cleanup(file.path); return res.status(400).json({ message: 'challengeId is required' }); }
    if (!bunny.isBunnyStorageConfigured()) { cleanup(file.path); return res.status(400).json({ message: 'Recording storage is not configured (Bunny Storage).' }); }
    if (sending.has(lockKey)) { cleanup(file.path); return res.status(409).json({ message: 'Your answer is already being sent.' }); }
    sending.add(lockKey); locked = true;

    const challenge = await CommunicationChallenge.findOne({ _id: challengeId, tenantId }).lean();
    if (!challenge) { cleanup(file.path); return res.status(404).json({ message: 'Challenge not found' }); }

    // A trial counts each recording sent for feedback.
    const trialStop = await trialAllowsAnother(tenantId, studentId, 'communication');
    if (trialStop && !trialStop.ok) { cleanup(file.path); return res.status(trialStop.status).json(trialStop.body); }

    // Enforce the scheduled availability window (opt-in: only if a window is set for this batch+date).
    const me: any = await User.findById(studentId).select('batchId').lean();
    const labBatchId = me?.batchId ? await labBatchFor(String(tenantId), studentId, me.batchId, 'communication') : null;
    const nowIst = istParts();
    const mineToday = me?.batchId ? (await personalItemsFor(String(tenantId), studentId, 'communication', nowIst.date)).find((i) => String(i.contentId) === String(challengeId)) : null;
    if (mineToday) {
      // A question given to this student keeps its own window, whatever the batch's says.
      const w = windowStatus(mineToday, nowIst.date, nowIst.hm);
      if (w === 'upcoming') { cleanup(file.path); return res.status(403).json({ message: `This task opens at ${mineToday.startTime} (IST).` }); }
      if (w === 'closed') { cleanup(file.path); return res.status(403).json({ message: `This task's window closed at ${mineToday.endTime} (IST). Submissions are no longer accepted.` }); }
    } else if (labBatchId) {
      const now = nowIst;
      const sc: any = await CommunicationSchedule.findOne({ tenantId, batchId: labBatchId, date: now.date }).lean();
      const w = windowStatus(sc, now.date, now.hm);
      if (w === 'upcoming') { cleanup(file.path); return res.status(403).json({ message: `This challenge opens at ${sc.startTime} (IST).` }); }
      if (w === 'closed') { cleanup(file.path); return res.status(403).json({ message: `This challenge's window closed at ${sc.endTime} (IST). Submissions are no longer accepted.` }); }
    }

    // Takes per question per day: scored answers plus any still being scored.
    await expireStaleJobs(tenantId, studentId);
    const [priorCount, running] = await Promise.all([
      CommunicationAttempt.countDocuments({ tenantId, studentId, challengeId, practiceDate }),
      CommunicationJob.countDocuments({ tenantId, studentId, challengeId, practiceDate, status: 'running' }),
    ]);
    if (running) { cleanup(file.path); return res.status(409).json({ message: 'Your answer is still being scored. The report will appear in a moment.' }); }
    const limit = takesAllowed(me, challenge);
    const { isDemoUser } = await import('../services/demoService');
    if (priorCount >= limit && !(await isDemoUser(String(studentId)))) {
      cleanup(file.path);
      return res.status(429).json({ message: limit === 1 ? "You have already answered today's question. Come back tomorrow for the next one." : `Maximum ${limit} attempts reached for today.` });
    }
    // An LMS demo student: a few sessions a day in all (LMS Demo settings), each one evaluated by AI.
    {
      const { takeDemoUse } = await import('../services/lmsDemoService');
      const use = await takeDemoUse(String(studentId), 'comm');
      if (use.demo && !use.ok) { cleanup(file.path); return res.status(429).json({ code: 'DEMO_COMM_LIMIT', message: `You have used today's ${use.limit} Communication Lab session${use.limit === 1 ? '' : 's'}. More tomorrow.` }); }
    }

    const job = await CommunicationJob.create({ tenantId, studentId, challengeId: String(challengeId), practiceDate, stage: 'transcribing', status: 'running' });
    // The answer is safe on the server: the page now follows the job instead of waiting on this request.
    res.status(202).json({ job: jobView(job) });

    processRecording({
      jobId: String(job._id), tenantId, studentId, challenge, practiceDate, labBatchId: labBatchId || me?.batchId,
      filePath: file.path, mimetype: file.mimetype, originalname: file.originalname, size: file.size, attemptNumber: priorCount + 1,
    }).catch(() => { /* processRecording records its own failure */ });
  } catch (err: any) {
    cleanup(file?.path);
    if (!res.headersSent) res.status(500).json({ message: err.message || 'Failed to submit recording' });
  } finally {
    if (locked) sending.delete(lockKey);
  }
};

export const jobView = (j: any) => ({
  _id: String(j._id), stage: j.stage, status: j.status, attemptId: j.attemptId ? String(j.attemptId) : null,
  challengeId: j.challengeId, practiceDate: j.practiceDate, createdAt: j.createdAt,
  message: j.status === 'failed' ? (j.message || null) : null,
});

export interface ProcessInput {
  jobId: string; tenantId: string; studentId: string; challenge: any; practiceDate: string; labBatchId?: any;
  filePath: string; mimetype?: string; originalname?: string; size: number; attemptNumber: number;
}
export interface ProcessDeps { transcribe?: typeof transcribeFile; evaluate?: typeof evaluateIntroduction; upload?: typeof bunny.uploadStream }

/**
 * The background half of a submit. Each stage is written to the job so the page can show it. Scoring and
 * the upload to storage run side by side. When anything fails, the job fails with a plain message and no
 * attempt is created, so the student may record again.
 */
export async function processRecording(p: ProcessInput, deps: ProcessDeps = {}) {
  const transcribe = deps.transcribe || transcribeFile;
  const evaluate = deps.evaluate || evaluateIntroduction;
  const upload = deps.upload || bunny.uploadStream;
  const { jobId, tenantId, studentId, challenge, practiceDate } = p;
  const stage = (s: string) => CommunicationJob.updateOne({ _id: jobId }, { $set: { stage: s } });
  const fail = async (message: string) => { cleanup(p.filePath); await CommunicationJob.updateOne({ _id: jobId }, { $set: { status: 'failed', message } }); return null; };
  try {
    // 1) Transcribe
    let transcript = ''; let durationSec = 0;
    try { const t = await transcribe(p.filePath, tenantId, 'communication_stt'); transcript = t.text; durationSec = t.durationSec; } catch (e: any) {
      // Only a recording with no sound track is the student's microphone. Anything else is the speech
      // service, and calling it silence sent students hunting for a microphone fault they did not have.
      if (!isNoAudio(e)) return fail(STT_BUSY_MESSAGE);
    }
    // A muted or wrong microphone records silence, which the speech service turns into "you you you": nothing to score.
    if (transcript.trim().length < 10 || isNoSpeechTranscript(transcript, durationSec) || isSilentAudio(p.size, durationSec, 'video')) {
      return fail('We could not hear your voice in that recording, so it was not counted and your take was not used. Check that your microphone is not muted and the right one is selected, then record again.');
    }
    const metrics = computeSpeechMetrics(transcript, durationSec);

    // 2) Score and store the recording at the same time
    await stage('analysing');
    const key = `communication/${tenantId}/${studentId}/${challenge._id}/${Date.now()}-${crypto.randomBytes(4).toString('hex')}.webm`;
    const profile = await CommunicationProfile.findOne({ tenantId, studentId }).lean();
    // A storage error before the file is read must never surface later as an unhandled stream error.
    const body = fs.createReadStream(p.filePath); body.on('error', () => { /* reported by upload */ });
    let evaluation: any;
    try {
      [evaluation] = await Promise.all([
        evaluate(profile as any, challenge as any, transcript, durationSec, 'video', tenantId),
        upload(key, body, p.mimetype || 'video/webm', p.size),
      ]);
    } finally { body.destroy(); }
    cleanup(p.filePath);
    // Both AI services down: never hand a student a report full of zeros.
    if (!evaluation?.aiProvider) return fail('The AI could not score your answer just now. Your take was not used: please record again in a few minutes.');

    // 3) Save, then count the day
    await stage('saving');
    const attempt = await CommunicationAttempt.create({
      tenantId, studentId, batchId: p.labBatchId, challengeId: challenge._id,
      challengeTitle: challenge.title, challengeType: challenge.challengeType, practiceDate,
      attemptNumber: p.attemptNumber, recordingType: 'video',
      recordingKey: key, recordingName: p.originalname, sizeBytes: p.size, recordingDuration: durationSec,
      transcript, detectedLanguage: 'en', wordCount: metrics.wordCount, wordsPerMinute: metrics.wordsPerMinute,
      status: 'completed', evaluation, submittedAt: new Date(),
    });
    let reward: any = null;
    try {
      if (await completesCommDay(tenantId, studentId, p.labBatchId, practiceDate)) reward = await bumpStreak(tenantId, studentId, practiceDate);
      const st: any = await CommunicationStreak.findOne({ tenantId, studentId }).lean();
      if (st) evaluateAchievements(tenantId, studentId, st, evaluation).catch(() => {});
    } catch { /* the answer is saved; a streak hiccup must not fail it */ }
    createNotifications(tenantId, [studentId], 'general',
      'Your communication practice was scored',
      `${challenge.title}: ${evaluation.overallScore}/100 — ${evaluation.dailyCoachMessage || 'Keep practising daily.'}`,
      '/ai-communication-lab'
    ).catch(() => {});
    await CommunicationJob.updateOne({ _id: jobId }, { $set: { status: 'done', stage: 'saving', attemptId: attempt._id, ...(reward ? { message: JSON.stringify({ reward }) } : {}) } });
    return attempt;
  } catch {
    return fail('Something went wrong while scoring your answer. Your take was not used: please record again.');
  }
}

/** The page polls this while an answer is scored; when done it carries the full attempt for the report. */
export const getJob = async (req: Request, res: Response) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Not found' });
    await expireStaleJobs(tId(req), uId(req));
    const job: any = await CommunicationJob.findOne({ _id: req.params.id, tenantId: tId(req), studentId: uId(req) }).lean();
    if (!job) return res.status(404).json({ message: 'Not found' });
    let attempt: any = null; let reward: any = null;
    if (job.status === 'done' && job.attemptId) {
      attempt = await CommunicationAttempt.findOne({ _id: job.attemptId, tenantId: tId(req) }).select('-recordingKey').lean();
      try { reward = job.message ? JSON.parse(job.message).reward || null : null; } catch { reward = null; }
    }
    res.json({ job: jobView(job), attempt, ...(reward ? { reward } : {}) });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

/**
 * A recording was scored: count the day for the streak.
 *
 * A CareerPilot member's streak also has freezes (data/labStreakPolicy.ts), and the day pays XP like a
 * daily mission — once, through the shared engine (labRewardService). The XP day is the server's date,
 * never one the browser sent. LMS students keep the streak exactly as it was.
 */
export async function bumpStreak(tenantId: string, studentId: string, practiceDate: string): Promise<LabDayAward | null> {
  const u: any = await User.findById(studentId).select('batchId passport.product passport.active passport.activatedAt passport.verifiedAt').lean().catch(() => null);
  if (u && !u.batchId && isCareerPilotMember(u.passport)) return memberStreakDay(tenantId, studentId, practiceDate);
  await lmsStreakDay(tenantId, studentId, practiceDate);
  return null;
}

async function memberStreakDay(tenantId: string, studentId: string, practiceDate: string): Promise<LabDayAward> {
  const cfg = await labStreakSettingsFor(tenantId);
  const s: any = await CommunicationStreak.findOne({ tenantId, studentId });
  if (!s) {
    const st = advanceLabStreak({ current: 0, longest: 0, lastDate: null, freezes: 0 }, practiceDate, cfg);
    await CommunicationStreak.create({ tenantId, studentId, currentStreak: st.current, longestStreak: st.longest, totalCompletedDays: 1, lastCompletedDate: practiceDate, completedDates: [practiceDate], freezes: st.freezes });
  } else if (!s.completedDates.includes(practiceDate)) {
    const st = advanceLabStreak({ current: s.currentStreak, longest: s.longestStreak, lastDate: s.lastCompletedDate, freezes: s.freezes || 0 }, practiceDate, cfg);
    if (st.advanced) {
      s.currentStreak = st.current; s.longestStreak = st.longest; s.lastCompletedDate = st.lastDate; s.freezes = st.freezes;
      if (st.frozenDates.length) s.frozenDates = [...(s.frozenDates || []), ...st.frozenDates].slice(-60);
    }
    s.totalCompletedDays += 1;
    s.completedDates = [...s.completedDates, practiceDate].slice(-400);
    await s.save();
  }
  return awardLabDay({ tenantId, studentId, lab: 'communication', day: planYmd(istToday()) });
}

async function lmsStreakDay(tenantId: string, studentId: string, practiceDate: string) {
  const s = await CommunicationStreak.findOne({ tenantId, studentId });
  if (!s) {
    await CommunicationStreak.create({ tenantId, studentId, currentStreak: 1, longestStreak: 1, totalCompletedDays: 1, lastCompletedDate: practiceDate, completedDates: [practiceDate] });
    return;
  }
  if (s.completedDates.includes(practiceDate)) return; // already counted this day
  const yesterday = ymdMinus(practiceDate, 1);
  if (s.lastCompletedDate === yesterday) s.currentStreak += 1;
  else if (!s.lastCompletedDate || s.lastCompletedDate < practiceDate) s.currentStreak = 1;
  s.totalCompletedDays += 1;
  s.completedDates = [...s.completedDates, practiceDate].slice(-400);
  if (!s.lastCompletedDate || practiceDate > s.lastCompletedDate) s.lastCompletedDate = practiceDate;
  s.longestStreak = Math.max(s.longestStreak, s.currentStreak);
  await s.save();
}

// ── History + single result ──────────────────────────────────────────────────
export const getHistory = async (req: Request, res: Response) => {
  try {
    const q: any = { tenantId: tId(req), studentId: uId(req) };
    if (req.query.type) q.recordingType = req.query.type;
    const items = await CommunicationAttempt.find(q).sort({ createdAt: -1 }).limit(100).select('-recordingKey -transcript').lean();
    res.json({ attempts: items });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

export const getAttempt = async (req: Request, res: Response) => {
  try {
    const a = await CommunicationAttempt.findOne({ _id: req.params.id, tenantId: tId(req) }).select('-recordingKey').lean();
    if (!a) return res.status(404).json({ message: 'Not found' });
    if (!(await isAdminish(req)) && String((a as any).studentId) !== uId(req)) return res.status(403).json({ message: 'Forbidden' });
    res.json({ attempt: a });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

export const playRecording = async (req: Request, res: Response) => {
  try {
    const a = await CommunicationAttempt.findOne({ _id: req.params.id, tenantId: tId(req) }).select('recordingKey studentId recordingType').lean();
    if (!a) return res.status(404).json({ message: 'Not found' });
    if (!(await isAdminish(req)) && String((a as any).studentId) !== uId(req)) return res.status(403).json({ message: 'Forbidden' });
    const { stream } = await bunny.getFileStream((a as any).recordingKey);
    res.setHeader('Content-Type', (a as any).recordingType === 'audio' ? 'audio/webm' : 'video/webm');
    stream.on('error', () => { if (!res.headersSent) res.status(502).end(); });
    stream.pipe(res);
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// ── Progress report ───────────────────────────────────────────────────────────
export const getProgress = async (req: Request, res: Response) => {
  try {
    const tenantId = tId(req);
    const attempts = await CommunicationAttempt.find({ tenantId, studentId: uId(req), status: 'completed' })
      .sort({ createdAt: 1 }).select('practiceDate evaluation.overallScore evaluation.confidenceScore evaluation.grammarScore evaluation.fluencyScore evaluation.clarityScore evaluation.projectExplanationScore wordsPerMinute createdAt').lean();
    const streak = await CommunicationStreak.findOne({ tenantId, studentId: uId(req) }).lean();

    const scores = attempts.map((a: any) => a.evaluation?.overallScore || 0);
    const best = scores.length ? Math.max(...scores) : 0;
    const latest = scores.length ? scores[scores.length - 1] : 0;
    const first = scores.length ? scores[0] : 0;
    const avg = scores.length ? Math.round(scores.reduce((x, y) => x + y, 0) / scores.length) : 0;

    // Strongest / weakest skill from the latest attempt's sub-scores
    const last: any = attempts[attempts.length - 1]?.evaluation || {};
    const skillMap: Record<string, number> = {
      Confidence: last.confidenceScore, Clarity: last.clarityScore, Fluency: last.fluencyScore,
      Grammar: last.grammarScore, 'Project Explanation': last.projectExplanationScore,
    };
    const validSkills = Object.entries(skillMap).filter(([, v]) => typeof v === 'number');
    const strongest = validSkills.sort((a, b) => (b[1] as number) - (a[1] as number))[0]?.[0] || null;
    const weakest = validSkills.sort((a, b) => (a[1] as number) - (b[1] as number))[0]?.[0] || null;

    const level = best >= 90 ? 'Advanced Communicator' : best >= 80 ? 'Interview Ready' : best >= 65 ? 'Confident Speaker' : best >= 45 ? 'Developing Speaker' : 'Beginner Speaker';

    res.json({
      timeline: attempts.map((a: any) => ({ date: a.practiceDate, score: a.evaluation?.overallScore || 0 })),
      totalPracticeDays: streak?.totalCompletedDays || 0,
      currentStreak: streak?.currentStreak || 0,
      longestStreak: streak?.longestStreak || 0,
      best, latest, avg, improvement: latest - first,
      strongestSkill: strongest, weakestSkill: weakest, recommendedFocus: weakest,
      level, totalSpeakingTimeSec: 0,
    });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// ── Admin: challenge management ───────────────────────────────────────────────
/**
 * Managers (manage_communication_lab and the course-admin permissions) publish. Staff given only
 * add_communication_questions write drafts: switched off and marked for review until a manager
 * turns them on, and they cannot change a challenge that is already live.
 */
const COMM_MANAGERS = ['manage_communication_lab', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_tenant'];
async function canManageComm(req: Request): Promise<boolean> {
  const u: any = (req as any).user;
  if (!u) return false;
  if (u.role === 'SUPER_ADMIN') return true;
  const perms = await permissionsOf(u);
  return COMM_MANAGERS.some((p) => perms.includes(p));
}

export const listChallenges = async (req: Request, res: Response) => {
  try {
    await ensureSeedChallenges(tId(req), uId(req));
    const items = await CommunicationChallenge.find({ tenantId: tId(req), isCoach: { $ne: true } }).sort({ challengeType: 1, sequenceNumber: 1 }).lean();
    res.json({ challenges: items, canApprove: await canManageComm(req) });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

export const createChallenge = async (req: Request, res: Response) => {
  try {
    const b = req.body || {};
    if (!b.title) return res.status(400).json({ message: 'title is required' });
    const manager = await canManageComm(req);
    const last = await CommunicationChallenge.findOne({ tenantId: tId(req) }).sort({ sequenceNumber: -1 }).select('sequenceNumber').lean();
    const c = await CommunicationChallenge.create({
      tenantId: tId(req), title: b.title, description: b.description, challengeType: b.challengeType || 'self_introduction',
      instructions: b.instructions, suggestedPoints: arr(b.suggestedPoints),
      minSeconds: Number(b.minSeconds) || 120, targetSeconds: Number(b.targetSeconds) || 180, maxSeconds: Number(b.maxSeconds) || 210,
      maxAttempts: Number(b.maxAttempts) || 2, recordingModes: arr(b.recordingModes).length ? arr(b.recordingModes) : ['audio', 'video'],
      batchIds: arr(b.batchIds).filter((s: string) => mongoose.isValidObjectId(s)).map((s: string) => new mongoose.Types.ObjectId(s)),
      // Defaults to LMS when omitted, so an older client or a scripted call cannot
      // accidentally publish a challenge to CareerPilot members.
      audiences: (() => {
        const picked = arr(b.audiences).filter((a: string) => CHALLENGE_AUDIENCES.includes(a as any));
        return picked.length ? picked : ['lms'];
      })(),
      audience: readMemberAudience(b.audience),
      sequenceNumber: (last?.sequenceNumber || 0) + 1, createdBy: uId(req),
      ...(manager ? { active: b.active !== false, pendingReview: false } : { active: false, pendingReview: true }),
    });
    res.status(201).json({ challenge: c });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

export const updateChallenge = async (req: Request, res: Response) => {
  try {
    const manager = await canManageComm(req);
    if (!manager) {
      const cur: any = await CommunicationChallenge.findOne({ _id: req.params.id, tenantId: tId(req) }).select('pendingReview').lean();
      if (!cur) return res.status(404).json({ message: 'Not found' });
      if (!cur.pendingReview) return res.status(403).json({ message: 'This challenge is already live. Only a manager can change it.' });
    }
    const allowed = ['title', 'description', 'instructions', 'suggestedPoints', 'minSeconds', 'targetSeconds', 'maxSeconds', 'maxAttempts', 'recordingModes', 'sequenceNumber', 'active', 'challengeType', 'batchIds', 'audiences', 'audience'];
    const listKeys = ['suggestedPoints', 'recordingModes', 'batchIds', 'audiences'];
    const set: any = {};
    for (const k of allowed) if (k in req.body) {
      if (k === 'batchIds') set[k] = arr(req.body[k]).filter((s: string) => mongoose.isValidObjectId(s)).map((s: string) => new mongoose.Types.ObjectId(s));
      // An empty pick would make the challenge invisible everywhere, which is never what
      // clearing every tick means — fall back to LMS rather than silently retiring it.
      else if (k === 'audience') set[k] = readMemberAudience(req.body[k]);
      else if (k === 'audiences') {
        const picked = arr(req.body[k]).filter((a: string) => CHALLENGE_AUDIENCES.includes(a as any));
        set[k] = picked.length ? picked : ['lms'];
      }
      else set[k] = listKeys.includes(k) ? arr(req.body[k]) : req.body[k];
    }
    // A draft writer cannot switch a challenge on; a manager switching it on approves it.
    if (!manager) delete set.active;
    else if (set.active === true) set.pendingReview = false;
    const c = await CommunicationChallenge.findOneAndUpdate({ _id: req.params.id, tenantId: tId(req) }, { $set: set }, { new: true });
    if (!c) return res.status(404).json({ message: 'Not found' });
    res.json({ challenge: c });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

export const deleteChallenge = async (req: Request, res: Response) => {
  try {
    const c = await CommunicationChallenge.findOneAndDelete({ _id: req.params.id, tenantId: tId(req) });
    if (!c) return res.status(404).json({ message: 'Not found' });
    res.json({ ok: true });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

export const reorderChallenges = async (req: Request, res: Response) => {
  try {
    const order: string[] = Array.isArray(req.body?.order) ? req.body.order : [];
    await Promise.all(order.map((id, i) =>
      CommunicationChallenge.updateOne({ _id: id, tenantId: tId(req) }, { $set: { sequenceNumber: i + 1 } })
    ));
    res.json({ ok: true });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// ── Admin: monitoring dashboard ───────────────────────────────────────────────
export const adminDashboard = async (req: Request, res: Response) => {
  try {
    const tenantId = tId(req);
    const today = validDate(req.query.date);
    const monthAgo = ymdMinus(today, 30);

    const students = await User.find({ tenantId, role: 'STUDENT', isActive: { $ne: false }, 'lmsDemo.at': { $exists: false } }).select('_id batchId').lean();
    const totalStudents = students.length;
    const studentIds = students.map((s: any) => s._id);

    const [completedToday, monthAttempts] = await Promise.all([
      CommunicationAttempt.distinct('studentId', { tenantId, practiceDate: today, status: 'completed' }),
      CommunicationAttempt.find({ tenantId, status: 'completed', practiceDate: { $gte: monthAgo } })
        .select('studentId batchId practiceDate evaluation.overallScore').lean(),
    ]);

    const scores = monthAttempts.map((a: any) => a.evaluation?.overallScore || 0);
    const avgScore = scores.length ? Math.round(scores.reduce((x, y) => x + y, 0) / scores.length) : 0;

    // Batch-wise performance
    const batchMap: Record<string, { count: number; sum: number }> = {};
    monthAttempts.forEach((a: any) => {
      const k = String(a.batchId || 'none');
      (batchMap[k] = batchMap[k] || { count: 0, sum: 0 });
      batchMap[k].count++; batchMap[k].sum += a.evaluation?.overallScore || 0;
    });

    res.json({
      date: today,
      totalStudents,
      completedToday: completedToday.length,
      pendingToday: totalStudents - completedToday.length,
      avgScore,
      highestScore: scores.length ? Math.max(...scores) : 0,
      lowestScore: scores.length ? Math.min(...scores) : 0,
      totalAttempts30d: monthAttempts.length,
      byBatch: Object.entries(batchMap).map(([batchId, v]) => ({ batchId, attempts: v.count, avg: Math.round(v.sum / v.count) })),
      activeStudents30d: new Set(monthAttempts.map((a: any) => String(a.studentId))).size,
      _studentIds: studentIds.length, // internal sanity
    });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// ── Admin: per-student monitoring table ───────────────────────────────────────
export const adminStudents = async (req: Request, res: Response) => {
  try {
    const tenantId = tId(req);
    const today = validDate(req.query.date);
    const weekAgo = ymdMinus(today, 7);
    const filter: any = { tenantId, role: 'STUDENT', isActive: { $ne: false }, 'lmsDemo.at': { $exists: false } };
    if (req.query.batchId && mongoose.isValidObjectId(String(req.query.batchId))) filter.batchId = new mongoose.Types.ObjectId(String(req.query.batchId));

    const students = await User.find(filter).select('firstName lastName email batchId').lean();
    const ids = students.map((s: any) => s._id);
    const [streaks, weekAttempts, todayDone, lastScores] = await Promise.all([
      CommunicationStreak.find({ tenantId, studentId: { $in: ids } }).lean(),
      CommunicationAttempt.find({ tenantId, studentId: { $in: ids }, status: 'completed', practiceDate: { $gte: weekAgo } }).select('studentId evaluation.overallScore').lean(),
      CommunicationAttempt.distinct('studentId', { tenantId, studentId: { $in: ids }, practiceDate: today, status: 'completed' }),
      CommunicationAttempt.aggregate([
        { $match: { tenantId: new mongoose.Types.ObjectId(tenantId), studentId: { $in: ids }, status: 'completed' } },
        { $sort: { createdAt: -1 } },
        { $group: { _id: '$studentId', last: { $first: '$evaluation.overallScore' } } },
      ]),
    ]);

    const streakMap: Record<string, any> = {}; streaks.forEach((s: any) => { streakMap[String(s.studentId)] = s; });
    const weekMap: Record<string, number[]> = {}; weekAttempts.forEach((a: any) => { (weekMap[String(a.studentId)] = weekMap[String(a.studentId)] || []).push(a.evaluation?.overallScore || 0); });
    const doneToday = new Set(todayDone.map((x: any) => String(x)));
    const lastMap: Record<string, number> = {}; (lastScores as any[]).forEach((r) => { lastMap[String(r._id)] = r.last || 0; });

    const rows = students.map((s: any) => {
      const id = String(s._id);
      const wk = weekMap[id] || [];
      const streak = streakMap[id]?.currentStreak || 0;
      const total = streakMap[id]?.totalCompletedDays || 0;
      const weeklyAvg = wk.length ? Math.round(wk.reduce((x, y) => x + y, 0) / wk.length) : 0;
      const risk = !doneToday.has(id) && streak === 0 && total === 0 ? 'no_activity'
        : (weeklyAvg > 0 && weeklyAvg < 50) ? 'low_score'
        : (streak === 0 && total > 0) ? 'streak_broken' : 'ok';
      return {
        studentId: id, name: [s.firstName, s.lastName].filter(Boolean).join(' ') || s.email, email: s.email,
        batchId: s.batchId ? String(s.batchId) : null,
        todayStatus: doneToday.has(id) ? 'completed' : 'pending',
        currentStreak: streak, weeklyAvg, lastScore: lastMap[id] || 0, totalDays: total, risk,
      };
    });
    res.json({ students: rows });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// ── Admin: single student detail ──────────────────────────────────────────────
export const adminStudentDetail = async (req: Request, res: Response) => {
  try {
    const tenantId = tId(req);
    const studentId = req.params.studentId;
    if (!mongoose.isValidObjectId(studentId)) return res.status(400).json({ message: 'Invalid student' });
    const [user, profile, streak, attempts] = await Promise.all([
      User.findOne({ _id: studentId, tenantId }).select('firstName lastName email batchId').lean(),
      CommunicationProfile.findOne({ tenantId, studentId }).lean(),
      CommunicationStreak.findOne({ tenantId, studentId }).lean(),
      CommunicationAttempt.find({ tenantId, studentId }).sort({ createdAt: -1 }).limit(60).select('-recordingKey -transcript').lean(),
    ]);
    if (!user) return res.status(404).json({ message: 'Student not found' });
    res.json({ student: user, profile, streak, attempts });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// ── Achievements ──────────────────────────────────────────────────────────────
export const getAchievements = async (req: Request, res: Response) => {
  try {
    const achievements = await getAchievementsForStudent(tId(req), uId(req));
    res.json({ achievements });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// ── Leaderboard (batch, privacy-gated) ────────────────────────────────────────
export const getLeaderboard = async (req: Request, res: Response) => {
  try {
    const tenantId = tId(req);
    if (settings.getStr('COMMUNICATION_LAB_LEADERBOARD', 'true', tenantId) === 'false') {
      return res.json({ enabled: false, rows: [], me: null });
    }
    let batchId = req.query.batchId ? String(req.query.batchId) : undefined;
    if (!(await isAdminish(req))) { const me: any = await User.findById(uId(req)).select('batchId').lean(); const lb = me?.batchId ? await labBatchFor(tenantId, uId(req), me.batchId, 'communication') : null; batchId = lb ? String(lb) : undefined; }
    const { rows, me } = await computeLeaderboard(tenantId, uId(req), batchId);
    res.json({ enabled: true, rows, me });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// ── Instructor: manual feedback + audited score override ──────────────────────
export const instructorFeedback = async (req: Request, res: Response) => {
  try {
    const tenantId = tId(req);
    const attemptId = req.params.id;
    const b = req.body || {};
    const attempt = await CommunicationAttempt.findOne({ _id: attemptId, tenantId });
    if (!attempt) return res.status(404).json({ message: 'Attempt not found' });

    const override = (b.scoreOverride === '' || b.scoreOverride == null) ? null : Math.max(0, Math.min(100, Math.round(Number(b.scoreOverride))));

    await CommunicationInstructorFeedback.findOneAndUpdate(
      { tenantId, attemptId },
      { $set: {
        studentId: attempt.studentId, instructorId: uId(req),
        feedback: String(b.feedback || '').slice(0, 3000),
        recommendedFocus: String(b.recommendedFocus || '').slice(0, 500),
        scoreOverride: override, overrideReason: String(b.overrideReason || '').slice(0, 500),
        reattemptRequired: !!b.reattemptRequired, interviewReady: !!b.interviewReady,
      } },
      { upsert: true, new: true }
    );

    // Apply + audit the score override
    if (override != null && override !== attempt.overriddenScore) {
      await CommunicationAuditLog.create({
        tenantId, entityType: 'attempt', entityId: attempt._id, action: 'score_override',
        performedBy: uId(req),
        previousValue: String(attempt.overriddenScore ?? attempt.evaluation?.overallScore ?? ''),
        newValue: String(override), reason: String(b.overrideReason || ''),
      });
      attempt.overriddenScore = override;
    }
    attempt.instructorReviewed = true;
    await attempt.save();

    if (b.reattemptRequired) {
      createNotifications(tenantId, [String(attempt.studentId)], 'general',
        'Your trainer asked you to re-record',
        `Please re-attempt "${attempt.challengeTitle}". ${b.recommendedFocus ? 'Focus: ' + b.recommendedFocus : ''}`,
        '/ai-communication-lab').catch(() => {});
    }
    res.json({ ok: true });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

export const getInstructorFeedback = async (req: Request, res: Response) => {
  try {
    const fb = await CommunicationInstructorFeedback.findOne({ tenantId: tId(req), attemptId: req.params.id }).lean();
    res.json({ feedback: fb || null });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// ── Admin: per-batch scheduling with an availability window ───────────────────
export const listCommSchedule = async (req: Request, res: Response) => {
  try {
    const filter: any = { tenantId: tId(req) };
    if (req.query.batchId) filter.batchId = new mongoose.Types.ObjectId(String(req.query.batchId));
    const rows = await CommunicationSchedule.find(filter).sort({ date: -1 }).limit(200)
      .populate('challengeId', 'title challengeType').lean();
    res.json({ schedule: rows.map((s: any) => ({
      id: String(s._id), batchId: String(s.batchId), date: s.date,
      startTime: s.startTime || null, endTime: s.endTime || null,
      challenge: s.challengeId ? { id: String(s.challengeId._id), title: s.challengeId.title } : null,
    })) });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

export const scheduleCommChallenge = async (req: Request, res: Response) => {
  try {
    const { batchId, date, challengeId, startTime, endTime } = req.body || {};
    if (!batchId || !/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || !challengeId) return res.status(400).json({ message: 'batchId, date (YYYY-MM-DD) and challengeId are required.' });
    const hm = /^\d{2}:\d{2}$/;
    if ((startTime && !hm.test(String(startTime))) || (endTime && !hm.test(String(endTime)))) return res.status(400).json({ message: 'startTime/endTime must be HH:MM.' });
    if (startTime && endTime && String(endTime) <= String(startTime)) return res.status(400).json({ message: 'End time must be after start time.' });
    const ch = await CommunicationChallenge.findOne({ _id: challengeId, tenantId: tId(req) }).select('_id').lean();
    if (!ch) return res.status(404).json({ message: 'Challenge not found' });
    const doc = await CommunicationSchedule.findOneAndUpdate(
      { tenantId: tId(req), batchId, date },
      { $set: { challengeId, startTime: startTime || undefined, endTime: endTime || undefined, createdBy: uId(req) } },
      { new: true, upsert: true }
    );
    res.status(201).json({ id: String(doc._id) });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

export const deleteCommSchedule = async (req: Request, res: Response) => {
  try {
    const r = await CommunicationSchedule.deleteOne({ _id: req.params.id, tenantId: tId(req) });
    res.json({ deleted: r.deletedCount || 0 });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

/** GET /communication/admin/challenges/duplicates — what "Remove duplicates" would do. Changes nothing. */
export const commDuplicates = async (req: Request, res: Response) => {
  try {
    const groups = await findCommDuplicates(tId(req));
    res.json({
      groups,
      summary: {
        groups: groups.length,
        remove: groups.reduce((n, g) => n + g.extras.length, 0),
        retire: groups.reduce((n, g) => n + g.extras.filter((x) => x.action === 'retire').length, 0),
      },
    });
  } catch (err: any) { res.status(500).json({ message: err.message || 'Could not look for duplicates.' }); }
};

/** POST /communication/admin/challenges/duplicates/remove — keep one of each, as the preview showed. */
export const removeCommDuplicatesHandler = async (req: Request, res: Response) => {
  try {
    res.json(await removeCommDuplicates(tId(req)));
  } catch (err: any) { res.status(500).json({ message: err.message || 'Could not remove the duplicates.' }); }
};
