/**
 * Writes a Topic Library track (seeds/topicLibrary) into the database: courses, modules, topics and
 * their master quiz + assignment in the reserved library tenant.
 *
 * IDEMPOTENT. Unchanged topics are skipped; a changed one is replaced in place and its version goes
 * up, so institutes that use it see "Update available". A new course is created as a DRAFT —
 * institutes see nothing until it is published (--publish, or Publish on the Topic Library tab).
 *
 * Run verifyTopicLibrary first: this script trusts the content.
 *
 *   npx ts-node src/scripts/seedTopicLibrary.ts java-full-stack [--publish]
 *   node dist/scripts/seedTopicLibrary.js java-full-stack [--publish]     # in the container
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { TRACKS } from '../seeds/topicLibrary';
import { seedTrack } from '../seeds/topicLibrary/build';

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) { console.error('MONGODB_URI not set'); process.exit(1); }
  const args = process.argv.slice(2);
  const key = args.find((a) => !a.startsWith('--')) || '';
  const track = (TRACKS as any)[key];
  if (!track) { console.error(`Unknown track "${key}". Known: ${Object.keys(TRACKS).join(', ')}`); process.exit(1); }
  await mongoose.connect(uri);
  const r = await seedTrack(track, { publish: args.includes('--publish') });
  console.log(`${track.title}: ${r.nodes} nodes`);
  console.log(`  quizzes      created ${r.quizzes.created} · updated ${r.quizzes.updated} · unchanged ${r.quizzes.same}`);
  console.log(`  assignments  created ${r.assignments.created} · updated ${r.assignments.updated} · unchanged ${r.assignments.same}`);
  await mongoose.disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
