/**
 * The canvas was retired (2026-12-05): boxes and arrows go back to a tree (graph.ts graphToTree).
 *   - a chain → steps in order, same ids
 *   - option arrows → the question + a "by answer" Paths step; an arrow back to the menu → Go back
 *   - Paths whose branches meet again → the shared part goes after the Paths step; Else → "Everyone else"
 *   - a branch that ends while others go on → Stop; boxes nothing leads to are reported
 *   - a converted brochure menu runs exactly like the canvas version did
 *   - a person waiting at a question inside a canvas run carries on after the conversion
 * WhatsApp is replaced by a recorder (as in workflowGraph.int.test.ts).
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
import { fire, onInbound } from '../../services/workflow/engine';
import { cleanWorkflowGraph, treeOf, workflowProblems, indexSteps } from '../../services/workflow/shape';
import { graphToTree } from '../../services/workflow/graph';

let tenantId = '';
let ownerId: any;
const SETTINGS = { sendWindow: 'any', allowReentry: true, cooldownMinutes: 0, stopOnReply: false, runWhenHumanTakenOver: false, stopStageIds: [] };
const media = () => sent.filter((x) => x.kind === 'media').map((x) => x.body);
const texts = () => sent.filter((x) => x.kind === 'text').map((x) => x.body);

async function makeLead(name: string, phone: string) {
  const r = await Lead.collection.insertOne({
    tenantId: new mongoose.Types.ObjectId(tenantId), name, phone, source: 'website', assignedTo: ownerId,
    createdBy: ownerId, courseInterest: [], activities: [], priority: 'warm', customFields: {}, createdAt: new Date(), updatedAt: new Date(),
  } as any);
  return r.insertedId;
}

const MENU = {
  start: 'q',
  nodes: [
    { id: 'q', type: 'ask_question', config: { question: 'Pick', key: 'pick', answerType: 'list', options: ['Java', 'Python', 'Done'], acceptOther: false }, optionNext: { Java: 'fj', Python: 'fp', Done: 'bye' }, next: 'bye' },
    { id: 'fj', type: 'send_media', config: { kind: 'document', url: 'https://x.test/java.pdf' }, next: 'q' },
    { id: 'fp', type: 'send_media', config: { kind: 'document', url: 'https://x.test/python.pdf' }, next: 'q' },
    { id: 'bye', type: 'send_message', config: { text: 'Bye!' } },
  ],
};

beforeAll(async () => {
  await startMongo();
  await WorkflowRun.init();
  const t = await Tenant.create({ name: 'Tree Institute', slug: 'trees', domain: 'trees.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  ownerId = (await User.create({ tenantId, email: 'tree-admin@example.com', password: 'Passw0rd!xyz', firstName: 'Tara', lastName: 'M', role: 'TENANT_ADMIN' } as any))._id;
});
afterAll(stopMongo);
beforeEach(() => { sent.length = 0; });
afterEach(async () => { await Workflow.updateMany({}, { $set: { status: 'paused' } }); });

describe('Boxes and arrows → steps', () => {
  it('a chain stays in order with the same ids', () => {
    const { steps, dropped } = graphToTree(cleanWorkflowGraph({ start: 'a', nodes: [
      { id: 'c', type: 'notify', config: { message: 'x' } },
      { id: 'a', type: 'send_message', config: { text: 'hi' }, next: 'b' },
      { id: 'b', type: 'wait', config: { amount: 1, unit: 'days' }, next: 'c' },
    ] }));
    expect(steps.map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(dropped).toEqual([]);
  });

  it('option arrows become a "by answer" Paths step, and arrows back to the menu become Go back', () => {
    const { steps, added } = graphToTree(cleanWorkflowGraph(MENU));
    expect(steps.map((s) => s.type)).toEqual(['ask_question', 'paths', 'send_message']);
    expect(steps[2].id).toBe('bye'); // where the options meet again
    const paths = steps[1].paths!;
    expect(paths.map((p) => p.name)).toEqual(['Java', 'Python', 'Done']);
    expect(paths[0].conditions).toEqual([{ field: 'answer.pick', op: 'is', value: 'Java' }]);
    expect(paths[0].steps.map((s) => s.type)).toEqual(['send_media', 'goto']);
    expect(paths[0].steps[0].id).toBe('fj');
    expect(paths[0].steps[1].config.targetId).toBe('q');
    expect(paths[2].steps).toEqual([]); // Done goes straight on to "Bye!"
    expect(added).toEqual({ gotos: 2, answerPaths: 1, stops: 0 });
  });

  it('Paths: shared steps go after it, Else becomes "Everyone else", a branch that ends gets Stop', () => {
    const { steps } = graphToTree(cleanWorkflowGraph({ start: 'p', nodes: [
      { id: 'p', type: 'paths', config: {}, paths: [
        { id: 'pa', name: 'Hot', match: 'all', conditions: [{ field: 'lead.priority', op: 'is', value: 'hot' }], next: 'h' },
        { id: 'pb', name: 'Cold', match: 'all', conditions: [{ field: 'lead.priority', op: 'is', value: 'cold' }], next: null },
      ], next: 'e' },
      { id: 'h', type: 'send_message', config: { text: 'Hot' }, next: 'j' },
      { id: 'e', type: 'send_message', config: { text: 'Else' }, next: 'j' },
      { id: 'j', type: 'notify', config: { message: 'done' } },
    ] }));
    expect(steps.map((s) => s.id)).toEqual(['p', 'j']);
    const [hot, cold, other] = steps[0].paths!;
    expect(hot.steps.map((s) => s.id)).toEqual(['h']);
    expect(cold.steps.map((s) => s.type)).toEqual(['stop']); // ended on the canvas, so it must not fall into "done"
    expect(other.name).toBe('Everyone else');
    expect(other.conditions).toEqual([]);
    expect(other.steps.map((s) => s.id)).toEqual(['e']);
    expect(indexSteps(steps).get('h')!.next).toBe('j');
  });

  it('an arrow across to a box in another branch becomes Go back; lonely boxes are reported', () => {
    const { steps, dropped } = graphToTree(cleanWorkflowGraph({ start: 'p', nodes: [
      { id: 'p', type: 'paths', config: {}, paths: [{ id: 'pa', name: 'A', match: 'all', conditions: [{ field: 'lead.source', op: 'is', value: 'meta' }], next: 'a1' }], next: 'b1' },
      { id: 'a1', type: 'send_message', config: { text: 'A' }, next: 'b2' },
      { id: 'b1', type: 'send_message', config: { text: 'B' }, next: 'b2' },
      { id: 'b2', type: 'wait', config: { amount: 1, unit: 'days' }, next: 'a1' },
      { id: 'alone', type: 'notify', config: { message: 'x' } },
    ] }));
    expect(dropped).toEqual([{ id: 'alone', type: 'notify' }]);
    const ids = JSON.stringify(steps);
    for (const id of ['p', 'a1', 'b1', 'b2']) expect(ids).toContain(`"id":"${id}"`);
    expect(ids).toContain('"type":"goto"');
  });

  it('a converted brochure menu runs exactly like the canvas one did', async () => {
    const phone = '919400000001';
    windowOpenFor.add(phone.slice(-10));
    const lead = await makeLead('Menu Tree', phone);
    const steps = treeOf({ graph: cleanWorkflowGraph(MENU) }).steps;
    const wf = await Workflow.create({ tenantId, name: 'Converted menu', status: 'active', trigger: { type: 'manual', config: {} }, settings: SETTINGS, steps, graph: null });
    expect(workflowProblems(wf.toObject() as any)).toEqual([]);
    await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, leadId: lead });
    await onInbound(tenantId, phone, 'M', 'Java');
    await onInbound(tenantId, phone, 'M', 'Python');
    await onInbound(tenantId, phone, 'M', 'Java');
    expect(media()).toEqual(['https://x.test/java.pdf', 'https://x.test/python.pdf', 'https://x.test/java.pdf']);
    await onInbound(tenantId, phone, 'M', 'Done');
    expect(texts()).toEqual(['Bye!']);
    const run: any = await WorkflowRun.findOne({ workflowId: wf._id }).lean();
    expect(run.status).toBe('completed');
  });

  it('someone waiting at the question in a canvas run carries on after the conversion', async () => {
    const phone = '919400000002';
    windowOpenFor.add(phone.slice(-10));
    const lead = await makeLead('Mid Run', phone);
    const wf = await Workflow.create({ tenantId, name: 'Canvas menu', status: 'active', trigger: { type: 'manual', config: {} }, settings: SETTINGS, steps: [], graph: cleanWorkflowGraph(MENU) });
    await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, leadId: lead });
    const before: any = await WorkflowRun.findOne({ workflowId: wf._id }).lean();
    expect(before.status).toBe('waiting');
    expect(before.stepId).toBe('q');
    // The script's --apply:
    const { steps } = treeOf(wf.toObject() as any);
    await Workflow.updateOne({ _id: wf._id }, { $set: { steps, graph: null, graphBackup: wf.graph } });
    await onInbound(tenantId, phone, 'M', 'Python');
    expect(media()).toEqual(['https://x.test/python.pdf']);
    await onInbound(tenantId, phone, 'M', 'Done');
    expect(texts()).toEqual(['Bye!']);
  });
});
