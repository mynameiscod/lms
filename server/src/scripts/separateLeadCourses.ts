/**
 * File old leads under course names instead of website codes, and split the old shared
 * generative_ai code into Artificial Intelligence / Generative AI Developer / Agentic AI.
 * See services/leadCourseBackfill.ts.
 *
 * Production (inside the container, against the compiled build):
 *   docker exec lms-server-<slot> node dist/scripts/separateLeadCourses.js <tenantId>           # dry run
 *   docker exec lms-server-<slot> node dist/scripts/separateLeadCourses.js <tenantId> --apply
 *
 * Run addAgenticAiCourse first, so Agentic AI leads get that course's name. Safe to run again:
 * a lead already filed under names is left alone.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { separateLeadCourses } from '../services/leadCourseBackfill';

dotenv.config();

async function main() {
  const tenantId = process.argv[2];
  const apply = process.argv.includes('--apply');
  if (!tenantId || !mongoose.isValidObjectId(tenantId)) {
    console.error('Usage: separateLeadCourses.js <tenantId> [--apply]');
    process.exit(1);
  }
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) { console.error('MONGODB_URI is not set.'); process.exit(1); }

  await mongoose.connect(uri);
  try {
    const r = await separateLeadCourses(tenantId, { apply });
    console.log(`\n=== Lead courses: codes → names (${apply ? 'APPLIED' : 'dry run — nothing changed'}) ===`);
    console.log(`  leads with a code : ${r.scanned}`);
    console.log(`  leads ${apply ? 'updated' : 'to update'}  : ${r.changed}`);
    for (const [code, names] of Object.entries(r.renamed)) {
      for (const [name, n] of Object.entries(names)) console.log(`    ${code.padEnd(26)} → ${name}  (${n})`);
    }
    const l = r.legacy;
    if (l.page + l.message + l.fallback) {
      console.log('\n  The old generative_ai code was decided by:');
      console.log(`    the page the enquiry came from : ${l.page}`);
      console.log(`    the lead's message             : ${l.message}`);
      console.log(`    neither → Artificial Intelligence: ${l.fallback}`);
    }
    if (r.samples.length) {
      console.log('\n  Examples:');
      for (const s of r.samples) console.log(`    ${s.id}  ${JSON.stringify(s.from)} → ${JSON.stringify(s.to)}${s.by ? `  (by ${s.by})` : ''}`);
    }
    if (r.settings.length) {
      console.log('\n  CRM settings that still mention a course code (they match course text, so update them to the name):');
      for (const s of r.settings) console.log(`    ${s.collection.padEnd(24)} ${s.id}  ${s.codes.join(', ')}`);
    } else {
      console.log('\n  No CRM settings mention a course code.');
    }
    if (!apply) console.log('\n  Run again with --apply to make these changes.');
    console.log('');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
