/**
 * Website course codes → the course name a lead is filed under.
 *
 * WHY (2026-12-11). The website sent `generative_ai` for three different courses: Artificial
 * Intelligence (/courses/ai-ml), Generative AI Developer (/generative-ai-course) and the new
 * Agentic AI (/agentic-ai-course). Leads stored the raw code, so the CRM, its reports and the
 * campaign numbers mixed all three. The website is moving to one code per course:
 *
 *   artificial_intelligence   → Artificial Intelligence   (the platform's own key is generative_ai)
 *   generative_ai_developer   → Generative AI Developer
 *   agentic_ai                → Agentic AI
 *
 * A lead stores the course NAME, not the code. The WhatsApp admission bot already stores names,
 * and every course rule in the CRM (assignment, priority, Outpero, resources) matches on text,
 * so a name keeps them all working without a lookup.
 *
 * `generative_ai` keeps working while the website switches. It is ambiguous, so the page the
 * enquiry came from decides first (every website course has its own page), then the lead's
 * message; with neither it means what the platform key has always meant: Artificial Intelligence.
 */
import { WebsiteCourse } from '../models/WebsiteBatch';
import { prettyCourse } from '../utils/leadCourse';

/** Codes the website may send that mean another platform course key. */
export const COURSE_CODE_ALIASES: Record<string, string> = {
  artificial_intelligence: 'generative_ai',
};

/** The old code the website sent for all three AI courses. */
export const LEGACY_AI_CODE = 'generative_ai';

/** The AI courses the old code could have meant. Only these can be picked for it. */
const AI_FAMILY = ['generative_ai', 'generative_ai_developer', 'agentic_ai'];

/** Names used when the institute has no website course for the key (or one without a title). */
const BUILT_IN_NAMES: Record<string, string> = {
  generative_ai: 'Artificial Intelligence',
  generative_ai_developer: 'Generative AI Developer',
  agentic_ai: 'Agentic AI',
};

/** The built-in name for a key, if there is one. Lead priority counts it as an offered course. */
export const builtInCourseName = (key: string): string | undefined => BUILT_IN_NAMES[String(key || '').toLowerCase()];

/** Page paths of the AI courses, for when a course has no page URL set on the platform. */
const PAGE_HINTS: [RegExp, string][] = [
  [/agentic/i, 'agentic_ai'],
  [/generative-ai-(course|developer)|gen-?ai-developer/i, 'generative_ai_developer'],
  [/\bai-ml\b|artificial-intelligence/i, 'generative_ai'],
];

/** What a lead's message says, in the same order: the most specific course first. */
const MESSAGE_HINTS: [RegExp, string][] = [
  [/agentic/i, 'agentic_ai'],
  [/gen(erative)?\s*-?\s*ai\s+developer/i, 'generative_ai_developer'],
  [/artificial\s+intelligence|\bai\s*[-/&]?\s*ml\b/i, 'generative_ai'],
];

interface CourseRow { key: string; name: string; title: string; page: string }

const CACHE_MS = 60_000;
const cache = new Map<string, { at: number; rows: CourseRow[] }>();

/** Forget an institute's course list (tests, and after a course is renamed). */
export function forgetCourseNames(tenantId?: string) {
  if (tenantId) cache.delete(String(tenantId)); else cache.clear();
}

async function courseRows(tenantId: string): Promise<CourseRow[]> {
  const hit = cache.get(String(tenantId));
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.rows;
  const docs: any[] = await WebsiteCourse.find({ tenantId: String(tenantId) })
    .select('key name site.title site.pageUrl').lean();
  const rows = docs.map((d) => ({
    key: String(d.key), name: String(d.name || ''), title: String(d.site?.title || ''), page: pathOf(d.site?.pageUrl),
  }));
  cache.set(String(tenantId), { at: Date.now(), rows });
  return rows;
}

/** "/agentic-ai-course" from a full URL, a path, or nothing. Lowercase, no trailing slash. */
export function pathOf(url?: string): string {
  const s = String(url || '').trim();
  if (!s) return '';
  let p = s;
  try { p = new URL(s, 'https://x.invalid').pathname; } catch { /* keep as typed */ }
  return p.toLowerCase().replace(/\/+$/, '') || '/';
}

/** Something the website sends as a code (`agentic_ai`), as opposed to a name someone typed. */
const isCode = (s: string) => /^[a-z0-9_]{2,40}$/.test(s);

/** The website course whose page this is, among `allowed` keys (all when not given). */
function courseOfPage(rows: CourseRow[], pageUrl: string | undefined, allowed?: string[]): string | null {
  const path = pathOf(pageUrl);
  if (!path || path === '/') return null;
  const ok = (k: string) => !allowed || allowed.includes(k);
  const byPage = rows.find((r) => r.page && r.page !== '/' && ok(r.key) && (path === r.page || path.startsWith(`${r.page}/`)));
  if (byPage) return byPage.key;
  const hint = PAGE_HINTS.find(([re, k]) => ok(k) && re.test(path));
  return hint ? hint[1] : null;
}

/** Which AI course an old `generative_ai` lead meant, and which signal said so. */
function pickAiCourse(rows: CourseRow[], ctx: CourseContext): { key: string; by: 'page' | 'message' | 'fallback' } {
  const byPage = courseOfPage(rows, ctx.pageUrl, AI_FAMILY);
  if (byPage) return { key: byPage, by: 'page' };
  const msg = String(ctx.message || '');
  const hint = MESSAGE_HINTS.find(([re]) => re.test(msg));
  return hint ? { key: hint[1], by: 'message' } : { key: LEGACY_AI_CODE, by: 'fallback' };
}

function nameOf(rows: CourseRow[], key: string, raw: string): string {
  const row = rows.find((r) => r.key === key);
  return (row?.title || BUILT_IN_NAMES[key] || row?.name || prettyCourse(raw)).slice(0, 120);
}

export interface CourseContext {
  /** The page the form was on (the website's pageUrl, else the request's referrer). */
  pageUrl?: string;
  /** What the person wrote. Only used to tell the old `generative_ai` code apart. */
  message?: string;
}

/**
 * The course names to file a website lead under.
 *
 * Codes become names; text someone typed is kept as typed. With no course at all, a lead sent
 * from a course's own page is filed under that course. Never throws: a database hiccup must not
 * lose a lead, so it falls back to a readable version of what was sent.
 */
export async function courseNamesForLead(tenantId: string, sent: unknown, ctx: CourseContext = {}): Promise<string[]> {
  const list = (Array.isArray(sent) ? sent : [sent]).map((x) => String(x ?? '').trim()).filter(Boolean);
  let rows: CourseRow[] = [];
  try { rows = await courseRows(tenantId); } catch { /* names fall back below */ }

  const out: string[] = [];
  const push = (n: string) => { if (n && !out.some((x) => x.toLowerCase() === n.toLowerCase())) out.push(n); };

  if (!list.length) {
    const key = courseOfPage(rows, ctx.pageUrl);
    if (key) push(nameOf(rows, key, key));
    return out;
  }
  for (const raw of list.slice(0, 5)) {
    const lower = raw.toLowerCase();
    if (!isCode(lower)) { push(raw.replace(/\s+/g, ' ').slice(0, 120)); continue; }
    let key = COURSE_CODE_ALIASES[lower] || lower;
    if (lower === LEGACY_AI_CODE) key = pickAiCourse(rows, ctx).key;
    push(nameOf(rows, key, raw));
  }
  return out;
}

/** Exposed for the backfill script, which reads the same signals off a stored lead. */
export const _internals = { pickAiCourse, courseRows, nameOf };

/**
 * The institute's main courses for the CRM's course pickers (2026-12-30): its active Website Batches
 * courses in their set order, each under the name leads are filed with (page title, else name).
 */
export async function mainCourseNames(tenantId: string): Promise<string[]> {
  const docs: any[] = await WebsiteCourse.find({ tenantId: String(tenantId), active: { $ne: false } })
    .select('key name order site.title').sort({ order: 1, name: 1 }).lean();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const d of docs) {
    const n = String(d.site?.title || d.name || '').trim().slice(0, 120);
    if (!n || seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    out.push(n);
  }
  return out;
}
