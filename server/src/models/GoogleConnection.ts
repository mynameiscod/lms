import mongoose, { Schema, Document } from 'mongoose';

/**
 * The institute's Google account for Google Sheets sync (2026-12-09, owner decision: option A).
 * An admin signs in once; sheets are created in that account's Drive and shared from there.
 * Scope drive.file: the app can only touch sheets it created or that someone picked in Google's own
 * picker — never the rest of the Drive. The refresh token is stored encrypted (utils/fieldCrypto).
 */
export interface IGoogleConnection extends Document {
  tenantId: mongoose.Types.ObjectId;
  email: string;
  refreshTokenEnc: string;
  scope: string;
  connectedBy?: mongoose.Types.ObjectId;
  connectedAt: Date;
  /** Set when Google refused the token (revoked, password changed): the admin connects again. */
  lastError?: string;
  lastErrorAt?: Date;
  /** The "Student Resumes" folder the app made in this account (Sheets Sync resumes, 2026-12-11). */
  resumeFolder?: { id: string; account: string };
}

const GoogleConnectionSchema = new Schema<IGoogleConnection>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, unique: true },
  email: { type: String, trim: true, default: '' },
  refreshTokenEnc: { type: String, required: true },
  scope: { type: String, default: '' },
  connectedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  connectedAt: { type: Date, default: Date.now },
  lastError: { type: String },
  lastErrorAt: { type: Date },
  resumeFolder: { id: String, account: String },
}, { timestamps: true });

export const GoogleConnection = mongoose.model<IGoogleConnection>('GoogleConnection', GoogleConnectionSchema);
