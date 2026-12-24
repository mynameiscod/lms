/**
 * Lead priority (2026-12-07): one fixed decision instead of points. Pure — no database.
 *
 *   Passout year       Degree                                   Course asked about        Priority
 *   2026 / 2027        B.Tech / B.E / M.Tech in a computer        one we offer, or none     Hot
 *                      branch (or no branch given); MCA, BCA,     one we don't offer        Warm
 *                      B.Sc Computers
 *   2025               same                                       any                       Warm
 *   2025 / 2026 / 2027 B.Tech / B.E / M.Tech in ECE, EEE, Mech,    any                       Warm
 *   (or not known)     Civil; B.Com
 *   anything else      anything else                              any                       Cold
 *
 * Missing information (no year, or no degree yet — typical of website and WhatsApp leads) is Warm,
 * unless what IS known already rules the lead out (e.g. passed out in 2021 → Cold). When the bot or a
 * counsellor fills the rest in, the lead is decided again.
 *
 * The years are settings (they move every year); the degree and branch words are fixed here and
 * tolerant of how forms spell them: "B.Tech", "btech", "engineering(b._tech_/_b.e)", "CSE (AI&ML)".
 */

export type Priority = 'hot' | 'warm' | 'cold';

export interface PriorityRuleSettings {
  hotYears: number[];
  warmYears: number[];
  /** Extra names that mean one of our courses (on top of the published website courses). */
  courseNames: string[];
}

export const DEFAULT_PRIORITY_RULES: PriorityRuleSettings = {
  hotYears: [2026, 2027],
  warmYears: [2025],
  courseNames: [
    'java', 'java full stack', 'python', 'python full stack', 'full stack', 'fullstack', 'mern', 'web development',
    'data science', 'data analytics', 'data analyst', 'analytics', 'generative ai', 'genai', 'gen ai',
    'fde', 'forward deployed', 'ai engineer',
  ],
};

export interface PriorityFacts {
  year: number | null;
  degree: string | null;          // 'B.Tech / B.E', 'M.Tech', 'MCA', 'BCA', 'B.Sc Computers', or what the form said
  branch: string | null;          // 'Computer', 'Non-computer', null = not given
  course: string | null;          // the course text the lead gave (first one)
  courseOffered: boolean | null;  // null = no course mentioned
}

export interface PriorityDecision { priority: Priority; reason: string; facts: PriorityFacts }

/* ── Reading the lead ──────────────────────────────────────────────────────── */
const words = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
const entriesOf = (cf: any): [string, string][] => {
  if (!cf) return [];
  const obj = cf instanceof Map ? Object.fromEntries(cf) : cf;
  return Object.entries(obj).filter(([, v]) => typeof v === 'string' || typeof v === 'number').map(([k, v]) => [k, String(v)]);
};

const YEAR_KEY = /pass\s*_?out|passed\s*_?out|graduat|year_?of_?pass|passing_?year|yop|batch/i;
/** The passout year from any form answer named like one ("🎓_passout_year", "passoutYear", "Year of passing"). */
export function yearOf(customFields: any): number | null {
  for (const [k, v] of entriesOf(customFields)) {
    if (!YEAR_KEY.test(k)) continue;
    const m = v.match(/(?:19|20)\d\d/);
    if (m) return Number(m[0]);
  }
  return null;
}

const DEGREE_KEY = /qualif|degree|educat|graduat|branch|stream|speciali|stud(y|ying)|course_?completed|background|discipline/i;
const COURSE_KEY = /course|program|interest|looking_?for|want_?to_?learn|training/i;

/** The degree / branch text: every answer under a qualification-like question (not a year-only answer). */
export function degreeText(customFields: any): string {
  return entriesOf(customFields)
    .filter(([k, v]) => DEGREE_KEY.test(k) && !/^\s*(?:19|20)\d\d\s*$/.test(v) && !COURSE_KEY.test(k.replace(/course_?completed/i, '')))
    .map(([, v]) => v).join(' | ');
}

const COMPUTER = [' cse ', ' cs ', ' it ', ' computer', 'information technology', ' software', ' ai ', ' aiml ', ' ai ml ', ' ai ds ',
  'artificial intelligence', 'machine learning', ' ml ', 'data science', ' ds ', ' cyber', ' csd ', ' csm ', ' csit ', ' iot '];
const NON_COMPUTER = [' ece ', ' eee ', ' mech', ' civil', ' chemical', ' electrical', ' electronics', ' aero', ' biotech', ' bio tech',
  ' agri', ' mining', ' metallurg', ' instrumentation', ' eie ', ' auto', ' marine', ' textile', ' petroleum'];
const OTHER_DEGREES = [' ba ', ' bba ', ' mba ', ' mcom ', ' diploma', ' polytechnic', ' intermediate', ' inter ',
  ' 12th', ' 10th', ' ssc ', ' pharm', ' mbbs', ' bds ', ' nursing', ' llb ', ' bed ', ' b ed ', ' ma ', ' msc ', ' m sc ', ' b a ', ' bachelor of arts', ' commerce'];

/** Degree + branch, as hot / not / unknown. */
/** Not computer, but still Warm (2026-12-07, the user's call): these engineering branches, and B.Com. */
const WARM_BRANCHES = [' ece ', ' eee ', ' mech', ' civil', ' electrical', ' electronics'];

export function readDegree(text: string): { status: 'pass' | 'warm' | 'fail' | 'unknown'; degree: string | null; branch: string | null } {
  if (!text.trim()) return { status: 'unknown', degree: null, branch: null };
  const w = words(text); const c = compact(text);
  // The landing pages' own answers (2026-12-10): "Non-engineering" would otherwise read as
  // engineering, and "other engineering branch" as a B.Tech with no branch given (which counts).
  if (w.includes(' non engineering')) return { status: 'fail', degree: 'Non-engineering', branch: 'Non-computer' };
  if (w.includes(' other engineering')) return { status: 'fail', degree: 'B.Tech / B.E', branch: 'Non-computer' };
  const has = (list: string[]) => list.some((x) => w.includes(x));
  const computer = has(COMPUTER);
  const nonComputer = has(NON_COMPUTER);
  const branch = computer ? 'Computer' : nonComputer ? 'Non-computer' : null;

  if (w.includes(' mca ') || c.includes('mastersofcomputerapplication') || c.includes('masterofcomputerapplication')) return { status: 'pass', degree: 'MCA', branch: 'Computer' };
  if (w.includes(' bca ') || c.includes('bachelorofcomputerapplication')) return { status: 'pass', degree: 'BCA', branch: 'Computer' };
  const bsc = w.includes(' bsc ') || w.includes(' b sc ') || c.includes('bachelorofscience');
  if (bsc) {
    if (computer || /\b(mpcs|mecs|mscs|mstcs|mccs)\b/.test(w)) return { status: 'pass', degree: 'B.Sc Computers', branch: 'Computer' };
    // A B.Sc in a named other subject is out; a plain "B.Sc" (the subject not given yet) is not known.
    if (/\b(mpc|bzc|mbz|mpe|cbz|maths?|mathematics|physics|chemistry|botany|zoology|biology|biotech|agri\w*|nursing|statistics|microbiology|home science)\b/.test(w)) {
      return { status: 'fail', degree: 'B.Sc', branch: 'Non-computer' };
    }
    return { status: 'unknown', degree: 'B.Sc', branch: null };
  }

  const mtech = c.includes('mtech') || w.includes(' m e ') || c.includes('masteroftechnology') || c.includes('masterofengineering');
  const btech = c.includes('btech') || w.includes(' be ') || w.includes(' b e ') || c.includes('bacheloroftechnology')
    || c.includes('bachelorofengineering') || w.includes(' engineering') || w.includes(' b tech');
  if (mtech || btech) {
    const degree = mtech ? 'M.Tech' : 'B.Tech / B.E';
    // A computer branch, or no branch given → counts. ECE / EEE / Mech / Civil → Warm. Other branches → out.
    if (computer || !nonComputer) return { status: 'pass', degree, branch };
    if (has(WARM_BRANCHES)) return { status: 'warm', degree, branch };
    return { status: 'fail', degree, branch };
  }
  if (w.includes(' bcom ') || w.includes(' b com ') || c.includes('bachelorofcommerce')) return { status: 'warm', degree: 'B.Com', branch: null };
  if (has(OTHER_DEGREES)) return { status: 'fail', degree: text.trim().slice(0, 60), branch };
  // Words we cannot place ("graduate", "degree", "pursuing"): treat as not known yet.
  return { status: 'unknown', degree: null, branch };
}

/** The course the lead asked about, from courseInterest and course-like form answers. */
function courseTexts(lead: any): string[] {
  const out: string[] = [];
  for (const c of Array.isArray(lead?.courseInterest) ? lead.courseInterest : []) if (c && String(c).trim()) out.push(String(c));
  for (const [k, v] of entriesOf(lead?.customFields)) if (COURSE_KEY.test(k) && !DEGREE_KEY.test(k) && v.trim()) out.push(v);
  return out;
}

export function courseOffered(text: string, offeredNames: string[]): boolean {
  const w = words(text); const c = compact(text);
  return offeredNames.some((n) => {
    const nw = words(n).trim(); const nc = compact(n);
    if (!nc) return false;
    return nc.length <= 3 ? w.includes(` ${nw} `) : (w.includes(` ${nw} `) || c.includes(nc));
  });
}

/* ── The decision ──────────────────────────────────────────────────────────── */
export function decidePriority(lead: any, s: PriorityRuleSettings, offeredNames: string[]): PriorityDecision {
  const year = yearOf(lead?.customFields);
  const deg = readDegree(degreeText(lead?.customFields));
  const courses = courseTexts(lead);
  const offered = courses.length ? courses.some((t) => courseOffered(t, offeredNames)) : null;
  const facts: PriorityFacts = { year, degree: deg.degree, branch: deg.branch, course: courses[0]?.slice(0, 80) || null, courseOffered: offered };

  const yearStatus = year == null ? 'unknown' : s.hotYears.includes(year) ? 'hot' : s.warmYears.includes(year) ? 'warm' : 'fail';
  const parts: string[] = [
    year == null ? 'passout year not known' : `passed out ${year}`,
    deg.status === 'unknown' ? (deg.degree ? `${deg.degree} (subject not known)` : 'degree not known') : `${deg.degree}${deg.branch && deg.degree !== 'MCA' && deg.degree !== 'BCA' && deg.degree !== 'B.Sc Computers' ? ` (${deg.branch.toLowerCase()})` : ''}`,
    offered == null ? 'no course mentioned' : offered ? `asked about ${facts.course} (we offer it)` : `asked about ${facts.course} (not one of our courses)`,
  ];
  const because = (why: string) => `${why} — ${parts.join(' · ')}`;

  if (yearStatus === 'fail') return { priority: 'cold', reason: because(`Passout year ${year} is outside ${[...s.hotYears, ...s.warmYears].sort().join(', ')}`), facts };
  if (deg.status === 'fail') return { priority: 'cold', reason: because('Degree is not a computer degree, ECE / EEE / Mech / Civil or B.Com'), facts };
  if (deg.status === 'warm') return { priority: 'warm', reason: because('ECE / EEE / Mech / Civil or B.Com'), facts };
  if (yearStatus === 'unknown' || deg.status === 'unknown') return { priority: 'warm', reason: because('Details missing'), facts };
  if (yearStatus === 'warm') return { priority: 'warm', reason: because(`Passed out ${year}`), facts };
  if (offered === false) return { priority: 'warm', reason: because('Course we do not offer'), facts };
  return { priority: 'hot', reason: because('Recent passout with the right degree'), facts };
}

/** Stored on the lead so "sort by priority" still works: hot 3, warm 2, cold 1. */
export const RANK: Record<Priority, number> = { hot: 3, warm: 2, cold: 1 };
