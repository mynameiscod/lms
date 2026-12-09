import mongoose, { Schema, Document } from 'mongoose';

/**
 * Automatic follow-ups for unanswered calls (owner decision 2026-12-09) — CRM automation →
 * "Follow-up ladder". services/leadFollowUpLadderService.ts.
 *
 * Each time a lead is moved to a "no answer" sub-stage (Call not answered, Busy, Not connected),
 * it goes one step down the ladder and the next follow-up is set for it. After the last step, the
 * next no-answer moves the lead to Lost ("Tried multiple times"). "Call back requested" starts the
 * count again (the lead answered); any other stage or sub-stage stops the ladder.
 */
export type LadderStepKind = 'hours' | 'next_morning' | 'days';
export interface ILadderStep { kind: LadderStepKind; value: number }

export interface ILeadFollowUpLadder extends Document {
  tenantId: mongoose.Types.ObjectId;
  enabled: boolean;
  noAnswerSubStageIds: mongoose.Types.ObjectId[];
  callbackSubStageIds: mongoose.Types.ObjectId[];
  steps: ILadderStep[];
  /** Where the lead goes after the last step. Empty = stop and leave it for a person. */
  lostStageId?: mongoose.Types.ObjectId | null;
  lostSubStageId?: mongoose.Types.ObjectId | null;
  lostReason: string;
  updatedBy?: mongoose.Types.ObjectId;
}

/** The owner's ladder: today +3 h, tomorrow morning, +3 h, +3 days, +7 days, +21 days — then Lost. */
export const DEFAULT_LADDER_STEPS: ILadderStep[] = [
  { kind: 'hours', value: 3 },
  { kind: 'next_morning', value: 0 },
  { kind: 'hours', value: 3 },
  { kind: 'days', value: 3 },
  { kind: 'days', value: 7 },
  { kind: 'days', value: 21 },
];
export const DEFAULT_LOST_REASON = 'Tried Multiple Times - Lead is not picking the call, So we are moving lead to Lost by Our Automation System';

const LeadFollowUpLadderSchema = new Schema<ILeadFollowUpLadder>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, unique: true },
  enabled: { type: Boolean, default: false },
  noAnswerSubStageIds: { type: [{ type: Schema.Types.ObjectId, ref: 'LeadSubStage' }], default: [] },
  callbackSubStageIds: { type: [{ type: Schema.Types.ObjectId, ref: 'LeadSubStage' }], default: [] },
  steps: {
    type: [{ kind: { type: String, enum: ['hours', 'next_morning', 'days'], required: true }, value: { type: Number, default: 0 }, _id: false }],
    default: () => DEFAULT_LADDER_STEPS,
  },
  lostStageId: { type: Schema.Types.ObjectId, ref: 'LeadStage', default: null },
  lostSubStageId: { type: Schema.Types.ObjectId, ref: 'LeadSubStage', default: null },
  lostReason: { type: String, default: DEFAULT_LOST_REASON, maxlength: 300 },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

export default mongoose.model<ILeadFollowUpLadder>('LeadFollowUpLadder', LeadFollowUpLadderSchema);
