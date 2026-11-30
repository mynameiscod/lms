import { STACK_FILES, WebFile, WebStack, isWebStack, cleanFiles, combinedCode, evaluateWebChecks, webAutoScore } from './webAssignment/webChecks';
import { securityOf } from './assignmentSecurity';
import Submission, { 
  ISubmission, 
  SubmissionStatus,
  ITestCaseResult,
  IMCQAnswer
} from '../models/Submission';
import Assignment, { 
  IAssignment, 
  AssignmentType,
  ProgrammingLanguage 
} from '../models/Assignment';
import assignmentService from './assignmentService';
import codeRunnerService from './codeRunnerService';
import { resolveForStudent } from './assessmentDeliveryService';
import { scheduleAppliedEvidence } from './appliedEvidenceService';
import { Types } from 'mongoose';
import crypto from 'crypto';
import User from '../models/User';

interface StartSubmissionInput {
  tenant: Types.ObjectId;
  assignment: Types.ObjectId;
  student: Types.ObjectId;
  ipAddress?: string;
  userAgent?: string;
}

interface SaveCodeInput {
  code: string;
  language: ProgrammingLanguage;
  /** A web assignment saves all its files at once (index.html, style.css, …). */
  files?: unknown;
}

/** Every file name any web stack uses; a save keeps only these. */
const WEB_FILE_NAMES = [...new Set(Object.values(STACK_FILES).flat())];
function savedWebFiles(raw: unknown): WebFile[] | null {
  if (!Array.isArray(raw)) return null;
  return WEB_FILE_NAMES
    .map(name => raw.find((f: any) => f && f.name === name && typeof f.code === 'string'))
    .filter(Boolean)
    .map((f: any) => ({ name: f.name, code: String(f.code).slice(0, 200_000) }));
}

interface SubmitMCQInput {
  answers: { questionIndex: number; selectedOptionIndex: number }[];
}

interface GradeSubmissionInput {
  gradedBy: Types.ObjectId;
  rubricScores?: {
    criterionIndex: number;
    pointsAwarded: number;
    feedback?: string;
  }[];
  manualScore?: number;
  overallFeedback?: string;
  privateFeedback?: string;
}

/** An LMS demo student (services/lmsDemoService.ts): no late penalty, and the counsellor hears about each submission. */
async function isLmsDemoStudent(studentId: any): Promise<boolean> {
  const { lmsDemoScopeFor } = await import('./lmsDemoService');
  return !!(await lmsDemoScopeFor(studentId));
}

/**
 * A demo student's work goes to their counsellor, not a trainer's marking queue: a line on the
 * lead with what was handed in and the auto score. Best effort, never fails the submission.
 */
async function tellCounsellor(studentId: any, assignment: any, submission: any): Promise<void> {
  try {
    if (!(await isLmsDemoStudent(studentId))) return;
    const { noteOnLead } = await import('./lmsDemoService');
    const user: any = await User.findById(studentId).select('lmsDemo firstName').lean();
    const pct = typeof submission?.percentage === 'number' && submission.status !== SubmissionStatus.SUBMITTED ? ` · scored ${submission.percentage}%` : '';
    const theory = submission?.theoryAnswer ? ` · answer: "${String(submission.theoryAnswer).replace(/\s+/g, ' ').slice(0, 220)}"` : '';
    await noteOnLead(user, `📝 Submitted the demo assignment "${assignment?.title || 'Assignment'}"${pct}${theory}.`, { hot: true });
  } catch { /* the submission stands */ }
}

class SubmissionService {
  // Start a new submission attempt
  async startSubmission(input: StartSubmissionInput): Promise<ISubmission> {
    const { tenant, assignment, student, ipAddress, userAgent } = input;

    // Get assignment details
    const assignmentDoc = await Assignment.findOne({ _id: assignment, tenant });
    if (!assignmentDoc) {
      throw new Error('Assignment not found');
    }

    // When the assignment is delivered via a schedule (per-batch or individual) or a
    // curriculum day, that delivery governs availability — and the controller's
    // checkDeadlineGate already enforced its window. In that case the assignment's OWN
    // baked publish-status / start-date must NOT block (a reusable library item can be a
    // draft, and its baked startDate is irrelevant). Only enforce the baked window for
    // un-scheduled (legacy/standalone) assignments.
    const delivery = await resolveForStudent(String(tenant), String(student), 'assignment', String(assignment));
    const scheduleGoverned = delivery.source === 'schedule' || delivery.source === 'curriculum';
    if (!scheduleGoverned) {
      if (assignmentDoc.status !== 'published') {
        throw new Error('Assignment is not available');
      }
      if (assignmentDoc.startDate && new Date() < assignmentDoc.startDate) {
        throw new Error('Assignment has not started yet');
      }
    }

    // Check for existing submission (any status) - return it if exists
    const existingSubmission = await Submission.findOne({
      assignment,
      student,
      tenant
    }).sort({ attemptNumber: -1 }); // Get the latest attempt

    if (existingSubmission) {
      // If in-progress, return it
      if (existingSubmission.status === SubmissionStatus.IN_PROGRESS) {
        return existingSubmission;
      }
      
      // If completed but max attempts not reached, check if we can create new attempt
      const attemptCount = existingSubmission.attemptNumber;
      if (assignmentDoc.maxAttempts > 0 && attemptCount >= assignmentDoc.maxAttempts) {
        // Return the last submission if max attempts reached
        return existingSubmission;
      }
      
      // For now, return existing submission to allow continuing/viewing
      // New attempts can be explicitly created through a different flow
      return existingSubmission;
    }

    // No existing submission - create new one
    try {
      const submission = new Submission({
        tenant,
        assignment,
        student,
        attemptNumber: 1,
        status: SubmissionStatus.IN_PROGRESS,
        startedAt: new Date(),
        ipAddress,
        userAgent
      });

      // Set initial MCQ answers if MCQ type
      if (assignmentDoc.type === AssignmentType.MCQ) {
        submission.mcqAnswers = assignmentDoc.mcqQuestions.map((_, index) => ({
          questionIndex: index,
          selectedOptionIndex: -1,
          isCorrect: false,
          pointsEarned: 0
        }));
      }

      await submission.save();
      return submission;
    } catch (error: any) {
      // Handle duplicate key error - submission exists, fetch and return it
      if (error.code === 11000) {
        const existingSub = await Submission.findOne({ assignment, student, tenant }).sort({ attemptNumber: -1 });
        if (existingSub) {
          return existingSub;
        }
      }
      throw error;
    }
  }

  /**
   * Another attempt, made by the student. The handed-in attempt is kept as it was (its grade, its
   * place in the day's completion and in Skill DNA); the new one starts empty with the next number.
   * Refused while an attempt is still open, or once the assignment's attempt limit is reached
   * (0 = unlimited).
   */
  async startNewAttempt(
    tenant: Types.ObjectId,
    assignment: Types.ObjectId,
    student: Types.ObjectId,
    meta: { ipAddress?: string; userAgent?: string } = {}
  ): Promise<ISubmission> {
    const assignmentDoc = await Assignment.findOne({ _id: assignment, tenant }).select('maxAttempts type mcqQuestions').lean() as any;
    if (!assignmentDoc) throw new Error('Assignment not found');
    const latest = await Submission.findOne({ assignment, student, tenant }).sort({ attemptNumber: -1 });
    if (!latest) return this.startSubmission({ tenant, assignment, student, ...meta } as any);
    if (latest.status === SubmissionStatus.IN_PROGRESS) return latest;
    const max = Number(assignmentDoc.maxAttempts) || 0;
    if (max > 0 && latest.attemptNumber >= max) {
      throw new Error(`You have used all ${max} attempt${max === 1 ? '' : 's'} for this assignment.`);
    }
    const next = new Submission({
      tenant, assignment, student,
      attemptNumber: (latest.attemptNumber || 1) + 1,
      status: SubmissionStatus.IN_PROGRESS,
      startedAt: new Date(),
      // Start from the code handed in last time, so a fix is an edit and not a rewrite.
      code: latest.code, language: latest.language,
      ipAddress: meta.ipAddress, userAgent: meta.userAgent,
    });
    if (assignmentDoc.type === AssignmentType.MCQ) {
      next.mcqAnswers = (assignmentDoc.mcqQuestions || []).map((_: any, index: number) => ({
        questionIndex: index, selectedOptionIndex: -1, isCorrect: false, pointsEarned: 0,
      }));
    }
    await next.save();
    return next;
  }

  // Get submission for student
  async getStudentSubmission(
    submissionId: string | Types.ObjectId,
    studentId: Types.ObjectId,
    tenant: Types.ObjectId
  ): Promise<ISubmission | null> {
    return Submission.findOne({
      _id: submissionId,
      student: studentId,
      tenant
    }).populate('assignment');
  }

  // Get student's submission for an assignment
  async getSubmissionForAssignment(
    assignmentId: string | Types.ObjectId,
    studentId: Types.ObjectId,
    tenant: Types.ObjectId
  ): Promise<ISubmission | null> {
    return Submission.findOne({
      assignment: assignmentId,
      student: studentId,
      tenant
    }).sort({ attemptNumber: -1 });
  }

  // Save code (auto-save)
  async saveCode(
    submissionId: string | Types.ObjectId,
    studentId: Types.ObjectId,
    tenant: Types.ObjectId,
    input: SaveCodeInput
  ): Promise<ISubmission | null> {
    const submission = await Submission.findOne({
      _id: submissionId,
      student: studentId,
      tenant,
      status: SubmissionStatus.IN_PROGRESS
    });

    if (!submission) {
      throw new Error('Submission not found or already submitted');
    }

    // Save code
    const webFiles = savedWebFiles(input.files);
    if (webFiles) {
      submission.webFiles = webFiles;
      submission.code = combinedCode(webFiles);
      submission.language = ProgrammingLanguage.HTML;
    } else {
      submission.code = input.code;
      submission.language = input.language;
    }

    // Add to snapshots only if code is not empty (limit to last 50 snapshots)
    if (submission.code && submission.code.trim().length > 0) {
      submission.codeSnapshots.push({
        code: submission.code,
        language: submission.language!,
        timestamp: new Date()
      });

      if (submission.codeSnapshots.length > 50) {
        submission.codeSnapshots = submission.codeSnapshots.slice(-50);
      }
    }

    // Update time spent
    if (submission.startedAt) {
      submission.timeSpent = Math.floor((Date.now() - submission.startedAt.getTime()) / 1000);
    }

    await submission.save();
    return submission;
  }

  // Run code against test cases
  async runCode(
    submissionId: string | Types.ObjectId,
    studentId: Types.ObjectId,
    tenant: Types.ObjectId,
    code: string,
    language: ProgrammingLanguage
  ): Promise<{ results: ITestCaseResult[]; allPassed: boolean; compilationError?: string; stdout: string; runtimeError?: string }> {
    const submission = await Submission.findOne({
      _id: submissionId,
      student: studentId,
      tenant
    }).populate('assignment');

    if (!submission) {
      throw new Error('Submission not found');
    }

    const assignment = submission.assignment as unknown as IAssignment;

    // Get assignment-level setting for showing syntax errors (defaults to true)
    const showSyntaxErrors = assignment.showSyntaxErrors ?? true;

    // Run against visible test cases only during practice
    const visibleTestCases = assignment.testCases.filter(tc => !tc.isHidden);

    const results: ITestCaseResult[] = [];
    let compilationError: string | undefined;
    // Raw program output (stdout) so the student always sees what their code printed
    let stdout = '';
    let runtimeError: string | undefined;

    /* Every case up front. For Java with three or more cases this compiles once and
       forks a fresh JVM per case instead of paying javac per case — the program's own
       logic is microseconds, the startup was ~420ms each. Everything else falls back
       to the original per-case path inside executeBatch, so behaviour is unchanged. */
    const batched = await codeRunnerService.executeBatch({
      code,
      language,
      cases: visibleTestCases.map(tc => ({
        input: tc.input, expectedOutput: tc.expectedOutput, timeLimit: tc.timeLimit,
      })),
      memoryLimit: assignment.memoryLimit || 256,
      comparisonMode: (assignment as any).comparisonMode || 'lenient',
      // Assignments let JavaScript read input with browser-style prompt(). Ignored for
      // every other language, and off everywhere outside this module.
      enablePromptInput: true,
    });

    for (let i = 0; i < visibleTestCases.length; i++) {
      const tc = visibleTestCases[i];
      const result = batched[i];

      // If there's a compilation error, capture it and fail all tests
      if (result.compilationError) {
        compilationError = showSyntaxErrors 
          ? result.compilationError 
          : 'Compilation error detected. Please check your code syntax.';
        
        results.push({
          testCaseIndex: i,
          passed: false,
          input: tc.input,
          expectedOutput: tc.expectedOutput,
          actualOutput: '',
          executionTime: 0,
          memoryUsed: 0,
          error: showSyntaxErrors ? result.compilationError : 'Syntax error in code',
          isHidden: false
        });
        continue;
      }

      results.push({
        testCaseIndex: i,
        passed: result.passed,
        input: tc.input,
        expectedOutput: tc.expectedOutput, // Always show expected output during practice runs
        actualOutput: result.output,
        executionTime: result.executionTime,
        memoryUsed: result.memoryUsed,
        error: result.error,
        isHidden: false
      });
    }

    if (visibleTestCases.length > 0) {
      // Use the first visible test case's run as the program's console output
      stdout = results[0]?.actualOutput || '';
      runtimeError = results[0]?.error;
    } else {
      // No visible test cases — run once with empty input so the student still
      // sees their program's raw output in the console.
      const plain = await codeRunnerService.execute({
        code,
        language,
        input: '',
        expectedOutput: '',
        timeLimit: 5000,
        memoryLimit: assignment.memoryLimit || 256,
        comparisonMode: (assignment as any).comparisonMode || 'lenient',
        // Assignments let JavaScript read input with browser-style prompt(). Ignored for
        // every other language, and off everywhere outside this module.
        enablePromptInput: true
      });
      if (plain.compilationError) {
        compilationError = showSyntaxErrors
          ? plain.compilationError
          : 'Compilation error detected. Please check your code syntax.';
      }
      stdout = plain.output || '';
      runtimeError = plain.error;
    }

    return {
      results,
      allPassed: results.every(r => r.passed),
      compilationError,
      stdout,
      runtimeError
    };
  }

  // Submit coding assignment
  async submitCoding(
    submissionId: string | Types.ObjectId,
    studentId: Types.ObjectId,
    tenant: Types.ObjectId,
    /**
     * The code in the editor at the moment Submit was pressed. It used to be ignored and the last
     * AUTOSAVE graded instead (every 30s), so submitting soon after an edit graded older code or
     * failed with "No code to submit". What arrives here wins; the saved copy is only a fallback.
     */
    input: { code?: unknown; language?: unknown } = {}
  ): Promise<ISubmission> {
    const submission = await Submission.findOne({
      _id: submissionId,
      student: studentId,
      tenant,
      status: SubmissionStatus.IN_PROGRESS
    }).populate('assignment');

    if (!submission) {
      throw new Error('Submission not found or already submitted');
    }

    const sentCode = typeof input.code === 'string' ? input.code : '';
    if (sentCode.trim()) {
      submission.code = sentCode;
      if (typeof input.language === 'string' && input.language) submission.language = input.language as ProgrammingLanguage;
    }
    if (!submission.code || !submission.code.trim()) {
      throw new Error('Write your code before you submit it.');
    }

    const assignment = submission.assignment as unknown as IAssignment;

    // Run against ALL test cases (visible + hidden)
    const results: ITestCaseResult[] = [];
    let totalWeight = 0;
    let earnedWeight = 0;
    // A grade is evidence of skill only if every case was really executed and judged.
    let autoGradeTrusted = assignment.testCases.length > 0 && codeRunnerService.executesForReal(submission.language!);

    /* Graded run — the one that decides a mark, and the one with the most test cases,
       so the compile-once path matters most here. Isolation is unchanged: each case
       still gets its own process, so static state, System.exit() and uncaught
       exceptions stay confined to the case that caused them. */
    const graded = await codeRunnerService.executeBatch({
      code: submission.code,
      language: submission.language!,
      cases: assignment.testCases.map(tc => ({
        input: tc.input, expectedOutput: tc.expectedOutput, timeLimit: tc.timeLimit,
      })),
      memoryLimit: assignment.memoryLimit || 256,
      comparisonMode: (assignment as any).comparisonMode || 'lenient',
      // Assignments let JavaScript read input with browser-style prompt(). Ignored for
      // every other language, and off everywhere outside this module.
      enablePromptInput: true,
    });

    for (let i = 0; i < assignment.testCases.length; i++) {
      const tc = assignment.testCases[i];
      totalWeight += tc.weight;

      const result = graded[i];

      if (result.passed) {
        earnedWeight += tc.weight;
      }
      if (result.graderUnavailable) autoGradeTrusted = false;

      results.push({
        testCaseIndex: i,
        passed: result.passed,
        input: tc.isHidden ? '' : tc.input,
        expectedOutput: tc.isHidden ? '' : (assignment.showExpectedOutput ? tc.expectedOutput : ''),
        actualOutput: tc.isHidden ? '' : result.output,
        executionTime: result.executionTime,
        memoryUsed: result.memoryUsed,
        error: tc.isHidden ? '' : result.error,
        isHidden: tc.isHidden
      });
    }

    // Calculate score
    const autoScore = totalWeight > 0 
      ? Math.round((earnedWeight / totalWeight) * assignment.totalPoints) 
      : 0;

    // Check for late submission
    let penalty = 0;
    let status = SubmissionStatus.SUBMITTED;
    
    if (assignment.dueDate && new Date() > assignment.dueDate && !(await isLmsDemoStudent(studentId))) {
      status = SubmissionStatus.LATE;
      if (assignment.lateSubmissionDeadline && new Date() <= assignment.lateSubmissionDeadline) {
        penalty = Math.round(autoScore * (assignment.lateSubmissionPenalty / 100));
      }
    }

    const finalScore = autoScore - penalty;

    // Persist atomically. Running the test cases can take a long time (compiled
    // languages compile + run per case), and the workspace auto-saves the code
    // every 30s — which bumps the document's version. A plain doc.save() would
    // then throw a Mongoose VersionError ("No matching document found ... version
    // N"). An atomic $set keyed on the still-IN_PROGRESS doc avoids that and also
    // guards against a double submit.
    const updated = await Submission.findOneAndUpdate(
      { _id: submissionId, student: studentId, tenant, status: SubmissionStatus.IN_PROGRESS },
      {
        $set: {
          code: submission.code,
          language: submission.language,
          testCaseResults: results,
          autoScore,
          autoGradeTrusted,
          penaltyApplied: penalty,
          totalScore: autoScore,
          finalScore,
          percentage: Math.round((finalScore / assignment.totalPoints) * 100),
          isPassing: finalScore >= assignment.passingPoints,
          status,
          submittedAt: new Date(),
          timeSpent: submission.startedAt
            ? Math.floor((Date.now() - submission.startedAt.getTime()) / 1000)
            : 0,
          shareToken: submission.shareToken || crypto.randomUUID()
        }
      },
      { new: true }
    );

    if (!updated) {
      // Lost the race (already submitted in another request)
      throw new Error('Submission has already been submitted');
    }

    // Update assignment stats
    await assignmentService.updateStats(assignment._id, tenant);

    // The final auto-grade is the evaluation. Only a really-executed one becomes evidence; that is
    // decided from what was stored above, not here.
    scheduleAppliedEvidence({ tenantId: String(tenant), submissionId: String(updated._id), evaluation: 'AUTO_GRADED' });
    void tellCounsellor(studentId, assignment, updated);

    return updated;
  }

  /**
   * Hand in a web (frontend) assignment: every file, marked against the checklist.
   *
   * The checklist gives its share of the points now; the trainer's rubric gives the rest when they
   * mark it, so the attempt stays SUBMITTED until then. An assignment with no checklist is marked by
   * the rubric alone. AI comments, when switched on, are written afterwards and never change the mark.
   */
  /**
   * The student left the workspace tab. Counted only while the attempt is open and the assignment asks
   * for it. `autoSubmit` tells the workspace to hand the work in: the student was warned maxWarnings
   * times and left again.
   */
  async recordTabSwitch(
    submissionId: string | Types.ObjectId,
    studentId: Types.ObjectId,
    tenant: Types.ObjectId,
  ): Promise<{ tabSwitches: number; maxWarnings: number; autoSubmit: boolean; counted: boolean }> {
    const submission = await Submission.findOne({ _id: submissionId, student: studentId, tenant }).populate('assignment', 'type settings');
    if (!submission) throw new Error('Submission not found');
    const rules = securityOf(submission.assignment as any).tabSwitch;
    const current = submission.tabSwitches || 0;
    if (!rules.enabled || submission.status !== SubmissionStatus.IN_PROGRESS) {
      return { tabSwitches: current, maxWarnings: rules.maxWarnings, autoSubmit: false, counted: false };
    }
    const updated = await Submission.findOneAndUpdate(
      { _id: submission._id, status: SubmissionStatus.IN_PROGRESS },
      { $inc: { tabSwitches: 1 } },
      { new: true, projection: { tabSwitches: 1 } },
    );
    const tabSwitches = updated?.tabSwitches ?? current + 1;
    return { tabSwitches, maxWarnings: rules.maxWarnings, autoSubmit: rules.autoSubmit && tabSwitches > rules.maxWarnings, counted: true };
  }

  async submitWeb(
    submissionId: string | Types.ObjectId,
    studentId: Types.ObjectId,
    tenant: Types.ObjectId,
    input: { files?: unknown; renderedHtml?: unknown } = {}
  ): Promise<ISubmission> {
    const submission = await Submission.findOne({
      _id: submissionId, student: studentId, tenant, status: SubmissionStatus.IN_PROGRESS,
    }).populate('assignment');
    if (!submission) throw new Error('Submission not found or already submitted');
    const assignment = submission.assignment as unknown as IAssignment;
    if (assignment.type !== AssignmentType.WEB) throw new Error('This is not a web assignment.');

    const stack: WebStack = isWebStack(assignment.web?.stack) ? assignment.web!.stack : 'html_css';
    const sent = cleanFiles(stack, input.files);
    const files = sent.length ? sent : cleanFiles(stack, submission.webFiles);
    if (!files.some(f => f.code.trim())) throw new Error('Write your page before you submit it.');

    const renderedHtml = stack !== 'html_css' && typeof input.renderedHtml === 'string'
      ? input.renderedHtml.slice(0, 400_000) : undefined;
    const checks = evaluateWebChecks({
      stack, files, renderedHtml, requirements: (assignment.web?.requirements || []) as any,
    });
    const hasChecks = checks.some(c => c.points > 0);
    const autoWeight = hasChecks ? (assignment.web?.autoWeight ?? 50) : 0;
    const autoScore = webAutoScore(checks, assignment.totalPoints, autoWeight);

    let penalty = 0;
    let status = SubmissionStatus.SUBMITTED;
    if (assignment.dueDate && new Date() > assignment.dueDate && !(await isLmsDemoStudent(studentId))) {
      status = SubmissionStatus.LATE;
      if (assignment.lateSubmissionDeadline && new Date() <= assignment.lateSubmissionDeadline) {
        penalty = Math.round(autoScore * (assignment.lateSubmissionPenalty / 100));
      }
    }
    const finalScore = Math.max(0, autoScore - penalty);

    const updated = await Submission.findOneAndUpdate(
      { _id: submissionId, student: studentId, tenant, status: SubmissionStatus.IN_PROGRESS },
      {
        $set: {
          webFiles: files,
          code: combinedCode(files),
          language: ProgrammingLanguage.HTML,
          renderedHtml,
          webChecks: checks,
          testCaseResults: [],
          autoScore,
          // A checklist is not an executed program: never evidence of skill on its own.
          autoGradeTrusted: false,
          penaltyApplied: penalty,
          totalScore: autoScore,
          finalScore,
          percentage: assignment.totalPoints ? Math.round((finalScore / assignment.totalPoints) * 100) : 0,
          isPassing: finalScore >= assignment.passingPoints,
          status,
          submittedAt: new Date(),
          timeSpent: submission.startedAt ? Math.floor((Date.now() - submission.startedAt.getTime()) / 1000) : 0,
          shareToken: submission.shareToken || crypto.randomUUID(),
        },
      },
      { new: true }
    );
    if (!updated) throw new Error('Submission has already been submitted');

    await assignmentService.updateStats(assignment._id, tenant);
    void tellCounsellor(studentId, assignment, updated);
    if (assignment.web?.aiFeedback !== false) {
      void (async () => {
        try {
          const { reviewWebSubmissionWithAI } = await import('./aiService');
          const review = await reviewWebSubmissionWithAI({ assignment, files, checks });
          if (review) await Submission.updateOne({ _id: updated._id }, { $set: { aiReview: review } });
        } catch (e: any) {
          console.warn('[web-review] AI comments skipped:', e?.message);
        }
      })();
    }
    return updated;
  }

  // Submit MCQ answers
  async submitMCQ(
    submissionId: string | Types.ObjectId,
    studentId: Types.ObjectId,
    tenant: Types.ObjectId,
    input: SubmitMCQInput
  ): Promise<ISubmission> {
    const submission = await Submission.findOne({
      _id: submissionId,
      student: studentId,
      tenant,
      status: SubmissionStatus.IN_PROGRESS
    }).populate('assignment');

    if (!submission) {
      throw new Error('Submission not found or already submitted');
    }

    const assignment = submission.assignment as unknown as IAssignment;
    
    // Grade MCQ answers
    const mcqAnswers: IMCQAnswer[] = [];
    let totalPoints = 0;
    let earnedPoints = 0;

    for (let i = 0; i < assignment.mcqQuestions.length; i++) {
      const question = assignment.mcqQuestions[i];
      const answer = input.answers.find(a => a.questionIndex === i);
      const selectedIndex = answer?.selectedOptionIndex ?? -1;
      
      const isCorrect = selectedIndex >= 0 && 
        selectedIndex < question.options.length && 
        question.options[selectedIndex].isCorrect;

      const pointsEarned = isCorrect ? question.points : 0;
      totalPoints += question.points;
      earnedPoints += pointsEarned;

      mcqAnswers.push({
        questionIndex: i,
        selectedOptionIndex: selectedIndex,
        isCorrect,
        pointsEarned
      });
    }

    // Calculate score
    const autoScore = totalPoints > 0 
      ? Math.round((earnedPoints / totalPoints) * assignment.totalPoints)
      : 0;

    // Check late submission
    let penalty = 0;
    let status = SubmissionStatus.GRADED; // MCQ is auto-graded
    
    if (assignment.dueDate && new Date() > assignment.dueDate && !(await isLmsDemoStudent(studentId))) {
      status = SubmissionStatus.LATE;
      penalty = Math.round(autoScore * (assignment.lateSubmissionPenalty / 100));
    }

    // Update submission
    submission.mcqAnswers = mcqAnswers;
    submission.autoScore = autoScore;
    submission.penaltyApplied = penalty;
    submission.totalScore = autoScore;
    submission.finalScore = autoScore - penalty;
    submission.percentage = Math.round((submission.finalScore / assignment.totalPoints) * 100);
    submission.isPassing = submission.finalScore >= assignment.passingPoints;
    submission.status = status;
    submission.submittedAt = new Date();
    submission.gradedAt = new Date();
    submission.timeSpent = submission.startedAt 
      ? Math.floor((Date.now() - submission.startedAt.getTime()) / 1000)
      : 0;
    submission.shareToken = crypto.randomUUID();

    await submission.save();
    await assignmentService.updateStats(assignment._id, tenant);
    void tellCounsellor(studentId, assignment, submission);

    return submission;
  }

  // Submit theory/file upload
  async submitTheory(
    submissionId: string | Types.ObjectId,
    studentId: Types.ObjectId,
    tenant: Types.ObjectId,
    theoryAnswer: string
  ): Promise<ISubmission> {
    const submission = await Submission.findOne({
      _id: submissionId,
      student: studentId,
      tenant,
      status: SubmissionStatus.IN_PROGRESS
    }).populate('assignment');

    if (!submission) {
      throw new Error('Submission not found or already submitted');
    }

    const assignment = submission.assignment as unknown as IAssignment;

    // A file-upload assignment is handed in with its files (the note is optional); anything else needs words.
    if (String(assignment.type) === 'file_upload') {
      if (!submission.uploadedFiles?.length) throw new Error('Add at least one file before you submit.');
    } else if (!String(theoryAnswer || '').trim()) {
      throw new Error('Write your answer before you submit it.');
    }

    // Check late submission
    let status = SubmissionStatus.SUBMITTED;
    if (assignment.dueDate && new Date() > assignment.dueDate && !(await isLmsDemoStudent(studentId))) {
      status = SubmissionStatus.LATE;
    }

    submission.theoryAnswer = String(theoryAnswer || '');
    submission.status = status;
    submission.submittedAt = new Date();
    submission.timeSpent = submission.startedAt 
      ? Math.floor((Date.now() - submission.startedAt.getTime()) / 1000)
      : 0;
    submission.shareToken = crypto.randomUUID();

    await submission.save();
    void tellCounsellor(studentId, assignment, submission);
    return submission;
  }

  // Grade submission (for instructors)
  async grade(
    submissionId: string | Types.ObjectId,
    tenant: Types.ObjectId,
    input: GradeSubmissionInput
  ): Promise<ISubmission> {
    const submission = await Submission.findOne({
      _id: submissionId,
      tenant
    }).populate('assignment');

    if (!submission) {
      throw new Error('Submission not found');
    }

    const assignment = submission.assignment as unknown as IAssignment;

    // Calculate rubric scores
    let manualScore = input.manualScore ?? 0;
    
    if (input.rubricScores?.length) {
      submission.rubricScores = input.rubricScores.map(rs => {
        const criterion = assignment.rubric[rs.criterionIndex];
        return {
          criterionIndex: rs.criterionIndex,
          criterion: criterion?.criterion || '',
          maxPoints: criterion?.maxPoints || 0,
          pointsAwarded: rs.pointsAwarded,
          feedback: rs.feedback
        };
      });
      manualScore = submission.rubricScores.reduce((sum, rs) => sum + rs.pointsAwarded, 0);
    }

    submission.manualScore = manualScore;
    submission.totalScore = submission.autoScore + manualScore;
    submission.finalScore = submission.totalScore - submission.penaltyApplied;
    submission.percentage = Math.round((submission.finalScore / assignment.totalPoints) * 100);
    submission.isPassing = submission.finalScore >= assignment.passingPoints;
    submission.overallFeedback = input.overallFeedback;
    submission.privateFeedback = input.privateFeedback;
    submission.gradedBy = input.gradedBy;
    submission.gradedAt = new Date();
    submission.status = SubmissionStatus.GRADED;

    // Ensure shareToken exists for LinkedIn sharing
    if (!submission.shareToken) {
      submission.shareToken = crypto.randomUUID();
    }

    await submission.save();
    await assignmentService.updateStats(assignment._id, tenant);

    // An authorised grade is the evaluation of a project, and a review of a coding submission. A
    // regrade of the same attempt replaces its evidence rather than adding to it.
    scheduleAppliedEvidence({ tenantId: String(tenant), submissionId: String(submission._id), evaluation: 'REVIEWED' });

    return submission;
  }

  // Get all submissions for an assignment (for instructors)
  async getAssignmentSubmissions(
    assignmentId: string | Types.ObjectId,
    tenant: Types.ObjectId,
    options?: { status?: SubmissionStatus; page?: number; limit?: number }
  ): Promise<{ submissions: ISubmission[]; total: number }> {
    const query: any = { assignment: assignmentId, tenant };
    // Demo students' work goes to their counsellor, not the trainer's queue.
    const { lmsDemoUserIds } = await import('./lmsDemoService');
    const demoIds = await lmsDemoUserIds();
    if (demoIds.length) query.student = { $nin: demoIds };
    
    if (options?.status) {
      query.status = options.status;
    }

    const page = options?.page || 1;
    const limit = options?.limit || 50;
    const skip = (page - 1) * limit;

    const [submissions, total] = await Promise.all([
      Submission.find(query)
        .populate('student', 'name email')
        .sort({ submittedAt: -1 })
        .skip(skip)
        .limit(limit),
      Submission.countDocuments(query)
    ]);

    return { submissions, total };
  }

  // Get student's all submissions
  async getStudentSubmissions(
    studentId: Types.ObjectId,
    tenant: Types.ObjectId
  ): Promise<ISubmission[]> {
    return Submission.find({ student: studentId, tenant })
      .populate('assignment', 'title type difficulty totalPoints dueDate')
      .sort({ updatedAt: -1 });
  }

  // Get submission statistics
  async getSubmissionStats(
    assignmentId: string | Types.ObjectId,
    tenant: Types.ObjectId
  ): Promise<any> {
    const { lmsDemoUserIds } = await import('./lmsDemoService');
    const demoIds = await lmsDemoUserIds();
    const submissions = await Submission.find({
      assignment: assignmentId,
      tenant,
      ...(demoIds.length ? { student: { $nin: demoIds } } : {}),
      status: { $in: [SubmissionStatus.SUBMITTED, SubmissionStatus.GRADED, SubmissionStatus.LATE] }
    });

    const total = submissions.length;
    const graded = submissions.filter(s => s.status === SubmissionStatus.GRADED).length;
    const pending = submissions.filter(s => s.status === SubmissionStatus.SUBMITTED).length;
    const late = submissions.filter(s => s.status === SubmissionStatus.LATE).length;
    
    const scores = submissions.filter(s => s.status === SubmissionStatus.GRADED).map(s => s.finalScore);
    const avgScore = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
    const highestScore = scores.length > 0 ? Math.max(...scores) : 0;
    const lowestScore = scores.length > 0 ? Math.min(...scores) : 0;
    
    const passing = submissions.filter(s => s.isPassing).length;

    // AI hint usage across ALL attempts (including in-progress), not just finalized ones.
    const allAttempts = await Submission.find({ assignment: assignmentId, tenant }).select('aiHintsUsed').lean();
    const attemptedCount = allAttempts.length;
    const usedHintCount = allAttempts.filter((s: any) => (s.aiHintsUsed || 0) > 0).length;
    const hintUsagePercent = attemptedCount > 0 ? Math.round((usedHintCount / attemptedCount) * 100) : 0;

    return {
      total,
      graded,
      pending,
      late,
      avgScore: Math.round(avgScore * 100) / 100,
      highestScore,
      lowestScore,
      passing,
      passRate: total > 0 ? Math.round((passing / total) * 100) : 0,
      hintUsagePercent
    };
  }

  // Allow student to reattempt assignment (reset submission)
  async allowReattempt(
    submissionId: string | Types.ObjectId,
    tenant: Types.ObjectId,
    resetBy: Types.ObjectId
  ): Promise<ISubmission | null> {
    const submission = await Submission.findOne({ _id: submissionId, tenant });
    if (!submission) return null;

    // Reset the submission to allow reattempt
    submission.status = SubmissionStatus.IN_PROGRESS;
    submission.attemptNumber = (submission.attemptNumber || 1) + 1;
    submission.startedAt = new Date();
    submission.submittedAt = undefined;
    submission.gradedAt = undefined;
    submission.gradedBy = undefined;
    submission.autoScore = 0;
    submission.autoGradeTrusted = undefined;
    submission.manualScore = 0;
    submission.totalScore = 0;
    submission.finalScore = 0;
    submission.percentage = 0;
    submission.isPassing = false;
    submission.penaltyApplied = 0;
    submission.overallFeedback = '';
    submission.privateFeedback = '';
    
    // Clear answers but keep the submission record
    submission.testCaseResults = [];
    submission.mcqAnswers = [];
    submission.codeSnapshots = [];
    
    await submission.save();
    
    // Update assignment stats
    const assignment = await Assignment.findById(submission.assignment);
    if (assignment) {
      await assignmentService.updateStats(assignment._id, tenant);
    }

    return submission;
  }
}

export default new SubmissionService();
