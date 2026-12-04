/**
 * "Keep this list open" and the builder's test run (2026-12-04):
 *   - after a list's branch sends its file and the workflow ends, a later tap on another option
 *     (or the same one) still sends that option's file — the list they already have keeps working
 *   - "Send the list again after each choice" re-sends it instead
 *   - a message that is not one of the options goes to other workflows, not to the open list
 *   - the list closes when its days are over, and when the workflow starts again
 *   - a fast test run shortens waits to seconds; Send message says why it was skipped
 * WhatsApp is replaced by a recorder (as in workflows.int.test.ts).
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);

const sent: { kind: string; to: string; body: string }[] = [];
const windowOpenFor = new Set<string>();
jest.mock('../../services/workflow/whatsapp', () => {
  const ten = (p: string) => String(p).replace(/\D/g, '').slice(-10);
  const closed = { ok: false, skipped: true, error: 'the 24-hour window is closed' };
  return {
    threadOf: async () => ({ automationOptOutAt: null }),
    windowOpen: async (_t: string, p: string) => windowOpenFor.has(ten(p)),
    setOptOut: async () => undefined,
    sendText: async (_t: string, p: string, body: string) => { if (!windowOpenFor.has(ten(p))) return closed; sent.push({ kind: 'text', to: ten(p), body }); return { ok: true }; },
    sendChoices: async (_t: string, p: string, q: string, opts: string[]) => { if (!windowOpenFor.has(ten(p))) return closed; sent.push({ kind: 'choices', to: ten(p), body: `${q} [${opts.join('|')}]` }); return { ok: true }; },
    sendMediaLink: async (_t: string, p: string, _k: string, url: string) => { sent.push({ kind: 'media', to: ten(p), body: url }); return { ok: true }; },
    sendTemplate: async (_t: string, p: string, id: string, values: string[]) => { sent.push({ kind: 'template', to: ten(p), body: `${id}:${values.join(',')}` }); return { ok: true }; },
    templateName: async () => 'tpl',
  };
});

import User from '../../models/User';
import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import { Workflow, WorkflowRun } from '../../models/Workflow';
import { fire, onInbound, resumeDue, hasLiveRun } from '../../services/workflow/engine';
import { cleanSteps, workflowProblems } from '../../services/workflow/shape';

let tenantId = '';
let ownerId: any;

async function makeLead(name: string, phone: string) {
  const r = await Lead.collection.insertOne({
    tenantId: new mongoose.Types.ObjectId(tenantId), name, phone, source: 'website', assignedTo: ownerId,
    createdBy: ownerId, courseInterest: [], activities: [], priority: 'warm', customFields: {}, createdAt: new Date(), updatedAt: new Date(),
  } as any);
  return r.insertedId;
}
const SETTINGS = { sendWindow: 'any', allowReentry: true, cooldownMinutes: 0, stopOnReply: false, runWhenHumanTakenOver: false, stopStageIds: [] };
const OPTIONS = ['Java', 'Python', 'Data Analytics', 'Testing'];
/** A list of 4 brochures; each option sends its own PDF and the workflow ends there. */
function brochureMenu(extra: Record<string, any> = {}) {
  return cleanSteps([
    { id: 'menu', type: 'ask_question', config: { question: 'Which brochure?', key: 'brochure', answerType: 'list', options: OPTIONS, acceptOther: false, keepOpenDays: 7, ...extra } },
    { type: 'paths', paths: OPTIONS.map((o) => ({ name: o, match: 'all', conditions: [{ field: 'answer.brochure', op: 'is', value: o }], steps: [{ type: 'send_media', config: { kind: 'document', url: `https://x.test/${o.split(' ')[0].toLowerCase()}.pdf` } }] })) },
  ]);
}
const media = () => sent.filter((x) => x.kind === 'media').map((x) => x.body);
const lists = () => sent.filter((x) => x.kind === 'choices');

beforeAll(async () => {
  await startMongo();
  await WorkflowRun.init();
  const t = await Tenant.create({ name: 'Menu Institute', slug: 'menus', domain: 'menus.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  ownerId = (await User.create({ tenantId, email: 'menu-admin@example.com', password: 'Passw0rd!xyz', firstName: 'Ravi', lastName: 'S', role: 'TENANT_ADMIN' } as any))._id;
});
afterAll(stopMongo);
beforeEach(() => { sent.length = 0; });
afterEach(async () => { await Workflow.updateMany({}, { $set: { status: 'paused' } }); });

describe('Keep this list open', () => {
  it('a later tap on another option — or the same one — still sends its file', async () => {
    const phone = '919200000001';
    windowOpenFor.add(phone.slice(-10));
    const lead = await makeLead('Kiran', phone);
    const wf = await Workflow.create({ tenantId, name: 'Brochures', status: 'active', trigger: { type: 'manual', config: {} }, steps: brochureMenu(), settings: SETTINGS });
    expect(workflowProblems(wf.toObject() as any)).toHaveLength(0);

    await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, leadId: lead });
    expect(lists()).toHaveLength(1);
    await onInbound(tenantId, phone, 'Kiran', 'Java');
    expect(media()).toEqual(['https://x.test/java.pdf']);
    let run: any = await WorkflowRun.findOne({ workflowId: wf._id }).lean();
    expect(run.status).toBe('waiting');
    expect(run.phase).toBe('menu');
    // The open list is not a conversation: the old bot may still talk to them.
    expect(await hasLiveRun(tenantId, phone)).toBe(false);

    await onInbound(tenantId, phone, 'Kiran', 'Data Analytics');
    await onInbound(tenantId, phone, 'Kiran', 'Java');
    expect(media()).toEqual(['https://x.test/java.pdf', 'https://x.test/data.pdf', 'https://x.test/java.pdf']);
    expect(lists()).toHaveLength(1); // nothing re-sent: the list they have keeps working

    // Something that is not an option is not swallowed by the list.
    const r = await onInbound(tenantId, phone, 'Kiran', 'what are the fees?');
    expect(r.answered).toBe(0);
    expect(media()).toHaveLength(3);

    // Days over → the list closes as completed.
    await WorkflowRun.updateOne({ _id: run._id }, { $set: { resumeAt: new Date(Date.now() - 1000) } });
    await resumeDue();
    run = await WorkflowRun.findById(run._id).lean();
    expect(run.status).toBe('completed');
    await onInbound(tenantId, phone, 'Kiran', 'Python');
    expect(media()).toHaveLength(3);
  });

  it('"Send the list again after each choice" re-sends it', async () => {
    const phone = '919200000002';
    windowOpenFor.add(phone.slice(-10));
    const lead = await makeLead('Meena', phone);
    const wf = await Workflow.create({ tenantId, name: 'Brochures again', status: 'active', trigger: { type: 'manual', config: {} }, steps: brochureMenu({ resendMenu: true }), settings: SETTINGS });
    await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, leadId: lead });
    await onInbound(tenantId, phone, 'Meena', 'Testing');
    expect(media()).toEqual(['https://x.test/testing.pdf']);
    expect(lists()).toHaveLength(2);
    await onInbound(tenantId, phone, 'Meena', '2'); // the option's number works too
    expect(media()).toEqual(['https://x.test/testing.pdf', 'https://x.test/python.pdf']);
    expect(lists()).toHaveLength(3);
  });

  it('without the setting the run ends after the first file (as before)', async () => {
    const phone = '919200000003';
    windowOpenFor.add(phone.slice(-10));
    const lead = await makeLead('Suresh', phone);
    const wf = await Workflow.create({ tenantId, name: 'Brochures once', status: 'active', trigger: { type: 'manual', config: {} }, steps: brochureMenu({ keepOpenDays: 0 }), settings: SETTINGS });
    await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, leadId: lead });
    await onInbound(tenantId, phone, 'Suresh', 'Java');
    const run: any = await WorkflowRun.findOne({ workflowId: wf._id }).lean();
    expect(run.status).toBe('completed');
  });

  it('starting the workflow again closes the old list', async () => {
    const phone = '919200000004';
    windowOpenFor.add(phone.slice(-10));
    const lead = await makeLead('Divya', phone);
    const wf = await Workflow.create({ tenantId, name: 'Brochures keyword', status: 'active', trigger: { type: 'message_received', config: { match: 'keywords', keywords: ['brochure'] } }, steps: brochureMenu(), settings: SETTINGS });
    await onInbound(tenantId, phone, 'Divya', 'brochure please');
    await onInbound(tenantId, phone, 'Divya', 'Java');
    expect(media()).toEqual(['https://x.test/java.pdf']);
    await onInbound(tenantId, phone, 'Divya', 'brochure');
    expect(lists()).toHaveLength(2); // a fresh list, not blocked by the open one
    const runs: any[] = await WorkflowRun.find({ workflowId: wf._id, leadId: lead }).sort({ createdAt: 1 }).lean();
    expect(runs.map((r) => r.status)).toEqual(['completed', 'waiting']);
  });
});

describe('Test run', () => {
  it('shortened waits finish by themselves within seconds', async () => {
    const phone = '919200000005';
    windowOpenFor.add(phone.slice(-10));
    const lead = await makeLead('Test Lead', phone);
    const wf = await Workflow.create({
      tenantId, name: 'Slow', status: 'draft', trigger: { type: 'lead_created', config: {} }, settings: SETTINGS,
      steps: cleanSteps([{ type: 'send_message', config: { text: 'Welcome!' } }, { type: 'wait', config: { amount: 2, unit: 'days' } }, { type: 'send_message', config: { text: 'Day 2' } }]),
    });
    await fire({ tenantId, type: 'lead_created', workflowId: String(wf._id), test: true, fastWaits: true, leadId: lead });
    expect(sent.map((x) => x.body)).toEqual(['Welcome!']);
    const end = Date.now() + 15_000;
    let run: any;
    while (Date.now() < end) { run = await WorkflowRun.findOne({ workflowId: wf._id }).lean(); if (run.status === 'completed') break; await new Promise((r) => setTimeout(r, 300)); }
    expect(run.status).toBe('completed');
    expect(sent.map((x) => x.body)).toEqual(['Welcome!', 'Day 2']);
    expect(run.log.some((l: any) => /a few seconds instead/.test(l.note))).toBe(true);
  });

  it('a welcome that cannot reach the lead says why', async () => {
    const lead = await makeLead('No Window', '919200000006');
    const wf = await Workflow.create({ tenantId, name: 'Welcome', status: 'draft', trigger: { type: 'lead_created', config: {} }, settings: SETTINGS, steps: cleanSteps([{ type: 'send_message', config: { text: 'Welcome!' } }]) });
    await fire({ tenantId, type: 'lead_created', workflowId: String(wf._id), test: true, leadId: lead });
    const run: any = await WorkflowRun.findOne({ workflowId: wf._id }).lean();
    const note = run.log.find((l: any) => l.type === 'send_message');
    expect(note.ok).toBe(false);
    expect(note.note).toMatch(/fallback template/);
  });
});

describe('Run another workflow', () => {
  const sub = (name: string, steps: any[], status = 'active') => Workflow.create({ tenantId, name, status, trigger: { type: 'manual', config: {} }, settings: SETTINGS, steps: cleanSteps(steps) });
  const texts = () => sent.filter((x) => x.kind === 'text').map((x) => x.body);

  it('"wait until it finishes" continues after the other workflow, with its answers', async () => {
    const phone = '919200000011';
    windowOpenFor.add(phone.slice(-10));
    const lead = await makeLead('Parent One', phone);
    const child = await sub('Ask course', [{ type: 'ask_question', config: { question: 'Course?', key: 'course_pick', answerType: 'buttons', options: ['Java', 'Python'] } }, { type: 'send_message', config: { text: 'Noted' } }]);
    const parent = await Workflow.create({
      tenantId, name: 'Parent', status: 'active', trigger: { type: 'manual', config: {} }, settings: SETTINGS,
      steps: cleanSteps([{ type: 'send_message', config: { text: 'Hi' } }, { type: 'run_workflow', config: { workflowId: String(child._id), mode: 'wait' } }, { type: 'send_message', config: { text: 'You chose {{answer.course_pick}}' } }]),
    });
    expect(workflowProblems(parent.toObject() as any)).toHaveLength(0);
    await fire({ tenantId, type: 'manual', workflowId: String(parent._id), test: true, leadId: lead });
    expect(texts()).toEqual(['Hi']);
    let p: any = await WorkflowRun.findOne({ workflowId: parent._id }).lean();
    expect(p.waitingFor).toBe('child');
    await onInbound(tenantId, phone, 'Parent One', 'Python');
    expect(texts()).toEqual(['Hi', 'Noted', 'You chose Python']);
    p = await WorkflowRun.findOne({ workflowId: parent._id }).lean();
    expect(p.status).toBe('completed');
  });

  it('"start it and carry on" does not wait', async () => {
    const phone = '919200000012';
    windowOpenFor.add(phone.slice(-10));
    const lead = await makeLead('Parent Two', phone);
    const child = await sub('Slow child', [{ type: 'wait', config: { amount: 1, unit: 'days' } }, { type: 'send_message', config: { text: 'Child later' } }]);
    const parent = await sub('Parent 2', [{ type: 'run_workflow', config: { workflowId: String(child._id), mode: 'continue' } }, { type: 'send_message', config: { text: 'Parent goes on' } }]);
    await fire({ tenantId, type: 'manual', workflowId: String(parent._id), test: true, leadId: lead });
    expect(texts()).toEqual(['Parent goes on']);
    const c: any = await WorkflowRun.findOne({ workflowId: child._id }).lean();
    expect(c.status).toBe('waiting');
  });

  it('A → B → A is skipped, a draft is skipped outside tests, and a workflow cannot run itself', async () => {
    const phone = '919200000013';
    windowOpenFor.add(phone.slice(-10));
    const lead = await makeLead('Loop', phone);
    const a = await sub('A', []);
    const b = await sub('B', [{ type: 'run_workflow', config: { workflowId: String(a._id), mode: 'wait' } }, { type: 'send_message', config: { text: 'B done' } }]);
    await Workflow.updateOne({ _id: a._id }, { $set: { steps: cleanSteps([{ type: 'run_workflow', config: { workflowId: String(b._id), mode: 'wait' } }, { type: 'send_message', config: { text: 'A done' } }]) } });
    await fire({ tenantId, type: 'manual', workflowId: String(a._id), test: true, leadId: lead });
    expect(texts()).toEqual(['B done', 'A done']);
    const bRun: any = await WorkflowRun.findOne({ workflowId: b._id }).lean();
    expect(bRun.log.some((l: any) => /cannot loop/.test(l.note))).toBe(true);

    const draft = await sub('Draft child', [{ type: 'send_message', config: { text: 'never' } }], 'draft');
    const live = await Workflow.create({ tenantId, name: 'Live parent', status: 'active', trigger: { type: 'lead_created', config: {} }, settings: SETTINGS, steps: cleanSteps([{ type: 'run_workflow', config: { workflowId: String(draft._id) } }]) });
    sent.length = 0;
    await fire({ tenantId, type: 'lead_created', leadId: lead, data: { source: 'website' } });
    expect(texts()).toEqual([]);
    const lr: any = await WorkflowRun.findOne({ workflowId: live._id }).lean();
    expect(lr.log.some((l: any) => /not switched on/.test(l.note))).toBe(true);

    const self = workflowProblems({ _id: a._id, trigger: { type: 'manual', config: {} }, steps: cleanSteps([{ type: 'run_workflow', config: { workflowId: String(a._id) } }, { type: 'run_workflow', config: {} }]) } as any).map((x) => x.message).join(' | ');
    expect(self).toMatch(/cannot run itself/);
    expect(self).toMatch(/Choose the workflow/);
  });
});
