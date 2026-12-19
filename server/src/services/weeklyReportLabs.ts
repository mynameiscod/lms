/**
 * The two daily labs in the weekly report (2026-11-26): what the student was expected to do in the
 * AI Communication Lab and the Thinking Lab that week, what they actually did, and how well.
 *
 * "Expected" days, first that applies:
 *   1. the days an admin SCHEDULED a lab challenge for the student's lab batch that week;
 *   2. otherwise, when the institute runs the Daily Practice Pass, every counted working day on
 *      which the pass asks for that lab;
 *   3. otherwise none — what the student did is shown as practice and never marked missed.
 */
import CommunicationSchedule from '../models/CommunicationSchedule';
import CommunicationAttempt from '../models/CommunicationAttempt';
import ScheduledChallenge from '../models/ScheduledChallenge';
import DailyChallenge from '../models/DailyChallenge';
import { givenInRange } from './labStudentTaskService';

export type ExpectedSource = 'scheduled' | 'practice' | 'none';

export interface LabDay { date: string; weekday: string; expected: boolean; done: boolean }

interface LabCommon {
  source: ExpectedSource;
  days: LabDay[];
  expectedDays: number;
  /** Expected days that were done. */
  doneDays: number;
  missedDays: number;
  /** Days with any activity at all, expected or not. */
  activeDays: number;
  /** Questions staff gave this student in the period (2026-12-19): given, done, missed. */
  given?: { total: number; done: number; missed: number };
}

export interface CommunicationWeek extends LabCommon {
  recordings: number;
  avgScore: number | null;
  lastWeekAvg: number | null;
  skills: { label: string; score: number }[];
  wordsPerMinute: number | null;
  fillersPerRecording: number | null;
  strength: string;
  improve: string;
  focus: string;
  /** Each scored recording's day and score — the period report's trend. */
  scores: { date: string; score: number }[];
  /** First recordings vs last recordings of the period (needs 2+ evaluated). */
  skillsChange: { label: string; from: number; to: number }[];
}

export interface ThinkingWeek extends LabCommon {
  attempted: number;
  solved: number;
  avgScore: number | null;
  difficulty: { easy: number; medium: number; hard: number };
  hintsUsed: number;
  strength: string;
  weakness: string;
  scores: { date: string; score: number }[];
}

/** Practice-pass days as the weekly report already holds them. */
export interface PracticeDayLite { date: string; excused: string | null; required: Record<string, number> }

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const weekdayOf = (ymd: string) => WEEKDAYS[new Date(`${ymd}T00:00:00Z`).getUTCDay()];
const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
const clip = (s: unknown, n = 160) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

/** The 7 'YYYY-MM-DD' dates of the week, Monday first. */
export function weekDates(startYmd: string): string[] {
  return rangeDates(startYmd, 7);
}

/** `count` consecutive 'YYYY-MM-DD' dates from startYmd. */
export function rangeDates(startYmd: string, count: number): string[] {
  const out: string[] = [];
  const base = new Date(`${startYmd}T00:00:00Z`);
  for (let i = 0; i < count; i++) {
    const d = new Date(base); d.setUTCDate(d.getUTCDate() + i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

function expectedFor(
  scheduled: Set<string>, practice: PracticeDayLite[] | null, key: 'communication' | 'thinking_lab',
): { source: ExpectedSource; dates: Set<string> } {
  if (scheduled.size) return { source: 'scheduled', dates: scheduled };
  if (practice) {
    const dates = new Set(practice.filter((d) => !d.excused && (d.required?.[key] || 0) > 0).map((d) => d.date));
    if (dates.size) return { source: 'practice', dates };
  }
  return { source: 'none', dates: new Set() };
}

/** A day with a task given to the student is a day the lab was expected, whatever else the batch had. */
function withGiven(e: { source: ExpectedSource; dates: Set<string> }, given: { dates: string[] }) {
  if (!given.dates.length) return e;
  return { source: e.source === 'none' ? 'scheduled' as ExpectedSource : e.source, dates: new Set([...e.dates, ...given.dates]) };
}
const givenView = (g: { total: number; done: number; missed: number }) => (g.total ? { total: g.total, done: g.done, missed: g.missed } : undefined);

function tally(dates: string[], expected: Set<string>, doneDates: Set<string>): Omit<LabCommon, 'source'> {
  const days = dates.map((date) => ({ date, weekday: weekdayOf(date), expected: expected.has(date), done: doneDates.has(date) }));
  const expectedDays = days.filter((d) => d.expected).length;
  const doneDays = days.filter((d) => d.expected && d.done).length;
  return { days, expectedDays, doneDays, missedDays: expectedDays - doneDays, activeDays: days.filter((d) => d.done).length };
}

/** The most common non-empty value, newest first on ties. */
function mostCommon(values: string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) || 0) + 1);
  let best = ''; let n = 0;
  for (const [v, c] of counts) if (c > n) { best = v; n = c; }
  return best;
}

const commScore = (a: any): number | null => {
  if (typeof a.overriddenScore === 'number') return a.overriddenScore;
  const s = a.evaluation?.overallScore;
  return typeof s === 'number' ? s : null;
};

export async function communicationWeek(
  tenantId: string, studentId: string, labBatchId: any, dates: string[], practice: PracticeDayLite[] | null,
): Promise<CommunicationWeek> {
  const first = dates[0], last = dates[dates.length - 1];
  // The window just before, of the same length ("last week" for a weekly report).
  const prev = rangeDates(new Date(Date.parse(`${first}T00:00:00Z`) - dates.length * 86_400_000).toISOString().slice(0, 10), dates.length);
  const [sched, attempts, prevAttempts, given] = await Promise.all([
    labBatchId ? CommunicationSchedule.find({ tenantId, batchId: labBatchId, date: { $gte: first, $lte: last } }).select('date').lean() : [],
    CommunicationAttempt.find({ tenantId, studentId, status: 'completed', practiceDate: { $gte: first, $lte: last } })
      .select('practiceDate evaluation overriddenScore wordsPerMinute createdAt').sort({ createdAt: -1 }).lean(),
    CommunicationAttempt.find({ tenantId, studentId, status: 'completed', practiceDate: { $gte: prev[0], $lte: prev[prev.length - 1] } })
      .select('evaluation overriddenScore').lean(),
    givenInRange(tenantId, studentId, 'communication', first, last),
  ]);

  const { source, dates: expected } = withGiven(expectedFor(new Set((sched as any[]).map((s) => s.date)), practice, 'communication'), given);
  const doneDates = new Set((attempts as any[]).map((a) => a.practiceDate));
  const evaluated = (attempts as any[]).filter((a) => a.evaluation);
  const skill = (label: string, k: string) => {
    const v = avg(evaluated.map((a) => a.evaluation?.[k]).filter((x: any) => typeof x === 'number'));
    return v === null ? null : { label, score: v };
  };
  const wpm = (attempts as any[]).map((a) => a.evaluation?.speakingSpeed?.wordsPerMinute ?? a.wordsPerMinute).filter((x: any) => typeof x === 'number' && x > 0);
  const fillers = evaluated.map((a) => a.evaluation?.fillerWords?.total).filter((x: any) => typeof x === 'number');
  // Oldest first, for the trend and the start-vs-end comparison.
  const chrono = [...evaluated].sort((a, b) => String(a.practiceDate).localeCompare(String(b.practiceDate)) || +new Date(a.createdAt) - +new Date(b.createdAt));
  const SKILLS: [string, string][] = [['Overall', 'overallScore'], ['Clarity', 'clarityScore'], ['Fluency', 'fluencyScore'], ['Grammar', 'grammarScore'], ['Confidence', 'confidenceScore']];
  const n = Math.min(3, Math.floor(chrono.length / 2));
  const skillsChange = n >= 1 ? SKILLS.map(([label, k]) => {
    const pick = (xs: any[]) => avg(xs.map((a) => a.evaluation?.[k]).filter((x: any) => typeof x === 'number'));
    const from = pick(chrono.slice(0, n)), to = pick(chrono.slice(-n));
    return from === null || to === null ? null : { label, from, to };
  }).filter((x): x is { label: string; from: number; to: number } => !!x) : [];

  return {
    source,
    ...tally(dates, expected, doneDates),
    given: givenView(given),
    recordings: attempts.length,
    avgScore: avg((attempts as any[]).map(commScore).filter((x): x is number => x !== null)),
    lastWeekAvg: avg((prevAttempts as any[]).map(commScore).filter((x): x is number => x !== null)),
    skills: [skill('Clarity', 'clarityScore'), skill('Fluency', 'fluencyScore'), skill('Grammar', 'grammarScore'), skill('Confidence', 'confidenceScore')]
      .filter((x): x is { label: string; score: number } => !!x),
    wordsPerMinute: avg(wpm),
    fillersPerRecording: fillers.length ? Math.round((fillers.reduce((s: number, x: number) => s + x, 0) / fillers.length) * 10) / 10 : null,
    strength: clip(mostCommon(evaluated.map((a) => a.evaluation?.strengths?.[0] || ''))),
    improve: clip(mostCommon(evaluated.map((a) => a.evaluation?.areasToImprove?.[0] || ''))),
    focus: clip(evaluated.find((a) => a.evaluation?.nextPracticeFocus)?.evaluation?.nextPracticeFocus || '', 200),
    scores: (attempts as any[]).map((a) => ({ date: a.practiceDate, score: commScore(a) }))
      .filter((x): x is { date: string; score: number } => x.score !== null)
      .sort((a, b) => a.date.localeCompare(b.date)),
    skillsChange,
  };
}

const DONE_THINKING = (c: any) => c.passed || c.status === 'solved' || c.status === 'submitted';

export async function thinkingWeek(
  tenantId: string, studentId: string, labBatchId: any, dates: string[], practice: PracticeDayLite[] | null,
): Promise<ThinkingWeek> {
  const first = dates[0], last = dates[dates.length - 1];
  const [sched, challenges, given] = await Promise.all([
    labBatchId ? ScheduledChallenge.find({ tenantId, batchId: labBatchId, date: { $gte: first, $lte: last } }).select('date').lean() : [],
    DailyChallenge.find({ tenantId, studentId, date: { $gte: first, $lte: last } })
      .select('date status passed score difficulty hintsUsed aiFeedback updatedAt').sort({ updatedAt: -1 }).lean(),
    givenInRange(tenantId, studentId, 'thinking', first, last),
  ]);

  const { source, dates: expected } = withGiven(expectedFor(new Set((sched as any[]).map((s) => s.date)), practice, 'thinking_lab'), given);
  const done = (challenges as any[]).filter(DONE_THINKING);
  const difficulty = { easy: 0, medium: 0, hard: 0 };
  for (const c of done) {
    const k = String(c.difficulty || 'easy').toLowerCase() as keyof typeof difficulty;
    if (k in difficulty) difficulty[k]++;
  }
  const withFeedback = done.filter((c) => c.aiFeedback);

  return {
    source,
    ...tally(dates, expected, new Set(done.map((c) => c.date))),
    given: givenView(given),
    attempted: done.length,
    solved: done.filter((c) => c.passed || c.status === 'solved').length,
    avgScore: avg(done.map((c) => c.score).filter((x: any) => typeof x === 'number')),
    difficulty,
    hintsUsed: (challenges as any[]).reduce((s, c) => s + (c.hintsUsed || 0), 0),
    strength: clip(mostCommon(withFeedback.map((c) => c.aiFeedback?.strengths?.[0] || ''))),
    weakness: clip(mostCommon(withFeedback.map((c) => c.aiFeedback?.weaknesses?.[0] || ''))),
    scores: done.filter((c) => typeof c.score === 'number').map((c) => ({ date: c.date, score: c.score }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

/**
 * A lab's part of the overall score, or null when nothing was expected (left out of the score).
 * Completion × quality: every expected day skipped counts as 0; quality is the AI score when there
 * is one, otherwise doing it is what counts.
 */
export function labScore(w: LabCommon & { avgScore: number | null }): number | null {
  if (!w.expectedDays) return null;
  const completion = w.doneDays / w.expectedDays;
  return Math.round(completion * (w.avgScore ?? 100));
}
