/**
 * Two small rules every reader of a Question Bank question must share.
 *
 * 1. WHICH OPTION IS CORRECT. A question records it as `isCorrect` flags on its options, and/or
 *    as `correctAnswers` — option TEXT from the editor and the CSV import, an option INDEX from
 *    some older paths. The flags win. Without flags, an entry that IS an option's text is that
 *    option, and only otherwise is a number read as an index. Reading "2" as an index first showed
 *    the wrong answer for every question whose options are numbers (options 1, 2, 3, 4 with the
 *    answer "2" came back as "3").
 *
 * 2. WHEN TWO QUESTIONS ARE THE SAME. Only when everything a student sees and is marked on is the
 *    same: the wording, the code under it, the type, the options and the answer. "Remove
 *    duplicates" used to compare the wording alone, with punctuation stripped, so "What is the
 *    output of this code?" over two different programs — or "5 + 3" and "5 - 3" — were merged,
 *    and a quiz then showed one question's answer under the other.
 */

const optText = (o: any): string => (typeof o === 'string' ? o : String(o?.text ?? '')).trim();

/** The correct option texts of a question (or its written answer), in option order. */
export function correctOptionTexts(q: any): string[] {
  const opts: any[] = Array.isArray(q?.options) ? q.options : [];
  const flagged = opts.filter((o) => o && typeof o === 'object' && o.isCorrect).map(optText).filter(Boolean);
  if (flagged.length) return flagged;
  const texts = opts.map(optText);
  const out: string[] = [];
  for (const raw of Array.isArray(q?.correctAnswers) ? q.correctAnswers : []) {
    if (raw === null || raw === undefined || String(raw).trim() === '') continue;
    const a = String(raw).trim();
    if (texts.includes(a)) { out.push(a); continue; }
    if (/^\d+$/.test(a) && Number(a) < texts.length && texts[Number(a)]) { out.push(texts[Number(a)]); continue; }
    out.push(a);
  }
  return [...new Set(out)];
}

/** What the review screens print as "Correct answer". */
export function correctAnswerLabel(q: any): string {
  const texts = correctOptionTexts(q);
  if (texts.length) return texts.join(', ');
  return String(q?.correctAnswerText || '').trim();
}

const norm = (s: any) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Equal for two questions only when a student could not tell them apart, nor be marked differently. */
export function questionFingerprint(q: any): string {
  const opts = (Array.isArray(q?.options) ? q.options : []).map((o: any) => norm(optText(o))).filter(Boolean).sort();
  const correct = correctOptionTexts(q).map(norm).sort();
  const tests = (Array.isArray(q?.testCases) ? q.testCases : []).map((t: any) => `${norm(t?.input)}=>${norm(t?.expectedOutput)}`).sort();
  return JSON.stringify([
    norm(q?.type), norm(q?.question), norm(q?.description), opts, correct, norm(q?.correctAnswerText), tests,
  ]);
}
