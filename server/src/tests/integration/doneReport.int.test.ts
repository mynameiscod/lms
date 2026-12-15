/**
 * Assignment Reports / Quiz Reports → "Done / Not done": who submitted (late flag) and who did not.
 * Real database; the handlers are called directly.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);
jest.mock('../../services/settingsService', () => ({
  getStr: (_k: string, fallback = '') => fallback,
  getNum: (_k: string, fallback: number) => fallback,
  setMany: jest.fn(),
}));

import User from '../../models/User';
import Batch from '../../models/Batch';
import Assignment from '../../models/Assignment';
import Submission from '../../models/Submission';
import Quiz from '../../models/Quiz';
import QuizAttempt from '../../models/QuizAttempt';
import AssessmentSchedule from '../../models/AssessmentSchedule';
import assignmentController from '../../controllers/assignmentController';
import { getDoneReport as quizDoneReport, getNonAttendees } from '../../controllers/quizController';
import { getQuizzesForReporting } from '../../controllers/quizReportController';

const T = new mongoose.Types.ObjectId();
let B1: mongoose.Types.ObjectId, B2: mongoose.Types.ObjectId;
const S: Record<string, mongoose.Types.ObjectId> = {};

const call = async (fn: any, params: any) => {
  let body: any; let code = 200;
  const res: any = { status: (c: number) => { code = c; return res; }, json: (b: any) => { body = b; return res; } };
  await fn({ tenantId: String(T), params, query: {}, body: {}, user: { id: 'x', role: 'TENANT_ADMIN' } }, res);
  return { code, body };
};
const student = async (first: string, batchId: any, extra: any = {}) =>
  (await User.collection.insertOne({ tenantId: T, email: `${first}@x.in`, firstName: first, lastName: 'K', role: 'STUDENT', isActive: true, batchId, ...extra } as any)).insertedId;

beforeAll(async () => { await startMongo(); });
afterAll(async () => { await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  B1 = (await Batch.collection.insertOne({ tenantId: T, name: 'Java FS 12' } as any)).insertedId;
  B2 = (await Batch.collection.insertOne({ tenantId: T, name: 'Python 7' } as any)).insertedId;
  S.ravi = await student('Ravi', B1); S.priya = await student('Priya', B1); S.anil = await student('Anil', B1);
  S.swathi = await student('Swathi', B2);
  S.demo = await student('Demo', B1, { lmsDemo: { at: new Date() } });
  S.other = await student('Other', new mongoose.Types.ObjectId()); // not given the work
});

it('assignment: done with late flag (batch due date), not done with started, batches counted, demo left out', async () => {
  const due = new Date('2026-12-10T18:30:00Z');
  const a = (await Assignment.collection.insertOne({ tenant: T, title: 'Arrays 3', type: 'coding', status: 'published', accessibleTo: 'batch_wise', selectedBatches: [String(B1)], dueDate: due } as any)).insertedId;
  // Python 7 got it through Assign to Batches, with a later due date.
  await AssessmentSchedule.collection.insertOne({ tenantId: String(T), contentType: 'assignment', contentId: a, batchId: B2, status: 'active', dueAt: new Date('2026-12-20T18:30:00Z') } as any);
  await Submission.collection.insertMany([
    { tenant: T, assignment: a, student: S.ravi, status: 'graded', submittedAt: new Date('2026-12-09T10:00:00Z') },
    { tenant: T, assignment: a, student: S.priya, status: 'submitted', submittedAt: new Date('2026-12-12T10:00:00Z') }, // after B1's due
    { tenant: T, assignment: a, student: S.anil, status: 'in_progress' },
    { tenant: T, assignment: a, student: S.swathi, status: 'submitted', submittedAt: new Date('2026-12-12T10:00:00Z') }, // before B2's due
  ] as any);

  const { code, body } = await call(assignmentController.getDoneReport, { id: String(a) });
  expect(code).toBe(200);
  const d = body.data;
  expect(d.item.title).toBe('Arrays 3');
  expect(d.done.map((r: any) => [r.name, r.batchName, r.late])).toEqual([
    ['Priya K', 'Java FS 12', true], ['Ravi K', 'Java FS 12', false], ['Swathi K', 'Python 7', false],
  ]);
  expect(d.notDone.map((r: any) => [r.name, r.started])).toEqual([['Anil K', true]]);
  expect(d.batches).toEqual([
    { _id: String(B1), name: 'Java FS 12', total: 3, done: 2 },
    { _id: String(B2), name: 'Python 7', total: 1, done: 1 },
  ]);
});

it('quiz: one submitted try is done, a try in progress is "started", and the same students as Not attempted', async () => {
  const q = await Quiz.collection.insertOne({
    title: 'Loops quiz', tenantId: String(T), createdBy: 'x', accessibleTo: 'batch_wise', selectedBatches: [String(B1)],
    startDate: new Date('2026-12-01'), endDate: new Date('2026-12-10T18:30:00Z'), startTime: '09:00', endTime: '18:00', totalMarks: 10, totalTime: 20,
  } as any);
  const qid = String(q.insertedId);
  await QuizAttempt.collection.insertMany([
    { quizId: qid, studentId: String(S.ravi), tenantId: String(T), status: 'abandoned', totalMarks: 10 },
    { quizId: qid, studentId: String(S.ravi), tenantId: String(T), status: 'submitted', submittedAt: new Date('2026-12-05T10:00:00Z'), totalMarks: 10 },
    { quizId: qid, studentId: String(S.priya), tenantId: String(T), status: 'in_progress', totalMarks: 10 },
  ] as any);
  const { body } = await call(quizDoneReport, { quizId: qid });
  expect(body.data.done.map((r: any) => [r.name, r.late])).toEqual([['Ravi K', false]]);
  expect(body.data.notDone.map((r: any) => [r.name, r.started])).toEqual([['Anil K', false], ['Priya K', true]]);
  // The existing "Not attempted" list still counts the demo account (unchanged); the new report leaves it out.
  const old = await call(getNonAttendees, { quizId: qid });
  expect(old.body.data.notAttempted).toBe(3);
});

it('404 for an unknown or invalid id', async () => {
  expect((await call(assignmentController.getDoneReport, { id: 'nope' })).code).toBe(404);
  expect((await call(quizDoneReport, { quizId: String(new mongoose.Types.ObjectId()) })).code).toBe(404);
});

it('the report pickers list the most recently given first (an old one given again today goes on top)', async () => {
  const day = (n: number) => new Date(Date.now() - n * 86_400_000);
  await Assignment.collection.insertMany([
    { tenant: T, title: 'New but not given', type: 'coding', status: 'published', accessibleTo: 'everyone', createdAt: day(2) },
    { tenant: T, title: 'Old, given again today', type: 'coding', status: 'published', accessibleTo: 'everyone', createdAt: day(60), lastAssignedAt: day(0) },
    { tenant: T, title: 'Given last week', type: 'coding', status: 'published', accessibleTo: 'everyone', createdAt: day(30), lastAssignedAt: day(7) },
  ] as any);
  const a = await call(assignmentController.getCompletionReport, {});
  expect(a.body.data.map((r: any) => r.title)).toEqual(['Old, given again today', 'New but not given', 'Given last week']);
  expect(a.body.data[0].lastAssignedAt).toBeTruthy();

  const quiz = (title: string, createdAt: Date, lastAssignedAt?: Date) => ({
    title, tenantId: String(T), createdBy: 'x', accessibleTo: 'everyone', startDate: day(90), endDate: day(-30), startTime: '09:00', endTime: '18:00',
    totalMarks: 10, totalTime: 20, createdAt, ...(lastAssignedAt ? { lastAssignedAt } : {}),
  });
  await Quiz.collection.insertMany([quiz('Quiz new', day(3)), quiz('Quiz old, given today', day(80), day(0)), quiz('Quiz oldest', day(90))] as any);
  const q = await call(getQuizzesForReporting, {});
  expect(q.body.map((r: any) => r.title)).toEqual(['Quiz old, given today', 'Quiz new', 'Quiz oldest']);
});
