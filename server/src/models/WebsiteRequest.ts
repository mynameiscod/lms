import mongoose, { Schema, Document } from 'mongoose';

/**
 * Website Requests (2026-12-03): the two non-student forms on www.codebegun.com.
 *   join_team — "Join our team" on /about: a job application (HR works it)
 *   hire      — "Hire from us" on /hire-from-us: a company asking for candidates (placement works it)
 *
 * Kept apart from leads on purpose: these are never students, so they must not reach the leads
 * dashboard, follow-ups, workflows or Meta. Saved by POST /api/v1/public/:slug/{job-applications,
 * hiring-requests} and worked on the Website Requests page (/website-requests).
 */
export type WebsiteRequestKind = 'join_team' | 'hire';

export const JOIN_STATUSES = ['new', 'contacted', 'shortlisted', 'interview', 'selected', 'rejected'] as const;
export const HIRE_STATUSES = ['new', 'contacted', 'profiles_shared', 'interviews', 'closed', 'not_interested'] as const;

export interface IWebsiteRequest extends Document {
  tenantId: mongoose.Types.ObjectId;
  kind: WebsiteRequestKind;
  status: string;
  assignedTo?: mongoose.Types.ObjectId | null;
  // Both forms
  email: string;
  phone: string;
  pageUrl: string;
  // Join our team
  name?: string;
  role?: string;
  experience?: string;
  profileUrl?: string;
  message?: string;
  // Hire from us
  company?: string;
  hrName?: string;
  positions?: number;
  address?: string;
  jobDescription?: string;
  /** Same form, same fields within 10 minutes = one entry (a double press or a resend). */
  dedupeKey: string;
  notes: { _id?: mongoose.Types.ObjectId; by?: mongoose.Types.ObjectId; byName: string; text: string; at: Date }[];
  history: { by?: mongoose.Types.ObjectId | null; byName: string; change: string; at: Date }[];
  alerts: { email: string; bell: string };
  createdAt: Date;
  updatedAt: Date;
}

const WebsiteRequestSchema = new Schema<IWebsiteRequest>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  kind: { type: String, enum: ['join_team', 'hire'], required: true },
  status: { type: String, default: 'new' },
  assignedTo: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  email: { type: String, default: '' },
  phone: { type: String, default: '' },
  pageUrl: { type: String, default: '' },
  name: String,
  role: String,
  experience: String,
  profileUrl: String,
  message: String,
  company: String,
  hrName: String,
  positions: Number,
  address: String,
  jobDescription: String,
  dedupeKey: { type: String, required: true },
  notes: {
    type: [{ by: { type: Schema.Types.ObjectId, ref: 'User' }, byName: String, text: String, at: { type: Date, default: Date.now } }],
    default: [],
  },
  history: {
    type: [{ by: { type: Schema.Types.ObjectId, ref: 'User', default: null }, byName: String, change: String, at: { type: Date, default: Date.now }, _id: false }],
    default: [],
  },
  alerts: { email: { type: String, default: '' }, bell: { type: String, default: '' } },
}, { timestamps: true });

WebsiteRequestSchema.index({ tenantId: 1, kind: 1, createdAt: -1 });
WebsiteRequestSchema.index({ tenantId: 1, kind: 1, status: 1 });
WebsiteRequestSchema.index({ tenantId: 1, kind: 1, dedupeKey: 1, createdAt: -1 });

export const WebsiteRequest = mongoose.model<IWebsiteRequest>('WebsiteRequest', WebsiteRequestSchema);

/** Who is told about a new entry, per form. Typed on the Website Requests page. */
export interface IWebsiteRequestSettings extends Document {
  tenantId: mongoose.Types.ObjectId;
  joinTeamEmails: string[];
  hireEmails: string[];
  history: { by?: mongoose.Types.ObjectId | null; byName: string; change: string; at: Date }[];
}

const SettingsSchema = new Schema<IWebsiteRequestSettings>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, unique: true },
  joinTeamEmails: { type: [String], default: [] },
  hireEmails: { type: [String], default: [] },
  history: {
    type: [{ by: { type: Schema.Types.ObjectId, ref: 'User', default: null }, byName: String, change: String, at: { type: Date, default: Date.now }, _id: false }],
    default: [],
  },
}, { timestamps: true });

export const WebsiteRequestSettings = mongoose.model<IWebsiteRequestSettings>('WebsiteRequestSettings', SettingsSchema);
