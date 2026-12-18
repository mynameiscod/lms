import mongoose, { Schema, Document } from 'mongoose';
import { leadScopePlugin } from '../services/leadAccess';

/**
 * The rule-based admission bot (services/workflow/admissionBot*.ts, 2026-12-05).
 *
 *   AdmissionBotSettings  one per institute: keywords (English / Telugu / Tanglish), answers,
 *                         messages, placement cutoff year, limits, HR team — edited in
 *                         Workflows → Admission bot, no code change needed
 *   BotConversation       the bot's memory of one chat: what it knows (course, year…), what it
 *                         asked and answered, counts, its last outcome
 *   HrEnquiry             someone asking for a job AT the institute: kept apart from admission leads
 */

export interface IAdmissionBotSettings extends Document {
  tenantId: mongoose.Types.ObjectId;
  cutoffYear: number;
  maxQuestions: number;
  maxFaq: number;
  collect: Record<string, boolean>;
  /** Per intent key: keywords and the answer. Missing keys use the built-in defaults. */
  intents: { key: string; keywords: string[]; response: string }[];
  /** Per course key: extra words that mean that course. */
  courses: { key: string; keywords: string[]; enabled: boolean }[];
  messages: Record<string, string>;
  menu: Record<string, string>;
  hrUserIds: mongoose.Types.ObjectId[];
  updatedBy?: mongoose.Types.ObjectId;
}
const AdmissionBotSettingsSchema = new Schema<IAdmissionBotSettings>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, unique: true },
  cutoffYear: { type: Number, default: 2026, min: 2000, max: 2100 },
  maxQuestions: { type: Number, default: 4, min: 0, max: 10 },
  maxFaq: { type: Number, default: 3, min: 1, max: 10 },
  collect: { type: Schema.Types.Mixed, default: {} },
  intents: { type: [{ key: String, keywords: [String], response: String, _id: false }], default: [] },
  courses: { type: [{ key: String, keywords: [String], enabled: { type: Boolean, default: true }, _id: false }], default: [] },
  messages: { type: Schema.Types.Mixed, default: {} },
  menu: { type: Schema.Types.Mixed, default: {} },
  hrUserIds: { type: [Schema.Types.ObjectId], default: [] },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true, minimize: false });
export const AdmissionBotSettings = mongoose.model<IAdmissionBotSettings>('AdmissionBotSettings', AdmissionBotSettingsSchema);

export interface IBotConversation extends Document {
  tenantId: mongoose.Types.ObjectId;
  phone: string;
  leadId?: mongoose.Types.ObjectId | null;
  kind: 'admission' | 'hr';
  memory: Record<string, any>;
  outcome?: string;
  outcomeReason?: string;
  handedOverAt?: Date | null;
  /** The last few turns: what they wrote, what the bot understood and did. */
  turns: { at: Date; text: string; intents: string[]; outcome: string; reason: string; sent: number }[];
  messagesSent: number;
  lastMessageAt: Date;
  createdAt: Date;
}
const BotConversationSchema = new Schema<IBotConversation>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  phone: { type: String, required: true },
  leadId: { type: Schema.Types.ObjectId, ref: 'Lead', default: null },
  kind: { type: String, enum: ['admission', 'hr'], default: 'admission' },
  memory: { type: Schema.Types.Mixed, default: {} },
  outcome: String,
  outcomeReason: String,
  handedOverAt: { type: Date, default: null },
  turns: { type: [{ at: Date, text: String, intents: [String], outcome: String, reason: String, sent: Number, _id: false }], default: [] },
  messagesSent: { type: Number, default: 0 },
  lastMessageAt: { type: Date, default: Date.now },
}, { timestamps: true, minimize: false });
BotConversationSchema.index({ tenantId: 1, phone: 1 }, { unique: true });
// Campaign-limited people see only their leads' rows (services/leadAccess.ts).
BotConversationSchema.plugin(leadScopePlugin, { path: 'leadId' });
export const BotConversation = mongoose.model<IBotConversation>('BotConversation', BotConversationSchema);

export interface IHrEnquiry extends Document {
  tenantId: mongoose.Types.ObjectId;
  phone: string;
  name?: string;
  message: string;
  status: 'new' | 'contacted' | 'closed';
  note?: string;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
const HrEnquirySchema = new Schema<IHrEnquiry>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  phone: { type: String, required: true },
  name: String,
  message: { type: String, default: '' },
  status: { type: String, enum: ['new', 'contacted', 'closed'], default: 'new' },
  note: { type: String, maxlength: 1000 },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });
HrEnquirySchema.index({ tenantId: 1, status: 1, createdAt: -1 });
HrEnquirySchema.index({ tenantId: 1, phone: 1 });
export const HrEnquiry = mongoose.model<IHrEnquiry>('HrEnquiry', HrEnquirySchema);
