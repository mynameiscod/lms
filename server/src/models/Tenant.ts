import mongoose, { Schema, Document } from 'mongoose';

export interface ITenantSettings {
  // Default Assignment Settings
  showExpectedOutput: boolean; // Default for new assignments
  showTestCaseResults: boolean; // Default for new assignments
  maxAttempts: number; // Default max attempts for assignments
  enablePlagiarismCheck: boolean; // Default plagiarism check setting
}

export interface IStudentFeatures {
  dashboard: boolean;
  myCourse: boolean;
  topicHub?: boolean;
  attendance: boolean;
  quizzes: boolean;
  assignments: boolean;
  mockInterviews: boolean;
  codingSnippets?: boolean;
  classHub?: boolean;
  feeDetails?: boolean;
  scheduledInterviews?: boolean;
  resumeBuilder?: boolean;
  learningPlan?: boolean;
  // Newer student-facing modules
  thinkingLab?: boolean;
  speakingPractice?: boolean;
  jobTracker?: boolean;
  aiMentor?: boolean;
  projectBuilder?: boolean;
  resourceLibrary?: boolean;
  codePlayground?: boolean;
  careerProfile?: boolean;
  aiCommunicationLab?: boolean;
  liveClasses?: boolean;
  collegePortal?: boolean;
  myApplications?: boolean;
  alumniDirectory?: boolean;
  // Menu items that used to have no switch
  myTasks?: boolean;
  applyLeave?: boolean;
  interviewExperiences?: boolean;
  questionBooks?: boolean;
  drives?: boolean;
  myPractice?: boolean;
  codingPractice?: boolean;
  codeVisualizer?: boolean;
  myProject?: boolean;
  referEarn?: boolean;
}

/** The CareerPilot student's menu: false = hidden by the admin. */
export interface ICareerPilotFeatures {
  plan?: boolean; roadmap?: boolean; practice?: boolean; coding?: boolean; playground?: boolean; thinkingLab?: boolean;
  communication?: boolean; interview?: boolean; experiences?: boolean; questionBooks?: boolean; mentor?: boolean;
  companies?: boolean; news?: boolean; resume?: boolean; progress?: boolean; industryConnect?: boolean; support?: boolean; aptitude?: boolean; reasoning?: boolean;
}

// Platform-level module gates set by SUPER_ADMIN (applies to ALL roles in the tenant)
export interface ITenantModules {
  courses: boolean;          // Courses, Course Mgmt, My Course, Topic Hub
  attendance: boolean;       // Entire attendance module
  quizzes: boolean;          // Entire quiz module
  assignments: boolean;      // Entire assignments module
  classRecordings: boolean;  // Class recordings + Class Hub
  codeAssessments: boolean;  // Code snippets / assessments
  mockInterviews: boolean;   // Mock interviews
  placement: boolean;        // CRT: Placement drives, alumni, student applications
  leads: boolean;            // CRM / Leads module
  marketing: boolean;        // Marketing module
  feeManagement: boolean;    // Fee Management — seat reservations, payments, receipts
  thinkingLab?: boolean;     // Logical Thinking Lab
  speakingPractice?: boolean;// Speaking Practice
  resourceLibrary?: boolean; // Project / Resource Library
  careerPilot?: boolean;     // CareerPilot suite: AI Mentor, Job Tracker, Project Builder, Career Profile
  aiCommunicationLab?: boolean; // AI Communication Lab (daily self-intro practice)
  // Added 2026-10-09. No schema default: until saved, each follows its parent module
  // (config/tenantModules.ts MODULE_PARENT) — read through effectiveModules(), never directly.
  skillAssessment?: boolean;
  cpMembers?: boolean;
  cpSetup?: boolean;
  cpPathways?: boolean;
  cpCareerMap?: boolean;
  cpAssessment?: boolean;
  cpContent?: boolean;
  cpRoadmap?: boolean;
  cpPractice?: boolean;
  cpRewards?: boolean;
  crmPipeline?: boolean;
  crmReports?: boolean;
  crmSalesTeams?: boolean;
  crmLeadReport?: boolean;
  crmAutomation?: boolean;
  crmSources?: boolean;
  crmCalling?: boolean;
  crmSalesContent?: boolean;
  crmArchive?: boolean;
  crmDemoBooking?: boolean;
  crmWebsiteAnalytics?: boolean;
  whatsapp?: boolean;
  learningPlans?: boolean;
  certificates?: boolean;
  weeklyReports?: boolean;
  placementProgram?: boolean;
  interviewHub?: boolean;
  liveClasses?: boolean;
  problemBank?: boolean;
  practicePass?: boolean;
  codeVisualizer?: boolean;
  techBattles?: boolean;
  hackathons?: boolean;
  // Institute-admin menu (see ADMIN_MODULES): unset reads as ON for institutes that existed before.
  userManagement?: boolean;
  rolesManagement?: boolean;
  batchManagement?: boolean;
  notifications?: boolean;
  concerns?: boolean;
  employees?: boolean;
  expenses?: boolean;
  aiSpend?: boolean;
  apiLogs?: boolean;
  integrations?: boolean;
  branding?: boolean;
  studentFeatures?: boolean;
}

// College-specific information (only populated when type = 'college')
export interface ICollegeInfo {
  universityName?: string;
  collegeCode?: string;
  collegeType?: 'engineering' | 'arts' | 'polytechnic' | 'management' | 'other';
  accreditation?: string;       // e.g. "NAAC-A+", "NBA"
  establishedYear?: number;
  totalStrength?: number;
  address?: {
    city?: string;
    state?: string;
    pincode?: string;
    country?: string;
  };
  placementOfficerEmail?: string;
  placementOfficerPhone?: string;
}

// Per-tenant fee-receipt configuration (all optional — falls back to defaults)
export interface IReceiptSettings {
  instituteName?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  logoUrl?: string;
  signatureUrl?: string;
  authorizedSignatory?: string;
  tagline?: string;
  receiptPrefix?: string;
  defaultMode?: string;
  defaultMentor?: string;
  upiId?: string;
  qrUrl?: string;
  showQr?: boolean;
  notes?: string[];
  socials?: { label: string; url: string }[];
}

// White-label branding (all optional — existing tenants get safe defaults)
export interface IBranding {
  primaryColor?: string;        // e.g. "#6650d8"
  secondaryColor?: string;      // e.g. "#38bdf8"
  portalTitle?: string;         // Shown in browser tab & nav header
  welcomeMessage?: string;      // Shown on student login
  faviconUrl?: string;
  coverImageUrl?: string;
  hideCodeBegunBranding?: boolean;
  customDomain?: string;        // e.g. "lms.stmarys.edu"
  customDomainVerifiedAt?: Date | null; // set when DNS was checked to point at the platform
}

export interface ITenant extends Document {
  name: string;
  description?: string;
  slug: string;
  logo?: string;
  website?: string;
  adminId: mongoose.Types.ObjectId;
  isActive: boolean;
  type: 'institute' | 'college' | 'corporate' | 'codebegun';
  subscriptionPlan: 'free' | 'pro' | 'enterprise';
  /** Plan limits set by the platform administrator; blank = unlimited (services/tenantLimits). */
  limits?: { maxStudents?: number | null; maxStaff?: number | null; aiBudgetInrMonthly?: number | null };
  settings: ITenantSettings;
  studentFeatures: IStudentFeatures;
  careerPilotFeatures?: ICareerPilotFeatures;
  modules: ITenantModules;
  collegeInfo?: ICollegeInfo;
  branding?: IBranding;
  receipt?: IReceiptSettings;
  createdAt: Date;
  updatedAt: Date;
}

const TenantSchema: Schema = new Schema(
  {
    name: { 
      type: String, 
      required: true,
      trim: true 
    },
    description: { 
      type: String,
      trim: true 
    },
    slug: { 
      type: String, 
      required: true, 
      unique: true,
      lowercase: true,
      trim: true 
    },
    logo: { 
      type: String 
    },
    website: { 
      type: String 
    },
    adminId: { 
      type: mongoose.Types.ObjectId, 
      ref: 'User', 
      required: true 
    },
    isActive: { 
      type: Boolean, 
      default: true 
    },
    type: {
      type: String,
      enum: ['institute', 'college', 'corporate', 'codebegun'],
      default: 'institute'
    },
    limits: {
      maxStudents: { type: Number, default: null },
      maxStaff: { type: Number, default: null },
      aiBudgetInrMonthly: { type: Number, default: null },
    },
    subscriptionPlan: { 
      type: String, 
      enum: ['free', 'pro', 'enterprise'], 
      default: 'free' 
    },
    settings: {
      showExpectedOutput: { type: Boolean, default: true },
      showTestCaseResults: { type: Boolean, default: true },
      maxAttempts: { type: Number, default: 3 },
      enablePlagiarismCheck: { type: Boolean, default: false }
    },
    studentFeatures: {
      dashboard: { type: Boolean, default: true },
      myCourse: { type: Boolean, default: true },
      topicHub: { type: Boolean, default: true },
      attendance: { type: Boolean, default: true },
      quizzes: { type: Boolean, default: true },
      assignments: { type: Boolean, default: true },
      mockInterviews: { type: Boolean, default: true },
      codingSnippets: { type: Boolean, default: true },
      classHub: { type: Boolean, default: true },
      feeDetails: { type: Boolean, default: true },
      scheduledInterviews: { type: Boolean, default: true },
      resumeBuilder: { type: Boolean, default: true },
      learningPlan: { type: Boolean, default: true },
      thinkingLab: { type: Boolean, default: true },
      speakingPractice: { type: Boolean, default: true },
      jobTracker: { type: Boolean, default: true },
      aiMentor: { type: Boolean, default: true },
      projectBuilder: { type: Boolean, default: true },
      resourceLibrary: { type: Boolean, default: true },
      codePlayground: { type: Boolean, default: true },
      careerProfile: { type: Boolean, default: true },
      aiCommunicationLab: { type: Boolean, default: true },
      liveClasses: { type: Boolean, default: true },
      collegePortal: { type: Boolean, default: true },
      myApplications: { type: Boolean, default: true },
      alumniDirectory: { type: Boolean, default: true },
      myTasks: { type: Boolean, default: true },
      applyLeave: { type: Boolean, default: true },
      interviewExperiences: { type: Boolean, default: true },
      questionBooks: { type: Boolean, default: true },
      drives: { type: Boolean, default: true },
      myPractice: { type: Boolean, default: true },
      codingPractice: { type: Boolean, default: true },
      codeVisualizer: { type: Boolean, default: true },
      myProject: { type: Boolean, default: true },
      referEarn: { type: Boolean, default: true }
    },
    careerPilotFeatures: {
      plan: { type: Boolean, default: true },
      roadmap: { type: Boolean, default: true },
      practice: { type: Boolean, default: true },
      coding: { type: Boolean, default: true },
      playground: { type: Boolean, default: true },
      thinkingLab: { type: Boolean, default: true },
      communication: { type: Boolean, default: true },
      interview: { type: Boolean, default: true },
      experiences: { type: Boolean, default: true },
      questionBooks: { type: Boolean, default: true },
      mentor: { type: Boolean, default: true },
      companies: { type: Boolean, default: true },
      news: { type: Boolean, default: true },
      resume: { type: Boolean, default: true },
      progress: { type: Boolean, default: true },
      industryConnect: { type: Boolean, default: true },
      aptitude: { type: Boolean, default: true },
      reasoning: { type: Boolean, default: true },
      support: { type: Boolean, default: true }
    },
    // Platform-level module gates — set by SUPER_ADMIN, apply to ALL roles in the tenant
    modules: {
      courses:          { type: Boolean, default: true },
      attendance:       { type: Boolean, default: true },
      quizzes:          { type: Boolean, default: true },
      assignments:      { type: Boolean, default: true },
      classRecordings:  { type: Boolean, default: true },
      codeAssessments:  { type: Boolean, default: true },
      mockInterviews:   { type: Boolean, default: true },
      placement:        { type: Boolean, default: true },
      leads:            { type: Boolean, default: true },
      marketing:        { type: Boolean, default: true },
      feeManagement:    { type: Boolean, default: true },
      thinkingLab:      { type: Boolean, default: true },
      speakingPractice: { type: Boolean, default: true },
      resourceLibrary:  { type: Boolean, default: true },
      careerPilot:      { type: Boolean, default: true },
      aiCommunicationLab: { type: Boolean, default: true },
      // No default on purpose — see ITenantModules.
      skillAssessment: { type: Boolean },
      cpMembers: { type: Boolean },
      cpSetup: { type: Boolean },
      cpPathways: { type: Boolean },
      cpCareerMap: { type: Boolean },
      cpAssessment: { type: Boolean },
      cpContent: { type: Boolean },
      cpRoadmap: { type: Boolean },
      cpPractice: { type: Boolean },
      cpRewards: { type: Boolean },
      crmPipeline: { type: Boolean },
      crmReports: { type: Boolean },
      crmSalesTeams: { type: Boolean },
      crmLeadReport: { type: Boolean },
      crmAutomation: { type: Boolean },
      crmSources: { type: Boolean },
      crmCalling: { type: Boolean },
      crmSalesContent: { type: Boolean },
      crmArchive: { type: Boolean },
      crmDemoBooking: { type: Boolean },
      crmWebsiteAnalytics: { type: Boolean },
      whatsapp: { type: Boolean },
      learningPlans: { type: Boolean },
      certificates: { type: Boolean },
      weeklyReports: { type: Boolean },
      placementProgram: { type: Boolean },
      interviewHub: { type: Boolean },
      liveClasses: { type: Boolean },
      problemBank: { type: Boolean },
      practicePass: { type: Boolean },
      codeVisualizer: { type: Boolean },
      techBattles: { type: Boolean },
      hackathons: { type: Boolean },
      userManagement: { type: Boolean },
      rolesManagement: { type: Boolean },
      batchManagement: { type: Boolean },
      notifications: { type: Boolean },
      concerns: { type: Boolean },
      employees: { type: Boolean },
      expenses: { type: Boolean },
      aiSpend: { type: Boolean },
      apiLogs: { type: Boolean },
      integrations: { type: Boolean },
      branding: { type: Boolean },
      studentFeatures: { type: Boolean },
    },
    // College-specific info — all optional, existing tenants unaffected
    collegeInfo: {
      universityName: { type: String },
      collegeCode: { type: String },
      collegeType: {
        type: String,
        enum: ['engineering', 'arts', 'polytechnic', 'management', 'other']
      },
      accreditation: { type: String },
      establishedYear: { type: Number },
      totalStrength: { type: Number },
      address: {
        city: { type: String },
        state: { type: String },
        pincode: { type: String },
        country: { type: String, default: 'India' }
      },
      placementOfficerEmail: { type: String },
      placementOfficerPhone: { type: String }
    },
    // White-label branding — all optional, safe defaults applied on frontend
    branding: {
      primaryColor: { type: String, default: null },
      secondaryColor: { type: String, default: null },
      portalTitle: { type: String, default: null },
      welcomeMessage: { type: String, default: null },
      faviconUrl: { type: String, default: null },
      coverImageUrl: { type: String, default: null },
      hideCodeBegunBranding: { type: Boolean, default: false },
      customDomain: { type: String, default: null },
      customDomainVerifiedAt: { type: Date, default: null }
    },
    // Per-tenant fee-receipt configuration — all optional, defaults applied in code
    receipt: {
      instituteName: { type: String },
      address: { type: String },
      phone: { type: String },
      email: { type: String },
      website: { type: String },
      logoUrl: { type: String },
      signatureUrl: { type: String },
      authorizedSignatory: { type: String },
      tagline: { type: String },
      receiptPrefix: { type: String },
      defaultMode: { type: String },
      defaultMentor: { type: String },
      upiId: { type: String },
      qrUrl: { type: String },
      showQr: { type: Boolean, default: false },
      notes: { type: [String], default: undefined },
      socials: { type: [{ label: String, url: String }], default: undefined }
    }
  },
  { timestamps: true }
);

export default mongoose.model<ITenant>('Tenant', TenantSchema);