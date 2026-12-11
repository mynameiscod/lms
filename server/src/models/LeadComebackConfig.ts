import mongoose, { Schema, Document } from 'mongoose';

/**
 * Lost leads that come back, and the rule for marking a lead Lost (owner decisions 2026-12-11).
 * CRM automation → "When a Lost lead comes back". services/leadComebackService.ts.
 *
 *   mode             reopen             a Lost lead that enquires again moves to reopenStageId (default)
 *                    reopen_after_days  the same, only when it was lost at least afterDays ago
 *                    flag_only          the old behaviour: flagged "Enquired again", stage stays Lost
 *   reopenStageId    empty = the first active "New lead" stage
 *   reassignAfterDays  the same owner keeps it, unless they have left, there is no owner, or it was
 *                    lost at least this many days ago: then Lead Assignment (round robin / rules) picks.
 *                    0 = always keep the owner (unless they have left).
 *
 *   lostNeedsContact  a person can move a lead to Lost only after a call, WhatsApp, email or meeting
 *                    is logged on it. Admins can still do it, and the override is written on the lead.
 *   exemptSubStageIds / exemptStageIds  closes that need no contact (Wrong number, Duplicate…).
 *                    Never saved = picked by name (services/leadComebackService.defaultExempt).
 */
export type ComebackMode = 'reopen' | 'reopen_after_days' | 'flag_only';

export interface ILeadComebackConfig extends Document {
  tenantId: mongoose.Types.ObjectId;
  mode: ComebackMode;
  afterDays: number;
  reopenStageId?: mongoose.Types.ObjectId | null;
  reassignAfterDays: number;
  lostNeedsContact: boolean;
  exemptStageIds?: mongoose.Types.ObjectId[];
  exemptSubStageIds?: mongoose.Types.ObjectId[];
  /** False until an admin saves the exemptions, so the name-based defaults apply until then. */
  exemptSaved: boolean;
  updatedBy?: mongoose.Types.ObjectId;
}

const LeadComebackConfigSchema = new Schema<ILeadComebackConfig>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, unique: true },
  mode: { type: String, enum: ['reopen', 'reopen_after_days', 'flag_only'], default: 'reopen' },
  afterDays: { type: Number, default: 7, min: 1, max: 365 },
  reopenStageId: { type: Schema.Types.ObjectId, ref: 'LeadStage', default: null },
  reassignAfterDays: { type: Number, default: 90, min: 0, max: 1000 },
  lostNeedsContact: { type: Boolean, default: true },
  exemptStageIds: { type: [{ type: Schema.Types.ObjectId, ref: 'LeadStage' }], default: [] },
  exemptSubStageIds: { type: [{ type: Schema.Types.ObjectId, ref: 'LeadSubStage' }], default: [] },
  exemptSaved: { type: Boolean, default: false },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

export default mongoose.model<ILeadComebackConfig>('LeadComebackConfig', LeadComebackConfigSchema);
