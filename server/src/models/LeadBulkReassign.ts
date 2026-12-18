import mongoose, { Schema, Document } from 'mongoose';
import { leadScopePlugin } from '../services/leadAccess';

/**
 * One "Bulk reassign" run on the Lead Dashboard: many leads shared out between counsellors
 * (round robin or fewest open leads first), optionally moved to a stage.
 *
 * Each lead's before/after is kept so the run can be undone within UNDO_DAYS: owner back,
 * stage back, the follow-up tasks that moved go back, and the "call this lead" tasks the run
 * created are cancelled. A lead someone has reassigned or moved since is left as it is.
 */
export const UNDO_DAYS = 7;
export const BULK_REASSIGN_MAX = 5000;

export type BulkSplit = 'round_robin' | 'least_loaded';
export type BulkRunStatus = 'running' | 'done' | 'failed' | 'undoing' | 'undone';

export interface IBulkReassignItem {
  leadId: mongoose.Types.ObjectId;
  fromOwner: mongoose.Types.ObjectId | null;
  toOwner: mongoose.Types.ObjectId;
  fromStageId: mongoose.Types.ObjectId | null;
  fromSubStageId: mongoose.Types.ObjectId | null;
  /** The reason the lead had before, so Undo can put it back with its sub-stage. */
  fromReasonId?: mongoose.Types.ObjectId | null;
  fromReasonDetail?: string;
  /** 'moved' | 'pending_approval' | 'unchanged' | 'failed' | 'skipped' ('' when no stage was chosen). */
  stageResult: string;
  stageError?: string;
  movedTaskIds: mongoose.Types.ObjectId[];
  contactTaskId?: mongoose.Types.ObjectId | null;
  /** False when the owner changed in the meantime and this lead was not touched. */
  applied: boolean;
  undone?: boolean;
}

export interface ILeadBulkReassign extends Document {
  tenantId: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  createdByName: string;
  status: BulkRunStatus;
  /** What was picked: "312 leads matching the filters" / "25 ticked leads". */
  pickedLabel: string;
  split: BulkSplit;
  genderPreference: boolean;
  counsellorIds: mongoose.Types.ObjectId[];
  stageId?: mongoose.Types.ObjectId | null;
  subStageId?: mongoose.Types.ObjectId | null;
  stageName?: string;
  note?: string;
  total: number;
  processed: number;
  reassigned: number;
  skipped: { reason: string; count: number }[];
  stage: { moved: number; pendingApproval: number; unchanged: number; failed: number };
  perCounsellor: { userId: mongoose.Types.ObjectId; name: string; count: number }[];
  items: IBulkReassignItem[];
  error?: string;
  finishedAt?: Date;
  undoneAt?: Date;
  undoneBy?: mongoose.Types.ObjectId;
  undo?: { restored: number; leftAlone: number; stageFailed: number };
  /** Why stage moves were refused, grouped: shown on the result screen. */
  stageErrors?: { message: string; count: number }[];
  createdAt: Date;
  updatedAt: Date;
}

const ItemSchema = new Schema<IBulkReassignItem>({
  leadId: { type: Schema.Types.ObjectId, ref: 'Lead', required: true },
  fromOwner: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  toOwner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  fromStageId: { type: Schema.Types.ObjectId, default: null },
  fromSubStageId: { type: Schema.Types.ObjectId, default: null },
  fromReasonId: { type: Schema.Types.ObjectId, default: null },
  fromReasonDetail: { type: String },
  stageResult: { type: String, default: '' },
  stageError: { type: String },
  movedTaskIds: [{ type: Schema.Types.ObjectId }],
  contactTaskId: { type: Schema.Types.ObjectId, default: null },
  applied: { type: Boolean, default: false },
  undone: { type: Boolean },
}, { _id: false });

const LeadBulkReassignSchema = new Schema<ILeadBulkReassign>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  createdByName: { type: String, default: '' },
  status: { type: String, enum: ['running', 'done', 'failed', 'undoing', 'undone'], default: 'running' },
  pickedLabel: { type: String, default: '' },
  split: { type: String, enum: ['round_robin', 'least_loaded'], default: 'round_robin' },
  genderPreference: { type: Boolean, default: false },
  counsellorIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  stageId: { type: Schema.Types.ObjectId, default: null },
  subStageId: { type: Schema.Types.ObjectId, default: null },
  stageName: { type: String },
  note: { type: String },
  total: { type: Number, default: 0 },
  processed: { type: Number, default: 0 },
  reassigned: { type: Number, default: 0 },
  skipped: [{ _id: false, reason: String, count: Number }],
  stage: {
    moved: { type: Number, default: 0 }, pendingApproval: { type: Number, default: 0 },
    unchanged: { type: Number, default: 0 }, failed: { type: Number, default: 0 },
  },
  perCounsellor: [{ _id: false, userId: { type: Schema.Types.ObjectId, ref: 'User' }, name: String, count: Number }],
  items: [ItemSchema],
  error: { type: String },
  finishedAt: { type: Date },
  undoneAt: { type: Date },
  undoneBy: { type: Schema.Types.ObjectId, ref: 'User' },
  undo: { restored: Number, leftAlone: Number, stageFailed: Number },
  stageErrors: [{ _id: false, message: String, count: Number }],
}, { timestamps: true });

LeadBulkReassignSchema.index({ tenantId: 1, createdAt: -1 });

// Campaign-limited people see only their leads' rows (services/leadAccess.ts).
LeadBulkReassignSchema.plugin(leadScopePlugin, { none: true });
export default mongoose.model<ILeadBulkReassign>('LeadBulkReassign', LeadBulkReassignSchema);
