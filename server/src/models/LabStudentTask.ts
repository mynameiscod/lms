import mongoose, { Schema, Document } from 'mongoose';

/**
 * A lab question given to chosen students for one day (2026-12-19): one student or many, in
 * any batches. It comes ON TOP of the batch's question for that day — the student answers the
 * batch's question(s) first, then this one, through the same several-questions-a-day flow.
 *
 * LMS students only (they have a batch). CareerPilot members are never given one.
 */
export type LabKind = 'thinking' | 'communication';

export interface ILabStudentTask extends Document {
  tenantId: string;
  lab: LabKind;
  /** Communication: a CommunicationChallenge. Thinking: a shared-bank ThinkingQuestion. */
  contentId: mongoose.Types.ObjectId;
  contentKind: 'challenge' | 'question';
  /** The question's title when given, for lists (the question may be renamed later). */
  title: string;
  /** The day it is open, 'YYYY-MM-DD' (IST). */
  date: string;
  startTime?: string;
  endTime?: string;
  studentIds: mongoose.Types.ObjectId[];
  note?: string;
  emailed: boolean;
  status: 'active' | 'cancelled';
  createdBy?: mongoose.Types.ObjectId;
  createdByName?: string;
  cancelledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const LabStudentTaskSchema = new Schema<ILabStudentTask>(
  {
    tenantId: { type: String, required: true, index: true },
    lab: { type: String, enum: ['thinking', 'communication'], required: true },
    contentId: { type: Schema.Types.ObjectId, required: true },
    contentKind: { type: String, enum: ['challenge', 'question'], required: true },
    title: { type: String, default: '' },
    date: { type: String, required: true },
    startTime: { type: String },
    endTime: { type: String },
    studentIds: { type: [Schema.Types.ObjectId], ref: 'User', default: [] },
    note: { type: String, maxlength: 300 },
    emailed: { type: Boolean, default: false },
    status: { type: String, enum: ['active', 'cancelled'], default: 'active' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    createdByName: { type: String },
    cancelledAt: { type: Date },
  },
  { timestamps: true },
);

// A student's tasks for a day (the lab's today), and a tenant's list by date.
LabStudentTaskSchema.index({ tenantId: 1, lab: 1, studentIds: 1, date: 1 });
LabStudentTaskSchema.index({ tenantId: 1, lab: 1, date: -1 });

export default mongoose.model<ILabStudentTask>('LabStudentTask', LabStudentTaskSchema);
