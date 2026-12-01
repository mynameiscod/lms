import crypto from 'crypto';
import mongoose, { Types } from 'mongoose';
import Quiz from '../../models/Quiz';
import Question from '../../models/Question';
import Assignment, { AssignmentType, AssignmentStatus } from '../../models/Assignment';
import { TopicLibraryNode } from '../../models/TopicLibrary';
import { LIBRARY_TENANT_ID } from '../../services/topicLibraryService';
import { LibTrack, LibTopic, LibAssignment } from './types';
import AssignmentAsset from '../../models/AssignmentAsset';
import { saveAsset, assetPath } from '../../services/webAssignment/assetService';
import { textToHtml, deriveColors, deriveFonts, fillTokens, readAsset, designFiles, sha1 } from './webDesign';

/**
 * Writes a LibTrack into the Topic Library: nodes upserted by code, masters written straight into
 * the library tenant. IDEMPOTENT — a topic whose content is unchanged is left alone; a changed one
 * is replaced in place and its version goes up (institutes see "update available").
 */

/** Author of seeded content: no real user, so nothing elsewhere can attribute it to a person. */
const SEED_AUTHOR = '000000000000000000000ca8';
const LIB_OID = new Types.ObjectId(LIBRARY_TENANT_ID);

const hash = (v: unknown) => crypto.createHash('sha1').update(JSON.stringify(v)).digest('hex');

/** Bumped when the way content is turned into masters changes, so every topic is rewritten once. */
const FORMAT = 2;

/**
 * Uploads a picture into the library tenant through the normal asset service (WebP, public URL) —
 * once: the same bytes are found again by their hash, so re-seeding uploads nothing new.
 */
async function uploadImage(buf: Buffer): Promise<string> {
  const key = `tlib:${sha1(buf)}`;
  const have: any = await AssignmentAsset.findOne({ tenantId: LIBRARY_TENANT_ID, originalName: key }).select('_id').lean();
  if (have) return assetPath(LIBRARY_TENANT_ID, String(have._id));
  const saved = await saveAsset(LIBRARY_TENANT_ID, buf, key);
  return saved.path;
}

/** What a web assignment's design is made of, uploaded: reference pictures, images and their links. */
async function webDesign(a: any, topicCode: string, assetsKey: string) {
  const urls: Record<string, string> = {};
  const assets: { url: string; name: string; note?: string }[] = [];
  for (const img of a.images || []) {
    const buf = readAsset(assetsKey, `images/${img.file}`);
    if (!buf) throw new Error(`${topicCode}: image file images/${img.file} is missing`);
    const url = await uploadImage(buf);
    urls[img.key.toLowerCase()] = url;
    assets.push({ url, name: img.name, ...(img.note ? { note: img.note } : {}) });
  }
  const referenceImages: { url: string; name: string }[] = [];
  for (const d of designFiles(topicCode)) {
    const buf = readAsset(assetsKey, d.rel);
    if (buf) referenceImages.push({ url: await uploadImage(buf), name: d.name });
  }
  return { urls, assets, referenceImages };
}

/** The bytes the design depends on, so a new picture re-seeds the topic. */
function designHash(a: any, topicCode: string, assetsKey: string) {
  if (a.type !== 'web') return '';
  const parts = [...(a.images || []).map((i: any) => `images/${i.file}`), ...designFiles(topicCode).map((d) => d.rel)];
  return parts.map((rel) => { const b = readAsset(assetsKey, rel); return b ? sha1(b) : '-'; }).join(',');
}

export interface SeedReport { nodes: number; quizzes: { created: number; updated: number; same: number }; assignments: { created: number; updated: number; same: number } }

async function upsertNode(code: string, set: Record<string, any>) {
  const existing: any = await TopicLibraryNode.findOne({ code }).lean();
  if (existing) {
    await TopicLibraryNode.updateOne({ _id: existing._id }, { $set: { ...set, updatedBy: 'seed' } });
    return existing._id as Types.ObjectId;
  }
  const doc = await TopicLibraryNode.create({ code, ...set, createdBy: 'seed', updatedBy: 'seed' });
  return doc._id as Types.ObjectId;
}

function questionDocs(topic: LibTopic, track: LibTrack, moduleTitle: string, quizId: Types.ObjectId) {
  return topic.quiz.questions.map((q, i) => ({
    _id: new Types.ObjectId(),
    tenantId: LIBRARY_TENANT_ID, createdBy: SEED_AUTHOR,
    quizId: String(quizId), questionNo: i + 1,
    type: 'mcq_single',
    question: q.q,
    options: q.options.map((text, k) => ({ text, isCorrect: k === q.answer })),
    correctAnswers: [q.options[q.answer]],
    marks: 1,
    difficultyLevel: q.level,
    explanation: q.why,
    tags: [track.title, moduleTitle, topic.title],
    subject: track.title, topic: topic.title,
    source: 'manual', usageCount: 1, usedInQuizzes: [String(quizId)],
  }));
}

function quizFields(topic: LibTopic, track: LibTrack) {
  const n = topic.quiz.questions.length;
  return {
    title: `${topic.title} — Quiz`,
    description: `${n} questions on ${topic.title}: ${topic.quiz.questions.filter((q) => q.level === 'easy').length} easy, ${topic.quiz.questions.filter((q) => q.level === 'medium').length} medium, ${topic.quiz.questions.filter((q) => q.level === 'hard').length} hard. Every answer is explained after you submit.`,
    instructions: 'One correct answer per question. Read any code carefully — the details matter. You can review every answer with its explanation after you submit.',
    primaryTech: topic.tech,
    audience: track.audience,
    totalQuestions: n, questionCount: n, totalMarks: n,
    totalTime: topic.quiz.minutes || Math.max(15, Math.round(n * 1.5)),
    passPercentage: 60, passingMarks: Math.ceil(n * 0.6),
    negativeMarking: false,
    shuffleQuestions: true,
    showAnswersAfterSubmit: true, showScoreAfterSubmit: true, allowReview: true,
    multipleAttempts: true, maxAttempts: 3,
    canCopyPaste: false, requireFullScreen: false, tabSwitchWarnings: true,
    enableCamera: false, enableMicrophone: false,
    isActive: true, isExternalQuiz: false,
  };
}

const RUBRIC = (r: { criterion: string; description: string; points: number }[]) =>
  r.map((x, i) => ({ criterion: x.criterion, description: x.description, maxPoints: x.points, order: i }));

function assignmentFields(a: LibAssignment, topic: LibTopic, track: LibTrack, design?: { urls: Record<string, string>; assets: any[]; referenceImages: any[] }) {
  const base: any = {
    title: a.title,
    description: textToHtml(a.description),
    instructions: '',
    difficulty: a.difficulty,
    primaryTech: topic.tech,
    audience: track.audience,
    topics: [topic.title],
    tags: [track.title, topic.title],
    totalPoints: a.points,
    passingPoints: Math.round(a.points * 0.4),
    hints: a.hints || [],
    enableHints: !!(a.hints && a.hints.length),
    showTestCaseResults: true, showExpectedOutput: true, showSyntaxErrors: true,
    maxAttempts: 0,
    settings: { timeLimitMinutes: 0, maxAttempts: 0, shuffleQuestions: false, shuffleOptions: false, showCorrectAnswers: false, allowLateSubmission: true, latePenaltyPercent: 0 },
    // Cleared so a re-seed of a topic that changed type does not keep the old type's parts.
    testCases: [], starterCode: [], rubric: [], allowedLanguages: [], web: undefined,
  };
  if (a.type === 'web') {
    const urls = design?.urls || {};
    const colors = deriveColors(a.solution);
    const fonts = deriveFonts(a.solution);
    return {
      ...base, type: AssignmentType.WEB,
      allowedLanguages: ['html', 'css'],
      instructions: 'Build the page in the workspace. Open the Design tab: match the design pictures, use the images and colours listed there. The checklist is marked automatically when you submit; your trainer marks the rest with the rubric.',
      web: {
        stack: a.stack,
        files: a.starter.map((f) => ({ name: f.name, code: fillTokens(f.code, urls) })),
        brief: [
          'Match the design pictures above: the desktop layout on a wide screen and the mobile layout on a phone.',
          design?.assets?.length ? `Use the ${design.assets.length === 1 ? 'image' : `${design.assets.length} images`} under "Images to use" — copy each link into your <img src="…">.` : '',
          colors.length ? 'Use the colours listed under Colours; each is named after where the design uses it.' : '',
          fonts.length ? `Fonts: ${fonts.map((f) => f.family).join(', ')}.` : '',
          'The full task and its numbered requirements are in the Description.',
        ].filter(Boolean).join('\n\n'),
        referenceImages: design?.referenceImages || [],
        assets: design?.assets || [],
        colors, fonts,
        requirements: a.checks.map((c, i) => ({ id: `r${i + 1}`, ...c, ...(c.value ? { value: fillTokens(c.value, urls) } : {}) })),
        autoWeight: a.autoWeight, aiFeedback: true,
      },
      rubric: RUBRIC(a.rubric),
    };
  }
  if (a.type === 'coding') {
    return {
      ...base, type: AssignmentType.CODING,
      allowedLanguages: [a.language],
      starterCode: [{ language: a.language, code: a.starter, solutionCode: a.solution }],
      testCases: a.tests.map((t, i) => ({ input: t.input, expectedOutput: t.output, isHidden: !!t.hidden, weight: 1, description: `Test ${i + 1}`, timeLimit: 10000 })),
      comparisonMode: 'lenient',
      instructions: 'Read the input from standard input and print exactly the output shown. Press Run to try the visible tests; Submit runs every test, including hidden ones.',
    };
  }
  if (a.type === 'sql') {
    return {
      ...base, type: AssignmentType.SQL,
      allowedLanguages: ['sql'],
      starterCode: [{ language: 'sql', code: `${a.setup.trim()}\n\n-- ✍️ Do not change the lines above. Write your answer below.\n${a.starter}`, solutionCode: `${a.setup.trim()}\n\n${a.solution}` }],
      testCases: [{ input: '', expectedOutput: a.output, isHidden: false, weight: 1, description: 'Your query output', timeLimit: 10000 }],
      comparisonMode: 'lenient',
      instructions: 'The tables and rows are created for you at the top. Write your queries below them, in the order asked. Columns print separated by |.',
    };
  }
  return {
    ...base, type: AssignmentType.PROJECT,
    instructions: `Hand in:\n${a.deliverables.map((d) => `• ${d}`).join('\n')}\n\nYour trainer marks it with the rubric.`,
    rubric: RUBRIC(a.rubric),
    allowedFileTypes: ['.zip', '.pdf', '.png', '.jpg', '.txt', '.md'],
    maxFiles: 5, maxFileSize: 20,
  };
}

async function writeQuiz(topic: LibTopic, track: LibTrack, moduleTitle: string, node: any, report: SeedReport) {
  const contentHash = hash({ q: topic.quiz, t: topic.title, a: track.audience });
  const existing: any = node.quizId ? await Quiz.findOne({ _id: node.quizId, tenantId: LIBRARY_TENANT_ID }).lean() : null;
  if (existing && existing.library?.contentHash === contentHash) { report.quizzes.same++; return existing._id; }
  const id = existing?._id || new Types.ObjectId();
  const qs = questionDocs(topic, track, moduleTitle, id);
  await Question.deleteMany({ tenantId: LIBRARY_TENANT_ID, quizId: String(id) });
  await Question.insertMany(qs);
  const now = new Date();
  const version = existing ? (existing.library?.version || 1) + 1 : 1;
  const fields = {
    ...quizFields(topic, track),
    questionIds: qs.map((q) => String(q._id)),
    library: { role: 'master', nodeId: node._id, masterId: null, version, copiedAt: now, contentHash },
  };
  if (existing) { await Quiz.updateOne({ _id: id }, { $set: fields }); report.quizzes.updated++; }
  else {
    await Quiz.create({
      _id: id, tenantId: LIBRARY_TENANT_ID, createdBy: SEED_AUTHOR,
      startDate: now, endDate: new Date(now.getTime() + 5 * 365 * 864e5), startTime: '00:00', endTime: '23:59',
      accessibleTo: 'individual', selectedBatches: [], selectedStudents: [],
      ...fields,
    } as any);
    report.quizzes.created++;
  }
  return id;
}

async function writeAssignment(topic: LibTopic, track: LibTrack, node: any, report: SeedReport, topicCode: string, assetsKey: string) {
  const contentHash = hash({ a: topic.assignment, aud: track.audience, f: FORMAT, d: designHash(topic.assignment, topicCode, assetsKey) });
  const existing: any = node.assignmentId ? await Assignment.findOne({ _id: node.assignmentId, tenant: LIB_OID }).lean() : null;
  if (existing && existing.library?.contentHash === contentHash) { report.assignments.same++; return existing._id; }
  const version = existing ? (existing.library?.version || 1) + 1 : 1;
  const design = topic.assignment.type === 'web' ? await webDesign(topic.assignment, topicCode, assetsKey) : undefined;
  const fields = {
    ...assignmentFields(topic.assignment, topic, track, design),
    status: AssignmentStatus.PUBLISHED,
    library: { role: 'master', nodeId: node._id, masterId: null, version, copiedAt: new Date(), contentHash },
  };
  if (existing) {
    await Assignment.updateOne({ _id: existing._id }, { $set: fields });
    report.assignments.updated++;
    return existing._id;
  }
  const doc = await Assignment.create({
    tenant: LIB_OID, createdBy: new Types.ObjectId(SEED_AUTHOR),
    accessibleTo: 'batch_wise', selectedBatches: [], selectedStudents: [],
    ...fields,
  } as any);
  report.assignments.created++;
  return doc._id;
}

export async function seedTrack(track: LibTrack, opts: { publish?: boolean } = {}): Promise<SeedReport> {
  if (!mongoose.connection.readyState) throw new Error('Connect to MongoDB first');
  const report: SeedReport = { nodes: 0, quizzes: { created: 0, updated: 0, same: 0 }, assignments: { created: 0, updated: 0, same: 0 } };
  const existingTrack: any = await TopicLibraryNode.findOne({ code: track.code }).lean();
  const trackId = await upsertNode(track.code, {
    kind: 'track', title: track.title, description: track.description, icon: track.icon, audience: track.audience,
    trackId: null, moduleId: null,
    // A new course starts as a draft; --publish (or the screen) publishes it. A re-run keeps its status.
    status: opts.publish ? 'published' : (existingTrack?.status || 'draft'),
    order: existingTrack?.order ?? (await TopicLibraryNode.countDocuments({ kind: 'track' })) + 1,
  });
  report.nodes++;
  for (const [mi, mod] of track.modules.entries()) {
    const modCode = `${track.code}.${mod.code}`;
    const moduleId = await upsertNode(modCode, { kind: 'module', title: mod.title, description: mod.description || '', trackId, moduleId: null, order: mi + 1, status: 'published' });
    report.nodes++;
    for (const [ti, topic] of mod.topics.entries()) {
      const code = `${modCode}.${topic.code}`;
      const nodeId = await upsertNode(code, { kind: 'topic', title: topic.title, description: topic.description || '', trackId, moduleId, order: ti + 1, status: 'published' });
      report.nodes++;
      const node: any = await TopicLibraryNode.findById(nodeId).lean();
      const quizId = await writeQuiz(topic, track, mod.title, node, report);
      const assignmentId = await writeAssignment(topic, track, node, report, `${mod.code}.${topic.code}`, track.assets || track.code.toLowerCase());
      await TopicLibraryNode.updateOne({ _id: nodeId }, { $set: { quizId, assignmentId } });
    }
  }
  return report;
}
