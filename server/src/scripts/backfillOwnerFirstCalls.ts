import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Lead from '../models/Lead';
import { firstCallsFromHistory } from '../services/leadFirstCallService';

/**
 * Fill in each owner's first call on leads saved before 2026-12-15 ("called X min after assigned").
 *
 *   node dist/scripts/backfillOwnerFirstCalls.js            report only, nothing written
 *   node dist/scripts/backfillOwnerFirstCalls.js --apply    write
 *   ... --tenant=<id>                                       one institute only
 *   ... --recompute                                         also redo leads that already have the field
 *
 * From the lead's own timeline: the current owner's first call after they were assigned, and each
 * earlier owner's first call inside their own period (calls by other people, AI calls and missed
 * incoming calls do not count). Until this runs, old leads fall back to "first call ever" when it
 * came after the assignment. Running it again changes nothing.
 */

dotenv.config();

/** Report (and with apply, write) the missing first calls. Uses the open mongoose connection. */
export async function backfillOwnerFirstCalls(opts: { apply?: boolean; recompute?: boolean; tenant?: string; log?: (s: string) => void } = {}) {
  const { apply = false, recompute = false, tenant: tenantArg } = opts;
  const log = opts.log || ((s: string) => console.log(s));
  log(`\nOWNER FIRST CALLS\n${apply ? 'APPLYING' : 'DRY RUN — pass --apply to write'}${tenantArg ? ` · tenant ${tenantArg}` : ''}${recompute ? ' · recompute all' : ''}\n`);

  const q: any = { $or: [{ assignedTo: { $ne: null } }, { 'assignment.previousAssignees.0': { $exists: true } }] };
  if (!recompute) q.$or = [{ assignedTo: { $ne: null }, 'assignment.firstCallAt': { $exists: false } }, { 'assignment.previousAssignees': { $elemMatch: { firstCallAt: { $exists: false } } } }];
  if (tenantArg) q.tenantId = new mongoose.Types.ObjectId(tenantArg);

  const cursor = Lead.collection.find(q, {
    projection: {
      assignedTo: 1, createdAt: 1, assignment: 1,
      'activities.type': 1, 'activities.createdBy': 1, 'activities.createdAt': 1, 'activities.metadata': 1, 'activities.description': 1,
    },
  });
  let seen = 0, currentCalled = 0, currentNotCalled = 0, pastFilled = 0, written = 0;
  const sample: string[] = [];
  let ops: any[] = [];
  const flush = async () => { if (apply && ops.length) { await Lead.collection.bulkWrite(ops, { ordered: false }); written += ops.length; } ops = []; };

  for await (const l of cursor as any) {
    seen++;
    const found = firstCallsFromHistory(l);
    const set: Record<string, any> = {};
    if (l.assignedTo && (recompute || l.assignment?.firstCallAt === undefined)) {
      set['assignment.firstCallAt'] = found.current;
      if (found.current) currentCalled++; else currentNotCalled++;
      if (sample.length < 15 && found.current) {
        const since = new Date(l.assignment?.assignedAt || l.createdAt);
        sample.push(`${l._id}  assigned ${since.toISOString()}  first call ${found.current.toISOString()}  (${Math.round((found.current.getTime() - since.getTime()) / 60000)} min, clock time)`);
      }
    }
    const prev: any[] = l.assignment?.previousAssignees || [];
    if (prev.some((p) => recompute || p.firstCallAt === undefined)) {
      set['assignment.previousAssignees'] = prev.map((p, i) => {
        if (!recompute && p.firstCallAt !== undefined) return p;
        if (found.past[i]) pastFilled++;
        return { ...p, firstCallAt: found.past[i] };
      });
    }
    if (Object.keys(set).length) ops.push({ updateOne: { filter: { _id: l._id }, update: { $set: set } } });
    if (ops.length >= 500) await flush();
  }
  await flush();

  log(`Leads looked at:                       ${seen}`);
  log(`Current owner has called:              ${currentCalled}`);
  log(`Current owner has not called yet:      ${currentNotCalled}`);
  log(`Earlier owners' first calls found:     ${pastFilled}`);
  if (sample.length) log(`\nSample:\n  ${sample.join('\n  ')}`);
  log(apply ? `\nWritten: ${written} leads.` : '\nNothing written (dry run).');
  return { seen, currentCalled, currentNotCalled, pastFilled, written };
}

if (require.main === module) {
  (async () => {
    await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || '');
    await backfillOwnerFirstCalls({
      apply: process.argv.includes('--apply'),
      recompute: process.argv.includes('--recompute'),
      tenant: (process.argv.find((a) => a.startsWith('--tenant=')) || '').split('=')[1] || undefined,
    });
    await mongoose.disconnect();
  })().catch(async (e) => { console.error(e); await mongoose.disconnect().catch(() => undefined); process.exit(1); });
}
