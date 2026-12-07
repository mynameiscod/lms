import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Tenant from '../models/Tenant';
import Lead from '../models/Lead';
import LeadScoringConfig from '../models/LeadScoringConfig';
import { rescoreTenant, prioritySettings } from '../services/leadPriority/applyPriority';
import { decidePriority } from '../services/leadPriority/priorityRules';

/**
 * Lead priority by the fixed rules (2026-12-07, services/leadPriority): every open lead of each
 * institute whose Lead Scoring is switched on.
 *
 *   node dist/scripts/rescoreLeadPriorities.js                 report: how many move (e.g. cold→hot 412), nothing written
 *   node dist/scripts/rescoreLeadPriorities.js --apply         write the new priorities
 *   ... --tenant=<id>                                          one institute only
 *   ... --samples=10                                           show that many example leads per move (default 3)
 *
 * A priority a person chose by hand is left alone. Running it again changes nothing.
 */
dotenv.config();

(async () => {
  const apply = process.argv.includes('--apply');
  const tenantArg = (process.argv.find((a) => a.startsWith('--tenant=')) || '').split('=')[1];
  const samples = Number((process.argv.find((a) => a.startsWith('--samples=')) || '').split('=')[1] || 3);
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || '');

  const configs: any[] = await LeadScoringConfig.find(tenantArg ? { tenantId: new mongoose.Types.ObjectId(tenantArg) } : {}).select('tenantId isActive').lean();
  console.log(`\nLEAD PRIORITY RE-SCORE${apply ? '' : ' — DRY RUN, pass --apply to write'}\n`);
  if (!configs.length) console.log('  No institute has Lead Scoring set up.');

  for (const c of configs) {
    const t: any = await Tenant.findById(c.tenantId).select('name slug').lean();
    const label = `${t?.name || c.tenantId} (${t?.slug || '-'})`;
    if (!c.isActive) { console.log(`  ${label}: Lead Scoring is switched off — skipped.`); continue; }

    // Examples of each move, from the leads as they are now.
    const s = await prioritySettings(c.tenantId);
    const examples: Record<string, string[]> = {};
    const cursor = Lead.find({ tenantId: c.tenantId, archivedAt: null, priorityManual: null }).select('name customFields courseInterest priority').lean().cursor();
    for await (const lead of cursor as any) {
      const d = decidePriority(lead, s.rules, s.offered);
      if (lead.priority === d.priority) continue;
      const k = `${lead.priority || 'none'}→${d.priority}`;
      const list = (examples[k] = examples[k] || []);
      if (list.length < samples) list.push(`${String(lead.name || '').slice(0, 30)}: ${d.reason}`);
    }

    const sum = await rescoreTenant(c.tenantId, { apply });
    console.log(`  ${label}`);
    console.log(`    Hot years ${s.rules.hotYears.join(', ')} · Warm years ${s.rules.warmYears.join(', ')} · ${s.offered.length} course names`);
    console.log(`    ${sum.checked} open leads · ${sum.changed} ${apply ? 'changed' : 'would change'} · ${sum.manual} set by hand (left alone)`);
    console.log(`    After: hot ${sum.after.hot} · warm ${sum.after.warm} · cold ${sum.after.cold}`);
    for (const [k, n] of Object.entries(sum.moves).sort((a, b) => b[1] - a[1])) {
      console.log(`      ${k.padEnd(12)} ${n}`);
      for (const e of examples[k] || []) console.log(`          e.g. ${e}`);
    }
    console.log('');
  }
  await mongoose.disconnect();
})().catch(async (e) => { console.error(e); await mongoose.disconnect().catch(() => undefined); process.exit(1); });
