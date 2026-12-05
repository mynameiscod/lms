/**
 * Workflows → Costs & usage (services/workflow/costReport.ts, 2026-12-05):
 *   - Meta's delivery report sets each message's price category and whether it is charged
 *   - charges by category at the institute's rates; a message without a report is estimated
 *     (a template by its template's category, free text as free service)
 *   - by sender, cost per lead / per conversation, enquiries, the welcome, handovers,
 *     workflow follow-ups, course interest, enrolments
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);

import Tenant from '../../models/Tenant';
import User from '../../models/User';
import Lead from '../../models/Lead';
import WhatsAppChatMessage from '../../models/WhatsAppChatMessage';
import WhatsAppTemplate from '../../models/WhatsAppTemplate';
import FollowUpReminder from '../../models/FollowUpReminder';
import { WorkflowSettings } from '../../models/Workflow';
import { BotConversation, HrEnquiry } from '../../models/AdmissionBot';
import { WebsiteCourse } from '../../models/WebsiteBatch';
import { applyChatStatuses } from '../../services/whatsAppChatStore';
import { costReport } from '../../services/workflow/costReport';

let tenantId = '';
let T: mongoose.Types.ObjectId;
let ownerId: any;
const now = new Date();
const ago = (days: number) => new Date(now.getTime() - days * 86400000);
let seq = 0;
const out = (phone: string, f: Record<string, any>) => WhatsAppChatMessage.create({ tenantId: T, phone, direction: 'out', kind: 'text', body: 'x', status: 'delivered', source: 'automation', wamid: `w${++seq}`, ...f } as any);

beforeAll(async () => {
  await startMongo();
  const t = await Tenant.create({ name: 'Cost Institute', slug: 'costs', domain: 'costs.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  T = t._id as any;
  ownerId = (await User.create({ tenantId, email: 'cost-admin@example.com', password: 'Passw0rd!xyz', firstName: 'Cas', lastName: 'M', role: 'TENANT_ADMIN' } as any))._id;
  await WorkflowSettings.create({ tenantId: T, costRates: { marketing: 1, utility: 0.2, authentication: 0.2, service: 0 } } as any);
  await WhatsAppTemplate.collection.insertOne({ tenantId: T, name: 'welcome_brochures', category: 'MARKETING', status: 'APPROVED' } as any);
  await WebsiteCourse.create({ tenantId, key: 'java_full_stack', name: 'Java', site: { published: true, title: 'Java Full Stack with AI' } } as any);

  // Phone A: the welcome template (reported marketing, charged) + 2 brochures (free service) — a lead.
  const a = await out('919111000001', { kind: 'template', templateName: 'welcome_brochures', wamid: 'wa-tpl' });
  await out('919111000001', { kind: 'document' });
  await out('919111000001', { kind: 'document' });
  // Phone B: a template with no report yet (estimated marketing), a staff reply, a failed one (not counted).
  await out('919111000002', { kind: 'template', templateName: 'welcome_brochures' });
  await out('919111000002', { source: 'chat' });
  await out('919111000002', { status: 'failed' });
  // Out of the period.
  await out('919111000003', { kind: 'template', templateName: 'welcome_brochures', createdAt: ago(40) });
  await WhatsAppChatMessage.create({ tenantId: T, phone: '919111000001', direction: 'in', kind: 'text', body: 'fees?', status: 'received', source: 'person' } as any);
  await WhatsAppChatMessage.create({ tenantId: T, phone: '919111000004', direction: 'in', kind: 'text', body: 'hiring?', status: 'received', source: 'person' } as any);
  expect(a).toBeTruthy();

  const lead = (name: string, extra: Record<string, any> = {}) => Lead.collection.insertOne({ tenantId: T, name, phone: `91911100${String(++seq).padStart(4, '0')}`, source: 'meta_form', assignedTo: ownerId, createdBy: ownerId, courseInterest: ['Java Full Stack with AI'], activities: [], customFields: {}, createdAt: now, updatedAt: now, archivedAt: null, ...extra } as any);
  await lead('Asha', { welcome: { status: 'completed', startedAt: now, templateSent: true, brochures: 2 } });
  await lead('Ravi', { welcome: { status: 'stopped', startedAt: now, templateSent: true, brochures: 0 }, milestones: { enrolledAt: now } });
  await BotConversation.create({ tenantId: T, phone: '919111000001', kind: 'admission', memory: { course: 'java_full_stack' }, outcome: 'handover', outcomeReason: 'Details collected and questions answered', handedOverAt: now, lastMessageAt: now } as any);
  await BotConversation.create({ tenantId: T, phone: '919111000004', kind: 'hr', memory: {}, outcome: 'hr', lastMessageAt: now } as any);
  await HrEnquiry.create({ tenantId: T, phone: '919111000004', message: 'hiring?' } as any);
  const fu = (status: string, scheduledAt: Date, key = 'wf:r:s') => FollowUpReminder.collection.insertOne({ tenantId: T, leadId: new mongoose.Types.ObjectId(), assignedTo: ownerId, createdBy: ownerId, type: 'call', title: 'Call', status, scheduledAt, automationKey: `${key}${++seq}`, createdAt: now } as any);
  await fu('completed', ago(1));
  await fu('scheduled', ago(1)); // overdue
  await fu('scheduled', new Date(now.getTime() + 86400000));
  await fu('scheduled', ago(1), 'manual:'); // not from a workflow
});
afterAll(stopMongo);

describe('Costs & usage', () => {
  it("Meta's delivery report sets the category and whether it is charged", async () => {
    await applyChatStatuses([
      { id: 'wa-tpl', status: 'delivered', pricing: { billable: true, category: 'marketing', pricing_model: 'PMP', type: 'regular' } },
      { id: 'w2', status: 'delivered', pricing: { billable: false, category: 'service', pricing_model: 'PMP', type: 'free_customer_service' } },
    ]);
    const m: any = await WhatsAppChatMessage.findOne({ wamid: 'wa-tpl' }).lean();
    expect(m.pricing).toMatchObject({ billable: true, category: 'marketing', model: 'PMP' });
    expect(((await WhatsAppChatMessage.findOne({ wamid: 'w2' }).lean()) as any).pricing.billable).toBe(false);
  });

  it('charges, senders, per lead / conversation, and everything the automation did', async () => {
    // Until a minute from now: the messages were saved after `now` (a slow database start must not drop them).
    const r = await costReport(tenantId, ago(30), new Date(Date.now() + 60_000));
    const cat = Object.fromEntries(r.whatsapp.byCategory.map((c) => [c.category, c]));
    expect(cat.marketing).toMatchObject({ messages: 2, billable: 2, estimated: 1, cost: 2 });
    expect(cat.service).toMatchObject({ messages: 3, billable: 0, cost: 0 });
    expect(r.whatsapp).toMatchObject({ total: 2, messages: 5, estimated: 3, conversations: 2, perLead: 1, perConversation: 1 });
    expect(r.whatsapp.bySender).toEqual([{ sender: 'Workflows & bot', messages: 4, cost: 2 }, { sender: 'Staff replies', messages: 1, cost: 0 }]);
    expect(r.enquiries).toMatchObject({ whatsapp: 2, botConversations: 1, newLeads: 2, hr: 1 });
    expect(r.welcome).toMatchObject({ started: 2, completed: 1, stopped: 1, templates: 2, brochures: 2 });
    expect(r.handover).toEqual({ total: 1, reasons: [{ reason: 'Details collected and questions answered', n: 1 }] });
    expect(r.followUps).toMatchObject({ total: 3, completed: 1, overdue: 1, open: 1 });
    expect(r.courses.bot).toEqual([{ course: 'Java Full Stack with AI', n: 1 }]);
    expect(r.courses.leads).toEqual([{ course: 'Java Full Stack with AI', n: 2 }]);
    expect(r.conversions).toEqual({ enrolled: 1, rate: 50, costPerEnrolment: 2 });
  });
});
