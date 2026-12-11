/**
 * File old leads under course names instead of website codes (2026-12-11).
 *
 * Leads from the website stored the raw code the form sent (`java_full_stack`, `generative_ai`),
 * while WhatsApp-bot and staff-typed leads store names. New leads now store names (see
 * leadCourseCodes.ts), so old ones are brought in line, or every report would show a course twice.
 *
 * The old `generative_ai` code covered three AI courses. Each such lead is told apart the same way
 * a new one is: the page its enquiry came from, then what it wrote; with neither, Artificial
 * Intelligence (what the platform key always meant). The dry run says how many were decided by
 * which signal, so the team can judge before anything changes.
 *
 * It also lists CRM settings that still mention a code (assignment rules, priority rules,
 * resources, workflows…), because those match course text and will stop matching renamed leads.
 */
import mongoose from 'mongoose';
import Lead from '../models/Lead';
import { _internals, COURSE_CODE_ALIASES, LEGACY_AI_CODE, forgetCourseNames } from './leadCourseCodes';

const { pickAiCourse, courseRows, nameOf } = _internals;

/** Codes there are names for, beyond the institute's own website courses. */
const KNOWN_EXTRA = ['generative_ai', 'generative_ai_developer', 'agentic_ai', ...Object.keys(COURSE_CODE_ALIASES)];

export interface CourseBackfillReport {
  scanned: number;
  changed: number;
  /** code → name → leads */
  renamed: Record<string, Record<string, number>>;
  /** How each old generative_ai lead was decided. */
  legacy: { page: number; message: number; fallback: number };
  /** Settings documents that still mention a code. */
  settings: { collection: string; id: string; codes: string[] }[];
  samples: { id: string; from: string[]; to: string[]; by?: string }[];
}

/** Collections whose settings can hold course text. Missing ones are skipped. */
const SETTINGS_COLLECTIONS = [
  'leadassignmentconfigs', 'leadpriorityconfigs', 'leadresourcesettings', 'leadscoringconfigs',
  'leadautomationconfigs', 'leadsavedviews', 'leadalertsettings', 'leadsourceconfigs', 'leadformconfigs',
  'workflows', 'outperoconfigs', 'incentiveplans', 'incentiveschemes',
];

/** The lead's page and message, as stored, for telling the old AI code apart. */
function signalsOf(lead: any): { pageUrl: string; message: string } {
  const sd = lead.sourceDetails || {};
  const pageUrl = String(sd.metaWeb?.pageUrl || sd.referrerUrl || '');
  const created = (lead.activities || []).find((a: any) => a?.type === 'created');
  const notes = (lead.reEnquiries || []).map((r: any) => r?.note || '').join(' ');
  return { pageUrl, message: `${created?.description || ''} ${notes}`.trim() };
}

export async function separateLeadCourses(tenantId: string, opts: { apply?: boolean; sampleSize?: number } = {}): Promise<CourseBackfillReport> {
  forgetCourseNames(tenantId);
  const rows = await courseRows(tenantId);
  const known = new Set([...rows.map((r) => r.key), ...KNOWN_EXTRA]);
  const report: CourseBackfillReport = { scanned: 0, changed: 0, renamed: {}, legacy: { page: 0, message: 0, fallback: 0 }, settings: [], samples: [] };
  const tid = new mongoose.Types.ObjectId(String(tenantId));

  const cursor = Lead.find({ tenantId: tid, courseInterest: { $in: [...known] } })
    .select('courseInterest sourceDetails.metaWeb.pageUrl sourceDetails.referrerUrl activities.type activities.description reEnquiries.note')
    .lean().cursor();

  for await (const lead of cursor as any) {
    report.scanned++;
    const from: string[] = (lead.courseInterest || []).map(String);
    const to: string[] = [];
    let by: string | undefined;
    for (const raw of from) {
      const lower = raw.trim().toLowerCase();
      let name = raw;
      if (known.has(lower)) {
        let key = COURSE_CODE_ALIASES[lower] || lower;
        if (lower === LEGACY_AI_CODE) {
          const pick = pickAiCourse(rows, signalsOf(lead));
          key = pick.key; by = pick.by;
          report.legacy[pick.by]++;
        }
        name = nameOf(rows, key, raw);
        (report.renamed[lower] ||= {})[name] = ((report.renamed[lower] || {})[name] || 0) + 1;
      }
      if (!to.some((x) => x.toLowerCase() === name.toLowerCase())) to.push(name);
    }
    if (to.join('\u0000') === from.join('\u0000')) continue;
    report.changed++;
    if (report.samples.length < (opts.sampleSize ?? 10)) report.samples.push({ id: String(lead._id), from, to, by });
    // Targeted update: a full save() re-validates the lead's whole history (see publicLeadController).
    if (opts.apply) await Lead.updateOne({ _id: lead._id }, { $set: { courseInterest: to } });
  }

  // Settings that still mention a code, matched as a whole word in the stored document.
  const db = mongoose.connection.db!;
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  const codes = [...known].filter((c) => c.includes('_'));
  for (const coll of SETTINGS_COLLECTIONS) {
    if (!existing.has(coll)) continue;
    const docs = await db.collection(coll).find({ $or: [{ tenantId: tid }, { tenantId: String(tenantId) }] }).toArray();
    for (const d of docs) {
      const text = JSON.stringify(d).toLowerCase();
      const hits = codes.filter((c) => new RegExp(`(^|[^a-z0-9_])${c}([^a-z0-9_]|$)`).test(text));
      if (hits.length) report.settings.push({ collection: coll, id: String(d._id), codes: hits });
    }
  }
  return report;
}
