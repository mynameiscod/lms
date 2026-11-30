import mongoose from 'mongoose';
import dotenv from 'dotenv';
import CommunicationChallenge from '../models/CommunicationChallenge';
import Tenant from '../models/Tenant';
import hr from '../seeds/communicationBank/hr_questions.json';
import tech from '../seeds/communicationBank/technical_explanation.json';
import project from '../seeds/communicationBank/project_explanation.json';
import gd from '../seeds/communicationBank/group_discussion.json';
import pres from '../seeds/communicationBank/presentation.json';

/**
 * Load the written Communication Lab challenges (seeds/communicationBank/*.json) into institutes.
 *
 *   node dist/scripts/seedCommunicationBank.js --tenant=<id>                report for one institute
 *   node dist/scripts/seedCommunicationBank.js --all                        report for every active institute
 *   ... --apply                                                             add them as DRAFTS (switched off, "for review")
 *   ... --apply --publish                                                   add them switched ON, ready for lab tracks
 *
 * Communication challenges belong to each institute, so they are added per institute. Each carries a
 * seedKey: running it again adds only what is new, and never changes a challenge an admin has edited.
 * 75 challenges: HR questions, technical explanation, project explanation, group discussion and
 * presentation (15 each) — the five types that had none.
 */

dotenv.config();

export const COMM_SEEDS: any[] = [...(hr as any[]), ...(tech as any[]), ...(project as any[]), ...(gd as any[]), ...(pres as any[])];

(async () => {
  const apply = process.argv.includes('--apply');
  const publish = process.argv.includes('--publish');
  const tenantArg = (process.argv.find((a) => a.startsWith('--tenant=')) || '').split('=')[1];
  const all = process.argv.includes('--all');
  if (!tenantArg && !all) { console.log('Pass --tenant=<id> or --all'); process.exit(1); }
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || '');
  const tenants: any[] = tenantArg
    ? [{ _id: new mongoose.Types.ObjectId(tenantArg), name: tenantArg }]
    : await Tenant.find({ isActive: { $ne: false } }).select('_id name').lean();
  console.log(`\nCOMMUNICATION LAB CHALLENGES (${COMM_SEEDS.length} written)\n${apply ? (publish ? 'APPLYING — switched ON' : 'APPLYING — as drafts for review') : 'DRY RUN — pass --apply to write'}\n`);

  for (const t of tenants) {
    const have = new Set((await CommunicationChallenge.find({ tenantId: t._id, seedKey: { $in: COMM_SEEDS.map((s) => s.seedKey) } }).distinct('seedKey')).map(String));
    const todo = COMM_SEEDS.filter((s) => !have.has(s.seedKey));
    if (apply && todo.length) {
      const last: any = await CommunicationChallenge.findOne({ tenantId: t._id }).sort({ sequenceNumber: -1 }).select('sequenceNumber').lean();
      let seq = last?.sequenceNumber || 0;
      await CommunicationChallenge.insertMany(todo.map((s) => ({
        tenantId: t._id, seedKey: s.seedKey, title: s.title, description: s.description || '', challengeType: s.challengeType,
        instructions: s.instructions || '', suggestedPoints: s.suggestedPoints || [], evaluationCriteria: s.evaluationCriteria || '',
        minSeconds: s.minSeconds, targetSeconds: s.targetSeconds, maxSeconds: s.maxSeconds, maxAttempts: 2,
        recordingModes: ['audio', 'video'], batchIds: [], audiences: ['lms'], sequenceNumber: ++seq,
        active: publish, pendingReview: !publish,
      })));
    }
    console.log(`  ${String(t.name || t._id).padEnd(32)} already ${have.size}, ${apply ? 'added' : 'would add'} ${todo.length}`);
  }
  await mongoose.disconnect();
})().catch(async (e) => {
  console.error('ERR', e?.message || e);
  try { await mongoose.disconnect(); } catch { /* closing */ }
  process.exit(1);
});
