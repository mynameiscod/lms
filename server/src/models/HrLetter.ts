import mongoose, { Schema, Document } from 'mongoose';

/**
 * HR Letters — offer letters (P1), later appointment, hike/promotion and experience/relieving.
 *
 *   HrLetterSettings  one per institute: letterhead, signatory, salary breakup rule, documents to collect
 *   HrLetterTemplate  the wording of a letter type, with {{placeholders}}
 *   HrLetter          one letter to one person: prepared → approved → sent → accepted / declined
 *
 * A sent letter is frozen: its text, salary table and PDF never change when a template or the
 * settings are edited later. Design: docs/design/hr-letters.md
 */

export const LETTER_TYPES = ['offer', 'appointment', 'hike', 'experience', 'relieving'] as const;
export type LetterType = typeof LETTER_TYPES[number];

export const LETTER_STATUSES = ['draft', 'pending_approval', 'approved', 'sent', 'viewed', 'accepted', 'declined', 'expired', 'withdrawn'] as const;
export type LetterStatus = typeof LETTER_STATUSES[number];

/** How one salary line is worked out from the CTC. `remainder` takes whatever is left so the table adds up to the CTC. */
export const COMPONENT_BASES = ['percent_ctc', 'percent_basic', 'fixed_annual', 'remainder'] as const;

const SalaryRuleSchema = new Schema({
  name: { type: String, required: true, trim: true },
  basis: { type: String, enum: COMPONENT_BASES, required: true },
  value: { type: Number, default: 0 },
  /** Optional ceiling per month (e.g. employer PF capped at ₹1,800/month). */
  capMonthly: { type: Number, default: 0 },
}, { _id: false });

const RequiredDocSchema = new Schema({
  key: { type: String, required: true, trim: true },
  label: { type: String, required: true, trim: true },
  required: { type: Boolean, default: false },
}, { _id: false });

const HrLetterSettingsSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, unique: true },
  companyName: { type: String, trim: true, default: '' },
  address: { type: String, trim: true, default: '' },
  /** One line under the address: website, CIN, GST — whatever the institute wants on every page. */
  footer: { type: String, trim: true, default: '' },
  logoFileId: { type: Schema.Types.ObjectId, default: null },
  signatoryName: { type: String, trim: true, default: '' },
  signatoryTitle: { type: String, trim: true, default: '' },
  signatureFileId: { type: Schema.Types.ObjectId, default: null },
  refPrefix: { type: String, trim: true, default: 'HR' },
  offerValidDays: { type: Number, default: 7, min: 1, max: 90 },
  salaryRules: { type: [SalaryRuleSchema], default: undefined },
  requiredDocs: { type: [RequiredDocSchema], default: undefined },
  /** Told on WhatsApp/email when someone accepts or declines. */
  hrNotifyPhones: { type: [String], default: [] },
  hrNotifyEmails: { type: [String], default: [] },
  /** Days before an offer expires to remind the person once (0 = no reminder). */
  reminderDaysBefore: { type: Number, default: 2, min: 0, max: 30 },
  /**
   * On a new joiner's joining date (from an accepted offer): `off` does nothing, `approval` prepares
   * the appointment letter and puts it in "Waiting for approval", `auto` prepares, approves and sends it.
   */
  appointmentOnJoining: { type: String, enum: ['off', 'approval', 'auto'], default: 'approval' },
  updatedBy: { type: Schema.Types.ObjectId, default: null },
}, { timestamps: true });

const HrLetterTemplateSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  type: { type: String, enum: LETTER_TYPES, required: true },
  name: { type: String, required: true, trim: true },
  subject: { type: String, trim: true, default: '' },
  body: { type: String, default: '' },
  includeSalaryTable: { type: Boolean, default: true },
  requiresAcceptance: { type: Boolean, default: true },
  active: { type: Boolean, default: true },
  createdBy: { type: Schema.Types.ObjectId, default: null },
  updatedBy: { type: Schema.Types.ObjectId, default: null },
}, { timestamps: true });
HrLetterTemplateSchema.index({ tenantId: 1, type: 1, active: 1 });

const SalaryRowSchema = new Schema({
  name: { type: String, required: true },
  annual: { type: Number, default: 0 },
  monthly: { type: Number, default: 0 },
}, { _id: false });

const HrLetterSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  type: { type: String, enum: LETTER_TYPES, required: true },
  templateId: { type: Schema.Types.ObjectId, ref: 'HrLetterTemplate', default: null },
  /** An existing employee, or (for a new hire) the candidate's own details below. */
  employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
  candidate: {
    firstName: { type: String, trim: true, default: '' },
    lastName: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, lowercase: true, default: '' },
    phone: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
  },
  fields: {
    designation: { type: String, trim: true, default: '' },
    department: { type: String, trim: true, default: '' },
    employmentType: { type: String, trim: true, default: '' },
    workLocation: { type: String, trim: true, default: '' },
    joiningDate: { type: Date, default: null },
    ctc: { type: Number, default: 0 },
    probationMonths: { type: Number, default: 6 },
    noticeDays: { type: Number, default: 30 },
    reportingManagerId: { type: Schema.Types.ObjectId, default: null },
    reportingManagerName: { type: String, trim: true, default: '' },
    /** Hike / promotion letters. */
    previousCtc: { type: Number, default: 0 },
    previousDesignation: { type: String, trim: true, default: '' },
    effectiveDate: { type: Date, default: null },
    /** Experience / relieving letters. */
    exitDate: { type: Date, default: null },
  },
  subject: { type: String, default: '' },
  /** The wording with placeholders already filled in; editable while a draft. */
  body: { type: String, default: '' },
  includeSalaryTable: { type: Boolean, default: true },
  requiresAcceptance: { type: Boolean, default: true },
  salaryRows: { type: [SalaryRowSchema], default: [] },
  status: { type: String, enum: LETTER_STATUSES, default: 'draft' },
  refNo: { type: String, default: '' },
  validUntil: { type: Date, default: null },

  submittedAt: Date,
  submittedBy: { type: Schema.Types.ObjectId, default: null },
  approvedAt: Date,
  approvedBy: { type: Schema.Types.ObjectId, default: null },
  approvedByName: { type: String, default: '' },
  rejectionNote: { type: String, default: '' },

  /** sha256 of the secret link token; the token itself is only ever in the message sent. */
  tokenHash: { type: String, default: '', index: true },
  /** The same token, encrypted, so a reminder can repeat the link already sent instead of replacing it. */
  tokenEnc: { type: String, default: '', select: false },
  reminderSentAt: Date,
  /** `joining_day`: prepared automatically on the joining date from the accepted offer `sourceLetterId`. */
  source: { type: String, enum: ['manual', 'joining_day'], default: 'manual' },
  sourceLetterId: { type: Schema.Types.ObjectId, default: null },
  sentAt: Date,
  sentBy: { type: Schema.Types.ObjectId, default: null },
  sentVia: { type: [String], default: [] },
  sendErrors: { type: [String], default: [] },
  viewedAt: Date,
  /** The issued letter as sent — and, once accepted, the copy with the acceptance page. */
  pdfFileId: { type: Schema.Types.ObjectId, default: null },
  pdfHash: { type: String, default: '' },
  signedPdfFileId: { type: Schema.Types.ObjectId, default: null },

  acceptedAt: Date,
  signature: {
    typedName: { type: String, default: '' },
    imageFileId: { type: Schema.Types.ObjectId, default: null },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '' },
    otpPhone: { type: String, default: '' },
  },
  declinedAt: Date,
  declineReason: { type: String, default: '' },
  withdrawnAt: Date,
  withdrawReason: { type: String, default: '' },

  candidateDocs: [{ key: String, label: String, fileId: Schema.Types.ObjectId, at: { type: Date, default: Date.now } }],
  docsCompletedAt: Date,
  createdEmployeeId: { type: Schema.Types.ObjectId, default: null },

  trail: [{ at: { type: Date, default: Date.now }, by: { type: Schema.Types.ObjectId, default: null }, byName: String, action: String, note: String }],
  createdBy: { type: Schema.Types.ObjectId, default: null },
  createdByName: { type: String, default: '' },
}, { timestamps: true });
HrLetterSchema.index({ tenantId: 1, status: 1, createdAt: -1 });
HrLetterSchema.index({ tenantId: 1, employeeId: 1, createdAt: -1 });

export const HrLetterSettings = mongoose.model<Document & Record<string, any>>('HrLetterSettings', HrLetterSettingsSchema);
export const HrLetterTemplate = mongoose.model<Document & Record<string, any>>('HrLetterTemplate', HrLetterTemplateSchema);
export const HrLetter = mongoose.model<Document & Record<string, any>>('HrLetter', HrLetterSchema);
