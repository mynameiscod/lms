import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Lead from '../models/Lead';
import { guessGender } from '../services/nameGender';

/**
 * Guesses the gender of leads that have none yet, from their names (2026-12-08). New leads are
 * guessed when they are saved; this covers the ones from before. A gender someone set by hand is
 * never touched.
 *
 *   node dist/scripts/guessLeadGenders.js                          every institute, show counts + samples
 *   node dist/scripts/guessLeadGenders.js --tenant=<id>            one institute
 *   node dist/scripts/guessLeadGenders.js --apply                  save
 *   node dist/scripts/guessLeadGenders.js --redo --apply           also re-guess leads guessed before
 *                                                                  (after the name list was improved)
 */
dotenv.config();

(async () => {
  const apply = process.argv.includes('--apply');
  const redo = process.argv.includes('--redo');
  const tenantId = (process.argv.find((a) => a.startsWith('--tenant=')) || '').split('=')[1];
  if (tenantId && !mongoose.isValidObjectId(tenantId)) { console.error('--tenant must be an institute id'); process.exit(1); }
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || '');

  const match: any = { genderSource: { $ne: 'set' } };
  if (!redo) match.gender = { $in: [null, ''] };
  if (tenantId) match.tenantId = new mongoose.Types.ObjectId(tenantId);

  const counts = { male: 0, female: 0, unknown: 0, changed: 0 };
  const samples: Record<string, string[]> = { male: [], female: [], unknown: [] };
  let ops: any[] = [];
  const flush = async () => { if (apply && ops.length) await Lead.bulkWrite(ops, { ordered: false }); ops = []; };

  const cursor = Lead.find(match).select('_id name gender').lean().cursor();
  for await (const l of cursor as any) {
    const g = guessGender(String(l.name || ''));
    counts[g]++;
    if (samples[g].length < 15) samples[g].push(String(l.name || '').slice(0, 40));
    if (l.gender === g) continue;
    counts.changed++;
    // Updated through the driver, so the guess is written as is (and lists are not pinged per lead).
    ops.push({ updateOne: { filter: { _id: l._id, genderSource: { $ne: 'set' } }, update: { $set: { gender: g, genderSource: 'guessed' } } } });
    if (ops.length >= 1000) await flush();
  }
  await flush();

  const total = counts.male + counts.female + counts.unknown;
  const pct = (n: number) => (total ? `${Math.round((n / total) * 100)}%` : '0%');
  console.log(`\nLeads checked: ${total}${tenantId ? ` (institute ${tenantId})` : ''}`);
  console.log(`  Male     ${counts.male} (${pct(counts.male)})   e.g. ${samples.male.join(', ')}`);
  console.log(`  Female   ${counts.female} (${pct(counts.female)})   e.g. ${samples.female.join(', ')}`);
  console.log(`  Unknown  ${counts.unknown} (${pct(counts.unknown)})   e.g. ${samples.unknown.join(', ')}`);
  console.log(apply ? `\nSaved ${counts.changed} leads.` : `\nDRY RUN — ${counts.changed} leads would change. Pass --apply to save.`);
  await mongoose.disconnect();
})().catch(async (e) => { console.error(e); await mongoose.disconnect().catch(() => undefined); process.exit(1); });
