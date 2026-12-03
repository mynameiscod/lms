import mongoose, { Schema, Document } from 'mongoose';

/**
 * A course brochure PDF uploaded on Website Content > Courses (2026-12-03).
 *
 * The course keeps only its `brochureUrl` text (the website reads that); this row is the file
 * behind an uploaded one. Every upload gets a new file name, so a replaced brochure is a new link
 * and nobody is served an old cached copy. A file nobody points to is removed after 24 hours.
 */
export interface IWebsiteBrochure extends Document {
  tenantId: mongoose.Types.ObjectId;
  courseKey: string;
  /** e.g. mern_full_stack-a1b2c3.pdf — also the last part of the public link. */
  fileName: string;
  originalName: string;
  storage: 'bunny' | 'local';
  path: string;
  bytes: number;
  uploadedBy?: mongoose.Types.ObjectId;
  /** Set when a saved course first points to it. */
  usedAt?: Date | null;
  /** Set when the course stopped pointing to it (replaced or removed). Deleted 24 hours later. */
  replacedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const WebsiteBrochureSchema = new Schema<IWebsiteBrochure>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  courseKey: { type: String, required: true },
  fileName: { type: String, required: true },
  originalName: { type: String, default: '' },
  storage: { type: String, enum: ['bunny', 'local'], required: true },
  path: { type: String, required: true },
  bytes: { type: Number, default: 0 },
  uploadedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  usedAt: { type: Date, default: null },
  replacedAt: { type: Date, default: null },
}, { timestamps: true });

WebsiteBrochureSchema.index({ tenantId: 1, fileName: 1 }, { unique: true });

export const WebsiteBrochure = mongoose.model<IWebsiteBrochure>('WebsiteBrochure', WebsiteBrochureSchema);
