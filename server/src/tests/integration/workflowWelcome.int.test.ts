/**
 * Welcome & brochures (2026-12-05):
 *   - Welcome check → template → "Wait for their reply" (button) → every course brochure → message;
 *     a different message meanwhile is not taken by the welcome; the lead records the welcome
 *   - never twice: a second trigger, or another welcome workflow, does nothing for that lead
 *   - not eligible: opted out, a counsellor on the chat, a duplicate lead → stopped with the reason
 *   - no tap in time → stopped, recorded as stopped
 *   - "Run again" (again: true) sends it once more
 *   - one course's brochure; short links get the website address in front
 * WhatsApp is replaced by a recorder.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);

const sent: { kind: string; to: string; body: string }[] = [];
const optedOut = new Set<string>();
const paused = new Set<string>();
jest.mock('../../services/workflow/whatsapp', () => {
  const ten = (p: string) => String(p).replace(/\D/g, '').slice(-10);
  return {
    threadOf: async (_t: string, p: string) => ({ automationOptOutAt: optedOut.has(ten(p)) ? new Date() : null, botPaused: paused.has(ten(p)) }),
    windowOpen: async () => true,
    setOptOut: async () => undefined,
    sendText: async (_t: string, p: string, body: string) => { sent.push({ kind: 'text', to: ten(p), body }); return { ok: true }; },
    sendChoices: async (_t: string, p: string, q: string) => { sent.push({ kind: 'choices', to: ten(p), body: q }); return { ok: true }; },
    sendMediaLink: async (_t: string, p: string, _k: string, url: string, caption?: string) => { sent.push({ kind: 'media', to: ten(p), body: `${url} | ${caption || ''}` }); return { ok: true }; },
    sendTemplate: async (_t: string, p: string, id: string) => { sent.push({ kind: 'template', to: ten(p), body: id }); return { ok: true }; },
    templateName: async () => 'welcome_brochures',
  };
});

import User from '../../models/User';
import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import { WebsiteCourse } from '../../models/WebsiteBatch';
import { Workflow, WorkflowRun } from '../../models/Workflow';
import { fire, onInbound, resumeDue } from '../../services/workflow/engine';
import { cleanSteps, workflowProblems } from '../../services/workflow/shape';

let tenantId = '';
let ownerId: any;
const SETTINGS = { sendWindow: 'any', allowReentry: false, cooldownMinutes: 0, stopOnReply: false, runWhenHumanTakenOver: false, stopStageIds: [] };
const to = (phone: string, kind?: string) => sent.filter((x) => x.to === phone.slice(-10) && (!kind || x.kind === kind)).map((x) => x.body);
const TEMPLATE = new mongoose.Types.ObjectId().toString();
const WELCOME_STEPS = [
  { id: 'chk', type: 'welcome_check', config: { skipDuplicates: true } },
  { id: 'tpl', type: 'send_template', config: { templateId: TEMPLATE, values: [] } },
  { id: 'tap', type: 'wait_reply', config: { buttons: ['Send me the brochures'], timeoutHours: 72, onTimeout: 'stop', key: 'tap' } },
  { id: 'pdfs', type: 'send_media', config: { kind: 'document', source: 'all_courses', siteBase: 'https://www.example-institute.com', caption: '{{course}} brochure' } },
  { id: 'msg', type: 'send_message', config: { text: 'Here are our brochures!' } },
];

async function makeLead(name: string, phone: string, createdAt = new Date()) {
  const r = await Lead.collection.insertOne({
    tenantId: new mongoose.Types.ObjectId(tenantId), name, phone, source: 'meta_form', assignedTo: ownerId,
    createdBy: ownerId, courseInterest: [], activities: [], priority: 'warm', customFields: {}, createdAt, updatedAt: createdAt,
  } as any);
  return r.insertedId;
}
const welcomeOf = async (id: any) => ((await Lead.findById(id).select('welcome').lean()) as any)?.welcome;

beforeAll(async () => {
  await startMongo();
  await WorkflowRun.init();
  const t = await Tenant.create({ name: 'Welcome Institute', slug: 'welcomes', domain: 'welcomes.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  ownerId = (await User.create({ tenantId, email: 'welcome-admin@example.com', password: 'Passw0rd!xyz', firstName: 'Wren', lastName: 'M', role: 'TENANT_ADMIN' } as any))._id;
  await WebsiteCourse.create([
    { tenantId, key: 'java_full_stack', name: 'Java Full Stack', site: { published: true, title: 'Java Full Stack with AI', brochureUrl: 'https://cdn.example.com/java.pdf' } },
    { tenantId, key: 'data_science', name: 'Data Science', site: { published: true, title: 'Data Science with AI', brochureUrl: '/brochures/data-science.pdf' } },
    { tenantId, key: 'gen_ai', name: 'Generative AI', site: { published: true, title: 'Generative AI', brochureUrl: '' } },
    { tenantId, key: 'hidden', name: 'Hidden', site: { published: false, title: 'Not on the site', brochureUrl: 'https://cdn.example.com/hidden.pdf' } },
  ] as any);
  await Workflow.create({ tenantId, name: 'Welcome & course brochures', status: 'active', trigger: { type: 'lead_created', config: {} }, settings: { ...SETTINGS, maxMessages: 8 }, steps: cleanSteps(WELCOME_STEPS) });
  await Workflow.create({ tenantId, name: 'Admission bot', status: 'active', trigger: { type: 'message_received', config: { match: 'any' } }, settings: { ...SETTINGS, allowReentry: true }, steps: cleanSteps([{ id: 'b', type: 'send_message', config: { text: 'Bot: {{message}}' } }]) });
});
afterAll(stopMongo);
beforeEach(() => { sent.length = 0; });

describe('Welcome & brochures', () => {
  it('template, a tap on its button, every published course brochure; other messages go to the bot meanwhile', async () => {
    const phone = '919700000001';
    const lead = await makeLead('Asha', phone);
    await fire({ tenantId, type: 'lead_created', leadId: lead, data: { source: 'meta_form' } });
    expect(to(phone)).toEqual([TEMPLATE]);
    expect((await welcomeOf(lead)).status).toBe('started');

    await onInbound(tenantId, phone, 'Asha', 'What are the fees?');
    expect(to(phone, 'text')).toEqual(['Bot: What are the fees?']); // not taken by the welcome

    await onInbound(tenantId, phone, 'Asha', 'Send me the brochures');
    expect(to(phone, 'media')).toEqual([ // course order, then name
      'https://www.example-institute.com/brochures/data-science.pdf | Data Science with AI brochure',
      'https://cdn.example.com/java.pdf | Java Full Stack with AI brochure',
    ]);
    expect(to(phone, 'text').slice(-1)).toEqual(['Here are our brochures!']);
    const w = await welcomeOf(lead);
    expect(w).toMatchObject({ status: 'completed', templateSent: true, brochures: 2, source: 'meta_form' });
    expect(w.completedAt).toBeTruthy();
  });

  it('never twice: a second trigger, or another welcome workflow, does nothing for that lead', async () => {
    const phone = '919700000002';
    const lead = await makeLead('Ravi', phone);
    await fire({ tenantId, type: 'lead_created', leadId: lead, data: { source: 'meta_form' } });
    await fire({ tenantId, type: 'lead_created', leadId: lead, data: { source: 'meta_form' } });
    expect(to(phone, 'template')).toHaveLength(1);
    const other = await Workflow.create({ tenantId, name: 'Second welcome', status: 'active', trigger: { type: 'manual', config: {} }, settings: SETTINGS, steps: cleanSteps(WELCOME_STEPS) });
    await fire({ tenantId, type: 'manual', workflowId: String(other._id), leadId: lead });
    expect(to(phone, 'template')).toHaveLength(1);
    const run: any = await WorkflowRun.findOne({ workflowId: other._id }).lean();
    expect(run.endReason).toMatch(/already welcomed/);
    await Workflow.updateOne({ _id: other._id }, { $set: { status: 'paused' } });
  });

  it('not eligible: opted out, a counsellor on the chat, a duplicate lead', async () => {
    const a = '919700000003'; optedOut.add(a.slice(-10));
    const b = '919700000004'; paused.add(b.slice(-10));
    const c = '919700000005';
    const la = await makeLead('Opted', a);
    const lb = await makeLead('Human', b);
    await makeLead('First', c, new Date(Date.now() - 86400000));
    const lc = await makeLead('Again', c);
    for (const l of [la, lb, lc]) await fire({ tenantId, type: 'lead_created', leadId: l, data: { source: 'meta_form' } });
    expect(sent.filter((x) => x.kind === 'template')).toEqual([]);
    const reasons = (await WorkflowRun.find({ leadId: { $in: [la, lb, lc] } }).lean()).map((r: any) => r.endReason).join(' | ');
    expect(reasons).toMatch(/they sent STOP/);
    expect(reasons).toMatch(/a counsellor is already handling/);
    expect(reasons).toMatch(/a duplicate/);
    expect((await welcomeOf(lc)).note).toMatch(/duplicate/);
  });

  it('no tap in time: stopped, and the lead says so', async () => {
    const phone = '919700000006';
    const lead = await makeLead('Silent', phone);
    await fire({ tenantId, type: 'lead_created', leadId: lead, data: { source: 'meta_form' } });
    await WorkflowRun.updateOne({ leadId: lead, status: 'waiting' }, { $set: { resumeAt: new Date(Date.now() - 1000) } });
    await resumeDue();
    const w = await welcomeOf(lead);
    expect(w.status).toBe('stopped');
    expect(w.note).toMatch(/No reply in time/);
    expect(to(phone, 'media')).toEqual([]);
  });

  it('"Run again" sends the welcome once more', async () => {
    const phone = '919700000007';
    const lead = await makeLead('Twice', phone);
    await fire({ tenantId, type: 'lead_created', leadId: lead, data: { source: 'meta_form' } });
    await WorkflowRun.updateMany({ leadId: lead, status: 'waiting' }, { $set: { status: 'stopped' } });
    const wf: any = await Workflow.findOne({ name: 'Welcome & course brochures' }).lean();
    await Lead.updateOne({ _id: lead }, { $unset: { welcome: 1 } }); // what the route does for this workflow's welcome
    const n = await fire({ tenantId, type: 'lead_created', workflowId: String(wf._id), leadId: lead, again: true });
    expect(n).toBe(1);
    expect(to(phone, 'template')).toHaveLength(2);
  });

  it('one course’s brochure; the checks for the new settings', async () => {
    const phone = '919700000008';
    const lead = await makeLead('One', phone);
    const wf = await Workflow.create({ tenantId, name: 'One brochure', status: 'active', trigger: { type: 'manual', config: {} }, settings: SETTINGS, steps: cleanSteps([{ id: 'p', type: 'send_media', config: { kind: 'document', source: 'course', courseKey: 'java_full_stack' } }]) });
    await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, leadId: lead });
    expect(to(phone, 'media')).toEqual(['https://cdn.example.com/java.pdf | Java Full Stack with AI']);
    expect(workflowProblems({ trigger: { type: 'manual', config: {} }, steps: cleanSteps([{ type: 'send_media', config: { source: 'course' } }]) } as any).map((p) => p.message).join()).toMatch(/Choose the course/);
    expect(workflowProblems({ trigger: { type: 'manual', config: {} }, steps: cleanSteps([{ type: 'send_media', config: { source: 'all_courses' } }]) } as any)).toEqual([]);
  });
});
