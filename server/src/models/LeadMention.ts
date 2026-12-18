import mongoose, { Schema, Document } from 'mongoose';
import { leadScopePlugin } from '../services/leadAccess';

/**
 * A TAG on a lead (2026-12-03): "@Kavitha please follow up" written in a note or a stage move.
 *
 * One row per person tagged. The tagged person is told (bell, popup, and the Lead Alerts channels),
 * can open that lead even if it is not theirs, replies on it, and marks it done. Every step is also
 * written to the lead's activity history (type 'mention') so the lead shows who asked what and when.
 *
 * services/leadMentionService.ts has the rules; reminders run with the Lead Alerts jobs.
 */

export type MentionStatus = 'open' | 'done';
export type MentionSource = 'note' | 'stage_change' | 'activity';

export interface IMentionReply {
  _id?: mongoose.Types.ObjectId;
  by: mongoose.Types.ObjectId;
  text: string;
  at: Date;
}

export interface ILeadMention extends Document {
  tenantId: mongoose.Types.ObjectId;
  leadId: mongoose.Types.ObjectId;
  leadName: string;
  fromUser: mongoose.Types.ObjectId;
  toUser: mongoose.Types.ObjectId;
  text: string;
  source: MentionSource;
  status: MentionStatus;
  seenAt?: Date | null;
  replies: IMentionReply[];
  /** Last time the tagged person wrote a reply (reminders stop once they have). */
  lastReplyByToAt?: Date | null;
  doneAt?: Date | null;
  doneBy?: mongoose.Types.ObjectId | null;
  doneNote?: string;
  remindedAt?: Date | null;
  escalatedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const ReplySchema = new Schema<IMentionReply>({
  by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, required: true, trim: true, maxlength: 2000 },
  at: { type: Date, default: Date.now },
});

const LeadMentionSchema = new Schema<ILeadMention>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  leadId: { type: Schema.Types.ObjectId, ref: 'Lead', required: true },
  leadName: { type: String, default: '' },
  fromUser: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  toUser: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, required: true, trim: true, maxlength: 4000 },
  source: { type: String, enum: ['note', 'stage_change', 'activity'], default: 'note' },
  status: { type: String, enum: ['open', 'done'], default: 'open' },
  seenAt: { type: Date, default: null },
  replies: { type: [ReplySchema], default: [] },
  lastReplyByToAt: { type: Date, default: null },
  doneAt: { type: Date, default: null },
  doneBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  doneNote: { type: String, default: '', maxlength: 2000 },
  remindedAt: { type: Date, default: null },
  escalatedAt: { type: Date, default: null },
}, { timestamps: true });

LeadMentionSchema.index({ tenantId: 1, toUser: 1, status: 1, createdAt: -1 });
LeadMentionSchema.index({ tenantId: 1, fromUser: 1, status: 1, createdAt: -1 });
LeadMentionSchema.index({ tenantId: 1, leadId: 1, createdAt: -1 });
LeadMentionSchema.index({ status: 1, createdAt: 1 });

// Campaign-limited people see only their leads' rows (services/leadAccess.ts).
LeadMentionSchema.plugin(leadScopePlugin, { path: 'leadId' });
export default mongoose.model<ILeadMention>('LeadMention', LeadMentionSchema);
