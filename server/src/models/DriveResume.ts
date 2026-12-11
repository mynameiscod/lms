import mongoose, { Schema, Document } from 'mongoose';

/**
 * A student's resume copied to the institute's Google Drive (Sheets Sync, 2026-12-11). Placement
 * officers asked that the sheet's resume links open in Drive, with the file name showing, not the LMS.
 * One per student per connected Google account. When the student uploads a new resume (src changes)
 * the Drive file's content is replaced, so a link already sent to a company keeps working.
 */
export interface IDriveResume extends Document {
  tenantId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  /** The Google account (email) the file lives in. Connecting another account starts again. */
  account: string;
  /** The LMS upload the copy was made from, e.g. /uploads/profiles/resume-123.pdf. */
  src: string;
  fileId: string;
  url: string;
  name: string;
  uploadedAt: Date;
}

const DriveResumeSchema = new Schema<IDriveResume>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  account: { type: String, default: '' },
  src: { type: String, required: true },
  fileId: { type: String, required: true },
  url: { type: String, required: true },
  name: { type: String, default: '' },
  uploadedAt: { type: Date, default: Date.now },
}, { timestamps: true });

DriveResumeSchema.index({ tenantId: 1, account: 1, userId: 1 }, { unique: true });

export const DriveResume = mongoose.model<IDriveResume>('DriveResume', DriveResumeSchema);
