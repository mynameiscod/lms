/**
 * The admission bot inside a "WhatsApp message received" workflow (2026-12-05):
 *   - a conversation: menu → fee (asks the course) → year → … → over to a counsellor: the
 *     closing message goes, the bot pauses for the chat, the lead has what the bot learned
 *   - a job at CodeBegun → the HR list (no admission lead), the HR team is told
 *   - the message limit (conversation control) → the limit branch, the closing message still goes
 * WhatsApp is replaced by a recorder.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);

const sent: { kind: string; to: string; body: string }[] = [];
jest.mock('../../services/workflow/whatsapp', () => {
  const ten = (p: string) => String(p).replace(/\D/g, '').slice(-10);
  return {
    threadOf: async () => ({ automationOptOutAt: null }),
    windowOpen: async () => true,
    setOptOut: async () => undefined,
    sendText: async (_t: string, p: string, body: string) => { sent.push({ kind: 'text', to: ten(p), body }); return { ok: true }; },
    sendChoices: async (_t: string, p: string, q: string, opts: string[], kind: string) => { sent.push({ kind, to: ten(p), body: `${q} [${opts.join('|')}]` }); return { ok: true }; },
    sendMediaLink: async () => ({ ok: true }),
    sendTemplate: async () => ({ ok: true }),
    templateName: async () => 'tpl',
  };
});

import User from '../../models/User';
import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import WhatsAppThread from '../../models/WhatsAppThread';
import Notification from '../../models/Notification';
import { WebsiteCourse } from '../../models/WebsiteBatch';
import { AdmissionBotSettings, BotConversation, HrEnquiry } from '../../models/AdmissionBot';
import { Workflow, WorkflowRun, WorkflowSettings } from '../../models/Workflow';
import { onInbound } from '../../services/workflow/engine';
import { cleanSteps, workflowProblems } from '../../services/workflow/shape';
import { forgetControl } from '../../services/workflow/control';
import { isHrChat } from '../../services/workflow/admissionBot';

let tenantId = '';
let ownerId: any;
let hrUser: any;
const CLOSING = 'Thank you for contacting CodeBegun! Our admission counsellor will call you shortly.';
const to = (phone: string) => sent.filter((x) => x.to === phone.slice(-10)).map((x) => x.body);

async function makeLead(name: string, phone: string) {
  const r = await Lead.collection.insertOne({
    tenantId: new mongoose.Types.ObjectId(tenantId), name, phone, source: 'whatsapp', assignedTo: ownerId,
    createdBy: ownerId, courseInterest: [], activities: [], priority: 'warm', customFields: {}, createdAt: new Date(), updatedAt: new Date(),
  } as any);
  return r.insertedId;
}

beforeAll(async () => {
  await startMongo();
  await WorkflowRun.init();
  const t = await Tenant.create({ name: 'Bot Institute', slug: 'bots', domain: 'bots.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  ownerId = (await User.create({ tenantId, email: 'bot-admin@example.com', password: 'Passw0rd!xyz', firstName: 'Bina', lastName: 'M', role: 'TENANT_ADMIN' } as any))._id;
  hrUser = (await User.create({ tenantId, email: 'bot-hr@example.com', password: 'Passw0rd!xyz', firstName: 'Hari', lastName: 'R', role: 'STAFF' } as any))._id;
  await AdmissionBotSettings.create({ tenantId, hrUserIds: [hrUser] });
  await WebsiteCourse.create([
    { tenantId, key: 'java_full_stack', name: 'Java Full Stack', site: { published: true, title: 'Java Full Stack with AI', fee: '₹35,000', duration: '145 Days', modules: [{ title: 'Core Java' }, { title: 'Spring Boot' }] } },
    { tenantId, key: 'python_full_stack', name: 'Python Full Stack', site: { published: true, title: 'Python Full Stack with AI', fee: '₹35,000', duration: '145 Days' } },
  ] as any);
  const steps = cleanSteps([
    { id: 'bot', type: 'admission_bot', config: {} },
    { id: 'p', type: 'paths', paths: [
      { id: 'over', name: 'Over to a counsellor', match: 'any', conditions: [{ field: 'answer.bot_outcome', op: 'is', value: 'handover' }, { field: 'answer.bot_outcome', op: 'is', value: 'limit' }],
        steps: [{ id: 'fu', type: 'follow_up', config: { title: 'Call {{first_name}} — {{answer.bot_reason}}', inHours: 1, type: 'call', priority: 'high' } }, { id: 'h', type: 'handoff', config: { to: 'owner', message: CLOSING } }] },
      { id: 'hr', name: 'HR enquiry', match: 'all', conditions: [{ field: 'answer.bot_outcome', op: 'is', value: 'hr' }], steps: [{ id: 's', type: 'stop', config: {} }] },
    ] },
  ]);
  const wf = await Workflow.create({ tenantId, name: 'Admission bot', status: 'active', trigger: { type: 'message_received', config: { match: 'any' } }, settings: { sendWindow: 'any', allowReentry: true, cooldownMinutes: 0, stopOnReply: false, runWhenHumanTakenOver: false, stopStageIds: [] }, steps });
  expect(workflowProblems(wf.toObject() as any)).toEqual([]);
});
afterAll(stopMongo);
beforeEach(() => { sent.length = 0; });

describe('Admission bot', () => {
  it('a conversation from hello to a counsellor, remembering the course and saving what it learned', async () => {
    const phone = '919800000001';
    const lead = await makeLead('Unknown', phone);
    await onInbound(tenantId, phone, 'Kiran', 'Hi');
    expect(to(phone)[0]).toMatch(/Welcome to CodeBegun[\s\S]*\[Courses & fees\|Placement support\|Job at CodeBegun\|Talk to a counsellor\]/);
    await onInbound(tenantId, phone, 'Kiran', 'What is the fee?');
    expect(to(phone)[1]).toMatch(/Which course are you interested in\?[\s\S]*\[Java Full Stack with AI\|Python Full Stack\]/); // a list row shows 24 characters
    await onInbound(tenantId, phone, 'Kiran', 'Java Full Stack with AI');
    expect(to(phone)[2]).toBe('The Java Full Stack with AI fee is ₹35,000.\n\nWhich year did you (or will you) graduate?');
    await onInbound(tenantId, phone, 'Kiran', 'placements? I will finish in 2026');
    expect(to(phone)[3]).toMatch(/eligible for Training \+ Placement Support[\s\S]*minimum of 5\+ interviews[\s\S]*What is your qualification/);
    await onInbound(tenantId, phone, 'Kiran', 'btech');
    await onInbound(tenantId, phone, 'Kiran', 'Online');
    // Their WhatsApp name is known, so after the mode everything is collected → over to a counsellor.
    expect(to(phone).slice(-1)).toEqual([CLOSING]);
    expect(to(phone).join(' ')).not.toMatch(/your name/);
    const l: any = await Lead.findById(lead).lean();
    expect(l.courseInterest).toContain('Java Full Stack with AI');
    expect(l.customFields).toMatchObject({ passoutYear: '2026', qualification: 'B.Tech', learningMode: 'Online' });
    expect((await WhatsAppThread.findOne({ phone }).lean() as any).botPaused).toBe(true);
    // The bot is quiet now: a counsellor has the chat.
    sent.length = 0;
    await onInbound(tenantId, phone, 'Kiran', 'hello?');
    expect(to(phone)).toEqual([]);
    const conv: any = await BotConversation.findOne({ phone }).lean();
    expect(conv.outcome).toBe('handover');
    expect(conv.turns).toHaveLength(6); // the message after the handover never reached the bot
  });

  it('a job at CodeBegun goes to the HR list and the HR team, never an admission lead', async () => {
    const phone = '919800000002';
    await onInbound(tenantId, phone, 'Sunil', 'Are you hiring trainers? Any vacancy?');
    expect(to(phone)[0]).toMatch(/Our HR team will contact you/);
    const hr: any = await HrEnquiry.findOne({ phone }).lean();
    expect(hr).toMatchObject({ status: 'new', message: 'Are you hiring trainers? Any vacancy?' });
    expect(await isHrChat(tenantId, phone)).toBe(true);
    expect(await Notification.countDocuments({ userId: hrUser, title: /Job enquiry/ })).toBe(1);
  });

  it('the message limit → the closing message still goes, then a person', async () => {
    await WorkflowSettings.updateOne({ tenantId: new mongoose.Types.ObjectId(tenantId) }, { $set: { control: { enabled: true, paused: false, maxPerEnquiry: 2, enquiryResetDays: 7 } } }, { upsert: true });
    forgetControl(tenantId);
    const phone = '919800000003';
    await makeLead('Limit', phone);
    await onInbound(tenantId, phone, 'L', 'hi');
    await onInbound(tenantId, phone, 'L', 'java fees');
    await onInbound(tenantId, phone, 'L', 'syllabus?');
    const out = to(phone);
    expect(out).toHaveLength(3);
    expect(out[2]).toBe(CLOSING);
    const run: any = await WorkflowRun.findOne({ phone, 'vars.answers.bot_outcome': 'limit' }).lean();
    expect(run).toBeTruthy();
  });
});
