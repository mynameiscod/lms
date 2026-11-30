/**
 * Test security on coding and web assignments, against a real database (2026-11-30).
 *
 * The form's rules are cleaned and saved; an assignment saved before them keeps what its workspace
 * did (coding blocked paste, web did not); the student is sent the effective rules; tab switches are
 * counted only when the rule is on and the attempt is open, and the one after the last warning asks
 * the workspace to hand the work in when auto-submit is on.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);

import Assignment, { AssignmentType } from '../../models/Assignment';
import Submission, { SubmissionStatus } from '../../models/Submission';
import assignmentService from '../../services/assignmentService';
import submissionService from '../../services/submissionService';
import { toStudentAssignment } from '../../services/studentAssignmentView';

const TENANT = new mongoose.Types.ObjectId();
const ADMIN = new mongoose.Types.ObjectId();
const STUDENT = new mongoose.Types.ObjectId();

const BASE_SETTINGS = { timeLimitMinutes: 0, maxAttempts: 0, shuffleQuestions: false, shuffleOptions: false, showCorrectAnswers: false, allowLateSubmission: false, latePenaltyPercent: 0 };

const create = (type: AssignmentType, settings?: any) => assignmentService.create({
  tenant: TENANT as any, createdBy: ADMIN as any, title: 'Task', type, totalPoints: 100, passingPoints: 40,
  ...(type === AssignmentType.WEB ? { web: { stack: 'html_css', files: [{ name: 'index.html', code: '' }], brief: '', requirements: [], autoWeight: 0 } } : {}),
  ...(settings ? { settings } : {}),
} as any);

const open = (assignment: any) => Submission.create({
  tenant: TENANT, assignment, student: STUDENT, attemptNumber: 1, status: SubmissionStatus.IN_PROGRESS, startedAt: new Date(),
} as any);

beforeAll(startMongo);
afterAll(stopMongo);
afterEach(clearCollections);

it('cleans and saves the rules, and sends the student the effective ones', async () => {
  const a = await create(AssignmentType.WEB, {
    ...BASE_SETTINGS,
    security: { tabSwitch: { enabled: 'yes', maxWarnings: 999, autoSubmit: 1 }, blockCopyPaste: false, blockCopyTask: true, requireFullScreen: true, junk: 1 },
  });
  const row: any = await Assignment.findById(a._id).lean();
  expect(row.settings.security).toEqual({
    tabSwitch: { enabled: true, maxWarnings: 50, autoSubmit: true }, blockCopyPaste: false, blockCopyTask: true, requireFullScreen: true,
  });
  const view: any = toStudentAssignment(row);
  expect(view.settings.security.requireFullScreen).toBe(true);
});

it('keeps what older assignments did: coding blocked paste, web did not', async () => {
  const coding = await create(AssignmentType.CODING);
  const web = await create(AssignmentType.WEB);
  const c: any = toStudentAssignment(await Assignment.findById(coding._id).lean());
  const w: any = toStudentAssignment(await Assignment.findById(web._id).lean());
  expect(c.settings.security).toMatchObject({ blockCopyPaste: true, blockCopyTask: false, requireFullScreen: false, tabSwitch: { enabled: false } });
  expect(w.settings.security.blockCopyPaste).toBe(false);
});

it('counts tab switches only when the rule is on and the attempt is open', async () => {
  const off = await create(AssignmentType.CODING);
  const s1 = await open(off._id);
  const r1 = await submissionService.recordTabSwitch(s1._id, STUDENT as any, TENANT as any);
  expect(r1).toMatchObject({ counted: false, tabSwitches: 0, autoSubmit: false });

  const on = await create(AssignmentType.CODING, { ...BASE_SETTINGS, security: { tabSwitch: { enabled: true, maxWarnings: 2, autoSubmit: false } } });
  const s2 = await open(on._id);
  for (let i = 0; i < 3; i++) await submissionService.recordTabSwitch(s2._id, STUDENT as any, TENANT as any);
  const r2 = await submissionService.recordTabSwitch(s2._id, STUDENT as any, TENANT as any);
  expect(r2).toMatchObject({ counted: true, tabSwitches: 4, maxWarnings: 2, autoSubmit: false });

  await Submission.updateOne({ _id: s2._id }, { status: SubmissionStatus.SUBMITTED });
  const r3 = await submissionService.recordTabSwitch(s2._id, STUDENT as any, TENANT as any);
  expect(r3).toMatchObject({ counted: false, tabSwitches: 4 });

  // Another student's attempt is not theirs to count.
  await expect(submissionService.recordTabSwitch(s2._id, new mongoose.Types.ObjectId() as any, TENANT as any)).rejects.toThrow(/not found/);
});

it('asks for the work to be handed in on the leave after the last warning, with auto-submit on', async () => {
  const a = await create(AssignmentType.WEB, { ...BASE_SETTINGS, security: { tabSwitch: { enabled: true, maxWarnings: 2, autoSubmit: true } } });
  const s = await open(a._id);
  const seen = [];
  for (let i = 0; i < 3; i++) seen.push(await submissionService.recordTabSwitch(s._id, STUDENT as any, TENANT as any));
  expect(seen.map(r => r.autoSubmit)).toEqual([false, false, true]);
  expect(seen.map(r => r.tabSwitches)).toEqual([1, 2, 3]);
});
