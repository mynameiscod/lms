import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Lead from '../models/Lead';
import FollowUpReminder from '../models/FollowUpReminder';
import { LADDER_KEY } from '../services/leadFollowUpLadderService';
import { OPEN_FOLLOW_UP_STATUSES } from '../services/leadFollowUpService';

/**
 * Leads that left the no-answer ladder before 2026-12-15 kept the ladder's next-call date on the
 * lead, so the "Next follow-up" card still showed it (e.g. a lead moved to Lost after "No answer 3 of 6").
 *
 *   node dist/scripts/clearStaleLadderFollowUps.js            report only, nothing written
 *   node dist/scripts/clearStaleLadderFollowUps.js --apply    fix
 *   ... --tenant=<id>                                         one institute only
 *
 * Only a date that is exactly the time of a CLOSED ladder task is changed, and only when the lead has
 * no open ladder task. It becomes the counsellor's own open follow-up if there is one, else empty.
 * Follow-ups people added by hand are never touched. Running it again changes nothing.
 */

dotenv.config();

export async function clearStaleLadderFollowUps(opts: { apply?: boolean; tenant?: string; log?: (s: string) => void } = {}) {
  const { apply = false, tenant } = opts;
  const log = opts.log || ((s: string) => console.log(s));
  log(`\nSTALE LADDER FOLLOW-UP DATES\n${apply ? 'APPLYING' : 'DRY RUN — pass --apply to write'}${tenant ? ` · tenant ${tenant}` : ''}\n`);

  const match: any = { automationKey: { $regex: `^${LADDER_KEY}` }, status: 'cancelled' };
  if (tenant) match.tenantId = new mongoose.Types.ObjectId(tenant);
  const closed: any[] = await FollowUpReminder.aggregate([
    { $match: match },
    { $group: { _id: '$leadId', tenantId: { $first: '$tenantId' }, times: { $push: '$scheduledAt' } } },
  ]).allowDiskUse(true);

  let looked = 0, cleared = 0, moved = 0;
  const sample: string[] = [];
  for (const c of closed) {
    looked++;
    const lead: any = await Lead.findOne({ _id: c._id, nextFollowUp: { $ne: null } }).select('name nextFollowUp').lean();
    if (!lead) continue;
    const cur = new Date(lead.nextFollowUp).getTime();
    if (!c.times.some((t: any) => t && Math.abs(new Date(t).getTime() - cur) < 1000)) continue;
    const openLadder = await FollowUpReminder.exists({ leadId: c._id, automationKey: { $regex: `^${LADDER_KEY}` }, status: { $in: OPEN_FOLLOW_UP_STATUSES } });
    if (openLadder) continue;
    const next: any = await FollowUpReminder.findOne({ leadId: c._id, status: { $in: OPEN_FOLLOW_UP_STATUSES } }).sort({ scheduledAt: 1 }).select('scheduledAt').lean();
    if (next) moved++; else cleared++;
    if (sample.length < 15) sample.push(`${c._id}  ${lead.name || ''}  ${new Date(cur).toISOString()} → ${next ? new Date(next.scheduledAt).toISOString() + ' (their own follow-up)' : 'none'}`);
    if (apply) await Lead.updateOne({ _id: c._id }, { $set: { nextFollowUp: next?.scheduledAt || null } });
  }

  log(`Leads with a closed ladder follow-up:   ${looked}`);
  log(`Leftover date cleared:                 ${cleared}`);
  log(`Switched to their own open follow-up:  ${moved}`);
  if (sample.length) log(`\nSample:\n  ${sample.join('\n  ')}`);
  log(apply ? `\nWritten: ${cleared + moved} leads.` : '\nNothing written (dry run).');
  return { looked, cleared, moved };
}

if (require.main === module) {
  (async () => {
    await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || '');
    await clearStaleLadderFollowUps({
      apply: process.argv.includes('--apply'),
      tenant: (process.argv.find((a) => a.startsWith('--tenant=')) || '').split('=')[1] || undefined,
    });
    await mongoose.disconnect();
  })().catch(async (e) => { console.error(e); await mongoose.disconnect().catch(() => undefined); process.exit(1); });
}
