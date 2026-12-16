import mongoose, { Schema, Document } from 'mongoose';

/**
 * Website Requests (2026-12-03): forms on www.codebegun.com worked on their own page, not as leads.
 *   join_team     — "Join our team" on /about: a job application (HR works it)
 *   hire          — "Hire from us" on /hire-from-us: a company asking for candidates (placement works it)
 *   internship    — "Start your internship" on /internship-program (2026-12-09)
 *   campus2career — "Request a callback" on a /campus2career course page (2026-12-09)
 *   project       — "Tell us about your project" on /academic-projects (2026-12-09)
 *
 * Kept apart from leads on purpose (owner decision 2026-12-09 for the three student forms too): they
 * never reach the leads dashboard, follow-ups, workflows or Meta. Saved by the public form APIs
 * (routes/publicLeadRoutes.ts) and worked on the Website Requests page (/website-requests).
 */
export type WebsiteRequestKind = 'join_team' | 'hire' | 'internship' | 'campus2career' | 'project';
export const WEBSITE_REQUEST_KINDS: WebsiteRequestKind[] = ['join_team', 'hire', 'internship', 'campus2career', 'project'];

export const JOIN_STATUSES = ['new', 'contacted', 'shortlisted', 'interview', 'selected', 'rejected'] as const;
export const HIRE_STATUSES = ['new', 'contacted', 'profiles_shared', 'interviews', 'closed', 'not_interested'] as const;
/** Internship, Campus2Career and Academic Projects: a student asking about a paid programme. */
export const ENQUIRY_STATUSES = ['new', 'contacted', 'follow_up', 'enrolled', 'not_interested'] as const;

export interface IWebsiteRequest extends Document {
  tenantId: mongoose.Types.ObjectId;
  kind: WebsiteRequestKind;
  status: string;
  assignedTo?: mongoose.Types.ObjectId | null;
  // Every form (email is empty for Academic Projects, which does not ask for it)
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
  // Internship / Campus2Career / Academic Projects
  college?: string;
  course?: string;        // Internship and Campus2Career: the course picked ("Agentic AI · ₹9,999")
  yearOfStudy?: string;
  mode?: 'online' | 'offline' | '';  // Internship
  degree?: string;        // Academic Projects
  domain?: string;        // Academic Projects ("message" holds the project idea)
  /** Same form, same fields within 10 minutes = one entry (a double press or a resend). */
  dedupeKey: string;
  /** 'manual' = typed in by staff on the page (a walk-in or a phone call), not sent by the website. */
  source?: 'website' | 'manual';
  addedBy?: mongoose.Types.ObjectId | null;
  notes: { _id?: mongoose.Types.ObjectId; by?: mongoose.Types.ObjectId; byName: string; text: string; at: Date }[];
  history: { by?: mongoose.Types.ObjectId | null; byName: string; change: string; at: Date }[];
  alerts: { email: string; bell: string };
  createdAt: Date;
  updatedAt: Date;
}

const WebsiteRequestSchema = new Schema<IWebsiteRequest>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  kind: { type: String, enum: WEBSITE_REQUEST_KINDS, required: true },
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
  college: String,
  course: String,
  yearOfStudy: String,
  mode: String,
  degree: String,
  domain: String,
  dedupeKey: { type: String, required: true },
  source: { type: String, default: 'website' },
  addedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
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
  internshipEmails: string[];
  campus2careerEmails: string[];
  projectEmails: string[];
  history: { by?: mongoose.Types.ObjectId | null; byName: string; change: string; at: Date }[];
}

const SettingsSchema = new Schema<IWebsiteRequestSettings>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, unique: true },
  joinTeamEmails: { type: [String], default: [] },
  hireEmails: { type: [String], default: [] },
  internshipEmails: { type: [String], default: [] },
  campus2careerEmails: { type: [String], default: [] },
  projectEmails: { type: [String], default: [] },
  history: {
    type: [{ by: { type: Schema.Types.ObjectId, ref: 'User', default: null }, byName: String, change: String, at: { type: Date, default: Date.now }, _id: false }],
    default: [],
  },
}, { timestamps: true });

export const WebsiteRequestSettings = mongoose.model<IWebsiteRequestSettings>('WebsiteRequestSettings', SettingsSchema);
