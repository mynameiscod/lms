import mongoose, { Schema, Document } from 'mongoose';

/**
 * Outbox of conversions for advertising platforms' server APIs — today OpenAI Ads `lead_created`
 * (services/openAiConversionService.ts). One row per lead per event: `eventId` is stable
 * (`cb-lead-<leadId>-<type>`) and unique, so a lead can never be queued twice, retries reuse the
 * same id, and OpenAI deduplicates on Pixel ID + event name + id.
 *
 * Holds no click reference or personal data: the sender reads the lead's OpenAI references from
 * lead_ad_identifiers at send time, so a consent withdrawal stops a queued row.
 *
 *   pending          waiting for its first send
 *   processing       claimed by a worker (lockedUntil); a stuck claim is taken back after it passes
 *   retry_scheduled  a temporary failure; sent again at nextAttemptAt
 *   delivered        accepted by the provider (live)
 *   validated        accepted in validation-only mode (the provider did not store it)
 *   failed           a permanent failure, or retries used up — an admin may retry
 *   skipped          not sent on purpose (consent withdrawn, too old, lead gone …) — see lastError
 */
export type AdConversionStatus = 'pending' | 'processing' | 'retry_scheduled' | 'delivered' | 'validated' | 'failed' | 'skipped';
export const AD_CONVERSION_STATUSES: AdConversionStatus[] = ['pending', 'processing', 'retry_scheduled', 'delivered', 'validated', 'failed', 'skipped'];

export interface IAdConversion extends Document {
  tenantId: mongoose.Types.ObjectId;
  leadId: mongoose.Types.ObjectId;
  provider: 'openai';
  eventType: 'lead_created';
  eventId: string;
  /** The conversion's own time: the lead's creation. */
  eventTime: Date;
  /** utm_* only (services/adAttribution.ts sanitizeUrl). */
  sourceUrl?: string;
  status: AdConversionStatus;
  attempts: number;
  nextAttemptAt?: Date | null;
  lockedUntil?: Date | null;
  lastAttemptAt?: Date;
  deliveredAt?: Date;
  /** The last send was validation-only. */
  validateOnly?: boolean;
  httpStatus?: number;
  /** A short, cleaned extract of the provider's answer. */
  providerResponse?: string;
  /** Cleaned of any credential. */
  lastError?: string;
  /** How it was queued: 'lead' (at enquiry) or 'reconcile' (found later by the safety net). */
  queuedBy?: 'lead' | 'reconcile';
  createdAt: Date;
  updatedAt: Date;
}

const AdConversionSchema = new Schema<IAdConversion>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  leadId: { type: Schema.Types.ObjectId, ref: 'Lead', required: true },
  provider: { type: String, enum: ['openai'], required: true },
  eventType: { type: String, enum: ['lead_created'], required: true },
  eventId: { type: String, required: true, maxlength: 120 },
  eventTime: { type: Date, required: true },
  sourceUrl: { type: String, maxlength: 500 },
  status: { type: String, enum: AD_CONVERSION_STATUSES, default: 'pending' },
  attempts: { type: Number, default: 0 },
  nextAttemptAt: { type: Date, default: null },
  lockedUntil: { type: Date, default: null },
  lastAttemptAt: Date,
  deliveredAt: Date,
  validateOnly: Boolean,
  httpStatus: Number,
  providerResponse: { type: String, maxlength: 500 },
  lastError: { type: String, maxlength: 500 },
  queuedBy: { type: String, enum: ['lead', 'reconcile'] },
}, { timestamps: true, collection: 'ad_conversions' });

AdConversionSchema.index({ provider: 1, eventId: 1 }, { unique: true });
AdConversionSchema.index({ provider: 1, tenantId: 1, leadId: 1, eventType: 1 }, { unique: true });
AdConversionSchema.index({ status: 1, nextAttemptAt: 1 });
AdConversionSchema.index({ status: 1, lockedUntil: 1 });
AdConversionSchema.index({ tenantId: 1, provider: 1, status: 1, createdAt: -1 });
// Rows are a delivery log, not lead data: kept a year.
AdConversionSchema.index({ createdAt: 1 }, { expireAfterSeconds: 365 * 86_400 });

export default mongoose.model<IAdConversion>('AdConversion', AdConversionSchema);
