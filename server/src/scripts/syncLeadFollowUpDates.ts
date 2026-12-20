import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Lead from '../models/Lead';
import FollowUpReminder, { OPEN_FOLLOW_UP_STATUSES, REAL_FOLLOW_UP, TODO_KEY_RE } from '../models/FollowUpReminder';

/**
 * Before 2026-12-19 a lead's "Next follow-up" date (the leads list, Overdue, Due today) could differ
 * from its open follow-up task (the lead page card): the card said 21 Dec, the list "Today 5:10 pm"
 * overdue. From now on the date follows the tasks (models/FollowUpReminder.ts). This fixes the leads
 * that are already out of step.
 *
 *   node dist/scripts/syncLeadFollowUpDates.js            report only, nothing written
 *   node dist/scripts/syncLeadFollowUpDates.js --apply    fix
 *   ... --tenant=<id>                                      one institute only
 *
 * Only leads WITH an open follow-up are changed: their date becomes the earliest open follow-up.
 * Automatic to-dos (first-contact, reassigned, call again… — TODO_KEY_RE) are not follow-ups: a lead
 * whose date was copied from one (the 2026-12-19 run, and the hook until 2026-12-20) and that has no
 * real follow-up gets its date cleared — new leads stop showing "Tomorrow, 10:00 am".
 * Leads with an overdue date but no open task are listed, not changed (nothing says what is right).
 * Tasks are never touched. Running it again changes nothing.
 */

dotenv.config();

export async function syncLeadFollowUpDates(opts: { apply?: boolean; tenant?: string; log?: (s: string) => void } = {}) {
  const { apply = false, tenant } = opts;
  const log = opts.log || ((s: string) => console.log(s));
  log(`\nLEAD FOLLOW-UP DATE vs ITS OPEN FOLLOW-UP\n${apply ? 'APPLYING' : 'DRY RUN — pass --apply to write'}${tenant ? ` · tenant ${tenant}` : ''}\n`);
  const tenantMatch = tenant ? { tenantId: new mongoose.Types.ObjectId(tenant) } : {};

  // Earliest open task per lead (aggregate: tenantId must be an ObjectId, it is not cast).
  const earliest: { _id: any; at: Date }[] = await FollowUpReminder.aggregate([
    { $match: { status: { $in: OPEN_FOLLOW_UP_STATUSES }, ...REAL_FOLLOW_UP, ...tenantMatch } },
    { $group: { _id: '$leadId', at: { $min: '$scheduledAt' } } },
  ]).allowDiskUse(true);

  const wrong: { id: any; name: string; was: Date | null; now: Date }[] = [];
  const CHUNK = 500;
  for (let i = 0; i < earliest.length; i += CHUNK) {
    const part = earliest.slice(i, i + CHUNK);
    const leads: any[] = await Lead.find({ _id: { $in: part.map((p) => p._id) } }).select('_id name nextFollowUp').lean();
    const byId = new Map(leads.map((l) => [String(l._id), l]));
    for (const p of part) {
      const l = byId.get(String(p._id));
      if (!l || !p.at) continue;
      const was = l.nextFollowUp ? new Date(l.nextFollowUp) : null;
      if (!was || Math.abs(was.getTime() - new Date(p.at).getTime()) >= 60_000) wrong.push({ id: l._id, name: l.name || '', was, now: new Date(p.at) });
    }
  }

  const withOpen = new Set(earliest.map((e) => String(e._id)));

  // Leads with no real follow-up whose date is an automatic to-do's time: clear it.
  const todos: { _id: any; times: Date[] }[] = await FollowUpReminder.aggregate([
    { $match: { status: { $in: OPEN_FOLLOW_UP_STATUSES }, automationKey: TODO_KEY_RE, ...tenantMatch } },
    { $group: { _id: '$leadId', times: { $push: '$scheduledAt' } } },
  ]).allowDiskUse(true);
  const fromTodo: { id: any; name: string; was: Date }[] = [];
  const todoOnly = todos.filter((t) => !withOpen.has(String(t._id)));
  for (let i = 0; i < todoOnly.length; i += CHUNK) {
    const part = todoOnly.slice(i, i + CHUNK);
    const leads: any[] = await Lead.find({ _id: { $in: part.map((p) => p._id) }, nextFollowUp: { $ne: null } }).select('_id name nextFollowUp').lean();
    const byId = new Map(part.map((p) => [String(p._id), p.times]));
    for (const l of leads) {
      const cur = new Date(l.nextFollowUp).getTime();
      if ((byId.get(String(l._id)) || []).some((t) => t && Math.abs(new Date(t).getTime() - cur) < 60_000)) fromTodo.push({ id: l._id, name: l.name || '', was: new Date(l.nextFollowUp) });
    }
  }
  const cleared = new Set(fromTodo.map((f) => String(f.id)));
  const overdueNoTask: any[] = (await Lead.find({ ...tenantMatch, nextFollowUp: { $lt: new Date(), $ne: null }, archivedAt: null })
    .select('_id name nextFollowUp').lean()).filter((l: any) => !withOpen.has(String(l._id)) && !cleared.has(String(l._id)));

  const fmt = (d: Date | null) => (d ? d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '(none)');
  log(`Leads whose date differs from their open follow-up:  ${wrong.length}  ← fixed with --apply`);
  log(`Leads whose date came from an automatic to-do:       ${fromTodo.length}  ← date cleared with --apply`);
  log(`Leads overdue with no open follow-up at all:         ${overdueNoTask.length}  ← listed only, not changed`);
  if (wrong.length) log(`\nSample (lead · list showed → follow-up task):\n  ${wrong.slice(0, 15).map((w) => `${w.id}  ${w.name} · ${fmt(w.was)} → ${fmt(w.now)}`).join('\n  ')}`);
  if (fromTodo.length) log(`\nSample (date from a to-do → cleared):\n  ${fromTodo.slice(0, 15).map((f) => `${f.id}  ${f.name} · ${fmt(f.was)}`).join('\n  ')}`);
  if (overdueNoTask.length) log(`\nOverdue, no open follow-up (check by hand):\n  ${overdueNoTask.slice(0, 15).map((l) => `${l._id}  ${l.name || ''} · ${fmt(l.nextFollowUp)}`).join('\n  ')}`);

  if (apply && (wrong.length || fromTodo.length)) {
    const ops = [
      ...wrong.map((w) => ({ updateOne: { filter: { _id: w.id }, update: { $set: { nextFollowUp: w.now } } } })),
      ...fromTodo.map((f) => ({ updateOne: { filter: { _id: f.id }, update: { $set: { nextFollowUp: null } } } })),
    ];
    for (let i = 0; i < ops.length; i += CHUNK) await Lead.bulkWrite(ops.slice(i, i + CHUNK) as any, { ordered: false });
    log(`\nWritten: ${wrong.length} lead dates now match their open follow-up, ${fromTodo.length} to-do dates cleared.`);
  } else log(apply ? '\nNothing to write.' : '\nNothing written (dry run).');
  return { fixed: apply ? wrong.length : 0, wrong: wrong.length, fromTodo: fromTodo.length, overdueNoTask: overdueNoTask.length };
}

if (require.main === module) {
  (async () => {
    await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || '');
    await syncLeadFollowUpDates({
      apply: process.argv.includes('--apply'),
      tenant: (process.argv.find((a) => a.startsWith('--tenant=')) || '').split('=')[1] || undefined,
    });
    await mongoose.disconnect();
  })().catch(async (e) => { console.error(e); await mongoose.disconnect().catch(() => undefined); process.exit(1); });
}
