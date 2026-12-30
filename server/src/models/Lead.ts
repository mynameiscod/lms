import { coursesFromCustomFields } from '../utils/leadCourse';
import { normalizeLeadPhone } from '../utils/leadPhone';
import { guessGender } from '../services/nameGender';
import mongoose, { Schema, Document } from 'mongoose';
import { leadScopePlugin, runUnscoped } from '../services/leadAccess';

/** Every call outcome the server accepts. The lead page, follow-up calendar and API all use this one list. */
export const CALL_OUTCOMES = ['not_answered', 'not_connected', 'busy', 'rejected', 'connected', 'wrong_number', 'switched_off', 'callback_requested'] as const;
export type CallOutcome = typeof CALL_OUTCOMES[number];
export type CallStatus = 'scheduled' | 'completed' | 'missed' | 'rescheduled' | 'cancelled';
export type CallSubOutcome = 'interested_follow_up' | 'interested_demo' | 'interested_visit' | 'interested_payment' | 'need_time' | 'not_interested';
export type LeadLanguage = 'english' | 'telugu' | 'hindi';
export type InterestConcern = 'only_online' | 'placements' | 'check_with_parents' | 'fee_issue' | 'timing_issue' | 'other';
export type LeadPriority = 'hot' | 'warm' | 'cold';
export type LeadEligibility = 'eligible' | 'not_eligible' | 'needs_review';
export type WhatsAppStatus = 'not_sent' | 'sent' | 'delivered' | 'read' | 'replied';
export type WhatsAppEngagementStatus = 'not_initiated' | 'initiated' | 'in_progress' | 'completed' | 'no_response';
export type TrainingMode = 'online' | 'offline' | 'hybrid' | 'undecided';
export type LeadUrgency = 'immediate' | 'soon' | 'exploring';
export type LeadAffordability = 'ready' | 'needs_emi' | 'budget_concern' | 'unknown';

export interface IUtmParams {
  source?: string;
  medium?: string;
  campaign?: string;
  content?: string;
  term?: string;
}

export interface ISourceDetails {
  platform: 'meta' | 'google' | 'linkedin' | 'website' | 'manual' | 'whatsapp' | 'google_sheet';
  campaignId?: mongoose.Types.ObjectId;
  campaignName?: string;
  adSetId?: string;
  adSetName?: string;
  adId?: string;
  adName?: string;
  formId?: string;
  landingPage?: string;
  referrerUrl?: string;
  via?: string;
  /** Click-to-WhatsApp ads: Meta's click id and the headline the person saw. */
  ctwaClid?: string;
  adHeadline?: string;
  metaCampaignId?: string;
  metaAdSetId?: string;
  metaPageId?: string;
  metaLeadCreatedAt?: Date;
  /** Website enquiries: what Meta needs to match this person's later stages to the ad click. */
  metaWeb?: IMetaWebTracking;
  /** Website enquiries: ad click ids exactly as the website sent them (services/websiteLeadAttribution.ts). */
  clickIds?: { gclid?: string; gbraid?: string; wbraid?: string; fbclid?: string; oppref?: string };
  /** Website enquiries: the leadEventId of the enquiry that created the lead (its id for ad conversions). */
  leadEventId?: string;
}

/**
 * Captured when a website form is submitted (services/metaWebsiteTracking.ts). Lets the CRM send
 * this lead's stages to Meta even though it never had a Meta Lead Ads id.
 */
export interface IMetaWebTracking {
  fbp?: string;
  fbc?: string;
  clientIp?: string;
  userAgent?: string;
  pageUrl?: string;
  /** The visitor's advertising-cookie choice on the website; undefined = the website did not say. */
  adConsent?: boolean;
  capturedAt?: Date;
}

export interface ICostData {
  costPerLead?: number;
  campaignSpend?: number;
  visible: boolean;
}

export interface IWhatsAppEngagement {
  status: WhatsAppEngagementStatus;
  initiatedAt?: Date;
  lastMessageSentAt?: Date;
  lastReplyAt?: Date;
  questionsAsked: number;
  questionsAnswered: number;
  conversationSummary?: string;
}

export interface IAssignment {
  assignedTo?: mongoose.Types.ObjectId;
  assignedBy?: mongoose.Types.ObjectId;
  assignedAt?: Date;
  /** Set when the owner came from a bulk reassignment (LeadBulkReassign); not counted as a new lead today. */
  bulkRunId?: mongoose.Types.ObjectId | null;
  /** The current owner's first call after assignedAt (leadFirstCallService). Cleared on every new owner. */
  firstCallAt?: Date | null;
  previousAssignees?: Array<{
    userId: mongoose.Types.ObjectId;
    from: Date;
    to: Date;
    reason?: string;
    /** That owner's first call while they had the lead. */
    firstCallAt?: Date | null;
  }>;
}

export interface ITelecallerMetrics {
  firstViewedAt?: Date;
  firstActionAt?: Date;
  firstCallAt?: Date;
  totalCalls: number;
  totalActions: number;
  lastActionAt?: Date;
}

export interface IQualificationAnswer {
  questionId: string;
  answer: any;
  answeredBy: mongoose.Types.ObjectId;
  answeredAt: Date;
  skipped: boolean;
}

export interface IQualificationProgress {
  total: number;
  answered: number;
  percentage: number;
}

export interface ILeadInterests {
  courses: string[];
  mode: TrainingMode;
  location: string;
  placement: boolean;
  urgency: LeadUrgency;
  affordability: LeadAffordability;
  demoInterest: boolean;
  campusVisitInterest: boolean;
  technologies: string[];
}

export interface IAISummary {
  generatedAt: Date;
  summary: string;
  keyInsights: string[];
  suggestedNextAction: string;
  seriousnessScore: number;
  conversionProbability: 'high' | 'medium' | 'low';
  generatedBy: string;
}

export type AICallStatus = 'pending' | 'in_progress' | 'answered' | 'not_answered' | 'failed' | 'completed' | 'skipped';
export type AICategory = 'HOT' | 'WARM' | 'COLD' | 'JUNK';

export interface IAICallLog {
  attemptNumber: number;
  callSid?: string;
  startedAt: Date;
  endedAt?: Date;
  duration?: number;          // seconds
  outcome: 'answered' | 'not_answered' | 'busy' | 'failed' | 'in_progress';
  recordingUrl?: string;
  transcript?: string;
  error?: string;
}

export interface ILeadActivity {
  type: 'note' | 'call' | 'email' | 'whatsapp' | 'status_change' | 'assignment' | 'created' | 'meeting' | 'content_shared' | 'mention';
  description: string;
  callOutcome?: CallOutcome;
  callSubOutcome?: CallSubOutcome;
  callStatus?: CallStatus;
  callDuration?: number;  // Duration in seconds
  recordingUrl?: string;
  disposition?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  metadata?: Record<string, any>;
}

export interface ILead extends Document {
  metaSubmissionIds?: string[];
  leadEventIds?: string[];
  name: string;
  email?: string;
  phone: string;
  /** The saved number could not be read as a callable phone number: a person should check it. */
  phoneCheck?: boolean;
  /** Guessed from the name (services/nameGender.ts) unless a person set it; used by Lead Assignment's gender preference. */
  gender?: 'male' | 'female' | 'unknown';
  genderSource?: 'guessed' | 'set';
  courseInterest: string[];
  /**
   * When each course was asked for (2026-12-30): a lead who enquires again for another course keeps
   * both, and the screens show the latest first. Written by the hooks below on create and on every
   * re-enquiry that adds a course; the last 30 kept.
   */
  courseAsks?: { name: string; at: Date }[];
  source: string;
  stageId: mongoose.Types.ObjectId;
  subStageId?: mongoose.Types.ObjectId;
  reasonId?: mongoose.Types.ObjectId;
  reasonDetail?: string;
  stageEnteredAt?: Date;
  lastContactedAt?: Date;
  lastCallOutcome?: string;
  /** Follow-up ladder (services/leadFollowUpLadderService): unanswered attempts in a row, of how many steps. */
  noAnswer?: { count: number; of: number; lastAt?: Date };
  milestones?: Partial<Record<'contactingAt' | 'connectedAt' | 'qualifiedAt' | 'demoAt' | 'demoAttendedAt' | 'seatReservedAt' | 'enrolledAt' | 'nurtureAt' | 'lostAt', Date>>;
  nurture?: { reactivateAt?: Date };
  assignedTo?: mongoose.Types.ObjectId;
  nextFollowUp?: Date;
  notes: string;
  notInterestedReason?: string;
  interestConcerns: string[];
  customFields?: Map<string, any>;
  convertedStudentId?: mongoose.Types.ObjectId;
  /** LMS Refer & Earn: the student who referred this lead (models/Referral.ts). */
  referral?: { referralId?: mongoose.Types.ObjectId; referrerId?: mongoose.Types.ObjectId; referrerName?: string; code?: string };
  activities: ILeadActivity[];
  
  // Campaign tracking fields
  campaignId?: mongoose.Types.ObjectId;
  utmParams?: IUtmParams;
  /** Website visitor tracking: the tracker's visitor id sent with the enquiry (the latest one).
   *  For many devices per lead, web_visitors.leadId is the source of truth (services/websiteTracking/link.ts). */
  visitorId?: string;
  
  // NEW: Priority & Scoring
  priority: LeadPriority;
  score: number;
  eligibility: LeadEligibility;
  eligibilityReason?: string;
  /** Why the rules gave this priority (services/leadPriority). */
  priorityAuto?: { reason?: string; facts?: Record<string, any>; at?: Date };
  /** Set when a person chose the priority by hand: automatic priority leaves it alone until reset. */
  priorityManual?: { by?: mongoose.Types.ObjectId; at?: Date } | null;
  
  // NEW: WhatsApp tracking
  whatsappStatus: WhatsAppStatus;
  whatsappReplied?: boolean;
  whatsappRepliedAt?: Date;
  firstResponseTime?: number;
  whatsappEngagement?: IWhatsAppEngagement;
  
  // NEW: Enhanced source tracking
  sourceDetails?: ISourceDetails;
  costData?: ICostData;
  
  // NEW: Assignment tracking
  assignment?: IAssignment;
  
  // NEW: Telecaller metrics
  telecallerMetrics?: ITelecallerMetrics;
  
  // NEW: Qualification
  qualificationAnswers?: Map<string, IQualificationAnswer>;
  qualificationProgress?: IQualificationProgress;
  
  // NEW: Structured interests
  interests?: ILeadInterests;
  
  // NEW: Language preference
  language?: LeadLanguage;

  // NEW: Lost reason
  lostReason?: string;
  lostReasonCategory?: string;
  lostReasonDetail?: string;
  lostAt?: Date;
  reEngagementDate?: Date;
  
  // NEW: Demo booking
  demoBookedAt?: Date;
  demoNotes?: string;
  
  // NEW: Manager approval for stage change
  /** Seat Reserved › "Reservation paid": what the counsellor entered and when the confirmation email went. */
  seatConfirmation?: {
    email?: string; amountPaid?: number; course?: string; ref?: string;
    enteredBy?: mongoose.Types.ObjectId; enteredAt?: Date;
    sentAt?: Date; sentBy?: mongoose.Types.ObjectId; failedAt?: Date; error?: string | null; attempts?: number;
  };
  pendingApproval?: {
    stageId: mongoose.Types.ObjectId;
    stageName: string;
    requestedBy: mongoose.Types.ObjectId;
    requestedAt: Date;
    reason?: string;
    subStageId?: mongoose.Types.ObjectId;
    reasonId?: mongoose.Types.ObjectId;
    reasonDetail?: string;
    note?: string;
    nextFollowUp?: Date;
  };
  
  // NEW: SLA breach flag
  slaBreach?: boolean;
  slaBreachAt?: Date;
  untouchedAlertAt?: Date | null;

  // P5: Fee & Payment tracking
  feeQuote?: number;
  feeDiscount?: number;
  feeDiscountApproved?: boolean;
  feeDiscountApprovedBy?: mongoose.Types.ObjectId;
  paymentStatus?: 'not_started' | 'deposit_pending' | 'deposit_paid' | 'full_pending' | 'full_paid' | 'refunded';
  paymentNotes?: string;
  depositAmount?: number;
  depositPaidAt?: Date;
  
  // NEW: AI Summary
  aiSummary?: IAISummary;

  // AI Voice Call fields
  aiCallStatus?: AICallStatus;
  aiCallAttempts?: number;
  aiCallLogs?: IAICallLog[];
  aiQualificationScore?: number;  // 0-100
  aiCategory?: AICategory;
  nextAICallAt?: Date;

  tenantId: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
  /**
   * Archived: kept, but out of the working lists, counts and sends (Leads → Archive). Reports still
   * count it. Restored automatically if the person enquires again. Deleted for good only by an admin,
   * three years after archiving.
   */
  archivedAt?: Date | null;
  archivedBy?: mongoose.Types.ObjectId;
  archiveReason?: string;
  archiveRunId?: mongoose.Types.ObjectId;
  /** The same person enquired again (new ad form, website, enquiry form). See services/leadReEnquiryService. */
  reEnquiryCount?: number;
  lastReEnquiryAt?: Date;
  /** The latest time this person enquired: when the lead came in, or their latest repeat enquiry.
   * Lists of "today's leads" sort by it, so a lead that re-enquired today sits with today's new ones. */
  lastEnquiryAt?: Date;
  /** True until somebody works the lead after the repeat enquiry: drives the "Enquired again" badge and filter. */
  reEnquiryUnseen?: boolean;
  reEnquiries?: Array<{
    at: Date; channel: string; adId?: string; adName?: string; campaignName?: string; formId?: string; note?: string;
    /** It was in a Lost stage when it came back (services/leadComebackService), and what happened. */
    wasLost?: boolean; lostStage?: string; lostReason?: string; lostAt?: Date; lostDays?: number; reopened?: boolean; reopenedTo?: string; enrolled?: boolean;
  }>;
  aiFeedback?: { callId?: string; outcome?: string; receivedAt?: Date; callAt?: Date; state?: string; doNotContact?: boolean };
  /**
   * The welcome sequence (Workflow Builder "Welcome check" step, 2026-12-05): sent once per lead.
   * status started → completed (or stopped); brochures = how many brochure files went out.
   */
  welcome?: {
    status?: 'started' | 'completed' | 'stopped';
    runId?: mongoose.Types.ObjectId; workflowId?: mongoose.Types.ObjectId;
    startedAt?: Date; completedAt?: Date; source?: string;
    templateSent?: boolean; brochures?: number; note?: string;
  };
  outpero?: {
    status?: 'pending' | 'sent' | 'failed';
    via?: 'auto' | 'bulk';
    attempts?: number;
    nextAttemptAt?: Date;
    sentAt?: Date;
    stageAtSend?: mongoose.Types.ObjectId;
    /** The stage the lead was in before it moved to the Outpero holding stage; put back if Outpero cannot take it. */
    stageBefore?: mongoose.Types.ObjectId;
    /** The name Outpero was told to use (readable, or a stand-in); the lead's own name is never changed. */
    sentName?: string;
    /** When the lead was told on WhatsApp that calls start in the morning (sent once, only outside calling hours). */
    afterHoursNoticeAt?: Date;
    httpStatus?: number;
    lastError?: string;
  };
}

const LeadActivitySchema: Schema = new Schema(
  {
    type: {
      type: String,
      // 'mention' = a tag of a teammate and what followed (models/LeadMention.ts). Not counted as work in Team Activity.
      enum: ['note', 'call', 'email', 'whatsapp', 'status_change', 'assignment', 'created', 'meeting', 'content_shared', 'mention'],
      required: true
    },
    description: {
      type: String,
      required: true,
      trim: true
    },
    createdBy: {
      type: mongoose.Types.ObjectId,
      ref: 'User',
      required: true
    },
    createdAt: {
      type: Date,
      default: Date.now
    },
    // A built-in code (CALL_OUTCOMES) or the institute's own code from its call-outcome list
    // (LeadPicklist). Controllers check it against validCallOutcomeCodes(tenantId).
    callOutcome: {
      type: String,
      trim: true,
      maxlength: 60,
      match: /^[a-z0-9_]+$/
    },
    callSubOutcome: {
      type: String,
      enum: ['interested_follow_up', 'interested_demo', 'interested_visit', 'interested_payment', 'need_time', 'not_interested']
    },
    callStatus: {
      type: String,
      enum: ['scheduled', 'completed', 'missed', 'rescheduled', 'cancelled']
    },
    callDuration: {
      type: Number,
      min: 0
    },
    recordingUrl: {
      type: String,
      trim: true
    },
    disposition: {
      type: String,
      trim: true
    },
    metadata: {
      type: Schema.Types.Mixed
    }
  },
  { _id: true }
);

const LeadSchema: Schema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    email: {
      type: String,
      trim: true,
      lowercase: true
    },
    phone: {
      type: String,
      required: true,
      trim: true
    },
    phoneCheck: { type: Boolean, default: false },
    gender: { type: String, enum: ['male', 'female', 'unknown'] },
    genderSource: { type: String, enum: ['guessed', 'set'] },
    courseInterest: [{
      type: String,
      trim: true
    }],
    courseAsks: { type: [{ name: { type: String, trim: true }, at: Date, _id: false }], default: undefined },
    source: {
      type: String,
      required: true,
      trim: true,
      default: 'other'
    },
    stageId: {
      type: mongoose.Types.ObjectId,
      ref: 'LeadStage',
      required: true
    },
    // Configurable pipeline (LeadSubStage / LeadReason). Optional: older leads have none.
    subStageId: { type: mongoose.Types.ObjectId, ref: 'LeadSubStage' },
    reasonId: { type: mongoose.Types.ObjectId, ref: 'LeadReason' },
    reasonDetail: { type: String, trim: true, maxlength: 1000 },
    stageEnteredAt: { type: Date },
    // Kept in step when a call / WhatsApp / email is logged, so the list can show and sort them
    // without loading every activity.
    lastContactedAt: { type: Date },
    lastCallOutcome: { type: String, trim: true },
    // Follow-up ladder: unanswered attempts in a row (reset when the lead answers), and the ladder length then.
    noAnswer: { count: { type: Number, default: 0 }, of: { type: Number, default: 0 }, lastAt: { type: Date } },
    // First time the lead reached each milestone. Set once, never overwritten — funnel
    // reports and Meta events count from these, so a reopened lead is not counted twice.
    milestones: {
      contactingAt: Date, connectedAt: Date, qualifiedAt: Date, demoAt: Date,
      seatReservedAt: Date, enrolledAt: Date, nurtureAt: Date, lostAt: Date,
      // Not a stage: set when a demo meeting is marked attended.
      demoAttendedAt: Date,
    },
    nurture: { reactivateAt: { type: Date } },
    assignedTo: {
      type: mongoose.Types.ObjectId,
      ref: 'User'
    },
    nextFollowUp: {
      type: Date
    },
    notes: {
      type: String,
      trim: true,
      default: ''
    },
    notInterestedReason: {
      type: String,
      trim: true
    },
    interestConcerns: [{
      type: String,
      enum: ['only_online', 'placements', 'check_with_parents', 'fee_issue', 'timing_issue', 'other']
    }],
    customFields: {
      type: Map,
      of: Schema.Types.Mixed,
      default: new Map()
    },
    convertedStudentId: {
      type: mongoose.Types.ObjectId,
      ref: 'User'
    },
    referral: {
      referralId: { type: mongoose.Types.ObjectId, ref: 'Referral' },
      referrerId: { type: mongoose.Types.ObjectId, ref: 'User' },
      referrerName: { type: String },
      code: { type: String },
    },
    metaSubmissionIds: { type: [String], default: undefined },
    /** Every website leadEventId this lead came in with — a repeat of one is ignored. */
    leadEventIds: { type: [String], default: undefined },
    activities: [LeadActivitySchema],
    
    // Campaign tracking
    campaignId: {
      type: mongoose.Types.ObjectId,
      ref: 'AdCampaign'
    },
    utmParams: {
      source: { type: String, trim: true, lowercase: true },
      medium: { type: String, trim: true, lowercase: true },
      campaign: { type: String, trim: true, lowercase: true },
      content: { type: String, trim: true, lowercase: true },
      term: { type: String, trim: true, lowercase: true }
    },
    visitorId: { type: String, trim: true, maxlength: 64 },
    
    // NEW: Priority & Scoring
    priority: {
      type: String,
      enum: ['hot', 'warm', 'cold'],
      default: 'cold'
    },
    score: {
      type: Number,
      default: 0
    },
    eligibility: {
      type: String,
      enum: ['eligible', 'not_eligible', 'needs_review'],
      default: 'needs_review'
    },
    eligibilityReason: {
      type: String,
      trim: true
    },
    priorityAuto: {
      reason: { type: String, trim: true },
      facts: { type: Schema.Types.Mixed },
      at: { type: Date },
    },
    priorityManual: {
      type: new Schema({ by: { type: Schema.Types.ObjectId, ref: 'User' }, at: { type: Date } }, { _id: false }),
      default: null,
    },
    
    // NEW: WhatsApp tracking
    whatsappStatus: {
      type: String,
      enum: ['not_sent', 'sent', 'delivered', 'read', 'replied'],
      default: 'not_sent'
    },
    whatsappReplied: {
      type: Boolean,
      default: false
    },
    whatsappRepliedAt: {
      type: Date
    },
    firstResponseTime: {
      type: Number  // Minutes from lead creation to first reply
    },
    whatsappEngagement: {
      status: {
        type: String,
        enum: ['not_initiated', 'initiated', 'in_progress', 'completed', 'no_response'],
        default: 'not_initiated'
      },
      initiatedAt: Date,
      lastMessageSentAt: Date,
      lastReplyAt: Date,
      questionsAsked: { type: Number, default: 0 },
      questionsAnswered: { type: Number, default: 0 },
      conversationSummary: { type: String, trim: true }
    },
    
    // NEW: Enhanced source tracking
    sourceDetails: {
      platform: {
        type: String,
        enum: ['meta', 'google', 'linkedin', 'website', 'manual', 'whatsapp', 'google_sheet']
      },
      campaignId: { type: mongoose.Types.ObjectId, ref: 'AdCampaign' },
      campaignName: { type: String, trim: true },
      adSetId: { type: String, trim: true },
      adSetName: { type: String, trim: true },
      adId: { type: String, trim: true },
      adName: { type: String, trim: true },
      formId: { type: String, trim: true },
      landingPage: { type: String, trim: true },
      referrerUrl: { type: String, trim: true },
      // "chatgpt" = a free visit from a ChatGPT answer (not an ad); the screens show "via ChatGPT".
      via: { type: String, trim: true, maxlength: 40 },
      ctwaClid: { type: String, trim: true },
      adHeadline: { type: String, trim: true },
      // Meta's own ids (strings) — join keys for ad spend and CRM conversion events.
      metaCampaignId: { type: String, trim: true },
      metaAdSetId: { type: String, trim: true },
      metaPageId: { type: String, trim: true },
      metaLeadCreatedAt: { type: Date },
      metaWeb: {
        type: new Schema({
          fbp: { type: String, trim: true, maxlength: 200 },
          fbc: { type: String, trim: true, maxlength: 500 },
          clientIp: { type: String, trim: true, maxlength: 64 },
          userAgent: { type: String, trim: true, maxlength: 500 },
          pageUrl: { type: String, trim: true, maxlength: 500 },
          adConsent: { type: Boolean },
          capturedAt: { type: Date },
        }, { _id: false }),
        default: undefined,
      },
      // No trim / lowercase: the ad platforms match these on the exact value.
      clickIds: {
        type: new Schema({
          gclid: { type: String }, gbraid: { type: String }, wbraid: { type: String },
          fbclid: { type: String }, oppref: { type: String },
        }, { _id: false }),
        default: undefined,
      },
      leadEventId: { type: String },
    },
    
    // NEW: Cost tracking (admin visibility only)
    costData: {
      costPerLead: { type: Number },
      campaignSpend: { type: Number },
      visible: { type: Boolean, default: false }
    },
    
    // NEW: Assignment tracking
    assignment: {
      assignedTo: { type: mongoose.Types.ObjectId, ref: 'User' },
      assignedBy: { type: mongoose.Types.ObjectId, ref: 'User' },
      assignedAt: { type: Date },
      bulkRunId: { type: mongoose.Types.ObjectId, ref: 'LeadBulkReassign', default: undefined },
      firstCallAt: { type: Date, default: undefined },
      previousAssignees: [{
        userId: { type: mongoose.Types.ObjectId, ref: 'User' },
        from: { type: Date },
        to: { type: Date },
        reason: { type: String, trim: true },
        firstCallAt: { type: Date }
      }]
    },
    
    // NEW: Telecaller metrics
    telecallerMetrics: {
      firstViewedAt: { type: Date },
      firstActionAt: { type: Date },
      firstCallAt: { type: Date },
      totalCalls: { type: Number, default: 0 },
      totalActions: { type: Number, default: 0 },
      lastActionAt: { type: Date }
    },
    
    // NEW: Qualification answers
    qualificationAnswers: {
      type: Map,
      of: {
        questionId: { type: String, required: true },
        answer: { type: Schema.Types.Mixed },
        answeredBy: { type: mongoose.Types.ObjectId, ref: 'User' },
        answeredAt: { type: Date },
        skipped: { type: Boolean, default: false }
      },
      default: new Map()
    },
    qualificationProgress: {
      total: { type: Number, default: 0 },
      answered: { type: Number, default: 0 },
      percentage: { type: Number, default: 0 }
    },
    
    // NEW: Structured interests
    interests: {
      courses: [{ type: String, trim: true }],
      mode: {
        type: String,
        enum: ['online', 'offline', 'hybrid', 'undecided'],
        default: 'undecided'
      },
      location: { type: String, trim: true },
      placement: { type: Boolean, default: false },
      urgency: {
        type: String,
        enum: ['immediate', 'soon', 'exploring'],
        default: 'exploring'
      },
      affordability: {
        type: String,
        enum: ['ready', 'needs_emi', 'budget_concern', 'unknown'],
        default: 'unknown'
      },
      demoInterest: { type: Boolean, default: false },
      campusVisitInterest: { type: Boolean, default: false },
      technologies: [{ type: String, trim: true }]
    },
    
    // NEW: Language preference
    language: {
      type: String,
      enum: ['english', 'telugu', 'hindi'],
      default: 'english'
    },

    // NEW: Lost reason tracking
    lostReason: { type: String, trim: true },
    lostReasonCategory: {
      type: String,
      // Must include every category LostReasonConfig allows ('contact' was missing, so
      // marking a lead lost with e.g. "Wrong number" failed validation).
      enum: ['financial', 'competitor', 'timing', 'quality', 'contact', 'other']
    },
    lostReasonDetail: { type: String, trim: true },
    lostAt: { type: Date },
    reEngagementDate: { type: Date },
    
    // NEW: Demo booking
    demoBookedAt: { type: Date },
    demoNotes: { type: String, trim: true },
    
    // NEW: Manager approval pending
    seatConfirmation: {
      type: new mongoose.Schema({
        email: { type: String, trim: true, lowercase: true },
        amountPaid: { type: Number, min: 0 },
        course: { type: String, trim: true },
        ref: { type: String },
        enteredBy: { type: mongoose.Types.ObjectId, ref: 'User' },
        enteredAt: { type: Date },
        sentAt: { type: Date },
        sentBy: { type: mongoose.Types.ObjectId, ref: 'User' },
        failedAt: { type: Date },
        error: { type: String, default: null },
        attempts: { type: Number, default: 0 },
      }, { _id: false }),
      default: undefined,
    },
    pendingApproval: {
      stageId: { type: mongoose.Types.ObjectId, ref: 'LeadStage' },
      stageName: { type: String },
      requestedBy: { type: mongoose.Types.ObjectId, ref: 'User' },
      requestedAt: { type: Date },
      reason: { type: String, trim: true },
      // Full request, so approval applies exactly what the counsellor chose.
      subStageId: { type: mongoose.Types.ObjectId, ref: 'LeadSubStage' },
      reasonId: { type: mongoose.Types.ObjectId, ref: 'LeadReason' },
      reasonDetail: { type: String, trim: true },
      note: { type: String, trim: true },
      nextFollowUp: { type: Date },
    },

    // NEW: SLA breach
    slaBreach: { type: Boolean, default: false },
    slaBreachAt: { type: Date },
    untouchedAlertAt: { type: Date, default: null },

    // P5: Fee & Payment tracking
    feeQuote: { type: Number },
    feeDiscount: { type: Number, default: 0 },
    feeDiscountApproved: { type: Boolean, default: false },
    feeDiscountApprovedBy: { type: mongoose.Types.ObjectId, ref: 'User' },
    paymentStatus: {
      type: String,
      enum: ['not_started', 'deposit_pending', 'deposit_paid', 'full_pending', 'full_paid', 'refunded'],
      default: 'not_started',
    },
    paymentNotes: { type: String, trim: true },
    depositAmount: { type: Number },
    depositPaidAt: { type: Date },
    
    // NEW: AI Summary
    aiSummary: {
      generatedAt: { type: Date },
      summary: { type: String, trim: true },
      keyInsights: [{ type: String, trim: true }],
      suggestedNextAction: { type: String, trim: true },
      seriousnessScore: { type: Number, min: 1, max: 10 },
      conversionProbability: {
        type: String,
        enum: ['high', 'medium', 'low']
      },
      generatedBy: { type: String, trim: true }
    },

    // AI Voice Call tracking
    aiCallStatus: {
      type: String,
      enum: ['pending', 'in_progress', 'answered', 'not_answered', 'failed', 'completed', 'skipped']
    },
    aiCallAttempts: { type: Number, default: 0 },
    aiCallLogs: [{
      attemptNumber: { type: Number, required: true },
      callSid: { type: String, trim: true },
      startedAt: { type: Date, required: true },
      endedAt: { type: Date },
      duration: { type: Number },
      outcome: {
        type: String,
        enum: ['answered', 'not_answered', 'busy', 'failed', 'in_progress'],
        required: true
      },
      recordingUrl: { type: String, trim: true },
      transcript: { type: String },
      error: { type: String, trim: true }
    }],
    aiQualificationScore: { type: Number, min: 0, max: 100 },
    aiCategory: {
      type: String,
      enum: ['HOT', 'WARM', 'COLD', 'JUNK']
    },
    nextAICallAt: { type: Date },

    // Forwarding to Outpero (external AI calling agent). See services/outperoForwardService.
    archivedAt: { type: Date, default: null },
    archivedBy: { type: mongoose.Types.ObjectId, ref: 'User' },
    archiveReason: { type: String, trim: true, maxlength: 300 },
    archiveRunId: { type: mongoose.Types.ObjectId, ref: 'LeadArchiveRun' },

    // Repeat enquiries: the same person came back (another ad form, the website, an enquiry form).
    reEnquiryCount: { type: Number, default: 0 },
    lastReEnquiryAt: { type: Date },
    lastEnquiryAt: { type: Date },
    reEnquiryUnseen: { type: Boolean, default: false },
    reEnquiries: {
      type: [{
        _id: false,
        at: { type: Date, default: Date.now },
        channel: { type: String, trim: true },
        adId: { type: String, trim: true },
        adName: { type: String, trim: true },
        campaignName: { type: String, trim: true },
        formId: { type: String, trim: true },
        note: { type: String, trim: true, maxlength: 300 },
        wasLost: { type: Boolean },
        lostStage: { type: String, trim: true },
        lostReason: { type: String, trim: true, maxlength: 300 },
        lostAt: { type: Date },
        lostDays: { type: Number },
        reopened: { type: Boolean },
        reopenedTo: { type: String, trim: true },
        enrolled: { type: Boolean },
      }],
      default: undefined,
    },

    aiFeedbackLock: { token: String, until: Date },
    aiFeedback: { callId: String, outcome: String, receivedAt: Date, callAt: Date, state: String, doNotContact: Boolean },
    welcome: {
      status: { type: String, enum: ['started', 'completed', 'stopped'] },
      runId: { type: Schema.Types.ObjectId }, workflowId: { type: Schema.Types.ObjectId },
      startedAt: Date, completedAt: Date, source: String,
      templateSent: Boolean, brochures: Number, note: String,
    },
    outpero: {
      status: { type: String, enum: ['pending', 'sent', 'failed'] },
      via: { type: String, enum: ['auto', 'bulk'] },
      attempts: { type: Number, default: 0 },
      nextAttemptAt: { type: Date },
      sentAt: { type: Date },
      stageAtSend: { type: mongoose.Types.ObjectId },
      stageBefore: { type: mongoose.Types.ObjectId },
      sentName: { type: String },
      afterHoursNoticeAt: { type: Date },
      httpStatus: { type: Number },
      lastError: { type: String, trim: true },
    },

    tenantId: {
      type: mongoose.Types.ObjectId,
      ref: 'Tenant',
      required: true
    },
    createdBy: {
      type: mongoose.Types.ObjectId,
      ref: 'User',
      required: true
    }
  },
  { timestamps: true }
);

LeadSchema.index({ tenantId: 1, metaSubmissionIds: 1 });
LeadSchema.index({ tenantId: 1, leadEventIds: 1 }, { partialFilterExpression: { leadEventIds: { $exists: true } }, name: 'leadEventIds_partial' });
LeadSchema.index({ tenantId: 1, stageId: 1 });
LeadSchema.index({ tenantId: 1, subStageId: 1 }, { sparse: true });
LeadSchema.index({ tenantId: 1, 'nurture.reactivateAt': 1 }, { sparse: true });
LeadSchema.index({ tenantId: 1, lastContactedAt: -1 });
LeadSchema.index({ tenantId: 1, archivedAt: 1, createdAt: -1 });
LeadSchema.index({ archiveRunId: 1 }, { partialFilterExpression: { archiveRunId: { $exists: true } } });
LeadSchema.index({ tenantId: 1, assignedTo: 1 });
LeadSchema.index({ tenantId: 1, nextFollowUp: 1 });
LeadSchema.index({ tenantId: 1, lastEnquiryAt: -1 });
LeadSchema.index({ tenantId: 1, 'reEnquiries.at': -1 });
// "Came back" in the Follow-up Queue and the open-leads view: only flagged leads are indexed.
LeadSchema.index({ tenantId: 1, lastReEnquiryAt: -1 }, { partialFilterExpression: { reEnquiryUnseen: true }, name: 'reEnquiryUnseen_partial' });
LeadSchema.index({ tenantId: 1, source: 1 });
// Sales Teams: the every-minute "a lead was assigned to you" alert reads recent assignments across institutes.
LeadSchema.index({ 'assignment.assignedAt': -1 }, { sparse: true });
LeadSchema.index({ tenantId: 1, createdAt: -1 });
LeadSchema.index({ tenantId: 1, campaignId: 1 });
LeadSchema.index({ tenantId: 1, 'sourceDetails.adId': 1 });
LeadSchema.index({ 'utmParams.source': 1, 'utmParams.campaign': 1 });
// NEW: Additional indexes for performance
LeadSchema.index({ tenantId: 1, priority: 1 });
// Exact phone lookups (utils/leadPhone.phoneCandidates) — the WhatsApp inbox links every chat to its lead.
LeadSchema.index({ tenantId: 1, phone: 1 });
LeadSchema.index({ tenantId: 1, visitorId: 1 }, { partialFilterExpression: { visitorId: { $type: 'string' } } });
LeadSchema.index({ tenantId: 1, score: -1 });
LeadSchema.index({ tenantId: 1, whatsappStatus: 1 });
LeadSchema.index({ tenantId: 1, 'assignment.assignedTo': 1 });
LeadSchema.index({ tenantId: 1, 'telecallerMetrics.lastActionAt': -1 });
LeadSchema.index({ tenantId: 1, aiCallStatus: 1 });
LeadSchema.index({ tenantId: 1, nextAICallAt: 1 });
LeadSchema.index({ 'outpero.status': 1, 'outpero.nextAttemptAt': 1 });

/*
 * A new lead — however it arrived (Meta, Google Ads, website, sheet, WhatsApp, manual) — is offered
 * to the Outpero forwarder, which does nothing unless the institute's admin has set its mode to
 * "automatic" (default "off"). One hook here instead of a call in each of the seven create paths.
 * Loaded lazily: the service imports this model.
 */
/*
 * One phone format for every lead (utils/leadPhone.ts): +91XXXXXXXXXX for an Indian mobile however it
 * was typed. Applied here so every way a lead is saved — forms, ads, sheets, WhatsApp, imports, edits —
 * gets it without each path remembering. A number that cannot be read is kept and flagged phoneCheck.
 */
const applyPhone = (target: any) => {
  if (!target || target.phone === undefined || target.phone === null) return;
  const n = normalizeLeadPhone(target.phone);
  if (n.kind === 'empty') return;
  target.phone = n.phone;
  target.phoneCheck = !n.ok;
};
LeadSchema.pre('validate', function (next) {
  if (this.isNew || this.isModified('phone')) applyPhone(this);
  next();
});
LeadSchema.pre(['findOneAndUpdate', 'updateOne', 'updateMany'] as any, function (this: any, next: () => void) {
  const u = this.getUpdate?.();
  if (u) {
    if (u.phone !== undefined) applyPhone(u);
    if (u.$set && u.$set.phone !== undefined) applyPhone(u.$set);
    if (u.$setOnInsert && u.$setOnInsert.phone !== undefined) applyPhone(u.$setOnInsert);
    // A course added on a re-enquiry is dated, so the screens can show the latest first.
    const added = u.$addToSet?.courseInterest;
    if (added !== undefined) {
      const names = (Array.isArray(added?.$each) ? added.$each : [added]).map((c: any) => String(c || '').trim()).filter(Boolean);
      if (names.length && !u.$push?.courseAsks) {
        const at = new Date();
        u.$push = { ...(u.$push || {}), courseAsks: { $each: names.map((name: string) => ({ name, at })), $slice: -30 } };
      }
      if (names.length) this.$locals = { ...(this.$locals || {}), courseAdded: names };
    }
    // The lead's WhatsApp chat follows its number and counsellor (services/waChatOwnership.ts).
    const touches = (o: any) => !!o && ['phone', 'assignedTo', 'assignment.assignedTo'].some((k) => o[k] !== undefined);
    if (touches(u) || touches(u.$set) || touches(u.$unset)) this.$locals = { ...(this.$locals || {}), waChatSync: true };
  }
  next();
});
/** After a write that changed a lead's number or counsellor: its chat is re-tied and inboxes refresh. */
function syncChatsAfter(q: any) {
  if (!q?.$locals?.waChatSync) return;
  const f = q.getFilter?.() || {};
  // Only writes that name their leads; a broad updateMany is caught by the 20 s assignment job.
  if (!f._id) return;
  runUnscoped(() => {
    import('../services/waChatOwnership')
      .then((m) => m.syncAfterWrite(() => (q.model as any).find({ _id: f._id }).select('tenantId phone').limit(500).lean()))
      .catch(() => undefined);
  });
}
/** A guessed gender follows the name; one a person set is kept. */
function applyGender(doc: any) {
  if (!doc || doc.genderSource === 'set' || !doc.name) return;
  doc.gender = guessGender(String(doc.name));
  doc.genderSource = 'guessed';
}
LeadSchema.pre('insertMany', function (next: (err?: any) => void, docs: any[]) {
  (Array.isArray(docs) ? docs : [docs]).forEach((d) => { applyPhone(d); if (!d?.gender) applyGender(d); if (d && !d.lastEnquiryAt) d.lastEnquiryAt = d.createdAt || new Date(); });
  next();
});

LeadSchema.pre('save', function (next) {
  (this as any).$locals.wasNew = this.isNew;
  (this as any).$locals.waChatSync = this.isNew || this.isModified('phone') || this.isModified('assignedTo');
  if (this.isNew && !(this as any).lastEnquiryAt) (this as any).lastEnquiryAt = (this as any).createdAt || new Date();
  if (this.isNew ? !(this as any).gender : this.isModified('name')) applyGender(this);
  // Course asked in the lead form but stored only as a raw answer: show it as the course interest.
  const self: any = this;
  if ((!self.courseInterest || !self.courseInterest.length) && self.customFields) {
    const courses = coursesFromCustomFields(self.customFields);
    if (courses.length) self.courseInterest = courses;
  }
  // The course(s) a new lead asked for, dated.
  if (this.isNew && !self.courseAsks?.length && self.courseInterest?.length) {
    const at = self.createdAt || new Date();
    self.courseAsks = self.courseInterest.filter(Boolean).map((name: string) => ({ name, at }));
  }
  next();
});
// Live Dashboard: every change tells the institute's staff room (services/leadLiveBus).
const pulse = (tenantId: any, kind: 'created' | 'changed', leadId?: any) => runUnscoped(() => {
  import('../services/leadLiveBus').then((m) => m.leadPulse(tenantId, kind, leadId)).catch(() => undefined);
});
LeadSchema.post(['findOneAndUpdate'] as any, function (this: any, doc: any) {
  pulse(doc?.tenantId || this.getFilter?.()?.tenantId, 'changed');
  syncChatsAfter(this);
  routeCourseAfter(this);
});
/** A re-enquiry that added a course: an "always these people" rule (FDE → Siva Prasad) may move the lead. */
function routeCourseAfter(q: any) {
  const names = q?.$locals?.courseAdded;
  const id = q.getFilter?.()?._id;
  if (!names?.length || !id || typeof id === 'object' && !mongoose.isValidObjectId(id)) return;
  import('../services/leadAssignmentService').then((m) => m.routeCourseAsk(String(id), names)).catch(() => undefined);
}
LeadSchema.post(['updateOne', 'updateMany'] as any, function (this: any) {
  // The filter names the institute on most writes; one that names only an _id is caught by the page's 30 s refresh.
  pulse(this.getFilter?.()?.tenantId, 'changed');
  syncChatsAfter(this);
  routeCourseAfter(this);
});
LeadSchema.post('insertMany', function (docs: any) {
  const list = Array.isArray(docs) ? docs : [docs];
  for (const t of new Set(list.map((d: any) => String(d?.tenantId || '')).filter(Boolean))) pulse(t, 'changed');
  const rows = list.filter((d: any) => d?.tenantId && d?.phone).map((d: any) => ({ tenantId: d.tenantId, phone: d.phone }));
  if (rows.length) runUnscoped(() => { import('../services/waChatOwnership').then((m) => m.syncAfterWrite(async () => rows)).catch(() => undefined); });
});
// Work done for the whole institute, never limited to what an agency's request may see (services/leadAccess.ts).
LeadSchema.post('save', function (doc: any) { runUnscoped(() => afterLeadSaved(doc)); });
function afterLeadSaved(doc: any) {
  pulse(doc?.tenantId, doc?.$locals?.wasNew ? 'created' : 'changed', doc?._id);
  if (doc?.$locals?.waChatSync && doc.tenantId && doc.phone) {
    const row = { tenantId: doc.tenantId, phone: doc.phone };
    import('../services/waChatOwnership').then((m) => m.syncAfterWrite(async () => [row])).catch(() => undefined);
  }
  if (!doc?.$locals?.wasNew) return;
  import('../services/outperoForwardService')
    .then((m) => m.onLeadCreated(doc))
    .catch((e) => console.error('[outpero] could not queue new lead', e?.message));
  // The one assignment engine (Lead Assignment settings) — for every source, so none is missed.
  // An owner set at creation is kept; a lead held for Outpero is assigned when the call result arrives.
  if (!doc.assignedTo && !doc.assignment?.assignedTo && doc.tenantId) {
    import('../services/leadAssignmentService')
      .then((m) => m.assignLead(String(doc.tenantId), String(doc._id)))
      .catch((e) => console.error('[lead-assignment] could not assign new lead', e?.message));
  }
  // Workflow Builder: "New lead" workflows (welcome, questions…). After assignment had its chance.
  if (doc.tenantId) {
    setTimeout(() => {
      import('../services/workflow/engine')
        .then((m) => m.fire({ tenantId: String(doc.tenantId), type: 'lead_created', leadId: doc._id, phone: doc.phone, data: { source: doc.source, name: doc.name } }))
        .catch((e) => console.error('[workflow] lead_created failed', e?.message));
    }, 3000).unref?.();
  }
}

// Campaign-limited people see only their leads' rows (services/leadAccess.ts).
LeadSchema.plugin(leadScopePlugin, { lead: true });
export default mongoose.model<ILead>('Lead', LeadSchema);
