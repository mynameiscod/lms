/**
 * Questions with more text than WhatsApp's button / list limits (2026-12-05):
 *   - "Numbered options": one text message, "1. … 2. …", any length; the reply is the number or the words
 *   - a list option's "More about it" goes under the row (Meta: 72 characters)
 *   - a button's "More about it" goes into the message above the buttons
 *   - the checks: numbered ≤ 200 characters each; question + button extras ≤ 1,024
 * WhatsApp is replaced by a recorder.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);

const sent: { kind: string; to: string; body: string; extra?: any }[] = [];
jest.mock('../../services/workflow/whatsapp', () => {
  const ten = (p: string) => String(p).replace(/\D/g, '').slice(-10);
  return {
    threadOf: async () => ({ automationOptOutAt: null }),
    windowOpen: async () => true,
    setOptOut: async () => undefined,
    sendText: async (_t: string, p: string, body: string) => { sent.push({ kind: 'text', to: ten(p), body }); return { ok: true }; },
    sendChoices: async (_t: string, p: string, q: string, opts: string[], kind: string, _btn?: string, descriptions?: string[]) => { sent.push({ kind, to: ten(p), body: q, extra: { opts, descriptions } }); return { ok: true }; },
    sendMediaLink: async (_t: string, p: string, _k: string, url: string) => { sent.push({ kind: 'media', to: ten(p), body: url }); return { ok: true }; },
    sendTemplate: async () => ({ ok: true }),
    templateName: async () => 'tpl',
  };
});

import User from '../../models/User';
import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import { Workflow, WorkflowRun } from '../../models/Workflow';
import { fire, onInbound } from '../../services/workflow/engine';
import { cleanSteps, stepProblems } from '../../services/workflow/shape';

let tenantId = '';
let ownerId: any;
const SETTINGS = { sendWindow: 'any', allowReentry: true, cooldownMinutes: 0, stopOnReply: false, runWhenHumanTakenOver: false, stopStageIds: [] };
const LONG = ['Java Full Stack — 6 months, with placement support', 'Python Full Stack — weekend batch for working people', 'Forward Deployed Engineering (FDE)'];

async function makeLead(name: string, phone: string) {
  const r = await Lead.collection.insertOne({
    tenantId: new mongoose.Types.ObjectId(tenantId), name, phone, source: 'website', assignedTo: ownerId,
    createdBy: ownerId, courseInterest: [], activities: [], priority: 'warm', customFields: {}, createdAt: new Date(), updatedAt: new Date(),
  } as any);
  return r.insertedId;
}
async function runOne(name: string, phone: string, ask: Record<string, any>) {
  const lead = await makeLead(name, phone);
  const steps = cleanSteps([
    { id: 'q', type: 'ask_question', config: { question: 'Which course?', key: 'course', timeoutHours: 24, ...ask } },
    { id: 'p', type: 'paths', paths: LONG.map((o, i) => ({ id: `p${i}`, name: `P${i}`, match: 'all', conditions: [{ field: 'answer.course', op: 'is', value: ask.options?.[i] ?? o }], steps: [{ id: `m${i}`, type: 'send_message', config: { text: `Picked ${i + 1}` } }] })) },
  ]);
  const wf = await Workflow.create({ tenantId, name, status: 'active', trigger: { type: 'manual', config: {} }, settings: SETTINGS, steps });
  await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, leadId: lead });
  return wf;
}

beforeAll(async () => {
  await startMongo();
  await WorkflowRun.init();
  const t = await Tenant.create({ name: 'Options Institute', slug: 'options', domain: 'options.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  ownerId = (await User.create({ tenantId, email: 'options-admin@example.com', password: 'Passw0rd!xyz', firstName: 'Opal', lastName: 'M', role: 'TENANT_ADMIN' } as any))._id;
});
afterAll(stopMongo);
beforeEach(() => { sent.length = 0; });

describe('Longer option text', () => {
  it('numbered options go as one message with no length limit; the number or the words answer it', async () => {
    const phone = '919500000001';
    await runOne('Numbered', phone, { answerType: 'numbered', options: LONG });
    expect(sent[0].kind).toBe('text');
    expect(sent[0].body).toBe(`Which course?\n\n1. ${LONG[0]}\n2. ${LONG[1]}\n3. ${LONG[2]}\n\nReply with the number.`);
    await onInbound(tenantId, phone, 'N', '2');
    expect(sent[1].body).toBe('Picked 2');

    sent.length = 0;
    const phone2 = '919500000002';
    await runOne('Numbered words', phone2, { answerType: 'numbered', options: LONG });
    await onInbound(tenantId, phone2, 'N', 'forward deployed engineering (fde)');
    expect(sent[1].body).toBe('Picked 3');
  });

  it('a list option shows its "More about it" under the row', async () => {
    await runOne('List', '919500000003', { answerType: 'list', options: ['Java FS', 'Python FS', 'FDE'], optionDetails: ['6 months, placement support', '', 'Forward Deployed Engineering'] });
    expect(sent[0].kind).toBe('list');
    expect(sent[0].extra.opts).toEqual(['Java FS', 'Python FS', 'FDE']);
    expect(sent[0].extra.descriptions).toEqual(['6 months, placement support', '', 'Forward Deployed Engineering']);
  });

  it('buttons put their "More about it" in the message above the buttons', async () => {
    await runOne('Buttons', '919500000004', { answerType: 'buttons', options: ['Java FS', 'Python FS'], optionDetails: ['6 months, placement support', ''] });
    expect(sent[0].kind).toBe('buttons');
    expect(sent[0].body).toBe('Which course?\n\n• Java FS: 6 months, placement support');
  });

  it('checks the limits', () => {
    const p = (c: any) => stepProblems({ type: 'ask_question', config: { question: 'Q?', key: 'k', ...c } });
    expect(p({ answerType: 'numbered', options: LONG })).toEqual([]);
    expect(p({ answerType: 'numbered', options: ['x'.repeat(201)] }).join()).toMatch(/at most 200/);
    expect(p({ answerType: 'list', options: ['A very long list option title'] }).join()).toMatch(/More about it/);
    expect(p({ answerType: 'buttons', question: 'q'.repeat(1000), options: ['A'], optionDetails: ['d'.repeat(40)] }).join()).toMatch(/1,024/);
  });
});
