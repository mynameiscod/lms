import mongoose, { Schema, Document } from 'mongoose';

/**
 * LEAD ASSIGNMENT ALERTS (2026-11-30) — services/leadAlertService.ts has the rules.
 *
 *   LeadAlertSetting   one per institute: the master switch, each channel, WhatsApp limits, escalation times, quiet hours
 *   LeadAlertPerson    per counsellor: the WhatsApp number alerts go to, and WhatsApp off for this person
 *   PushDevice         a browser/phone that said "Allow notifications" (Web Push subscription)
 *   LeadAlertMark      "this stage of this assignment was already alerted" (unique, so it happens once)
 *   LeadAlertLog       every alert on every channel: sent / failed / held / skipped, and what WhatsApp cost
 *   WebPushKey         the server's own VAPID key pair, made on first use
 */

export type AlertChannel = 'inapp' | 'push' | 'email' | 'whatsapp';
export type AlertStage = 'assigned' | 'remind' | 'manager' | 'summary' | 'test' | 'limit'
  // Tags on a lead (services/leadMentionService.ts).
  | 'mention' | 'mention_reply' | 'mention_done' | 'mention_remind' | 'mention_open'
  // A Lost lead enquired again (WhatsApp too), or any other lead did (no WhatsApp: services/leadReEnquiryService.ts).
  | 'comeback' | 'reenquiry'
  // A lead replied on WhatsApp (services/leadReplyAlertService.ts): bell, popup and push only.
  | 'reply'
  // Follow-ups (services/leadFollowUpAlertService.ts): due soon, overdue, the manager, the morning list.
  | 'fu_soon' | 'fu_overdue' | 'fu_manager' | 'fu_morning';
export type AlertStatus = 'sent' | 'failed' | 'held' | 'skipped' | 'released';

export interface FollowUpAlertSettings {
  on: boolean;
  soonOn: boolean; soonMin: number;
  overdueOn: boolean; overdueAfterMin: number;
  morningOn: boolean; morningAt: string;
  managerOn: boolean; managerAfterMin: number;
  push: boolean; email: boolean; whatsapp: boolean;
  onAt?: Date;
}

export interface ILeadAlertSetting extends Document {
  tenantId: mongoose.Types.ObjectId;
  enabled: boolean;
  enabledAt?: Date;
  channels: { sound: boolean; push: boolean; email: boolean; whatsapp: boolean };
  whatsapp: { templateId?: mongoose.Types.ObjectId | null; monthlyLimit: number; onEscalations: boolean; pricePerMessage: number };
  escalation: { remindOn: boolean; remindAfterMin: number; managerOn: boolean; managerAfterMin: number; reassignOn: boolean };
  quiet: { on: boolean; start: string; end: string };
  /** Tell the lead's owner when the lead replies on WhatsApp. */
  replies: { on: boolean };
  /** Follow-up alerts to the lead's owner. Runs whatever the master switch says. */
  followUps: FollowUpAlertSettings;
  updatedBy?: mongoose.Types.ObjectId;
  updatedAt: Date;
}

const LeadAlertSettingSchema = new Schema<ILeadAlertSetting>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, unique: true },
  enabled: { type: Boolean, default: false },
  enabledAt: Date,
  channels: {
    sound: { type: Boolean, default: true },
    push: { type: Boolean, default: true },
    email: { type: Boolean, default: true },
    whatsapp: { type: Boolean, default: false },
  },
  whatsapp: {
    templateId: { type: Schema.Types.ObjectId, ref: 'WhatsAppTemplate', default: null },
    monthlyLimit: { type: Number, default: 1000, min: 0, max: 1_000_000 },
    onEscalations: { type: Boolean, default: false },
    pricePerMessage: { type: Number, default: 0.14, min: 0, max: 100 },
  },
  escalation: {
    remindOn: { type: Boolean, default: true },
    remindAfterMin: { type: Number, default: 30, min: 5, max: 24 * 60 },
    managerOn: { type: Boolean, default: true },
    managerAfterMin: { type: Number, default: 60, min: 5, max: 24 * 60 },
    reassignOn: { type: Boolean, default: true },
  },
  quiet: {
    on: { type: Boolean, default: false },
    start: { type: String, default: '21:00' },
    end: { type: String, default: '08:00' },
  },
  replies: { on: { type: Boolean, default: true } },
  followUps: {
    on: { type: Boolean, default: true },
    soonOn: { type: Boolean, default: true },
    soonMin: { type: Number, default: 15, min: 5, max: 120 },
    overdueOn: { type: Boolean, default: true },
    overdueAfterMin: { type: Number, default: 15, min: 0, max: 24 * 60 },
    morningOn: { type: Boolean, default: true },
    morningAt: { type: String, default: '09:30' },
    managerOn: { type: Boolean, default: false },
    managerAfterMin: { type: Number, default: 60, min: 15, max: 24 * 60 },
    push: { type: Boolean, default: true },
    email: { type: Boolean, default: false },
    whatsapp: { type: Boolean, default: false },
    // When follow-up alerts were last switched on: follow-ups missed before that are never alerted.
    onAt: Date,
  },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

export const LeadAlertSetting = mongoose.model<ILeadAlertSetting>('LeadAlertSetting', LeadAlertSettingSchema);

const LeadAlertPersonSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  whatsapp: { type: String, default: '' },
  whatsappOff: { type: Boolean, default: false },
}, { timestamps: true });
LeadAlertPersonSchema.index({ tenantId: 1, userId: 1 }, { unique: true });
export const LeadAlertPerson = mongoose.model('LeadAlertPerson', LeadAlertPersonSchema);

const PushDeviceSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  endpoint: { type: String, required: true, unique: true },
  p256dh: { type: String, required: true },
  auth: { type: String, required: true },
  device: { type: String, default: '' },
  lastOkAt: Date,
  failures: { type: Number, default: 0 },
}, { timestamps: true });
export const PushDevice = mongoose.model('PushDevice', PushDeviceSchema);

const LeadAlertMarkSchema = new Schema({
  leadId: { type: Schema.Types.ObjectId, required: true },
  assignedAt: { type: Date, required: true },
  stage: { type: String, required: true },
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 3 },
});
LeadAlertMarkSchema.index({ leadId: 1, assignedAt: 1, stage: 1 }, { unique: true });
export const LeadAlertMark = mongoose.model('LeadAlertMark', LeadAlertMarkSchema);

const LeadAlertLogSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  stage: { type: String, required: true },
  channel: { type: String, required: true },
  status: { type: String, required: true },
  title: { type: String, default: '' },
  body: { type: String, default: '' },
  link: { type: String, default: '' },
  leadIds: [{ type: Schema.Types.ObjectId }],
  to: { type: String, default: '' },
  error: { type: String, default: '' },
  wamid: { type: String },
  cost: { type: Number, default: 0 },
  releasedAt: Date,
}, { timestamps: { createdAt: true, updatedAt: false } });
LeadAlertLogSchema.index({ tenantId: 1, createdAt: -1 });
LeadAlertLogSchema.index({ tenantId: 1, channel: 1, status: 1, createdAt: -1 });
LeadAlertLogSchema.index({ status: 1, tenantId: 1 }, { partialFilterExpression: { status: 'held' } });
export const LeadAlertLog = mongoose.model('LeadAlertLog', LeadAlertLogSchema);

const WebPushKeySchema = new Schema({
  _id: { type: String },
  publicKey: { type: String, required: true },
  privateKey: { type: String, required: true },
}, { timestamps: true });
export const WebPushKey = mongoose.model('WebPushKey', WebPushKeySchema);
