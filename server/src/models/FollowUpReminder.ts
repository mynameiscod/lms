import mongoose, { Schema, Document } from 'mongoose';
import { leadScopePlugin } from '../services/leadAccess';

// ===================== FOLLOW-UP REMINDER MODEL =====================
// Tracks scheduled follow-ups, reminders, and 1-on-1 meetings

export type FollowUpType = 
  | 'call' 
  | 'whatsapp' 
  | 'email' 
  | 'one_on_one' 
  | 'demo' 
  | 'touch_base' 
  | 'payment_reminder'
  | 'custom';

export type FollowUpStatus = 
  | 'scheduled' 
  | 'completed' 
  | 'cancelled' 
  | 'rescheduled' 
  | 'missed'
  | 'pending';

export type FollowUpPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface IFollowUpReminder extends Document {
  automationKey?: string;
  tenantId: mongoose.Types.ObjectId;
  leadId: mongoose.Types.ObjectId;
  assignedTo: mongoose.Types.ObjectId;
  
  // Scheduling
  type: FollowUpType;
  title: string;
  description?: string;
  scheduledAt: Date;
  reminderAt?: Date; // Send reminder before scheduled time
  
  // 1-on-1 specific
  meetingLink?: string;
  meetingLocation?: string;
  meetingDuration?: number; // minutes
  
  // Status
  status: FollowUpStatus;
  priority: FollowUpPriority;
  
  // Outcome
  completedAt?: Date;
  outcome?: string;
  notes?: string;
  nextAction?: string;
  
  // Rescheduling
  rescheduledFrom?: Date;
  rescheduledReason?: string;
  rescheduleCount: number;
  
  // Notification
  reminderSent: boolean;
  reminderSentAt?: Date;
  
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const FollowUpReminderSchema: Schema = new Schema(
  {
    automationKey: { type: String },
    tenantId: {
      type: mongoose.Types.ObjectId,
      ref: 'Tenant',
      required: true
    },
    leadId: {
      type: mongoose.Types.ObjectId,
      ref: 'Lead',
      required: true
    },
    assignedTo: {
      type: mongoose.Types.ObjectId,
      ref: 'User',
      required: true
    },
    type: {
      type: String,
      enum: ['call', 'whatsapp', 'email', 'one_on_one', 'demo', 'touch_base', 'payment_reminder', 'custom'],
      required: true
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    description: {
      type: String,
      trim: true
    },
    scheduledAt: {
      type: Date,
      required: true
    },
    reminderAt: {
      type: Date
    },
    meetingLink: {
      type: String,
      trim: true
    },
    meetingLocation: {
      type: String,
      trim: true
    },
    meetingDuration: {
      type: Number,
      default: 30
    },
    status: {
      type: String,
      enum: ['scheduled', 'completed', 'cancelled', 'rescheduled', 'missed', 'pending'],
      default: 'scheduled'
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high', 'urgent'],
      default: 'medium'
    },
    completedAt: {
      type: Date
    },
    outcome: {
      type: String,
      trim: true
    },
    notes: {
      type: String,
      trim: true
    },
    nextAction: {
      type: String,
      trim: true
    },
    rescheduledFrom: {
      type: Date
    },
    rescheduledReason: {
      type: String,
      trim: true
    },
    rescheduleCount: {
      type: Number,
      default: 0
    },
    reminderSent: {
      type: Boolean,
      default: false
    },
    // Set when the automation "overdue follow-up" reminder fired for this task.
    overdueNotifiedAt: { type: Date },
    reminderSentAt: {
      type: Date
    },
    createdBy: {
      type: mongoose.Types.ObjectId,
      ref: 'User',
      required: true
    }
  },
  { timestamps: true }
);

// Indexes for efficient queries
FollowUpReminderSchema.index({ tenantId: 1, assignedTo: 1, scheduledAt: 1 });
FollowUpReminderSchema.index({ tenantId: 1, leadId: 1 });
FollowUpReminderSchema.index({ tenantId: 1, status: 1, scheduledAt: 1 });
FollowUpReminderSchema.index({ tenantId: 1, reminderAt: 1, reminderSent: 1 });
FollowUpReminderSchema.index({ tenantId: 1, type: 1 });

FollowUpReminderSchema.index({ tenantId: 1, automationKey: 1 }, { unique: true, partialFilterExpression: { automationKey: { $type: 'string' } } });

// Campaign-limited people see only their leads' rows (services/leadAccess.ts).
FollowUpReminderSchema.plugin(leadScopePlugin, { path: 'leadId' });

/** Statuses of a follow-up still to be done (services/leadFollowUpService re-exports this). */
export const OPEN_FOLLOW_UP_STATUSES = ['scheduled', 'pending', 'rescheduled'];

/**
 * Automatic TO-DO tasks, not follow-ups (2026-12-20). They remind the owner to act (call a lead just
 * assigned or reassigned, first contact overdue, call again, rebook a missed demo, the AI caller's
 * hand-over) but are NOT "the next follow-up": they never set the lead's Next follow-up date, the
 * Overdue / Due today lists, or the lead page card. Only follow-ups a person sets, the follow-up
 * ladder (no answer / not connected / call back) and the institute's own workflow steps do.
 * (Bug 2026-12-20: new leads showed "Tomorrow, 10:00 am" — their first-contact to-do.)
 */
export const TODO_KEY_RE = /^(first-contact:|bulk-reassign:|retry:|noshow:|sla-first:|outpero:)/;
export const isTodoTask = (t: { automationKey?: string | null } | null | undefined) => !!t?.automationKey && TODO_KEY_RE.test(t.automationKey);
/** Mongo filter: real follow-ups only (no key, or a key that is not a to-do's). */
export const REAL_FOLLOW_UP = { automationKey: { $not: TODO_KEY_RE } };

/**
 * ONE SOURCE FOR "NEXT FOLLOW-UP" (2026-12-19).
 *
 * The leads list, the Overdue / Due today tabs and counts read Lead.nextFollowUp; the lead page card
 * reads the lead's earliest open follow-up task. Eight places wrote the lead's date, each with its own
 * rule, so the two drifted: the card said 21 Dec while the list still said "Today 5:10 pm" overdue,
 * and Mark done / Change on the card did not fix the list.
 *
 * Now, whenever a follow-up is created, deleted, or its status / time / lead changes — from any code
 * path — the lead's date is set from its follow-ups: the earliest open one. Automatic to-dos
 * (TODO_KEY_RE) neither count nor trigger it. With no open task left, a date already
 * in the past is cleared (that follow-up was dealt with); a future date typed by hand is kept.
 * Only those fields trigger it (not reminder flags), so the reminder cron adds no work.
 */
export async function syncLeadNextFollowUp(leadIds: any[]) {
  const ids = Array.from(new Set((leadIds || []).filter(Boolean).map(String))).filter((id) => mongoose.isValidObjectId(id));
  if (!ids.length) return;
  const Lead: any = mongoose.models.Lead;
  const Task: any = mongoose.models.FollowUpReminder;
  if (!Lead || !Task) return;
  const now = new Date();
  for (const id of ids) {
    try {
      const next: any = await Task.findOne({ leadId: id, status: { $in: OPEN_FOLLOW_UP_STATUSES }, ...REAL_FOLLOW_UP }).sort({ scheduledAt: 1 }).select('scheduledAt').lean();
      if (next?.scheduledAt) await Lead.updateOne({ _id: id, nextFollowUp: { $ne: next.scheduledAt } }, { $set: { nextFollowUp: next.scheduledAt } });
      else await Lead.updateOne({ _id: id, nextFollowUp: { $lte: now } }, { $set: { nextFollowUp: null } });
    } catch (e: any) {
      console.error('[follow-up] could not sync the lead\'s next follow-up:', e?.message);
    }
  }
}

const SYNC_FIELDS = ['status', 'scheduledAt', 'leadId'];
const updateTouches = (u: any) => {
  if (!u) return false;
  const keys = Object.keys(u).flatMap((k) => (k.startsWith('$') && u[k] && typeof u[k] === 'object' ? Object.keys(u[k]) : [k]));
  return keys.some((k) => SYNC_FIELDS.includes(k));
};

FollowUpReminderSchema.pre('save', function (next) {
  const doc: any = this;
  doc.$locals.syncLead = !isTodoTask(doc) && (doc.isNew || SYNC_FIELDS.some((f) => doc.isModified(f)));
  next();
});
FollowUpReminderSchema.post('save', async function (doc: any) {
  if (doc.$locals?.syncLead) await syncLeadNextFollowUp([doc.leadId]);
});
FollowUpReminderSchema.post('insertMany', async function (docs: any[]) {
  await syncLeadNextFollowUp((docs || []).filter((d) => !isTodoTask(d)).map((d) => d.leadId));
});
// Query updates and deletes: remember which leads the matched tasks belong to, then sync them.
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete'] as const) {
  FollowUpReminderSchema.pre(op as any, { document: false, query: true } as any, async function (this: any) {
    const isDelete = /delete/i.test(op);
    if (!isDelete && !updateTouches(this.getUpdate())) return;
    const leads = await this.model.find(this.getFilter()).select('leadId automationKey').lean();
    this._syncLeadIds = leads.filter((t: any) => !isTodoTask(t)).map((t: any) => t.leadId);
    const u = this.getUpdate?.();
    const newLead = u?.$set?.leadId || u?.leadId || u?.$setOnInsert?.leadId;
    const newKey = u?.$setOnInsert?.automationKey || u?.$set?.automationKey || u?.automationKey || this.getFilter()?.automationKey;
    if (newLead && !isTodoTask({ automationKey: typeof newKey === 'string' ? newKey : undefined })) this._syncLeadIds.push(newLead);
  });
  FollowUpReminderSchema.post(op as any, { document: false, query: true } as any, async function (this: any) {
    if (this._syncLeadIds?.length) await syncLeadNextFollowUp(this._syncLeadIds);
  });
}
FollowUpReminderSchema.post('deleteOne', { document: true, query: false }, async function (doc: any) {
  if (!isTodoTask(doc)) await syncLeadNextFollowUp([doc?.leadId]);
});
export default mongoose.model<IFollowUpReminder>('FollowUpReminder', FollowUpReminderSchema);
