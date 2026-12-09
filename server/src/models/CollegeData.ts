import mongoose, { Schema, Document } from 'mongoose';

/**
 * College Data — college students' contacts kept apart from CRM leads, for WhatsApp updates.
 * Design: docs/design/college-data.md.
 */

const oidT = Schema.Types.ObjectId;

/* ── College (a folder of contacts) ── */
export interface IDataCollege extends Document {
  tenantId: mongoose.Types.ObjectId;
  name: string;
  nameKey: string;
  city?: string; state?: string; university?: string; type?: string;
  tpoName?: string; tpoPhone?: string; tpoEmail?: string;
  notes?: string;
  archived: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date; updatedAt: Date;
}
const DataCollegeSchema = new Schema<IDataCollege>({
  tenantId: { type: oidT, ref: 'Tenant', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 200 },
  nameKey: { type: String, required: true },
  city: { type: String, trim: true, maxlength: 100 },
  state: { type: String, trim: true, maxlength: 100 },
  university: { type: String, trim: true, maxlength: 200 },
  type: { type: String, trim: true, maxlength: 60 },
  tpoName: { type: String, trim: true, maxlength: 120 },
  tpoPhone: { type: String, trim: true, maxlength: 30 },
  tpoEmail: { type: String, trim: true, lowercase: true, maxlength: 200 },
  notes: { type: String, trim: true, maxlength: 2000 },
  archived: { type: Boolean, default: false },
  createdBy: { type: oidT, ref: 'User' },
}, { timestamps: true });
DataCollegeSchema.index({ tenantId: 1, nameKey: 1 }, { unique: true });
export const DataCollege = mongoose.model<IDataCollege>('DataCollege', DataCollegeSchema);

/* ── Contact ── */
export type TouchKind = 'whatsapp' | 'reply' | 'call' | 'visit' | 'note' | 'converted' | 'opt_out' | 'opt_in';
export interface ITouch {
  at: Date; kind: TouchKind; text: string;
  campaignId?: mongoose.Types.ObjectId; wamid?: string; ok?: boolean;
  by?: mongoose.Types.ObjectId; byName?: string;
}
export interface IContactSource { source: string; importId?: mongoose.Types.ObjectId; collegeId?: mongoose.Types.ObjectId; at: Date }
export interface ICollegeContact extends Document {
  tenantId: mongoose.Types.ObjectId;
  collegeId: mongoose.Types.ObjectId;
  name: string;
  phone: string;       // normalised WhatsApp form, e.g. 919876543210
  phoneKey: string;    // last 10 digits — the duplicate key
  email?: string;
  branch?: string;
  passoutYear?: number;
  tags: string[];
  sources: IContactSource[];
  firstImportId?: mongoose.Types.ObjectId;
  extra?: Record<string, string>;
  optedOut?: { at: Date; reason: string };
  leadId?: mongoose.Types.ObjectId;
  touches: ITouch[];
  lastContactAt?: Date;
  lastContactKind?: TouchKind;
  lastContactText?: string;
  lastWhatsAppAt?: Date;
  editedAt?: Date;
  createdAt: Date; updatedAt: Date;
}
const TouchSchema = new Schema<ITouch>({
  at: { type: Date, required: true },
  kind: { type: String, required: true },
  text: { type: String, default: '', maxlength: 500 },
  campaignId: { type: oidT, ref: 'CollegeCampaign' },
  wamid: String,
  ok: Boolean,
  by: { type: oidT, ref: 'User' },
  byName: String,
}, { _id: false });
const CollegeContactSchema = new Schema<ICollegeContact>({
  tenantId: { type: oidT, ref: 'Tenant', required: true },
  collegeId: { type: oidT, ref: 'DataCollege', required: true },
  name: { type: String, trim: true, default: '', maxlength: 160 },
  phone: { type: String, required: true },
  phoneKey: { type: String, required: true },
  email: { type: String, trim: true, lowercase: true, maxlength: 200 },
  branch: { type: String, trim: true, maxlength: 120 },
  passoutYear: { type: Number },
  tags: { type: [String], default: [] },
  sources: { type: [{ source: String, importId: { type: oidT, ref: 'CollegeImport' }, collegeId: { type: oidT, ref: 'DataCollege' }, at: Date, _id: false }], default: [] },
  firstImportId: { type: oidT, ref: 'CollegeImport' },
  extra: { type: Schema.Types.Mixed },
  optedOut: { type: new Schema({ at: Date, reason: String }, { _id: false }) },
  leadId: { type: oidT, ref: 'Lead' },
  touches: { type: [TouchSchema], default: [] },
  lastContactAt: Date,
  lastContactKind: String,
  lastContactText: String,
  lastWhatsAppAt: Date,
  editedAt: Date,
}, { timestamps: true });
CollegeContactSchema.index({ tenantId: 1, phoneKey: 1 }, { unique: true });
CollegeContactSchema.index({ tenantId: 1, collegeId: 1, passoutYear: 1 });
CollegeContactSchema.index({ tenantId: 1, lastContactAt: -1 });
CollegeContactSchema.index({ tenantId: 1, 'sources.importId': 1 });
CollegeContactSchema.index({ tenantId: 1, createdAt: -1 });
export const CollegeContact = mongoose.model<ICollegeContact>('CollegeContact', CollegeContactSchema);

/* ── Upload ── */
export type ImportMethod = 'excel' | 'paste' | 'json' | 'api';
export interface ICollegeImport extends Document {
  tenantId: mongoose.Types.ObjectId;
  method: ImportMethod;
  source: string;
  collegeId?: mongoose.Types.ObjectId;
  fileName?: string;
  counts: { total: number; added: number; updated: number; duplicates: number; rejected: number };
  rejected: { row: number; reason: string; data: string }[];
  status: 'open' | 'done' | 'undone';
  undoneAt?: Date; undoneCount?: number; keptCount?: number;
  createdBy?: mongoose.Types.ObjectId; byName?: string; apiKeyName?: string;
  createdAt: Date; updatedAt: Date;
}
const CollegeImportSchema = new Schema<ICollegeImport>({
  tenantId: { type: oidT, ref: 'Tenant', required: true, index: true },
  method: { type: String, enum: ['excel', 'paste', 'json', 'api'], required: true },
  source: { type: String, trim: true, default: '', maxlength: 200 },
  collegeId: { type: oidT, ref: 'DataCollege' },
  fileName: { type: String, maxlength: 300 },
  counts: {
    total: { type: Number, default: 0 }, added: { type: Number, default: 0 }, updated: { type: Number, default: 0 },
    duplicates: { type: Number, default: 0 }, rejected: { type: Number, default: 0 },
  },
  rejected: { type: [{ row: Number, reason: String, data: String, _id: false }], default: [] },
  status: { type: String, enum: ['open', 'done', 'undone'], default: 'open' },
  undoneAt: Date, undoneCount: Number, keptCount: Number,
  createdBy: { type: oidT, ref: 'User' },
  byName: String,
  apiKeyName: String,
}, { timestamps: true });
CollegeImportSchema.index({ tenantId: 1, createdAt: -1 });
export const CollegeImport = mongoose.model<ICollegeImport>('CollegeImport', CollegeImportSchema);

/* ── Settings, API keys, export log ── */
export interface IApiKey { _id?: mongoose.Types.ObjectId; name: string; hash: string; prefix: string; source: string; collegeId?: mongoose.Types.ObjectId; createdAt: Date; lastUsedAt?: Date; revokedAt?: Date; byName?: string }
export interface ICollegeDataConfig extends Document {
  tenantId: mongoose.Types.ObjectId;
  dailyLimit: number;
  quietDays: number;
  firstBatch: number;
  apiKeys: IApiKey[];
  exports: { at: Date; byName: string; count: number; filter: string }[];
}
const CollegeDataConfigSchema = new Schema<ICollegeDataConfig>({
  tenantId: { type: oidT, ref: 'Tenant', required: true, unique: true },
  dailyLimit: { type: Number, default: 1000, min: 1, max: 100000 },
  quietDays: { type: Number, default: 7, min: 0, max: 365 },
  firstBatch: { type: Number, default: 100, min: 0, max: 100000 },
  apiKeys: { type: [{ name: String, hash: { type: String, index: true }, prefix: String, source: String, collegeId: { type: oidT, ref: 'DataCollege' }, createdAt: Date, lastUsedAt: Date, revokedAt: Date, byName: String }], default: [] },
  exports: { type: [{ at: Date, byName: String, count: Number, filter: String, _id: false }], default: [] },
}, { timestamps: true });
export const CollegeDataConfig = mongoose.model<ICollegeDataConfig>('CollegeDataConfig', CollegeDataConfigSchema);

/* ── WhatsApp send ── */
export type CampaignStatus = 'scheduled' | 'running' | 'check' | 'paused' | 'done' | 'cancelled' | 'failed';
export interface CampaignFilter {
  collegeIds?: string[]; passoutYears?: number[]; branches?: string[]; sources?: string[]; tags?: string[]; importIds?: string[];
  notContactedDays?: number; neverContacted?: boolean; search?: string;
}
export interface ICollegeCampaign extends Document {
  tenantId: mongoose.Types.ObjectId;
  name: string;
  templateId: mongoose.Types.ObjectId;
  templateName: string;
  values: string[];
  buttonParam?: string;
  purpose: 'update' | 'wishes' | 'hiring';
  filter: CampaignFilter;
  filterLabel: string;
  scheduledAt: Date;
  firstBatch: number;
  firstBatchApproved: boolean;
  status: CampaignStatus;
  recipients: mongoose.Types.ObjectId[];
  cursor: number;
  total: number; sent: number; failed: number; skipped: number;
  day?: string; daySent: number;
  failures: { phone: string; error: string }[];
  note?: string;
  broadcastId?: mongoose.Types.ObjectId;
  lockedUntil?: Date;
  startedAt?: Date; finishedAt?: Date;
  createdBy?: mongoose.Types.ObjectId; byName?: string;
  createdAt: Date; updatedAt: Date;
}
const CollegeCampaignSchema = new Schema<ICollegeCampaign>({
  tenantId: { type: oidT, ref: 'Tenant', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 160 },
  templateId: { type: oidT, ref: 'WhatsAppTemplate', required: true },
  templateName: { type: String, required: true },
  values: { type: [String], default: [] },
  buttonParam: String,
  purpose: { type: String, enum: ['update', 'wishes', 'hiring'], default: 'update' },
  filter: { type: Schema.Types.Mixed, default: {} },
  filterLabel: { type: String, default: '' },
  scheduledAt: { type: Date, required: true },
  firstBatch: { type: Number, default: 0 },
  firstBatchApproved: { type: Boolean, default: false },
  status: { type: String, enum: ['scheduled', 'running', 'check', 'paused', 'done', 'cancelled', 'failed'], default: 'scheduled', index: true },
  recipients: { type: [oidT], default: [] },
  cursor: { type: Number, default: 0 },
  total: { type: Number, default: 0 }, sent: { type: Number, default: 0 }, failed: { type: Number, default: 0 }, skipped: { type: Number, default: 0 },
  day: String, daySent: { type: Number, default: 0 },
  failures: { type: [{ phone: String, error: String, _id: false }], default: [] },
  note: String,
  broadcastId: { type: oidT, ref: 'WhatsAppBroadcast' },
  lockedUntil: Date,
  startedAt: Date, finishedAt: Date,
  createdBy: { type: oidT, ref: 'User' }, byName: String,
}, { timestamps: true });
CollegeCampaignSchema.index({ tenantId: 1, createdAt: -1 });
export const CollegeCampaign = mongoose.model<ICollegeCampaign>('CollegeCampaign', CollegeCampaignSchema);
