import mongoose from 'mongoose';
import dotenv from 'dotenv';
import ThinkingProblem from '../models/ThinkingProblem';
import ThinkingQuestion from '../models/ThinkingQuestion';
import ScheduledChallenge from '../models/ScheduledChallenge';
import { LabTrack, LabTrackItem } from '../models/LabTrack';
import { cleanQuestion, createQuestion } from '../services/thinkingBankService';
import { publishProblems } from '../data/thinkingBankPolicy';

/**
 * One Thinking Lab bank (2026-11-30): move every institute's own Thinking Lab problems into the shared bank.
 *
 *   node dist/scripts/retireInstituteThinkingProblems.js           report, writes nothing
 *   node dist/scripts/retireInstituteThinkingProblems.js --apply   copy, and move lab-track days onto the copies
 *
 * Each ThinkingProblem not already in the bank (by migratedFrom, or the same title and statement as a bank
 * question) is copied in as a `coding` question — published if it was live and complete, else a draft to finish.
 * Lab-track days that named an old problem are switched to its bank copy, so tracks keep working and the
 * question can be edited in one place. The old rows are NOT deleted: students' past challenges point at them.
 * Admin-scheduled days (the retired per-day schedule) still in the future are only reported.
 */

dotenv.config();

const DIFFICULTY: Record<string, string> = { easy: 'easy', medium: 'medium', hard: 'hard', expert: 'hard', interview: 'hard' };
const norm = (s: any) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const key = (title: any, statement: any) => `${norm(title)}|${norm(statement).slice(0, 300)}`;

(async () => {
  const apply = process.argv.includes('--apply');
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || '');
  console.log(`\nRETIRE INSTITUTE THINKING LAB PROBLEMS INTO THE SHARED BANK\n${apply ? 'APPLYING' : 'DRY RUN — pass --apply to write'}\n`);

  const rows: any[] = await ThinkingProblem.find({}).sort({ order: 1, createdAt: 1 }).lean();
  const bank: any[] = await ThinkingQuestion.find({}).select('_id title statement migratedFrom').lean();
  const byOld = new Map<string, string>();
  const byKey = new Map<string, string>();
  for (const q of bank) {
    if (q.migratedFrom) byOld.set(String(q.migratedFrom), String(q._id));
    byKey.set(key(q.title, q.statement), String(q._id));
  }

  let copied = 0, already = 0, same = 0, asDraft = 0;
  for (const p of rows) {
    const id = String(p._id);
    if (byOld.has(id)) { already++; continue; }
    const statement = [p.statement, p.constraints ? `\nConstraints:\n${p.constraints}` : ''].join('');
    const k = key(p.title, statement);
    const twin = byKey.get(k) || byKey.get(key(p.title, p.statement));
    if (twin) { byOld.set(id, twin); same++; continue; }
    const data = cleanQuestion({
      type: 'coding', subCategory: p.category, difficulty: DIFFICULTY[p.difficulty] || 'medium',
      title: p.title, statement, hints: p.hints, estimatedMinutes: p.estimatedMinutes, language: p.language || 'python',
      starterCode: p.starterCode, examples: p.examples, testCases: p.testCases, referenceSolution: p.referenceSolution,
      topics: p.tags, order: p.order, explanation: p.notes,
    });
    const ready = p.active !== false && publishProblems(data).length === 0;
    if (!ready) asDraft++;
    copied++;
    if (!apply) { byKey.set(k, `new:${id}`); continue; }
    const doc: any = await createQuestion({
      ...data, status: ready ? 'PUBLISHED' : 'DRAFT', source: 'migrated', migratedFrom: id,
      timesServed: p.timesAssigned || 0, timesSolved: p.timesSolved || 0, ...(ready ? { approvedAt: new Date() } : {}),
    });
    byOld.set(id, String(doc._id));
    byKey.set(k, String(doc._id));
  }

  // Lab-track days on Thinking Lab tracks that still name an old problem.
  const thinkingTracks = await LabTrack.find({ lab: 'thinking' }).distinct('_id');
  const items: any[] = await LabTrackItem.find({ trackId: { $in: thinkingTracks }, contentKind: { $ne: 'question' } }).lean();
  let moved = 0, unknown = 0;
  for (const it of items) {
    const to = byOld.get(String(it.contentId));
    if (!to || to.startsWith('new:')) { if (!to) unknown++; else moved++; continue; }
    moved++;
    if (apply) await LabTrackItem.updateOne({ _id: it._id }, { $set: { contentId: new mongoose.Types.ObjectId(to), contentKind: 'question' } });
  }

  const todayIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const futureScheduled = await ScheduledChallenge.countDocuments({ date: { $gte: todayIst } });

  console.log(`  institute problems found:        ${rows.length}`);
  console.log(`  already in the bank:             ${already}`);
  console.log(`  same as a bank question:         ${same}`);
  console.log(`  ${apply ? 'COPIED' : 'WOULD COPY'}:                     ${copied}${asDraft ? ` (${asDraft} as drafts to finish)` : ''}`);
  console.log(`  lab-track days ${apply ? 'moved' : 'to move'} to the bank: ${moved}${unknown ? ` (${unknown} name a problem that no longer exists)` : ''}`);
  console.log(`  admin-scheduled days from today: ${futureScheduled}${futureScheduled ? ' — these still run; plan those days with Daily Lab Tracks instead' : ''}`);
  await mongoose.disconnect();
})().catch(async (e) => {
  console.error('ERR', e?.message || e);
  try { await mongoose.disconnect(); } catch { /* closing */ }
  process.exit(1);
});
