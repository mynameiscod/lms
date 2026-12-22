import mongoose, { Schema, Document } from 'mongoose';

/**
 * What CodeBegun wants every sales call to sound like: courses and fees, current offers, the
 * steps of a good call, the answers to common objections and the things never to promise.
 * The call coach (services/salesCallCoachService.ts) judges each call against this and may use
 * only these facts in its "say this instead" lines. One per institute; every save bumps
 * `version` and keeps a copy in SalesPlaybookVersion.
 */
export interface IPlaybookCourse { name: string; duration?: string; fee?: string; emi?: string; suits?: string }
export interface IPlaybookOffer { text: string; validUntil?: Date | null }
export interface IPlaybookStep { name: string; detail?: string }
export interface IPlaybookObjection { objection: string; answer: string; avoid?: string }

export interface ISalesPlaybookContent {
  about: string;
  courses: IPlaybookCourse[];
  offers: IPlaybookOffer[];
  steps: IPlaybookStep[];
  objections: IPlaybookObjection[];
  neverSay: string[];
  tone: string[];
}

export interface ISalesPlaybook extends Document, ISalesPlaybookContent {
  tenantId: mongoose.Types.ObjectId;
  version: number;
  /** Sales coach v2 on for this institute. Off = uploads are analysed the old way. */
  coachEnabled: boolean;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const str = (max: number) => ({ type: String, trim: true, default: '', maxlength: max });

export const PlaybookContentFields = {
  about: str(3000),
  courses: [{ _id: false, name: str(120), duration: str(80), fee: str(120), emi: str(200), suits: str(300) }],
  offers: [{ _id: false, text: str(400), validUntil: { type: Date, default: null } }],
  steps: [{ _id: false, name: str(120), detail: str(400) }],
  objections: [{ _id: false, objection: str(200), answer: str(800), avoid: str(300) }],
  neverSay: [str(200)],
  tone: [str(200)],
};

const SalesPlaybookSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, unique: true },
    version: { type: Number, default: 0 },
    coachEnabled: { type: Boolean, default: false },
    ...PlaybookContentFields,
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export default mongoose.model<ISalesPlaybook>('SalesPlaybook', SalesPlaybookSchema);

const SalesPlaybookVersionSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    version: { type: Number, required: true },
    ...PlaybookContentFields,
    savedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
SalesPlaybookVersionSchema.index({ tenantId: 1, version: -1 }, { unique: true });

export const SalesPlaybookVersion = mongoose.model('SalesPlaybookVersion', SalesPlaybookVersionSchema);
