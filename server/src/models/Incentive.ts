import mongoose, { Schema, Document } from 'mongoose';
import { leadScopePlugin } from '../services/leadAccess';

/**
 * Sales incentive programs ("Sales Champions"). Design: docs/design/sales-incentives.md.
 *
 *   IncentiveProgram      one program: settings (minimum fee, hold days…) and the terms people accept
 *   IncentivePlan         a level table (Rising Star 3 → ₹500 …), on own admissions or a team's
 *   IncentiveTeam         a leader and members, set up inside the program (not HR reporting lines)
 *   IncentiveParticipant  an employee taking part: which plan, and whether they accepted the terms
 *   IncentiveCredit       one admission: who gets credit, and where it is (fee → approval → hold → confirmed)
 *   IncentiveMonthClose   a month the admin closed: no admission can land in it any more
 *   IncentiveStatement    one person's month after close: the level table and team as they were, adjustments, payments
 *
 * Amounts are rupees. Months are IST 'YYYY-MM'.
 */

const ProgramSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  status: { type: String, enum: ['draft', 'active', 'closed'], default: 'draft' },
  /** Admissions enrolled on or after this IST day are picked up from leads. */
  startDate: { type: String, required: true },
  settings: {
    /** 'amount': at least minFeeValue rupees received. 'percent': at least minFeeValue % of the net course fee. */
    minFeeMode: { type: String, enum: ['amount', 'percent'], default: 'amount' },
    minFeeValue: { type: Number, default: 10000 },
    holdDays: { type: Number, default: 30 },
    /** Approvals for a month should be finished by this day of the next month. */
    cutoffDay: { type: Number, default: 5 },
    /** Create credits by themselves when a participant's lead is enrolled. */
    autoFromLeads: { type: Boolean, default: true },
    /** Participants see a ranking by admissions (never money). */
    leaderboard: { type: Boolean, default: false },
  },
  terms: {
    version: { type: Number, default: 1 },
    text: { type: String, default: '' },
    updatedAt: Date,
  },
  lastSyncAt: Date,
  /** IST day the "you are close to the next level" nudge last went out. */
  lastNudgeDay: { type: String, default: '' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });
ProgramSchema.index({ tenantId: 1, status: 1 });

const LevelSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  icon: { type: String, trim: true, maxlength: 8, default: '' },
  /** Admissions needed (team plans: the team's admissions). */
  min: { type: Number, required: true, min: 0 },
  /** The whole month's incentive at this level — levels are never added together. */
  amount: { type: Number, required: true, min: 0 },
}, { _id: false });

const PlanSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  programId: { type: Schema.Types.ObjectId, ref: 'IncentiveProgram', required: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  basis: { type: String, enum: ['own', 'team'], default: 'own' },
  /** Team plans: whether the leader's own admissions are added to the team total. */
  includeLeaderOwn: { type: Boolean, default: false },
  /**
   * The table over time. A month uses the latest version whose effectiveMonth is not after it, so an
   * edit made mid-month normally starts next month and nobody's target moves under them.
   */
  versions: [{
    _id: false,
    effectiveMonth: { type: String, required: true },
    levels: [LevelSchema],
    /** Rupees for each admission above the top level (0 = none). */
    perExtra: { type: Number, default: 0 },
    savedAt: { type: Date, default: Date.now },
    savedBy: String,
  }],
}, { timestamps: true });
PlanSchema.index({ tenantId: 1, programId: 1 });

const TeamSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  programId: { type: Schema.Types.ObjectId, ref: 'IncentiveProgram', required: true },
  name: { type: String, required: true, trim: true, maxlength: 60 },
  leaderEmployeeId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
  memberEmployeeIds: [{ type: Schema.Types.ObjectId, ref: 'Employee' }],
}, { timestamps: true });
TeamSchema.index({ tenantId: 1, programId: 1 });

const ParticipantSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  programId: { type: Schema.Types.ObjectId, ref: 'IncentiveProgram', required: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  planId: { type: Schema.Types.ObjectId, ref: 'IncentivePlan', required: true },
  /** IST day; admissions enrolled before it are not picked up for this person. */
  startDate: { type: String, required: true },
  status: { type: String, enum: ['active', 'paused', 'removed'], default: 'active' },
  /** Why the admin added someone the eligibility checks warned about. */
  overrideReason: { type: String, default: '' },
  termsAccepted: { version: Number, at: Date, ip: String, name: String },
  addedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });
ParticipantSchema.index({ programId: 1, employeeId: 1 }, { unique: true });
ParticipantSchema.index({ tenantId: 1, employeeId: 1 });

const CreditSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  programId: { type: Schema.Types.ObjectId, ref: 'IncentiveProgram', required: true },
  source: { type: String, enum: ['lead', 'manual'], required: true },
  leadId: { type: Schema.Types.ObjectId, ref: 'Lead', default: null },
  studentId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  studentName: { type: String, default: '' },
  phone: { type: String, default: '' },
  courseName: { type: String, default: '' },
  enrolledAt: Date,
  /** Net course fee (after discount) and what has been received, net of refunds. */
  courseFee: { type: Number, default: 0 },
  feeReceived: { type: Number, default: 0 },
  feeThreshold: { type: Number, default: 0 },
  /** When the received amount first reached the minimum. Decides the month. */
  feeReachedAt: Date,
  /** The month this admission counts in (the month the minimum fee was received). */
  month: { type: String, default: '' },
  creditTo: [{ _id: false, employeeId: { type: Schema.Types.ObjectId, ref: 'Employee' }, share: { type: Number, min: 1, max: 100 } }],
  status: {
    type: String,
    enum: ['waiting_fee', 'waiting_approval', 'on_hold', 'confirmed', 'paid', 'rejected', 'reversed'],
    default: 'waiting_fee',
  },
  approvedAt: Date,
  approvedByName: String,
  holdUntil: Date,
  confirmedAt: Date,
  /** Why it was rejected or reversed. */
  reason: { type: String, default: '' },
  note: { type: String, default: '' },
  history: [{ _id: false, action: String, byName: String, at: { type: Date, default: Date.now }, note: String }],
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });
CreditSchema.index({ programId: 1, leadId: 1 }, { unique: true, partialFilterExpression: { leadId: { $type: 'objectId' } } });
CreditSchema.index({ tenantId: 1, programId: 1, status: 1, month: 1 });
CreditSchema.index({ programId: 1, 'creditTo.employeeId': 1, month: 1 });
CreditSchema.index({ tenantId: 1, studentId: 1 });

const MonthCloseSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  programId: { type: Schema.Types.ObjectId, ref: 'IncentiveProgram', required: true },
  month: { type: String, required: true },
  closedAt: { type: Date, default: Date.now },
  closedByName: String,
}, { timestamps: true });
MonthCloseSchema.index({ programId: 1, month: 1 }, { unique: true });

const StatementSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  programId: { type: Schema.Types.ObjectId, ref: 'IncentiveProgram', required: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  month: { type: String, required: true },
  planName: String,
  basis: { type: String, enum: ['own', 'team'], default: 'own' },
  includeLeaderOwn: { type: Boolean, default: false },
  /** The table and the team exactly as they were when the month closed. */
  levels: [LevelSchema],
  perExtra: { type: Number, default: 0 },
  teamMemberIds: [{ type: Schema.Types.ObjectId, ref: 'Employee' }],
  /** Where the person stood at close. Later reversals (refunds in the hold) can only lower it. */
  atClose: { count: Number, confirmed: Number, levelName: String, amount: Number, confirmedAmount: Number },
  adjustments: [{ _id: false, amount: Number, reason: String, byName: String, at: { type: Date, default: Date.now } }],
  payments: [{ _id: false, amount: Number, paidOn: String, ref: String, byName: String, at: { type: Date, default: Date.now } }],
  closedAt: Date,
}, { timestamps: true });
StatementSchema.index({ programId: 1, month: 1, employeeId: 1 }, { unique: true });
StatementSchema.index({ tenantId: 1, employeeId: 1, month: -1 });

export interface IAny extends Document { [k: string]: any }
export const IncentiveProgram = mongoose.model<IAny>('IncentiveProgram', ProgramSchema);
export const IncentivePlan = mongoose.model<IAny>('IncentivePlan', PlanSchema);
export const IncentiveTeam = mongoose.model<IAny>('IncentiveTeam', TeamSchema);
export const IncentiveParticipant = mongoose.model<IAny>('IncentiveParticipant', ParticipantSchema);
// Campaign-limited people see only their leads' rows (services/leadAccess.ts).
CreditSchema.plugin(leadScopePlugin, { path: 'leadId' });
export const IncentiveCredit = mongoose.model<IAny>('IncentiveCredit', CreditSchema);
export const IncentiveMonthClose = mongoose.model<IAny>('IncentiveMonthClose', MonthCloseSchema);
export const IncentiveStatement = mongoose.model<IAny>('IncentiveStatement', StatementSchema);
