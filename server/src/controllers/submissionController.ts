import { Request, Response } from 'express';
import submissionService from '../services/submissionService';
import assignmentHintService from '../services/assignmentHintService';
import { SubmissionStatus } from '../models/Submission';
import { checkDeadlineGate } from '../services/assessmentDeliveryService';
import { isAssignmentAuthor, refuseLockedAssignment, refuseLockedSubmission } from './assignmentAccessGuard';
import { toStudentSubmission } from '../services/studentAssignmentView';
import Submission from '../models/Submission';
import { fileProblem, storeSubmissionFile, sendSubmissionFile, removeSubmissionFile, MAX_FILES } from '../services/submissionFileService';
/**
 * The tenant is the one the caller authenticated into. The X-Tenant-Id header is only a fallback for a
 * caller whose token carries none; it can never move a signed-in user into another tenant — which matters
 * most here, where a grade becomes Skill DNA evidence.
 */
import { callerTenant } from '../services/quizAnswerAccess';

// Extended Request interface with user and tenant
interface AuthRequest extends Request {
  user?: { id: string; role?: string; customRoleId?: string | null };
  tenantId?: string;
}

class SubmissionController {
  // Start a new submission
  async start(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const { assignmentId } = req.params;

      if (!tenantId || !userId) {
        return res.status(401).json({ message: 'Unauthorized' });
      }
      // A Foundation journey's assignment opens with its day, whoever holds the id.
      if (await refuseLockedAssignment(tenantId, userId, assignmentId, res)) return;

      // Per-batch deadline/late-policy gate (schedule row, else the assignment's baked dates).
      const gate = await checkDeadlineGate(tenantId, userId, 'assignment', assignmentId);
      if (!gate.allowed) {
        return res.status(403).json({ success: false, message: gate.reason || 'This assignment is closed.' });
      }

      const submission = await submissionService.startSubmission({
        tenant: tenantId as any,
        assignment: assignmentId as any,
        student: userId as any,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      });

      res.status(201).json({
        success: true,
        data: toStudentSubmission(submission),
        message: 'Submission started'
      });
    } catch (error) {
      console.error('Start submission error:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to start submission'
      });
    }
  }

  /**
   * The student starts another attempt. A new attempt record is made (the earlier one is kept, so the
   * roadmap day stays done and the history stays), within the assignment's own attempt limit.
   */
  async retry(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const { assignmentId } = req.params;
      if (!tenantId || !userId) return res.status(401).json({ message: 'Unauthorized' });
      if (await refuseLockedAssignment(tenantId, userId, assignmentId, res)) return;
      const gate = await checkDeadlineGate(tenantId, userId, 'assignment', assignmentId);
      if (!gate.allowed) return res.status(403).json({ success: false, message: gate.reason || 'This assignment is closed.' });

      const submission = await submissionService.startNewAttempt(tenantId as any, assignmentId as any, userId as any, {
        ipAddress: req.ip, userAgent: req.get('User-Agent'),
      });
      res.status(201).json({ success: true, data: toStudentSubmission(submission), message: 'New attempt started' });
    } catch (error) {
      res.status(400).json({ success: false, message: error instanceof Error ? error.message : 'Could not start another attempt' });
    }
  }

  /** Add files to the student's open attempt (FILE_UPLOAD assignments). */
  async uploadFiles(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const { submissionId } = req.params;
      if (!tenantId || !userId) return res.status(401).json({ message: 'Unauthorized' });
      if (await refuseLockedSubmission(tenantId, userId, submissionId, res)) return;
      const submission = await Submission.findOne({ _id: submissionId, student: userId, tenant: tenantId, status: SubmissionStatus.IN_PROGRESS });
      if (!submission) return res.status(404).json({ success: false, message: 'This attempt is not open any more.' });
      const files = ((req as any).files || []) as { originalname: string; mimetype: string; size: number; buffer: Buffer }[];
      if (!files.length) return res.status(400).json({ success: false, message: 'Choose a file to upload.' });
      if ((submission.uploadedFiles?.length || 0) + files.length > MAX_FILES) {
        return res.status(400).json({ success: false, message: `You can hand in at most ${MAX_FILES} files.` });
      }
      for (const f of files) {
        const problem = fileProblem(f.originalname, f.size);
        if (problem) return res.status(400).json({ success: false, message: problem });
      }
      for (const f of files) submission.uploadedFiles.push(await storeSubmissionFile(String(tenantId), String(submission._id), f) as any);
      await submission.save();
      res.json({ success: true, data: toStudentSubmission(submission) });
    } catch (error) {
      console.error('Upload submission files error:', error);
      res.status(400).json({ success: false, message: error instanceof Error ? error.message : 'Could not upload that file' });
    }
  }

  /** Take one file back out of the open attempt. */
  async removeFile(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const { submissionId, filename } = req.params;
      if (!tenantId || !userId) return res.status(401).json({ message: 'Unauthorized' });
      const submission = await Submission.findOne({ _id: submissionId, student: userId, tenant: tenantId, status: SubmissionStatus.IN_PROGRESS });
      if (!submission) return res.status(404).json({ success: false, message: 'This attempt is not open any more.' });
      const file = submission.uploadedFiles.find(f => f.filename === filename);
      if (!file) return res.status(404).json({ success: false, message: 'That file is not on this attempt.' });
      submission.uploadedFiles = submission.uploadedFiles.filter(f => f.filename !== filename) as any;
      await submission.save();
      await removeSubmissionFile(file).catch(() => undefined);
      res.json({ success: true, data: toStudentSubmission(submission) });
    } catch (error) {
      res.status(400).json({ success: false, message: error instanceof Error ? error.message : 'Could not remove that file' });
    }
  }

  /** Download one handed-in file: the student's own, or any for someone who grades. */
  async downloadFile(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const { submissionId, filename } = req.params;
      if (!tenantId || !userId) return res.status(401).json({ message: 'Unauthorized' });
      const grader = await isAssignmentAuthor(req.user);
      const submission = await Submission.findOne({ _id: submissionId, tenant: tenantId, ...(grader ? {} : { student: userId }) }).select('uploadedFiles').lean() as any;
      const file = submission?.uploadedFiles?.find((f: any) => f.filename === filename);
      if (!file) return res.status(404).json({ success: false, message: 'File not found' });
      await sendSubmissionFile(req, res, file);
    } catch (error) {
      if (!res.headersSent) res.status(500).json({ success: false, message: 'Could not send that file' });
    }
  }

  // Get student's current submission for an assignment
  async getMySubmission(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const { assignmentId } = req.params;

      if (!tenantId || !userId) {
        return res.status(401).json({ message: 'Unauthorized' });
      }
      // A Foundation journey's assignment opens with its day, whoever holds the id.
      if (await refuseLockedAssignment(tenantId, userId, assignmentId, res)) return;

      const submission = await submissionService.getSubmissionForAssignment(
        assignmentId,
        userId as any,
        tenantId as any
      );

      // The student's own view: never the instructor's private notes.
      res.json({ success: true, data: toStudentSubmission(submission) });
    } catch (error) {
      console.error('Get submission error:', error);
      res.status(500).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to get submission'
      });
    }
  }

  // Save code (auto-save)
  async saveCode(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const { submissionId } = req.params;
      const { code, language, files } = req.body;

      if (!tenantId || !userId) {
        return res.status(401).json({ message: 'Unauthorized' });
      }
      if (await refuseLockedSubmission(tenantId, userId, submissionId, res)) return;

      const submission = await submissionService.saveCode(
        submissionId,
        userId as any,
        tenantId as any,
        { code, language, files }
      );

      res.json({ success: true, data: toStudentSubmission(submission) });
    } catch (error) {
      console.error('Save code error:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to save code'
      });
    }
  }

  // Run code against test cases
  async runCode(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const { submissionId } = req.params;
      const { code, language } = req.body;

      if (!tenantId || !userId) {
        return res.status(401).json({ message: 'Unauthorized' });
      }
      if (await refuseLockedSubmission(tenantId, userId, submissionId, res)) return;

      const results = await submissionService.runCode(
        submissionId,
        userId as any,
        tenantId as any,
        code,
        language
      );

      res.json({ success: true, data: results });
    } catch (error) {
      console.error('Run code error:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to run code'
      });
    }
  }

  // Request an AI hint for a failing test case (quota-limited by assignment.maxAiHints)
  async getHint(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const { submissionId } = req.params;
      const { code, testCaseIndex, fail, hintLanguage } = req.body;

      if (!tenantId || !userId) {
        return res.status(401).json({ message: 'Unauthorized' });
      }
      if (await refuseLockedSubmission(tenantId, userId, submissionId, res)) return;
      if (!fail || typeof fail.expected !== 'string' || typeof fail.actual !== 'string') {
        return res.status(400).json({ success: false, message: 'Missing failing test case details' });
      }

      const result = await assignmentHintService.requestTestCaseHint({
        submissionId,
        studentId: userId as any,
        tenant: tenantId as any,
        code,
        testCaseIndex: Number(testCaseIndex) || 0,
        fail,
        hintLanguage: hintLanguage === 'te' ? 'te' : 'en',
      });

      res.json({ success: true, data: result });
    } catch (error) {
      console.error('Get AI hint error:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to get hint'
      });
    }
  }

  // Request an AI hint explaining the problem's key concept — available before
  // the student has run anything, from the Instructions view.
  async getConceptHint(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const { submissionId } = req.params;
      const { hintLanguage } = req.body;

      if (!tenantId || !userId) {
        return res.status(401).json({ message: 'Unauthorized' });
      }
      if (await refuseLockedSubmission(tenantId, userId, submissionId, res)) return;

      const result = await assignmentHintService.requestConceptHint({
        submissionId,
        studentId: userId as any,
        tenant: tenantId as any,
        hintLanguage: hintLanguage === 'te' ? 'te' : 'en',
      });

      res.json({ success: true, data: result });
    } catch (error) {
      console.error('Get AI concept hint error:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to get hint'
      });
    }
  }

  // Submit coding assignment
  async submitCoding(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const { submissionId } = req.params;

      if (!tenantId || !userId) {
        return res.status(401).json({ message: 'Unauthorized' });
      }
      if (await refuseLockedSubmission(tenantId, userId, submissionId, res)) return;

      const submission = await submissionService.submitCoding(
        submissionId,
        userId as any,
        tenantId as any,
        { code: req.body?.code, language: req.body?.language }
      );

      res.json({
        success: true,
        data: toStudentSubmission(submission),
        message: 'Assignment submitted successfully'
      });
    } catch (error) {
      console.error('Submit coding error:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to submit'
      });
    }
  }

  // The student left the workspace tab (counted when the assignment's test security asks for it)
  async tabSwitch(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      if (!tenantId || !userId) return res.status(401).json({ message: 'Unauthorized' });
      const data = await submissionService.recordTabSwitch(req.params.submissionId, userId as any, tenantId as any);
      res.json({ success: true, data });
    } catch (error) {
      res.status(400).json({ success: false, message: error instanceof Error ? error.message : 'Failed to record' });
    }
  }

  // Submit a web (frontend) assignment: all files, plus the preview's page on the JS/React stacks
  async submitWeb(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const { submissionId } = req.params;
      if (!tenantId || !userId) return res.status(401).json({ message: 'Unauthorized' });
      if (await refuseLockedSubmission(tenantId, userId, submissionId, res)) return;

      const submission = await submissionService.submitWeb(submissionId, userId as any, tenantId as any, {
        files: req.body?.files, renderedHtml: req.body?.renderedHtml,
      });
      res.json({ success: true, data: toStudentSubmission(submission), message: 'Assignment submitted successfully' });
    } catch (error) {
      console.error('Submit web error:', error);
      res.status(400).json({ success: false, message: error instanceof Error ? error.message : 'Failed to submit' });
    }
  }

  // Submit MCQ answers
  async submitMCQ(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const { submissionId } = req.params;
      const { answers } = req.body;

      if (!tenantId || !userId) {
        return res.status(401).json({ message: 'Unauthorized' });
      }
      if (await refuseLockedSubmission(tenantId, userId, submissionId, res)) return;

      const submission = await submissionService.submitMCQ(
        submissionId,
        userId as any,
        tenantId as any,
        { answers }
      );

      res.json({
        success: true,
        data: toStudentSubmission(submission),
        message: 'Quiz submitted successfully'
      });
    } catch (error) {
      console.error('Submit MCQ error:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to submit'
      });
    }
  }

  // Submit theory answer
  async submitTheory(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const { submissionId } = req.params;
      const { theoryAnswer } = req.body;

      if (!tenantId || !userId) {
        return res.status(401).json({ message: 'Unauthorized' });
      }
      if (await refuseLockedSubmission(tenantId, userId, submissionId, res)) return;

      const submission = await submissionService.submitTheory(
        submissionId,
        userId as any,
        tenantId as any,
        theoryAnswer
      );

      res.json({
        success: true,
        data: toStudentSubmission(submission),
        message: 'Answer submitted successfully'
      });
    } catch (error) {
      console.error('Submit theory error:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to submit'
      });
    }
  }

  // Grade submission (instructor)
  async grade(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const { submissionId } = req.params;
      const { rubricScores, manualScore, score, overallFeedback, feedback, privateFeedback } = req.body;

      if (!tenantId || !userId) {
        return res.status(401).json({ message: 'Unauthorized' });
      }

      // Accept both field name conventions (score/feedback or manualScore/overallFeedback)
      const resolvedManualScore = manualScore ?? score;
      const resolvedFeedback = overallFeedback ?? feedback;

      // Map rubric scores from client format {criterion, score} to server format {criterionIndex, pointsAwarded}
      let mappedRubricScores = rubricScores;
      if (rubricScores?.length && rubricScores[0].criterion !== undefined && rubricScores[0].criterionIndex === undefined) {
        mappedRubricScores = rubricScores.map((rs: any, index: number) => ({
          criterionIndex: index,
          pointsAwarded: rs.score ?? rs.pointsAwarded ?? 0,
          feedback: rs.feedback
        }));
      }

      const submission = await submissionService.grade(submissionId, tenantId as any, {
        gradedBy: userId as any,
        rubricScores: mappedRubricScores,
        manualScore: resolvedManualScore,
        overallFeedback: resolvedFeedback,
        privateFeedback
      });

      res.json({
        success: true,
        data: submission,
        message: 'Submission graded successfully'
      });
    } catch (error) {
      console.error('Grade submission error:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to grade submission'
      });
    }
  }

  // Get all submissions for an assignment (instructor)
  async getAssignmentSubmissions(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const { assignmentId } = req.params;
      const { status, page = 1, limit = 50 } = req.query;

      if (!tenantId) {
        return res.status(401).json({ message: 'Unauthorized' });
      }

      const result = await submissionService.getAssignmentSubmissions(
        assignmentId,
        tenantId as any,
        {
          status: status as SubmissionStatus,
          page: Number(page),
          limit: Number(limit)
        }
      );

      res.json({
        success: true,
        data: result.submissions,
        pagination: {
          total: result.total,
          page: Number(page),
          limit: Number(limit)
        }
      });
    } catch (error) {
      console.error('Get assignment submissions error:', error);
      res.status(500).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to get submissions'
      });
    }
  }

  // Get student's all submissions
  async getStudentSubmissions(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;

      if (!tenantId || !userId) {
        return res.status(401).json({ message: 'Unauthorized' });
      }

      const submissions = await submissionService.getStudentSubmissions(
        userId as any,
        tenantId as any
      );

      res.json({ success: true, data: submissions });
    } catch (error) {
      console.error('Get student submissions error:', error);
      res.status(500).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to get submissions'
      });
    }
  }

  // Get submission by ID (for viewing)
  async getSubmission(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const userRole = req.user?.role;
      const { submissionId } = req.params;

      if (!tenantId || !userId) {
        return res.status(401).json({ message: 'Unauthorized' });
      }

      // Admin/instructor can view any submission, students only their own
      const submission = await submissionService.getStudentSubmission(
        submissionId,
        userRole === 'admin' || userRole === 'instructor' ? undefined as any : userId as any,
        tenantId as any
      );

      if (!submission) {
        return res.status(404).json({ success: false, message: 'Submission not found' });
      }

      // Authors and graders review the whole assignment; a student gets their submission with the student view of it.
      if (await isAssignmentAuthor(req.user)) return res.json({ success: true, data: submission });
      if (await refuseLockedSubmission(tenantId, userId, submissionId, res)) return;
      res.json({ success: true, data: toStudentSubmission(submission) });
    } catch (error) {
      console.error('Get submission error:', error);
      res.status(500).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to get submission'
      });
    }
  }

  // Get submission statistics
  async getStats(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const { assignmentId } = req.params;

      if (!tenantId) {
        return res.status(401).json({ message: 'Unauthorized' });
      }

      const stats = await submissionService.getSubmissionStats(assignmentId, tenantId as any);

      res.json({ success: true, data: stats });
    } catch (error) {
      console.error('Get stats error:', error);
      res.status(500).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to get statistics'
      });
    }
  }

  // Allow student to reattempt assignment (instructor)
  async allowReattempt(req: AuthRequest, res: Response) {
    try {
      const tenantId = callerTenant(req);
      const userId = req.user?.id;
      const { submissionId } = req.params;

      if (!tenantId || !userId) {
        return res.status(401).json({ message: 'Unauthorized' });
      }

      const submission = await submissionService.allowReattempt(
        submissionId,
        tenantId as any,
        userId as any
      );

      if (!submission) {
        return res.status(404).json({ 
          success: false, 
          message: 'Submission not found' 
        });
      }

      res.json({
        success: true,
        data: submission,
        message: 'Student can now reattempt this assignment'
      });
    } catch (error) {
      console.error('Allow reattempt error:', error);
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to allow reattempt'
      });
    }
  }
}

export default new SubmissionController();
