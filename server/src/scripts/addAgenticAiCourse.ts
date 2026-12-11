/**
 * Add the Agentic AI course (key agentic_ai) to an institute's website courses, as a DRAFT.
 *
 * Production (inside the container, against the compiled build):
 *   docker exec lms-server-<slot> node dist/scripts/addAgenticAiCourse.js <tenantId>           # dry run
 *   docker exec lms-server-<slot> node dist/scripts/addAgenticAiCourse.js <tenantId> --apply
 *
 * Fills the card details the website team gave (2026-12-11). Left for the team in Website Content:
 * the brochure PDF, Publish, and (optional) curriculum, projects, tools, timeline and FAQs; in
 * Website Batches: the next batch. A course that already has website details is not touched.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { WebsiteCourse } from '../models/WebsiteBatch';
import { listCourses } from '../services/websiteBatchService';

dotenv.config();

export const AGENTIC_AI = {
  key: 'agentic_ai',
  name: 'Agentic AI',
  site: {
    published: false,
    title: 'Agentic AI',
    fee: '₹49,999',
    duration: '145 Days',
    mode: 'Online & Offline',
    seatsText: 'Only 27 / Batch',
    pageUrl: '/agentic-ai-course',
  },
};

/** Returns what it did, so it can be tested without a console. */
export async function addAgenticAiCourse(tenantId: string, apply: boolean): Promise<'created' | 'details_added' | 'already_set' | 'would_create' | 'would_add_details'> {
  await listCourses(tenantId); // the default list, if the institute never opened Website Batches
  const row: any = await WebsiteCourse.findOne({ tenantId, key: AGENTIC_AI.key }).lean();
  if (row?.site) return 'already_set';
  const history = [{ at: new Date(), byName: 'addAgenticAiCourse script', change: 'Agentic AI course added as a draft' }];
  const site = { ...AGENTIC_AI.site, history };
  if (!apply) return row ? 'would_add_details' : 'would_create';
  if (row) {
    await WebsiteCourse.updateOne({ _id: row._id }, { $set: { site, name: row.name || AGENTIC_AI.name } });
    return 'details_added';
  }
  const order = await WebsiteCourse.countDocuments({ tenantId });
  await WebsiteCourse.create({ tenantId, key: AGENTIC_AI.key, name: AGENTIC_AI.name, active: true, order, site });
  return 'created';
}

async function main() {
  const tenantId = process.argv[2];
  const apply = process.argv.includes('--apply');
  if (!tenantId || !mongoose.isValidObjectId(tenantId)) {
    console.error('Usage: addAgenticAiCourse.js <tenantId> [--apply]');
    process.exit(1);
  }
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) { console.error('MONGODB_URI is not set.'); process.exit(1); }
  await mongoose.connect(uri);
  try {
    const r = await addAgenticAiCourse(tenantId, apply);
    const said: Record<typeof r, string> = {
      created: 'Agentic AI added as a draft.',
      details_added: 'Agentic AI was in the course list; its website details were added as a draft.',
      already_set: 'Agentic AI already has website details. Nothing changed.',
      would_create: 'Dry run: would add Agentic AI as a draft. Run again with --apply.',
      would_add_details: 'Dry run: Agentic AI is in the course list; would add its website details as a draft. Run again with --apply.',
    };
    console.log(`\n${said[r]}`);
    if (r === 'created' || r === 'details_added') {
      console.log('Next, in the LMS: Website Content → Courses → Agentic AI: upload the brochure, then Publish.');
      console.log('Then Website Batches: add the next batch for Agentic AI.\n');
    }
  } finally {
    await mongoose.disconnect();
  }
}

// Run only when called directly, so the function can be imported by tests.
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
