import type { WebAssignmentConfig, WebFile, WebCheckResult, WebStack, WebColor, WebFont, WebRequirement } from '../pages/assignments/web/webStack';
import axios from 'axios';

// Create axios instance
const API_BASE_URL = process.env.REACT_APP_API_URL || '/api/v1';

const api = axios.create({
  baseURL: API_BASE_URL,
});

// Add auth interceptor
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  const tenantId = localStorage.getItem('tenantId');
  
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (tenantId) {
    config.headers['X-Tenant-Id'] = tenantId;
  }
  
  return config;
});

// Enums
export enum AssignmentType {
  CODING = 'coding',
  PROJECT = 'project',
  MCQ = 'mcq',
  THEORY = 'theory',
  SQL = 'sql',
  FILE_UPLOAD = 'file_upload',
  WEB = 'web',
  EXAM = 'exam'
}

/** One block of a pool exam: how many questions of each level to draw from one Question Pool. */
export interface PoolExamSection {
  key: string; title: string; poolId: string;
  easy: number; medium: number; hard: number; any: number; marksPerQuestion: number;
}

export interface PoolExamSettings {
  sections: PoolExamSection[];
  durationMinutes: number;
  maxAttempts: number;
  preferUnseen: boolean;
  tabSwitch: { enabled: boolean; maxWarnings: number; autoSubmit: boolean };
  blockCopyPaste: boolean;
  showResultsImmediately: boolean;
  resultsReleasedAt?: string | null;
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

export enum SubmissionStatus {
  NOT_STARTED = 'not_started',
  IN_PROGRESS = 'in_progress',
  SUBMITTED = 'submitted',
  GRADED = 'graded',
  LATE = 'late'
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

// Interfaces
export interface TestCase {
  input: string;
  expectedOutput: string;
  isHidden: boolean;
  points: number;
  description?: string;
  timeLimit?: number;
}

export interface StarterCode {
  language: ProgrammingLanguage;
  code: string;
  solutionCode?: string;
}

export interface RubricItem {
  criterion: string;
  description?: string;
  maxPoints: number;
  order?: number;
}

export interface MCQOption {
  text: string;
  isCorrect: boolean;
}

export interface MCQQuestion {
  question: string;
  options: MCQOption[];
  explanation?: string;
  points: number;
}

export interface Assignment {
  _id: string;
  tenant: string;
  title: string;
  description: string;
  instructions?: string;
  type: AssignmentType;
  difficulty: DifficultyLevel;
  primaryTech?: string;
  audience?: 'lms' | 'careerpilot' | 'all';
  topics: string[];
  tags: string[];
  totalPoints: number;
  passingPoints: number;
  status: AssignmentStatus;
  startDate?: string;
  dueDate?: string;
  // Per-student schedule-resolved delivery (set when assigned via AssessmentSchedule).
  // When source==='schedule' this window/status is authoritative, NOT the baked dueDate.
  delivery?: {
    dueAt?: string | null;
    startAt?: string | null;
    source: 'schedule' | 'baked';
    latePolicy?: 'open' | 'grace' | 'hard_lock';
    status?: 'not_started' | 'in_progress' | 'submitted' | 'graded' | 'late' | 'overdue' | 'missed';
  };
  lateSubmissionDeadline?: string;
  lateSubmissionPenalty: number;
  course?: { _id: string; name: string } | string;
  subject?: { _id: string; title: string } | string;
  chapter?: { _id: string; title: string } | string;
  batch?: { _id: string; name: string };
  accessibleTo?: 'everyone' | 'batch_wise' | 'individual';
  selectedBatches?: string[];
  selectedStudents?: string[];
  isExternalAssignment?: boolean;
  allowedLanguages: ProgrammingLanguage[];
  testCases: TestCase[];
  /** Sent to students in place of the hidden tests themselves. */
  hiddenTestCaseCount?: number;
  starterCode: StarterCode[];
  timeLimit?: number;
  memoryLimit?: number;
  mcqQuestions: MCQQuestion[];
  /** Only on an EXAM: how each student's paper is drawn from Question Pools. */
  poolExam?: PoolExamSettings;
  /** Only on a WEB assignment: design brief, starter files and checklist. */
  web?: WebAssignmentConfig;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  rubric: RubricItem[];
  maxFileSize: number;
  allowedFileTypes: string[];
  maxFiles: number;
  maxAttempts: number;
  showTestCaseResults: boolean;
  showExpectedOutput: boolean;
  showSyntaxErrors: boolean;
  enablePlagiarismCheck: boolean;
  enableCamera?: boolean;
  enableMicrophone?: boolean;
  enableHints: boolean;
  hints: string[];
  maxAiHints: number;
  isInBank: boolean;
  bankCategory?: string;
  createdBy?: { _id: string; name?: string; firstName?: string; lastName?: string; email: string };
  settings?: {
    shuffleQuestions?: boolean;
    shuffleOptions?: boolean;
    showCorrectAnswers?: boolean;
    timeLimitMinutes?: number;
    maxAttempts?: number;
    allowLateSubmission?: boolean;
    latePenaltyPercent?: number;
    security?: AssignmentSecurity;
  };
  stats: {
    totalSubmissions: number;
    completedSubmissions: number;
    averageScore: number;
    highestScore: number;
    averageTimeSpent: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface TestCaseResult {
  testCaseIndex: number;
  passed: boolean;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  executionTime: number;
  memoryUsed: number;
  error?: string;
  isHidden: boolean;
}

// Alias for TestCaseResult
export type TestResult = TestCaseResult;

export interface MCQAnswer {
  questionIndex: number;
  selectedOption: number;
  isCorrect?: boolean;
}

export interface RubricScore {
  criterion: string;
  score: number;
  feedback?: string;
}

export interface Submission {
  _id: string;
  tenant: string;
  assignment: string | Assignment;
  student: { _id: string; name: string; email: string };
  attemptNumber: number;
  status: SubmissionStatus;
  startedAt?: string;
  submittedAt?: string;
  gradedAt?: string;
  timeSpent: number;
  language?: ProgrammingLanguage;
  code?: string;
  testResults?: TestCaseResult[];
  aiHintsUsed?: number;
  aiHintLog?: { at: string; testCaseIndex: number; language: 'en' | 'te'; hintText: string }[];
  mcqAnswers?: MCQAnswer[];
  theoryAnswer?: string;
  score?: number;
  autoScore?: number;
  manualScore?: number;
  totalScore?: number;
  finalScore?: number;
  penaltyApplied?: number;
  percentage?: number;
  isPassing?: boolean;
  feedback?: string;
  rubricScores?: RubricScore[];
  shareToken?: string;
  /** A WEB assignment: every file, the checklist results, and AI comments (feedback only). */
  webFiles?: WebFile[];
  webChecks?: WebCheckResult[];
  renderedHtml?: string;
  aiReview?: string;
  tabSwitches?: number;
  /** Files handed in for a FILE_UPLOAD assignment. */
  uploadedFiles?: { filename: string; originalName: string; mimeType: string; size: number; uploadedAt: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface StudentAssignment extends Assignment {
  submission: {
    status: SubmissionStatus;
    attemptNumber: number;
    finalScore: number;
    percentage: number;
    submittedAt?: string;
  } | null;
}

export interface SubmissionStats {
  total: number;
  graded: number;
  pending: number;
  late: number;
  avgScore: number;
  highestScore: number;
  lowestScore: number;
  passing: number;
  passRate: number;
  hintUsagePercent?: number;
}

// Assignment input type for create/update
export interface AssignmentInput {
  title: string;
  description?: string;
  instructions?: string;
  type: AssignmentType;
  difficulty?: DifficultyLevel;
  primaryTech?: string;
  audience?: 'lms' | 'careerpilot' | 'all';
  topics?: string[];
  tags?: string[];
  totalPoints?: number;
  passingPoints?: number;
  startDate?: string;
  dueDate?: string;
  lateSubmissionDeadline?: string;
  lateSubmissionPenalty?: number;
  course?: string;
  batch?: string;
  allowedLanguages?: ProgrammingLanguage[];
  testCases?: TestCase[];
  starterCode?: StarterCode[];
  timeLimit?: number;
  memoryLimit?: number;
  mcqQuestions?: MCQQuestion[];
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  rubric?: RubricItem[];
  maxFileSize?: number;
  allowedFileTypes?: string[];
  maxFiles?: number;
  maxAttempts?: number;
  showTestCaseResults?: boolean;
  showExpectedOutput?: boolean;
  showSyntaxErrors?: boolean;
  enableHints?: boolean;
  hints?: string[];
  maxAiHints?: number;
  isInBank?: boolean;
  bankCategory?: string;
}

// API Response types
interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

interface PaginatedResponse<T> {
  success: boolean;
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

// Assignment API
/** Test security for the coding and web workspaces. */
export interface AssignmentSecurity {
  tabSwitch: { enabled: boolean; maxWarnings: number; autoSubmit: boolean };
  blockCopyPaste: boolean;
  blockCopyTask: boolean;
  requireFullScreen: boolean;
}

export const assignmentApi = {
  // AI Generate Coding Assignment
  generateWithAI: (data: { title: string; concept: string; language: string; difficulty: string; testCaseCount: number }) =>
    api.post<ApiResponse<any>>('/assignments/generate-ai', data),

  // AI Generate a web (frontend) assignment: brief, palette, fonts, starter files, checklist
  generateWebWithAI: (data: { title: string; concept: string; webStack: WebStack; difficulty: string }) =>
    api.post<ApiResponse<{
      description: string; instructions: string; brief: string; colors: WebColor[]; fonts: WebFont[];
      requirements: WebRequirement[]; files: WebFile[]; topics: string[];
      solutionFiles?: WebFile[]; assets?: { name: string; note?: string; url: string; replaced?: boolean }[];
      verification: { requested: number; kept: number; dropped: string[] };
    }>>('/assignments/generate-ai', data),

  // An image for a web assignment's brief; returns its path under the API
  uploadAsset: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post<ApiResponse<{ id: string; path: string; width?: number; height?: number; name: string }>>('/assignments/assets', form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },

  // Admin - Create assignment
  create: (data: AssignmentInput) =>
    api.post<ApiResponse<Assignment>>('/assignments', data),

  // Admin - Get assignment by ID
  getById: (id: string) =>
    api.get<ApiResponse<Assignment>>(`/assignments/${id}`),

  // Admin - Update assignment
  update: (id: string, data: Partial<AssignmentInput>) =>
    api.put<ApiResponse<Assignment>>(`/assignments/${id}`, data),

  // Admin - Delete assignment
  delete: (id: string) =>
    api.delete<ApiResponse<void>>(`/assignments/${id}`),

  // Admin - List assignments
  list: (params?: {
    page?: number;
    limit?: number;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    status?: AssignmentStatus;
    type?: AssignmentType;
    difficulty?: DifficultyLevel;
    course?: string;
    subject?: string;
    chapter?: string;
    batch?: string;
    createdBy?: string;
    language?: string;
    primaryTech?: string;
    audience?: string;
    topics?: string;
    search?: string;
    isInBank?: boolean;
  }) => api.get<PaginatedResponse<Assignment>>('/assignments', { params }),

  // Admin - Publish assignment
  publish: (id: string) =>
    api.post<ApiResponse<Assignment>>(`/assignments/${id}/publish`),

  // Admin - Archive assignment
  archive: (id: string) =>
    api.post<ApiResponse<Assignment>>(`/assignments/${id}/archive`),

  // Admin - Clone assignment
  clone: (id: string) =>
    api.post<ApiResponse<Assignment>>(`/assignments/${id}/clone`),

  // Admin - Get bank assignments
  getBank: (category?: string) =>
    api.get<ApiResponse<Assignment[]>>('/assignments/bank', {
      params: category ? { category } : undefined
    }),

  // Get topics
  getTopics: () =>
    api.get<ApiResponse<string[]>>('/assignments/topics'),

  // Get tags
  getTags: () =>
    api.get<ApiResponse<string[]>>('/assignments/tags'),

  // Student - Get my assignments
  getStudentAssignments: (batch?: string) =>
    api.get<ApiResponse<StudentAssignment[]>>('/assignments/student/list', {
      params: batch ? { batch } : undefined
    }),

  // Admin - Get submissions for assignment
  getSubmissions: (assignmentId: string, params?: {
    status?: SubmissionStatus;
    page?: number;
    limit?: number;
  }) => api.get<PaginatedResponse<Submission>>(`/assignments/${assignmentId}/submissions`, { params }),

  // Admin - Get assignment stats
  getStats: (assignmentId: string) =>
    api.get<ApiResponse<SubmissionStats>>(`/assignments/${assignmentId}/stats`),

  // Download assignment template
  downloadTemplate: async (type?: 'coding' | 'mcq' | 'general') => {
    const response = await fetch(`${API_BASE_URL}/assignments/template/download?type=${type || 'general'}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${localStorage.getItem('token')}`,
        'X-Tenant-Id': localStorage.getItem('tenantId') || ''
      }
    });
    
    if (!response.ok) {
      throw new Error('Failed to download template');
    }
    
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `assignment_template_${type || 'general'}.csv`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },

  // Import assignments from CSV data
  importFromCSV: (assignments: any[]) =>
    api.post<ApiResponse<{ success: any[]; failed: any[] }>>('/assignments/import', { assignments }),

  // Reports
  getOverallReports: (params: string) => api.get(`/assignments/reports/overall?${params}`),
  getByAssignmentReports: (params: string) => api.get(`/assignments/reports/by-assignment?${params}`),
  getByStudentReports: (params: string) => api.get(`/assignments/reports/by-student?${params}`),
  exportReports: (params: string) => api.get(`/assignments/reports/export?${params}`, { responseType: 'blob' }),

  // Completion reports (per-assignment / per-batch status)
  getCompletionReport: (params: string) => api.get(`/assignments/reports/completion?${params}`),
  getAssignmentCompletion: (id: string, batch?: string) =>
    api.get(`/assignments/${id}/completion${batch ? `?batch=${batch}` : ''}`),
  remindPending: (id: string, body: { studentIds?: string[]; batch?: string }) =>
    api.post(`/assignments/${id}/remind`, body),
  /** Done / Not done tab: who submitted (with late) and who did not, with batch names. */
  getDoneReport: (id: string) => api.get(`/assignments/${id}/done-report`),
};

// Submission API  
export const submissionApi = {
  // Start new submission
  startSubmission: (assignmentId: string) =>
    api.post<ApiResponse<Submission>>(`/assignments/${assignmentId}/start`),

  // Start another attempt after handing one in (within the assignment's attempt limit)
  retry: (assignmentId: string) =>
    api.post<ApiResponse<Submission>>(`/assignments/${assignmentId}/retry`),

  // Files for a FILE_UPLOAD assignment
  uploadFiles: (submissionId: string, files: File[]) => {
    const form = new FormData();
    files.forEach(f => form.append('files', f));
    return api.post<ApiResponse<Submission>>(`/assignments/submissions/${submissionId}/files`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  removeFile: (submissionId: string, filename: string) =>
    api.delete<ApiResponse<Submission>>(`/assignments/submissions/${submissionId}/files/${encodeURIComponent(filename)}`),
  /** Download a handed-in file (the student's own, or any for a grader) and save it. */
  downloadFile: async (submissionId: string, file: { filename: string; originalName: string }) => {
    const r = await api.get(`/assignments/submissions/${submissionId}/files/${encodeURIComponent(file.filename)}`, { responseType: 'blob' });
    const url = URL.createObjectURL(r.data as Blob);
    const a = document.createElement('a');
    a.href = url; a.download = file.originalName; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  },

  // Get my submission for an assignment
  getMySubmission: (assignmentId: string) =>
    api.get<ApiResponse<Submission | null>>(`/assignments/${assignmentId}/my-submission`),

  // Get my assignments (student view)
  getMyAssignments: () =>
    api.get<ApiResponse<Assignment[]>>('/assignments/student/list'),

  // Save code (auto-save)
  saveCode: (submissionId: string, data: { code: string; language: ProgrammingLanguage }) =>
    api.post<ApiResponse<Submission>>(`/assignments/submissions/${submissionId}/save-code`, data),

  // Save every file of a web assignment
  saveWeb: (submissionId: string, files: WebFile[]) =>
    api.post<ApiResponse<Submission>>(`/assignments/submissions/${submissionId}/save-code`, { code: '', language: 'html', files }),

  // Hand in a web assignment (renderedHtml: the preview's page, for the JavaScript and React stacks)
  submitWeb: (submissionId: string, data: { files: WebFile[]; renderedHtml?: string }) =>
    api.post<ApiResponse<Submission>>(`/assignments/submissions/${submissionId}/submit-web`, data),

  // The student left the workspace tab
  tabSwitch: (submissionId: string) =>
    api.post<ApiResponse<{ tabSwitches: number; maxWarnings: number; autoSubmit: boolean; counted: boolean }>>(`/assignments/submissions/${submissionId}/tab-switch`),

  // Run code
  runCode: (submissionId: string, data: { code: string; language: ProgrammingLanguage }) =>
    api.post<ApiResponse<{ results: TestResult[]; allPassed: boolean; compilationError?: string; stdout?: string; runtimeError?: string }>>(
      `/assignments/submissions/${submissionId}/run`,
      data
    ),

  // Request an AI hint for a failing test case (quota-limited by assignment.maxAiHints)
  getHint: (submissionId: string, data: {
    code: string;
    testCaseIndex: number;
    fail: { input: string; expected: string; actual: string };
    hintLanguage: 'en' | 'te';
  }) =>
    api.post<ApiResponse<{ hint: string; hintsUsed: number; maxHints: number }>>(
      `/assignments/submissions/${submissionId}/hint`,
      data
    ),

  // Request an AI hint explaining the problem's key concept (before running anything)
  getConceptHint: (submissionId: string, data: { hintLanguage: 'en' | 'te' }) =>
    api.post<ApiResponse<{ hint: string; hintsUsed: number; maxHints: number }>>(
      `/assignments/submissions/${submissionId}/concept-hint`,
      data
    ),

  // Submit coding assignment
  submitCoding: (submissionId: string, data: { code: string; language: ProgrammingLanguage }) =>
    api.post<ApiResponse<Submission>>(`/assignments/submissions/${submissionId}/submit-coding`, data),

  // Submit MCQ
  submitMCQ: (submissionId: string, answers: { questionIndex: number; selectedOption: number }[]) =>
    api.post<ApiResponse<Submission>>(`/assignments/submissions/${submissionId}/submit-mcq`, {
      answers
    }),

  // Submit theory/file upload
  submitTheory: (submissionId: string, theoryAnswer: string) =>
    api.post<ApiResponse<Submission>>(`/assignments/submissions/${submissionId}/submit-theory`, {
      theoryAnswer
    }),

  // Get submission by ID
  getSubmission: (submissionId: string) =>
    api.get<ApiResponse<Submission>>(`/assignments/submissions/${submissionId}`),

  // Get all my submissions
  getMySubmissions: () =>
    api.get<ApiResponse<Submission[]>>('/assignments/student/submissions'),

  // Admin - Grade submission
  grade: (submissionId: string, data: {
    score: number;
    feedback?: string;
    rubricScores?: { criterion: string; score: number }[];
  }) => api.post<ApiResponse<Submission>>(`/assignments/submissions/${submissionId}/grade`, data),
  
  // Admin - Allow re-attempt (reset submission)
  allowReattempt: (submissionId: string) =>
    api.post<ApiResponse<Submission>>(`/assignments/submissions/${submissionId}/allow-reattempt`)
};

export default assignmentApi;
