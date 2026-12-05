import mongoose from 'mongoose';
import WhatsAppChatMessage from '../../models/WhatsAppChatMessage';
import WhatsAppTemplate from '../../models/WhatsAppTemplate';
import Lead from '../../models/Lead';
import FollowUpReminder from '../../models/FollowUpReminder';
import { WorkflowSettings } from '../../models/Workflow';
import { BotConversation, HrEnquiry } from '../../models/AdmissionBot';
import { WebsiteCourse } from '../../models/WebsiteBatch';

/**
 * Workflows → Costs & usage (2026-12-05): what WhatsApp automation did and cost in a period.
 *
 * Charges come from Meta's own delivery reports (each message's pricing: billable, category) at
 * the institute's rate per category. A message sent before the reports were kept, or whose report
 * has not arrived, is estimated: a template by its template's category, free text as service
 * (free — it can only go inside the 24-hour window). Estimated messages are counted separately.
 * Meta's charges are kept apart from infrastructure (automation adds no server cost of its own).
 */

export const DEFAULT_RATES = { marketing: 0.86, utility: 0.13, authentication: 0.13, service: 0 };
export type Rates = typeof DEFAULT_RATES;
export const CATEGORIES = ['marketing', 'utility', 'authentication', 'service'] as const;
const oid = (id: any) => new mongoose.Types.ObjectId(String(id));
const SENDERS: Record<string, string> = { automation: 'Workflows & bot', system: 'Workflows & bot', chat: 'Staff replies', broadcast: 'Broadcasts', bot: 'Old qualification bot', test: 'Staff replies' };

export async function ratesFor(tenantId: string): Promise<Rates> {
  const s: any = await WorkflowSettings.findOne({ tenantId: oid(tenantId) }).select('costRates').lean();
  return { ...DEFAULT_RATES, ...(s?.costRates || {}) };
}

export async function costReport(tenantId: string, from: Date, to: Date) {
  const t = oid(tenantId);
  const range = { $gte: from, $lt: to };
  const rates = await ratesFor(tenantId);
  const templateCat = new Map<string, string>(((await WhatsAppTemplate.find({ tenantId: t }).select('name category').lean()) as any[]).map((x) => [x.name, String(x.category || 'marketing').toLowerCase()]));

  // Every message we sent, grouped by who sent it, its category and whether Meta reported it.
  const out: any[] = await WhatsAppChatMessage.aggregate([
    { $match: { tenantId: t, direction: 'out', createdAt: range, status: { $ne: 'failed' } } },
    { $group: { _id: { source: '$source', kind: '$kind', template: '$templateName', cat: '$pricing.category', billable: '$pricing.billable' }, n: { $sum: 1 }, phones: { $addToSet: '$phone' } } },
  ]);
  const byCat: Record<string, { messages: number; billable: number; estimated: number; cost: number }> = Object.fromEntries(CATEGORIES.map((c) => [c, { messages: 0, billable: 0, estimated: 0, cost: 0 }]));
  const bySender: Record<string, { messages: number; cost: number }> = {};
  const phonesMessaged = new Set<string>();
  let total = 0, estimated = 0, messages = 0;
  for (const g of out) {
    const reported = !!g._id.cat;
    let cat = String(g._id.cat || (g._id.kind === 'template' ? templateCat.get(g._id.template) || 'marketing' : 'service'));
    if (!(CATEGORIES as readonly string[]).includes(cat)) cat = cat.includes('auth') ? 'authentication' : cat.includes('util') ? 'utility' : cat.includes('market') ? 'marketing' : 'service';
    const billable = reported ? g._id.billable !== false : cat !== 'service';
    const cost = billable ? g.n * (rates as any)[cat] : 0;
    byCat[cat].messages += g.n;
    if (billable) byCat[cat].billable += g.n;
    if (!reported) { byCat[cat].estimated += g.n; estimated += g.n; }
    byCat[cat].cost += cost;
    const sender = SENDERS[g._id.source] || 'Other';
    bySender[sender] = bySender[sender] || { messages: 0, cost: 0 };
    bySender[sender].messages += g.n;
    bySender[sender].cost += cost;
    total += cost;
    messages += g.n;
    for (const p of g.phones) phonesMessaged.add(p);
  }
  const automation = bySender['Workflows & bot'] || { messages: 0, cost: 0 };

  const [enquiryPhones, newLeads, enrolled, convos, handed, hr, welcome, followUps, courseRows, leadCourses] = await Promise.all([
    WhatsAppChatMessage.distinct('phone', { tenantId: t, direction: 'in', createdAt: range }),
    Lead.countDocuments({ tenantId: t, createdAt: range, archivedAt: null }),
    Lead.countDocuments({ tenantId: t, 'milestones.enrolledAt': range }),
    BotConversation.countDocuments({ tenantId: t, kind: 'admission', lastMessageAt: range }),
    BotConversation.aggregate([{ $match: { tenantId: t, handedOverAt: range } }, { $group: { _id: '$outcomeReason', n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
    HrEnquiry.countDocuments({ tenantId: t, createdAt: range }),
    Lead.aggregate([{ $match: { tenantId: t, 'welcome.startedAt': range } }, { $group: { _id: '$welcome.status', n: { $sum: 1 }, brochures: { $sum: { $ifNull: ['$welcome.brochures', 0] } }, templates: { $sum: { $cond: ['$welcome.templateSent', 1, 0] } } } }]),
    FollowUpReminder.aggregate([
      { $match: { tenantId: t, automationKey: { $regex: '^wf:' }, createdAt: range } },
      { $group: { _id: { $cond: [{ $and: [{ $in: ['$status', ['scheduled', 'pending', 'rescheduled']] }, { $lt: ['$scheduledAt', new Date()] }] }, 'overdue', '$status'] }, n: { $sum: 1 } } },
    ]),
    BotConversation.aggregate([{ $match: { tenantId: t, lastMessageAt: range, 'memory.course': { $nin: [null, ''] } } }, { $group: { _id: '$memory.course', n: { $sum: 1 } } }]),
    Lead.aggregate([{ $match: { tenantId: t, createdAt: range, archivedAt: null } }, { $unwind: '$courseInterest' }, { $group: { _id: '$courseInterest', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 12 }]),
  ]);
  const names = new Map<string, string>(((await WebsiteCourse.find({ tenantId: t }).select('key name site.title').lean()) as any[]).map((c) => [c.key, c.site?.title || c.name]));
  const w = Object.fromEntries((welcome as any[]).map((x) => [x._id || 'started', x]));
  const fu = Object.fromEntries((followUps as any[]).map((x) => [x._id, x.n]));
  const handedOver = (handed as any[]).reduce((n, x) => n + x.n, 0);
  const round = (n: number) => Math.round(n * 100) / 100;

  return {
    from, to, rates,
    whatsapp: {
      total: round(total), messages, estimated, conversations: phonesMessaged.size,
      perLead: newLeads ? round(total / newLeads) : null,
      perConversation: phonesMessaged.size ? round(total / phonesMessaged.size) : null,
      byCategory: CATEGORIES.map((c) => ({ category: c, rate: (rates as any)[c], ...byCat[c], cost: round(byCat[c].cost) })),
      bySender: Object.entries(bySender).map(([sender, v]) => ({ sender, messages: v.messages, cost: round(v.cost) })).sort((a, b) => b.messages - a.messages),
      automation: { messages: automation.messages, cost: round(automation.cost), perEnquiry: convos ? round(automation.messages / convos) : null },
    },
    infrastructure: { note: 'Workflows, the admission bot and the welcome run on your existing server — no extra cost of their own.' },
    enquiries: { whatsapp: enquiryPhones.length, botConversations: convos, newLeads, hr },
    handover: { total: handedOver, reasons: (handed as any[]).slice(0, 8).map((x) => ({ reason: x._id || 'Other', n: x.n })) },
    welcome: {
      started: Object.values(w).reduce((n: number, x: any) => n + x.n, 0), completed: w.completed?.n || 0, stopped: w.stopped?.n || 0, waiting: w.started?.n || 0,
      templates: Object.values(w).reduce((n: number, x: any) => n + x.templates, 0), brochures: Object.values(w).reduce((n: number, x: any) => n + x.brochures, 0),
    },
    followUps: { total: Object.values(fu).reduce((n: number, x: any) => n + x, 0), completed: fu.completed || 0, open: (fu.scheduled || 0) + (fu.pending || 0) + (fu.rescheduled || 0), overdue: fu.overdue || 0, missed: fu.missed || 0, cancelled: fu.cancelled || 0 },
    courses: {
      bot: (courseRows as any[]).map((x) => ({ course: names.get(x._id) || x._id, n: x.n })).sort((a, b) => b.n - a.n),
      leads: (leadCourses as any[]).map((x) => ({ course: String(x._id), n: x.n })),
    },
    conversions: { enrolled, rate: newLeads ? round((enrolled / newLeads) * 100) : null, costPerEnrolment: enrolled ? round(total / enrolled) : null },
  };
}
