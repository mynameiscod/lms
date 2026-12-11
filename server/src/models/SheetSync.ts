import mongoose, { Schema, Document } from 'mongoose';

/**
 * Google Sheets Sync (2026-12-09): which students, which columns, which Google Sheet, shared with whom.
 * The sync writes its own tab ("LMS data") and replaces it each time; other tabs are the team's own.
 * services/sheetSync/sheetSyncService.ts
 */
export type SheetCriteriaKind = 'batch' | 'course' | 'individual' | 'drive';
export type DriveApplicantStatus = 'applied' | 'shortlisted' | 'selected' | 'rejected' | 'placed';

export interface ISheetCriteria {
  kind: SheetCriteriaKind;
  batchIds: mongoose.Types.ObjectId[];
  courseIds: mongoose.Types.ObjectId[];
  userIds: mongoose.Types.ObjectId[];
  driveId?: mongoose.Types.ObjectId | null;
  driveStatuses: DriveApplicantStatus[];   // empty = every applicant
  // Optional narrowing, on top of who is chosen above.
  minTenth?: number | null;
  minTwelfth?: number | null;
  minGraduation?: number | null;
  graduationYears: number[];
  branches: string[];
  /** A student whose profile leaves a filtered field empty: left out (false, the default) or kept. */
  includeMissing?: boolean;
}

export interface ISheetColumn { field: string; label: string }
export interface ISheetShare { email: string; role: 'writer' | 'reader'; permissionId?: string; error?: string }

export interface ISheetSync extends Document {
  tenantId: mongoose.Types.ObjectId;
  name: string;
  criteria: ISheetCriteria;
  columns: ISheetColumn[];
  sheet: { spreadsheetId: string; url: string; title: string; tab: string };
  share: ISheetShare[];
  autoSync: boolean;
  intervalMinutes: number;
  /** Paused syncs keep their settings but are not written, by hand or on the schedule. */
  active: boolean;
  lastSyncAt?: Date;
  lastResult?: { ok: boolean; rows?: number; error?: string; at: Date; resumesOnDrive?: number; resumesFailed?: number; warning?: string };
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ids = { type: [{ type: Schema.Types.ObjectId }], default: [] };

const SheetSyncSchema = new Schema<ISheetSync>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  criteria: {
    kind: { type: String, enum: ['batch', 'course', 'individual', 'drive'], required: true },
    batchIds: ids, courseIds: ids, userIds: ids,
    driveId: { type: Schema.Types.ObjectId, default: null },
    driveStatuses: { type: [{ type: String, enum: ['applied', 'shortlisted', 'selected', 'rejected', 'placed'] }], default: [] },
    minTenth: { type: Number, default: null, min: 0, max: 100 },
    minTwelfth: { type: Number, default: null, min: 0, max: 100 },
    minGraduation: { type: Number, default: null, min: 0, max: 100 },
    graduationYears: { type: [Number], default: [] },
    branches: { type: [String], default: [] },
    includeMissing: { type: Boolean, default: false },
  },
  columns: { type: [{ field: { type: String, required: true }, label: { type: String, required: true, maxlength: 80 }, _id: false }], default: [] },
  sheet: {
    spreadsheetId: { type: String, required: true },
    url: { type: String, default: '' },
    title: { type: String, default: '' },
    tab: { type: String, default: 'LMS data' },
  },
  share: { type: [{ email: { type: String, required: true, lowercase: true, trim: true }, role: { type: String, enum: ['writer', 'reader'], default: 'reader' }, permissionId: String, error: String, _id: false }], default: [] },
  autoSync: { type: Boolean, default: true },
  intervalMinutes: { type: Number, default: 30, min: 15, max: 1440 },
  active: { type: Boolean, default: true },
  lastSyncAt: { type: Date },
  lastResult: { ok: Boolean, rows: Number, error: String, at: Date, resumesOnDrive: Number, resumesFailed: Number, warning: String },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

SheetSyncSchema.index({ active: 1, autoSync: 1, lastSyncAt: 1 });

export const SheetSync = mongoose.model<ISheetSync>('SheetSync', SheetSyncSchema);
