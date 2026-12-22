import mongoose, { Schema, Document } from 'mongoose';

/**
 * Live Dashboard → TV mode settings, one per institute (owner decisions 2026-12-22).
 *
 *   callTargetOn / callTarget  a daily call target on the "Right now" cards. OFF until switched on.
 *   idleMin        a counsellor who is in but has done nothing in the app for this long shows "Idle"
 *   popupOn        a big popup on the TV when a new lead is given to someone; it closes when they call
 *   chimeOn        a short sound with the popup (the browser plays it only after one click on the page)
 *   slides         seconds each slide stays up; a counsellor's own slide uses `person`
 */
export interface ILeadLiveTvConfig extends Document {
  tenantId: mongoose.Types.ObjectId;
  callTargetOn: boolean;
  callTarget: number;
  idleMin: number;
  popupOn: boolean;
  chimeOn: boolean;
  slides: { team: number; now: number; board: number; waiting: number; person: number };
  updatedBy?: mongoose.Types.ObjectId;
}

const secs = (d: number) => ({ type: Number, default: d, min: 5, max: 300 });

const LeadLiveTvConfigSchema = new Schema<ILeadLiveTvConfig>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, unique: true },
  callTargetOn: { type: Boolean, default: false },
  callTarget: { type: Number, default: 20, min: 1, max: 500 },
  idleMin: { type: Number, default: 15, min: 3, max: 240 },
  popupOn: { type: Boolean, default: true },
  chimeOn: { type: Boolean, default: true },
  slides: {
    team: secs(20), now: secs(20), board: secs(15), waiting: secs(15), person: secs(12),
  },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

export default mongoose.model<ILeadLiveTvConfig>('LeadLiveTvConfig', LeadLiveTvConfigSchema);
