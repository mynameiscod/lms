import { correctOptionTexts, correctAnswerLabel, questionFingerprint } from '../services/questionIdentity';
import { resolveCorrectAnswerTexts } from '../services/quizService';

describe('correctOptionTexts', () => {
  it('reads isCorrect flags first', () => {
    expect(correctOptionTexts({ options: [{ text: 'A' }, { text: 'B', isCorrect: true }], correctAnswers: ['0'] })).toEqual(['B']);
  });

  it('reads an answer that IS an option text as that text, even when it is a number', () => {
    // Options 1..4, answer "2": the old reader took "2" as an index and showed "3".
    const q = { options: ['1', '2', '3', '4'], correctAnswers: ['2'] };
    expect(correctOptionTexts(q)).toEqual(['2']);
    expect(resolveCorrectAnswerTexts(q)).toEqual(['2']);
    expect(correctAnswerLabel(q)).toBe('2');
  });

  it('still reads a plain index when it matches no option text', () => {
    expect(correctOptionTexts({ options: ['Red', 'Green', 'Blue'], correctAnswers: ['1'] })).toEqual(['Green']);
  });

  it('falls back to the written answer for short answers', () => {
    expect(correctAnswerLabel({ type: 'short_answer', correctAnswerText: 'polymorphism' })).toBe('polymorphism');
  });
});

describe('questionFingerprint', () => {
  const base = { type: 'mcq_single', question: 'What is the output of this code?', options: [{ text: '8', isCorrect: true }, { text: '2' }] };

  it('treats exact copies as the same, ignoring spacing, case and option order', () => {
    const copy = { ...base, question: 'what is the  output of this code?', options: [{ text: '2' }, { text: '8', isCorrect: true }] };
    expect(questionFingerprint(copy)).toBe(questionFingerprint(base));
  });

  it('keeps apart questions with the same wording but different code', () => {
    expect(questionFingerprint({ ...base, description: 'print(5 + 3)' })).not.toBe(questionFingerprint({ ...base, description: 'print(5 - 3)' }));
  });

  it('keeps apart questions with the same wording but a different answer', () => {
    const other = { ...base, options: [{ text: '8' }, { text: '2', isCorrect: true }] };
    expect(questionFingerprint(other)).not.toBe(questionFingerprint(base));
  });

  it('keeps apart wording that differs only in symbols', () => {
    expect(questionFingerprint({ ...base, question: 'What is 5 + 3?' })).not.toBe(questionFingerprint({ ...base, question: 'What is 5 - 3?' }));
  });
});
