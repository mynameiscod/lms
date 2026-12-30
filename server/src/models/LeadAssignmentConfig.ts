import mongoose, { Document, Schema } from 'mongoose';

/**
 * The ONE place an institute decides how new leads get a counsellor (owner decision 2026-11-09).
 * Replaces Lead Distribution and the assignment part of Lead Scoring.
 *
 *   manual       nobody is assigned automatically; admins assign by hand
 *   round_robin  rotate between the members who are switched on as available
 *   rules        first matching rule (source / course) rotates between its own members;
 *                a lead no rule matches falls back to round robin over all members
 */
export type LeadAssignmentMode = 'manual' | 'round_robin' | 'rules';

export interface IAssignmentMember {
  userId: mongoose.Types.ObjectId;
  available: boolean;         // off = on leave / not taking leads; skipped by every method
  maxPerDay?: number | null;  // optional daily cap (IST day); empty = no cap
  gender?: 'male' | 'female' | null; // for the gender preference; empty = takes any lead
}

/**
 * Gender preference (owner decision 2026-12-08): 'opposite' gives a female lead to a male
 * counsellor and a male lead to a female counsellor when one is free, otherwise anyone in the
 * normal rotation. A lead whose gender is unknown always uses the normal rotation.
 */
export type GenderPreference = 'off' | 'opposite';

export interface IAssignmentRuleV2 {
  name: string;
  enabled: boolean;
  sources: string[];          // lead.source values; empty = any source
  courses: string[];          // matched (case-insensitive, contains) against lead.courseInterest; empty = any
  members: mongoose.Types.ObjectId[];
  /**
   * "Always these people" (owner decision 2026-12-30, FDE → Siva Prasad): leave and daily limits
   * are ignored, and a lead that already has another counsellor moves to them when it asks again
   * for this course. Rule members need not be in the main rotation; those who are not get only
   * this rule's leads.
   */
  always?: boolean;
}

export interface ILeadAssignmentConfig extends Document {
  tenantId: mongoose.Types.ObjectId;
  mode: LeadAssignmentMode;
  members: IAssignmentMember[];
  rules: IAssignmentRuleV2[];
  genderPreference: GenderPreference;
  /**
   * Which custom roles can receive leads (owner decision 2026-12-12: managers handle leads too).
   * Unset = the original rule (roles whose name contains "BDM"). Super Admin and System Admin can
   * always receive leads. Only Super Admin / System Admin may change this list.
   */
  receiverRoleIds?: mongoose.Types.ObjectId[] | null;
  /** Who got each pool's last lead, one entry per pool ("all" or "rule:<index>"). */
  pointers: Map<string, string>;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const MemberSchema = new Schema<IAssignmentMember>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  available: { type: Boolean, default: true },
  maxPerDay: { type: Number, default: null, min: 0 },
  gender: { type: String, enum: ['male', 'female', null], default: null },
}, { _id: false });

const RuleSchema = new Schema<IAssignmentRuleV2>({
  name: { type: String, trim: true, default: '' },
  enabled: { type: Boolean, default: true },
  sources: [{ type: String, trim: true }],
  courses: [{ type: String, trim: true }],
  members: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  always: { type: Boolean, default: false },
}, { _id: false });

const LeadAssignmentConfigSchema = new Schema<ILeadAssignmentConfig>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, unique: true },
  mode: { type: String, enum: ['manual', 'round_robin', 'rules'], default: 'manual' },
  members: { type: [MemberSchema], default: [] },
  rules: { type: [RuleSchema], default: [] },
  genderPreference: { type: String, enum: ['off', 'opposite'], default: 'off' },
  receiverRoleIds: { type: [{ type: Schema.Types.ObjectId, ref: 'Role' }], default: undefined },
  pointers: { type: Map, of: String, default: {} },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

export default mongoose.model<ILeadAssignmentConfig>('LeadAssignmentConfig', LeadAssignmentConfigSchema);
