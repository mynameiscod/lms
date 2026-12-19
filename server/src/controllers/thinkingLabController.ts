import { notDemoStudents } from '../services/lmsDemoService';
import { Request, Response } from 'express';
import { trialAllowsAnother } from '../services/trialService';
import mongoose from 'mongoose';
import fs from 'fs';
import ThinkingProblem, { audienceFilter, PROBLEM_AUDIENCES } from '../models/ThinkingProblem';
import { readMemberAudience } from '../models/memberAudience';
import DailyChallenge from '../models/DailyChallenge';
import StudentGameStats from '../models/StudentGameStats';
import ThinkingProfile from '../models/ThinkingProfile';
import ScheduledChallenge from '../models/ScheduledChallenge';
import User from '../models/User';
import { resolveLabDay } from '../services/labTrackService';
import { judgeLogic, LOGIC_AI_CHECKS } from '../services/logicCheckService';
import { labBatchFor, labStudentIds } from '../services/placementBatchService';
import { istToday, ymd } from '../utils/planSchedule';
import * as lab from '../services/thinkingLabService';
import { testResultsView, firstError } from '../services/drillService';
import ThinkingQuestion from '../models/ThinkingQuestion';
import { memberQuestion, checkSteps } from '../services/thinkingDailyService';
import { answerMatches, puzzleShare, ATTEMPTS_PUZZLE, explanationLongEnough, EXPLANATION_MIN_WORDS } from '../data/thinkingDailyPolicy';
import * as game from '../services/gamificationService';
import { transcribeFile, isNoAudio, STT_BUSY_MESSAGE } from '../services/speakingService';
import { isCareerPilotMember, careerPilotMemberFilter } from '../services/careerPilotPopulation';
import { pickMemberProblem, positionInBank } from '../services/thinkingLabMemberDaily';
import { awardLabDay, labStreakSettingsFor, labDayXp } from '../services/labRewardService';
import { advanceLabStreak, labStreakToday } from '../data/labStreakPolicy';
import { XpLedger } from '../models/GamificationModels';
import PassportProgress from '../models/PassportProgress';
import LabStudentTask from '../models/LabStudentTask';
import { personalItemsFor, hasUpcomingTask, PersonalItem } from '../services/labStudentTaskService';

/** Ledger events that count as XP from the Thinking Lab: each day's award, and old lab XP moved in. */
const LAB_XP_EVENTS = ['THINKING_LAB_DAILY_COMPLETED', 'THINKING_LAB_XP_MOVED'];

/**
 * A CareerPilot member finished a Thinking Lab question.
 *
 * The lab streak moves (one question done is a streak day, with freezes), and the day's XP is paid
 * through the same engine as daily missions — once a day, `share` of the admin's amount. Nothing
 * goes to the lab's own XP, coins or badges: those are for LMS students only.
 */
async function memberQuestionDone(req: Request, u: any, share: number, ref: string) {
  const day = today();
  const settings = await labStreakSettingsFor(tId(req));
  const gs: any = await StudentGameStats.findOneAndUpdate(
    { tenantId: tId(req), studentId: uId(req) },
    { $setOnInsert: { tenantId: tId(req), studentId: uId(req), studentName: [u?.firstName, u?.lastName].filter(Boolean).join(' ') } },
    { new: true, upsert: true },
  );
  const st = advanceLabStreak({ current: gs.currentStreak, longest: gs.longestStreak, lastDate: gs.lastSolvedDate, freezes: gs.freezes || 0 }, day, settings);
  if (st.advanced) {
    gs.currentStreak = st.current; gs.longestStreak = st.longest; gs.lastSolvedDate = st.lastDate; gs.freezes = st.freezes;
    if (st.frozenDates.length) gs.frozenDates = [...(gs.frozenDates || []), ...st.frozenDates].slice(-60);
    await gs.save();
  }
  const award = await awardLabDay({ tenantId: tId(req), studentId: uId(req), lab: 'thinking', day, share, ref });
  return {
    xpEarned: award.awarded,
    reward: {
      fullXp: award.fullXp, alreadyPaid: award.alreadyPaid, dayStreak: award.dayStreak, streakBonus: award.streakBonus || 0,
      labStreak: { current: st.advanced ? st.current : gs.currentStreak, longest: st.advanced ? st.longest : gs.longestStreak, freezes: st.advanced ? st.freezes : (gs.freezes || 0), earnedFreeze: st.earnedFreeze, frozenDates: st.frozenDates },
    },
  };
}

// Credit bonus XP (voice/journal) to the student's game stats. Returns coins + new badges.
async function creditBonusXp(req: Request, amount: number) {
  const u: any = await User.findById(uId(req)).select('firstName lastName batchId').lean();
  const gs: any = await StudentGameStats.findOneAndUpdate(
    { tenantId: tId(req), studentId: uId(req) },
    { $setOnInsert: { tenantId: tId(req), studentId: uId(req), studentName: [u?.firstName, u?.lastName].filter(Boolean).join(' '), batchId: u?.batchId } },
    { new: true, upsert: true }
  );
  const r = game.addBonusXp(gs, amount);
  await gs.save();
  return r;
}

const tId = (req: Request) => (req as any).tenantId as string;
const uId = (req: Request) => (req as any).user?.id as string;
const today = () => ymd(istToday());
const DONE = ['submitted', 'solved'];

/** Runs `fn` once per key at a time: a second caller with the same key gets the first one's result. */
const inFlight = new Map<string, Promise<any>>();
function oncePer<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const running = inFlight.get(key);
  if (running) return running as Promise<T>;
  const p = fn().finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

/**
 * Today's questions from the student's lab track when the day holds MORE than one (2026-11-28), else null.
 * `done` = the day's questions this student has finished today (by question id).
 */
async function trackDayFor(req: Request, batchId: any): Promise<{ items: any[]; done: Set<string>; dayIndex: number } | null> {
  if (!batchId) return null;
  const r: any = await resolveLabDay(tId(req), String(batchId), 'thinking');
  if (!r?.items || r.items.length <= 1) return null;
  const rows: any[] = await DailyChallenge.find({ tenantId: tId(req), studentId: uId(req), date: today(), status: { $in: DONE } }).select('problemId').lean();
  return { items: r.items, done: new Set(rows.map((x) => String(x.problemId))), dayIndex: r.dayIndex };
}
const dayView = (d: { items: any[]; done: Set<string> }, current: any) => ({
  position: Math.max(1, d.items.findIndex((i) => String(i.contentId) === String(current)) + 1),
  total: d.items.length,
  done: d.items.filter((i) => d.done.has(String(i.contentId))).length,
});

/**
 * A several-question day: is it complete once THIS challenge is finished? Single-question days (and
 * days not from a track) are complete with their one question, as before. Used for the streak.
 */
async function completesTrackDay(req: Request, ch: any): Promise<{ multi: boolean; complete: boolean }> {
  if (ch.date !== today()) return { multi: false, complete: true };
  const u: any = await User.findById(uId(req)).select('batchId').lean();
  const bid = u?.batchId ? await labBatchFor(tId(req), uId(req), u.batchId, 'thinking') : null;
  const d = await trackDayFor(req, bid);
  if (!d) return { multi: false, complete: true };
  d.done.add(String(ch.problemId));
  return { multi: true, complete: d.items.every((i) => d.done.has(String(i.contentId))) };
}

/** The lab streak for a several-question day moves once, when the last of its questions is finished. */
async function countTrackDayStreak(req: Request) {
  const u: any = await User.findById(uId(req)).select('firstName lastName batchId').lean();
  const gs: any = await StudentGameStats.findOneAndUpdate(
    { tenantId: tId(req), studentId: uId(req) },
    { $setOnInsert: { tenantId: tId(req), studentId: uId(req), studentName: [u?.firstName, u?.lastName].filter(Boolean).join(' '), batchId: u?.batchId } },
    { new: true, upsert: true },
  );
  if (game.advanceDayStreak(gs, today())) await gs.save();
}

// Current IST time-of-day as 'HH:MM' (IST = UTC+5:30). Comparable lexicographically.
const istNowHM = (): string => {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  return `${String(ist.getUTCHours()).padStart(2, '0')}:${String(ist.getUTCMinutes()).padStart(2, '0')}`;
};

// Availability status for a scheduled challenge's window. null = no window (free/all-day).
// Windows are OPT-IN: only a ScheduledChallenge that has startTime/endTime is gated.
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


// ── Shared-bank questions in LMS lab tracks ──────────────────────────────────
/*
 * A lab-track day can name a question from the shared Thinking Lab bank (ThinkingQuestion) instead of an LMS
 * ThinkingProblem. contentOf() hands every handler the same problem-shaped object either way, so the coding flow
 * (approach → run → submit) works unchanged for a bank coding question; a bank PUZZLE is answered through
 * puzzleAnswer() below, marked the way CareerPilot marks it.
 */
const BANK_XP: Record<string, number> = { easy: 30, medium: 50, hard: 80 };
const asProblem = (q: any) => q && ({
  _id: q._id, __kind: 'question', type: q.type, title: q.title, category: q.subCategory || q.type,
  difficulty: q.difficulty, language: q.language || 'python', statement: q.statement,
  examples: q.examples || [], constraints: '', notes: '', starterCode: q.starterCode || '',
  testCases: q.testCases || [], hints: q.hints || [], referenceSolution: q.referenceSolution,
  xp: BANK_XP[q.difficulty] || 40, estimatedMinutes: q.estimatedMinutes, imageUrl: q.imageUrl, raw: q,
});
async function contentOf(ch: any): Promise<any | null> {
  if (!ch) return null;
  if (ch.contentKind === 'question') return asProblem(await ThinkingQuestion.findById(ch.problemId).lean());
  return ThinkingProblem.findById(ch.problemId).lean();
}
async function bumpSolved(p: any) {
  if (p?.__kind === 'question') await ThinkingQuestion.updateOne({ _id: p._id }, { $inc: { timesSolved: 1 } });
  else if (p?._id) await ThinkingProblem.updateOne({ _id: p._id }, { $inc: { timesSolved: 1 } });
}
const isPuzzle = (p: any) => p?.__kind === 'question' && p.type !== 'coding';
/** A bank puzzle's progress in the shape memberQuestion() reads. */
const puzzleState = (ch: any) => ({
  finished: ch.status === 'solved' || ch.status === 'submitted', correct: !!ch.passed,
  attempts: ch.answers || [], bestShare: ch.bestShare || 0, xpEarned: ch.xpEarned || 0, hintsUsed: ch.hintsUsed || 0,
});

const challengeView = (ch: any, p: any) => ({
  challengeId: String(ch._id),
  date: ch.date, seq: ch.seq, status: ch.status, difficulty: ch.difficulty,
  approach: ch.approach || '', approachWordCount: ch.approachWordCount || 0,
  editorUnlocked: !!ch.editorUnlocked, minApproachWords: lab.MIN_APPROACH_WORDS,
  code: ch.code || p?.starterCode || '', language: ch.language,
  attempts: ch.attempts, hintsUsed: ch.hintsUsed, timeSpentSec: ch.timeSpentSec,
  passed: ch.passed, score: ch.score, xpEarned: ch.xpEarned,
  aiFeedback: (ch.status === 'submitted' || ch.status === 'solved') ? ch.aiFeedback : undefined,
  problem: p ? lab.publicProblem(p, ch.hintsUsed) : null,
  // A shared-bank puzzle: answered with a final answer + explanation (the CareerPilot screen), not code.
  kind: isPuzzle(p) ? 'puzzle' : 'code',
  question: isPuzzle(p) ? memberQuestion(p.raw, puzzleState(ch)) : undefined,
});

// Adaptive pick: difficulty from recent performance, biased toward weak categories,
// avoiding recently-solved problems.
async function pickProblem(tenantId: string, studentId: string): Promise<any | null> {
  const recent = await DailyChallenge.find({ tenantId, studentId }).sort({ createdAt: -1 }).limit(20)
    .select('passed problemId difficulty').populate('problemId', 'category').lean();
  const solvedIds = recent.filter((r: any) => r.passed).map((r: any) => String(r.problemId?._id || r.problemId));

  // Difficulty nudge from the last 2 attempts.
  const order = ['easy', 'medium', 'hard', 'expert'];
  let target = 'easy';
  const lastTwo = recent.slice(0, 2);
  if (lastTwo.length === 2 && lastTwo.every((r: any) => r.passed)) {
    const cur = order.indexOf(lastTwo[0].difficulty === 'interview' ? 'hard' : lastTwo[0].difficulty);
    target = order[Math.min(order.length - 1, (cur < 0 ? 0 : cur) + 1)];
  } else if (recent[0] && !recent[0].passed) {
    const cur = order.indexOf(recent[0].difficulty === 'interview' ? 'hard' : recent[0].difficulty);
    target = order[Math.max(0, (cur < 0 ? 0 : cur) - 1)];
  } else if (recent[0]) {
    target = order.includes(recent[0].difficulty) ? recent[0].difficulty : 'easy';
  }

  // Weak categories: low solve-rate among those attempted ≥2 times.
  const catAgg: Record<string, { total: number; solved: number }> = {};
  recent.forEach((r: any) => { const c = r.problemId?.category; if (!c) return; const a = catAgg[c] || { total: 0, solved: 0 }; a.total++; if (r.passed) a.solved++; catAgg[c] = a; });
  const weakCats = Object.entries(catAgg).filter(([, v]) => v.total >= 2 && v.solved / v.total < 0.6)
    .sort((a, b) => a[1].solved / a[1].total - b[1].solved / b[1].total).map(([c]) => c);

  // Thinking Lab serves LMS students. Problems opted into CareerPilot only are not theirs,
  // and rows predating the field are read as LMS — so today's behaviour is unchanged.
  const base: any = { tenantId, active: true, ...audienceFilter('lms') };
  const tries: any[] = [];
  if (weakCats.length) tries.push({ ...base, difficulty: target, category: { $in: weakCats }, _id: { $nin: solvedIds } });
  tries.push({ ...base, difficulty: target, _id: { $nin: solvedIds } });
  if (weakCats.length) tries.push({ ...base, category: { $in: weakCats }, _id: { $nin: solvedIds } });
  tries.push({ ...base, _id: { $nin: solvedIds } });
  tries.push({ ...base, difficulty: target });
  tries.push({ ...base });
  for (const q of tries) {
    const n = await ThinkingProblem.countDocuments(q);
    if (n > 0) { const skip = Math.floor(Math.random() * Math.min(n, 20)); const [p] = await ThinkingProblem.find(q).skip(skip).limit(1); if (p) return p; }
  }
  return null;
}

/** The window a challenge is answered in: its task's when staff gave it to this student, else the batch schedule's. */
async function windowRowFor(req: Request, ch: any): Promise<any> {
  if (ch.personalTaskId) return LabStudentTask.findOne({ _id: ch.personalTaskId, tenantId: tId(req) }).select('date startTime endTime').lean();
  return ScheduledChallenge.findOne({ tenantId: tId(req), batchId: ch.batchId, date: ch.date }).lean();
}

// A batch-scheduled problem for today overrides the adaptive pick (same challenge for all).
async function scheduledProblem(tenantId: string, batchId: any, dateStr: string): Promise<any | null> {
  if (!batchId) return null;
  const sc: any = await ScheduledChallenge.findOne({ tenantId, batchId, date: dateStr }).lean();
  if (!sc) return null;
  const p = await ThinkingProblem.findOne({ _id: sc.problemId, tenantId, active: true });
  return p || null;
}

// ── CareerPilot members ──────────────────────────────────────────────────────
// A member has no batch, so neither a ScheduledChallenge nor a lab track can name their day.
// They are served the CareerPilot bank in curriculum order instead — see thinkingLabMemberDaily.

const USER_FIELDS = 'firstName lastName batchId passport.product passport.active passport.activatedAt passport.verifiedAt';

/** The CareerPilot bank for a tenant, as the selection rule needs it. */
async function memberBank(tenantId: string, studentId?: string) {
  /*
   * A demo account's bank is exactly the questions its demo plan chose for the year shown, in the
   * plan's order (data/demoPolicy.ts). A year with none chosen falls back to the usual bank.
   */
  if (studentId) {
    const { demoContext } = await import('../services/demoService');
    const demo = await demoContext(studentId);
    const ids = (demo?.config?.thinkingIds || []).map(String);
    if (ids.length) return ids.map((id, i) => ({ id, order: i + 1, createdAt: null }));
  }
  const rows: any[] = await ThinkingProblem.find({ tenantId, active: true, ...audienceFilter('careerpilot') })
    .select('_id order createdAt').lean();
  return rows.map(r => ({ id: String(r._id), order: r.order, createdAt: r.createdAt }));
}

/** A problem from the member's bank: the tenant's own, or any active one a demo plan chose. */
async function bankProblem(tenantId: string, id: string, demo: boolean) {
  return ThinkingProblem.findOne({ _id: id, ...(demo ? {} : { tenantId }), active: true }).lean();
}

/** Leaderboard rows for a member compare members only — not the LMS students of the same tenant. */
async function memberIds(tenantId: string) {
  return User.find({ tenantId, ...careerPilotMemberFilter() }).distinct('_id');
}

/** The viewer is a CareerPilot member with no batch — the member rules apply to them. */
const isMemberView = (u: any) => !u?.batchId && isCareerPilotMember(u?.passport);
const viewerIsMember = async (req: Request) => isMemberView(await User.findById(uId(req)).select(USER_FIELDS).lean());

async function memberToday(req: Request, res: Response, u: any, d: string) {
  const bank = await memberBank(tId(req), uId(req));
  const { isDemoUser } = await import('../services/demoService');
  const demo = await isDemoUser(uId(req));
  let ch: any = await DailyChallenge.findOne({ tenantId: tId(req), studentId: uId(req), date: d }).sort({ seq: -1 });
  if (!ch) {
    // A trial counts each new challenge; at its limit no new one is handed out.
    const trialStop = await trialAllowsAnother(tId(req), uId(req), 'thinkingLab');
    if (trialStop && !trialStop.ok) {
      return res.json({ challenge: null, empty: true, reason: 'trial_limit', locked: true, message: trialStop.body.message });
    }
    const given: any[] = await DailyChallenge.find({ tenantId: tId(req), studentId: uId(req) }).select('problemId').lean();
    const pickId = pickMemberProblem(bank, given.map(g => String(g.problemId)));
    const p: any = pickId ? await bankProblem(tId(req), pickId, demo) : null;
    if (!p) {
      return res.json({ challenge: null, empty: true, reason: 'bank_empty', message: 'Thinking Lab problems are being prepared. Check back soon.' });
    }
    // Upsert on the day, so two tabs opening the page at once still get ONE problem for today.
    const before = await DailyChallenge.findOneAndUpdate(
      { tenantId: tId(req), studentId: uId(req), date: d, seq: 1 },
      { $setOnInsert: {
        tenantId: tId(req), studentId: uId(req), studentName: [u?.firstName, u?.lastName].filter(Boolean).join(' '),
        date: d, seq: 1, problemId: p._id, difficulty: p.difficulty, language: p.language, code: p.starterCode || '',
        status: 'assigned', startedAt: new Date(),
      } },
      { upsert: true, new: false },
    );
    if (!before && !demo) await ThinkingProblem.updateOne({ _id: p._id }, { $inc: { timesAssigned: 1 } });
    ch = await DailyChallenge.findOne({ tenantId: tId(req), studentId: uId(req), date: d }).sort({ seq: -1 });
  }
  const p = await contentOf(ch);
  res.json({ challenge: challengeView(ch, p), member: { position: positionInBank(bank, String(ch.problemId)), total: bank.length } });
}

// GET /thinking-lab/today — the student's current challenge (creates one if none today).
/* ── LMS demo students (services/lmsDemoService.ts) ─────────────────────────────────────────────
 * The questions chosen on the LMS Demo screen (shared-bank ThinkingQuestions), in that order. Each
 * "next" hands out the first one not given yet, today — a demo is a few days long, so it does not
 * wait for tomorrow. Nothing a demo student does counts towards question statistics or boards.
 */
async function lmsDemoNext(req: Request, u: any, d: string, lastSeq: number): Promise<{ ch: any; p: any; position: number; total: number } | null> {
  const { lmsDemoScopeFor } = await import('../services/lmsDemoService');
  const demo = await lmsDemoScopeFor(uId(req));
  if (!demo) return null;
  const order = demo.oids('thinkingIds').map(String);
  const given = new Set((await DailyChallenge.distinct('problemId', { tenantId: tId(req), studentId: uId(req) })).map(String));
  const pickId = order.find(id => !given.has(id));
  if (!pickId) return { ch: null, p: null, position: order.length, total: order.length };
  const q: any = await ThinkingQuestion.findOne({ _id: pickId, status: 'PUBLISHED' }).lean();
  const p = asProblem(q);
  if (!p) return { ch: null, p: null, position: order.length, total: order.length };
  const ch = await DailyChallenge.create({
    tenantId: tId(req), studentId: uId(req), studentName: [u?.firstName, u?.lastName].filter(Boolean).join(' '),
    date: d, seq: lastSeq + 1, problemId: p._id, contentKind: 'question',
    difficulty: p.difficulty, language: p.language, code: p.starterCode || '', status: 'assigned', startedAt: new Date(),
  });
  return { ch, p, position: order.indexOf(pickId) + 1, total: order.length };
}
const isLmsDemoUser = async (req: Request) => !!(await (await import('../services/lmsDemoService')).lmsDemoScopeFor(uId(req)));

export const getToday = async (req: Request, res: Response) => {
  try {
    const d = today();
    const u: any = await User.findById(uId(req)).select(USER_FIELDS).lean();
    // A placement batch that takes over this lab supplies it instead of the home batch.
    if (u?.batchId) u.batchId = await labBatchFor(tId(req), uId(req), u.batchId, 'thinking');
    // Admin-scheduled batch challenge (may carry a time window) takes priority.
    let sc: any = u?.batchId ? await ScheduledChallenge.findOne({ tenantId: tId(req), batchId: u.batchId, date: d }).lean() : null;

    // No hand-made row for today? Derive the day from the batch's track. An explicit
    // ScheduledChallenge still WINS, so anything an admin set by hand — including an
    // override for a single day — keeps working exactly as before. This is what stops
    // "no challenge scheduled yet" from being the normal experience: a track is authored
    // once and every batch resolves its own day from it.
    let dayIndex: number | null = null;
    let multiDay: { items: any[]; done: Set<string>; dayIndex: number } | null = null;
    if (!sc && u?.batchId) {
      const r: any = await resolveLabDay(tId(req), String(u.batchId), 'thinking');
      if (r && r.contentId) {
        dayIndex = r.dayIndex;
        // A day with several questions: the first one not finished yet (all finished → the last one).
        let pick: any = r.item;
        if ((r.items || []).length > 1) {
          multiDay = await trackDayFor(req, u.batchId);
          if (multiDay) pick = multiDay.items.find((i) => !multiDay!.done.has(String(i.contentId))) || multiDay.items[multiDay.items.length - 1];
        }
        sc = {
          tenantId: tId(req), batchId: u.batchId, date: d,
          problemId: pick.contentId, contentKind: pick.contentKind || 'problem',
          startTime: r.assignment?.window?.startTime,
          endTime: r.assignment?.window?.endTime,
          fromTrack: true,
        };
      }
    }

    /*
     * Tasks given to this student (2026-12-19) come on top of the batch's question(s): the day becomes
     * several questions, batch first. The one up is the first not finished whose window is open now,
     * else the first not finished. LMS students only (they have a batch).
     */
    let personalUp: PersonalItem | null = null;
    if (u?.batchId) {
      const personal = await personalItemsFor(tId(req), uId(req), 'thinking', d);
      if (personal.length) {
        const baseWin = { date: d, startTime: sc?.startTime, endTime: sc?.endTime };
        const base: any[] = (multiDay ? multiDay.items : sc ? [{ contentId: sc.problemId, contentKind: sc.contentKind || 'problem' }] : [])
          .map((i: any) => ({ ...i, ...baseWin }));
        const have = new Set(base.map((i) => String(i.contentId)));
        const items: any[] = [...base, ...personal.filter((p) => !have.has(String(p.contentId)))];
        const rows: any[] = await DailyChallenge.find({ tenantId: tId(req), studentId: uId(req), date: d, status: { $in: DONE } }).select('problemId').lean();
        const done = new Set(rows.map((x) => String(x.problemId)));
        const hm = istNowHM();
        const open = (i: any) => { const w = windowStatus(i, d, hm); return w !== 'upcoming' && w !== 'closed'; };
        const up = items.find((i) => !done.has(String(i.contentId)) && open(i))
          || items.find((i) => !done.has(String(i.contentId)))
          || items[items.length - 1];
        multiDay = { items, done, dayIndex: multiDay?.dayIndex ?? dayIndex ?? 0 };
        personalUp = up.personalTaskId ? up : null;
        sc = {
          tenantId: tId(req), batchId: u.batchId, date: d, problemId: up.contentId,
          contentKind: up.contentKind === 'question' ? 'question' : 'problem',
          startTime: up.startTime, endTime: up.endTime, fromTrack: sc?.fromTrack,
        };
      }
    }

    // A CareerPilot member with no batch schedule: today's problem comes from the member bank.
    if (!sc && isCareerPilotMember(u?.passport)) return memberToday(req, res, u, d);

    // An LMS demo student: the current question if one is open, else the next chosen one.
    if (await isLmsDemoUser(req)) {
      const cur: any = await DailyChallenge.findOne({ tenantId: tId(req), studentId: uId(req) }).sort({ createdAt: -1 });
      if (cur && !['submitted', 'solved'].includes(cur.status)) return res.json({ challenge: challengeView(cur, await contentOf(cur)) });
      const nx = await lmsDemoNext(req, u, d, cur?.seq || 0);
      if (!nx?.ch) {
        if (cur) return res.json({ challenge: challengeView(cur, await contentOf(cur)), member: { position: nx?.total || 0, total: nx?.total || 0 } });
        return res.json({ challenge: null, empty: true, reason: 'no_assignment', message: 'Thinking Lab questions for the demo are being prepared.' });
      }
      return res.json({ challenge: challengeView(nx.ch, nx.p), member: { position: nx.position, total: nx.total } });
    }

    // Still nothing: say WHY, because "not scheduled", "your plan starts Monday" and
    // "today is a rest day" need very different responses from the student.
    if (!sc) {
      const r: any = u?.batchId ? await resolveLabDay(tId(req), String(u.batchId), 'thinking') : { reason: 'no_assignment' };
      const message =
        r?.reason === 'not_started' ? 'Your daily plan has not started yet.'
        : r?.reason === 'non_learning_day' ? 'No challenge today — enjoy the break.'
        : r?.reason === 'track_unpublished' ? 'Your batch plan is still being prepared.'
        : 'No challenge scheduled yet. Your instructor will assign one for your batch.';
      return res.json({ challenge: null, empty: true, reason: r?.reason || 'no_assignment', message });
    }

    const wStatus = windowStatus(sc, d, istNowHM());

    let ch: any = multiDay
      ? await DailyChallenge.findOne({ tenantId: tId(req), studentId: uId(req), date: d, problemId: sc.problemId }).sort({ seq: -1 })
      : await DailyChallenge.findOne({ tenantId: tId(req), studentId: uId(req), date: d }).sort({ seq: -1 });

    // Window not open yet — don't start the challenge until it opens.
    if (wStatus === 'upcoming' && (!ch || !['submitted', 'solved'].includes(ch.status))) {
      return res.json({ challenge: null, locked: true, window: windowView(sc, 'upcoming'),
        message: `Today's challenge opens at ${sc.startTime} (IST).` });
    }
    // Window closed and the student never completed it — locked/missed.
    if (wStatus === 'closed' && (!ch || !['submitted', 'solved'].includes(ch.status))) {
      return res.json({ challenge: null, locked: true, window: windowView(sc, 'closed'),
        message: `Today's challenge window (closed ${sc.endTime} IST) has ended.` });
    }

    if (!ch) {
      // Schedule-driven only: a student sees a challenge only when an admin has
      // scheduled one for their batch today (via Lab Challenge Windows). No random
      // fallback — a fresh/unscheduled batch sees nothing until the instructor assigns.
      const fromBank = sc?.contentKind === 'question';
      const p: any = !sc ? null : fromBank
        ? asProblem(await ThinkingQuestion.findOne({ _id: sc.problemId, status: 'PUBLISHED' }).lean())
        : await ThinkingProblem.findOne({ _id: sc.problemId, tenantId: tId(req), active: true });
      if (!p) return res.json({ challenge: null, empty: true, message: 'No challenge scheduled yet. Your instructor will assign one for your batch.' });
      // The page asks for today twice at once (it opened, and a second part of it loaded): both requests
      // must get the SAME challenge, not one each. One creation per student, date and problem at a time,
      // and it looks again before creating.
      ch = await oncePer(`${tId(req)}:${uId(req)}:${d}:${p._id}`, async () => {
        const again = await DailyChallenge.findOne({ tenantId: tId(req), studentId: uId(req), date: d, ...(multiDay ? { problemId: p._id } : {}) }).sort({ seq: -1 });
        if (again) return again;
        const lastToday: any = multiDay ? await DailyChallenge.findOne({ tenantId: tId(req), studentId: uId(req), date: d }).sort({ seq: -1 }).select('seq').lean() : null;
        const made = await DailyChallenge.create({
          tenantId: tId(req), studentId: uId(req), studentName: [u?.firstName, u?.lastName].filter(Boolean).join(' '), batchId: u?.batchId,
          date: d, seq: (lastToday?.seq || 0) + 1, problemId: p._id, contentKind: fromBank ? 'question' : 'problem',
          ...(personalUp && String(personalUp.contentId) === String(p._id) ? { personalTaskId: personalUp.personalTaskId } : {}),
          difficulty: p.difficulty, language: p.language, code: p.starterCode || '',
        });
        if (fromBank) await ThinkingQuestion.updateOne({ _id: p._id }, { $inc: { timesServed: 1 } });
        else await ThinkingProblem.updateOne({ _id: p._id }, { $inc: { timesAssigned: 1 } });
        return made;
      });
    }
    const p = await contentOf(ch);
    // "Question 2 of 3 today" when the day holds several.
    res.json({
      challenge: challengeView(ch, p), window: windowView(sc, wStatus), ...(multiDay ? { day: dayView(multiDay, ch.problemId) } : {}),
      // A question given to this student by staff (not the batch's): who gave it and their note.
      personalTask: personalUp && String(personalUp.contentId) === String(ch.problemId)
        ? { _id: personalUp.personalTaskId, givenBy: personalUp.givenBy, note: personalUp.note } : null,
    });
  } catch (err: any) { res.status(500).json({ message: err.message || 'Failed to load today\'s challenge' }); }
};

// POST /thinking-lab/next — a fresh challenge for today (after the current one is done).
export const nextChallenge = async (req: Request, res: Response) => {
  try {
    const d = today();
    const last: any = await DailyChallenge.findOne({ tenantId: tId(req), studentId: uId(req), date: d }).sort({ seq: -1 });
    if (last && !['submitted', 'solved'].includes(last.status)) {
      const p = await contentOf(last);
      return res.json({ challenge: challengeView(last, p) }); // still working on current
    }
    // Schedule-driven: one admin-assigned challenge per day. Once it's done there is no
    // random "next" — the student is finished until the next scheduled challenge.
    // A member follows the same one-a-day rhythm; their next problem unlocks tomorrow.
    const u: any = await User.findById(uId(req)).select(USER_FIELDS).lean();

    // An LMS demo student goes straight on to the next chosen question.
    if (await isLmsDemoUser(req)) {
      const nx = await lmsDemoNext(req, u, d, last?.seq || 0);
      if (!nx?.ch) return res.json({ challenge: null, empty: true, message: "You've tried every Thinking Lab question in this demo. Great work!" });
      return res.json({ challenge: challengeView(nx.ch, nx.p), member: { position: nx.position, total: nx.total } });
    }

    // A DEMO ACCOUNT goes straight on to the next question of its plan, today.
    const { isDemoUser } = await import('../services/demoService');
    if (await isDemoUser(uId(req))) {
      const bank = await memberBank(tId(req), uId(req));
      const given: any[] = await DailyChallenge.find({ tenantId: tId(req), studentId: uId(req) }).select('problemId').lean();
      const pickId = pickMemberProblem(bank, given.map(g => String(g.problemId)));
      const p: any = pickId ? await bankProblem(tId(req), pickId, true) : null;
      if (!p) return res.json({ challenge: null, empty: true, message: 'No more Thinking Lab questions in this demo.' });
      const ch = await DailyChallenge.create({
        tenantId: tId(req), studentId: uId(req), studentName: [u?.firstName, u?.lastName].filter(Boolean).join(' '),
        date: d, seq: (last?.seq || 0) + 1, problemId: p._id, difficulty: p.difficulty, language: p.language, code: p.starterCode || '',
        status: 'assigned', startedAt: new Date(),
      });
      return res.json({ challenge: challengeView(ch, p), member: { position: positionInBank(bank, String(p._id)), total: bank.length } });
    }
    // A day with several questions: the next one not finished yet comes up (getToday picks it).
    if (!isMemberView(u) && u?.batchId) {
      const bid = await labBatchFor(tId(req), uId(req), u.batchId, 'thinking');
      const day = await trackDayFor(req, bid);
      // Questions given to this student today (2026-12-19) come after the batch's.
      const personal = await personalItemsFor(tId(req), uId(req), 'thinking', d);
      if (day || personal.length) {
        const done = day?.done || new Set((await DailyChallenge.find({ tenantId: tId(req), studentId: uId(req), date: d, status: { $in: DONE } }).select('problemId').lean()).map((x: any) => String(x.problemId)));
        const open = [...(day?.items || []), ...personal].some((i) => !done.has(String(i.contentId)));
        if (open) return getToday(req, res);
        // Everything finished today: the batch's question(s), whether from a track or a one-day schedule, and the tasks.
        const n = done.size;
        return res.json({ challenge: null, empty: true, dayComplete: true, message: `That's all ${n} of today's problems done. Come back tomorrow for the next ones.` });
      }
    }
    const message = isMemberView(u)
      ? "That's today's problem done. Your next Thinking Lab problem unlocks tomorrow."
      : "That's today's challenge. Check back when your instructor assigns the next one.";
    res.json({ challenge: null, empty: true, message });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// POST /thinking-lab/:id/approach { approach } — the think-first gate (>=30 words).
export const saveApproach = async (req: Request, res: Response) => {
  try {
    const ch: any = await DailyChallenge.findOne({ _id: req.params.id, tenantId: tId(req), studentId: uId(req) });
    if (!ch) return res.status(404).json({ message: 'Challenge not found' });
    const approach = String(req.body?.approach || '');
    const wc = lab.wordCount(approach);
    ch.approach = approach.slice(0, 4000); ch.approachWordCount = wc;
    // Enough words is not enough: the approach must be on the right track (good or partly right) to open
    // the editor. Once opened it stays open, so editing the approach later never locks the student out.
    let verdict: string | null = null; let feedback = '';
    if (wc >= lab.MIN_APPROACH_WORDS && !ch.editorUnlocked) {
      const p: any = await contentOf(ch);
      const r = await judgeLogic({
        tenantId: tId(req), studentId: uId(req), product: 'lms', statement: p?.statement || '', reference: p?.referenceSolution,
        explanation: p?.raw?.explanation || p?.explanation, logic: approach, aiAllowed: (ch.logicChecks || 0) < LOGIC_AI_CHECKS,
      });
      verdict = r.verdict; feedback = r.feedback;
      ch.logicChecks = (ch.logicChecks || 0) + 1; ch.logicVerdict = r.verdict; ch.logicFeedback = r.feedback;
      if (r.ok) { ch.editorUnlocked = true; if (ch.status === 'assigned') ch.status = 'thinking_done'; }
    }
    await ch.save();
    res.json({ unlocked: !!ch.editorUnlocked, wordCount: wc, minApproachWords: lab.MIN_APPROACH_WORDS, verdict, feedback });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// POST /thinking-lab/:id/hint — reveal the next hint (costs XP).
export const revealHint = async (req: Request, res: Response) => {
  try {
    const ch: any = await DailyChallenge.findOne({ _id: req.params.id, tenantId: tId(req), studentId: uId(req) });
    if (!ch) return res.status(404).json({ message: 'Challenge not found' });
    const p: any = await contentOf(ch);
    const hints: string[] = p?.hints || [];
    if (ch.hintsUsed >= hints.length) return res.status(409).json({ message: 'No more hints for this problem.' });
    const hint = hints[ch.hintsUsed];
    ch.hintsUsed += 1; await ch.save();
    res.json({ hint, hintsUsed: ch.hintsUsed, totalHints: hints.length });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// POST /thinking-lab/:id/run { code, language } — run against tests (editor must be unlocked).
export const run = async (req: Request, res: Response) => {
  try {
    const ch: any = await DailyChallenge.findOne({ _id: req.params.id, tenantId: tId(req), studentId: uId(req) });
    if (!ch) return res.status(404).json({ message: 'Challenge not found' });
    if (!ch.editorUnlocked) return res.status(403).json({ message: 'Explain your approach first (min 30 words) to unlock the editor.' });
    const code = String(req.body?.code || '');
    if (!code.trim()) return res.status(400).json({ message: 'Write some code first.' });
    const p: any = await contentOf(ch);
    if (!p) return res.status(404).json({ message: 'Problem not found' });
    ch.code = code.slice(0, 20000); ch.language = req.body?.language || ch.language;
    if (ch.status === 'thinking_done') ch.status = 'in_progress';
    await ch.save();
    const { results, allPassed, compileError } = await lab.runCode(ch.language, code, p.testCases as any);
    // Every test is shown, hidden ones too (marked), with the student's output and any error.
    res.json({
      results: testResultsView(results as any), error: firstError(results as any, compileError),
      allPassed, compileError, passedCount: results.filter((r: any) => r.passed).length, total: results.length,
    });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// POST /thinking-lab/:id/submit { code, language } — run + full-rubric AI eval + XP.
export const submit = async (req: Request, res: Response) => {
  try {
    const ch: any = await DailyChallenge.findOne({ _id: req.params.id, tenantId: tId(req), studentId: uId(req) });
    if (!ch) return res.status(404).json({ message: 'Challenge not found' });
    // Enforce the scheduled availability window (opt-in: only if a window is set for this batch+date).
    if (ch.batchId) {
      const sc: any = await windowRowFor(req, ch);
      const w = windowStatus(sc, today(), istNowHM());
      if (w === 'upcoming') return res.status(403).json({ message: `This challenge opens at ${sc.startTime} (IST).` });
      if (w === 'closed') return res.status(403).json({ message: `This challenge's window closed at ${sc.endTime} (IST). Submissions are no longer accepted.` });
    }
    if (!ch.editorUnlocked) return res.status(403).json({ message: 'Explain your approach first to unlock the editor.' });
    const code = String(req.body?.code || ch.code || '');
    if (!code.trim()) return res.status(400).json({ message: 'Write some code before submitting.' });
    const p: any = await contentOf(ch);
    if (!p) return res.status(404).json({ message: 'Problem not found' });

    ch.code = code.slice(0, 20000); ch.language = req.body?.language || ch.language; ch.attempts += 1;
    if (typeof req.body?.timeSpentSec === 'number') ch.timeSpentSec = Math.max(ch.timeSpentSec, Math.min(86400, req.body.timeSpentSec));

    const { results, allPassed, compileError } = await lab.runCode(ch.language, code, p.testCases as any);
    const passedCount = results.filter((r: any) => r.passed).length;

    const feedback = await lab.evaluateSubmission({
      statement: p.statement, approach: ch.approach || '', code, language: ch.language,
      allPassed, passedCount, total: results.length,
      expectedTime: p.expectedTimeComplexity, expectedSpace: p.expectedSpaceComplexity,
      premium: p.difficulty === 'interview', tenantId: tId(req),
    });

    const viewer: any = await User.findById(uId(req)).select(USER_FIELDS).lean();
    const member = isMemberView(viewer);
    const xp = lab.computeXp({ problemXp: p.xp, allPassed, attempts: ch.attempts, hintsUsed: ch.hintsUsed, explainedThinking: (ch.approachWordCount || 0) >= lab.MIN_APPROACH_WORDS });
    const xpBefore = ch.xpEarned || 0;
    ch.aiFeedback = feedback; ch.score = feedback?.overall ?? (allPassed ? 80 : Math.round(passedCount / Math.max(1, results.length) * 60));
    ch.passed = allPassed; ch.xpEarned = xp; ch.status = allPassed ? 'solved' : 'submitted'; ch.submittedAt = new Date();

    // Gamification: award XP/coins/badges once, only on a first-time solve of this challenge.
    let newBadges: any[] = []; let coinsEarned = 0;
    let reward: any = null;
    if (member) {
      // A submitted question is a streak day. The day's XP is paid on a solve for now; a partly right
      // answer earns its share once answers are checked step by step.
      const r = await memberQuestionDone(req, viewer, allPassed ? 1 : 0, String(ch._id));
      ch.xpEarned = Math.max(xpBefore, r.xpEarned);
      reward = { ...r.reward, xpNow: r.xpEarned };
    }
    const lmsDemo = await isLmsDemoUser(req);
    // Demo students earn no game stats: they would show on the institute's Thinking Lab board.
    const firstSolve = !member && !lmsDemo && allPassed && !ch.gameAwarded;
    // A several-question day moves the streak once, when its last question is finished (solved or not).
    const trackDay = !member && !lmsDemo ? await completesTrackDay(req, ch) : { multi: false, complete: true };
    if (firstSolve) {
      const u: any = await User.findById(uId(req)).select('firstName lastName batchId').lean();
      const gs: any = await StudentGameStats.findOneAndUpdate(
        { tenantId: tId(req), studentId: uId(req) },
        { $setOnInsert: { tenantId: tId(req), studentId: uId(req), studentName: [u?.firstName, u?.lastName].filter(Boolean).join(' '), batchId: u?.batchId } },
        { new: true, upsert: true }
      );
      const r = game.applySolve(gs, { xpEarned: xp, category: p.category, difficulty: p.difficulty, hintsUsed: ch.hintsUsed, perfect: (ch.attempts <= 1 && ch.hintsUsed === 0), dateStr: today(), countDay: !trackDay.multi });
      await gs.save();
      newBadges = r.newBadges; coinsEarned = r.coinsEarned;
      (ch as any).gameAwarded = true;
    }
    await ch.save();
    if (trackDay.multi && trackDay.complete) await countTrackDayStreak(req);
    if (allPassed && !lmsDemo && !(await (await import('../services/demoService')).isDemoUser(uId(req)))) await bumpSolved(p);

    res.json({
      allPassed, passedCount, total: results.length,
      results: testResultsView(results as any), error: firstError(results as any, compileError), compileError,
      feedback, xpEarned: member ? (reward?.xpNow || 0) : xp, coinsEarned, newBadges, status: ch.status,
      ...(reward ? { reward } : {}),
    });
  } catch (err: any) { res.status(500).json({ message: err.message || 'Failed to submit' }); }
};

// GET /thinking-lab/stats — XP/level/streak/coins for the header (from game stats).
export const stats = async (req: Request, res: Response) => {
  try {
    const gs: any = await StudentGameStats.findOne({ tenantId: tId(req), studentId: uId(req) }).lean();
    const solvedToday = await DailyChallenge.countDocuments({ tenantId: tId(req), studentId: uId(req), passed: true, date: today() });
    const u: any = await User.findById(uId(req)).select(USER_FIELDS).lean();
    if (isMemberView(u)) {
      const sid = new mongoose.Types.ObjectId(uId(req));
      const [labXp, settings, dayXp, pp, paidToday] = await Promise.all([
        XpLedger.aggregate([{ $match: { tenantId: tId(req), studentId: sid, eventKey: { $in: LAB_XP_EVENTS } } }, { $group: { _id: null, n: { $sum: '$amount' } } }]),
        labStreakSettingsFor(tId(req)),
        labDayXp(tId(req), 'thinking'),
        PassportProgress.findOne({ tenantId: tId(req), studentId: uId(req) }).select('xp streak').lean() as any,
        XpLedger.exists({ tenantId: tId(req), studentId: sid, eventKey: 'THINKING_LAB_DAILY_COMPLETED', sourceId: today() }),
      ]);
      const view = labStreakToday({ current: gs?.currentStreak || 0, longest: gs?.longestStreak || 0, lastDate: gs?.lastSolvedDate, freezes: gs?.freezes || 0 }, today());
      return res.json({
        member: true,
        xpTotal: labXp[0]?.n || 0, level: 1, coins: 0,
        streak: view.current, longestStreak: gs?.longestStreak || 0, streakAtRisk: view.atRisk,
        freezes: gs?.freezes || 0, freezeEvery: settings.freezeEvery, freezeMax: settings.freezeMax,
        dayXp, paidToday: !!paidToday, totalXp: pp?.xp || 0, dayStreak: pp?.streak || 0,
        solvedTotal: await DailyChallenge.countDocuments({ tenantId: tId(req), studentId: uId(req), passed: true }),
        solvedToday, badgeCount: (gs?.badges || []).length,
      });
    }
    res.json({
      member: isMemberView(u),
      xpTotal: gs?.xpTotal || 0, level: gs?.level || 1, coins: gs?.coins || 0,
      streak: gs?.currentStreak || 0, longestStreak: gs?.longestStreak || 0,
      solvedTotal: gs?.solvedTotal || 0, solvedToday, badgeCount: (gs?.badges || []).length,
    });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// GET /thinking-lab/badges — full catalog with which the student has earned.
export const badges = async (req: Request, res: Response) => {
  try {
    const gs: any = await StudentGameStats.findOne({ tenantId: tId(req), studentId: uId(req) }).lean();
    res.json({ badges: game.badgeStatus(gs) });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// GET /thinking-lab/leaderboard?scope=overall|weekly|monthly|batch&limit=
export const leaderboard = async (req: Request, res: Response) => {
  try {
    const scope = String(req.query.scope || 'overall');
    const limit = Math.min(50, Math.max(5, Number(req.query.limit) || 20));
    const me: any = await StudentGameStats.findOne({ tenantId: tId(req), studentId: uId(req) }).lean();
    // A member is ranked among CareerPilot members, not the tenant's LMS batches. A member has
    // no batch, so 'batch' means the same member board for them.
    const viewer: any = await User.findById(uId(req)).select(USER_FIELDS).lean();
    const onlyIds = isMemberView(viewer) ? await memberIds(tId(req)) : null;

    let rows: any[] = [];
    if (onlyIds) {
      const since = new Date(0);
      if (scope === 'weekly' || scope === 'monthly') {
        const d = istToday();
        if (scope === 'weekly') { const dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); } else d.setDate(1);
        since.setTime(d.getTime());
      }
      const agg = await XpLedger.aggregate([
        { $match: { tenantId: tId(req), eventKey: { $in: LAB_XP_EVENTS }, studentId: { $in: onlyIds }, at: { $gte: since } } },
        { $group: { _id: '$studentId', xp: { $sum: '$amount' }, days: { $sum: { $cond: [{ $eq: ['$eventKey', 'THINKING_LAB_DAILY_COMPLETED'] }, 1, 0] } } } },
        { $sort: { xp: -1 } }, { $limit: limit },
      ]);
      const names = new Map((await User.find({ _id: { $in: agg.map((a: any) => a._id) } }).select('firstName lastName').lean() as any[])
        .map((x) => [String(x._id), [x.firstName, x.lastName].filter(Boolean).join(' ') || 'Member']));
      rows = agg.map((r: any) => ({ studentId: String(r._id), name: names.get(String(r._id)) || 'Member', xp: r.xp, solved: r.days }));
    } else if (scope === 'weekly' || scope === 'monthly') {
      // XP earned in the current period, aggregated from solves.
      const d = istToday();
      if (scope === 'weekly') { const dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); } // Monday
      else d.setDate(1);
      const since = ymd(d);
      const agg = await DailyChallenge.aggregate([
        { $match: { tenantId: tId(req), passed: true, date: { $gte: since }, ...(onlyIds ? { studentId: { $in: onlyIds } } : await notDemoStudents()) } },
        { $group: { _id: '$studentId', name: { $first: '$studentName' }, xp: { $sum: '$xpEarned' }, solved: { $sum: 1 } } },
        { $sort: { xp: -1 } }, { $limit: limit },
      ]);
      rows = agg.map((r: any) => ({ studentId: String(r._id), name: r.name || 'Student', xp: r.xp, solved: r.solved }));
    } else {
      const q: any = { tenantId: tId(req), ...(await notDemoStudents()) };
      if (onlyIds) q.studentId = { $in: onlyIds };
      else if (scope === 'batch' && me?.batchId) {
        // The student's lab cohort — their placement batch when it takes the lab over.
        const lb = await labBatchFor(tId(req), uId(req), me.batchId, 'thinking');
        q.studentId = { $in: (await labStudentIds(tId(req), lb, 'thinking')).map((id) => new mongoose.Types.ObjectId(id)) };
      }
      const gsRows = await StudentGameStats.find(q).sort({ xpTotal: -1 }).limit(limit)
        .select('studentId studentName xpTotal level solvedTotal currentStreak').lean();
      rows = gsRows.map((r: any) => ({ studentId: String(r.studentId), name: r.studentName || 'Student', xp: r.xpTotal, level: r.level, solved: r.solvedTotal, streak: r.currentStreak }));
    }
    const myId = String(uId(req));
    const myRankIdx = rows.findIndex(r => r.studentId === myId);
    res.json({ scope, leaderboard: rows.map((r, i) => ({ rank: i + 1, ...r, isMe: r.studentId === myId })), myRank: myRankIdx >= 0 ? myRankIdx + 1 : null });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// POST /thinking-lab/:id/voice (multipart 'recording') — "Explain to AI" voice eval.
export const voiceExplain = async (req: Request, res: Response) => {
  const file = (req as any).file;
  try {
    const ch: any = await DailyChallenge.findOne({ _id: req.params.id, tenantId: tId(req), studentId: uId(req) });
    if (!ch) return res.status(404).json({ message: 'Challenge not found' });
    if (!file) return res.status(400).json({ message: 'No recording uploaded.' });
    const p: any = await contentOf(ch);

    let text = ''; let durationSec = 0;
    try { ({ text, durationSec } = await transcribeFile(file.path, tId(req), 'thinking_lab_voice_stt')); } catch (e: any) {
      if (isNoAudio(e)) return res.status(422).json({ message: "Couldn't hear a clear explanation — check your microphone and try recording again." });
      return res.status(503).json({ message: STT_BUSY_MESSAGE });
    }
    if (!text.trim()) return res.status(422).json({ message: "Couldn't hear a clear explanation — try recording again in a quieter spot." });
    { const { takeDemoAi } = await import('../services/lmsDemoService'); const use = await takeDemoAi(uId(req)); if (use.demo && !use.ok) return res.status(429).json({ code: 'DEMO_AI_LIMIT', message: `You have used today's ${use.limit} AI questions. More tomorrow.` }); }
    const evalRes = await lab.evaluateVoiceExplanation({ statement: p?.statement || '', transcript: text, durationSec, tenantId: tId(req) });
    const voiceEval = { transcript: text, durationSec, ...evalRes };
    ch.voiceEval = voiceEval;

    // Award the voice-explanation bonus once.
    let bonus: any = null;
    if (!ch.voiceXpAwarded && !(await viewerIsMember(req))) { bonus = await creditBonusXp(req, 30); ch.voiceXpAwarded = true; }
    await ch.save();
    res.json({ voiceEval, xpEarned: ch.voiceXpAwarded && bonus ? 30 : 0, coinsEarned: bonus?.coinsEarned || 0, newBadges: bonus?.newBadges || [] });
  } catch (err: any) {
    res.status(500).json({ message: err.message || 'Voice evaluation failed' });
  } finally {
    if (file?.path) { try { fs.unlinkSync(file.path); } catch { /* ignore */ } }
  }
};

// POST /thinking-lab/:id/journal { firstThought, gotStuck, learned } — the mandatory reflection.
export const saveJournal = async (req: Request, res: Response) => {
  try {
    const ch: any = await DailyChallenge.findOne({ _id: req.params.id, tenantId: tId(req), studentId: uId(req) });
    if (!ch) return res.status(404).json({ message: 'Challenge not found' });
    const { firstThought, gotStuck, learned } = req.body || {};
    ch.journal = {
      firstThought: String(firstThought || '').slice(0, 1500),
      gotStuck: String(gotStuck || '').slice(0, 1500),
      learned: String(learned || '').slice(0, 1500),
      answeredAt: new Date(),
    };
    let bonus: any = null;
    if (!ch.journalXpAwarded && !(await viewerIsMember(req))) { bonus = await creditBonusXp(req, 15); ch.journalXpAwarded = true; }
    await ch.save();
    res.json({ saved: true, xpEarned: bonus ? 15 : 0, coinsEarned: bonus?.coinsEarned || 0, newBadges: bonus?.newBadges || [] });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// GET /thinking-lab/profile — the rolling Thinking Profile (recomputed when stale).
export const getProfile = async (req: Request, res: Response) => {
  try {
    const force = req.query.refresh === '1';
    const journalCount = await DailyChallenge.countDocuments({ tenantId: tId(req), studentId: uId(req), 'journal.answeredAt': { $exists: true } });
    let prof: any = await ThinkingProfile.findOne({ tenantId: tId(req), studentId: uId(req) });

    const stale = !prof || force || (journalCount - (prof.basedOnCount || 0) >= 3);
    if (journalCount < 2 && !prof) {
      return res.json({ profile: null, journalCount, needMore: Math.max(0, 2 - journalCount) });
    }
    if (stale && journalCount >= 2) {
      const rows = await DailyChallenge.find({ tenantId: tId(req), studentId: uId(req) })
        .sort({ createdAt: -1 }).limit(40)
        .select('difficulty passed aiFeedback journal voiceEval problemId').populate('problemId', 'category').lean();
      const samples = rows.map((r: any) => ({
        category: r.problemId?.category || 'General', difficulty: r.difficulty, passed: r.passed,
        scores: r.aiFeedback, journal: r.journal, voice: r.voiceEval,
      }));
      const computed = await lab.computeThinkingProfile({ samples, tenantId: tId(req) });
      prof = await ThinkingProfile.findOneAndUpdate(
        { tenantId: tId(req), studentId: uId(req) },
        { $set: { ...computed, basedOnCount: journalCount, computedAt: new Date() } },
        { new: true, upsert: true }
      );
    }
    res.json({ profile: prof ? { summary: prof.summary, strengths: prof.strengths, weaknesses: prof.weaknesses, traits: prof.traits, recommendations: prof.recommendations, basedOnCount: prof.basedOnCount, computedAt: prof.computedAt } : null, journalCount });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// GET /thinking-lab/analytics — heatmap + accuracy + times + score averages + topics.
export const analytics = async (req: Request, res: Response) => {
  try {
    const rows = await DailyChallenge.find({ tenantId: tId(req), studentId: uId(req) })
      .sort({ createdAt: -1 }).limit(400)
      .select('passed status date timeSpentSec aiFeedback voiceEval difficulty problemId').populate('problemId', 'category').lean();

    const attempted = rows.filter((r: any) => r.status === 'submitted' || r.status === 'solved');
    const solved = rows.filter((r: any) => r.passed);
    const accuracy = attempted.length ? Math.round((solved.length / attempted.length) * 100) : 0;

    // Heatmap: solves per day.
    const heat: Record<string, number> = {};
    solved.forEach((r: any) => { heat[r.date] = (heat[r.date] || 0) + 1; });
    const heatmap = Object.entries(heat).map(([date, count]) => ({ date, count }));

    const avg = (arr: number[]) => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0;
    const withFb = attempted.filter((r: any) => r.aiFeedback);
    const avgThinking = avg(withFb.map((r: any) => r.aiFeedback.logicalThinking || r.aiFeedback.overall || 0).filter(Boolean));
    const avgCoding = avg(withFb.map((r: any) => r.aiFeedback.overall || 0).filter(Boolean));
    const commScores = [
      ...withFb.map((r: any) => r.aiFeedback.communication).filter((x: any) => typeof x === 'number'),
      ...rows.filter((r: any) => r.voiceEval).map((r: any) => r.voiceEval.communication).filter((x: any) => typeof x === 'number'),
    ];
    const avgCommunication = avg(commScores);
    const avgTimeSec = avg(attempted.map((r: any) => r.timeSpentSec || 0).filter(Boolean));

    // Per-category performance.
    const cat: Record<string, { total: number; solved: number; scoreSum: number; scoreN: number }> = {};
    attempted.forEach((r: any) => {
      const c = r.problemId?.category || 'General';
      const a = cat[c] || { total: 0, solved: 0, scoreSum: 0, scoreN: 0 };
      a.total++; if (r.passed) a.solved++;
      if (r.aiFeedback?.overall) { a.scoreSum += r.aiFeedback.overall; a.scoreN++; }
      cat[c] = a;
    });
    const byCategory = Object.entries(cat).map(([category, v]) => ({
      category, total: v.total, solved: v.solved, rate: Math.round((v.solved / v.total) * 100), avgScore: v.scoreN ? Math.round(v.scoreSum / v.scoreN) : 0,
    }));
    const ranked = [...byCategory].filter(c => c.total >= 2).sort((a, b) => b.rate - a.rate);
    const strongTopics = ranked.slice(0, 3).filter(c => c.rate >= 60).map(c => c.category);
    const weakTopics = ranked.slice(-3).reverse().filter(c => c.rate < 60).map(c => c.category);

    res.json({
      heatmap, solvedTotal: solved.length, attempted: attempted.length, accuracy,
      avgThinking, avgCoding, avgCommunication, avgTimeSec,
      byCategory: byCategory.sort((a, b) => b.total - a.total), strongTopics, weakTopics,
    });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// POST /thinking-lab/:id/explain — step-by-step dry run of the student's solution.
export const explain = async (req: Request, res: Response) => {
  try {
    const ch: any = await DailyChallenge.findOne({ _id: req.params.id, tenantId: tId(req), studentId: uId(req) }).lean();
    if (!ch) return res.status(404).json({ message: 'Challenge not found' });
    if (!ch.code) return res.status(400).json({ message: 'Submit a solution first.' });
    const p: any = await contentOf(ch);
    { const { takeDemoAi } = await import('../services/lmsDemoService'); const use = await takeDemoAi(uId(req)); if (use.demo && !use.ok) return res.status(429).json({ code: 'DEMO_AI_LIMIT', message: `You have used today's ${use.limit} AI questions. More tomorrow.` }); }
    const out = await lab.explainStepByStep({ statement: p?.statement || '', code: ch.code, language: ch.language, expectedTime: p?.expectedTimeComplexity, tenantId: tId(req) });
    res.json({ explanation: out });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// ── Admin ────────────────────────────────────────────────────────────────────

// GET /thinking-lab/admin/problems?category=&difficulty=
export const listProblems = async (req: Request, res: Response) => {
  try {
    const filter: any = { tenantId: tId(req) };
    if (req.query.category) filter.category = req.query.category;
    if (req.query.difficulty) filter.difficulty = req.query.difficulty;
    const rows = await ThinkingProblem.find(filter).sort({ createdAt: -1 }).limit(500)
      .select('title category difficulty language xp active timesAssigned timesSolved attemptCount audiences createdAt').lean();
    const total = await ThinkingProblem.countDocuments({ tenantId: tId(req) });
    res.json({ problems: rows.map((p: any) => ({ ...p, id: String(p._id) })), total });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// GET /thinking-lab/admin/meta — categories + difficulties for the admin UI.
export const meta = (_req: Request, res: Response) =>
  res.json({ categories: lab.THINKING_CATEGORIES, difficulties: lab.THINKING_DIFFICULTIES });

// POST /thinking-lab/admin/generate { category, difficulty, language, brief?, count? }
export const generateProblems = async (req: Request, res: Response) => {
  try {
    const { category, difficulty, language, brief } = req.body || {};
    const count = Math.max(1, Math.min(10, Number(req.body?.count) || 1));
    if (!category || !lab.THINKING_CATEGORIES.includes(category)) return res.status(400).json({ message: 'Valid category required' });
    if (!lab.THINKING_DIFFICULTIES.includes(difficulty)) return res.status(400).json({ message: 'Valid difficulty required' });

    const created: any[] = [];
    for (let i = 0; i < count; i++) {
      const gen = await lab.generateThinkingProblem(tId(req), category, difficulty, language || 'javascript', brief);
      if (!gen) continue;
      const doc = await ThinkingProblem.create({ ...gen, tenantId: tId(req), createdBy: uId(req) });
      created.push({ id: String(doc._id), title: doc.title, difficulty: doc.difficulty });
    }
    if (!created.length) return res.status(503).json({ message: "AI couldn't generate any problems right now — try again in a moment." });
    res.status(201).json({ created: created.length, problems: created });
  } catch (err: any) { res.status(500).json({ message: err.message || 'Failed to generate' }); }
};

// PATCH /thinking-lab/admin/problems/:id  { active }
export const toggleProblem = async (req: Request, res: Response) => {
  try {
    const p = await ThinkingProblem.findOneAndUpdate({ _id: req.params.id, tenantId: tId(req) }, { $set: { active: !!req.body?.active } }, { new: true });
    if (!p) return res.status(404).json({ message: 'Not found' });
    res.json({ id: String(p._id), active: p.active });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// DELETE /thinking-lab/admin/problems/:id
export const deleteProblem = async (req: Request, res: Response) => {
  try {
    const r = await ThinkingProblem.deleteOne({ _id: req.params.id, tenantId: tId(req) });
    res.json({ deleted: r.deletedCount || 0 });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// GET /thinking-lab/admin/problems/:id — full detail for editing (incl. test cases).
export const getProblemDetail = async (req: Request, res: Response) => {
  try {
    const p: any = await ThinkingProblem.findOne({ _id: req.params.id, tenantId: tId(req) }).lean();
    if (!p) return res.status(404).json({ message: 'Not found' });
    res.json({ problem: { ...p, id: String(p._id) } });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// Shape + validate an admin-authored problem payload.
function sanitizeProblemInput(b: any) {
  const difficulty = lab.THINKING_DIFFICULTIES.includes(b.difficulty) ? b.difficulty : 'easy';
  const testCases = (Array.isArray(b.testCases) ? b.testCases : [])
    .filter((t: any) => t && typeof t.expectedOutput === 'string')
    .map((t: any) => ({ input: String(t.input || ''), expectedOutput: String(t.expectedOutput || ''), hidden: !!t.hidden }));
  const examples = (Array.isArray(b.examples) ? b.examples : [])
    .map((e: any) => ({ input: String(e.input || ''), expectedOutput: String(e.expectedOutput || ''), explanation: e.explanation ? String(e.explanation) : undefined }));
  const out: any = {
    title: String(b.title || '').slice(0, 120),
    category: lab.THINKING_CATEGORIES.includes(b.category) ? b.category : 'Brain Teasers',
    difficulty, language: String(b.language || 'javascript'),
    statement: String(b.statement || '').slice(0, 8000),
    examples, testCases,
    constraints: b.constraints ? (Array.isArray(b.constraints) ? b.constraints.map((c: any) => String(c).trim()).filter(Boolean).join('\n') : String(b.constraints)).slice(0, 800) : undefined,
    notes: b.notes ? String(b.notes).slice(0, 800) : undefined,
    starterCode: b.starterCode ? String(b.starterCode).slice(0, 8000) : '',
    hints: (Array.isArray(b.hints) ? b.hints : []).slice(0, 3).map((h: any) => String(h).slice(0, 400)),
    referenceSolution: b.referenceSolution ? String(b.referenceSolution).slice(0, 8000) : undefined,
    expectedTimeComplexity: b.expectedTimeComplexity ? String(b.expectedTimeComplexity).slice(0, 60) : undefined,
    expectedSpaceComplexity: b.expectedSpaceComplexity ? String(b.expectedSpaceComplexity).slice(0, 60) : undefined,
    imageUrl: b.imageUrl ? String(b.imageUrl).slice(0, 1000) : undefined,
    videoUrl: b.videoUrl ? String(b.videoUrl).slice(0, 1000) : undefined,
    referenceVideo: b.referenceVideo ? String(b.referenceVideo).slice(0, 1000) : undefined,
    xp: Number(b.xp) > 0 ? Math.min(500, Number(b.xp)) : (lab.XP_BY_DIFFICULTY[difficulty] || 50),
    estimatedMinutes: Number(b.estimatedMinutes) > 0 ? Math.min(120, Number(b.estimatedMinutes)) : 15,
    tags: (Array.isArray(b.tags) ? b.tags : []).map((t: any) => String(t).slice(0, 40)).slice(0, 10),
  } as any;

  /**
   * The new fields are added ONLY when the caller sent them, unlike everything above.
   *
   * updateProblem $sets this whole object, so a key that is always present overwrites on
   * every save. For title or xp that is what you want — the form always carries them. For
   * audiences it is not: an API call or an older client that omits the field would silently
   * reset a problem shared with CareerPilot back to LMS-only, and nobody would see it happen.
   * Absent means "leave as it is"; the schema default covers creation.
   */
  if (Array.isArray(b.audiences)) {
    const picked = b.audiences.filter((a: any) => PROBLEM_AUDIENCES.includes(a));
    // A problem for nobody is not a state worth saving — an empty pick keeps the LMS.
    out.audiences = picked.length ? [...new Set(picked)] : ['lms'];
  }
  /**
   * Same "absent means leave alone" rule as audiences above, and for the same reason: an
   * older client that omits the block would otherwise widen a narrowly targeted problem
   * back to everyone, silently.
   */
  if (b.audience !== undefined) out.audience = readMemberAudience(b.audience);

  if (b.solutionUnlockAfterAttempts !== undefined) {
    const n = Number(b.solutionUnlockAfterAttempts);
    // 0 means "never hide it". Capped so a typo cannot make the video unreachable forever.
    out.solutionUnlockAfterAttempts = Number.isFinite(n) ? Math.max(0, Math.min(20, Math.round(n))) : 3;
  }
  if (b.videoKey !== undefined) out.videoKey = String(b.videoKey || '').slice(0, 400);
  if (b.solutionVideoKey !== undefined) out.solutionVideoKey = String(b.solutionVideoKey || '').slice(0, 400);

  return out;
}

// POST /thinking-lab/admin/problems — manual authoring.
export const createProblem = async (req: Request, res: Response) => {
  try {
    const data = sanitizeProblemInput(req.body || {});
    if (!data.title || !data.statement) return res.status(400).json({ message: 'Title and problem statement are required.' });
    if (!data.testCases.length) return res.status(400).json({ message: 'Add at least one test case (with expected output).' });
    const doc = await ThinkingProblem.create({ ...data, tenantId: tId(req), source: 'manual', active: true, createdBy: uId(req) });
    res.status(201).json({ id: String(doc._id) });
  } catch (err: any) { res.status(500).json({ message: err.message || 'Failed to create' }); }
};

// PUT /thinking-lab/admin/problems/:id — edit.
export const updateProblem = async (req: Request, res: Response) => {
  try {
    const data = sanitizeProblemInput(req.body || {});
    if (!data.title || !data.statement) return res.status(400).json({ message: 'Title and statement are required.' });
    const p = await ThinkingProblem.findOneAndUpdate({ _id: req.params.id, tenantId: tId(req) }, { $set: data }, { new: true });
    if (!p) return res.status(404).json({ message: 'Not found' });
    res.json({ id: String(p._id) });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// POST /thinking-lab/admin/generate-bulk { items:[{category,difficulty,count}], language, brief? }
export const generateBulk = async (req: Request, res: Response) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const language = req.body?.language || 'javascript';
    const brief = req.body?.brief;
    if (!items.length) return res.status(400).json({ message: 'Provide items to generate.' });
    let totalWanted = 0; const jobs: { category: string; difficulty: string }[] = [];
    for (const it of items) {
      if (!lab.THINKING_CATEGORIES.includes(it.category) || !lab.THINKING_DIFFICULTIES.includes(it.difficulty)) continue;
      const c = Math.max(1, Math.min(10, Number(it.count) || 1));
      for (let i = 0; i < c && totalWanted < 40; i++) { jobs.push({ category: it.category, difficulty: it.difficulty }); totalWanted++; }
    }
    let created = 0;
    for (const j of jobs) {
      const gen = await lab.generateThinkingProblem(tId(req), j.category, j.difficulty, language, brief);
      if (gen) { await ThinkingProblem.create({ ...gen, tenantId: tId(req), createdBy: uId(req) }); created++; }
    }
    res.status(201).json({ created, requested: totalWanted });
  } catch (err: any) { res.status(500).json({ message: err.message || 'Failed to generate' }); }
};

// ── Admin: scheduling (batch + date → fixed challenge) ───────────────────────
export const listSchedule = async (req: Request, res: Response) => {
  try {
    const filter: any = { tenantId: tId(req) };
    if (req.query.batchId) filter.batchId = new mongoose.Types.ObjectId(String(req.query.batchId));
    const rows = await ScheduledChallenge.find(filter).sort({ date: -1 }).limit(200).populate('problemId', 'title category difficulty').lean();
    res.json({ schedule: rows.map((s: any) => ({ id: String(s._id), batchId: String(s.batchId), date: s.date, startTime: s.startTime || null, endTime: s.endTime || null, problem: s.problemId ? { id: String(s.problemId._id), title: s.problemId.title, category: s.problemId.category, difficulty: s.problemId.difficulty } : null })) });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

export const scheduleChallenge = async (req: Request, res: Response) => {
  try {
    const { batchId, date, problemId, startTime, endTime } = req.body || {};
    if (!batchId || !/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || !problemId) return res.status(400).json({ message: 'batchId, date (YYYY-MM-DD) and problemId are required.' });
    const hm = /^\d{2}:\d{2}$/;
    if ((startTime && !hm.test(String(startTime))) || (endTime && !hm.test(String(endTime)))) return res.status(400).json({ message: 'startTime/endTime must be HH:MM.' });
    if (startTime && endTime && String(endTime) <= String(startTime)) return res.status(400).json({ message: 'End time must be after start time.' });
    const prob = await ThinkingProblem.findOne({ _id: problemId, tenantId: tId(req) }).select('_id').lean();
    if (!prob) return res.status(404).json({ message: 'Problem not found' });
    const doc = await ScheduledChallenge.findOneAndUpdate(
      { tenantId: tId(req), batchId, date },
      { $set: { problemId, startTime: startTime || undefined, endTime: endTime || undefined, createdBy: uId(req) } },
      { new: true, upsert: true }
    );
    res.status(201).json({ id: String(doc._id) });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

export const deleteSchedule = async (req: Request, res: Response) => {
  try {
    const r = await ScheduledChallenge.deleteOne({ _id: req.params.id, tenantId: tId(req) });
    res.json({ deleted: r.deletedCount || 0 });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

// POST /thinking-lab/:id/puzzle-answer { answer, explanation } — a shared-bank puzzle in an LMS lab track.
// Marked like CareerPilot: half for the right answer, half for the reasoning (each key step covered / partly / missing).
export const puzzleAnswer = async (req: Request, res: Response) => {
  try {
    const ch: any = await DailyChallenge.findOne({ _id: req.params.id, tenantId: tId(req), studentId: uId(req) });
    if (!ch) return res.status(404).json({ message: 'Challenge not found' });
    if (ch.batchId) {
      const sc: any = await windowRowFor(req, ch);
      const w = windowStatus(sc, today(), istNowHM());
      if (w === 'closed') return res.status(403).json({ message: `This challenge's window closed at ${sc.endTime} (IST). Answers are no longer accepted.` });
    }
    const p: any = await contentOf(ch);
    if (!isPuzzle(p)) return res.status(400).json({ message: 'This challenge is answered with code.' });
    const q = p.raw;
    if (ch.status === 'solved' || ch.status === 'submitted') return res.status(409).json({ message: 'You have finished this question.' });
    const answers: any[] = ch.answers || [];
    if (answers.length >= ATTEMPTS_PUZZLE) return res.status(409).json({ message: 'No attempts left on this question.' });
    const explanation = String(req.body?.explanation || '').trim().slice(0, 4000);
    if (!explanationLongEnough(explanation)) return res.status(400).json({ message: `Explain your thinking in at least ${EXPLANATION_MIN_WORDS} words.` });
    const given = String(req.body?.answer ?? '').trim().slice(0, 300);
    if (!given) return res.status(400).json({ message: 'Give your final answer.' });

    const correct = answerMatches(q.answerFormat || 'text', given, q.answer || '', q.acceptedAnswers || []);
    const check = await checkSteps(tId(req), uId(req), q, given, explanation);
    const share = puzzleShare(correct, check.steps);
    answers.push({ answer: given, explanation, correct, steps: check.steps, share, feedback: check.feedback, at: new Date() });
    ch.answers = answers; ch.markModified('answers');
    ch.bestShare = Math.max(ch.bestShare || 0, share);
    ch.attempts = answers.length;
    if (!ch.startedAt) ch.startedAt = new Date();

    let reward: any = null;
    const finishing = correct || answers.length >= ATTEMPTS_PUZZLE;
    const trackDay = finishing ? await completesTrackDay(req, ch) : { multi: false, complete: false };
    if (finishing) {
      ch.status = correct ? 'solved' : 'submitted'; ch.passed = correct; ch.submittedAt = new Date();
      ch.score = Math.round((ch.bestShare || 0) * 100);
      ch.xpEarned = Math.round((ch.bestShare || 0) * (p.xp || 40));
      // XP, coins, badges and the streak through the same game stats as a coding solve — once per challenge.
      if (!ch.gameAwarded && ch.xpEarned > 0) {
        const u: any = await User.findById(uId(req)).select('firstName lastName batchId').lean();
        const gs: any = await StudentGameStats.findOneAndUpdate(
          { tenantId: tId(req), studentId: uId(req) },
          { $setOnInsert: { tenantId: tId(req), studentId: uId(req), studentName: [u?.firstName, u?.lastName].filter(Boolean).join(' '), batchId: u?.batchId } },
          { new: true, upsert: true },
        );
        const r = game.applySolve(gs, { xpEarned: ch.xpEarned, category: p.category, difficulty: p.difficulty, hintsUsed: ch.hintsUsed || 0, perfect: correct && answers.length === 1 && !ch.hintsUsed, dateStr: today(), countDay: !trackDay.multi });
        await gs.save();
        ch.gameAwarded = true;
        reward = { xpNow: ch.xpEarned, coinsEarned: r.coinsEarned, newBadges: r.newBadges };
      } else reward = { xpNow: ch.xpEarned };
      if (correct) await bumpSolved(p);
    }
    await ch.save();
    if (trackDay.multi && trackDay.complete) await countTrackDayStreak(req);
    res.json({ question: memberQuestion(q, puzzleState(ch)), reward, status: ch.status, xpEarned: ch.xpEarned });
  } catch (err: any) { res.status(500).json({ message: err.message || 'Could not check your answer.' }); }
};

// POST /thinking-lab/:id/puzzle-hint — the next hint of a shared-bank puzzle.
export const puzzleHint = async (req: Request, res: Response) => {
  try {
    const ch: any = await DailyChallenge.findOne({ _id: req.params.id, tenantId: tId(req), studentId: uId(req) });
    if (!ch) return res.status(404).json({ message: 'Challenge not found' });
    const p: any = await contentOf(ch);
    const hints: string[] = p?.hints || [];
    if ((ch.hintsUsed || 0) >= hints.length) return res.status(409).json({ message: 'No more hints for this question.' });
    ch.hintsUsed = (ch.hintsUsed || 0) + 1; await ch.save();
    res.json({ hints: hints.slice(0, ch.hintsUsed), hintsTotal: hints.length });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
};

/*
 * GET /thinking-lab/assigned — does this student have a daily Thinking Lab at all? An LMS student sees the lab only
 * once their batch has an active, published thinking track (or a hand-scheduled challenge from today on); until then
 * the menu hides it. CareerPilot members always have their own lab.
 */
export const assigned = async (req: Request, res: Response) => {
  try {
    const u: any = await User.findById(uId(req)).select(USER_FIELDS + ' role lmsDemo.at').lean();
    if (!u) return res.json({ assigned: false });
    if (u.role !== 'STUDENT' || (!u.batchId && isCareerPilotMember(u.passport))) return res.json({ assigned: true });
    if (u.lmsDemo?.at) return res.json({ assigned: true });
    if (!u.batchId) return res.json({ assigned: false });
    // A placement batch that takes the Thinking Lab over supplies it (same rule as getToday).
    u.batchId = await labBatchFor(tId(req), uId(req), u.batchId, 'thinking');
    const { LabTrackAssignment, LabTrack } = await import('../models/LabTrack');
    const a: any = await LabTrackAssignment.findOne({ tenantId: tId(req), batchId: u.batchId, lab: 'thinking', status: 'active' }).select('trackId').lean();
    const track: any = a ? await LabTrack.findById(a.trackId).select('status').lean() : null;
    if (track?.status === 'published') return res.json({ assigned: true });
    const sc = await ScheduledChallenge.exists({ tenantId: tId(req), batchId: u.batchId, date: { $gte: today() } });
    res.json({ assigned: !!sc || await hasUpcomingTask(tId(req), uId(req), 'thinking') });
  } catch { res.json({ assigned: true }); }
};
