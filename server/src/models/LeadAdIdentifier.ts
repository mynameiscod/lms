import mongoose, { Schema, Document } from 'mongoose';

/**
 * An advertising platform's references for one lead, kept apart from the lead so lead lists,
 * exports and counsellor screens can never show them (services/adAttribution.ts).
 *
 * Stored only with the visitor's advertising measurement consent. Deleted when consent is
 * withdrawn (oppref/obref unset, withdrawnAt set), when the lead is deleted, and 35 days after
 * capture (the 30-day click window plus a margin) by the TTL on expireAt.
 */
export interface ILeadAdIdentifier extends Document {
  tenantId: mongoose.Types.ObjectId;
  leadId: mongoose.Types.ObjectId;
  provider: 'openai';
  /** OpenAI's click reference: the landing URL's `oppref` parameter, exactly as the website captured it. */
  oppref?: string;
  /** Optional OpenAI browser reference (none in the first release: no Pixel). */
  obref?: string;
  /** The page the enquiry came from (utm_* only), for the conversion's source_url. */
  sourceUrl?: string;
  form?: string;
  capturedAt: Date;
  consentAt?: Date;
  consentVersion?: string;
  withdrawnAt?: Date;
  expireAt: Date;
}

const LeadAdIdentifierSchema = new Schema<ILeadAdIdentifier>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  leadId: { type: Schema.Types.ObjectId, ref: 'Lead', required: true },
  provider: { type: String, enum: ['openai'], required: true },
  oppref: { type: String, maxlength: 1024 },
  obref: { type: String, maxlength: 256 },
  sourceUrl: { type: String, maxlength: 500 },
  form: { type: String, maxlength: 40 },
  capturedAt: { type: Date, required: true },
  consentAt: Date,
  consentVersion: { type: String, maxlength: 40 },
  withdrawnAt: Date,
  expireAt: { type: Date, required: true },
}, { timestamps: true, collection: 'lead_ad_identifiers' });

LeadAdIdentifierSchema.index({ tenantId: 1, leadId: 1, provider: 1 }, { unique: true });
LeadAdIdentifierSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model<ILeadAdIdentifier>('LeadAdIdentifier', LeadAdIdentifierSchema);
