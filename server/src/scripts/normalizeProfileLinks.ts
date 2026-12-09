import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { normalizeExternalUrl } from '../utils/externalUrl';

/**
 * Puts https:// in front of the LinkedIn / GitHub / portfolio links students saved without it
 * (2026-12-09). Typed as "linkedin.com/in/ravi" they opened as a page of the LMS. New saves are
 * fixed by the models; this covers what is already stored. Only the missing https:// is added.
 *
 *   node dist/scripts/normalizeProfileLinks.js           show what would change
 *   node dist/scripts/normalizeProfileLinks.js --apply   save it
 */
dotenv.config();

const PROFILE_PATHS = ['professionalProfiles.linkedInUrl', 'professionalProfiles.githubUrl', 'professionalProfiles.portfolioUrl'];
const USER_PATHS = ['linkedin', 'github'];
const get = (doc: any, path: string) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), doc);
const needsFix = (v: any) => typeof v === 'string' && v.trim() !== '' && !/^https?:\/\//i.test(v.trim());

async function fix(collection: string, paths: string[], apply: boolean) {
  const col = mongoose.connection.db!.collection(collection);
  const or = paths.map((p) => ({ [p]: { $type: 'string', $nin: ['', null], $not: /^https?:\/\//i } }));
  let changed = 0;
  const samples: string[] = [];
  let ops: any[] = [];
  for await (const doc of col.find({ $or: or }).project(Object.fromEntries(paths.map((p) => [p, 1])))) {
    const set: Record<string, string> = {};
    for (const p of paths) {
      const v = get(doc, p);
      if (needsFix(v)) { set[p] = normalizeExternalUrl(v); if (samples.length < 8) samples.push(`${v}  →  ${set[p]}`); }
    }
    if (!Object.keys(set).length) continue;
    changed++;
    ops.push({ updateOne: { filter: { _id: doc._id }, update: { $set: set } } });
    if (ops.length >= 500) { if (apply) await col.bulkWrite(ops, { ordered: false }); ops = []; }
  }
  if (apply && ops.length) await col.bulkWrite(ops, { ordered: false });
  console.log(`\n${collection}: ${changed} record${changed === 1 ? '' : 's'} ${apply ? 'fixed' : 'to fix'}`);
  samples.forEach((s) => console.log(`  ${s}`));
}

(async () => {
  const apply = process.argv.includes('--apply');
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || '');
  await fix('studentprofiles', PROFILE_PATHS, apply);
  await fix('users', USER_PATHS, apply);
  if (!apply) console.log('\nDRY RUN — pass --apply to save.');
  await mongoose.disconnect();
})().catch(async (e) => { console.error(e); await mongoose.disconnect().catch(() => undefined); process.exit(1); });
