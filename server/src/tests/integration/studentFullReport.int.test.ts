/**
 * The student profile's full report (2026-12-17), against a real database.
 *
 * - The profile's Full Report is the custom-range report: same numbers for the same dates.
 * - With no dates it starts the day the student joined.
 * - The activity endpoint with a range lists EVERY lab attempt in it, with the real scores
 *   (Communication averages and Thinking scores used to read fields that don't exist).
 * - Overview numbers: an assignment never opened still counts as given, and the quiz average is
 *   a percentage, not raw marks.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);

jest.mock('../../services/emailService', () => ({
  EmailService: class {
    async sendGenericEmail() { return true; }
    async sendAssignmentNotificationEmail() { return true; }
    async sendQuizNotificationEmail() { return true; }
  },
}));

import User from '../../models/User';
import Batch from '../../models/Batch';
import Tenant from '../../models/Tenant';
import Quiz from '../../models/Quiz';
import QuizAttempt from '../../models/QuizAttempt';
import AssessmentSchedule from '../../models/AssessmentSchedule';
import CommunicationSchedule from '../../models/CommunicationSchedule';
import CommunicationAttempt from '../../models/CommunicationAttempt';
import DailyChallenge from '../../models/DailyChallenge';
import ThinkingProblem from '../../models/ThinkingProblem';
import { AssignmentType } from '../../models/Assignment';
import assignmentService from '../../services/assignmentService';
import { getPeriodReport } from '../../services/periodReportService';
import { studentReportService } from '../../services/studentReportService';
import { getStudentFullReport } from '../../controllers/studentFullReportController';
import { getStudentActivity } from '../../controllers/studentProfileController';

const ADMIN = new mongoose.Types.ObjectId();
let TENANT: string;
let BATCH: any, s1: any, quiz: any;
const at = (day: number, h = 12) => new Date(2026, 10, day, h, 0, 0); // November 2026, local

const evaluation = (overall: number) => ({
  overallScore: overall, clarityScore: 70, fluencyScore: 60, grammarScore: 90, confidenceScore: 50,
  speakingSpeed: { wordsPerMinute: 120, status: 'ok', recommendedRange: '110-150' },
  fillerWords: { total: 4, words: {} },
  strengths: ['Clear structure'], areasToImprove: ['Fewer filler words'], nextPracticeFocus: 'Slow down at the start',
});

/** Calls a controller like Express would and returns { status, body }. */
async function call(handler: any, params: any, query: any = {}) {
  let status = 200; let body: any;
  const res: any = {
    status(c: number) { status = c; return res; },
    json(b: any) { body = b; return res; },
    setHeader() { return res; },
    send(b: any) { body = b; return res; },
  };
  await handler({ params, query, tenantId: TENANT, user: { tenantId: TENANT, id: String(ADMIN) } }, res);
  return { status, body };
}

beforeAll(startMongo);
afterAll(stopMongo);
beforeEach(async () => {
  const t: any = await Tenant.create({ name: 'Inst', slug: `inst-${Date.now()}`, adminId: ADMIN } as any);
  TENANT = String(t._id);
  BATCH = await Batch.create({ name: 'Batch A', tenantId: TENANT, startDate: at(1), endDate: at(30), isActive: true } as any);
  s1 = await User.create({
    tenantId: TENANT, firstName: 'Asha', lastName: 'K', email: 's1@x.com', password: 'x', role: 'STUDENT',
    isActive: true, batchId: BATCH._id, batchJoinedDate: at(10),
  } as any);

  // Communication Lab: scheduled 17, 18, 19 Nov; done on 17 (80) and on unscheduled 21 (60); 10 Nov is outside the range.
  const challengeId = new mongoose.Types.ObjectId();
  for (const d of ['2026-11-17', '2026-11-18', '2026-11-19']) {
    await CommunicationSchedule.create({ tenantId: TENANT, batchId: BATCH._id, date: d, challengeId });
  }
  await CommunicationAttempt.create({ tenantId: TENANT, studentId: s1._id, challengeId, challengeTitle: 'Introduce yourself', practiceDate: '2026-11-17', status: 'completed', evaluation: evaluation(80), transcript: 'Hello, I am Asha.' } as any);
  await CommunicationAttempt.create({ tenantId: TENANT, studentId: s1._id, challengeId, challengeTitle: 'Your project', practiceDate: '2026-11-21', status: 'completed', evaluation: evaluation(60), overriddenScore: 65 } as any);
  await CommunicationAttempt.create({ tenantId: TENANT, studentId: s1._id, challengeId, challengeTitle: 'Old one', practiceDate: '2026-11-05', status: 'completed', evaluation: evaluation(50) } as any);

  // Thinking Lab: one solved challenge on 20 Nov, scored 90.
  const prob: any = await ThinkingProblem.create({ tenantId: TENANT, title: 'Two sums', statement: 'Find two numbers.', difficulty: 'medium' } as any)
    .catch(() => ({ _id: new mongoose.Types.ObjectId() }));
  await DailyChallenge.create({
    tenantId: TENANT, studentId: s1._id, date: '2026-11-20', problemId: prob._id, status: 'solved', passed: true, score: 90,
    difficulty: 'medium', hintsUsed: 1, approach: 'Use a hash map.', aiFeedback: { summary: 'Good.', strengths: ['Good edge cases'], weaknesses: ['Slow to start'] },
  } as any);

  // A quiz given to the batch, taken: 7 out of 10.
  quiz = await Quiz.create({
    title: 'Arrays check', tenantId: TENANT, createdBy: String(ADMIN), startDate: at(1), endDate: at(1).getTime() + 3650 * 86_400_000,
    startTime: '00:00', endTime: '23:59', totalMarks: 10, totalTime: 10, access: 'public', accessibleTo: 'batch_wise', selectedBatches: [], isActive: true,
  } as any);
  await AssessmentSchedule.create({ tenantId: TENANT, contentType: 'quiz', contentId: quiz._id, batchId: BATCH._id, startAt: at(16, 9), dueAt: at(19, 18), status: 'active' } as any);
  await QuizAttempt.create({ quizId: String(quiz._id), studentId: String(s1._id), tenantId: TENANT, totalMarks: 10, obtainedMarks: 7, status: 'submitted', submittedAt: at(18), attemptNumber: 1 } as any);

  // An assignment given to the batch and never opened.
  const a: any = await assignmentService.create({
    tenant: new mongoose.Types.ObjectId(TENANT) as any, createdBy: ADMIN as any, title: 'Linked lists', type: AssignmentType.THEORY, accessibleTo: 'batch_wise', selectedBatches: [],
  } as any);
  await assignmentService.publish(a._id, new mongoose.Types.ObjectId(TENANT) as any, ADMIN as any);
  await AssessmentSchedule.create({ tenantId: TENANT, contentType: 'assignment', contentId: a._id, batchId: BATCH._id, startAt: at(16, 9), dueAt: at(20, 23), status: 'active' } as any);
});
afterEach(clearCollections);

const FROM = '2026-11-10', TO = '2026-11-30';

describe('profile full report', () => {
  it('gives the same numbers as the custom report for the same dates', async () => {
    const { status, body } = await call(getStudentFullReport, { userId: String(s1._id) }, { from: FROM, to: TO });
    expect(status).toBe(200);
    const mine = body.data;
    const custom = (await getPeriodReport(TENANT, String(s1._id), FROM, TO, 'staff'))!;

    expect(mine.range).toMatchObject({ from: FROM, to: TO });
    for (const k of ['expectedDays', 'doneDays', 'missedDays', 'activeDays', 'avgScore'] as const) {
      expect(mine.communication[k]).toBe((custom.communication as any)[k]);
      expect(mine.thinking[k]).toBe((custom.thinking as any)[k]);
    }
    expect(mine.communication).toMatchObject({ expectedDays: 3, doneDays: 1, missedDays: 2, activeDays: 2 });
    expect(mine.communication.days.find((d: any) => d.date === '2026-11-18')).toMatchObject({ expected: true, done: false });
    expect(mine.quizzes).toMatchObject({ assigned: custom.quizzes.assigned, attempted: custom.quizzes.attempted, avgScore: 70 });
    expect(mine.assignments).toMatchObject({ assigned: 1, submitted: 0, missed: 1 });
    expect(mine.overall.score).toBe(custom.overall.score);
    expect(mine.weeks.length).toBe(custom.weeks.length);
  });

  it('starts on the day the student joined when no dates are given', async () => {
    const { body } = await call(getStudentFullReport, { userId: String(s1._id) });
    expect(body.data.range.defaultFrom).toBe('2026-11-10');
    expect(body.data.range.from).toBe('2026-11-10');
  });

  it('rejects a bad range and an unknown student', async () => {
    expect((await call(getStudentFullReport, { userId: String(s1._id) }, { from: '2026-11-20', to: '2026-11-01' })).status).toBe(400);
    expect((await call(getStudentFullReport, { userId: 'nope' })).status).toBe(404);
  });
});

describe('activity for a date range', () => {
  it('lists every lab attempt in the range with its real scores and details', async () => {
    const { body } = await call(getStudentActivity, { userId: String(s1._id) }, { from: FROM, to: TO });
    const comm = body.data.communicationLab;
    expect(comm.recent.map((a: any) => a.date).sort()).toEqual(['2026-11-17', '2026-11-21']); // 5 Nov is outside
    expect(comm.summary.averageOverall).toBe(73); // (80 + 65 override) / 2, not 0
    expect(comm.summary.averageFluency).toBe(60);
    const first = comm.recent.find((a: any) => a.date === '2026-11-17');
    expect(first).toMatchObject({ title: 'Introduce yourself', overall: 80, transcript: 'Hello, I am Asha.' });
    expect(first.strengths).toEqual(['Clear structure']);
    expect(comm.recent.find((a: any) => a.date === '2026-11-21')).toMatchObject({ overall: 65, aiOverall: 60, overridden: true });

    const th = body.data.thinkingLab.recent;
    expect(th).toHaveLength(1);
    expect(th[0]).toMatchObject({ date: '2026-11-20', score: 90, done: true, passed: true, approach: 'Use a hash map.' });
    expect(th[0].feedback.strengths).toEqual(['Good edge cases']);
  });

  it('without a range keeps the recent view', async () => {
    const { body } = await call(getStudentActivity, { userId: String(s1._id) });
    expect(body.data.communicationLab.recent).toHaveLength(3);
    expect(body.data.attendance.summary.ranged).toBe(false);
  });
});

describe('overview numbers', () => {
  it('counts given assignments (even unopened) and averages quizzes as a percentage', async () => {
    const r = (await studentReportService.getStudentReport(String(s1._id), TENANT))!;
    expect(r.assignments.total).toBe(1);
    expect(r.assignments.submitted).toBe(0);
    expect(r.quizzes.averageScore).toBe(70); // 7/10, not "7"
  });
});
