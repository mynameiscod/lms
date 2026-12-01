import mongoose, { Types } from 'mongoose';
import Quiz from '../models/Quiz';
import Question from '../models/Question';
import Assignment, { AssignmentStatus, AssignmentType } from '../models/Assignment';
import QuizAttempt from '../models/QuizAttempt';
import TenantContentGrant from '../models/TenantContentGrant';
import { TopicLibraryNode, ITopicLibraryNode, TopicNodeKind } from '../models/TopicLibrary';

/**
 * The Topic Library — see models/TopicLibrary for the shape and the reasons.
 *
 * Three kinds of call:
 *   READ   tree / preview         anyone with use_topic_library, filtered by the super admin's grant
 *   USE    use / pull update      makes or refreshes the institute's OWN copy in its own tenant
 *   MANAGE nodes / attach         super admin only; masters are written into the library tenant
 *
 * Copying is DEEP. A quiz copy gets its own Question documents, linked both ways (quiz.questionIds
 * and question.quizId — the player reads one, the grader the other; see quizLinkageService). So an
 * institute can edit its copy freely, its marks and reports stay its own, and nothing it does can
 * reach the master or another institute.
 */

/**
 * The reserved tenant the masters live in. No Tenant document and no user has this id, so no
 * tenant-scoped query anywhere in the platform can return a master.
 */
export const LIBRARY_TENANT_ID = '000000000000000000000ca7';
const LIBRARY_TENANT_OID = new Types.ObjectId(LIBRARY_TENANT_ID);

export type LibraryKind = 'quiz' | 'assignment';
export class LibraryError extends Error { constructor(public status: number, message: string) { super(message); } }

const oid = (v: any) => (v instanceof Types.ObjectId ? v : new Types.ObjectId(String(v)));
const isId = (v: any) => !!v && mongoose.isValidObjectId(String(v));
const ONE_DAY = 24 * 60 * 60 * 1000;

// ─────────────────────────────────────────────────────────────────────────────
// Access: which courses an institute may see
// ─────────────────────────────────────────────────────────────────────────────

/** The super admin's choice for this institute: all published courses (default), none, or a list. */
export async function accessOf(tenantId: string): Promise<{ mode: 'all' | 'none' | 'pick'; trackIds: string[]; isDefault: boolean }> {
  const g: any = tenantId ? await TenantContentGrant.findOne({ tenantId, contentType: 'topic_library' }).lean() : null;
  if (!g) return { mode: 'all', trackIds: [], isDefault: true };
  const mode = g.mode === 'none' ? 'none' : g.mode === 'pick' ? 'pick' : 'all';
  return { mode, trackIds: (g.trackIds || []).map(String), isDefault: false };
}

export async function saveAccess(tenantId: string, input: { mode: string; trackIds?: string[] }, by: { id?: string; name?: string }) {
  const mode = String(input?.mode || '');
  if (!['all', 'none', 'pick'].includes(mode)) throw new LibraryError(400, 'Choose All, None, or specific courses.');
  if (mode === 'all') {
    await TenantContentGrant.deleteOne({ tenantId, contentType: 'topic_library' });
    return accessOf(tenantId);
  }
  const trackIds = (input.trackIds || []).filter(isId).map(oid);
  if (mode === 'pick' && !trackIds.length) throw new LibraryError(400, 'Pick at least one course, or choose None.');
  await TenantContentGrant.findOneAndUpdate(
    { tenantId, contentType: 'topic_library' },
    { $set: { mode, trackIds: mode === 'pick' ? trackIds : [], updatedBy: by.id, updatedByName: by.name } },
    { upsert: true, new: true },
  );
  return accessOf(tenantId);
}

/** The courses this viewer may open. A super admin sees every course, drafts included. */
async function visibleTracks(tenantId: string, isSuper: boolean): Promise<ITopicLibraryNode[]> {
  if (isSuper) return TopicLibraryNode.find({ kind: 'track' }).sort({ order: 1, title: 1 }).lean() as any;
  const access = await accessOf(tenantId);
  if (access.mode === 'none') return [];
  const q: any = { kind: 'track', status: 'published' };
  if (access.mode === 'pick') q._id = { $in: access.trackIds.map(oid) };
  return TopicLibraryNode.find(q).sort({ order: 1, title: 1 }).lean() as any;
}

async function assertTopicVisible(topic: any, tenantId: string, isSuper: boolean) {
  if (!topic || topic.kind !== 'topic') throw new LibraryError(404, 'Topic not found');
  if (isSuper) return;
  if (topic.status !== 'published') throw new LibraryError(404, 'Topic not found');
  const tracks = await visibleTracks(tenantId, false);
  if (!tracks.some((t) => String(t._id) === String(topic.trackId))) throw new LibraryError(404, 'Topic not found');
}

// ─────────────────────────────────────────────────────────────────────────────
// Read
// ─────────────────────────────────────────────────────────────────────────────

export async function tree(tenantId: string, isSuper: boolean) {
  const tracks = await visibleTracks(tenantId, isSuper);
  const trackIds = tracks.map((t) => t._id);
  const children = trackIds.length
    ? await TopicLibraryNode.find({ trackId: { $in: trackIds }, ...(isSuper ? {} : { $or: [{ kind: 'module' }, { kind: 'topic', status: 'published' }] }) })
      .sort({ order: 1, title: 1 }).lean() as any[]
    : [];
  const topics = children.filter((n) => n.kind === 'topic');
  const quizIds = topics.map((t) => t.quizId).filter(Boolean);
  const asgIds = topics.map((t) => t.assignmentId).filter(Boolean);

  const [masterQuizzes, masterAsgs, myQuizzes, myAsgs] = await Promise.all([
    quizIds.length ? Quiz.find({ _id: { $in: quizIds } }).select('title totalMarks totalTime questionIds library').lean() : [],
    asgIds.length ? Assignment.find({ _id: { $in: asgIds } }).select('title type difficulty totalPoints primaryTech testCases library').lean() : [],
    quizIds.length && tenantId ? Quiz.find({ tenantId, 'library.masterId': { $in: quizIds }, archivedAt: null }).select('title library updatedAt').sort({ createdAt: -1 }).lean() : [],
    asgIds.length && isId(tenantId) ? Assignment.find({ tenant: oid(tenantId), 'library.masterId': { $in: asgIds }, status: { $ne: AssignmentStatus.ARCHIVED } }).select('title library updatedAt').sort({ createdAt: -1 }).lean() : [],
  ]) as any[][];

  const byId = <T extends { _id: any }>(rows: T[]) => new Map(rows.map((r) => [String(r._id), r]));
  const mq = byId(masterQuizzes); const ma = byId(masterAsgs);
  // The newest copy wins when an institute made more than one.
  const firstBy = (rows: any[]) => { const m = new Map<string, any>(); for (const r of rows) { const k = String(r.library?.masterId); if (!m.has(k)) m.set(k, r); } return m; };
  const cq = firstBy(myQuizzes); const ca = firstBy(myAsgs);

  const topicView = (t: any) => {
    const q = t.quizId ? mq.get(String(t.quizId)) : null;
    const a = t.assignmentId ? ma.get(String(t.assignmentId)) : null;
    const myQ = t.quizId ? cq.get(String(t.quizId)) : null;
    const myA = t.assignmentId ? ca.get(String(t.assignmentId)) : null;
    return {
      _id: String(t._id), code: t.code, title: t.title, description: t.description, order: t.order, status: t.status,
      quiz: q ? { id: String(q._id), title: q.title, questions: (q.questionIds || []).length, marks: q.totalMarks, minutes: q.totalTime, version: q.library?.version || 1 } : null,
      assignment: a ? { id: String(a._id), title: a.title, type: a.type, difficulty: a.difficulty, points: a.totalPoints, tech: a.primaryTech, testCases: (a.testCases || []).length, version: a.library?.version || 1 } : null,
      myQuiz: myQ ? { id: String(myQ._id), title: myQ.title, version: myQ.library?.version || 1, updateAvailable: !!q && (q.library?.version || 1) > (myQ.library?.version || 1) } : null,
      myAssignment: myA ? { id: String(myA._id), title: myA.title, version: myA.library?.version || 1, updateAvailable: !!a && (a.library?.version || 1) > (myA.library?.version || 1) } : null,
    };
  };

  return {
    canManage: isSuper,
    tracks: tracks.map((tr) => {
      const mods = children.filter((n) => n.kind === 'module' && String(n.trackId) === String(tr._id));
      const tps = topics.filter((n) => String(n.trackId) === String(tr._id));
      const modules = mods.map((m) => ({
        _id: String(m._id), code: m.code, title: m.title, description: m.description, order: m.order,
        topics: tps.filter((t) => String(t.moduleId) === String(m._id)).map(topicView),
      }));
      return {
        _id: String(tr._id), code: tr.code, title: tr.title, description: tr.description, icon: tr.icon,
        audience: tr.audience || 'all', status: tr.status, order: tr.order,
        counts: { modules: mods.length, topics: tps.length, quizzes: tps.filter((t) => t.quizId).length, assignments: tps.filter((t) => t.assignmentId).length },
        modules,
      };
    }),
  };
}

/** The master itself, for the Preview screen — questions with answers, the assignment in full. */
export async function preview(topicId: string, kind: LibraryKind, tenantId: string, isSuper: boolean) {
  if (!isId(topicId)) throw new LibraryError(404, 'Topic not found');
  const topic: any = await TopicLibraryNode.findById(topicId).lean();
  await assertTopicVisible(topic, tenantId, isSuper);
  if (kind === 'quiz') {
    if (!topic.quizId) throw new LibraryError(404, 'This topic has no quiz yet');
    const quiz: any = await Quiz.findById(topic.quizId).lean();
    if (!quiz) throw new LibraryError(404, 'This topic has no quiz yet');
    const questions = await questionsOf(quiz);
    return { topic: { _id: String(topic._id), title: topic.title }, quiz, questions };
  }
  if (!topic.assignmentId) throw new LibraryError(404, 'This topic has no assignment yet');
  const assignment: any = await Assignment.findById(topic.assignmentId).lean();
  if (!assignment) throw new LibraryError(404, 'This topic has no assignment yet');
  return { topic: { _id: String(topic._id), title: topic.title }, assignment };
}

/** A quiz's questions in its own order: questionIds first, then any that only name the quiz. */
async function questionsOf(quiz: any): Promise<any[]> {
  const ids = (quiz.questionIds || []).filter(isId);
  const listed = ids.length ? await Question.find({ _id: { $in: ids } }).lean() as any[] : [];
  const pos = new Map<string, number>(ids.map((id: string, i: number) => [String(id), i] as [string, number]));
  listed.sort((a, b) => (pos.get(String(a._id)) ?? 0) - (pos.get(String(b._id)) ?? 0));
  const named = await Question.find({ quizId: String(quiz._id), _id: { $nin: listed.map((q) => q._id) } }).sort({ questionNo: 1 }).lean() as any[];
  return [...listed, ...named];
}

// ─────────────────────────────────────────────────────────────────────────────
// Deep copy
// ─────────────────────────────────────────────────────────────────────────────

/** Fields that belong to one institute or one moment, never carried into a copy. */
const QUIZ_SKIP = new Set(['_id', '__v', 'tenantId', 'createdBy', 'createdAt', 'updatedAt', 'library', 'questionIds',
  'courseId', 'subjectId', 'chapterId', 'topicId', 'unitCode', 'selectedBatches', 'selectedStudents', 'accessibleTo',
  'startDate', 'endDate', 'archivedAt', 'lastAssignedAt', 'isExternalQuiz', 'isAttempted', 'attemptCount',
  'lastAttemptMarks', 'lastAttemptPassed', 'warnings']);

const ASG_SKIP = new Set(['_id', '__v', 'tenant', 'createdBy', 'updatedBy', 'createdAt', 'updatedAt', 'library', 'stats',
  'course', 'subject', 'chapter', 'batch', 'unitCode', 'selectedBatches', 'selectedStudents', 'accessibleTo',
  'startDate', 'dueDate', 'lateSubmissionDeadline', 'lastAssignedAt', 'isExternalAssignment', 'poolExam',
  'isInBank', 'bankCategory', 'status']);

const QUESTION_SKIP = new Set(['_id', '__v', 'tenantId', 'createdBy', 'createdAt', 'updatedAt', 'quizId', 'questionNo',
  'usageCount', 'usedInQuizzes', 'duplicateOf']);

const pick = (doc: any, skip: Set<string>) => {
  const out: any = {};
  for (const [k, v] of Object.entries(doc || {})) if (!skip.has(k)) out[k] = v;
  return JSON.parse(JSON.stringify(out)); // plain data: no shared sub-document references between copies
};

/** Copies a quiz's questions into `tenantId`, numbered and linked to `quizId`. Returns the new ids in order. */
async function copyQuestions(source: any[], tenantId: string, quizId: Types.ObjectId, userId: string): Promise<string[]> {
  if (!source.length) return [];
  const docs = source.map((q, i) => ({
    ...pick(q, QUESTION_SKIP),
    _id: new Types.ObjectId(),
    tenantId, createdBy: userId,
    quizId: String(quizId), questionNo: i + 1,
    usageCount: 1, usedInQuizzes: [String(quizId)],
  }));
  await Question.insertMany(docs);
  return docs.map((d) => String(d._id));
}

const quizTotals = (questions: any[], src: any) => {
  const marks = questions.reduce((s, q) => s + (Number(q.marks) || 0), 0);
  return { totalQuestions: questions.length, questionCount: questions.length, totalMarks: marks || src.totalMarks || questions.length };
};

/**
 * A new quiz in `tenantId` from `src`, with its own questions.
 * Masters reach nobody (individual, no students). Copies are batch-wise with no batches yet: like
 * every quiz, a copy reaches students only when it is assigned (Assign to Batches).
 */
async function cloneQuiz(src: any, tenantId: string, userId: string, stamp: any, role: 'master' | 'copy') {
  const questions = await questionsOf(src);
  const _id = new Types.ObjectId();
  const questionIds = await copyQuestions(questions, tenantId, _id, userId);
  const now = new Date();
  const doc: any = {
    ...pick(src, QUIZ_SKIP),
    _id, tenantId, createdBy: userId,
    questionIds, ...quizTotals(questions, src),
    startDate: now, endDate: new Date(now.getTime() + 5 * 365 * ONE_DAY),
    startTime: src.startTime || '00:00', endTime: src.endTime || '23:59',
    accessibleTo: role === 'master' ? 'individual' : 'batch_wise',
    selectedBatches: [], selectedStudents: [],
    isActive: true, isExternalQuiz: false,
    library: stamp,
  };
  await Quiz.create(doc);
  return _id;
}

async function cloneAssignment(src: any, tenant: Types.ObjectId, userId: string, stamp: any) {
  if (src.type === AssignmentType.EXAM) throw new LibraryError(400, 'Pool exams draw from one institute’s question pools, so they cannot go into the Topic Library.');
  const _id = new Types.ObjectId();
  await Assignment.create({
    ...pick(src, ASG_SKIP),
    _id, tenant, createdBy: oid(userId),
    status: AssignmentStatus.PUBLISHED,
    accessibleTo: 'batch_wise', selectedBatches: [], selectedStudents: [],
    library: stamp,
  });
  return _id;
}

// ─────────────────────────────────────────────────────────────────────────────
// Use: the institute's own copy
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The institute's copy of a topic's quiz or assignment. Returns the one it already has unless
 * `fresh` asks for another (two batches on different settings, say).
 */
export async function useTopicItem(topicId: string, kind: LibraryKind, ctx: { tenantId: string; userId: string; isSuper: boolean; fresh?: boolean }) {
  if (!isId(topicId)) throw new LibraryError(404, 'Topic not found');
  if (!isId(ctx.tenantId)) throw new LibraryError(400, 'Open this from an institute.');
  if (ctx.tenantId === LIBRARY_TENANT_ID) throw new LibraryError(400, 'The library cannot copy into itself.');
  const topic: any = await TopicLibraryNode.findById(topicId).lean();
  await assertTopicVisible(topic, ctx.tenantId, ctx.isSuper);
  const track: any = await TopicLibraryNode.findById(topic.trackId).select('audience').lean();
  const masterId = kind === 'quiz' ? topic.quizId : topic.assignmentId;
  if (!masterId) throw new LibraryError(404, `This topic has no ${kind} yet.`);

  if (kind === 'quiz') {
    const master: any = await Quiz.findById(masterId).lean();
    if (!master) throw new LibraryError(404, 'This topic has no quiz yet.');
    if (!ctx.fresh) {
      const have: any = await Quiz.findOne({ tenantId: ctx.tenantId, 'library.masterId': master._id, archivedAt: null }).sort({ createdAt: -1 }).select('_id title').lean();
      if (have) return { id: String(have._id), title: have.title, created: false };
    }
    const stamp = { role: 'copy', nodeId: topic._id, masterId: master._id, version: master.library?.version || 1, copiedAt: new Date() };
    const id = await cloneQuiz({ ...master, audience: master.audience || track?.audience || 'lms' }, ctx.tenantId, ctx.userId, stamp, 'copy');
    return { id: String(id), title: master.title, created: true };
  }

  const master: any = await Assignment.findById(masterId).lean();
  if (!master) throw new LibraryError(404, 'This topic has no assignment yet.');
  if (!ctx.fresh) {
    const have: any = await Assignment.findOne({ tenant: oid(ctx.tenantId), 'library.masterId': master._id, status: { $ne: AssignmentStatus.ARCHIVED } }).sort({ createdAt: -1 }).select('_id title').lean();
    if (have) return { id: String(have._id), title: have.title, created: false };
  }
  const stamp = { role: 'copy', nodeId: topic._id, masterId: master._id, version: master.library?.version || 1, copiedAt: new Date() };
  const id = await cloneAssignment({ ...master, audience: master.audience || track?.audience || 'lms' }, oid(ctx.tenantId), ctx.userId, stamp);
  return { id: String(id), title: master.title, created: true };
}

/**
 * Brings an institute's copy up to the master's latest version. Its batches, schedule and audience
 * stay; the content (questions, test cases, brief, rubric) is replaced.
 *
 * Old questions that students already answered are kept, unlinked from the quiz, so past results
 * still show the question they answered.
 */
export async function pullUpdate(kind: LibraryKind, copyId: string, ctx: { tenantId: string; userId: string }) {
  if (!isId(copyId)) throw new LibraryError(404, 'Not found');
  if (kind === 'quiz') {
    const copy: any = await Quiz.findOne({ _id: copyId, tenantId: ctx.tenantId, 'library.role': 'copy' }).lean();
    if (!copy) throw new LibraryError(404, 'Quiz not found');
    const master: any = await Quiz.findById(copy.library.masterId).lean();
    if (!master) throw new LibraryError(410, 'The library no longer has this quiz.');
    const oldQuestions = await questionsOf(copy);
    const questions = await questionsOf(master);
    const questionIds = await copyQuestions(questions, ctx.tenantId, copy._id, ctx.userId);
    const attempted = await QuizAttempt.exists({ quizId: String(copy._id) });
    if (oldQuestions.length) {
      const oldIds = oldQuestions.map((q) => q._id);
      if (attempted) await Question.updateMany({ _id: { $in: oldIds }, tenantId: ctx.tenantId }, { $unset: { quizId: 1, questionNo: 1 }, $pull: { usedInQuizzes: String(copy._id) } });
      else await Question.deleteMany({ _id: { $in: oldIds }, tenantId: ctx.tenantId });
    }
    const content = pick(master, new Set([...QUIZ_SKIP, 'audience', 'startTime', 'endTime', 'isActive']));
    await Quiz.updateOne({ _id: copy._id }, { $set: {
      ...content, questionIds, ...quizTotals(questions, master),
      'library.version': master.library?.version || 1, 'library.copiedAt': new Date(),
    } });
    return { id: String(copy._id), version: master.library?.version || 1 };
  }
  const copy: any = await Assignment.findOne({ _id: copyId, tenant: oid(ctx.tenantId), 'library.role': 'copy' }).lean();
  if (!copy) throw new LibraryError(404, 'Assignment not found');
  const master: any = await Assignment.findById(copy.library.masterId).lean();
  if (!master) throw new LibraryError(410, 'The library no longer has this assignment.');
  const content = pick(master, new Set([...ASG_SKIP, 'audience']));
  await Assignment.updateOne({ _id: copy._id }, { $set: {
    ...content, updatedBy: oid(ctx.userId),
    'library.version': master.library?.version || 1, 'library.copiedAt': new Date(),
  } });
  return { id: String(copy._id), version: master.library?.version || 1 };
}

// ─────────────────────────────────────────────────────────────────────────────
// Manage (super admin)
// ─────────────────────────────────────────────────────────────────────────────

const slug = (s: string) => String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'ITEM';

async function uniqueCode(base: string): Promise<string> {
  let code = base; let n = 2;
  // eslint-disable-next-line no-await-in-loop
  while (await TopicLibraryNode.exists({ code })) code = `${base}_${n++}`;
  return code;
}

export async function createNode(input: any, userId: string) {
  const kind = String(input?.kind || '') as TopicNodeKind;
  if (!['track', 'module', 'topic'].includes(kind)) throw new LibraryError(400, 'Unknown kind');
  const title = String(input?.title || '').trim();
  if (!title) throw new LibraryError(400, 'Give it a name.');
  let trackId: Types.ObjectId | null = null; let moduleId: Types.ObjectId | null = null; let prefix = '';
  if (kind !== 'track') {
    const track: any = isId(input.trackId) ? await TopicLibraryNode.findOne({ _id: input.trackId, kind: 'track' }).lean() : null;
    if (!track) throw new LibraryError(400, 'Choose the course first.');
    trackId = track._id; prefix = track.code;
  }
  if (kind === 'topic') {
    const mod: any = isId(input.moduleId) ? await TopicLibraryNode.findOne({ _id: input.moduleId, kind: 'module', trackId }).lean() : null;
    if (!mod) throw new LibraryError(400, 'Choose the module first.');
    moduleId = mod._id; prefix = mod.code;
  }
  const siblings = await TopicLibraryNode.countDocuments({ kind, trackId, moduleId });
  const code = await uniqueCode(input.code ? slug(input.code) : [prefix, slug(title)].filter(Boolean).join('.'));
  const doc = await TopicLibraryNode.create({
    kind, code, title, description: String(input.description || '').slice(0, 2000),
    trackId, moduleId, order: Number.isFinite(Number(input.order)) ? Number(input.order) : siblings + 1,
    audience: ['lms', 'careerpilot', 'all'].includes(input.audience) ? input.audience : 'all',
    icon: String(input.icon || '').slice(0, 16),
    status: kind === 'module' ? 'published' : (input.status === 'published' ? 'published' : 'draft'),
    createdBy: userId, updatedBy: userId,
  });
  return doc.toObject();
}

export async function updateNode(id: string, input: any, userId: string) {
  if (!isId(id)) throw new LibraryError(404, 'Not found');
  const set: any = { updatedBy: userId };
  if (input.title !== undefined) { const t = String(input.title).trim(); if (!t) throw new LibraryError(400, 'Give it a name.'); set.title = t; }
  if (input.description !== undefined) set.description = String(input.description).slice(0, 2000);
  if (input.icon !== undefined) set.icon = String(input.icon).slice(0, 16);
  if (input.audience !== undefined && ['lms', 'careerpilot', 'all'].includes(input.audience)) set.audience = input.audience;
  if (input.status !== undefined && ['draft', 'published'].includes(input.status)) set.status = input.status;
  if (input.order !== undefined && Number.isFinite(Number(input.order))) set.order = Number(input.order);
  const doc = await TopicLibraryNode.findByIdAndUpdate(id, { $set: set }, { new: true }).lean();
  if (!doc) throw new LibraryError(404, 'Not found');
  return doc;
}

/** Up or down among its siblings. Renumbers the siblings 1..n so the order never has gaps or ties. */
export async function moveNode(id: string, direction: 'up' | 'down') {
  const node: any = isId(id) ? await TopicLibraryNode.findById(id).lean() : null;
  if (!node) throw new LibraryError(404, 'Not found');
  const sibs: any[] = await TopicLibraryNode.find({ kind: node.kind, trackId: node.trackId || null, moduleId: node.moduleId || null }).sort({ order: 1, title: 1 }).lean();
  const i = sibs.findIndex((s) => String(s._id) === String(node._id));
  const j = direction === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= sibs.length) return { moved: false };
  [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
  await TopicLibraryNode.bulkWrite(sibs.map((s, k) => ({ updateOne: { filter: { _id: s._id }, update: { $set: { order: k + 1 } } } })));
  return { moved: true };
}

async function deleteMaster(kind: LibraryKind, id: any) {
  if (!id) return;
  if (kind === 'quiz') {
    await Question.deleteMany({ tenantId: LIBRARY_TENANT_ID, quizId: String(id) });
    await Quiz.deleteOne({ _id: id, tenantId: LIBRARY_TENANT_ID });
  } else {
    await Assignment.deleteOne({ _id: id, tenant: LIBRARY_TENANT_OID });
  }
}

/**
 * Removes a node and everything under it, masters included. Institutes keep their copies — they are
 * their own — and those simply stop showing "update available".
 */
export async function deleteNode(id: string) {
  const node: any = isId(id) ? await TopicLibraryNode.findById(id).lean() : null;
  if (!node) throw new LibraryError(404, 'Not found');
  const q: any = node.kind === 'track' ? { $or: [{ _id: node._id }, { trackId: node._id }] }
    : node.kind === 'module' ? { $or: [{ _id: node._id }, { moduleId: node._id }] } : { _id: node._id };
  const all: any[] = await TopicLibraryNode.find(q).lean();
  for (const t of all.filter((n) => n.kind === 'topic')) {
    // eslint-disable-next-line no-await-in-loop
    await deleteMaster('quiz', t.quizId); await deleteMaster('assignment', t.assignmentId);
  }
  await TopicLibraryNode.deleteMany({ _id: { $in: all.map((n) => n._id) } });
  return { deleted: all.length };
}

/**
 * Makes `sourceId` (a quiz or assignment in the super admin's own institute) the topic's master.
 * A topic that already has one keeps the SAME master id and its version goes up, so every
 * institute's copy shows "update available".
 */
export async function attachMaster(topicId: string, kind: LibraryKind, sourceId: string, ctx: { tenantId: string; userId: string }) {
  const topic: any = isId(topicId) ? await TopicLibraryNode.findOne({ _id: topicId, kind: 'topic' }).lean() : null;
  if (!topic) throw new LibraryError(404, 'Topic not found');
  if (!isId(sourceId)) throw new LibraryError(400, `Choose the ${kind}.`);
  const field = kind === 'quiz' ? 'quizId' : 'assignmentId';
  const existingId = topic[field];

  if (kind === 'quiz') {
    const src: any = await Quiz.findOne({ _id: sourceId, tenantId: ctx.tenantId }).lean();
    if (!src) throw new LibraryError(404, 'Quiz not found in your institute.');
    const questions = await questionsOf(src);
    if (!questions.length) throw new LibraryError(400, 'That quiz has no questions yet.');
    const existing: any = existingId ? await Quiz.findById(existingId).lean() : null;
    if (existing) {
      const version = (existing.library?.version || 1) + 1;
      await Question.deleteMany({ tenantId: LIBRARY_TENANT_ID, quizId: String(existing._id) });
      const questionIds = await copyQuestions(questions, LIBRARY_TENANT_ID, existing._id, ctx.userId);
      await Quiz.updateOne({ _id: existing._id }, { $set: {
        ...pick(src, QUIZ_SKIP), questionIds, ...quizTotals(questions, src),
        library: { role: 'master', nodeId: topic._id, masterId: null, version, copiedAt: new Date() },
      } });
      return { id: String(existing._id), version };
    }
    const id = await cloneQuiz(src, LIBRARY_TENANT_ID, ctx.userId, { role: 'master', nodeId: topic._id, masterId: null, version: 1, copiedAt: new Date() }, 'master');
    await TopicLibraryNode.updateOne({ _id: topic._id }, { $set: { quizId: id, updatedBy: ctx.userId } });
    return { id: String(id), version: 1 };
  }

  const src: any = await Assignment.findOne({ _id: sourceId, tenant: oid(ctx.tenantId) }).lean();
  if (!src) throw new LibraryError(404, 'Assignment not found in your institute.');
  if (src.type === AssignmentType.EXAM) throw new LibraryError(400, 'Pool exams draw from one institute’s question pools, so they cannot go into the Topic Library.');
  const existing: any = existingId ? await Assignment.findById(existingId).lean() : null;
  if (existing) {
    const version = (existing.library?.version || 1) + 1;
    await Assignment.updateOne({ _id: existing._id }, { $set: {
      ...pick(src, ASG_SKIP), status: AssignmentStatus.PUBLISHED,
      library: { role: 'master', nodeId: topic._id, masterId: null, version, copiedAt: new Date() },
    } });
    return { id: String(existing._id), version };
  }
  const id = await cloneAssignment(src, LIBRARY_TENANT_OID, ctx.userId, { role: 'master', nodeId: topic._id, masterId: null, version: 1, copiedAt: new Date() });
  await TopicLibraryNode.updateOne({ _id: topic._id }, { $set: { assignmentId: id, updatedBy: ctx.userId } });
  return { id: String(id), version: 1 };
}

export async function detachMaster(topicId: string, kind: LibraryKind) {
  const topic: any = isId(topicId) ? await TopicLibraryNode.findOne({ _id: topicId, kind: 'topic' }).lean() : null;
  if (!topic) throw new LibraryError(404, 'Topic not found');
  const field = kind === 'quiz' ? 'quizId' : 'assignmentId';
  await deleteMaster(kind, topic[field]);
  await TopicLibraryNode.updateOne({ _id: topic._id }, { $set: { [field]: null } });
  return { removed: true };
}

/** The super admin's own quizzes / assignments, for "Add from my quizzes". */
export async function sourceOptions(kind: LibraryKind, tenantId: string, q: string) {
  const re = q ? new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
  if (kind === 'quiz') {
    const rows: any[] = await Quiz.find({ tenantId, archivedAt: null, ...(re ? { title: re } : {}) })
      .select('title questionIds totalMarks library updatedAt').sort({ updatedAt: -1 }).limit(60).lean();
    return rows.map((r) => ({ id: String(r._id), title: r.title, detail: `${(r.questionIds || []).length} questions · ${r.totalMarks || 0} marks`, fromLibrary: r.library?.role === 'copy' }));
  }
  if (!isId(tenantId)) return [];
  const rows: any[] = await Assignment.find({ tenant: oid(tenantId), type: { $ne: AssignmentType.EXAM }, status: { $ne: AssignmentStatus.ARCHIVED }, ...(re ? { title: re } : {}) })
    .select('title type totalPoints difficulty library updatedAt').sort({ updatedAt: -1 }).limit(60).lean();
  return rows.map((r) => ({ id: String(r._id), title: r.title, detail: `${r.type} · ${r.difficulty} · ${r.totalPoints} points`, fromLibrary: r.library?.role === 'copy' }));
}
