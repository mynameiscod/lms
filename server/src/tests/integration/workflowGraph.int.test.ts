/**
 * Boxes and arrows (2026-12-04, services/workflow/graph.ts):
 *   - a question's options each have their own arrow; an arrow back to the question makes a menu
 *   - Paths: each path's arrow, and the step's own next as Else
 *   - any arrow may point at an earlier box; a loop without a wait is refused, a box entered too
 *     often stops the run
 *   - cleaning drops arrows to missing boxes and arrows for options that no longer exist
 *   - an older tree workflow becomes the same journey with the same step ids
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
import { fire, onInbound } from '../../services/workflow/engine';
import { cleanSteps, cleanWorkflowGraph, workflowProblems } from '../../services/workflow/shape';
import { flowOf, treeToGraph } from '../../services/workflow/graph';

let tenantId = '';
let ownerId: any;
const SETTINGS = { sendWindow: 'any', allowReentry: true, cooldownMinutes: 0, stopOnReply: false, runWhenHumanTakenOver: false, stopStageIds: [] };

async function makeLead(name: string, phone: string, extra: Record<string, any> = {}) {
  const r = await Lead.collection.insertOne({
    tenantId: new mongoose.Types.ObjectId(tenantId), name, phone, source: 'website', assignedTo: ownerId,
    createdBy: ownerId, courseInterest: [], activities: [], priority: 'warm', customFields: {}, createdAt: new Date(), updatedAt: new Date(), ...extra,
  } as any);
  return r.insertedId;
}
const graphWf = (name: string, graph: any) => Workflow.create({ tenantId, name, status: 'active', trigger: { type: 'manual', config: {} }, settings: SETTINGS, steps: [], graph: cleanWorkflowGraph(graph) });
const texts = () => sent.filter((x) => x.kind === 'text').map((x) => x.body);
const media = () => sent.filter((x) => x.kind === 'media').map((x) => x.body);

beforeAll(async () => {
  await startMongo();
  await WorkflowRun.init();
  const t = await Tenant.create({ name: 'Graph Institute', slug: 'graphs', domain: 'graphs.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  ownerId = (await User.create({ tenantId, email: 'graph-admin@example.com', password: 'Passw0rd!xyz', firstName: 'Lata', lastName: 'M', role: 'TENANT_ADMIN' } as any))._id;
});
afterAll(stopMongo);
beforeEach(() => { sent.length = 0; });
afterEach(async () => { await Workflow.updateMany({}, { $set: { status: 'paused' } }); });

describe('Boxes and arrows', () => {
  it('each option has its own arrow, and an arrow back to the question makes a menu', async () => {
    const phone = '919300000001';
    windowOpenFor.add(phone.slice(-10));
    const lead = await makeLead('Graph Menu', phone);
    const wf = await graphWf('Menu graph', {
      start: 'q',
      nodes: [
        { id: 'q', type: 'ask_question', config: { question: 'Pick', key: 'pick', answerType: 'list', options: ['Java', 'Python', 'Done'], acceptOther: false }, optionNext: { Java: 'fj', Python: 'fp', Done: 'bye' }, next: 'bye' },
        { id: 'fj', type: 'send_media', config: { kind: 'document', url: 'https://x.test/java.pdf' }, next: 'q' },
        { id: 'fp', type: 'send_media', config: { kind: 'document', url: 'https://x.test/python.pdf' }, next: 'q' },
        { id: 'bye', type: 'send_message', config: { text: 'Bye!' } },
      ],
    });
    expect(workflowProblems(wf.toObject() as any)).toEqual([]);
    await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, leadId: lead });
    await onInbound(tenantId, phone, 'G', 'Java');
    await onInbound(tenantId, phone, 'G', 'Python');
    await onInbound(tenantId, phone, 'G', 'Java');
    expect(media()).toEqual(['https://x.test/java.pdf', 'https://x.test/python.pdf', 'https://x.test/java.pdf']);
    expect(sent.filter((x) => x.kind === 'choices')).toHaveLength(4);
    await onInbound(tenantId, phone, 'G', 'Done');
    expect(texts()).toEqual(['Bye!']);
    const run: any = await WorkflowRun.findOne({ workflowId: wf._id }).lean();
    expect(run.status).toBe('completed');
  });

  it('Paths take their own arrows; no match takes Else; an arrow can go back to an earlier box', async () => {
    const phone = '919300000002';
    windowOpenFor.add(phone.slice(-10));
    const hot = await makeLead('Hot Lead', phone, { priority: 'hot' });
    const cold = await makeLead('Cold Lead', '919300000003', { priority: 'cold' });
    windowOpenFor.add('9300000003');
    const wf = await graphWf('Paths graph', {
      start: 'p',
      nodes: [
        { id: 'p', type: 'paths', config: {}, paths: [{ id: 'ph', name: 'Hot', match: 'all', conditions: [{ field: 'priority', op: 'is', value: 'hot' }], next: 'h' }], next: 'e' },
        { id: 'h', type: 'send_message', config: { text: 'Hot!' }, next: 'u' },
        { id: 'u', type: 'update_lead', config: { priority: 'cold' }, next: 'w' },
        // back to the Paths box: now cold, so it takes Else
        { id: 'w', type: 'wait', config: { amount: 1, unit: 'minutes' }, next: 'p' },
        { id: 'e', type: 'send_message', config: { text: 'Else' } },
      ],
    });
    expect(workflowProblems(wf.toObject() as any)).toEqual([]);
    await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, leadId: cold });
    expect(texts()).toEqual(['Else']);
    sent.length = 0;
    await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, fastWaits: true, leadId: hot });
    expect(texts()).toEqual(['Hot!']);
    const end = Date.now() + 12_000;
    while (Date.now() < end && texts().length < 2) await new Promise((r) => setTimeout(r, 200));
    expect(texts()).toEqual(['Hot!', 'Else']);
  });

  it('a box entered too often stops the run', async () => {
    const phone = '919300000004';
    windowOpenFor.add(phone.slice(-10));
    const lead = await makeLead('Looper', phone);
    const wf = await graphWf('Loop graph', {
      start: 'a',
      nodes: [
        { id: 'a', type: 'send_message', config: { text: 'again' }, next: 'w' },
        { id: 'w', type: 'wait', config: { amount: 1, unit: 'minutes' }, next: 'a' },
      ],
    });
    await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, leadId: lead });
    const run: any = await WorkflowRun.findOne({ workflowId: wf._id }).lean();
    expect(run.status).toBe('waiting');
    // Pretend it went round 100 times already.
    await WorkflowRun.updateOne({ _id: run._id }, { $set: { 'vars.visits.a': 100, resumeAt: new Date(Date.now() - 1000) } });
    const { resumeDue } = await import('../../services/workflow/engine');
    await resumeDue();
    const after: any = await WorkflowRun.findById(run._id).lean();
    expect(after.status).toBe('stopped');
    expect(after.endReason).toMatch(/looped 100 times/);
  });
});

describe('Checks and cleaning', () => {
  it('flags boxes nothing leads to and loops that never wait; a loop through a wait is fine', () => {
    const bad = workflowProblems({ trigger: { type: 'manual', config: {} }, steps: [], graph: cleanWorkflowGraph({
      start: 'a',
      nodes: [
        { id: 'a', type: 'send_message', config: { text: 'x' }, next: 'b' },
        { id: 'b', type: 'update_lead', config: { priority: 'hot' }, next: 'a' },
        { id: 'lonely', type: 'notify', config: { message: 'hi' } },
      ],
    }) } as any).map((p) => p.message).join(' | ');
    expect(bad).toMatch(/nothing leads to it/);
    expect(bad).toMatch(/never waits/);
    const ok = workflowProblems({ trigger: { type: 'manual', config: {} }, steps: [], graph: cleanWorkflowGraph({
      start: 'a', nodes: [{ id: 'a', type: 'send_message', config: { text: 'x' }, next: 'w' }, { id: 'w', type: 'wait', config: { amount: 1, unit: 'days' }, next: 'a' }],
    }) } as any);
    expect(ok).toEqual([]);
  });

  it('drops arrows to missing boxes, arrows for removed options, and arrows out of Stop', () => {
    const g = cleanWorkflowGraph({
      start: 'nope',
      nodes: [
        { id: 'q', type: 'ask_question', config: { question: 'Q', key: 'k', answerType: 'buttons', options: ['Yes', 'No'] }, optionNext: { Yes: 's', Maybe: 's', No: 'ghost' }, next: 'ghost' },
        { id: 's', type: 'stop', config: {}, next: 'q' },
        { type: 'not_a_step', config: {} },
      ],
    });
    expect(g.start).toBe('q');
    expect(g.nodes).toHaveLength(2);
    expect(g.nodes[0].optionNext).toEqual({ Yes: 's' });
    expect(g.nodes[0].next).toBeNull();
    expect(g.nodes[1].next).toBeNull();
  });

  it('an older tree workflow becomes the same journey with the same ids', () => {
    const steps = cleanSteps([
      { id: 's1', type: 'send_message', config: { text: 'Hi' } },
      { id: 'pp', type: 'paths', paths: [
        { id: 'pa', name: 'A', match: 'all', conditions: [{ field: 'source', op: 'is', value: 'meta' }], steps: [{ id: 'a1', type: 'send_message', config: { text: 'A' } }, { id: 'a2', type: 'stop', config: {} }] },
        { id: 'pb', name: 'B', match: 'all', conditions: [], steps: [] },
      ] },
      { id: 's3', type: 'send_message', config: { text: 'After' } },
    ]);
    const g = treeToGraph(steps);
    const by = Object.fromEntries(g.nodes.map((n) => [n.id, n]));
    expect(g.start).toBe('s1');
    expect(by.s1.next).toBe('pp');
    expect(by.pp.paths!.map((p) => p.next)).toEqual(['a1', 's3']); // an empty path goes on after the Paths step
    expect(by.pp.next).toBe('s3'); // no match → after the Paths step, as before
    expect(by.a1.next).toBe('a2');
    expect(by.a2.next).toBeNull(); // Stop
    expect(by.s3.next).toBeNull();
    expect(flowOf({ steps }).index.get('a1')!.number).toBe('2A.1'); // familiar numbers kept
  });
});
