/**
 * Topic Library (2026-12-01): masters in a reserved tenant, institutes use their OWN deep copy,
 * an improved master shows "update available", the super admin's grant decides who sees what.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';
import Quiz from '../../models/Quiz';
import Question from '../../models/Question';
import Assignment from '../../models/Assignment';
import QuizAttempt from '../../models/QuizAttempt';
import { TopicLibraryNode } from '../../models/TopicLibrary';
import * as lib from '../../services/topicLibraryService';

jest.setTimeout(180_000);

const platform = String(new mongoose.Types.ObjectId());
const instA = String(new mongoose.Types.ObjectId());
const instB = String(new mongoose.Types.ObjectId());
const superUser = String(new mongoose.Types.ObjectId());
const trainer = String(new mongoose.Types.ObjectId());

beforeAll(startMongo);
afterAll(stopMongo);
afterEach(clearCollections);

async function sourceQuiz(tenantId: string, n = 3) {
  const quiz = await Quiz.create({
    title: 'Inheritance check', tenantId, createdBy: superUser, startDate: new Date(), endDate: new Date(Date.now() + 864e5),
    startTime: '09:00', endTime: '10:00', totalMarks: n, totalTime: 15, accessibleTo: 'everyone', selectedBatches: ['b1'],
  } as any);
  const qs = await Question.insertMany(Array.from({ length: n }, (_, i) => ({
    tenantId, createdBy: superUser, quizId: String(quiz._id), questionNo: i + 1, type: 'mcq_single',
    question: `Q${i + 1}: which keyword makes a subclass?`, options: [{ text: 'extends', isCorrect: true }, { text: 'implements' }], correctAnswers: ['extends'], marks: 1,
  })));
  await Quiz.updateOne({ _id: quiz._id }, { $set: { questionIds: qs.map((q) => String(q._id)), totalQuestions: n } });
  return quiz;
}

async function sourceAssignment(tenantId: string) {
  return Assignment.create({
    tenant: new mongoose.Types.ObjectId(tenantId), title: 'Shapes with inheritance', type: 'coding', totalPoints: 100,
    createdBy: new mongoose.Types.ObjectId(superUser), status: 'published', selectedBatches: ['b1'], accessibleTo: 'batch_wise',
    allowedLanguages: ['java'], testCases: [{ input: '3 4', expectedOutput: '12' }], starterCode: [{ language: 'java', code: 'class Main{}', solutionCode: 'x' }],
  } as any);
}

async function javaTrack() {
  const track = await lib.createNode({ kind: 'track', title: 'Java Full Stack', status: 'published', audience: 'lms' }, superUser);
  const mod = await lib.createNode({ kind: 'module', title: 'Core Java', trackId: track._id }, superUser);
  const topic = await lib.createNode({ kind: 'topic', title: 'OOP – Inheritance', trackId: track._id, moduleId: mod._id, status: 'published' }, superUser);
  return { track, mod, topic };
}

const sup = { tenantId: platform, userId: superUser };

describe('building the library', () => {
  it('copies a quiz into the reserved tenant as a master that reaches nobody', async () => {
    const { topic } = await javaTrack();
    const src = await sourceQuiz(platform);
    const r = await lib.attachMaster(String(topic._id), 'quiz', String(src._id), sup);
    const master: any = await Quiz.findById(r.id).lean();
    expect(master.tenantId).toBe(lib.LIBRARY_TENANT_ID);
    expect(master.library).toMatchObject({ role: 'master', version: 1 });
    expect(master.accessibleTo).toBe('individual');
    expect(master.selectedBatches).toEqual([]);
    // Its own questions, linked both ways.
    const qs = await Question.find({ quizId: String(master._id) }).lean();
    expect(qs).toHaveLength(3);
    expect(qs.every((q: any) => q.tenantId === lib.LIBRARY_TENANT_ID)).toBe(true);
    expect(master.questionIds.map(String).sort()).toEqual(qs.map((q: any) => String(q._id)).sort());
    // The source is untouched and stays in the platform institute's own list.
    expect(await Question.countDocuments({ quizId: String(src._id) })).toBe(3);
  });

  it('refuses a quiz from another institute', async () => {
    const { topic } = await javaTrack();
    const src = await sourceQuiz(instA);
    await expect(lib.attachMaster(String(topic._id), 'quiz', String(src._id), sup)).rejects.toThrow(/not found in your institute/);
  });

  it('generates stable codes and keeps the tree order', async () => {
    const { track, mod } = await javaTrack();
    const t2 = await lib.createNode({ kind: 'topic', title: 'OOP – Polymorphism', trackId: track._id, moduleId: mod._id }, superUser);
    expect(t2.code).toBe('JAVA_FULL_STACK.CORE_JAVA.OOP_POLYMORPHISM');
    await lib.moveNode(String(t2._id), 'up');
    const tree = await lib.tree(platform, true);
    expect(tree.tracks[0].modules[0].topics.map((t: any) => t.title)).toEqual(['OOP – Polymorphism', 'OOP – Inheritance']);
  });
});

describe('using a topic', () => {
  it('gives an institute its own deep copy, batch-wise with no batches, and reuses it next time', async () => {
    const { topic } = await javaTrack();
    const m = await lib.attachMaster(String(topic._id), 'quiz', String((await sourceQuiz(platform))._id), sup);
    const first = await lib.useTopicItem(String(topic._id), 'quiz', { tenantId: instA, userId: trainer, isSuper: false });
    expect(first.created).toBe(true);
    const copy: any = await Quiz.findById(first.id).lean();
    expect(copy.tenantId).toBe(instA);
    expect(copy.accessibleTo).toBe('batch_wise');
    expect(copy.selectedBatches).toEqual([]);
    expect(copy.library).toMatchObject({ role: 'copy', masterId: new mongoose.Types.ObjectId(m.id), version: 1 });
    expect(copy.audience).toBe('lms');
    const qs = await Question.find({ quizId: String(copy._id) }).lean();
    expect(qs).toHaveLength(3);
    expect(qs.every((q: any) => q.tenantId === instA)).toBe(true);

    const again = await lib.useTopicItem(String(topic._id), 'quiz', { tenantId: instA, userId: trainer, isSuper: false });
    expect(again).toMatchObject({ id: first.id, created: false });
    const fresh = await lib.useTopicItem(String(topic._id), 'quiz', { tenantId: instA, userId: trainer, isSuper: false, fresh: true });
    expect(fresh.created).toBe(true);
    expect(fresh.id).not.toBe(first.id);
  });

  it('copies an assignment without the source batches, and the tree shows the institute its copy', async () => {
    const { topic } = await javaTrack();
    await lib.attachMaster(String(topic._id), 'assignment', String((await sourceAssignment(platform))._id), sup);
    const used = await lib.useTopicItem(String(topic._id), 'assignment', { tenantId: instA, userId: trainer, isSuper: false });
    const copy: any = await Assignment.findById(used.id).lean();
    expect(String(copy.tenant)).toBe(instA);
    expect(copy.selectedBatches).toEqual([]);
    expect(copy.testCases).toHaveLength(1);
    const tree = await lib.tree(instA, false);
    const t = tree.tracks[0].modules[0].topics[0];
    expect(t.assignment).toMatchObject({ type: 'coding', testCases: 1 });
    expect(t.myAssignment).toMatchObject({ id: used.id, updateAvailable: false });
    expect(t.myQuiz).toBeNull();
  });

  it('shows "update available" after the master is replaced, and pulls it in keeping the copy id', async () => {
    const { topic } = await javaTrack();
    const src = await sourceQuiz(platform, 3);
    await lib.attachMaster(String(topic._id), 'quiz', String(src._id), sup);
    const used = await lib.useTopicItem(String(topic._id), 'quiz', { tenantId: instA, userId: trainer, isSuper: false });
    await QuizAttempt.create({ quizId: used.id, studentId: 's1', tenantId: instA, attemptNo: 1, totalMarks: 3 } as any).catch(() => null);

    const better = await sourceQuiz(platform, 5);
    const v2 = await lib.attachMaster(String(topic._id), 'quiz', String(better._id), sup);
    expect(v2.version).toBe(2);
    const t = (await lib.tree(instA, false)).tracks[0].modules[0].topics[0];
    expect(t.myQuiz).toMatchObject({ id: used.id, updateAvailable: true });

    await lib.pullUpdate('quiz', used.id, { tenantId: instA, userId: trainer });
    const copy: any = await Quiz.findById(used.id).lean();
    expect(copy.library.version).toBe(2);
    expect(copy.questionIds).toHaveLength(5);
    expect(await Question.countDocuments({ quizId: used.id })).toBe(5);
    expect((await lib.tree(instA, false)).tracks[0].modules[0].topics[0].myQuiz.updateAvailable).toBe(false);
  });

  it('never lets one institute pull into another institute’s copy', async () => {
    const { topic } = await javaTrack();
    await lib.attachMaster(String(topic._id), 'quiz', String((await sourceQuiz(platform))._id), sup);
    const used = await lib.useTopicItem(String(topic._id), 'quiz', { tenantId: instA, userId: trainer, isSuper: false });
    await expect(lib.pullUpdate('quiz', used.id, { tenantId: instB, userId: trainer })).rejects.toThrow(/not found/i);
  });
});

describe('who sees what', () => {
  it('hides drafts from institutes and follows the super admin’s grant', async () => {
    const { track, mod } = await javaTrack();
    const draft = await lib.createNode({ kind: 'topic', title: 'Draft topic', trackId: track._id, moduleId: mod._id }, superUser);
    const py = await lib.createNode({ kind: 'track', title: 'Python Full Stack', status: 'published' }, superUser);
    expect((await lib.tree(instA, false)).tracks.map((t) => t.title)).toEqual(['Java Full Stack', 'Python Full Stack']);
    expect((await lib.tree(instA, false)).tracks[0].modules[0].topics.map((t: any) => t.title)).toEqual(['OOP – Inheritance']);
    await expect(lib.useTopicItem(String(draft._id), 'quiz', { tenantId: instA, userId: trainer, isSuper: false })).rejects.toThrow(/not found/i);

    await lib.saveAccess(instA, { mode: 'pick', trackIds: [String(py._id)] }, {});
    expect((await lib.tree(instA, false)).tracks.map((t) => t.title)).toEqual(['Python Full Stack']);
    expect((await lib.tree(instB, false)).tracks).toHaveLength(2);
    await lib.saveAccess(instA, { mode: 'none' }, {});
    expect((await lib.tree(instA, false)).tracks).toHaveLength(0);
    await lib.saveAccess(instA, { mode: 'all' }, {});
    expect((await lib.tree(instA, false)).tracks).toHaveLength(2);
  });

  it('deleting a course removes its masters but leaves institutes their copies', async () => {
    const { track, topic } = await javaTrack();
    const m = await lib.attachMaster(String(topic._id), 'quiz', String((await sourceQuiz(platform))._id), sup);
    const used = await lib.useTopicItem(String(topic._id), 'quiz', { tenantId: instA, userId: trainer, isSuper: false });
    await lib.deleteNode(String(track._id));
    expect(await TopicLibraryNode.countDocuments()).toBe(0);
    expect(await Quiz.exists({ _id: m.id })).toBeNull();
    expect(await Question.countDocuments({ tenantId: lib.LIBRARY_TENANT_ID })).toBe(0);
    expect(await Quiz.exists({ _id: used.id })).not.toBeNull();
  });
});
