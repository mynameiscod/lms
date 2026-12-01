/**
 * The Topic Library content seed: masters land in the library tenant, a re-run changes nothing,
 * an edited topic is replaced in place with its version up — and an institute's copy then shows
 * "update available".
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';
import Quiz from '../../models/Quiz';
import Question from '../../models/Question';
import Assignment from '../../models/Assignment';
import { TopicLibraryNode } from '../../models/TopicLibrary';
import { seedTrack } from '../../seeds/topicLibrary/build';
import * as lib from '../../services/topicLibraryService';
import { LibTrack, LibQuestion } from '../../seeds/topicLibrary/types';

jest.setTimeout(180_000);
beforeAll(startMongo);
afterAll(stopMongo);
afterEach(clearCollections);

const qs = (tag: string): LibQuestion[] => Array.from({ length: 15 }, (_, i) => ({
  q: `${tag} question ${i + 1}?`, options: ['a', 'b', 'c', 'd'], answer: i % 4,
  level: i < 5 ? 'easy' : i < 12 ? 'medium' : 'hard', why: 'Because the rule says so, plainly.',
}));

const track = (tag = 'v1'): LibTrack => ({
  code: 'TST', title: 'Test Track', icon: '🧪', description: 'd', audience: 'lms',
  modules: [{
    code: 'M1', title: 'Module one', topics: [
      { code: 'T1', title: 'Coding topic', tech: 'java', quiz: { questions: qs(tag) },
        assignment: { type: 'coding', title: 'Sum', difficulty: 'easy', points: 100, description: 'Add two numbers.', language: 'java',
          starter: 'public class Main {}', solution: 'x', tests: [{ input: '1 2', output: '3' }, { input: '2 2', output: '4' }, { input: '5 5', output: '10', hidden: true }, { input: '0 0', output: '0', hidden: true }] } },
      { code: 'T2', title: 'Web topic', tech: 'html_css', quiz: { questions: qs('web') },
        assignment: { type: 'web', title: 'Card', difficulty: 'easy', points: 100, description: 'Build a card.', stack: 'html_css', autoWeight: 60,
          starter: [{ name: 'index.html', code: '' }, { name: 'style.css', code: '' }], solution: [],
          checks: [{ text: 'A heading', kind: 'element', selector: 'h1', points: 2 }], rubric: [{ criterion: 'Neat', description: 'Tidy', points: 40 }] } },
      { code: 'T3', title: 'SQL topic', tech: 'sql', quiz: { questions: qs('sql') },
        assignment: { type: 'sql', title: 'Select', difficulty: 'easy', points: 100, description: 'List names.', setup: "CREATE TABLE s(n TEXT); INSERT INTO s VALUES ('Asha');", starter: '', solution: 'SELECT n FROM s;', output: 'Asha' } },
    ],
  }],
});

describe('seedTrack', () => {
  it('writes nodes and masters into the library tenant as a draft course', async () => {
    const r = await seedTrack(track());
    expect(r).toMatchObject({ nodes: 5, quizzes: { created: 3 }, assignments: { created: 3 } });
    const t: any = await TopicLibraryNode.findOne({ code: 'TST' }).lean();
    expect(t.status).toBe('draft');
    const topic: any = await TopicLibraryNode.findOne({ code: 'TST.M1.T1' }).lean();
    const quiz: any = await Quiz.findById(topic.quizId).lean();
    expect(quiz.tenantId).toBe(lib.LIBRARY_TENANT_ID);
    expect(quiz.questionIds).toHaveLength(15);
    expect(quiz.library).toMatchObject({ role: 'master', version: 1 });
    const q: any = await Question.findOne({ quizId: String(quiz._id), questionNo: 2 }).lean();
    expect(q.correctAnswers).toEqual(['b']);
    expect(q.options.find((o: any) => o.isCorrect).text).toBe('b');
    const a: any = await Assignment.findById(topic.assignmentId).lean();
    expect(String(a.tenant)).toBe(lib.LIBRARY_TENANT_ID);
    expect(a.type).toBe('coding');
    expect(a.testCases.filter((x: any) => x.isHidden)).toHaveLength(2);
    expect(a.starterCode[0]).toMatchObject({ language: 'java', solutionCode: 'x' });
    const web: any = await Assignment.findById((await TopicLibraryNode.findOne({ code: 'TST.M1.T2' }).lean() as any).assignmentId).lean();
    expect(web.web.requirements[0]).toMatchObject({ id: 'r1', kind: 'element', selector: 'h1' });
    const sql: any = await Assignment.findById((await TopicLibraryNode.findOne({ code: 'TST.M1.T3' }).lean() as any).assignmentId).lean();
    expect(sql.starterCode[0].code).toMatch(/CREATE TABLE s/);
  });

  it('changes nothing on a re-run, and bumps only what changed', async () => {
    await seedTrack(track(), { publish: true });
    const again = await seedTrack(track());
    expect(again.quizzes).toEqual({ created: 0, updated: 0, same: 3 });
    expect(again.assignments).toEqual({ created: 0, updated: 0, same: 3 });
    expect((await TopicLibraryNode.findOne({ code: 'TST' }).lean() as any).status).toBe('published');

    // An institute uses the coding topic's quiz, then the content changes.
    const topic: any = await TopicLibraryNode.findOne({ code: 'TST.M1.T1' }).lean();
    const inst = String(new mongoose.Types.ObjectId());
    const used = await lib.useTopicItem(String(topic._id), 'quiz', { tenantId: inst, userId: String(new mongoose.Types.ObjectId()), isSuper: false });

    const r = await seedTrack(track('v2'));
    expect(r.quizzes).toEqual({ created: 0, updated: 1, same: 2 });
    const master: any = await Quiz.findById(topic.quizId).lean();
    expect(master.library.version).toBe(2);
    expect(await Question.countDocuments({ quizId: String(master._id) })).toBe(15);
    expect(await Question.countDocuments({ tenantId: lib.LIBRARY_TENANT_ID })).toBe(45);
    const view = (await lib.tree(inst, false)).tracks[0].modules[0].topics[0];
    expect(view.myQuiz).toMatchObject({ id: used.id, updateAvailable: true });
  });
});
