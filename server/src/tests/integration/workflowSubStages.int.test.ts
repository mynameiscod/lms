/**
 * Sub-stages, "Go back to a step" and the old automatic messages (2026-12-02):
 *   - a counsellor setting Contacted → Call not answered starts a workflow picked on that sub-stage,
 *     also when the lead was already in Contacted; stage-only workflows still start only on a real
 *     stage change
 *   - update_lead sets a sub-stage; "stop on sub-stage" ends a run
 *   - goto re-asks a menu question and stops looping at its limit
 *   - the old-bot switches turn the qualification bot, source welcomes and the drip off (the drip
 *     no longer falls back to its default messages when switched off)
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
import LeadStage from '../../models/LeadStage';
import LeadSubStage from '../../models/LeadSubStage';
import QualificationQuestionConfig from '../../models/QualificationQuestionConfig';
import LeadSourceConfig from '../../models/LeadSourceConfig';
import WhatsAppDripConfig from '../../models/WhatsAppDripConfig';
import { Workflow, WorkflowRun } from '../../models/Workflow';
import { fire, onInbound } from '../../services/workflow/engine';
import { cleanSteps, workflowProblems } from '../../services/workflow/shape';
import { changeStage } from '../../services/leadLifecycleService';
import { getOldBots, setOldBots } from '../../services/workflow/oldBots';

let tenantId = '';
let ownerId: any;
let newStage: any, contacted: any, interested: any;
let cna: any, busy: any;
const TPL = new mongoose.Types.ObjectId().toString();
const ADMIN = () => ({ id: String(ownerId), role: 'TENANT_ADMIN' });

async function makeLead(name: string, phone: string, stageId: any = newStage, subStageId: any = undefined) {
  const r = await Lead.collection.insertOne({
    tenantId: new mongoose.Types.ObjectId(tenantId), name, phone, source: 'website', stageId, ...(subStageId ? { subStageId } : {}), assignedTo: ownerId,
    createdBy: ownerId, courseInterest: [], activities: [], priority: 'warm', customFields: {}, createdAt: new Date(), updatedAt: new Date(),
  } as any);
  return r.insertedId;
}
async function workflow(over: any) {
  return Workflow.create({
    tenantId, name: over.name || 'wf', status: 'active', trigger: over.trigger, steps: cleanSteps(over.steps),
    settings: { sendWindow: 'any', allowReentry: true, cooldownMinutes: 0, stopOnReply: false, runWhenHumanTakenOver: false, stopStageIds: [], ...(over.settings || {}) },
  });
}
const runsOf = (workflowId: any, leadId: any) => WorkflowRun.find({ workflowId, leadId }).lean() as Promise<any[]>;
/** changeStage starts workflows in the background — wait for it. */
async function until(check: () => Promise<boolean>, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await check()) return true; await new Promise((r) => setTimeout(r, 50)); }
  return false;
}
const settle = () => new Promise((r) => setTimeout(r, 400));

beforeAll(async () => {
  await startMongo();
  await WorkflowRun.init();
  const t = await Tenant.create({ name: 'Sub Institute', slug: 'subs', domain: 'subs.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  ownerId = (await User.create({ tenantId, email: 'counsellor@example.com', password: 'Passw0rd!xyz', firstName: 'Asha', lastName: 'K', role: 'TENANT_ADMIN' } as any))._id;
  newStage = (await LeadStage.create({ tenantId, name: 'New', order: 1 } as any))._id;
  contacted = (await LeadStage.create({ tenantId, name: 'Contacted', order: 2 } as any))._id;
  interested = (await LeadStage.create({ tenantId, name: 'Interested', order: 3 } as any))._id;
  cna = (await LeadSubStage.create({ tenantId, stageId: contacted, name: 'Call not answered', order: 1 } as any))._id;
  busy = (await LeadSubStage.create({ tenantId, stageId: contacted, name: 'Busy', order: 2 } as any))._id;
});
afterAll(stopMongo);
beforeEach(() => { sent.length = 0; });
afterEach(async () => { await Workflow.updateMany({}, { $set: { status: 'paused' } }); });

describe('Lead moves to a sub-stage', () => {
  it('Contacted → Call not answered sends the CNA template; another sub-stage does not', async () => {
    const wf = await workflow({
      name: 'CNA',
      trigger: { type: 'stage_changed', config: { stageIds: [String(contacted)], subStages: { [String(contacted)]: [String(cna)] } } },
      steps: [{ type: 'send_template', config: { templateId: TPL, values: ['{{first_name}}', '{{sub_stage_name}}'] } }],
    });
    const a = await makeLead('Kiran Rao', '919100000001');
    await changeStage({ tenantId, leadId: String(a), stageId: String(contacted), subStageId: String(busy), actor: ADMIN(), source: 'manual' });
    await settle();
    expect(await runsOf(wf._id, a)).toHaveLength(0);

    // Already in Contacted: only the sub-stage changes — still starts.
    await changeStage({ tenantId, leadId: String(a), stageId: String(contacted), subStageId: String(cna), actor: ADMIN(), source: 'manual' });
    expect(await until(async () => (await runsOf(wf._id, a)).length === 1)).toBe(true);
    expect(await until(async () => sent.some((x) => x.body === `${TPL}:Kiran,Call not answered`))).toBe(true);
  });

  it('a stage-only workflow starts on a real stage change, not when only the sub-stage changes', async () => {
    const wf = await workflow({ name: 'Into Contacted', trigger: { type: 'stage_changed', config: { stageIds: [String(contacted)] } }, steps: [{ type: 'send_template', config: { templateId: TPL, values: [] } }] });
    const b = await makeLead('Meena S', '919100000002');
    await changeStage({ tenantId, leadId: String(b), stageId: String(contacted), subStageId: String(busy), actor: ADMIN(), source: 'manual' });
    expect(await until(async () => (await runsOf(wf._id, b)).length === 1)).toBe(true);
    await changeStage({ tenantId, leadId: String(b), stageId: String(contacted), subStageId: String(cna), actor: ADMIN(), source: 'manual' });
    await settle();
    expect(await runsOf(wf._id, b)).toHaveLength(1);
  });

  it('switching on needs a stage; the sub-stage condition and update_lead sub-stage work', async () => {
    expect(workflowProblems({ trigger: { type: 'stage_changed', config: {} }, steps: [{ id: 'x', type: 'stop', config: {} }] } as any).map((p) => p.message).join(' ')).toMatch(/stage/);
    const wf = await workflow({
      name: 'Set busy',
      trigger: { type: 'manual', config: {} },
      steps: [
        { type: 'update_lead', config: { subStageId: String(busy) } },
        { type: 'paths', paths: [{ name: 'Busy', match: 'all', conditions: [{ field: 'lead.sub_stage', op: 'is', value: String(busy) }], steps: [{ type: 'update_lead', config: { note: 'is busy' } }] }] },
      ],
    });
    const c = await makeLead('Ravi T', '919100000003', contacted, cna);
    await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, leadId: c });
    const lead: any = await Lead.findById(c).lean();
    expect(String(lead.stageId)).toBe(String(contacted));
    expect(String(lead.subStageId)).toBe(String(busy));
    expect(lead.activities.map((x: any) => x.description).join(' | ')).toContain('is busy');
  });

  it('"Stop when the lead reaches these sub-stages" ends a waiting run', async () => {
    const wf = await workflow({
      name: 'Nudge', trigger: { type: 'manual', config: {} },
      settings: { stopSubStageIds: [String(busy)] },
      steps: [{ type: 'wait', config: { amount: 1, unit: 'minutes' } }, { type: 'send_template', config: { templateId: TPL, values: [] } }],
    });
    const d = await makeLead('Sita P', '919100000004', contacted, cna);
    await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, leadId: d });
    await Lead.updateOne({ _id: d }, { $set: { subStageId: busy } });
    await WorkflowRun.updateMany({ workflowId: wf._id }, { $set: { resumeAt: new Date(Date.now() - 1000) } });
    const { resumeDue } = await import('../../services/workflow/engine');
    await resumeDue();
    const run: any = await WorkflowRun.findOne({ workflowId: wf._id }).lean();
    expect(run.status).toBe('stopped');
    expect(sent).toHaveLength(0);
  });
});

describe('Go back to a step', () => {
  it('asks the menu again after each PDF, and carries on after the limit', async () => {
    const phone = '919100000005';
    windowOpenFor.add(phone.slice(-10));
    const e = await makeLead('Anil V', phone);
    const steps = cleanSteps([
      { id: 'menu', type: 'ask_question', config: { question: 'Which brochure?', key: 'brochure', answerType: 'buttons', options: ['Java', 'Python', 'Done'], acceptOther: false } },
      { type: 'paths', paths: [
        { name: 'Java', match: 'all', conditions: [{ field: 'answer.brochure', op: 'is', value: 'Java' }], steps: [{ type: 'send_media', config: { kind: 'document', url: 'https://x.test/java.pdf' } }, { type: 'goto', config: { targetId: 'menu', maxTimes: 2 } }] },
        { name: 'Python', match: 'all', conditions: [{ field: 'answer.brochure', op: 'is', value: 'Python' }], steps: [{ type: 'send_media', config: { kind: 'document', url: 'https://x.test/python.pdf' } }, { type: 'goto', config: { targetId: 'menu', maxTimes: 2 } }] },
        { name: 'Done', match: 'all', conditions: [], steps: [{ type: 'send_message', config: { text: 'Thanks!' } }] },
      ] },
    ]);
    const wf = await Workflow.create({ tenantId, name: 'Menu', status: 'active', trigger: { type: 'manual', config: {} }, steps, settings: { sendWindow: 'any', allowReentry: true, cooldownMinutes: 0, stopOnReply: false, runWhenHumanTakenOver: false, stopStageIds: [] } });
    expect(workflowProblems(wf.toObject() as any)).toHaveLength(0);

    await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, leadId: e });
    expect(sent.filter((x) => x.kind === 'choices')).toHaveLength(1);
    await onInbound(tenantId, phone, 'Anil', 'Java');
    expect(sent.filter((x) => x.kind === 'media').map((x) => x.body)).toEqual(['https://x.test/java.pdf']);
    expect(sent.filter((x) => x.kind === 'choices')).toHaveLength(2); // asked again
    await onInbound(tenantId, phone, 'Anil', 'Python');
    expect(sent.filter((x) => x.kind === 'media').map((x) => x.body)).toEqual(['https://x.test/java.pdf', 'https://x.test/python.pdf']);
    expect(sent.filter((x) => x.kind === 'choices')).toHaveLength(3);
    await onInbound(tenantId, phone, 'Anil', 'Java');
    await onInbound(tenantId, phone, 'Anil', 'Java'); // Java's goto used up (2) → carries on and ends
    const run: any = await WorkflowRun.findOne({ workflowId: wf._id }).lean();
    expect(run.status).toBe('completed');
    expect(sent.filter((x) => x.kind === 'media')).toHaveLength(4);
  });

  it('cannot go back to a missing step or itself', () => {
    const msgs = workflowProblems({ trigger: { type: 'manual', config: {} }, steps: [{ id: 'g', type: 'goto', config: { targetId: 'g' } }, { id: 'h', type: 'goto', config: { targetId: 'nope' } }, { id: 'i', type: 'goto', config: {} }] } as any).map((p) => p.message).join(' | ');
    expect(msgs).toMatch(/itself/);
    expect(msgs).toMatch(/removed/);
    expect(msgs).toMatch(/choose the step/);
  });
});

describe('WhatsApp Templates → Send to leads', () => {
  it('a picked sub-stage narrows only its own stage, and the counts list sub-stages', async () => {
    const { resolveLeadAudience, leadFilterOptions } = await import('../../services/whatsAppTemplateService');
    await makeLead('Aud One', '919200000001', contacted, cna);
    await makeLead('Aud Two', '919200000002', contacted, busy);
    await makeLead('Aud Three', '919200000003', interested);
    const t: any = { name: 'cna_tpl' };
    const names = async (f: any) => (await resolveLeadAudience(tenantId, t, { skipAlreadySent: false, ...f })).recipients.map((r) => r.name).filter((n) => n.startsWith('Aud')).sort();
    expect(await names({ stageIds: [String(contacted)] })).toEqual(['Aud One', 'Aud Two']);
    expect(await names({ stageIds: [String(contacted)], subStageIds: [String(cna)] })).toEqual(['Aud One']);
    expect(await names({ stageIds: [String(contacted), String(interested)], subStageIds: [String(cna)] })).toEqual(['Aud One', 'Aud Three']);
    const label = (await resolveLeadAudience(tenantId, t, { stageIds: [String(contacted)], subStageIds: [String(cna)], skipAlreadySent: false })).label;
    expect(label).toContain('Contacted (Call not answered)');

    const opts = await leadFilterOptions(tenantId);
    const c = opts.stages.find((s) => s._id === String(contacted))!;
    expect(c.subStages.map((x) => x.name)).toEqual(['Call not answered', 'Busy']);
    expect(c.subStages.find((x) => x.name === 'Call not answered')!.count).toBeGreaterThanOrEqual(1);
  });
});

describe('Old automatic messages', () => {
  it('shows what is on and switches it all off without deleting anything', async () => {
    await LeadSourceConfig.collection.insertOne({ tenantId: new mongoose.Types.ObjectId(tenantId), websiteForm: { autoActions: { sendWhatsAppWelcome: true, whatsAppWelcomeTemplate: 'Hi {{name}}' } }, metaAds: { autoActions: { sendWhatsAppWelcome: false } } } as any);
    const before = await getOldBots(tenantId);
    expect(before.qualification).toBe(true);           // no config = runs on defaults
    expect(before.welcomeSources).toEqual(['websiteForm']);
    expect(before.drip).toBe(true);                    // no config = default sequences

    const after = await setOldBots(tenantId, { qualification: false, welcome: false, drip: false });
    expect(after).toMatchObject({ qualification: false, welcomeSources: [], drip: false });
    const src: any = await LeadSourceConfig.findOne({ tenantId }).lean();
    expect(src.websiteForm.autoActions.whatsAppWelcomeTemplate).toBe('Hi {{name}}'); // kept
    expect((await WhatsAppDripConfig.findOne({ tenantId }).lean() as any).sequences.length).toBeGreaterThan(0);  // kept, just off
    expect((await QualificationQuestionConfig.findOne({ tenantId }).lean() as any).whatsappSettings.enabled).toBe(false);

    const again = await setOldBots(tenantId, { qualification: true, drip: true });
    expect(again).toMatchObject({ qualification: true, drip: true });
  });

  it('a switched-off drip sends nothing (it used to fall back to the default messages)', async () => {
    await setOldBots(tenantId, { drip: false });
    const { scheduleDripOnStageEntry } = await import('../../services/whatsAppDripService');
    const f = await makeLead('Drip Test', '919100000006');
    await scheduleDripOnStageEntry(tenantId, String(f), 'new');
    const lead: any = await Lead.findById(f).lean();
    expect(lead.activities.some((x: any) => String(x.description).startsWith('drip_entry:'))).toBe(false);
  });
});
