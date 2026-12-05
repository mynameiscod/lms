import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { Workflow } from '../models/Workflow';
import { treeOf, workflowProblems } from '../services/workflow/shape';

/**
 * The canvas builder was retired (2026-12-05): workflows saved from it as boxes and arrows go back
 * to steps one under another (services/workflow/graph.ts graphToTree).
 *
 *   node dist/scripts/convertGraphWorkflowsToTree.js             report: what each becomes, nothing written
 *   node dist/scripts/convertGraphWorkflowsToTree.js --apply     convert them
 *   node dist/scripts/convertGraphWorkflowsToTree.js --restore   put the boxes and arrows back (undo)
 *   ... --tenant=<id>                                            one institute only
 *   ... --force                                                  also convert a switched-on workflow that
 *                                                                would need fixing afterwards
 *
 * Every step keeps its id, so people waiting inside a run carry on. The boxes and arrows are kept
 * in `graphBackup`. A workflow nobody converts is converted when someone saves it in the builder.
 * Running it again changes nothing.
 */

dotenv.config();

(async () => {
  const apply = process.argv.includes('--apply');
  const restore = process.argv.includes('--restore');
  const force = process.argv.includes('--force');
  const tenantArg = (process.argv.find((a) => a.startsWith('--tenant=')) || '').split('=')[1];
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || '');
  const scope: any = tenantArg ? { tenantId: new mongoose.Types.ObjectId(tenantArg) } : {};

  if (restore) {
    console.log(`\nRESTORE BOXES AND ARROWS${apply ? '' : ' — DRY RUN, pass --apply with --restore to write'}${tenantArg ? ` · tenant ${tenantArg}` : ''}\n`);
    const rows: any[] = await Workflow.find({ ...scope, 'graphBackup.nodes.0': { $exists: true } }).lean();
    for (const w of rows) {
      const { convertedAt, ...graph } = w.graphBackup;
      console.log(`  ${w.name}  [${w.status}]  ${graph.nodes.length} boxes${convertedAt ? ` (converted ${new Date(convertedAt).toISOString().slice(0, 16)})` : ''}`);
      if (apply) await Workflow.updateOne({ _id: w._id }, { $set: { graph, steps: [], graphBackup: null } });
    }
    console.log(`\n${rows.length} workflow(s) ${apply ? 'restored' : 'would be restored'}.\n`);
    await mongoose.disconnect();
    return;
  }

  console.log(`\nCANVAS WORKFLOWS → STEPS\n${apply ? 'APPLYING' : 'DRY RUN — pass --apply to write'}${tenantArg ? ` · tenant ${tenantArg}` : ''}\n`);
  const rows: any[] = await Workflow.find({ ...scope, 'graph.nodes.0': { $exists: true } }).lean();
  let done = 0, skipped = 0;
  for (const w of rows) {
    const { steps, conversion } = treeOf(w);
    const c = conversion!;
    const problems = workflowProblems({ ...w, steps, graph: null });
    const extra = [
      c.added.answerPaths ? `${c.added.answerPaths} "by answer" Paths step(s)` : '',
      c.added.gotos ? `${c.added.gotos} "Go back to a step"` : '',
      c.added.stops ? `${c.added.stops} Stop` : '',
    ].filter(Boolean).join(', ');
    console.log(`• ${w.name}  [${w.status}]  ${w.graph.nodes.length} boxes → ${countSteps(steps)} steps${extra ? `  (added: ${extra})` : ''}`);
    if (c.dropped.length) console.log(`    left out (nothing led to them): ${c.dropped.map((d) => `${d.type} ${d.id}`).join(', ')}`);
    problems.slice(0, 5).forEach((p) => console.log(`    to fix: ${p.message}`));
    if (w.status === 'active' && problems.length && !force) {
      console.log('    SKIPPED — switched on and would need fixing; fix it in the builder, or pass --force');
      skipped++;
      continue;
    }
    if (apply) {
      await Workflow.updateOne({ _id: w._id }, { $set: { steps, graph: null, graphBackup: { ...w.graph, convertedAt: new Date() } } });
    }
    done++;
  }
  console.log(`\n${rows.length} canvas workflow(s): ${done} ${apply ? 'converted' : 'would be converted'}${skipped ? `, ${skipped} skipped` : ''}.\n`);
  await mongoose.disconnect();
})().catch(async (e) => {
  console.error(e);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});

function countSteps(list: any[]): number {
  return list.reduce((n, s) => n + 1 + (s.paths || []).reduce((m: number, p: any) => m + countSteps(p.steps || []), 0), 0);
}
