import mongoose, { Schema, Document } from 'mongoose';
import { normalizeExternalUrl } from '../utils/externalUrl';
import { CareerPilotAttributionSchema, ICareerPilotAttribution } from './careerPilotAttribution';
import bcryptjs from 'bcryptjs';

export interface IUser extends Document {
  email: string;
  firstName: string;
  lastName: string;
  password: string;
  role: string;
  tenantId: mongoose.Types.ObjectId;
  batchId?: mongoose.Types.ObjectId;
  placementBatchIds?: mongoose.Types.ObjectId[]; // extra placement batches; home batch stays batchId
  batchJoinedDate?: Date;
  /** Last time this person used the LMS (set at most hourly by authMiddleware) — drives inactivity alerts. */
  lmsLastActiveAt?: Date;
  /** Last successful email+password login to the LMS (kept since 2026-12-28; unknown before). */
  lastLoginAt?: Date;
  customRoleId?: mongoose.Types.ObjectId;
  managerId?: mongoose.Types.ObjectId;
  leadDataScope?: 'ALL' | 'TEAM' | 'OWN' | 'CAMPAIGNS';
  /** With leadDataScope CAMPAIGNS: this person's own campaigns, overriding their role's (services/leadAccess.ts). */
  leadCampaigns?: { campaigns?: { key: string; name: string }[]; prefixes?: string[] };
  dashboardWidgets?: string[];
  isActive: boolean;
  /** The institute's "System" counsellor: parks leads nobody should work. Cannot log in (isActive false). */
  isSystemUser?: boolean;
  profileComplete: boolean;
  // CareerPilot membership (separate product; drives the /passport experience).
  // Absent/inactive = a normal LMS student, unaffected.
  passport?: {
    active: boolean;
    product?: string;          // e.g. 'career_passport'
    activatedAt?: Date;
    expiresAt?: Date;
    onboarded?: boolean;
    degree?: string;
    yearOfStudy?: string;
    // Career staging. yearOfStudy alone cannot drive content: a 3rd-year B.Sc is in
    // their final year while a 3rd-year B.Tech is mid-course. The graduation date can,
    // and `stage` is DERIVED from it so a member advances without anyone editing a record.
    program?: string;              // B.Tech | B.Sc | MCA | Diploma | …
    branch?: string;               // specialization, drives cs / non_cs
    graduationMonth?: number;      // 1-12
    graduationYear?: number;
    graduated?: boolean;
    stage?: string;                // foundation | build | placement | job_seeker
    background?: string;           // cs | non_cs | any
    stageComputedAt?: Date;
    careerGoal?: string;
    pathway?: string;
    city?: string;

    // ── CareerPilot career context ────────────────────────────────────────────────
    // Education above is a cached read of StudentProfile (see passportProfileSyncService).
    // These are different: they have no home on StudentProfile, because they are
    // statements about a CareerPilot plan rather than facts about a student.
    //
    // All optional. A member who joined before this existed has none of them and is
    // fully functional without them — every consumer must treat absence as "not asked".
    careerDomain?: string;         // CareerDomainKey; SOFTWARE_ENGINEERING is the only live one
    primaryRole?: string;          // CareerRole key, or NOT_SURE — a real answer, not a blank
    secondaryRole?: string;
    /** Career track for Year 3 and 4 (role + language), once chosen — see careerTrackPolicy. */
    careerTrack?: { key: string; chosenAt?: Date; chosenBy?: string };
    /**
     * Languages the member wants to WORK IN. Deliberately not
     * StudentProfile.technicalBackground.programmingLanguages, which records what they
     * already know: "I know C from college" and "I want to build in Java" are different
     * facts, and collapsing them would let a course they sat decide their plan.
     */
    preferredLanguages?: string[];
    preferredTechnologies?: string[];
    minutesPerDay?: number;        // integer minutes, never display text
    daysPerWeek?: number;
    /**
     * When CareerPilot's own onboarding was completed. Distinct from `onboarded`, which
     * signup sets to true immediately and therefore cannot answer this, and from
     * StudentProfile.isProfileComplete, which is about a different form entirely.
     */
    contextCompletedAt?: Date;
    /** Lets a later module tell which schema a stored context was captured under. */
    contextVersion?: number;
    /**
     * Companies this member is preparing for, by Company.slug.
     *
     * PREPARATION CONTEXT, NOT A CAREER DIRECTION. `primaryRole` above is what they want to
     * become and is untouched by any of this: a member targeting Amazon, Microsoft and TCS
     * is still one backend engineer, and company readiness is that same role measured
     * against three different sets of expectations.
     *
     * A short list on the member rather than a collection of its own. It is capped at a
     * handful, only ever read for this one member, and has no attributes worth querying
     * across — a collection would be a join for no gain.
     */
    targetCompanies?: { slug: string; primary: boolean; addedAt: Date }[];

    careerScore?: number;      // cached from latest assessment (for card/Mission Control)
    level?: string;
    /**
     * Which instrument produced `careerScore`.
     *
     * Absent means the legacy Career Readiness questionnaire, because every score that
     * predates role readiness came from it and backfilling a value onto historic members
     * would assert a migration that never happened. A member is only 'role_readiness' once
     * they have actually sat a skill assessment that covered enough of their blueprint.
     */
    careerScoreSource?: 'role_readiness' | 'legacy_questionnaire';
    careerScoreAt?: Date;
    /** How much of the role blueprint the score is based on, 0-100. */
    careerScoreCoverage?: number;
    careerScoreConfidence?: 'LOW' | 'MEDIUM' | 'HIGH';
    shareSlug?: string;        // public shareable CareerPilot card slug
    passwordSet?: boolean;     // member chose their own password (vs the signup placeholder)
    /**
     * The campaign that produced this member.
     *
     * Carried up from the pending signup when the account is created, so a lead that never
     * converts and a member who did are answered by the same field in two places rather than
     * by a join nobody remembers to write.
     */
    attribution?: ICareerPilotAttribution;
    /** Set when `attribution` was reconstructed after signup (from activity or a payment), not captured live. */
    attributionReconstructed?: string;
    /**
     * Answers to sign-up questions an admin added (PassportConfig.onboardingFields with
     * `custom: true`), by field key. The shipped questions map onto the named fields above;
     * these have nowhere else to go, and were discarded at verification before this existed.
     */
    customFields?: Record<string, string>;
  };
  phone?: string;
  /**
   * An LMS DEMO STUDENT (services/lmsDemoService.ts). Absent on every real account. Kept off the
   * Users screen and listed on the LMS Demo screen instead; after `expiresAt` the account can only
   * see the end-of-demo screen.
   */
  lmsDemo?: {
    at: Date;
    expiresAt: Date;
    source: 'self' | 'given';
    by?: string;
    byName?: string;
    leadId?: mongoose.Types.ObjectId;
    status?: string;
    endedAt?: Date;
    endedBy?: string;
    talkRequestedAt?: Date;
    moreTimeRequestedAt?: Date;
    lastSeenAt?: Date;
    aiDay?: string;
    aiUsed?: number;
    mockDay?: string;
    mockUsed?: number;
    commDay?: string;
    commUsed?: number;
  };
  // Student enrolment status. Inactive = never really attended; Discontinued = joined, then
  // stopped coming. Both also set isActive=false (login blocked, left out of reports).
  // Completed = finished the course; unlike the other two it keeps login (until access ends).
  studentStatus?: 'active' | 'inactive' | 'discontinued' | 'completed';
  studentStatusAt?: Date;
  studentStatusReason?: string;
  studentStatusNote?: string;
  studentStatusBy?: mongoose.Types.ObjectId;
  /** Every status change, newest last (services/studentLifecycleService.ts). */
  studentStatusHistory?: { status: string; at: Date; reason?: string; note?: string; by?: mongoose.Types.ObjectId; changedAt: Date; source?: string }[];
  /**
   * LMS access window. Starts on the day the student FIRST joined a batch (lmsJoinedAt; batchJoinedDate
   * resets on every batch move, so it cannot be the start) and lasts the institute's access days
   * (365 by default). accessUntil is set only when an admin extends or changes it.
   */
  lmsJoinedAt?: Date;
  accessUntil?: Date;
  accessHistory?: { from?: Date; to?: Date; reason: string; by?: mongoose.Types.ObjectId; at: Date }[];
  /** The access end date the "access ending" WhatsApp was last sent for (once per end date). */
  accessReminderFor?: Date;
  avatar?: string;
  bio?: string;
  linkedin?: string;
  github?: string;
  // Canonical placement status (the single source of truth for "is this student placed").
  // Set by the placement service when a drive/partner marks the student placed.
  placement?: {
    status: 'not_placed' | 'placed' | 'multiple_offers';
    company?: string;
    role?: string;
    ctc?: number;              // LPA
    source?: 'drive' | 'partner' | 'manual';
    offers?: number;
    placedAt?: Date;
    driveId?: mongoose.Types.ObjectId;
    partnerId?: mongoose.Types.ObjectId;
  };
  resetToken?: string;
  resetTokenExpires?: Date;
  createdAt: Date;
  updatedAt: Date;
  comparePassword(password: string): Promise<boolean>;
}

const UserSchema: Schema = new Schema(
  {
    email: { 
      type: String, 
      required: true, 
      unique: true, 
      lowercase: true,
      trim: true 
    },
    firstName: { 
      type: String, 
      required: true,
      trim: true 
    },
    lastName: { 
      type: String, 
      required: true,
      trim: true 
    },
    password: { 
      type: String, 
      required: true 
    },
    role: { 
      type: String, 
      enum: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR', 'STAFF', 'STUDENT', 'GUEST', 'PLACEMENT_PARTNER'], 
      default: 'STUDENT' 
    },
    tenantId: { 
      type: mongoose.Types.ObjectId, 
      ref: 'Tenant', 
      required: true 
    },
    batchId: {
      type: mongoose.Types.ObjectId,
      ref: 'Batch',
      default: null
    },
    placementBatchIds: {
      type: [{ type: mongoose.Types.ObjectId, ref: 'Batch' }],
      default: undefined
    },
    batchJoinedDate: {
      type: Date,
      default: null
    },
    lmsLastActiveAt: { type: Date },
    lastLoginAt: { type: Date },
    customRoleId: {
      type: mongoose.Types.ObjectId,
      ref: 'Role',
      default: null
    },
    managerId: {
      type: mongoose.Types.ObjectId,
      ref: 'User',
      default: null
    },
    leadDataScope: {
      type: String,
      enum: ['ALL', 'TEAM', 'OWN', 'CAMPAIGNS'],
      default: undefined
    },
    leadCampaigns: {
      type: new Schema({
        campaigns: { type: [new Schema({ key: { type: String, trim: true, maxlength: 300 }, name: { type: String, trim: true, maxlength: 300 } }, { _id: false })], default: [] },
        prefixes: { type: [{ type: String, trim: true, maxlength: 120 }], default: [] },
      }, { _id: false }),
      default: undefined,
    },
    dashboardWidgets: {
      type: [String],
      default: null
    },
    isActive: { 
      type: Boolean, 
      default: true 
    },
    isSystemUser: { type: Boolean, default: undefined },
    profileComplete: {
      type: Boolean,
      default: false
    },
    passport: {
      program:         { type: String },
      branch:          { type: String },
      graduationMonth: { type: Number },
      graduationYear:  { type: Number },
      graduated:       { type: Boolean },
      stage:           { type: String, index: true },
      background:      { type: String },
      stageComputedAt: { type: Date },
      active:      { type: Boolean, default: false },
      product:     { type: String },
      activatedAt: { type: Date },
      expiresAt:   { type: Date },
      /**
       * A membership an admin granted rather than one somebody paid for.
       *
       * Access itself still runs through `active` + `expiresAt`, so every gate in the
       * product works unchanged and nothing has to learn about grants. This block only
       * records WHY the membership exists, which is the part a hand-edit to the database
       * loses: who granted it, when, what for, and when it lapses on its own.
       *
       * `passport.product` is set to a distinct value for a grant, so a complimentary
       * account is never counted alongside sales. Revenue is read from Payment rows
       * regardless, but member counts are read from `product` and would otherwise include
       * every demo ever issued.
       */
      grant: {
        by:        { type: Schema.Types.ObjectId, ref: 'User' },
        byName:    { type: String },
        at:        { type: Date },
        reason:    { type: String },
        /** What was asked for, kept beside expiresAt so a shortened grant is visible. */
        days:      { type: Number },
      },
      /**
       * A TRIAL: limited access for a set time (data/trialPolicy.ts). Not a membership — `active`
       * is never set by it. `items` is a copy of the plan when it was given, so editing the plan
       * later does not change a trial already running.
       */
      trial: {
        planId:      { type: Schema.Types.ObjectId, ref: 'TrialPlan' },
        planName:    { type: String },
        startedAt:   { type: Date },
        endsAt:      { type: Date },
        /** Set when an admin ends it early. */
        endedAt:     { type: Date },
        /** Set when the member paid while on it — what the trial report counts. */
        convertedAt: { type: Date },
        items:       { type: Schema.Types.Mixed },
        /** The practice problems this trial shows, fixed the first time they open Practice. */
        practiceIds: [{ type: Schema.Types.ObjectId }],
        /** True when the plan named its problems: practiceIds is then exactly those, never topped up. */
        practicePicked: { type: Boolean },
        by:         { type: Schema.Types.ObjectId, ref: 'User' },
        byName:      { type: String },
        reason:      { type: String },
      },
      /**
       * A DEMO ACCOUNT (data/demoPolicy.ts): the super admin's demo plan this account shows, the year
       * on screen now, and what the account was before — so ending the demo or a Full reset puts
       * it back exactly. Absent on every ordinary account.
       */
      demo: {
        type: new Schema({
          planId:   { type: Schema.Types.ObjectId, ref: 'DemoPlan' },
          planName: { type: String },
          year:     { type: String },
          by:       { type: String },
          byName:   { type: String },
          at:       { type: Date },
          note:     { type: String },
          previous: { type: Schema.Types.Mixed },
        }, { _id: false }),
        default: undefined,
      },
      // Drop-off tracking. Signing up and proving you own the number are different
      // events, and until now only the first left a trace — so someone who never
      // entered their OTP looked identical to someone who verified and then stalled.
      // Absent on anyone who joined before this shipped; the funnel says so rather
      // than guessing.
      verifiedAt:  { type: Date },
      /** Touched on every login. What "gone quiet" is measured from. */
      lastSeenAt:  { type: Date },
      onboarded:   { type: Boolean, default: false },
      degree:      { type: String },
      yearOfStudy: { type: String },
      careerGoal:  { type: String },
      pathway:     { type: String },
      careerScore: { type: Number },
      level:       { type: String },
      careerScoreSource:     { type: String, enum: ['role_readiness', 'legacy_questionnaire'] },
      careerScoreAt:         { type: Date },
      careerScoreCoverage:   { type: Number },
      careerScoreConfidence: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH'] },
      city:        { type: String },

      // CareerPilot career context. Every field optional with no default, so an existing
      // member document is untouched until they actually complete onboarding — nothing
      // is backfilled and nothing is assumed on their behalf.
      careerDomain:          { type: String },
      primaryRole:           { type: String },
      secondaryRole:         { type: String },
      preferredLanguages:    { type: [String], default: undefined },
      preferredTechnologies: { type: [String], default: undefined },
      // Career track (Year 3 and 4): the role + language roadmap the student picked, or an admin
      // set. Absent until chosen; see data/careerTrackPolicy.ts.
      careerTrack: {
        type: new mongoose.Schema({
          key:      { type: String },
          chosenAt: { type: Date },
          chosenBy: { type: String },   // 'student', or the admin's id
        }, { _id: false }),
        default: undefined,
      },
      minutesPerDay:         { type: Number },
      daysPerWeek:           { type: Number },
      contextCompletedAt:    { type: Date },
      contextVersion:        { type: Number },

      // Companies the member is preparing for. `default: undefined` so a member who has
      // chosen none carries no array at all, exactly like the context fields above.
      targetCompanies: {
        type: [new Schema({
          slug:    { type: String, required: true },
          primary: { type: Boolean, default: false },
          addedAt: { type: Date, default: Date.now },
        }, { _id: false })],
        default: undefined,
      },

      shareSlug:   { type: String, index: true },
      passwordSet: { type: Boolean, default: false },
      attribution: { type: CareerPilotAttributionSchema, default: undefined },
      attributionReconstructed: { type: String },
      customFields: { type: Schema.Types.Mixed, default: undefined },
    },
    phone: {
      type: String,
      default: null
    },
    // A real sub-schema, not Mixed: without it Mongoose silently drops a $set on lmsDemo.*.
    lmsDemo: {
      type: new Schema({
        at:        { type: Date, required: true },
        expiresAt: { type: Date, required: true },
        source:    { type: String, enum: ['self', 'given'], default: 'self' },
        by:        { type: String },
        byName:    { type: String },
        leadId:    { type: Schema.Types.ObjectId, ref: 'Lead' },
        status:    { type: String },
        endedAt:   { type: Date },
        endedBy:   { type: String },
        talkRequestedAt:     { type: Date },
        moreTimeRequestedAt: { type: Date },
        lastSeenAt: { type: Date },
        aiDay:     { type: String },
        aiUsed:    { type: Number, default: 0 },
        mockDay:   { type: String },
        mockUsed:  { type: Number, default: 0 },
        commDay:   { type: String },
        commUsed:  { type: Number, default: 0 },
      }, { _id: false }),
      default: undefined,
    },
    studentStatus: { type: String, enum: ['active', 'inactive', 'discontinued', 'completed'] },
    studentStatusAt: { type: Date },
    studentStatusReason: { type: String, trim: true },
    studentStatusNote: { type: String, trim: true, maxlength: 500 },
    studentStatusBy: { type: Schema.Types.ObjectId, ref: 'User' },
    studentStatusHistory: {
      type: [new Schema({
        status: { type: String, required: true },
        at: { type: Date, required: true },
        reason: { type: String, trim: true },
        note: { type: String, trim: true, maxlength: 500 },
        by: { type: Schema.Types.ObjectId, ref: 'User' },
        changedAt: { type: Date, default: Date.now },
        source: { type: String, trim: true },
      }, { _id: false })],
      default: undefined,
    },
    lmsJoinedAt: { type: Date },
    accessUntil: { type: Date },
    accessHistory: {
      type: [new Schema({
        from: { type: Date },
        to: { type: Date },
        reason: { type: String, trim: true, maxlength: 300 },
        by: { type: Schema.Types.ObjectId, ref: 'User' },
        at: { type: Date, default: Date.now },
      }, { _id: false })],
      default: undefined,
    },
    accessReminderFor: { type: Date },
    avatar: {
      type: String,
      default: null
    },
    bio: {
      type: String,
      default: null
    },
    // Saved with https:// in front, so the link opens LinkedIn / GitHub and not a page of the LMS.
    linkedin: {
      type: String,
      default: null,
      set: (v: any) => (v == null ? v : normalizeExternalUrl(v) || null),
    },
    github: {
      type: String,
      default: null,
      set: (v: any) => (v == null ? v : normalizeExternalUrl(v) || null),
    },
    placement: {
      type: {
        status: { type: String, enum: ['not_placed', 'placed', 'multiple_offers'], default: 'not_placed' },
        company: { type: String },
        role: { type: String },
        ctc: { type: Number },
        source: { type: String, enum: ['drive', 'partner', 'manual'] },
        offers: { type: Number, default: 0 },
        placedAt: { type: Date },
        driveId: { type: mongoose.Types.ObjectId, ref: 'PlacementDrive' },
        partnerId: { type: mongoose.Types.ObjectId, ref: 'PlacementPartner' },
        _id: false,
      },
      default: undefined,
    },
    resetToken: {
      type: String,
      default: null
    },
    resetTokenExpires: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

// Hash password before saving
UserSchema.pre<IUser>('save', async function(next) {
  if (!this.isModified('password')) return next();
  
  try {
    const salt = await bcryptjs.genSalt(10);
    this.password = await bcryptjs.hash(this.password, salt);
    next();
  } catch (error: any) {
    next(error);
  }
});

// Compare password method
UserSchema.methods.comparePassword = async function(password: string): Promise<boolean> {
  return await bcryptjs.compare(password, this.password);
};

/*
 * A password hash or reset token must never reach a browser. Any handler that sends a user
 * document with res.json goes through toJSON, so strip them here as the last line of defence
 * (lean() results bypass this — those queries must select fields explicitly).
 */
UserSchema.set('toJSON', {
  transform: (_doc: any, ret: any) => {
    delete ret.password;
    delete ret.resetToken;
    delete ret.resetTokenExpires;
    return ret;
  },
});

// Placement batch member lists; sparse because almost nobody has one.
UserSchema.index({ placementBatchIds: 1 }, { sparse: true });
// Exact phone lookups (utils/leadPhone.phoneCandidates) — the WhatsApp inbox links a chat to its student.
UserSchema.index({ tenantId: 1, phone: 1 });
// LMS demo students: the LMS Demo screen lists them, every other list leaves them out.
UserSchema.index({ tenantId: 1, 'lmsDemo.at': -1 }, { partialFilterExpression: { 'lmsDemo.at': { $exists: true } } });

export default mongoose.model<IUser>('User', UserSchema);