/**
 * Quiz questions: find (and with --apply, repair) what makes a quiz show the wrong answer.
 *
 * WHY. "Remove duplicates" in the Question Bank used to call two questions the same when their
 * WORDING matched with punctuation stripped. Questions such as "What is the output of this code?"
 * over different programs, or "5 + 3" and "5 - 3", were merged: the quiz was pointed at the other
 * question and the extra was deleted, so the quiz showed another question's answer and old results
 * lost theirs. The rule is fixed (questionIdentity.questionFingerprint). This reports what the old
 * runs left behind, per tenant:
 *
 *   missing     quiz lists a question id that no longer exists          → --apply drops it from the quiz
 *   repeated    quiz lists the same question twice                       → --apply keeps the first
 *   lostAnswers past answers whose question was deleted                  → reported (nothing to restore)
 *   sameWording bank questions with the same wording but a different answer — the ones the old rule
 *               would merge. Not changed; listed so a trainer can check the quizzes that use them.
 *
 * IDEMPOTENT. DRY RUN unless --apply is passed.
 *
 *   npx ts-node src/scripts/checkQuizQuestions.ts [<tenantId>] [--apply]
 *   node dist/scripts/checkQuizQuestions.js [<tenantId>] [--apply]      # in the container
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import Quiz from '../models/Quiz';
import Question from '../models/Question';
import QuizSubmission from '../models/QuizSubmission';
import { questionFingerprint } from '../services/questionIdentity';

const oldKey = (s: string) => (s || '').toLowerCase().replace(/[^\w ]+/g, ' ').replace(/\s+/g, ' ').trim();

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) { console.error('MONGODB_URI not set'); process.exit(1); }
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const onlyTenant = args.find((a) => !a.startsWith('--')) || '';
  await mongoose.connect(uri);

  const tenantIds = onlyTenant ? [onlyTenant] : ((await Quiz.distinct('tenantId')) as string[]).map(String).filter(Boolean).sort();
  let totals = { quizzes: 0, missing: 0, repeated: 0, lostAnswers: 0, sameWording: 0, fixedQuizzes: 0 };

  for (const tenantId of tenantIds) {
    const quizzes: any[] = await Quiz.find({ tenantId }).select('title questionIds totalQuestions questionCount').lean();
    const allIds = [...new Set(quizzes.flatMap((q) => (q.questionIds || []).map(String)))].filter((id) => mongoose.isValidObjectId(id));
    const existing = new Set((await Question.find({ _id: { $in: allIds } }).select('_id').lean()).map((q: any) => String(q._id)));

    let missing = 0; let repeated = 0; let fixed = 0;
    const broken: string[] = [];
    for (const quiz of quizzes) {
      const ids: string[] = (quiz.questionIds || []).map(String);
      const seen = new Set<string>(); const keep: string[] = [];
      let m = 0; let r = 0;
      for (const id of ids) {
        if (!existing.has(id)) { m++; continue; }
        if (seen.has(id)) { r++; continue; }
        seen.add(id); keep.push(id);
      }
      if (m || r) {
        missing += m; repeated += r;
        if (broken.length < 10) broken.push(`   - "${String(quiz.title).slice(0, 60)}" (${quiz._id}): ${m} missing, ${r} repeated`);
        if (apply) {
          await Quiz.updateOne({ _id: quiz._id }, { $set: { questionIds: keep, totalQuestions: keep.length, questionCount: keep.length } });
          fixed++;
        }
      }
    }

    // Past answers whose question is gone.
    const quizIds = quizzes.map((q) => String(q._id));
    const answered = quizIds.length ? (await QuizSubmission.distinct('questionId', { quizId: { $in: quizIds } })).map(String) : [];
    const answeredValid = answered.filter((id) => mongoose.isValidObjectId(id));
    const answeredExisting = new Set((await Question.find({ _id: { $in: answeredValid } }).select('_id').lean()).map((q: any) => String(q._id)));
    const goneIds = answeredValid.filter((id) => !answeredExisting.has(id));
    const lostAnswers = goneIds.length ? await QuizSubmission.countDocuments({ quizId: { $in: quizIds }, questionId: { $in: goneIds } }) : 0;

    // Same wording, different question — what the old rule merged wrongly.
    const bank: any[] = await Question.find({ tenantId, quizId: { $exists: false } })
      .select('type question description options correctAnswers correctAnswerText testCases').lean();
    const byWording = new Map<string, Set<string>>();
    for (const q of bank) {
      const k = oldKey(q.question); if (!k) continue;
      const set = byWording.get(k) || new Set<string>(); set.add(questionFingerprint(q)); byWording.set(k, set);
    }
    const sameWording = [...byWording.values()].filter((s) => s.size > 1).length;

    if (missing || repeated || lostAnswers || sameWording) {
      console.log(`\n🏫 ${tenantId}: ${quizzes.length} quizzes`);
      console.log(`   missing question ids: ${missing} · repeated: ${repeated} · past answers with a deleted question: ${lostAnswers} · same wording, different answer: ${sameWording} groups`);
      broken.forEach((l) => console.log(l));
      if (apply && fixed) console.log(`   ✅ repaired ${fixed} quizzes`);
    }
    totals = {
      quizzes: totals.quizzes + quizzes.length, missing: totals.missing + missing, repeated: totals.repeated + repeated,
      lostAnswers: totals.lostAnswers + lostAnswers, sameWording: totals.sameWording + sameWording, fixedQuizzes: totals.fixedQuizzes + fixed,
    };
  }

  console.log(`\n${apply ? 'APPLIED' : 'DRY RUN'} — ${tenantIds.length} tenants, ${totals.quizzes} quizzes`);
  console.log(`missing ${totals.missing} · repeated ${totals.repeated} · lost answers ${totals.lostAnswers} · same-wording groups ${totals.sameWording}${apply ? ` · repaired quizzes ${totals.fixedQuizzes}` : ''}`);
  if (!apply && (totals.missing || totals.repeated)) console.log('Run again with --apply to drop missing and repeated question ids from those quizzes.');
  await mongoose.disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
