import mongoose, { Schema, Document } from 'mongoose';

/**
 * One "you have not finished today's lab" reminder, sent from the lab Progress tab to the students
 * who had not completed that day's questions. Kept so the list can say "Reminded 5:10 pm" and a
 * second send within the hour asks first.
 */
export interface ILabReminder extends Document {
  tenantId: string;
  lab: 'thinking' | 'communication';
  /** The lab day (YYYY-MM-DD in the batch's time zone). Reminders are only ever for today. */
  date: string;
  batchIds: mongoose.Types.ObjectId[];
  studentIds: mongoose.Types.ObjectId[];
  message: string;
  sentBy: mongoose.Types.ObjectId;
  sentByName: string;
  inApp: number;
  emailTotal: number;
  emailSent: number;
  emailFailed: number;
  emailDone: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const LabReminderSchema = new Schema<ILabReminder>({
  tenantId: { type: String, required: true },
  lab: { type: String, enum: ['thinking', 'communication'], required: true },
  date: { type: String, required: true },
  batchIds: { type: [Schema.Types.ObjectId], default: [] },
  studentIds: { type: [Schema.Types.ObjectId], default: [] },
  message: { type: String, default: '' },
  sentBy: { type: Schema.Types.ObjectId, ref: 'User' },
  sentByName: { type: String, default: '' },
  inApp: { type: Number, default: 0 },
  emailTotal: { type: Number, default: 0 },
  emailSent: { type: Number, default: 0 },
  emailFailed: { type: Number, default: 0 },
  emailDone: { type: Boolean, default: false },
}, { timestamps: true });

LabReminderSchema.index({ tenantId: 1, lab: 1, date: 1, createdAt: -1 });

export default mongoose.models.LabReminder || mongoose.model<ILabReminder>('LabReminder', LabReminderSchema);
