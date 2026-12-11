/**
 * Lead priority, the database side (rules: ./priorityRules.ts).
 *
 * - Runs only for an institute whose Lead Scoring is switched on (LeadScoringConfig.isActive).
 * - "Our courses" = the institute's active website courses (Website Content → Courses: key, name,
 *   page title) + the extra course names on the Lead Scoring page.
 * - A priority a person chose by hand (lead.priorityManual) is left alone until they set it back to
 *   Automatic.
 * - Writes priority, score (hot 3 · warm 2 · cold 1, so sorting by priority works) and priorityAuto
 *   (the reason + what was read), and notes a change on the lead's timeline.
 */
import mongoose from 'mongoose';
import Lead from '../../models/Lead';
import LeadScoringConfig from '../../models/LeadScoringConfig';
import { WebsiteCourse } from '../../models/WebsiteBatch';
import { builtInCourseName } from '../leadCourseCodes';
import { decidePriority, DEFAULT_PRIORITY_RULES, PriorityRuleSettings, PriorityDecision, Priority, RANK } from './priorityRules';

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const CACHE_MS = 60_000;
const cache = new Map<string, { at: number; active: boolean; rules: PriorityRuleSettings; offered: string[] }>();
export const forgetPrioritySettings = (tenantId?: any) => { if (tenantId) cache.delete(String(tenantId)); else cache.clear(); };

export function rulesOf(config: any): PriorityRuleSettings {
  const r = config?.priorityRules || {};
  const years = (a: any, d: number[]) => (Array.isArray(a) && a.length ? a.map(Number).filter((n) => n > 1990 && n < 2100) : d);
  return {
    hotYears: years(r.hotYears, DEFAULT_PRIORITY_RULES.hotYears),
    warmYears: years(r.warmYears, DEFAULT_PRIORITY_RULES.warmYears),
    courseNames: Array.isArray(r.courseNames) ? r.courseNames.map(String).filter(Boolean) : DEFAULT_PRIORITY_RULES.courseNames,
  };
}

export async function offeredCourseNames(tenantId: any, extra: string[]): Promise<{ names: string[]; courses: { key: string; name: string }[] }> {
  const rows: any[] = await WebsiteCourse.find({ tenantId: String(tenantId), active: { $ne: false } }).select('key name site.title').lean();
  const courses = rows.map((c) => ({ key: c.key, name: c.name }));
  const names = [...new Set([
    // builtInCourseName: the name a website lead is filed under when the course has no title of its own.
    ...rows.flatMap((c) => [c.name, c.site?.title, String(c.key || '').replace(/_/g, ' '), builtInCourseName(c.key)]),
    ...extra,
  ].map((x) => String(x || '').trim()).filter(Boolean))];
  return { names, courses };
}

export async function prioritySettings(tenantId: any) {
  const k = String(tenantId);
  const c = cache.get(k);
  if (c && Date.now() - c.at < CACHE_MS) return c;
  const config: any = await LeadScoringConfig.findOne({ tenantId: oid(tenantId) }).select('isActive priorityRules').lean();
  const rules = rulesOf(config);
  const { names } = await offeredCourseNames(tenantId, rules.courseNames);
  const v = { at: Date.now(), active: !!config?.isActive, rules, offered: names };
  cache.set(k, v);
  return v;
}

export interface ApplyResult { decision: PriorityDecision | null; changed: boolean; skipped?: 'inactive' | 'manual' | 'missing'; from?: string; to?: Priority }

/** Decide and save one lead's priority. Never throws: a priority problem must not break the caller. */
export async function applyPriority(leadOrId: any, tenantId?: any, opts: { quiet?: boolean } = {}): Promise<ApplyResult> {
  try {
    const id = leadOrId?._id || leadOrId;
    const lead: any = await Lead.findById(id).select('tenantId customFields courseInterest priority priorityManual createdBy').lean();
    if (!lead) return { decision: null, changed: false, skipped: 'missing' };
    const s = await prioritySettings(tenantId || lead.tenantId);
    if (!s.active) return { decision: null, changed: false, skipped: 'inactive' };
    const decision = decidePriority(lead, s.rules, s.offered);
    if (lead.priorityManual?.at) return { decision, changed: false, skipped: 'manual' };
    const changed = lead.priority !== decision.priority;
    await Lead.updateOne({ _id: lead._id }, {
      $set: { priority: decision.priority, score: RANK[decision.priority], priorityAuto: { reason: decision.reason, facts: decision.facts, at: new Date() } },
      ...(changed && !opts.quiet && lead.priority ? {
        $push: { activities: { type: 'note', description: `Priority ${lead.priority} → ${decision.priority}: ${decision.reason}`.slice(0, 600), createdBy: lead.createdBy, createdAt: new Date() } },
      } : {}),
    });
    return { decision, changed, from: lead.priority, to: decision.priority };
  } catch (e: any) {
    console.error('[lead-priority] apply failed', e?.message);
    return { decision: null, changed: false };
  }
}

/** A person chose the priority: keep it until they set it back to Automatic. */
export async function setManualPriority(leadId: any, priority: Priority, userId: any) {
  await Lead.updateOne({ _id: leadId }, { $set: { priority, score: RANK[priority], priorityManual: { by: userId ? oid(userId) : undefined, at: new Date() } } });
}
/** Back to automatic: drop the hand-picked priority and decide again. */
export async function resetToAutomatic(leadId: any, tenantId: any) {
  await Lead.updateOne({ _id: leadId }, { $set: { priorityManual: null } });
  return applyPriority(leadId, tenantId);
}

export interface RescoreSummary {
  checked: number; changed: number; manual: number;
  moves: Record<string, number>;        // "cold→hot": 412
  after: Record<Priority, number>;
  active: boolean;
}

/** Every open lead of an institute; `apply: false` only counts what would change. */
export async function rescoreTenant(tenantId: any, opts: { apply: boolean }): Promise<RescoreSummary> {
  forgetPrioritySettings(tenantId);
  const fresh = await prioritySettings(tenantId); // the settings as saved right now
  const sum: RescoreSummary = { checked: 0, changed: 0, manual: 0, moves: {}, after: { hot: 0, warm: 0, cold: 0 }, active: fresh.active };
  if (!fresh.active) opts = { apply: false }; // switched off: show what would happen, change nothing
  const cursor = Lead.find({ tenantId: oid(tenantId), archivedAt: null }).select('customFields courseInterest priority priorityManual').lean().cursor();
  let ops: any[] = [];
  const flush = async () => { if (ops.length && opts.apply) await Lead.bulkWrite(ops, { ordered: false }); ops = []; };
  for await (const lead of cursor as any) {
    sum.checked++;
    if (lead.priorityManual?.at) { sum.manual++; sum.after[(lead.priority as Priority) || 'cold']++; continue; }
    const d = decidePriority(lead, fresh.rules, fresh.offered);
    sum.after[d.priority]++;
    if (lead.priority !== d.priority) { sum.changed++; const k = `${lead.priority || 'none'}→${d.priority}`; sum.moves[k] = (sum.moves[k] || 0) + 1; }
    ops.push({ updateOne: { filter: { _id: lead._id }, update: { $set: { priority: d.priority, score: RANK[d.priority], priorityAuto: { reason: d.reason, facts: d.facts, at: new Date() } } } } });
    if (ops.length >= 500) await flush();
  }
  await flush();
  return sum;
}
