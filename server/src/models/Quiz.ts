import mongoose, { Schema, Document } from 'mongoose';
import { TechCategory } from './Assignment';
import { CONTENT_AUDIENCES, ContentAudience, DEFAULT_CONTENT_AUDIENCE } from '../services/learnerAudience';
import { ILibraryStamp, LibraryStampSchema } from './TopicLibrary';

export interface IQuiz extends Document {
  _id: string;
  title: string;
  description: string;
  instructions?: string; // Instructions shown before quiz starts
  tenantId: string;
  createdBy: string; // Instructor ID
  archivedAt?: Date; // Set when quiz is archived; null/undefined means active
  primaryTech?: TechCategory;          // language/tech category for organizing & reuse
  courseId?: mongoose.Types.ObjectId; // Optional course reference
  subjectId?: mongoose.Types.ObjectId; // Optional subject reference
  chapterId?: mongoose.Types.ObjectId; // Optional chapter reference
  topicId?: mongoose.Types.ObjectId;   // Optional topic reference (for mastery tracking)

  /**
   * The CareerPilot Learning Unit this belongs to, if any.
   *
   * WHY A FIELD AND NOT A JOIN. A quiz belongs to at most one unit, so a join collection would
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
   * Which student population sees this quiz in its lists: LMS students, CareerPilot members,
   * or both. Separate from accessibleTo, which narrows WITHIN the LMS (everyone / batch /
   * individual). Rows written before this field existed have none and are read as 'lms'.
   */
  audience?: ContentAudience;

  /** Topic Library master or an institute's copy of one. Absent on every other quiz. */
  library?: ILibraryStamp | null;

  startDate: Date;
  endDate: Date;
  startTime: string; // HH:mm format
  endTime: string; // HH:mm format
  access: 'public' | 'private';
  accessibleTo: 'everyone' | 'batch_wise' | 'individual';
  selectedBatches?: string[]; // Batch IDs if batch_wise
  selectedStudents?: string[]; // Student IDs if individual
  questionIds?: string[]; // NEW: References to Question Bank questions
  totalQuestions: number;
  totalMarks: number;
  totalTime: number; // in minutes
  questionCount: number;
  passingMarks?: number;
  passPercentage?: number;
  negativeMarking: boolean;
  negativeMarkingValue?: number;
  shuffleQuestions: boolean;
  showAnswersAfterSubmit: boolean;
  showScoreAfterSubmit: boolean;
  allowReview: boolean;
  multipleAttempts: boolean;
  maxAttempts?: number;
  canCopyPaste: boolean;
  requireFullScreen: boolean;
  tabSwitchWarnings: boolean;
  enableCamera: boolean;
  enableMicrophone: boolean;
  warningCount: number;
  warnings: number[];
  isActive: boolean;
  isExternalQuiz?: boolean; // If true, hidden from internal student dashboard (token-access only)
  // Student-specific computed properties (optional)
  isAttempted?: boolean;
  attemptCount?: number;
  lastAttemptMarks?: number;
  lastAttemptPassed?: boolean;
  /** Last time it was given to a batch or to students (Assign, Reassign). Puts it at the top of the curriculum picker. */
  lastAssignedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const quizSchema = new Schema<IQuiz>(
  {
    title: { type: String, required: true },
    description: { type: String },
    instructions: { type: String }, // Instructions shown before quiz starts
    tenantId: { type: String, required: true },
    createdBy: { type: String, required: true },
    primaryTech: { type: String, enum: Object.values(TechCategory), index: true },
    courseId: { type: Schema.Types.ObjectId, ref: 'Course' },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject' },
    chapterId: { type: Schema.Types.ObjectId, ref: 'Chapter' },
    topicId:   { type: Schema.Types.ObjectId, ref: 'Topic' },
    /** See ICurriculum note above. Sparse: only a minority of rows will ever carry one. */
    unitCode: { type: String, trim: true, uppercase: true },
    audience: { type: String, enum: [...CONTENT_AUDIENCES], default: DEFAULT_CONTENT_AUDIENCE, index: true },
    library: { type: LibraryStampSchema, default: undefined },

    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    access: { type: String, enum: ['public', 'private'], default: 'public' },
    accessibleTo: {
      type: String,
      enum: ['everyone', 'batch_wise', 'individual'],
      default: 'everyone'
    },
    selectedBatches: [{ type: String }],
    selectedStudents: [{ type: String }],
    questionIds: [{ type: String }], // References to Question Bank questions
    totalQuestions: { type: Number, default: 0 },
    totalMarks: { type: Number, required: true },
    totalTime: { type: Number, required: true }, // minutes
    questionCount: { type: Number, default: 0 },
    passingMarks: { type: Number },
    passPercentage: { type: Number },
    negativeMarking: { type: Boolean, default: false },
    negativeMarkingValue: { type: Number },
    shuffleQuestions: { type: Boolean, default: false },
    showAnswersAfterSubmit: { type: Boolean, default: true },
    showScoreAfterSubmit: { type: Boolean, default: true },
    allowReview: { type: Boolean, default: true },
    multipleAttempts: { type: Boolean, default: false },
    maxAttempts: { type: Number },
    canCopyPaste: { type: Boolean, default: false },
    requireFullScreen: { type: Boolean, default: false },
    tabSwitchWarnings: { type: Boolean, default: true },
    enableCamera: { type: Boolean, default: false },
    enableMicrophone: { type: Boolean, default: false },
    warningCount: { type: Number, default: 0 },
    warnings: { type: [Number], default: [] }, // [50%, 75%, 90%] etc
    isActive: { type: Boolean, default: true },
    isExternalQuiz: { type: Boolean, default: false },
    archivedAt: { type: Date, default: null },
    lastAssignedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

quizSchema.index({ tenantId: 1, archivedAt: 1, endDate: 1 });
/** "Which quizzes belong to this learning unit" — the only query the binding exists to serve. */
quizSchema.index({ tenantId: 1, unitCode: 1 }, { sparse: true });
/** "Has this institute already used that library quiz" — the Topic Library tab asks it for every topic. */
quizSchema.index({ tenantId: 1, 'library.masterId': 1 }, { sparse: true });

export default mongoose.model<IQuiz>('Quiz', quizSchema);
