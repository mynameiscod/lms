import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Lead from '../models/Lead';
import LeadStage from '../models/LeadStage';
import FollowUpReminder from '../models/FollowUpReminder';
import { milestoneFromLegacy } from '../config/leadMilestones';
import { OPEN_FOLLOW_UP_STATUSES, LOST_NOTE } from '../services/leadFollowUpService';

/**
 * Leads moved to Lost before 2026-12-17 could keep their next-call date and open follow-ups, so the
 * lead page still said "Follow-up overdue" and the call stayed in the counsellor's queue.
 *
 *   node dist/scripts/clearLostLeadFollowUps.js            report only, nothing written
 *   node dist/scripts/clearLostLeadFollowUps.js --apply    fix
 *   ... --tenant=<id>                                      one institute only
 *
 * Only leads that are in a lost stage NOW are touched: their open follow-ups become `cancelled`
 * (kept in history with a note, never deleted) and the lead's next follow-up date is emptied.
 * Running it again changes nothing.
 */

dotenv.config();

export async function clearLostLeadFollowUps(opts: { apply?: boolean; tenant?: string; log?: (s: string) => void } = {}) {
  const { apply = false, tenant } = opts;
  const log = opts.log || ((s: string) => console.log(s));
  log(`\nFOLLOW-UPS LEFT ON LOST LEADS\n${apply ? 'APPLYING' : 'DRY RUN — pass --apply to write'}${tenant ? ` · tenant ${tenant}` : ''}\n`);

  const stageFilter: any = tenant ? { tenantId: new mongoose.Types.ObjectId(tenant) } : {};
  const stages: any[] = await LeadStage.find(stageFilter).select('_id milestone category isLostStage').lean();
  const lostStageIds = stages.filter((s) => milestoneFromLegacy(s) === 'lost').map((s) => s._id);
  if (!lostStageIds.length) { log('No lost stages found.'); return { leads: 0, dates: 0, tasks: 0 }; }

  // Lost leads with a date on the lead…
  const withDate: any[] = await Lead.find({ stageId: { $in: lostStageIds }, nextFollowUp: { $ne: null } }).select('_id name nextFollowUp').lean();
  // …and lost leads with an open follow-up task.
  const openTasks: any[] = await FollowUpReminder.aggregate([
    { $match: { status: { $in: OPEN_FOLLOW_UP_STATUSES }, ...(tenant ? { tenantId: new mongoose.Types.ObjectId(tenant) } : {}) } },
    { $group: { _id: '$leadId', ids: { $push: '$_id' } } },
  ]).allowDiskUse(true);
  const lostWithTasks: any[] = openTasks.length
    ? await Lead.find({ _id: { $in: openTasks.map((t) => t._id) }, stageId: { $in: lostStageIds } }).select('_id name').lean()
    : [];
  const lostTaskLeadIds = new Set(lostWithTasks.map((l) => String(l._id)));
  const taskIds = openTasks.filter((t) => lostTaskLeadIds.has(String(t._id))).flatMap((t) => t.ids);

  const names = new Map<string, string>();
  for (const l of [...withDate, ...lostWithTasks]) names.set(String(l._id), l.name || '');
  log(`Lost leads with a next follow-up date:   ${withDate.length}`);
  log(`Open follow-ups on lost leads:           ${taskIds.length} (on ${lostWithTasks.length} leads)`);
  log(`Leads affected in all:                   ${names.size}`);
  const sample = [...names.entries()].slice(0, 15).map(([id, n]) => `${id}  ${n}`);
  if (sample.length) log(`\nSample:\n  ${sample.join('\n  ')}`);

  if (apply) {
    if (withDate.length) await Lead.updateMany({ _id: { $in: withDate.map((l) => l._id) } }, { $set: { nextFollowUp: null } });
    if (taskIds.length) await FollowUpReminder.updateMany({ _id: { $in: taskIds }, status: { $in: OPEN_FOLLOW_UP_STATUSES } }, { $set: { status: 'cancelled', notes: LOST_NOTE } });
    log(`\nWritten: ${withDate.length} dates emptied, ${taskIds.length} follow-ups closed.`);
  } else log('\nNothing written (dry run).');
  return { leads: names.size, dates: withDate.length, tasks: taskIds.length };
}

if (require.main === module) {
  (async () => {
    await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || '');
    await clearLostLeadFollowUps({
      apply: process.argv.includes('--apply'),
      tenant: (process.argv.find((a) => a.startsWith('--tenant=')) || '').split('=')[1] || undefined,
    });
    await mongoose.disconnect();
  })().catch(async (e) => { console.error(e); await mongoose.disconnect().catch(() => undefined); process.exit(1); });
}
