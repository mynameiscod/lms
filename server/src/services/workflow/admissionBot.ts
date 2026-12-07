import mongoose from 'mongoose';
import { applyPriority } from '../leadPriority/applyPriority';
import Lead from '../../models/Lead';
import { WebsiteCourse } from '../../models/WebsiteBatch';
import { AdmissionBotSettings, BotConversation, HrEnquiry } from '../../models/AdmissionBot';
import { normalizeTo } from '../assessmentOtpService';
import {
  BotConfig, CourseFacts, DEFAULT_INTENTS, DEFAULT_MESSAGES, DEFAULT_MENU, DETAIL_KEYS, DetailKey, IntentKey,
  INTENT_KEYS, TurnResult, defaultCourseKeywords, freshMemory, planTurn, norm,
} from './admissionBotRules';
import { controlFor } from './control';

/**
 * The admission bot around its rules (admissionBotRules.ts): the institute's settings with the
 * built-in defaults, course facts from Website Content → Courses, the memory of each chat, and
 * what it learns written onto the lead (course, graduation year, qualification, mode, name).
 */

const oid = (id: any) => new mongoose.Types.ObjectId(String(id));
const DAY = 24 * 3600_000;

/** Website Content → Courses: what the bot may say about each (fee, duration, mode, syllabus). */
export async function courseFacts(tenantId: string): Promise<CourseFacts[]> {
  const rows: any[] = await WebsiteCourse.find({ tenantId: oid(tenantId), 'site.published': true }).sort({ order: 1, name: 1 }).lean();
  return rows.map((c) => {
    const s = c.site || {};
    return {
      key: c.key, name: s.title || c.name, fee: s.fee || '', duration: s.duration || '', mode: s.mode || '', seats: s.seatsText || '',
      syllabus: (s.modules || []).map((m: any) => m.title).filter(Boolean),
    };
  });
}

/** The settings as the bot uses them: the institute's own words over the defaults. */
export async function botConfigFor(tenantId: string): Promise<{ cfg: BotConfig; facts: CourseFacts[] }> {
  const [s, facts]: any[] = await Promise.all([AdmissionBotSettings.findOne({ tenantId: oid(tenantId) }).lean(), courseFacts(tenantId)]);
  const own = new Map<string, any>((s?.intents || []).map((i: any) => [i.key, i]));
  const ownCourse = new Map<string, any>((s?.courses || []).map((c: any) => [c.key, c]));
  const cfg: BotConfig = {
    cutoffYear: s?.cutoffYear || 2026,
    maxQuestions: s?.maxQuestions ?? 4,
    maxFaq: s?.maxFaq ?? 3,
    collect: Object.fromEntries(DETAIL_KEYS.map((k) => [k, s?.collect?.[k] !== false])) as Record<DetailKey, boolean>,
    menu: { ...DEFAULT_MENU, ...(s?.menu || {}) },
    messages: { ...DEFAULT_MESSAGES, ...Object.fromEntries(Object.entries(s?.messages || {}).filter(([, v]) => typeof v === 'string' && v.trim())) } as any,
    intents: DEFAULT_INTENTS.map((d) => {
      const o = own.get(d.key);
      return { ...d, keywords: o?.keywords?.length ? o.keywords : d.keywords, response: o && typeof o.response === 'string' && o.response.trim() ? o.response : d.response };
    }),
    courses: facts.filter((f: CourseFacts) => ownCourse.get(f.key)?.enabled !== false).map((f: CourseFacts) => ({
      key: f.key, name: f.name, keywords: Array.from(new Set([...defaultCourseKeywords(f.key, f.name), ...(ownCourse.get(f.key)?.keywords || [])])),
    })),
  };
  // The menu's own labels always lead to their answers (a tap sends the label as the reply).
  const add = (k: IntentKey, w: string) => { const it = cfg.intents.find((i) => i.key === k); if (it && w && !it.keywords.includes(w.toLowerCase())) it.keywords = [...it.keywords, w.toLowerCase()]; };
  add('courses', cfg.menu.courses); add('placement', cfg.menu.placement); add('placement', cfg.menu.training); add('hr_job', cfg.menu.hr); add('counsellor', cfg.menu.counsellor);
  return { cfg, facts };
}

/** What the lead already tells us, so the bot never asks it again. */
function knownFromLead(lead: any, cfg: BotConfig): Partial<Record<DetailKey, string | number>> {
  if (!lead) return {};
  const cf = lead.customFields instanceof Map ? Object.fromEntries(lead.customFields) : lead.customFields || {};
  const out: Partial<Record<DetailKey, string | number>> = {};
  const name = String(lead.name || '').trim();
  if (name && !/^unknown$/i.test(name) && !/^\+?\d[\d\s-]{6,}$/.test(name)) out.name = name;
  const interest = (Array.isArray(lead.courseInterest) ? lead.courseInterest : []).map(String);
  const c = cfg.courses.find((x) => interest.some((i: string) => norm(i) === norm(x.name) || x.keywords.some((k) => norm(i).includes(norm(k)))));
  if (c) out.course = c.key;
  const y = Number(cf.passoutYear || cf.passout_year || cf.graduationYear);
  if (y >= 1980 && y <= 2050) out.gradYear = y;
  if (cf.qualification) out.qualification = String(cf.qualification);
  if (cf.learningMode) out.mode = String(cf.learningMode);
  return out;
}

export interface AdmissionTurn extends TurnResult { conversationId: string }

/**
 * One message → the bot's turn. The memory is the chat's; a chat quiet for `enquiryResetDays`
 * starts a new enquiry (its details stay, its counts start again).
 */
export async function admissionTurn(o: { tenantId: string; phone: string; lead: any | null; text: string; profileName?: string; now?: Date }): Promise<AdmissionTurn> {
  const phone = normalizeTo(o.phone);
  const now = o.now || new Date();
  const { cfg, facts } = await botConfigFor(o.tenantId);
  const control = await controlFor(o.tenantId);
  let conv: any = await BotConversation.findOne({ tenantId: oid(o.tenantId), phone }).lean();
  if (!conv) {
    try { conv = (await BotConversation.create({ tenantId: oid(o.tenantId), phone, leadId: o.lead?._id || null, memory: freshMemory(), lastMessageAt: now })).toObject(); }
    catch (e: any) { if (e?.code === 11000) conv = await BotConversation.findOne({ tenantId: oid(o.tenantId), phone }).lean(); else throw e; }
  }
  let memory = { ...freshMemory(), ...(conv.memory || {}) };
  const quiet = now.getTime() - new Date(conv.lastMessageAt || now).getTime() > control.enquiryResetDays * DAY;
  if (quiet) memory = { ...freshMemory(), name: memory.name, course: memory.course, gradYear: memory.gradYear, qualification: memory.qualification, mode: memory.mode };
  // Their WhatsApp profile name counts as their name (a question saved for something else).
  const known = knownFromLead(o.lead, cfg);
  const profile = String(o.profileName || '').trim();
  if (!known.name && /^[\p{L} .'-]{2,40}$/u.test(profile) && !/^unknown$/i.test(profile)) known.name = profile;
  const r = planTurn({ text: o.text, memory, cfg, facts, known, now });
  const turn = { at: now, text: String(o.text).slice(0, 500), intents: Array.from(new Set(r.memory.intents.slice(-5))), outcome: r.outcome, reason: r.reason, sent: r.messages.length };
  await BotConversation.updateOne({ _id: conv._id }, {
    $set: {
      memory: r.memory, outcome: r.outcome, outcomeReason: r.reason, lastMessageAt: now, ...(o.lead?._id ? { leadId: o.lead._id } : {}),
      ...(r.outcome === 'hr' ? { kind: 'hr' } : {}), ...(r.outcome === 'handover' ? { handedOverAt: now } : {}),
    },
    $push: { turns: { $each: [turn], $slice: -40 } },
  });
  return { ...r, conversationId: String(conv._id) };
}

/** Count what the bot sent (for the Conversations view). */
export const countBotMessages = (conversationId: string, n: number) => (n ? BotConversation.updateOne({ _id: conversationId }, { $inc: { messagesSent: n } }) : Promise.resolve());

/** What the bot learned, onto the lead: course interest, graduation year, qualification, mode, name. */
export async function saveLearned(tenantId: string, lead: any, learned: TurnResult['learned']) {
  if (!lead?._id || !Object.keys(learned).length) return;
  const { cfg } = await botConfigFor(tenantId);
  const set: Record<string, any> = {};
  const add: Record<string, any> = {};
  if (learned.course) add.courseInterest = cfg.courses.find((c) => c.key === learned.course)?.name || String(learned.course);
  if (learned.gradYear) set['customFields.passoutYear'] = String(learned.gradYear);
  if (learned.qualification) set['customFields.qualification'] = String(learned.qualification);
  if (learned.mode) set['customFields.learningMode'] = String(learned.mode);
  if (learned.name && !knownFromLead(lead, cfg).name) set.name = String(learned.name);
  await Lead.updateOne({ _id: lead._id, tenantId: oid(tenantId) }, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(add).length ? { $addToSet: add } : {}) });
  // Year, qualification or course just learned: decide the priority again.
  if (learned.course || learned.gradYear || learned.qualification) await applyPriority(lead._id, tenantId);
}

/** A job enquiry for the institute itself: one open entry per number, in the HR list. */
export async function recordHrEnquiry(tenantId: string, phone: string, name: string, message: string): Promise<{ created: boolean; hrUserIds: string[] }> {
  const p = normalizeTo(phone);
  const open = await HrEnquiry.findOne({ tenantId: oid(tenantId), phone: p, status: { $ne: 'closed' } }).select('_id').lean();
  if (open) await HrEnquiry.updateOne({ _id: (open as any)._id }, { $set: { message: String(message).slice(0, 1000) } });
  else await HrEnquiry.create({ tenantId: oid(tenantId), phone: p, name: String(name || '').slice(0, 120), message: String(message).slice(0, 1000) });
  const s: any = await AdmissionBotSettings.findOne({ tenantId: oid(tenantId) }).select('hrUserIds').lean();
  return { created: !open, hrUserIds: (s?.hrUserIds || []).map(String) };
}

/** Is this chat a job enquiry for the institute (then no admission lead is made for it)? */
export async function isHrChat(tenantId: string, phone: string): Promise<boolean> {
  if (!mongoose.isValidObjectId(tenantId)) return false;
  return !!(await BotConversation.exists({ tenantId: oid(tenantId), phone: normalizeTo(phone), kind: 'hr' }));
}

/** A person resumed the bot for a chat: it starts the enquiry afresh (keeping the details it learned). */
export async function resetBotConversation(tenantId: string, phone: string) {
  const c: any = await BotConversation.findOne({ tenantId: oid(tenantId), phone: normalizeTo(phone) }).lean();
  if (!c) return;
  const m = c.memory || {};
  await BotConversation.updateOne({ _id: c._id }, { $set: { memory: { ...freshMemory(), name: m.name, course: m.course, gradYear: m.gradYear, qualification: m.qualification, mode: m.mode }, outcome: null, handedOverAt: null } });
}

/* ── Settings for the admin page ─────────────────────────────────────────── */
export async function botSettingsView(tenantId: string) {
  const { cfg, facts } = await botConfigFor(tenantId);
  const s: any = await AdmissionBotSettings.findOne({ tenantId: oid(tenantId) }).lean();
  const ownCourse = new Map<string, any>((s?.courses || []).map((c: any) => [c.key, c]));
  return {
    cutoffYear: cfg.cutoffYear, maxQuestions: cfg.maxQuestions, maxFaq: cfg.maxFaq, collect: cfg.collect, menu: cfg.menu, messages: cfg.messages,
    intents: cfg.intents.map((i) => ({ key: i.key, label: i.label, keywords: i.keywords, response: i.response, answers: ['courses', 'fees', 'syllabus', 'duration', 'timings', 'mode', 'demo', 'location'].includes(i.key) })),
    courses: facts.map((f) => ({ ...f, enabled: ownCourse.get(f.key)?.enabled !== false, keywords: ownCourse.get(f.key)?.keywords || [], builtIn: defaultCourseKeywords(f.key, f.name) })),
    hrUserIds: (s?.hrUserIds || []).map(String),
    defaults: { messages: DEFAULT_MESSAGES, intents: DEFAULT_INTENTS.map((i) => ({ key: i.key, keywords: i.keywords, response: i.response })) },
  };
}

const str = (v: any, n: number) => String(v ?? '').slice(0, n);
export async function saveBotSettings(tenantId: string, userId: string, b: any) {
  const words = (v: any) => (Array.isArray(v) ? v : String(v || '').split(/[\n,]/)).map((x: any) => str(x, 60).trim().toLowerCase()).filter(Boolean).slice(0, 80);
  const intents = (Array.isArray(b.intents) ? b.intents : []).filter((i: any) => (INTENT_KEYS as readonly string[]).includes(i?.key))
    .map((i: any) => ({ key: i.key, keywords: words(i.keywords), response: str(i.response, 1500) }));
  const courses = (Array.isArray(b.courses) ? b.courses : []).filter((c: any) => /^[a-z0-9_]{2,40}$/.test(String(c?.key || '')))
    .map((c: any) => ({ key: c.key, keywords: words(c.keywords), enabled: c.enabled !== false }));
  const messages = Object.fromEntries(Object.keys(DEFAULT_MESSAGES).filter((k) => typeof b.messages?.[k] === 'string').map((k) => [k, str(b.messages[k], 1500)]));
  const menu = Object.fromEntries(Object.keys(DEFAULT_MENU).filter((k) => typeof b.menu?.[k] === 'string' && b.menu[k].trim()).map((k) => [k, str(b.menu[k], 24)]));
  const collect = Object.fromEntries(DETAIL_KEYS.map((k) => [k, b.collect?.[k] !== false]));
  const num = (v: any, d: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v) || d)));
  await AdmissionBotSettings.updateOne({ tenantId: oid(tenantId) }, {
    $set: {
      cutoffYear: num(b.cutoffYear, 2026, 2000, 2100), maxQuestions: Math.min(10, Math.max(0, Math.round(Number(b.maxQuestions ?? 4)))), maxFaq: num(b.maxFaq, 3, 1, 10),
      collect, intents, courses, messages, menu,
      hrUserIds: (Array.isArray(b.hrUserIds) ? b.hrUserIds : []).filter((x: any) => mongoose.isValidObjectId(x)).slice(0, 20),
      ...(mongoose.isValidObjectId(userId) ? { updatedBy: oid(userId) } : {}),
    },
  }, { upsert: true });
  return botSettingsView(tenantId);
}
