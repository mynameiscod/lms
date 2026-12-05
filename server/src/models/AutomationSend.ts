import mongoose, { Schema, Document } from 'mongoose';

/**
 * One row per automatic WhatsApp message a workflow run is about to send (services/workflow/control.ts).
 * The key (run + its send number) is unique, so a run that is retried after a crash or a restart can
 * never send the same message twice. Rows go after 30 days.
 */
export interface IAutomationSend extends Document {
  key: string;
  tenantId: mongoose.Types.ObjectId;
  phone: string;
  runId: mongoose.Types.ObjectId;
  stepId?: string;
  status: 'sending' | 'sent';
  createdAt: Date;
}

const AutomationSendSchema = new Schema<IAutomationSend>({
  key: { type: String, required: true, unique: true },
  tenantId: { type: Schema.Types.ObjectId, required: true },
  phone: { type: String, required: true },
  runId: { type: Schema.Types.ObjectId, required: true },
  stepId: String,
  status: { type: String, default: 'sending' },
}, { timestamps: { createdAt: true, updatedAt: false } });
AutomationSendSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });

export default mongoose.model<IAutomationSend>('AutomationSend', AutomationSendSchema);
