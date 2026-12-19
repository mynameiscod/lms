/**
 * Lab tasks given to chosen students (2026-12-19), against a real database.
 *
 * - Staff give a Communication or Thinking Lab question to one student or many, for one day.
 *   LMS students only: CareerPilot members, other institutes' students and inactive ones are left out.
 * - The student gets it ON TOP of the batch's question: batch's first, then this one, with who gave
 *   it and the note. Students not given it see only the batch's day.
 * - Staff see who did it, who has not, who missed it; they can take it back or take a student off.
 * - The weekly / custom report counts the tasks given (done, missed).
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

const mails: { to: string; subject: string }[] = [];
jest.mock('../../services/emailService', () => ({
  EmailService: class {
    async sendGenericEmail(to: string, subject: string) { mails.push({ to, subject }); return true; }
  },
}));

import Tenant from '../../models/Tenant';
import Batch from '../../models/Batch';
import User from '../../models/User';
import Notification from '../../models/Notification';
import CommunicationChallenge from '../../models/CommunicationChallenge';
import CommunicationAttempt from '../../models/CommunicationAttempt';
import ThinkingProblem from '../../models/ThinkingProblem';
import ThinkingQuestion from '../../models/ThinkingQuestion';
import ScheduledChallenge from '../../models/ScheduledChallenge';
import DailyChallenge from '../../models/DailyChallenge';
import LabStudentTask from '../../models/LabStudentTask';
import { LabTrack, LabTrackAssignment, ensureLabTrackItemIndexes } from '../../models/LabTrack';
import { setTrackItems } from '../../controllers/labTrackController';
import { getToday as commToday } from '../../controllers/communicationController';
import { getToday as thinkToday, nextChallenge, assigned } from '../../controllers/thinkingLabController';
import {
  createStudentTask, listStudentTasks, getStudentTask, cancelStudentTask, removeTaskStudent, studentPicker,
} from '../../controllers/labStudentTaskController';
import { giveTask, TaskError, istNow } from '../../services/labStudentTaskService';
import { communicationWeek } from '../../services/weeklyReportLabs';

jest.setTimeout(180_000);

const TODAY = istNow().date;
const dayFrom = (n: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
let TENANT: string; let BATCH: any; let STAFF: any;
let asha: any, ravi: any, member: any, gone: any, outsider: any;

const fakeRes = () => {
  const r: any = { statusCode: 200, body: null, headersSent: false };
  r.status = (c: number) => { r.statusCode = c; return r; };
  r.json = (b: any) => { r.body = b; r.headersSent = true; return r; };
  return r;
};
const call = async (fn: any, req: any) => { const res = fakeRes(); await fn(req, res); return res; };
const staff = (extra: any = {}) => ({ user: { tenantId: TENANT, id: String(STAFF._id), role: 'TENANT_ADMIN' }, query: {}, params: {}, body: {}, ...extra }) as any;
const as = (u: any, extra: any = {}) => ({ tenantId: TENANT, user: { id: String(u._id), role: 'STUDENT', tenantId: TENANT }, query: { date: TODAY }, params: {}, body: {}, ...extra }) as any;

async function commTrack(dayOne: any[], window = { startTime: '00:00', endTime: '23:59' }) {
  const t: any = await LabTrack.create({ tenantId: TENANT, name: 'Speak plan', lab: 'communication', totalDays: 3, status: 'draft' } as any);
  await call(setTrackItems, { user: { tenantId: TENANT, id: String(STAFF._id) }, params: { id: String(t._id) }, body: { days: [{ dayIndex: 1, items: dayOne }] } });
  await LabTrack.updateOne({ _id: t._id }, { $set: { status: 'published' } });
  await LabTrackAssignment.create({ tenantId: TENANT, batchId: BATCH._id, trackId: t._id, lab: 'communication', startDate: new Date(), workingDays: [0, 1, 2, 3, 4, 5, 6], window: { ...window, tz: 'Asia/Kolkata' } } as any);
}
const speak = async (title: string) => (await CommunicationChallenge.create({ tenantId: TENANT, title, description: 'd', challengeType: 'project_explanation', active: true, minSeconds: 20, maxSeconds: 180 } as any)).toObject();
const answered = (u: any, q: any, date = TODAY) => CommunicationAttempt.create({
  tenantId: TENANT, studentId: u._id, challengeId: q._id, challengeTitle: q.title, challengeType: q.challengeType, practiceDate: date,
  status: 'completed', recordingType: 'video', evaluation: { overallScore: 70 },
} as any);
let qn = 1;
const bankQ = async (title: string) => (await ThinkingQuestion.create({
  number: qn++, type: 'math', difficulty: 'easy', title, statement: `${title}: what is 6 times 7?`, answerFormat: 'number', answer: '42',
  keySteps: ['multiply'], hints: ['times table'], status: 'PUBLISHED',
} as any)).toObject();

beforeAll(async () => { await startMongo(); await ensureLabTrackItemIndexes(); });
afterAll(stopMongo);
beforeEach(async () => {
  mails.length = 0;
  const t: any = await Tenant.create({ name: 'CodeBegun', slug: `cb-${Date.now()}`, adminId: new mongoose.Types.ObjectId() } as any);
  TENANT = String(t._id);
  BATCH = await Batch.create({ name: 'Batch A', tenantId: TENANT, startDate: new Date(), endDate: new Date(Date.now() + 30 * 864e5), isActive: true } as any);
  STAFF = await User.create({ tenantId: TENANT, firstName: 'Priya', lastName: 'S', email: 'p@x.com', password: 'x', role: 'TENANT_ADMIN', isActive: true } as any);
  const mk = (first: string, email: string, extra: any = {}) => User.create({ tenantId: TENANT, firstName: first, lastName: 'K', email, password: 'x', role: 'STUDENT', isActive: true, batchId: BATCH._id, ...extra } as any);
  asha = await mk('Asha', 'a@x.com');
  ravi = await mk('Ravi', 'r@x.com');
  member = await mk('Meera', 'm@x.com', { batchId: undefined });
  gone = await mk('Gopal', 'g@x.com', { isActive: false });
  outsider = await User.create({ tenantId: String(new mongoose.Types.ObjectId()), firstName: 'Out', lastName: 'Z', email: 'o@x.com', password: 'x', role: 'STUDENT', isActive: true, batchId: new mongoose.Types.ObjectId() } as any);
});
afterEach(async () => { jest.restoreAllMocks(); await clearCollections(); });

describe('giving a task', () => {
  it('checks the day, times, question and students', async () => {
    const q = await speak('Explain your project');
    const base = { lab: 'communication', contentId: String(q._id), date: TODAY, studentIds: [String(asha._id)] };
    const refuse = async (b: any, rx: RegExp) => { await expect(giveTask(TENANT, {}, { ...base, ...b })).rejects.toThrow(rx); };
    await refuse({ lab: 'speaking' }, /lab must be/);
    await refuse({ date: dayFrom(-1) }, /already passed/);
    await refuse({ date: dayFrom(61) }, /within the next 60 days/);
    await refuse({ startTime: '10:00', endTime: '09:00' }, /after the start/);
    await refuse({ startTime: '9am' }, /HH:MM/);
    await refuse({ studentIds: [] }, /at least one student/);
    await refuse({ studentIds: [String(member._id), String(gone._id), String(outsider._id)] }, /None of the chosen/);
    await refuse({ contentId: String(new mongoose.Types.ObjectId()) }, /not live/);
    await CommunicationChallenge.updateOne({ _id: q._id }, { $set: { active: false } });
    await expect(giveTask(TENANT, {}, base)).rejects.toBeInstanceOf(TaskError);
  });

  it('keeps only active batch students of this institute, tells them, and emails when asked', async () => {
    const q = await speak('Explain your project');
    const res = await call(createStudentTask, staff({ body: {
      lab: 'communication', contentId: String(q._id), date: dayFrom(1), startTime: '18:00', endTime: '21:00', note: 'Slow down at the start',
      studentIds: [String(asha._id), String(ravi._id), String(member._id), String(gone._id), String(outsider._id), 'junk'], email: true,
    } }));
    expect(res.statusCode).toBe(201);
    expect(res.body.message).toBe('Given to 2 students · 3 left out (not an active student of a batch) · 2 emailed.');
    const t: any = await LabStudentTask.findOne({ tenantId: TENANT }).lean();
    expect(t.studentIds.map(String).sort()).toEqual([String(asha._id), String(ravi._id)].sort());
    expect(t).toMatchObject({ title: 'Explain your project', createdByName: 'Priya S', contentKind: 'challenge', emailed: true });
    expect(mails.map((m) => m.to).sort()).toEqual(['a@x.com', 'r@x.com']);
    await new Promise((ok) => setTimeout(ok, 200));
    const notes: any[] = await Notification.find({}).lean();
    expect(notes).toHaveLength(2);
    expect(notes[0].title).toBe('New Communication Lab task for you');
    expect(notes[0].link).toBe('/ai-communication-lab');
  });

  it('finds students by name or by batch, never CareerPilot members', async () => {
    let res = await call(studentPicker, staff({ query: { q: 'asha' } }));
    expect(res.body.data.map((s: any) => s.name)).toEqual(['Asha K']);
    expect(res.body.data[0].batchName).toBe('Batch A');
    res = await call(studentPicker, staff({ query: { q: 'mee' } }));
    expect(res.body.data).toEqual([]);
    res = await call(studentPicker, staff({ query: { batchId: String(BATCH._id) } }));
    expect(res.body.data.map((s: any) => s.name)).toEqual(['Asha K', 'Ravi K']);
  });
});

describe('Communication Lab — on top of the batch question', () => {
  it('batch question first, then the given one; others see only the batch day', async () => {
    const batchQ = await speak('Introduce yourself');
    const mine = await speak('Explain your final-year project');
    await commTrack([{ contentId: String(batchQ._id) }]);
    await giveTask(TENANT, { id: String(STAFF._id), name: 'Priya S' }, { lab: 'communication', contentId: String(mine._id), date: TODAY, studentIds: [String(asha._id)], note: 'Use one real example' });

    let res = await call(commToday, as(asha));
    expect(String(res.body.challenge._id)).toBe(String(batchQ._id));
    expect(res.body.day).toMatchObject({ position: 1, total: 2, done: 0 });
    expect(res.body.day.questions[1]).toMatchObject({ title: 'Explain your final-year project', status: 'next', givenBy: 'Priya S' });
    expect(res.body.personalTask).toBeNull();

    await answered(asha, batchQ);
    res = await call(commToday, as(asha));
    expect(String(res.body.challenge._id)).toBe(String(mine._id));
    expect(res.body.status).toBe('not_started');
    expect(res.body.personalTask).toMatchObject({ givenBy: 'Priya S', note: 'Use one real example' });
    expect(res.body.day).toMatchObject({ position: 2, total: 2, done: 1 });

    await answered(asha, mine);
    res = await call(commToday, as(asha));
    expect(res.body).toMatchObject({ status: 'completed', day: { total: 2, done: 2 } });

    // Ravi was not given it: his day is the batch's one question, as before.
    res = await call(commToday, as(ravi));
    expect(String(res.body.challenge._id)).toBe(String(batchQ._id));
    expect(res.body.day).toBeUndefined();
  });

  it('a closed batch window does not hide an open task, and a closed task locks', async () => {
    const batchQ = await speak('Introduce yourself');
    const mine = await speak('Explain your final-year project');
    await commTrack([{ contentId: String(batchQ._id) }], { startTime: '00:00', endTime: '00:00' });
    const t = await giveTask(TENANT, { name: 'Priya S' }, { lab: 'communication', contentId: String(mine._id), date: TODAY, studentIds: [String(asha._id)] });
    let res = await call(commToday, as(asha));
    expect(String(res.body.challenge._id)).toBe(String(mine._id));
    expect(res.body.personalTask.givenBy).toBe('Priya S');

    // The task's own window over too: nothing open, so the day shows as closed.
    await LabStudentTask.updateOne({ _id: t.task._id }, { $set: { startTime: '00:00', endTime: '00:00' } });
    res = await call(commToday, as(asha));
    expect(res.body).toMatchObject({ challenge: null, locked: true });
  });

  it('a task alone (no batch question that day) is the day', async () => {
    const mine = await speak('Explain your final-year project');
    await giveTask(TENANT, { name: 'Priya S' }, { lab: 'communication', contentId: String(mine._id), date: TODAY, studentIds: [String(asha._id)] });
    const res = await call(commToday, as(asha));
    expect(String(res.body.challenge._id)).toBe(String(mine._id));
    expect(res.body.personalTask.givenBy).toBe('Priya S');
  });
});

describe('Thinking Lab — on top of the batch question', () => {
  it('batch problem, then the given bank question, then the day is done', async () => {
    const p: any = await ThinkingProblem.create({ tenantId: TENANT, title: 'Batch puzzle', category: 'logic', statement: 's', difficulty: 'easy', active: true } as any);
    await ScheduledChallenge.create({ tenantId: TENANT, batchId: BATCH._id, date: TODAY, problemId: p._id } as any);
    const q = await bankQ('Six sevens');
    const given = await giveTask(TENANT, { name: 'Priya S' }, { lab: 'thinking', contentId: String(q._id), date: TODAY, studentIds: [String(asha._id)], note: 'Show each step' });
    expect(given.task.contentKind).toBe('question');

    let res = await call(thinkToday, as(asha));
    expect(res.body.challenge.problem.title).toBe('Batch puzzle');
    expect(res.body.day).toEqual({ position: 1, total: 2, done: 0 });
    expect(res.body.personalTask).toBeNull();

    await DailyChallenge.updateOne({ studentId: asha._id, problemId: p._id }, { $set: { status: 'solved' } });
    res = await call(nextChallenge, as(asha));
    expect(res.body.challenge.problem.title).toBe('Six sevens');
    expect(res.body.personalTask).toMatchObject({ givenBy: 'Priya S', note: 'Show each step' });
    const ch: any = await DailyChallenge.findOne({ studentId: asha._id, problemId: q._id }).lean();
    expect(String(ch.personalTaskId)).toBe(String(given.task._id));
    expect(ch.contentKind).toBe('question');

    await DailyChallenge.updateOne({ _id: ch._id }, { $set: { status: 'submitted' } });
    res = await call(nextChallenge, as(asha));
    expect(res.body).toMatchObject({ challenge: null, dayComplete: true });
    expect(res.body.message).toMatch(/all 2 of today's problems/);

    // Ravi: the batch's problem only.
    res = await call(thinkToday, as(ravi));
    expect(res.body.challenge.problem.title).toBe('Batch puzzle');
    expect(res.body.day).toBeUndefined();
  });

  it('a task keeps the Thinking Lab in the sidebar of a batch with no plan', async () => {
    expect((await call(assigned, as(ravi))).body.assigned).toBe(false);
    const q = await bankQ('Six sevens');
    await giveTask(TENANT, { name: 'Priya S' }, { lab: 'thinking', contentId: String(q._id), date: dayFrom(2), studentIds: [String(ravi._id)] });
    expect((await call(assigned, as(ravi))).body.assigned).toBe(true);
  });
});

describe('staff: who did it, take back', () => {
  it('lists done / not yet / missed, and takes a student off or the whole task back', async () => {
    const q = await speak('Explain your project');
    // Yesterday's task (missed by Ravi, done by Asha) and today's task.
    const past: any = await LabStudentTask.create({ tenantId: TENANT, lab: 'communication', contentId: q._id, contentKind: 'challenge', title: q.title, date: dayFrom(-1), studentIds: [asha._id, ravi._id] } as any);
    await answered(asha, q, dayFrom(-1));
    const now = await giveTask(TENANT, { name: 'Priya S' }, { lab: 'communication', contentId: String(q._id), date: TODAY, studentIds: [String(asha._id), String(ravi._id)] });

    let res = await call(listStudentTasks, staff({ query: { lab: 'communication', when: 'past' } }));
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ students: 2, done: 1, missed: 1, pending: 0 });
    res = await call(getStudentTask, staff({ params: { id: String(past._id) } }));
    expect(res.body.data.studentsList.map((s: any) => [s.name, s.state])).toEqual([['Ravi K', 'missed'], ['Asha K', 'done']]);
    // A day that is over stays in the record.
    expect((await call(cancelStudentTask, staff({ params: { id: String(past._id) } }))).statusCode).toBe(400);

    res = await call(listStudentTasks, staff({ query: { lab: 'communication', when: 'upcoming' } }));
    expect(res.body.data[0]).toMatchObject({ students: 2, done: 0, pending: 2, createdByName: 'Priya S' });

    expect((await call(removeTaskStudent, staff({ params: { id: String(now.task._id), studentId: String(ravi._id) } }))).statusCode).toBe(200);
    let commRes = await call(commToday, as(ravi));
    expect(commRes.body.challenge).toBeNull();   // no batch question and no task now

    res = await call(cancelStudentTask, staff({ params: { id: String(now.task._id) } }));
    expect(res.body.message).toMatch(/taken back/i);
    commRes = await call(commToday, as(asha));
    expect(commRes.body.challenge).toBeNull();
    // Another institute cannot see or touch it.
    const other = { user: { tenantId: String(new mongoose.Types.ObjectId()), id: String(STAFF._id) }, params: { id: String(past._id) }, query: {} } as any;
    expect((await call(getStudentTask, other)).statusCode).toBe(404);
  });
});

describe('reports', () => {
  it('count the tasks given, and a task day is an expected day', async () => {
    const q = await speak('Explain your project');
    await LabStudentTask.create({ tenantId: TENANT, lab: 'communication', contentId: q._id, contentKind: 'challenge', title: q.title, date: dayFrom(-2), studentIds: [asha._id] } as any);
    await LabStudentTask.create({ tenantId: TENANT, lab: 'communication', contentId: q._id, contentKind: 'challenge', title: q.title, date: dayFrom(-1), studentIds: [asha._id] } as any);
    await answered(asha, q, dayFrom(-1));
    const w = await communicationWeek(TENANT, String(asha._id), BATCH._id, [dayFrom(-3), dayFrom(-2), dayFrom(-1)], null);
    expect(w.given).toEqual({ total: 2, done: 1, missed: 1 });
    expect(w.source).toBe('scheduled');
    expect(w).toMatchObject({ expectedDays: 2, doneDays: 1, missedDays: 1 });
    // Not given anything: no "given" block.
    const r = await communicationWeek(TENANT, String(ravi._id), BATCH._id, [dayFrom(-3), dayFrom(-2), dayFrom(-1)], null);
    expect(r.given).toBeUndefined();
  });
});
