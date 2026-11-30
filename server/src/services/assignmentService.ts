import { isWebStack, cleanFiles, requirementProblem } from './webAssignment/webChecks';
import { normalizeHex } from './webAssignment/markup';
import { cleanSecurity } from './assignmentSecurity';
import Assignment, { 
  IAssignment, 
  AssignmentType, 
  AssignmentStatus, 
  DifficultyLevel,
  ProgrammingLanguage,
  IAssignmentSettings,
} from '../models/Assignment';
import Submission, { SubmissionStatus } from '../models/Submission';
import PoolExamAttempt from '../models/PoolExamAttempt';
import User from '../models/User';
import Chapter from '../models/Chapter';
import { EmailService } from './emailService';
import { createNotifications } from '../notifications/notificationService';
import { studentSchedulesMap, policyFromRow } from './assessmentDeliveryService';
import AssessmentSchedule from '../models/AssessmentSchedule';
import { notifyAssigned } from './assessmentAssignNotify';
import { computeStatus, DEFAULT_POLICY } from './deadlinePolicyService';
import { Types } from 'mongoose';
import { audienceFilterFor, audienceIncludes, isContentAudience, ContentAudience } from './learnerAudience';
import { checkPoolExam, examTotalMarks, normalizePoolExam } from './poolExamService';

const emailService = new EmailService();

interface CreateAssignmentInput {
  tenant: Types.ObjectId;
  createdBy: Types.ObjectId;
  title: string;
  description?: string;
  instructions?: string;
  type: AssignmentType;
  difficulty?: DifficultyLevel;
  topics?: string[];
  tags?: string[];
  totalPoints?: number;
  passingPoints?: number;
  startDate?: Date;
  dueDate?: Date;
  lateSubmissionDeadline?: Date;
  lateSubmissionPenalty?: number;
  course?: Types.ObjectId;
  subject?: Types.ObjectId;
  chapter?: Types.ObjectId;
  batch?: Types.ObjectId;
  accessibleTo?: 'everyone' | 'batch_wise' | 'individual';
  audience?: ContentAudience;
  selectedBatches?: string[];
  selectedStudents?: string[];
  allowedLanguages?: ProgrammingLanguage[];
  testCases?: any[];
  starterCode?: any[];
  timeLimit?: number;
  memoryLimit?: number;
  mcqQuestions?: any[];
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  rubric?: any[];
  maxFileSize?: number;
  allowedFileTypes?: string[];
  maxFiles?: number;
  maxAttempts?: number;
  settings?: Partial<IAssignmentSettings>;
  showTestCaseResults?: boolean;
  showExpectedOutput?: boolean;
  enableHints?: boolean;
  hints?: string[];
  isInBank?: boolean;
  bankCategory?: string;
}

interface UpdateAssignmentInput extends Partial<CreateAssignmentInput> {
  updatedBy: Types.ObjectId;
  status?: AssignmentStatus;
}

interface ListAssignmentsFilter {
  tenant: Types.ObjectId;
  status?: AssignmentStatus | AssignmentStatus[];
  type?: AssignmentType;
  difficulty?: DifficultyLevel;
  course?: Types.ObjectId;
  subject?: Types.ObjectId;
  chapter?: Types.ObjectId;
  batch?: Types.ObjectId;
  createdBy?: Types.ObjectId | string;
  language?: string;
  primaryTech?: string;
  audience?: string;
  isInBank?: boolean;
  bankCategory?: string;
  search?: string;
  topics?: string[];
}

interface PaginationOptions {
  page: number;
  limit: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

/**
 * A pool exam's settings, cleaned, and its total marks worked out from its sections — the form's
 * Total Points box does not apply to an exam, whose total is whatever its sections add up to.
 */
function examFields(input: { type?: AssignmentType; poolExam?: any }) {
  if (input.type !== AssignmentType.EXAM || input.poolExam === undefined) return {};
  const poolExam = normalizePoolExam(input.poolExam);
  return { poolExam, totalPoints: examTotalMarks(poolExam.sections), maxAttempts: poolExam.maxAttempts };
}

/**
 * A web assignment's brief, made safe to store: a known stack, only that stack's files, colours as
 * #rrggbb, numbers in range, and a checklist whose every check can actually run. A broken check is
 * refused here, where the author can fix it, rather than failing every student later.
 */
export function webFields(input: { type?: AssignmentType; web?: any }) {
  if (input.type !== AssignmentType.WEB || input.web === undefined || input.web === null) return {};
  const w = input.web || {};
  const stack = isWebStack(w.stack) ? w.stack : 'html_css';
  const str = (v: any, max = 500) => String(v ?? '').trim().slice(0, max);
  const list = (v: any) => (Array.isArray(v) ? v : []);
  const assetsOf = (v: any) => list(v).filter((a: any) => a && str(a.url, 2000))
    .slice(0, 30).map((a: any) => ({ url: str(a.url, 2000), name: str(a.name, 120), note: str(a.note, 300) || undefined }));
  const requirements = list(w.requirements).slice(0, 60).map((r: any, i: number) => ({
    id: str(r?.id, 40) || `r${i + 1}`,
    text: str(r?.text, 300),
    kind: r?.kind,
    selector: str(r?.selector, 300) || undefined,
    value: str(r?.value, 2000) || undefined,
    min: r?.min !== undefined && r?.min !== null && r?.min !== '' ? Math.max(1, Math.floor(Number(r.min) || 1)) : undefined,
    points: Math.max(0, Math.min(100, Number(r?.points ?? 1) || 0)),
  }));
  const problem = requirementProblem(requirements as any);
  if (problem) throw Object.assign(new Error(problem), { status: 400 });
  const colors = list(w.colors).slice(0, 20).map((c: any) => ({ name: str(c?.name, 60), hex: normalizeHex(str(c?.hex, 20)) || '' }));
  const badColor = colors.find(c => !c.hex);
  if (badColor) throw Object.assign(new Error(`Colour "${badColor.name || '?'}" needs a colour code like #1a2b3c`), { status: 400 });
  return {
    web: {
      stack,
      files: cleanFiles(stack, w.files),
      brief: str(w.brief, 20000),
      referenceImages: assetsOf(w.referenceImages),
      assets: assetsOf(w.assets),
      colors,
      fonts: list(w.fonts).filter((f: any) => str(f?.family, 80)).slice(0, 6)
        .map((f: any) => ({ family: str(f.family, 80), weights: str(f.weights, 60).replace(/[^0-9;,\s]/g, '').replace(/[,\s]+/g, ';') || '400;700' })),
      requirements,
      autoWeight: Math.max(0, Math.min(100, Math.round(Number(w.autoWeight ?? 50)))),
      aiFeedback: w.aiFeedback !== false,
    },
  };
}

async function examAttemptAsSubmission(assignment: IAssignment, studentId: Types.ObjectId) {
  const a = await PoolExamAttempt.findOne({ assignment: assignment._id, student: studentId }).sort({ attemptNumber: -1 }).lean() as any;
  if (!a) return null;
  const visible = !!(assignment.poolExam?.showResultsImmediately || assignment.poolExam?.resultsReleasedAt);
  return {
    status: a.status === 'graded' && !visible ? SubmissionStatus.SUBMITTED : a.status,
    attemptNumber: a.attemptNumber, submittedAt: a.submittedAt,
    finalScore: visible ? a.score : undefined, percentage: visible ? a.percentage : undefined,
  };
}

/**
 * An assignment is reusable content: publishing puts it in the bank, and it reaches students only
 * once it is given to them — a batch, chosen students, or Assign to Batches. "everyone" is never
 * stored for one; it reads as batch-wise with no batches yet (nobody). An external assignment is
 * reached through its link and keeps what it was given.
 */
function deliveryFields(accessibleTo: string | undefined, isExternal: boolean | undefined) {
  return accessibleTo === 'everyone' && !isExternal ? { accessibleTo: 'batch_wise' as const } : {};
}

const nonNegative = (v: unknown, max = Number.MAX_SAFE_INTEGER): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0;
};

/**
 * The form's settings, kept as the form sent them, and mirrored to the fields grading reads:
 * the attempt limit (0 = unlimited) and the shuffles. A late penalty applies only when late
 * submission is allowed. Missing settings change nothing, so old assignments keep what they had.
 */
function settingsFields(input: { settings?: any }) {
  const s = input.settings;
  if (!s || typeof s !== 'object') return {};
  const settings = {
    timeLimitMinutes: nonNegative(s.timeLimitMinutes),
    maxAttempts: nonNegative(s.maxAttempts),
    shuffleQuestions: !!s.shuffleQuestions,
    shuffleOptions: !!s.shuffleOptions,
    showCorrectAnswers: !!s.showCorrectAnswers,
    allowLateSubmission: !!s.allowLateSubmission,
    latePenaltyPercent: nonNegative(s.latePenaltyPercent, 100),
    ...(cleanSecurity(s.security) ? { security: cleanSecurity(s.security) } : {}),
  };
  return {
    settings,
    maxAttempts: settings.maxAttempts,
    shuffleQuestions: settings.shuffleQuestions,
    shuffleOptions: settings.shuffleOptions,
    lateSubmissionPenalty: settings.allowLateSubmission ? settings.latePenaltyPercent : 0,
  };
}

class AssignmentService {
  // Create a new assignment
  async create(input: CreateAssignmentInput): Promise<IAssignment> {
    const assignment = new Assignment({
      ...input,
      ...settingsFields(input),
      ...examFields(input),
      ...webFields(input as any),
      ...deliveryFields(input.accessibleTo, (input as any).isExternalAssignment),
      status: AssignmentStatus.DRAFT
    });
    await assignment.save();

    // Link assignment to chapter if specified
    if (input.chapter) {
      await Chapter.findByIdAndUpdate(
        input.chapter,
        { $addToSet: { assignmentIds: assignment._id } }
      );
    }

    return assignment;
  }

  // Get assignment by ID
  async getById(id: string | Types.ObjectId, tenant: Types.ObjectId): Promise<IAssignment | null> {
    return Assignment.findOne({ _id: id, tenant })
      .populate('course', 'name')
      .populate('batch', 'name')
      .populate('createdBy', 'firstName lastName email');
  }

  // Update assignment
  async update(id: string | Types.ObjectId, tenant: Types.ObjectId, input: UpdateAssignmentInput): Promise<IAssignment | null> {
    // Get existing assignment to check chapter changes
    const existingAssignment = await Assignment.findOne({ _id: id, tenant });
    const oldChapterId = existingAssignment?.chapter?.toString();
    const newChapterId = input.chapter?.toString();

    const assignment = await Assignment.findOneAndUpdate(
      { _id: id, tenant },
      { $set: {
        ...input,
        ...settingsFields(input),
        ...examFields({ ...input, type: input.type || existingAssignment?.type }),
        ...webFields({ ...(input as any), type: input.type || existingAssignment?.type }),
        ...deliveryFields(input.accessibleTo, (input as any).isExternalAssignment ?? existingAssignment?.isExternalAssignment),
      } },
      { new: true, runValidators: true }
    );

    // Handle chapter linking changes
    if (assignment && oldChapterId !== newChapterId) {
      // Remove from old chapter
      if (oldChapterId) {
        await Chapter.findByIdAndUpdate(
          oldChapterId,
          { $pull: { assignmentIds: assignment._id } }
        );
      }
      // Add to new chapter
      if (newChapterId) {
        await Chapter.findByIdAndUpdate(
          newChapterId,
          { $addToSet: { assignmentIds: assignment._id } }
        );
      }
    }

    // If a published assignment had its audience widened (e.g. edited to add an
    // individual student or a batch), email only the newly-added students.
    // Notifications otherwise only fire on publish(), so edits would silently
    // add students with no email. Fire-and-forget so it never blocks the update.
    if (assignment && assignment.status === AssignmentStatus.PUBLISHED) {
      this.notifyNewlyAddedStudents(existingAssignment, assignment, tenant).catch(err =>
        console.error('Failed to notify newly added students:', err));
    }

    return assignment;
  }

  // Delete assignment
  async delete(id: string | Types.ObjectId, tenant: Types.ObjectId): Promise<boolean> {
    // Check for existing submissions
    const submissionCount = await Submission.countDocuments({ assignment: id, tenant });
    if (submissionCount > 0) {
      throw new Error('Cannot delete assignment with existing submissions. Archive it instead.');
    }

    // Get assignment to check if linked to a chapter
    const assignment = await Assignment.findOne({ _id: id, tenant });
    if (assignment?.chapter) {
      // Remove from chapter's assignmentIds
      await Chapter.findByIdAndUpdate(
        assignment.chapter,
        { $pull: { assignmentIds: id } }
      );
    }
    
    const result = await Assignment.deleteOne({ _id: id, tenant });
    return result.deletedCount > 0;
  }

  // List assignments with filters and pagination
  async list(
    filter: ListAssignmentsFilter,
    options: PaginationOptions
  ): Promise<{ assignments: IAssignment[]; total: number; pages: number }> {
    const query: any = { tenant: filter.tenant };

    // Apply filters
    if (filter.status) {
      query.status = Array.isArray(filter.status) ? { $in: filter.status } : filter.status;
    }
    if (filter.type) query.type = filter.type;
    if (filter.difficulty) query.difficulty = filter.difficulty;
    if (filter.course) query.course = filter.course;
    if (filter.subject) query.subject = filter.subject;
    if (filter.chapter) query.chapter = filter.chapter;
    if (filter.primaryTech) query.primaryTech = filter.primaryTech;
    // Legacy rows have no audience and read as 'lms', so the LMS filter includes them.
    if (isContentAudience(filter.audience)) query.audience = filter.audience === 'lms' ? { $in: ['lms', null] } : filter.audience;
    if (filter.createdBy) query.createdBy = filter.createdBy;
    if (filter.language) query.allowedLanguages = filter.language; // matches assignments whose allowedLanguages array contains it
    if (filter.isInBank !== undefined) query.isInBank = filter.isInBank;
    if (filter.bankCategory) query.bankCategory = filter.bankCategory;
    if (filter.topics?.length) query.topics = { $in: filter.topics };

    // Collect independent $or groups (batch scope + free-text search); combine with
    // $and when both are present so they don't overwrite each other.
    const orGroups: any[] = [];
    if (filter.batch) {
      // An assignment targets a batch if: legacy batch field matches, the batch is in
      // selectedBatches (batch-wise), or it's open to everyone.
      orGroups.push([
        { batch: filter.batch },
        { selectedBatches: String(filter.batch) },
        { accessibleTo: 'everyone' },
      ]);
    }
    if (filter.search) {
      orGroups.push([
        { title: { $regex: filter.search, $options: 'i' } },
        { description: { $regex: filter.search, $options: 'i' } },
        { tags: { $regex: filter.search, $options: 'i' } },
      ]);
    }
    if (orGroups.length === 1) query.$or = orGroups[0];
    else if (orGroups.length > 1) query.$and = orGroups.map(g => ({ $or: g }));

    // Pagination
    const { page, limit, sortBy = 'createdAt', sortOrder = 'desc' } = options;
    const skip = (page - 1) * limit;
    // "Recently assigned": the ones given out most recently first, then the rest newest first.
    const sort: any = sortBy === 'lastAssignedAt' ? { lastAssignedAt: -1, createdAt: -1 } : { [sortBy]: sortOrder === 'asc' ? 1 : -1 };

    const [assignments, total] = await Promise.all([
      Assignment.find(query)
        .populate('course', 'name')
        .populate('subject', 'title')
        .populate('chapter', 'title')
        .populate('batch', 'name')
        .populate('createdBy', 'firstName lastName email')
        .sort(sort)
        .skip(skip)
        .limit(limit),
      Assignment.countDocuments(query)
    ]);

    return {
      assignments,
      total,
      pages: Math.ceil(total / limit)
    };
  }

  // Publish assignment
  async publish(id: string | Types.ObjectId, tenant: Types.ObjectId, userId: Types.ObjectId): Promise<IAssignment | null> {
    const assignment = await Assignment.findOne({ _id: id, tenant });
    if (!assignment) return null;

    // Validate assignment before publishing
    const validationErrors: string[] = [];
    
    if (!assignment.title) validationErrors.push('Title is required');
    // Due date is NOT required to publish — assignments are reusable content; the
    // start/due window is set per batch via Assign to Batches (or a Learning Plan day).

    if (assignment.type === AssignmentType.CODING) {
      if (!assignment.allowedLanguages?.length) validationErrors.push('At least one programming language is required');
      if (!assignment.testCases?.length) validationErrors.push('At least one test case is required');
    }
    
    if (assignment.type === AssignmentType.MCQ) {
      if (!assignment.mcqQuestions?.length) validationErrors.push('At least one MCQ question is required');
    }

    // Every student's paper must be fillable from the pools before anyone can press Start.
    if (assignment.type === AssignmentType.EXAM) {
      const check = await checkPoolExam({ tenantId: String(tenant), userId: String(userId), role: '' }, assignment.poolExam?.sections || []);
      validationErrors.push(...check.problems);
    }

    if (validationErrors.length > 0) {
      throw new Error(`Cannot publish: ${validationErrors.join(', ')}`);
    }

    assignment.status = AssignmentStatus.PUBLISHED;
    assignment.updatedBy = userId;
    await assignment.save();
    
    // Send email notifications to students (async, don't block)
    this.sendAssignmentNotifications(assignment, tenant).catch(err => {
      console.error('Failed to send assignment notifications:', err);
    });
    
    return assignment;
  }

  // Send email notifications to students about new assignment
  private async sendAssignmentNotifications(assignment: IAssignment, tenant: Types.ObjectId): Promise<void> {
    try {
      /* A CareerPilot unit's assignment is not for LMS students — publishing it must not
         email the whole tenant. */
      if ((assignment as any).unitCode) return;
      /* Nor is one whose audience is CareerPilot members only — only lms/all (or a legacy row
         with no audience) emails LMS students. */
      if (!audienceIncludes('lms', (assignment as any).audience)) return;
      const accessibleTo = (assignment as any).accessibleTo || 'everyone';
      let students: any[] = [];

      // "everyone" emails nobody: publishing puts an assignment in the bank, not in front of the
      // whole institute. Students hear about it when it is assigned to their batch or to them.
      if (accessibleTo === 'everyone') {
        students = [];
      } else if (accessibleTo === 'batch_wise' && (assignment as any).selectedBatches?.length) {
        students = await User.find({
          tenantId: tenant,
          role: 'STUDENT',
          isActive: true,
          batchId: { $in: (assignment as any).selectedBatches }
        }).select('firstName lastName email');
      } else if (accessibleTo === 'individual' && (assignment as any).selectedStudents?.length) {
        students = await User.find({
          _id: { $in: (assignment as any).selectedStudents },
          tenantId: tenant,
          role: 'STUDENT',
          isActive: true
        }).select('firstName lastName email');
      } else if (assignment.batch) {
        // legacy single-batch
        students = await User.find({ tenantId: tenant, role: 'STUDENT', isActive: true, batchId: assignment.batch }).select('firstName lastName email');
      }

      console.log(`📧 Sending assignment notifications to ${students.length} students (accessibleTo: ${accessibleTo})`);
      await this.emailStudents(students, assignment);

      // Batches/students it was given through Assign to Batches while still a draft hear now,
      // with their own batch's dates. Students emailed just above are not emailed twice.
      const rows = await AssessmentSchedule.find({ contentType: 'assignment', contentId: assignment._id, status: 'active' })
        .select('batchId batchName studentIds startAt dueAt').lean() as any[];
      if (rows.length) {
        await notifyAssigned(String(tenant), 'assignment', String(assignment._id), rows.map(r => r.batchId
          ? { batchId: String(r.batchId), batchName: r.batchName, startAt: r.startAt, dueAt: r.dueAt }
          : { studentIds: (r.studentIds || []).map(String), startAt: r.startAt, dueAt: r.dueAt }),
          students.map((u: any) => String(u._id)));
      }
    } catch (err) {
      console.error('Error sending assignment notifications:', err);
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Send the assignment notification email to a list of student docs, PACED so a large
  // batch doesn't trip the SMTP provider's outbound rate limit (Hostinger throttles bursts).
  // Delay is configurable via ASSIGNMENT_EMAIL_DELAY_MS (default 700ms between sends).
  private async emailStudents(students: any[], assignment: IAssignment): Promise<void> {
    const delayMs = Number(process.env.ASSIGNMENT_EMAIL_DELAY_MS) || 700;
    let sent = 0, failed = 0;
    for (let i = 0; i < students.length; i++) {
      const student = students[i];
      try {
        const ok = await emailService.sendAssignmentNotificationEmail(
          student.email,
          `${student.firstName || ''} ${student.lastName || ''}`.trim(),
          {
            title: assignment.title,
            type: assignment.type,
            description: assignment.description,
            difficulty: assignment.difficulty,
            totalPoints: assignment.totalPoints,
            opensAt: (assignment as any).startDate || null,
            dueAt: assignment.dueDate || null,
          }
        );
        if (ok) sent++; else failed++;
      } catch (err) {
        failed++;
        console.error(`Failed to send email to ${student.email}:`, err);
      }
      // Pace between sends (skip the wait after the last one).
      if (i < students.length - 1 && delayMs > 0) await this.sleep(delayMs);
    }
    if (students.length) console.log(`📧 Assignment emails for "${assignment.title}": ${sent} sent, ${failed} failed (of ${students.length}).`);
  }

  // Notify only students who were newly granted access by an edit (so editing a
  // published assignment to add an individual student / batch emails them).
  private async notifyNewlyAddedStudents(
    before: IAssignment | null,
    after: IAssignment,
    tenant: Types.ObjectId
  ): Promise<void> {
    try {
      // Same rule as sendAssignmentNotifications: CareerPilot-only content never emails LMS students.
      if ((after as any).unitCode || !audienceIncludes('lms', (after as any).audience)) return;
      const accessibleTo = (after as any).accessibleTo || 'everyone';

      if (accessibleTo === 'individual') {
        const beforeSet = new Set<string>(
          (before as any)?.accessibleTo === 'individual'
            ? ((before as any).selectedStudents || []).map(String)
            : []
        );
        const newIds = ((after as any).selectedStudents || [])
          .map(String)
          .filter((id: string) => !beforeSet.has(id));
        if (!newIds.length) return;
        const students = await User.find({
          _id: { $in: newIds },
          tenantId: tenant,
          role: 'STUDENT',
          isActive: true
        }).select('firstName lastName email');
        console.log(`📧 Notifying ${students.length} newly-added individual student(s) after edit`);
        await this.emailStudents(students, after);
      } else if (accessibleTo === 'batch_wise') {
        const beforeBatches = new Set<string>(
          (before as any)?.accessibleTo === 'batch_wise'
            ? ((before as any).selectedBatches || []).map(String)
            : []
        );
        const newBatches = ((after as any).selectedBatches || [])
          .map(String)
          .filter((b: string) => !beforeBatches.has(b));
        if (!newBatches.length) return;
        const students = await User.find({
          tenantId: tenant,
          role: 'STUDENT',
          isActive: true,
          batchId: { $in: newBatches }
        }).select('firstName lastName email');
        console.log(`📧 Notifying ${students.length} student(s) in newly-added batch(es) after edit`);
        await this.emailStudents(students, after);
      }
      // 'everyone' is intentionally not auto-notified on edit to avoid emailing
      // the whole tenant on an unrelated change.
    } catch (err) {
      console.error('notifyNewlyAddedStudents error:', err);
    }
  }

  // Remind specific students about a (pending) assignment — email + in-app notification.
  // Reuses the same assignment email as the original notification. Returns count notified.
  async remindStudents(assignmentId: string | Types.ObjectId, tenant: Types.ObjectId, studentIds: string[]): Promise<number> {
    const assignment = await Assignment.findOne({ _id: assignmentId, tenant });
    if (!assignment) return 0;
    const students = await User.find({
      _id: { $in: studentIds },
      tenantId: tenant,
      role: 'STUDENT',
      isActive: true,
    }).select('firstName lastName email');
    if (!students.length) return 0;

    // In-app notifications are cheap — do them now so the admin gets instant confirmation.
    try {
      const due = assignment.dueDate ? ` (due ${new Date(assignment.dueDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })})` : '';
      await createNotifications(
        String(tenant),
        students.map((s: any) => String(s._id)),
        'general',
        `Reminder: ${assignment.title}`,
        `You have a pending assignment "${assignment.title}"${due}. Please complete it.`,
        '/assignments'
      );
    } catch (err) {
      console.error('remindStudents: in-app notification failed:', err);
    }

    // Emails are paced and can take a while for a big batch — send them in the background
    // so the HTTP request returns immediately. Failures are logged, not fatal.
    this.emailStudents(students, assignment).catch(err => console.error('remindStudents: email send failed:', err));

    return students.length;
  }

  // Archive assignment
  async archive(id: string | Types.ObjectId, tenant: Types.ObjectId, userId: Types.ObjectId): Promise<IAssignment | null> {
    return Assignment.findOneAndUpdate(
      { _id: id, tenant },
      { status: AssignmentStatus.ARCHIVED, updatedBy: userId },
      { new: true }
    );
  }

  // Clone assignment
  async clone(id: string | Types.ObjectId, tenant: Types.ObjectId, userId: Types.ObjectId): Promise<IAssignment | null> {
    const original = await Assignment.findOne({ _id: id, tenant });
    if (!original) return null;

    const cloned = new Assignment({
      ...original.toObject(),
      _id: undefined,
      title: `${original.title} (Copy)`,
      ...deliveryFields(original.accessibleTo, original.isExternalAssignment),
      status: AssignmentStatus.DRAFT,
      createdBy: userId,
      updatedBy: undefined,
      stats: {
        totalSubmissions: 0,
        completedSubmissions: 0,
        averageScore: 0,
        highestScore: 0,
        averageTimeSpent: 0
      },
      createdAt: undefined,
      updatedAt: undefined
    });

    await cloned.save();
    return cloned;
  }

  // Get assignments for a student (published only)
  async getStudentAssignments(
    tenant: Types.ObjectId,
    studentId: Types.ObjectId,
    batch?: Types.ObjectId
  ): Promise<any[]> {
    const studentIdStr = studentId.toString();

    // Resolve the student's batch: prefer explicit param, fall back to User.batchId
    let resolvedBatch = batch;
    if (!resolvedBatch) {
      const user = await User.findById(studentId).select('batchId').lean();
      if (user?.batchId) resolvedBatch = user.batchId as Types.ObjectId;
    }
    const batchIdStr = resolvedBatch ? resolvedBatch.toString() : null;

    // Access model: a student sees an assignment only if it's explicitly for them —
    // their batch, or them individually. Legacy records (no accessibleTo) count ONLY when
    // their `batch` matches this student's batch. "everyone" delivers to nobody: publishing
    // puts an assignment in the bank, it is not an assignment to the whole institute.
    const { studentBatchIds } = await import('./placementBatchService');
    const allBatches = batchIdStr ? await studentBatchIds(studentIdStr, batchIdStr) : [];
    const accessOr: any[] = [
      { accessibleTo: 'individual', selectedStudents: studentIdStr },
      ...(batchIdStr ? [
        { accessibleTo: 'batch_wise', selectedBatches: { $in: allBatches } },
        { accessibleTo: { $exists: false }, batch: resolvedBatch },
      ] : []),
    ];

    // Assignments delivered to this student via an AssessmentSchedule (batch OR specific
    // students). This is a deliberate "deliver now" decision, so a scheduled assignment
    // is visible regardless of its draft/published status or accessibleTo. Everything
    // else must be PUBLISHED and access-matched.
    const schedMap = await studentSchedulesMap(tenant.toString(), studentIdStr, batchIdStr, 'assignment');
    const scheduledIds = [...schedMap.keys()];

    // Work the student already started or handed in stays on their list, even if the
    // assignment was later taken off their batch (or was only ever open to "everyone").
    const [submittedIds, attemptedIds] = await Promise.all([
      Submission.distinct('assignment', { tenant, student: studentId }),
      PoolExamAttempt.distinct('assignment', { student: studentId }),
    ]);
    const startedIds = [...submittedIds, ...attemptedIds];

    const query: any = {
      tenant,
      $or: [
        ...(scheduledIds.length ? [{ _id: { $in: scheduledIds } }] : []),
        ...(startedIds.length ? [{ _id: { $in: startedIds }, status: AssignmentStatus.PUBLISHED, unitCode: { $in: [null, ''] } }] : []),
        /* A CareerPilot unit's assignment is delivered through the member's day; its
           accessibleTo defaults to 'everyone', so it must never auto-list for LMS students.
           Only an explicit schedule (above) delivers one. The audience condition does the
           same job for anything an admin marked CareerPilot-only; the unitCode check stays as
           belt-and-braces until backfillContentAudience has run. */
        { status: AssignmentStatus.PUBLISHED, unitCode: { $in: [null, ''] }, ...audienceFilterFor('lms'), $or: accessOr },
      ],
    };

    // An LMS demo student: exactly the chosen assignments and those on the demo courses' days.
    const { lmsDemoScopeFor, demoCourseModuleIds } = await import('./lmsDemoService');
    const demo = await lmsDemoScopeFor(studentIdStr);
    if (demo) {
      const allowed = [...new Set([...(demo.on('assignments') ? demo.ids('assignmentIds') : []), ...(await demoCourseModuleIds(demo.cfg, 'assignment'))])];
      for (const k of Object.keys(query)) delete query[k];
      Object.assign(query, { tenant, _id: { $in: allowed.map(id => new Types.ObjectId(id)) } });
    }

    const assignments = await Assignment.find(query)
      .select('title description type difficulty totalPoints dueDate startDate topics poolExam.showResultsImmediately poolExam.resultsReleasedAt')
      .sort({ dueDate: 1 });

    // Get submission status for each assignment
    const assignmentsWithStatus = await Promise.all(
      assignments.map(async (assignment) => {
        // A pool exam's attempts live in their own collection; read in the same shape, with the
        // score withheld until results are released.
        const submission: any = assignment.type === AssignmentType.EXAM
          ? await examAttemptAsSubmission(assignment, studentId)
          : await Submission.findOne({
            assignment: assignment._id,
            student: studentId,
            tenant
          }).sort({ attemptNumber: -1 });

        // Resolve the deadline + status: schedule row for this batch wins, else baked dueDate.
        const row = schedMap.get(String(assignment._id));
        const dueAt = row?.dueAt ? new Date(row.dueAt) : (assignment.dueDate ? new Date(assignment.dueDate) : null);
        const policy = row ? policyFromRow(row) : DEFAULT_POLICY;
        const deadlineStatus = computeStatus({
          policy, dueAt,
          submission: submission ? { status: submission.status, submittedAt: submission.submittedAt as any, graded: submission.status === SubmissionStatus.GRADED } : null,
        });

        return {
          ...assignment.toObject(),
          delivery: {
            dueAt,
            startAt: row?.startAt ? new Date(row.startAt) : (assignment.startDate || null),
            source: row ? 'schedule' : 'baked',
            latePolicy: policy.latePolicy,
            status: deadlineStatus,
          },
          submission: submission ? {
            status: submission.status,
            attemptNumber: submission.attemptNumber,
            finalScore: submission.finalScore,
            percentage: submission.percentage,
            submittedAt: submission.submittedAt
          } : null
        };
      })
    );

    return assignmentsWithStatus;
  }

  // Update assignment statistics
  async updateStats(assignmentId: Types.ObjectId, tenant: Types.ObjectId): Promise<void> {
    const submissions = await Submission.find({
      assignment: assignmentId,
      tenant,
      status: { $in: [SubmissionStatus.SUBMITTED, SubmissionStatus.GRADED] }
    });

    if (submissions.length === 0) return;

    const completedSubmissions = submissions.filter(s => s.status === SubmissionStatus.GRADED);
    const scores = completedSubmissions.map(s => s.finalScore);
    const times = submissions.map(s => s.timeSpent);

    const stats = {
      totalSubmissions: submissions.length,
      completedSubmissions: completedSubmissions.length,
      averageScore: scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0,
      highestScore: scores.length > 0 ? Math.max(...scores) : 0,
      averageTimeSpent: times.length > 0 ? times.reduce((a, b) => a + b, 0) / times.length : 0
    };

    await Assignment.updateOne({ _id: assignmentId, tenant }, { stats });
  }

  // Get bank assignments
  async getBankAssignments(
    tenant: Types.ObjectId,
    category?: string
  ): Promise<IAssignment[]> {
    const query: any = { tenant, isInBank: true };
    if (category) query.bankCategory = category;
    
    return Assignment.find(query)
      .select('title type difficulty topics tags totalPoints')
      .sort({ createdAt: -1 });
  }

  // Get topics for autocomplete
  async getTopics(tenant: Types.ObjectId): Promise<string[]> {
    const assignments = await Assignment.find({ tenant }).select('topics');
    const topics = new Set<string>();
    assignments.forEach(a => a.topics.forEach(t => topics.add(t)));
    return Array.from(topics).sort();
  }

  // Get tags for autocomplete
  async getTags(tenant: Types.ObjectId): Promise<string[]> {
    const assignments = await Assignment.find({ tenant }).select('tags');
    const tags = new Set<string>();
    assignments.forEach(a => a.tags.forEach(t => tags.add(t)));
    return Array.from(tags).sort();
  }
}

export default new AssignmentService();
