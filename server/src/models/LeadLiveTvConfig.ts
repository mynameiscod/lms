import mongoose, { Schema, Document } from 'mongoose';

/**
 * Live Dashboard → TV mode settings, one per institute (owner decisions 2026-12-22).
 *
 *   callTargetOn / callTarget  a daily call target on the "Right now" cards. OFF until switched on.
 *   idleMin        a counsellor who is in but has done nothing in the app for this long shows "Idle"
 *   popupOn        a big popup on the TV when a new lead is given to someone; it closes when they call
 *   chimeOn        (old) a sound with the popup; kept so a saved "off" stays off
 *   sound          'buzzer' (default) | 'chime' | 'off' — the browser plays it only after one click on the page
 *   volume         0–100
 *   repeatBuzz     nobody called: sound again every 2 min, at most 3 times
 *   quotesOn / quotes  a short line for the team on every slide; `quotes` = the institute's own (else ours)
 *   slides         seconds each slide stays up; a counsellor's own slide uses `person`
 */
export interface ILeadLiveTvConfig extends Document {
  tenantId: mongoose.Types.ObjectId;
  callTargetOn: boolean;
  callTarget: number;
  idleMin: number;
  popupOn: boolean;
  chimeOn: boolean;
  sound: 'buzzer' | 'chime' | 'off';
  volume: number;
  repeatBuzz: boolean;
  quotesOn: boolean;
  quotes: string[];
  slides: { team: number; now: number; board: number; sla: number; waiting: number; person: number };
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
  sound: { type: String, enum: ['buzzer', 'chime', 'off'], default: 'buzzer' },
  volume: { type: Number, default: 80, min: 0, max: 100 },
  repeatBuzz: { type: Boolean, default: true },
  quotesOn: { type: Boolean, default: true },
  quotes: { type: [{ type: String, trim: true, maxlength: 160 }], default: [] },
  slides: {
    team: secs(20), now: secs(20), board: secs(15), sla: secs(15), waiting: secs(15), person: secs(12),
  },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

export default mongoose.model<ILeadLiveTvConfig>('LeadLiveTvConfig', LeadLiveTvConfigSchema);
