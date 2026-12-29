import mongoose, { Schema, Document } from 'mongoose';
import { leadScopePlugin } from '../services/leadAccess';

/**
 * One per (tenant, phone): the facts a list or the reply box needs without scanning messages —
 * when the person last wrote (opens Meta's 24-hour reply window), unread count, whether the
 * qualification bot is paused because a person on our side has taken over, who on the team owns
 * the conversation, and which records (placement candidate, lead, student) share the number.
 */
export interface IWhatsAppThreadLinks {
  placementId?: mongoose.Types.ObjectId;
  placementName?: string;
  leadId?: mongoose.Types.ObjectId;
  leadName?: string;
  userId?: mongoose.Types.ObjectId;
  userName?: string;
}

export interface IWhatsAppThread extends Document {
  tenantId: mongoose.Types.ObjectId;
  phone: string;
  contactName?: string;
  lastInboundAt?: Date;
  lastMessageAt?: Date;
  lastPreview?: string;
  unreadCount: number;
  botPaused: boolean;
  lastStaffReplyAt?: Date;
  lastStaffReplyBy?: mongoose.Types.ObjectId;
  /** Last message we sent (any source). */
  lastOutboundAt?: Date;
  /** Someone marked the conversation as dealt with (e.g. they called instead of replying). */
  handledAt?: Date;
  handledBy?: mongoose.Types.ObjectId;
  assignedTo?: mongoose.Types.ObjectId | null;
  assignedAt?: Date;
  links?: IWhatsAppThreadLinks;
  /** When `links` was last worked out; refreshed so a lead created later still shows up. */
  linkedAt?: Date;
  /** Last time staff were notified about a reply here — keeps a burst of messages to one bell. */
  lastNotifiedAt?: Date;
  /** The last "lead replied" bell (services/leadReplyAlertService.ts): later messages fold into it. */
  leadReply?: { at: Date; count: number; leadId: mongoose.Types.ObjectId; userIds: mongoose.Types.ObjectId[] };
  /**
   * Messages that came in while nobody owned the chat (services/waChatOwnership.ts): the lead had no
   * counsellor yet, or the number is not a lead. Admins and managers are told after a short grace;
   * the counsellor who then gets the lead is told what they missed, and this is cleared.
   */
  waiting?: { since: Date; lastAt: Date; count: number; preview?: string; toldAt?: Date | null } | null;
  /** The lead message (its lastInboundAt) whose late answer was already raised with the team manager. */
  replyEscalatedFor?: Date | null;
  /** Our last broadcast to them was not sales (hiring, wishes, update): replies stay with people until `until`. */
  replyContext?: { kind: string; templateName?: string; broadcastId?: mongoose.Types.ObjectId; until?: Date } | null;
  /** The person sent STOP: workflows never message them (START undoes it). */
  automationOptOutAt?: Date | null;
  /**
   * Conversation control (services/workflow/control.ts): which workflow run is the one automated
   * responder here, how many automatic messages this enquiry has had, and whether automation was
   * stopped for the chat (limit reached / handed over) until a person resumes it.
   */
  automation?: {
    runId?: mongoose.Types.ObjectId | null;
    workflowId?: mongoose.Types.ObjectId | null;
    workflowName?: string;
    since?: Date | null;
    sent?: number;
    enquiryAt?: Date | null;
    lastSentAt?: Date | null;
    stoppedAt?: Date | null;
    stoppedReason?: string;
  };
  /** Incoming messages for this number are handled one at a time (inboundQueue.ts). */
  inboundLockUntil?: Date | null;
}

const WhatsAppThreadSchema = new Schema<IWhatsAppThread>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  phone: { type: String, required: true },
  contactName: String,
  lastInboundAt: Date,
  lastMessageAt: Date,
  lastPreview: String,
  unreadCount: { type: Number, default: 0 },
  botPaused: { type: Boolean, default: false },
  lastStaffReplyAt: Date,
  lastStaffReplyBy: { type: Schema.Types.ObjectId, ref: 'User' },
  lastOutboundAt: Date,
  handledAt: Date,
  handledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  assignedTo: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  assignedAt: Date,
  links: {
    placementId: { type: Schema.Types.ObjectId, ref: 'PlacementCandidate' },
    placementName: String,
    leadId: { type: Schema.Types.ObjectId, ref: 'Lead' },
    leadName: String,
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    userName: String,
  },
  linkedAt: Date,
  lastNotifiedAt: Date,
  leadReply: { at: Date, count: Number, leadId: Schema.Types.ObjectId, userIds: [Schema.Types.ObjectId] },
  automationOptOutAt: { type: Date, default: null },
  automation: {
    runId: { type: Schema.Types.ObjectId, default: null },
    workflowId: { type: Schema.Types.ObjectId, default: null },
    workflowName: String,
    since: Date,
    sent: { type: Number, default: 0 },
    enquiryAt: Date,
    lastSentAt: Date,
    stoppedAt: { type: Date, default: null },
    stoppedReason: String,
  },
  inboundLockUntil: { type: Date, default: null },
  replyContext: { kind: String, templateName: String, broadcastId: { type: Schema.Types.ObjectId, ref: 'WhatsAppBroadcast' }, until: Date },
  waiting: { since: Date, lastAt: Date, count: Number, preview: String, toldAt: { type: Date, default: null } },
  replyEscalatedFor: { type: Date, default: null },
}, { timestamps: true });

WhatsAppThreadSchema.index({ tenantId: 1, phone: 1 }, { unique: true });
WhatsAppThreadSchema.index({ tenantId: 1, lastMessageAt: -1 });
WhatsAppThreadSchema.index({ tenantId: 1, assignedTo: 1, lastMessageAt: -1 });
// The alert jobs (services/waChatOwnership.ts): chats waiting for an owner, and late answers to leads.
WhatsAppThreadSchema.index({ 'waiting.since': 1 }, { partialFilterExpression: { 'waiting.since': { $exists: true } } });
WhatsAppThreadSchema.index({ lastInboundAt: 1 });

// Campaign-limited people see only their leads' rows (services/leadAccess.ts).
WhatsAppThreadSchema.plugin(leadScopePlugin, { phonePath: 'phone' });
export default mongoose.model<IWhatsAppThread>('WhatsAppThread', WhatsAppThreadSchema);
