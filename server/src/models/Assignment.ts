import mongoose, { Document, Schema, Types } from 'mongoose';
import { CONTENT_AUDIENCES, ContentAudience, DEFAULT_CONTENT_AUDIENCE } from '../services/learnerAudience';
import { ILibraryStamp, LibraryStampSchema } from './TopicLibrary';

// Enums
export enum AssignmentType {
  CODING = 'coding',
  PROJECT = 'project',
  MCQ = 'mcq',
  THEORY = 'theory',
  SQL = 'sql',
  FILE_UPLOAD = 'file_upload',
  WEB = 'web',
  /** A paper drawn per student from Question Pools — see IPoolExam. */
  EXAM = 'exam'
}

export enum DifficultyLevel {
  BEGINNER = 'beginner',
  EASY = 'easy',
  MEDIUM = 'medium',
  HARD = 'hard',
  EXPERT = 'expert'
}

export enum AssignmentStatus {
  DRAFT = 'draft',
  PUBLISHED = 'published',
  ARCHIVED = 'archived'
}

export enum ProgrammingLanguage {
  JAVASCRIPT = 'javascript',
  TYPESCRIPT = 'typescript',
  PYTHON = 'python',
  JAVA = 'java',
  CPP = 'cpp',
  C = 'c',
  CSHARP = 'csharp',
  GO = 'go',
  RUST = 'rust',
  SQL = 'sql',
  HTML = 'html',
  CSS = 'css'
}

// Primary "language / tech" category for organizing & reusing assignments.
// Distinct from allowedLanguages (which is "what a student may submit in").
export enum TechCategory {
  JAVA = 'java',
  JAVASCRIPT = 'javascript',
  TYPESCRIPT = 'typescript',
  HTML_CSS = 'html_css',
  REACT = 'react',
  PYTHON = 'python',
  SQL = 'sql',
  CPP = 'cpp',
  C = 'c',
  CSHARP = 'csharp',
  GO = 'go',
  RUST = 'rust',
  DSA = 'dsa',
  OTHER = 'other'
}

// Interfaces for embedded documents
export interface ITestCase {
  input: string;
  expectedOutput: string;
  isHidden: boolean;
  weight: number;
  description?: string;
  timeLimit?: number; // in ms
}

export interface IStarterCode {
  language: ProgrammingLanguage;
  code: string;
  solutionCode?: string; // For reference/auto-grading
}

export interface IRubricItem {
  criterion: string;
  description: string;
  maxPoints: number;
  order: number;
}

export interface IMCQOption {
  text: string;
  isCorrect: boolean;
}

export interface IMCQQuestion {
  question: string;
  options: IMCQOption[];
  explanation?: string;
  points: number;
}

/**
 * A web (frontend) assignment's design brief, starter files and checklist. Only on type WEB.
 *
 * The brief is what a designer would hand a developer: the mockups to match, the images to use, the
 * colours and fonts, and a checklist of what the page must have. Each checklist line carries one
 * automatic check (services/webAssignment/webChecks.ts); the trainer's rubric marks the rest.
 */
export interface IWebAsset { url: string; name: string; note?: string }
export interface IWebColor { name: string; hex: string }
export interface IWebFont { family: string; weights: string }
export interface IWebRequirement {
  id: string;
  text: string;
  kind: 'element' | 'text' | 'image' | 'color' | 'font' | 'responsive' | 'source';
  selector?: string;
  value?: string;
  min?: number;
  points: number;
}
export interface IWebAssignment {
  stack: 'html_css' | 'html_css_js' | 'bootstrap' | 'react';
  files: { name: string; code: string }[];
  brief: string;
  referenceImages: IWebAsset[];
  assets: IWebAsset[];
  colors: IWebColor[];
  fonts: IWebFont[];
  requirements: IWebRequirement[];
  /** Share of the total points the checklist gives (0–100); the rubric gives the rest. */
  autoWeight: number;
  /** AI writes comments on the submitted code (never changes the mark). */
  aiFeedback: boolean;
}

// Main Assignment Interface
/**
 * One block of a pool exam — "3 from the Java Coding Pool: 1 easy, 1 medium, 1 hard, 20 marks each".
 *
 * BALANCED BY LEVEL. A section asks for a number of questions at each level, plus optionally some
 * at any level, so two students never get papers of very different difficulty from the same rule.
 * Every student gets their own draw; see the exam attempt for how it is frozen.
 */
export interface IPoolExamSection {
  key: string;
  title: string;
  poolId: Types.ObjectId;
  easy: number;
  medium: number;
  hard: number;
  /** Drawn from whatever is left in the pool after the per-level picks. */
  any: number;
  marksPerQuestion: number;
}

export interface IPoolExam {
  sections: IPoolExamSection[];
  /** Minutes from Start; 0 = untimed. */
  durationMinutes: number;
  /** 0 = unlimited. Each attempt is a fresh draw. */
  maxAttempts: number;
  /** When a pool is reused, draw questions this student has not had before, where the pool allows. */
  preferUnseen: boolean;
  tabSwitch: { enabled: boolean; maxWarnings: number; autoSubmit: boolean };
  blockCopyPaste: boolean;
  /** Off: students see only "submitted" until an admin releases results. */
  showResultsImmediately: boolean;
  resultsReleasedAt?: Date | null;
}

/** The assignment form's settings. 0 means "no limit" for both numbers. */
export interface IAssignmentSettings {
  timeLimitMinutes: number;
  maxAttempts: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showCorrectAnswers: boolean;
  allowLateSubmission: boolean;
  latePenaltyPercent: number;
  /** Test security for the coding and web workspaces. Missing on older assignments: see securityOf. */
  security?: IAssignmentSecurity;
}

export interface IAssignmentSecurity {
  /** Leaving the tab is counted; after maxWarnings the next leave can hand the work in. */
  tabSwitch: { enabled: boolean; maxWarnings: number; autoSubmit: boolean };
  /** Nothing can be pasted into the editor except what the student copied inside the workspace. */
  blockCopyPaste: boolean;
  /** The task text cannot be selected or copied out. */
  blockCopyTask: boolean;
  /** The workspace asks for full screen. */
  requireFullScreen: boolean;
}

export interface IAssignment extends Document {
  _id: Types.ObjectId;
  tenant: Types.ObjectId;
  
  // Basic Info
  title: string;
  description: string;
  instructions: string;
  type: AssignmentType;
  
  // Classification
  difficulty: DifficultyLevel;
  primaryTech?: TechCategory;  // language/tech category for organizing & reuse

  /**
   * The CareerPilot Learning Unit this belongs to, if any.
   *
   * WHY A FIELD AND NOT A JOIN. An assignment belongs to at most one unit, so a join collection would
   * add a second place for that fact to live and a second thing to keep in step. It also mirrors
   * exactly how LearningContentLibrary binds, which means one rule for an author to learn rather
   * than two.
   *
   * OPTIONAL, AND EVERY EXISTING ROW IS VALID WITHOUT IT. Nothing reads it unless a unit asks,
   * and no existing screen, query or index changes behaviour because it is absent. The legacy
   * courseId / subjectId / chapterId / topicId hooks above are untouched and keep working
   * — this sits beside them for the curriculum CareerPilot actually teaches.
   */
  unitCode?: string;

  /**
   * Which student population sees this assignment in its lists: LMS students, CareerPilot
   * members, or both. Separate from accessibleTo, which narrows WITHIN the LMS. Rows written
   * before this field existed have none and are read as 'lms'.
   */
  audience?: ContentAudience;
  /** Topic Library master or an institute's copy of one. Absent on every other assignment. */
  library?: ILibraryStamp | null;
  topics: string[];
  tags: string[];

  // Points & Grading
  totalPoints: number;
  passingPoints: number;
  
  // Schedule
  status: AssignmentStatus;
  startDate?: Date;
  dueDate?: Date;
  lateSubmissionDeadline?: Date;
  lateSubmissionPenalty: number; // Percentage penalty
  
  // Assignment Scope
  course?: Types.ObjectId;
  subject?: Types.ObjectId;
  chapter?: Types.ObjectId;
  batch?: Types.ObjectId;

  // Access Control
  accessibleTo?: 'everyone' | 'batch_wise' | 'individual';
  selectedBatches?: string[];
  selectedStudents?: string[];
  isExternalAssignment?: boolean; // token/link-based, not shown on dashboard
  
  // Coding Assignment Fields
  allowedLanguages: ProgrammingLanguage[];
  testCases: ITestCase[];
  starterCode: IStarterCode[];
  timeLimit: number; // Overall time limit in minutes
  memoryLimit: number; // in MB
  
  /** Only for type EXAM: how each student's paper is drawn from Question Pools, and the exam rules. */
  poolExam?: IPoolExam;

  /** Only for type WEB: the design brief, starter files and checklist. */
  web?: IWebAssignment;

  // MCQ Fields
  mcqQuestions: IMCQQuestion[];
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  
  // Theory/File Upload Fields
  rubric: IRubricItem[];
  maxFileSize: number; // in MB
  allowedFileTypes: string[];
  maxFiles: number;
  
  // Settings
  maxAttempts: number;
  /** What the assignment form sets. maxAttempts and the shuffles are mirrored to the fields above, which grading reads. */
  settings?: IAssignmentSettings;
  comparisonMode?: 'lenient' | 'exact' | 'case_insensitive' | 'numeric'; // how test output is compared
  showTestCaseResults: boolean;
  showExpectedOutput: boolean;
  showSyntaxErrors: boolean;
  enablePlagiarismCheck: boolean;
  enableHints: boolean;
  hints: string[];
  maxAiHints: number; // Max AI hint requests a student may use per attempt on this assignment
  enableCamera: boolean;
  enableMicrophone: boolean;
  
  // Bank
  isInBank: boolean;
  bankCategory?: string;
  
  // Metadata
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  /** Last time it was given to a batch or to students. Puts it at the top of the curriculum picker. */
  lastAssignedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  
  // Statistics (cached for performance)
  stats: {
    totalSubmissions: number;
    completedSubmissions: number;
    averageScore: number;
    highestScore: number;
    averageTimeSpent: number;
  };
}

// Schema
const TestCaseSchema = new Schema<ITestCase>({
  input: { type: String, default: '' },
  expectedOutput: { type: String, required: true },
  isHidden: { type: Boolean, default: false },
  weight: { type: Number, default: 1 },
  description: { type: String },
  timeLimit: { type: Number, default: 5000 }
}, { _id: false });

const StarterCodeSchema = new Schema<IStarterCode>({
  language: { type: String, enum: Object.values(ProgrammingLanguage), required: true },
  code: { type: String, default: '' },
  solutionCode: { type: String }
}, { _id: false });

const RubricItemSchema = new Schema<IRubricItem>({
  criterion: { type: String, required: true },
  description: { type: String, default: '' },
  maxPoints: { type: Number, required: true },
  order: { type: Number, default: 0 }
}, { _id: false });

const MCQOptionSchema = new Schema<IMCQOption>({
  text: { type: String, required: true },
  isCorrect: { type: Boolean, default: false }
}, { _id: false });

const MCQQuestionSchema = new Schema<IMCQQuestion>({
  question: { type: String, required: true },
  options: [MCQOptionSchema],
  explanation: { type: String },
  points: { type: Number, default: 1 }
}, { _id: false });

const AssignmentSchema = new Schema<IAssignment>({
  tenant: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  
  // Basic Info
  title: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  instructions: { type: String, default: '' },
  type: { type: String, enum: Object.values(AssignmentType), required: true },
  
  // Classification
  difficulty: { type: String, enum: Object.values(DifficultyLevel), default: DifficultyLevel.MEDIUM },
  primaryTech: { type: String, enum: Object.values(TechCategory), index: true },
    /** See IAssignment note above. Sparse: only a minority of rows will ever carry one. */
    unitCode: { type: String, trim: true, uppercase: true },
  audience: { type: String, enum: [...CONTENT_AUDIENCES], default: DEFAULT_CONTENT_AUDIENCE, index: true },
  library: { type: LibraryStampSchema, default: undefined },
  topics: [{ type: String, trim: true }],
  tags: [{ type: String, trim: true }],
  
  // Points & Grading
  totalPoints: { type: Number, required: true, default: 100 },
  passingPoints: { type: Number, default: 40 },
  
  // Schedule
  status: { type: String, enum: Object.values(AssignmentStatus), default: AssignmentStatus.DRAFT },
  startDate: { type: Date },
  dueDate: { type: Date },
  lateSubmissionDeadline: { type: Date },
  lateSubmissionPenalty: { type: Number, default: 0 },
  
  // Assignment Scope
  course: { type: Schema.Types.ObjectId, ref: 'Course', index: true },
  subject: { type: Schema.Types.ObjectId, ref: 'Subject', index: true },
  chapter: { type: Schema.Types.ObjectId, ref: 'Chapter', index: true },
  batch: { type: Schema.Types.ObjectId, ref: 'Batch', index: true },

  // Access Control
  // Batch-wise with no batches = nobody yet: an assignment reaches students only once it is assigned.
  // 'everyone' is kept for external (link) assignments and old rows; it delivers to no LMS student.
  accessibleTo: { type: String, enum: ['everyone', 'batch_wise', 'individual'], default: 'batch_wise' },
  selectedBatches: [{ type: String }],
  selectedStudents: [{ type: String }],
  isExternalAssignment: { type: Boolean, default: false },
  
  // Coding Assignment Fields
  allowedLanguages: [{ type: String, enum: Object.values(ProgrammingLanguage) }],
  testCases: [TestCaseSchema],
  starterCode: [StarterCodeSchema],
  timeLimit: { type: Number, default: 60 },
  memoryLimit: { type: Number, default: 256 },
  
  // MCQ Fields
  mcqQuestions: [MCQQuestionSchema],
  shuffleQuestions: { type: Boolean, default: false },
  shuffleOptions: { type: Boolean, default: false },
  
  poolExam: {
    type: new Schema({
      sections: {
        type: [new Schema({
          key: { type: String, required: true },
          title: { type: String, default: '' },
          poolId: { type: Schema.Types.ObjectId, ref: 'QuestionPool', required: true },
          easy: { type: Number, default: 0, min: 0 },
          medium: { type: Number, default: 0, min: 0 },
          hard: { type: Number, default: 0, min: 0 },
          any: { type: Number, default: 0, min: 0 },
          marksPerQuestion: { type: Number, default: 1, min: 0 },
        }, { _id: false })],
        default: [],
      },
      durationMinutes: { type: Number, default: 60, min: 0 },
      maxAttempts: { type: Number, default: 1, min: 0 },
      preferUnseen: { type: Boolean, default: true },
      tabSwitch: {
        enabled: { type: Boolean, default: true },
        maxWarnings: { type: Number, default: 3, min: 1 },
        autoSubmit: { type: Boolean, default: true },
      },
      blockCopyPaste: { type: Boolean, default: true },
      showResultsImmediately: { type: Boolean, default: false },
      resultsReleasedAt: { type: Date, default: null },
    }, { _id: false }),
    default: undefined,
  },

  web: {
    type: new Schema({
      stack: { type: String, enum: ['html_css', 'html_css_js', 'bootstrap', 'react'], default: 'html_css' },
      files: { type: [new Schema({ name: { type: String, required: true }, code: { type: String, default: '' } }, { _id: false })], default: [] },
      brief: { type: String, default: '' },
      referenceImages: { type: [new Schema({ url: { type: String, required: true }, name: { type: String, default: '' }, note: String }, { _id: false })], default: [] },
      assets: { type: [new Schema({ url: { type: String, required: true }, name: { type: String, default: '' }, note: String }, { _id: false })], default: [] },
      colors: { type: [new Schema({ name: { type: String, default: '' }, hex: { type: String, required: true } }, { _id: false })], default: [] },
      fonts: { type: [new Schema({ family: { type: String, required: true }, weights: { type: String, default: '400;700' } }, { _id: false })], default: [] },
      requirements: {
        type: [new Schema({
          id: { type: String, required: true },
          text: { type: String, required: true },
          kind: { type: String, enum: ['element', 'text', 'image', 'color', 'font', 'responsive', 'source'], required: true },
          selector: String,
          value: String,
          min: Number,
          points: { type: Number, default: 1, min: 0 },
        }, { _id: false })],
        default: [],
      },
      autoWeight: { type: Number, default: 50, min: 0, max: 100 },
      aiFeedback: { type: Boolean, default: true },
    }, { _id: false }),
    default: undefined,
  },

  // Theory/File Upload Fields
  rubric: [RubricItemSchema],
  maxFileSize: { type: Number, default: 10 },
  allowedFileTypes: [{ type: String }],
  maxFiles: { type: Number, default: 5 },
  
  // Settings
  maxAttempts: { type: Number, default: 3 },
  settings: {
    type: new Schema({
      timeLimitMinutes: { type: Number, default: 0, min: 0 },
      maxAttempts: { type: Number, default: 0, min: 0 },
      shuffleQuestions: { type: Boolean, default: false },
      shuffleOptions: { type: Boolean, default: false },
      showCorrectAnswers: { type: Boolean, default: false },
      allowLateSubmission: { type: Boolean, default: false },
      latePenaltyPercent: { type: Number, default: 0, min: 0, max: 100 },
      security: {
        type: new Schema({
          tabSwitch: {
            enabled: { type: Boolean, default: false },
            maxWarnings: { type: Number, default: 3, min: 1, max: 50 },
            autoSubmit: { type: Boolean, default: false },
          },
          blockCopyPaste: { type: Boolean, default: true },
          blockCopyTask: { type: Boolean, default: false },
          requireFullScreen: { type: Boolean, default: false },
        }, { _id: false }),
        default: undefined,
      },
    }, { _id: false }),
    default: undefined,
  },
  comparisonMode: { type: String, enum: ['lenient', 'exact', 'case_insensitive', 'numeric'], default: 'lenient' },
  showTestCaseResults: { type: Boolean, default: true },
  showExpectedOutput: { type: Boolean, default: false },
  showSyntaxErrors: { type: Boolean, default: true },
  enablePlagiarismCheck: { type: Boolean, default: false },
  enableHints: { type: Boolean, default: false },
  hints: [{ type: String }],
  maxAiHints: { type: Number, default: 3, min: 1, max: 10 },
  enableCamera: { type: Boolean, default: false },
  enableMicrophone: { type: Boolean, default: false },
  
  // Bank
  isInBank: { type: Boolean, default: false },
  bankCategory: { type: String },
  
  // Metadata
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  lastAssignedAt: { type: Date, default: null },
  
  // Statistics
  stats: {
    totalSubmissions: { type: Number, default: 0 },
    completedSubmissions: { type: Number, default: 0 },
    averageScore: { type: Number, default: 0 },
    highestScore: { type: Number, default: 0 },
    averageTimeSpent: { type: Number, default: 0 }
  }
}, {
  timestamps: true
});

// Indexes
AssignmentSchema.index({ tenant: 1, status: 1 });
AssignmentSchema.index({ tenant: 1, batch: 1, status: 1 });
AssignmentSchema.index({ tenant: 1, course: 1, status: 1 });
/** "Has this institute already used that library assignment" — asked for every topic by the Topic Library tab. */
AssignmentSchema.index({ tenant: 1, 'library.masterId': 1 }, { sparse: true });
AssignmentSchema.index({ tenant: 1, type: 1, difficulty: 1 });
AssignmentSchema.index({ tenant: 1, isInBank: 1, bankCategory: 1 });
AssignmentSchema.index({ topics: 1 });
AssignmentSchema.index({ tags: 1 });
/** Which exams draw on a pool — asked before a pool may be deleted. */
AssignmentSchema.index({ 'poolExam.sections.poolId': 1 }, { sparse: true });
/**
 * "Which assignments belong to this learning unit" — the only query the binding serves.
 *
 * ON `tenant`, NOT `tenantId`. Assignment scopes by an ObjectId ref while Quiz and every
 * CareerPilot model use a String `tenantId`, and the first version of this index used the
 * String — indexing a field Assignment does not have. Nothing errored: the query simply
 * matched nothing, every time, which is precisely the failure CurriculumDayUnit warned about
 * when it chose its own tenant type.
 */
AssignmentSchema.index({ tenant: 1, unitCode: 1 }, { sparse: true });

export default mongoose.model<IAssignment>('Assignment', AssignmentSchema);
