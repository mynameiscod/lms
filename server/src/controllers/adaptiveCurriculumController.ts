/**
 * The adaptive plan, over HTTP.
 *
 * OWNERSHIP IS CHECKED, NOT ASSUMED. A student may read their own plan and nobody else's; every
 * other read requires a staff permission. The plan contains a per-skill diagnosis of somebody's
 * weaknesses, which is exactly the kind of thing that must not be reachable by changing an id in
 * a URL.
 *
 * THIN BY DESIGN. Every decision lives in a service; these handlers resolve identity, check
 * permission, call one function and shape a response. Adaptive logic inside a controller is the
 * thing the brief explicitly asks to avoid, and the reason is that it becomes unreachable from
 * every other entry point the moment a second one exists.
 */

import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { generateAssignment, getActiveAssignment, assessReplanNeed } from '../services/studentCurriculumAssignmentService';
import { replanOnRequest, planHistory } from '../services/curriculumReplanningService';
import { contentGapReport } from '../services/adaptiveContentResolver';
import { resolveDirection, describeDirection } from '../services/careerDirectionService';
import { CAREER_DIRECTIONS } from '../data/careerDirectionPolicy';
import { STATE_ORDER } from '../data/adaptiveCurriculumPolicy';
import LearningCurriculum from '../models/LearningCurriculum';
import LearningContentLibrary from '../models/LearningContentLibrary';
import StudentCurriculumAssignment from '../models/StudentCurriculumAssignment';
import User from '../models/User';
import { permissionsOf } from '../middleware/roleGuard';

const tenantOf = (req: Request): string => String((req as any).tenantId || (req as any).user?.tenantId || '');
const userIdOf = (req: Request): string => String((req as any).user?.id || (req as any).user?._id || '');

/**
 * May this caller see this student's plan?
 *
 * A student sees their own. Anyone else needs an explicit permission — and "is staff" is not
 * enough on its own, because a skill-by-skill weakness profile is more sensitive than the
 * enrollment record beside it.
 */
async function mayViewStudent(req: Request, studentId: string): Promise<boolean> {
  if (userIdOf(req) === String(studentId)) return true;
  // Read from the person's role (req.user carries no permissions), with keys the Roles screen offers.
  // Until 2026-12-09 this checked three keys that did not exist, so no staff member could ever see a plan.
  const user = (req as any).user;
  if (!user) return false;
  const perms = await permissionsOf(user);
  return perms.includes('view_student_skill_profile') || perms.includes('manage_learning_plans');
}

const fail = (res: Response, code: number, message: string) =>
  res.status(code).json({ success: false, message });

/** GET /adaptive/directions — the picker's options. Public to any signed-in user. */
export const listDirections = async (_req: Request, res: Response) => {
  res.json({
    success: true,
    directions: CAREER_DIRECTIONS.map(d => ({
      key: d.key, name: d.name, blurb: d.blurb, displayOrder: d.displayOrder,
    })),
  });
};

/** GET /adaptive/students/:studentId/direction — what we currently believe, and why. */
export const getDirection = async (req: Request, res: Response) => {
  try {
    const tenantId = tenantOf(req);
    const studentId = String(req.params.studentId);
    if (!(await mayViewStudent(req, studentId))) return fail(res, 403, 'Not your plan.');

    const user = await User.findOne({ _id: studentId, tenantId }).select('passport').lean() as any;
    if (!user) return fail(res, 404, 'Student not found.');

    const resolved = resolveDirection({
      selectedDirection: user.passport?.selectedDirection,
      primaryRole: user.passport?.primaryRole,
      preferredTechnologies: user.passport?.preferredTechnologies,
    });

    res.json({
      success: true,
      direction: resolved.direction ? { key: resolved.direction.key, name: resolved.direction.name } : null,
      status: resolved.status,
      explorationDirections: resolved.explorationDirections,
      basis: resolved.basis,
      message: describeDirection(resolved),
    });
  } catch (e: any) {
    console.error('[adaptive] getDirection:', e);
    res.status(500).json({ success: false, message: 'Could not read that direction.' });
  }
};

/** GET /adaptive/students/:studentId/plan/:curriculumId — the active plan. */
export const getPlan = async (req: Request, res: Response) => {
  try {
    const tenantId = tenantOf(req);
    const studentId = String(req.params.studentId);
    if (!(await mayViewStudent(req, studentId))) return fail(res, 403, 'Not your plan.');

    const assignment = await getActiveAssignment(tenantId, studentId, String(req.params.curriculumId)) as any;
    if (!assignment) {
      // Not an error: a student who has not been planned yet is a normal state, and the client
      // needs to tell the difference between that and a failure.
      return res.json({ success: true, plan: null, hasPlan: false });
    }
    res.json({ success: true, hasPlan: true, plan: shapePlan(assignment) });
  } catch (e: any) {
    console.error('[adaptive] getPlan:', e);
    res.status(500).json({ success: false, message: 'Could not load that plan.' });
  }
};

/**
 * POST /adaptive/students/:studentId/plan/:curriculumId/generate
 *
 * Explicit, never implicit. Reading a plan does not create one.
 */
export const generatePlan = async (req: Request, res: Response) => {
  try {
    const tenantId = tenantOf(req);
    const studentId = String(req.params.studentId);
    if (!(await mayViewStudent(req, studentId))) return fail(res, 403, 'Not your plan.');

    const result = await generateAssignment({
      tenantId, studentId,
      curriculumId: String(req.params.curriculumId),
      replan: !!req.body?.replan,
      trigger: req.body?.replan ? 'MENTOR_OVERRIDE' : 'DIAGNOSTIC_COMPLETED',
    });

    if (result.refused) return fail(res, 409, refusalMessage(result.refused));

    res.json({
      success: true,
      created: result.created,
      plan: result.assignment ? shapePlan(result.assignment) : null,
      // Surfaced rather than logged: a plan with unteachable skills is a content to-do, and
      // hiding it makes the gap somebody else's surprise.
      contentGaps: result.contentGaps,
    });
  } catch (e: any) {
    console.error('[adaptive] generatePlan:', e);
    res.status(500).json({ success: false, message: 'Could not build that plan.' });
  }
};

/** POST /adaptive/students/:studentId/plan/:curriculumId/replan — the student asked. */
export const replanPlan = async (req: Request, res: Response) => {
  try {
    const tenantId = tenantOf(req);
    const studentId = String(req.params.studentId);
    if (!(await mayViewStudent(req, studentId))) return fail(res, 403, 'Not your plan.');

    const outcome = await replanOnRequest({
      tenantId, studentId, curriculumId: String(req.params.curriculumId),
    });
    res.json({ success: true, ...outcome });
  } catch (e: any) {
    console.error('[adaptive] replanPlan:', e);
    res.status(500).json({ success: false, message: 'Could not rebuild that plan.' });
  }
};

/** GET /adaptive/students/:studentId/plan/:curriculumId/replan-check — should they? */
export const checkReplan = async (req: Request, res: Response) => {
  try {
    const tenantId = tenantOf(req);
    const studentId = String(req.params.studentId);
    if (!(await mayViewStudent(req, studentId))) return fail(res, 403, 'Not your plan.');

    const need = await assessReplanNeed(tenantId, studentId, String(req.params.curriculumId));
    res.json({ success: true, ...need });
  } catch (e: any) {
    console.error('[adaptive] checkReplan:', e);
    res.status(500).json({ success: false, message: 'Could not check that plan.' });
  }
};

/** GET /adaptive/students/:studentId/plan/:curriculumId/history — support and audit. */
export const getHistory = async (req: Request, res: Response) => {
  try {
    const studentId = String(req.params.studentId);
    if (!(await mayViewStudent(req, studentId))) return fail(res, 403, 'Not your plan.');
    const rows = await planHistory(tenantOf(req), studentId, String(req.params.curriculumId));
    res.json({ success: true, versions: rows });
  } catch (e: any) {
    console.error('[adaptive] getHistory:', e);
    res.status(500).json({ success: false, message: 'Could not load that history.' });
  }
};

/**
 * GET /adaptive/curricula/:curriculumId/content-gaps — staff only.
 *
 * The authoring to-do list: which skills this curriculum claims to teach and the library cannot.
 */
export const getContentGaps = async (req: Request, res: Response) => {
  try {
    const perms: string[] = (req as any).user ? await permissionsOf((req as any).user) : [];
    if (!perms.includes('manage_learning_plans') && !perms.includes('manage_passport')) {
      return fail(res, 403, 'You do not have permission to view content coverage.');
    }
    const tenantId = tenantOf(req);
    const curriculum = await LearningCurriculum.findOne({ _id: req.params.curriculumId, tenantId })
      .select('title topics').lean() as any;
    if (!curriculum) return fail(res, 404, 'Curriculum not found.');

    const skillKeys = (curriculum.topics || []).flatMap((t: any) => t.skillKeys || []);
    const report = await contentGapReport(tenantId, skillKeys);

    res.json({
      success: true,
      curriculum: curriculum.title,
      totalTopics: (curriculum.topics || []).length,
      mappedTopics: (curriculum.topics || []).filter((t: any) => (t.skillKeys || []).length).length,
      ...report,
    });
  } catch (e: any) {
    console.error('[adaptive] getContentGaps:', e);
    res.status(500).json({ success: false, message: 'Could not build that report.' });
  }
};


/**
 * GET /adaptive/content/:contentId — open one piece of assigned material.
 *
 * WHY THE PLAN SERVES ITS OWN CONTENT. The member material viewer reads a different model
 * entirely, so a LearningContentLibrary id handed to it resolves to nothing. Rather than
 * teach that screen a second shape, the plan returns what it assigned — it already knows
 * which rows it chose and why.
 *
 * PUBLISHED ONLY, AND NO ANSWERS GIVEN AWAY. Correct options are stripped: this endpoint is
 * how a student opens practice, and returning the key alongside the questions would make the
 * practice pointless for anybody who opened the network tab.
 */
export const getAssignedContent = async (req: Request, res: Response) => {
  try {
    const tenantId = tenantOf(req);
    const row = await LearningContentLibrary.findOne({
      _id: req.params.contentId, tenantId, isPublished: true,
    }).lean() as any;
    if (!row) return fail(res, 404, 'That material is not available.');

    res.json({
      success: true,
      content: {
        id: String(row._id),
        title: row.title,
        description: row.description,
        type: row.type,
        depth: row.learningDepth || null,
        estimatedMinutes: row.estimatedDuration || 0,
        skillKeys: row.skillKeys || [],
        notesContent: row.notesContent || null,
        videoUrl: row.videoUrl || null,
        // Questions without their answers. Grading happens server-side or not at all.
        practiceQuestions: (row.practiceQuestions || []).map((q: any) => ({
          title: q.title,
          description: q.description,
          difficulty: q.difficulty,
          marks: q.marks,
          options: (q.options || []).map((o: any) => ({ text: o.text })),
        })),
      },
    });
  } catch (e: any) {
    console.error('[adaptive] getAssignedContent:', e);
    res.status(500).json({ success: false, message: 'Could not open that material.' });
  }
};

/* ------------------------------------------------------------------ *
 * Shaping
 * ------------------------------------------------------------------ */

/**
 * What the client receives.
 *
 * Topics are sorted for reading rather than returned in storage order, and every one carries its
 * reasonText — the answer to "why am I seeing this?" travels with the thing being explained
 * rather than requiring a second call, so no screen can render the plan without it.
 */
function shapePlan(a: any) {
  return {
    id: String(a._id),
    version: a.version,
    stage: a.stage,
    academicYear: a.academicYear,
    direction: a.selectedDirection || null,
    directionStatus: a.directionStatus,
    explorationDirections: a.explorationDirections || [],
    availability: a.availability,
    estimatedWeeks: a.estimatedWeeks,
    totalAssignedMinutes: a.totalAssignedMinutes,
    generatedAt: a.generatedAt,
    lastReplannedAt: a.lastReplannedAt || null,
    summary: summarize(a),
    modules: (a.moduleAssignments || []).map((m: any) => ({
      moduleCode: m.moduleCode,
      moduleName: m.moduleName,
      topics: [...(m.topicAssignments || [])]
        .sort((x: any, y: any) => (STATE_ORDER[x.state] ?? 99) - (STATE_ORDER[y.state] ?? 99)
          || String(x.title).localeCompare(String(y.title)))
        .map((t: any) => ({
          topicId: t.topicId,
          topicCode: t.topicCode,
          title: t.title,
          skillKeys: t.skillKeys,
          state: t.state,
          depth: t.contentDepth,
          practiceCount: t.practiceCount,
          contentIds: (t.assignedContentIds || []).map((id: any) => String(id)),
          mandatory: t.mandatory,
          locked: t.locked,
          lockedBy: t.lockedBy || null,
          why: t.reasonText,
          reason: t.reason,
          score: t.scoreAtAssignment ?? null,
        })),
    })),
  };
}

function summarize(a: any) {
  const counts: Record<string, number> = {};
  for (const m of a.moduleAssignments || []) {
    for (const t of m.topicAssignments || []) counts[t.state] = (counts[t.state] || 0) + 1;
  }
  return counts;
}

const refusalMessage = (code: string): string => {
  switch (code) {
    case 'CURRICULUM_NOT_FOUND': return 'That curriculum no longer exists.';
    default: return 'That plan could not be built.';
  }
};

/**
 * GET /adaptive/students/:studentId/topic/:topicCode — one topic, ready to teach.
 *
 * THE DESTINATION A LEARNING MISSION POINTS AT. A mission used to name a skill, and a skill is
 * not a thing that renders — so the card either linked to an assessment or reported that no
 * resource was configured. It now names a topic, and this returns what that topic holds for THIS
 * student: the video, the notes and the practice, already chosen at the depth their Skill DNA
 * earned, in the order a lesson is delivered.
 *
 * IT READS THE PLAN RATHER THAN RESOLVING AGAIN. The three items were chosen when the plan was
 * generated and are stored on the topic. Re-resolving here would let the page disagree with the
 * plan it came from — a student could be shown different material from the one their week was
 * built around, and nothing would report the difference.
 *
 * ANSWER KEYS NEVER LEAVE THE SERVER, the same way getAssignedContent handles it: options come
 * back as text and `isCorrect` stays behind.
 */
export const getTopic = async (req: Request, res: Response) => {
  try {
    const tenantId = tenantOf(req);
    const studentId = String(req.params.studentId);
    const topicCode = String(req.params.topicCode);
    if (!(await mayViewStudent(req, studentId))) return fail(res, 403, 'Not allowed.');

    const assignment = await StudentCurriculumAssignment.findOne({
      tenantId, studentId: new mongoose.Types.ObjectId(studentId), status: 'ACTIVE',
    }).lean() as any;
    if (!assignment) return fail(res, 404, 'You do not have a learning plan yet.');

    const modules = (assignment.moduleAssignments || []) as any[];
    let topic: any = null;
    let moduleOf: any = null;
    for (const m of modules) {
      const hit = (m.topicAssignments || []).find((t: any) => String(t.topicCode) === topicCode);
      if (hit) { topic = hit; moduleOf = m; break; }
    }
    if (!topic) return fail(res, 404, 'That topic is not in your plan.');

    const ids = (topic.assignedContentIds || []).map((id: any) => String(id));
    const rows = ids.length
      ? await LearningContentLibrary.find({
        _id: { $in: ids }, tenantId, isPublished: true,
      }).lean() as any[]
      : [];

    /**
     * Delivery order, not storage order.
     *
     * A lesson is watched, then read, then practised. The resolver returns items in that order
     * already, but the database does not promise to hand back an $in query in the order it was
     * given — so the order is restated here rather than assumed.
     */
    const RANK: Record<string, number> = {
      video: 0, notes: 1, interactive_lesson: 2, tech_qa: 3, practice_coding: 4, practice_theory: 5,
    };
    const items = rows
      .sort((a, b) => (RANK[a.type] ?? 9) - (RANK[b.type] ?? 9))
      .map(r => ({
        id: String(r._id),
        type: r.type,
        title: r.title,
        description: r.description || '',
        depth: r.learningDepth || null,
        estimatedMinutes: r.estimatedDuration || 0,
        /** True while this is still scaffolding rather than a lesson. Shown, never hidden. */
        placeholder: (r.topicTags || []).includes('placeholder'),
        notesContent: r.type === 'notes' ? (r.notesContent || null) : null,
        videoUrl: r.type === 'video' ? (r.videoUrl || null) : null,
        videoSource: r.type === 'video' ? (r.videoSource || null) : null,
        practiceQuestions: (r.practiceQuestions || []).map((q: any) => ({
          type: q.type,
          title: q.title,
          description: q.description,
          difficulty: q.difficulty,
          marks: q.marks,
          options: (q.options || []).map((o: any) => ({ text: o.text })),
        })),
      }));

    res.json({
      success: true,
      topic: {
        topicCode: topic.topicCode,
        title: topic.title,
        moduleCode: moduleOf?.moduleCode || null,
        moduleName: moduleOf?.moduleName || null,
        state: topic.state,
        // Why this topic is here at all, in the words already frozen onto the plan.
        reason: topic.reason,
        reasonText: topic.reasonText || '',
        depth: topic.contentDepth,
        mandatory: topic.mandatory !== false,
        locked: !!topic.locked,
        lockedBy: topic.lockedBy || null,
        skillKeys: topic.skillKeys || [],
      },
      items,
      /** What the plan asked for against what the library could supply. */
      coverage: {
        wanted: ['video', 'notes', 'practice'],
        missing: ['video', 'notes', 'practice'].filter(want => !items.some(i =>
          (want === 'practice' ? i.type.startsWith('practice') : i.type === want))),
        placeholders: items.filter(i => i.placeholder).length,
        /**
         * The plan points at material that no longer resolves.
         *
         * Not the same thing as an empty topic, and telling a student "nothing is written yet"
         * when the truth is "your plan is older than the library" sends them to complain about
         * missing content that exists. It happens when rows are retired after a plan was built —
         * which is exactly what the move to per-topic content did to every plan made before it.
         */
        stale: ids.length > 0 && items.length === 0,
        assignedButUnavailable: Math.max(0, ids.length - items.length),
      },
    });
  } catch (e: any) {
    console.error('[adaptive] getTopic:', e);
    res.status(500).json({ success: false, message: 'Could not open that topic.' });
  }
};
