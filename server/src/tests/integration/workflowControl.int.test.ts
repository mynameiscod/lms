/**
 * Conversation control (services/workflow/control.ts, inboundQueue.ts — 2026-12-05):
 *   - off (the default): nothing changes
 *   - the enquiry's message limit counts every conversation workflow together; at the limit the chat
 *     stops, the counsellor is told, nothing new starts; the closing message may still go; resume clears it
 *   - a workflow's own limit
 *   - one owner: a run waiting for their answer owns the chat; another conversation run is held back;
 *     a run waiting on a timer does not own it
 *   - a counsellor's chat: conversation workflows held, reminders still go
 *   - "pause all automation"
 *   - send keys: the same run + send number never sends twice
 *   - the inbound queue: in order, once, even with two drains at once; waits while a workflow is sending
 * WhatsApp is replaced by a recorder.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);

const sent: { kind: string; to: string; body: string }[] = [];
jest.mock('../../services/workflow/whatsapp', () => {
  const ten = (p: string) => String(p).replace(/\D/g, '').slice(-10);
  const out = (kind: string) => async (_t: string, p: string, body: any) => { sent.push({ kind, to: ten(p), body: String(body) }); return { ok: true }; };
  return {
    threadOf: async () => ({ automationOptOutAt: null }),
    windowOpen: async () => true,
    setOptOut: async () => undefined,
    sendText: out('text'),
    sendChoices: async (_t: string, p: string, q: string) => { sent.push({ kind: 'choices', to: ten(p), body: q }); return { ok: true }; },
    sendMediaLink: async (_t: string, p: string, _k: string, url: string) => { sent.push({ kind: 'media', to: ten(p), body: url }); return { ok: true }; },
    sendTemplate: async (_t: string, p: string, id: string) => { sent.push({ kind: 'template', to: ten(p), body: id }); return { ok: true }; },
    templateName: async () => 'tpl',
  };
});

import User from '../../models/User';
import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import WhatsAppThread from '../../models/WhatsAppThread';
import WhatsAppChatMessage from '../../models/WhatsAppChatMessage';
import AutomationSend from '../../models/AutomationSend';
import Notification from '../../models/Notification';
import { Workflow, WorkflowRun, WorkflowSettings } from '../../models/Workflow';
import { fire, onInbound } from '../../services/workflow/engine';
import { cleanSteps } from '../../services/workflow/shape';
import { forgetControl, gate, resumeChat } from '../../services/workflow/control';
import { drainInbound, setRouter, queueInbound } from '../../services/workflow/inboundQueue';

let tenantId = '';
let ownerId: any;
const SETTINGS = { sendWindow: 'any', allowReentry: true, cooldownMinutes: 0, stopOnReply: false, runWhenHumanTakenOver: false, stopStageIds: [] };
const to = (phone: string) => sent.filter((x) => x.to === phone.slice(-10)).map((x) => x.body);
const msg = (id: string, text: string) => ({ id, type: 'send_message', config: { text } });

async function control(c: Record<string, any>) {
  await WorkflowSettings.updateOne({ tenantId: new mongoose.Types.ObjectId(tenantId) }, { $set: { control: { enabled: true, paused: false, maxPerEnquiry: 8, enquiryResetDays: 7, ...c } } }, { upsert: true });
  forgetControl(tenantId);
}
async function makeLead(name: string, phone: string) {
  const r = await Lead.collection.insertOne({
    tenantId: new mongoose.Types.ObjectId(tenantId), name, phone, source: 'website', assignedTo: ownerId,
    createdBy: ownerId, courseInterest: [], activities: [], priority: 'warm', customFields: {}, createdAt: new Date(), updatedAt: new Date(),
  } as any);
  return r.insertedId;
}
const wfOf = (name: string, trigger: string, steps: any[], settings: Record<string, any> = {}) =>
  Workflow.create({ tenantId, name, status: 'active', trigger: { type: trigger, config: {} }, settings: { ...SETTINGS, ...settings }, steps: cleanSteps(steps) });

beforeAll(async () => {
  await startMongo();
  await WorkflowRun.init();
  await AutomationSend.init();
  const t = await Tenant.create({ name: 'Control Institute', slug: 'control', domain: 'control.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  ownerId = (await User.create({ tenantId, email: 'control-admin@example.com', password: 'Passw0rd!xyz', firstName: 'Cora', lastName: 'M', role: 'TENANT_ADMIN' } as any))._id;
});
afterAll(stopMongo);
beforeEach(() => { sent.length = 0; });
afterEach(async () => { await Workflow.updateMany({}, { $set: { status: 'paused' } }); await WorkflowSettings.deleteMany({}); forgetControl(tenantId); });

describe('Conversation control', () => {
  it('off (the default): every message goes, nothing is counted', async () => {
    const phone = '919600000001';
    const lead = await makeLead('Off', phone);
    const wf = await wfOf('Off', 'lead_created', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => msg(`m${i}`, `M${i}`)));
    await fire({ tenantId, type: 'lead_created', workflowId: String(wf._id), test: true, leadId: lead });
    expect(to(phone)).toHaveLength(10);
    expect(await AutomationSend.countDocuments({ phone })).toBe(0);
  });

  it('the enquiry limit counts all conversation workflows; then the chat stops and the counsellor is told', async () => {
    await control({ maxPerEnquiry: 3 });
    const phone = '919600000002';
    const lead = await makeLead('Limit', phone);
    const welcome = await wfOf('Welcome', 'lead_created', [msg('w1', 'Welcome'), msg('w2', 'Brochures')]);
    await fire({ tenantId, type: 'lead_created', data: { source: 'website' }, leadId: lead });
    expect(to(phone)).toEqual(['Welcome', 'Brochures']);
    const bot = await wfOf('Bot', 'message_received', [msg('b1', 'Answer 1'), msg('b2', 'Answer 2'), { id: 'h', type: 'handoff', config: { to: 'owner', message: 'A counsellor will call you' } }]);
    await onInbound(tenantId, phone, 'L', 'fees?');
    // 3rd message allowed, 4th held at the limit; the closing (handoff) message still goes.
    expect(to(phone)).toEqual(['Welcome', 'Brochures', 'Answer 1', 'A counsellor will call you']);
    const t: any = await WhatsAppThread.findOne({ phone }).lean();
    expect(t.automation.stoppedAt).toBeTruthy();
    expect(t.automation.stoppedReason).toMatch(/reached 3/);
    expect(await Notification.countDocuments({ title: /Limit needs a person/ })).toBeGreaterThan(0);
    const run: any = await WorkflowRun.findOne({ workflowId: bot._id }).lean();
    expect(run.log.map((l: any) => l.note).join(' | ')).toMatch(/Held back: this enquiry has had its 3 automatic messages/);

    // Nothing new starts on a stopped chat …
    sent.length = 0;
    await WhatsAppThread.updateOne({ phone }, { $set: { botPaused: false } });
    await onInbound(tenantId, phone, 'L', 'hello again');
    expect(to(phone)).toEqual([]);
    // … until a person resumes it.
    await resumeChat(tenantId, phone);
    await onInbound(tenantId, phone, 'L', 'hello again');
    expect(to(phone)).toEqual(['Answer 1', 'Answer 2', 'A counsellor will call you']);
    expect(welcome).toBeTruthy();
  });

  it("a workflow's own limit", async () => {
    await control({});
    const phone = '919600000003';
    const lead = await makeLead('Own limit', phone);
    const wf = await wfOf('Two only', 'lead_created', [msg('a', 'A'), msg('b', 'B'), msg('c', 'C')], { maxMessages: 2 });
    await fire({ tenantId, type: 'lead_created', workflowId: String(wf._id), test: true, leadId: lead });
    expect(to(phone)).toEqual(['A', 'B']);
  });

  it('one owner: a run waiting for their answer holds the chat; a run waiting on a timer does not', async () => {
    await control({});
    const phone = '919600000004';
    const lead = await makeLead('Owner', phone);
    const welcome = await wfOf('Welcome Q', 'lead_created', [
      msg('w1', 'Welcome'),
      { id: 'q', type: 'ask_question', config: { question: 'Which course?', key: 'course', answerType: 'text', timeoutHours: 24 } },
    ]);
    await fire({ tenantId, type: 'lead_created', data: { source: 'website' }, leadId: lead });
    expect(to(phone)).toEqual(['Welcome', 'Which course?']);
    const other = await wfOf('Other bot', 'message_received', [msg('o1', 'Other bot reply')]);
    await fire({ tenantId, type: 'message_received', phone, data: { text: 'x' }, workflowId: String(other._id), test: false });
    expect(to(phone)).toEqual(['Welcome', 'Which course?']);
    const run: any = await WorkflowRun.findOne({ workflowId: other._id }).lean();
    expect(run.log.map((l: any) => l.note).join(' | ')).toMatch(/"Welcome Q" is talking to them/);

    // A run that only waits on a timer does not hold the chat.
    sent.length = 0;
    const phone2 = '919600000005';
    const lead2 = await makeLead('Timer', phone2);
    await wfOf('Follow-up later', 'lead_created', [msg('f1', 'Hi'), { id: 'w', type: 'wait', config: { amount: 2, unit: 'days' } }, msg('f2', 'Two days later')]);
    await Workflow.updateOne({ _id: welcome._id }, { $set: { status: 'paused' } });
    await fire({ tenantId, type: 'lead_created', data: { source: 'website' }, leadId: lead2 });
    await fire({ tenantId, type: 'message_received', phone: phone2, data: { text: 'x' }, workflowId: String(other._id) });
    expect(to(phone2)).toEqual(['Hi', 'Other bot reply']);
  });

  it("a counsellor's chat: conversation workflows are held, reminders still go", async () => {
    await control({});
    const phone = '919600000006';
    const lead = await makeLead('Human', phone);
    await WhatsAppThread.updateOne({ tenantId: new mongoose.Types.ObjectId(tenantId), phone }, { $set: { botPaused: true } }, { upsert: true });
    const chat = await wfOf('Chatty', 'lead_created', [msg('c', 'Chatty')]);
    const reminder = await wfOf('Reminder', 'stage_changed', [msg('r', 'Reminder')]);
    await fire({ tenantId, type: 'lead_created', workflowId: String(chat._id), test: true, leadId: lead });
    await fire({ tenantId, type: 'stage_changed', workflowId: String(reminder._id), test: true, leadId: lead });
    expect(to(phone)).toEqual(['Reminder']);
  });

  it('"pause all automation" holds every message', async () => {
    await control({ paused: true });
    const phone = '919600000007';
    const lead = await makeLead('Paused', phone);
    const wf = await wfOf('Any', 'stage_changed', [msg('p', 'P')]);
    await fire({ tenantId, type: 'stage_changed', workflowId: String(wf._id), test: true, leadId: lead });
    expect(to(phone)).toEqual([]);
  });

  it('the same run and send number never send twice (a retry after a restart)', async () => {
    await control({});
    const runId = new mongoose.Types.ObjectId();
    const g = { tenantId, phone: '919600000008', runId, workflowId: new mongoose.Types.ObjectId(), workflowName: 'W', triggerType: 'stage_changed', runSent: 0 };
    const a: any = await gate(g);
    expect(a.ok).toBe(true);
    const b: any = await gate(g);
    expect(b.ok).toBe(false);
    expect(b.duplicate).toBe(true);
  });
});

describe('The inbound queue', () => {
  const handled: string[] = [];
  beforeAll(() => setRouter(async (m: any) => { handled.push(m.bot.text); await new Promise((r) => setTimeout(r, 20)); }));
  afterAll(() => setRouter(null));
  beforeEach(() => { handled.length = 0; });

  async function inbound(phone: string, text: string, i: number) {
    const m = await WhatsAppChatMessage.create({ tenantId, phone, direction: 'in', kind: 'text', body: text, wamid: `wamid.${phone}.${i}`, createdAt: new Date(Date.now() + i) } as any);
    await queueInbound(m._id, { text, from: phone, phoneNumberId: 'PN1' });
  }

  it('handles a burst in order, once, even with two drains at the same moment', async () => {
    const phone = '919600000010';
    await WhatsAppThread.create({ tenantId, phone } as any);
    for (let i = 1; i <= 5; i++) await inbound(phone, `m${i}`, i);
    const [a, b] = await Promise.all([drainInbound(tenantId, phone), drainInbound(tenantId, phone)]);
    expect(a + b).toBe(5);
    expect(handled).toEqual(['m1', 'm2', 'm3', 'm4', 'm5']);
    expect(await drainInbound(tenantId, phone)).toBe(0);
    expect(await WhatsAppChatMessage.countDocuments({ phone, 'bot.status': 'done' })).toBe(5);
  });

  it('the real routing: a queued message reaches the workflows, in order, and only once', async () => {
    setRouter(null); // the webhook controller's own routing
    process.env.DEFAULT_TENANT_ID = tenantId;
    process.env.WHATSAPP_ACCESS_TOKEN = 'test-token';
    try {
      const phone = '919600000012';
      await makeLead('Routed', phone);
      await wfOf('Echo', 'message_received', [{ id: 'e', type: 'send_message', config: { text: 'Got: {{message}}' } }]);
      await WhatsAppThread.create({ tenantId, phone } as any);
      await inbound(phone, 'first', 1);
      await inbound(phone, 'second', 2);
      expect(await drainInbound(tenantId, phone)).toBe(2);
      expect(to(phone)).toEqual(['Got: first', 'Got: second']);
      expect(await drainInbound(tenantId, phone)).toBe(0);
      expect(to(phone)).toHaveLength(2);
    } finally {
      delete process.env.DEFAULT_TENANT_ID;
      delete process.env.WHATSAPP_ACCESS_TOKEN;
      setRouter(async (m: any) => { handled.push(m.bot.text); });
    }
  });

  it('with control on, waits while a workflow is still sending to them, then goes on', async () => {
    await control({});
    const phone = '919600000011';
    await WhatsAppThread.create({ tenantId, phone } as any);
    const run = await WorkflowRun.create({ tenantId, workflowId: new mongoose.Types.ObjectId(), phone, dedupeKey: 'busy', status: 'running', lockedAt: new Date(), vars: {} });
    await inbound(phone, 'reply during brochures', 1);
    expect(await drainInbound(tenantId, phone)).toBe(0);
    expect(handled).toEqual([]);
    await WorkflowRun.updateOne({ _id: run._id }, { $set: { status: 'completed' } });
    expect(await drainInbound(tenantId, phone)).toBe(1);
    expect(handled).toEqual(['reply during brochures']);
  });
});
