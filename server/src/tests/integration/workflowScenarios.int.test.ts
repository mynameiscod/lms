/**
 * The 20 mandatory scenarios of the dual-workflow spec (2026-12-05), end to end:
 *   Workflow 1 "Welcome & course brochures" (new lead → template → tap → brochures, once per lead)
 *   Workflow 2 "Admission bot" (message received → rule-based bot → counsellor / HR)
 * with conversation control on. Where the webhook matters (queue, duplicates, bursts, HR leads)
 * the message goes through the real path: saved (recordInbound) → queued → drained → the
 * controller's routing. WhatsApp itself is replaced by a recorder.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(300_000);

const sent: { kind: string; to: string; body: string }[] = [];
const failOnce = new Set<string>();
jest.mock('../../services/workflow/whatsapp', () => {
  const ten = (p: string) => String(p).replace(/\D/g, '').slice(-10);
  // The thread (opt-out, counsellor) is the real one, so STOP and takeovers behave as in production.
  const thread = () => require('../../models/WhatsAppThread').default;
  const norm = (p: string) => `91${ten(p)}`;
  const rec = (kind: string) => async (_t: string, p: string, body: any, opts?: any) => {
    if (failOnce.has(ten(p))) { failOnce.delete(ten(p)); return { ok: false, error: 'Meta error 131026 (not delivered)' }; }
    sent.push({ kind, to: ten(p), body: kind === 'choices' ? `${body} [${(opts || []).join('|')}]` : String(body) });
    return { ok: true };
  };
  return {
    threadOf: async (t: string, p: string) => thread().findOne({ tenantId: t, phone: norm(p) }).lean(),
    windowOpen: async () => true,
    setOptOut: async (t: string, p: string, out: boolean) => { await thread().updateOne({ tenantId: t, phone: norm(p) }, { $set: { automationOptOutAt: out ? new Date() : null } }, { upsert: true }); },
    sendText: rec('text'),
    sendChoices: rec('choices'),
    sendMediaLink: async (_t: string, p: string, _k: string, url: string) => { sent.push({ kind: 'media', to: ten(p), body: url }); return { ok: true }; },
    sendTemplate: async (_t: string, p: string) => { sent.push({ kind: 'template', to: ten(p), body: 'welcome_brochures' }); return { ok: true }; },
    templateName: async () => 'welcome_brochures',
  };
});

import User from '../../models/User';
import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import WhatsAppThread from '../../models/WhatsAppThread';
import WhatsAppChatMessage from '../../models/WhatsAppChatMessage';
import AutomationSend from '../../models/AutomationSend';
import FollowUpReminder from '../../models/FollowUpReminder';
import { WebsiteCourse } from '../../models/WebsiteBatch';
import { HrEnquiry } from '../../models/AdmissionBot';
import { Workflow, WorkflowRun, WorkflowSettings } from '../../models/Workflow';
import { fire, onInbound, stopForTakeover } from '../../services/workflow/engine';
import { cleanSteps } from '../../services/workflow/shape';
import { forgetControl, gate } from '../../services/workflow/control';
import { queueInbound, drainInbound } from '../../services/workflow/inboundQueue';
import { recordInbound } from '../../services/whatsAppChatStore';

let tenantId = '';
let T: mongoose.Types.ObjectId;
let ownerId: any;
let welcomeId: any, botId: any;
const CLOSING = 'Thank you for contacting CodeBegun! Our admission counsellor will call you shortly.';
const TAP = 'Send me the brochures';
let n = 0;
const phoneNo = () => `9197${String(++n).padStart(8, '0')}`;
const to = (phone: string, kind?: string) => sent.filter((x) => x.to === phone.slice(-10) && (!kind || x.kind === kind)).map((x) => x.body);
const texts = (phone: string) => sent.filter((x) => x.to === phone.slice(-10) && x.kind !== 'media' && x.kind !== 'template').map((x) => x.body);

async function lead(name: string, phone: string, source = 'meta_ads') {
  const r = await Lead.collection.insertOne({ tenantId: T, name, phone, source, assignedTo: ownerId, createdBy: ownerId, courseInterest: [], activities: [], priority: 'warm', customFields: {}, archivedAt: null, createdAt: new Date(), updatedAt: new Date() } as any);
  return r.insertedId;
}
const newLead = (id: any, source = 'meta_ads') => fire({ tenantId, type: 'lead_created', leadId: id, data: { source } });
/** The webhook's path: saved, queued, drained through the controller's routing. */
let wamid = 0;
async function webhook(phone: string, text: string, id = `wamid.S${++wamid}`) {
  const stored = await recordInbound(tenantId, { from: phone, id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }, 'Student', 'token');
  if (stored === null) return 'duplicate';
  await queueInbound(stored!.doc._id, { text, name: 'Student', from: phone, phoneNumberId: 'PN-TEST' });
  return drainInbound(tenantId, phone);
}
const setActive = (id: any, on: boolean) => Workflow.updateOne({ _id: id }, { $set: { status: on ? 'active' : 'paused' } });

beforeAll(async () => {
  await startMongo();
  await WorkflowRun.init();
  await AutomationSend.init();
  const t = await Tenant.create({ name: 'Scenario Institute', slug: 'scenarios', domain: 'scenarios.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  T = t._id as any;
  process.env.DEFAULT_TENANT_ID = tenantId;
  process.env.WHATSAPP_ACCESS_TOKEN = 'test-token';
  ownerId = (await User.create({ tenantId, email: 'scen-admin@example.com', password: 'Passw0rd!xyz', firstName: 'Sam', lastName: 'M', role: 'TENANT_ADMIN' } as any))._id;
  await mongoose.connection.collection('leadstages').insertOne({ tenantId: T, name: 'New', order: 1, isActive: true, category: 'new' });
  await WorkflowSettings.updateOne({ tenantId: T }, { $set: { control: { enabled: true, paused: false, maxPerEnquiry: 20, enquiryResetDays: 7 } } }, { upsert: true });
  forgetControl(tenantId);
  await WebsiteCourse.create([
    { tenantId, key: 'java_full_stack', name: 'Java', site: { published: true, title: 'Java Full Stack with AI', fee: '₹35,000', duration: '145 Days', brochureUrl: 'https://cdn.test/java.pdf', modules: [{ title: 'Core Java' }, { title: 'Spring Boot' }, { title: 'React JS' }] } },
    { tenantId, key: 'python_full_stack', name: 'Python', site: { published: true, title: 'Python Full Stack with AI', fee: '₹35,000', duration: '145 Days', brochureUrl: 'https://cdn.test/python.pdf' } },
    { tenantId, key: 'data_science', name: 'DS', site: { published: true, title: 'Data Science with AI', fee: '₹40,000', duration: '145 Days', brochureUrl: 'https://cdn.test/ds.pdf' } },
  ] as any);
  const settings = { sendWindow: 'any', cooldownMinutes: 0, stopOnReply: false, runWhenHumanTakenOver: false, stopStageIds: [] };
  welcomeId = (await Workflow.create({
    tenantId, name: 'Welcome & course brochures', status: 'active', trigger: { type: 'lead_created', config: {} }, settings: { ...settings, allowReentry: false, maxMessages: 8 },
    steps: cleanSteps([
      { type: 'welcome_check', config: { skipDuplicates: true } },
      { type: 'send_template', config: { templateId: new mongoose.Types.ObjectId().toString(), values: [] } },
      { type: 'wait_reply', config: { buttons: [TAP], timeoutHours: 72, onTimeout: 'stop' } },
      { type: 'send_media', config: { kind: 'document', source: 'all_courses' } },
    ]),
  }))._id;
  botId = (await Workflow.create({
    tenantId, name: 'Admission bot', status: 'active', trigger: { type: 'message_received', config: { match: 'any' } }, settings: { ...settings, allowReentry: true, maxMessages: 8 },
    steps: cleanSteps([
      { type: 'admission_bot', config: {} },
      { type: 'paths', paths: [
        { name: 'Over to a counsellor', match: 'any', conditions: [{ field: 'answer.bot_outcome', op: 'is', value: 'handover' }, { field: 'answer.bot_outcome', op: 'is', value: 'limit' }],
          steps: [{ type: 'follow_up', config: { title: 'Call {{first_name}}', inHours: 1, type: 'call', priority: 'high' } }, { type: 'handoff', config: { to: 'owner', message: CLOSING } }] },
        { name: 'HR', match: 'all', conditions: [{ field: 'answer.bot_outcome', op: 'is', value: 'hr' }], steps: [{ type: 'stop', config: {} }] },
      ] },
    ]),
  }))._id;
});
afterAll(async () => { delete process.env.DEFAULT_TENANT_ID; delete process.env.WHATSAPP_ACCESS_TOKEN; await stopMongo(); });
beforeEach(() => { sent.length = 0; });

describe('The 20 scenarios', () => {
  it('01 A new Meta Ads lead gets the welcome and brochures exactly once', async () => {
    const p = phoneNo();
    const id = await lead('Meta Lead', p, 'meta_ads');
    await newLead(id, 'meta_ads');
    await newLead(id, 'meta_ads'); // a second "new lead" event
    await onInbound(tenantId, p, 'Meta Lead', TAP);
    await Lead.updateOne({ _id: id }, { $set: { priority: 'hot' } });
    await newLead(id, 'meta_ads'); // and after a lead update
    expect(to(p, 'template')).toHaveLength(1);
    expect(to(p, 'media')).toEqual(['https://cdn.test/ds.pdf', 'https://cdn.test/java.pdf', 'https://cdn.test/python.pdf']);
    expect(((await Lead.findById(id).lean()) as any).welcome).toMatchObject({ status: 'completed', brochures: 3, templateSent: true });
  });

  it('02 A new website lead gets the welcome and brochures exactly once', async () => {
    const p = phoneNo();
    const id = await lead('Web Lead', p, 'website');
    await newLead(id, 'website');
    await newLead(id, 'website');
    await onInbound(tenantId, p, 'Web Lead', TAP);
    expect(to(p, 'template')).toHaveLength(1);
    expect(to(p, 'media')).toHaveLength(3);
  });

  it('03 The student replies while the brochures are still going out: the reply waits, then the bot answers it once', async () => {
    const p = phoneNo();
    const id = await lead('Busy', p);
    await newLead(id);
    // The welcome is sending right now.
    const run: any = await WorkflowRun.findOne({ workflowId: welcomeId, leadId: id }).lean();
    await WorkflowRun.updateOne({ _id: run._id }, { $set: { status: 'running', lockedAt: new Date() } });
    expect(await webhook(p, 'What is the Java fee?')).toBe(0); // queued, not lost
    expect(texts(p)).toEqual([]);
    await WorkflowRun.updateOne({ _id: run._id }, { $set: { status: 'completed', lockedAt: null } }); // the welcome is done
    expect(await drainInbound(tenantId, p)).toBe(1);
    expect(texts(p)).toHaveLength(1);
    expect(texts(p)[0]).toMatch(/Java Full Stack with AI fee is ₹35,000/);
  });

  it('04 The student replies after the brochures: the admission bot answers, the welcome does not restart', async () => {
    const p = phoneNo();
    const id = await lead('After', p);
    await newLead(id);
    await onInbound(tenantId, p, 'After', TAP);
    sent.length = 0;
    await onInbound(tenantId, p, 'After', 'hi');
    expect(texts(p)[0]).toMatch(/Welcome to CodeBegun/);
    expect(to(p, 'template')).toEqual([]);
  });

  it('05 Several messages quickly: each is answered once, in order', async () => {
    const p = phoneNo();
    await lead('Burst', p);
    const ids = ['hi', 'java fees', '2026'];
    for (const [i, text] of ids.entries()) {
      const stored = await recordInbound(tenantId, { from: p, id: `wamid.B${i}`, timestamp: String(Math.floor(Date.now() / 1000) + i), type: 'text', text: { body: text } }, 'Burst', 'token');
      await queueInbound(stored!.doc._id, { text, name: 'Burst', from: p, phoneNumberId: 'PN-TEST' });
    }
    const handled = await Promise.all([drainInbound(tenantId, p), drainInbound(tenantId, p), drainInbound(tenantId, p)]);
    expect(handled.reduce((a, b) => a + b, 0)).toBe(3);
    const t = texts(p);
    expect(t).toHaveLength(3);
    expect(t[0]).toMatch(/Welcome to CodeBegun/);
    expect(t[1]).toMatch(/Java Full Stack with AI fee/);
    expect(t[2]).toMatch(/qualification/);
  });

  it('06 Python fees', async () => {
    const p = phoneNo();
    await lead('Py', p);
    await onInbound(tenantId, p, 'Py', 'python fees entha?');
    expect(texts(p)[0]).toMatch(/^The Python Full Stack with AI fee is ₹35,000\./);
  });

  it('07 Syllabus and fees together: one combined answer', async () => {
    const p = phoneNo();
    await lead('Both', p);
    await onInbound(tenantId, p, 'Both', 'java syllabus and fees please');
    const t = texts(p);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatch(/₹35,000[\s\S]*Core Java, Spring Boot, React JS|Core Java, Spring Boot, React JS[\s\S]*₹35,000/);
  });

  it('08 Placements: the graduation year is asked first', async () => {
    const p = phoneNo();
    await lead('Place', p);
    await onInbound(tenantId, p, 'Place', 'Do you give placements?');
    expect(texts(p)[0]).toMatch(/Which year did you \(or will you\) graduate\?/);
    expect(texts(p)[0]).not.toMatch(/interviews/);
  });

  it('09 Graduated in 2025: training, limited placement support', async () => {
    const p = phoneNo();
    await lead('Old', p);
    await onInbound(tenantId, p, 'Old', 'placements?');
    await onInbound(tenantId, p, 'Old', '2025');
    expect(texts(p)[1]).toMatch(/placement support is limited/);
    expect(texts(p)[1]).not.toMatch(/5\+ interviews/);
  });

  it('10 Graduating in 2026: training + placement support, minimum 5+ interviews', async () => {
    const p = phoneNo();
    await lead('New', p);
    await onInbound(tenantId, p, 'New', 'placements?');
    await onInbound(tenantId, p, 'New', 'I will complete in 2026');
    expect(texts(p)[1]).toMatch(/eligible for Training \+ Placement Support[\s\S]*minimum of 5\+ interviews[\s\S]*until you get the right job/);
  });

  it('11 A job at CodeBegun: the HR list and the HR message — never an admission lead', async () => {
    const p = phoneNo(); // a number we have never seen: no lead yet
    await webhook(p, 'Are you hiring trainers? Any vacancy at CodeBegun?');
    expect(texts(p)[0]).toMatch(/Our HR team will contact you/);
    expect(await HrEnquiry.countDocuments({ phone: p })).toBe(1);
    expect(await Lead.countDocuments({ tenantId: T, phone: new RegExp(`${p.slice(-10)}$`) })).toBe(0);
  });

  it('12 The student asks for a counsellor: the closing message, a call task, the bot stops', async () => {
    const p = phoneNo();
    const id = await lead('Call', p);
    await onInbound(tenantId, p, 'Call', 'Please call me');
    expect(texts(p)).toEqual([CLOSING]);
    expect(await FollowUpReminder.countDocuments({ leadId: id })).toBe(1);
    expect(((await WhatsAppThread.findOne({ phone: p }).lean()) as any).botPaused).toBe(true);
    sent.length = 0;
    await onInbound(tenantId, p, 'Call', 'hello?');
    expect(texts(p)).toEqual([]);
  });

  it('13 STOP: no more automatic messages — no bot, no welcome', async () => {
    const p = phoneNo();
    await lead('Stop', p);
    await onInbound(tenantId, p, 'Stop', 'STOP');
    expect(texts(p)).toEqual(["You won't get automatic messages from us any more. Reply START to turn them back on."]);
    sent.length = 0;
    await onInbound(tenantId, p, 'Stop', 'java fees?');
    const again = await lead('Stop again', p); // even a new lead with that number
    await newLead(again);
    expect(sent.filter((x) => x.to === p.slice(-10))).toEqual([]);
  });

  it('14 A counsellor takes over: the welcome stops, the bot stays quiet', async () => {
    const p = phoneNo();
    const id = await lead('Human', p);
    await newLead(id);
    // What the inbox does when a counsellor replies by hand.
    await WhatsAppThread.updateOne({ tenantId: T, phone: p }, { $set: { botPaused: true } }, { upsert: true });
    const stopped = await stopForTakeover(tenantId, p, 'Counsellor Asha');
    expect(stopped).toContain('Welcome & course brochures');
    sent.length = 0;
    await onInbound(tenantId, p, 'Human', TAP);
    await onInbound(tenantId, p, 'Human', 'fees?');
    expect(sent.filter((x) => x.to === p.slice(-10))).toEqual([]);
    expect(((await Lead.findById(id).lean()) as any).welcome.status).toBe('stopped');
  });

  it('15 The same webhook twice: handled once', async () => {
    const p = phoneNo();
    await lead('Dup', p);
    expect(await webhook(p, 'hi', 'wamid.DUP1')).toBe(1);
    expect(await webhook(p, 'hi', 'wamid.DUP1')).toBe('duplicate');
    expect(texts(p)).toHaveLength(1);
    expect(await WhatsAppChatMessage.countDocuments({ wamid: 'wamid.DUP1' })).toBe(1);
  });

  it('16 A delivery fails, then the next one goes; a retried run never sends twice', async () => {
    const p = phoneNo();
    await lead('Fail', p);
    failOnce.add(p.slice(-10));
    await onInbound(tenantId, p, 'Fail', 'java fees');
    expect(texts(p)).toEqual([]); // Meta refused it
    const run: any = await WorkflowRun.findOne({ phone: p }).sort({ createdAt: -1 }).lean();
    expect(await AutomationSend.countDocuments({ runId: run._id })).toBe(0); // its send key was freed for a retry
    await onInbound(tenantId, p, 'Fail', 'python fees');
    expect(texts(p)).toHaveLength(1);
    // A run retried after a crash, at the same send number, is not sent again.
    const g = { tenantId, phone: p, runId: run._id, workflowId: botId, workflowName: 'Admission bot', triggerType: 'message_received', runSent: 7 };
    expect(((await gate(g)) as any).ok).toBe(true);
    expect(((await gate(g)) as any).duplicate).toBe(true);
  });

  it('17 Two workflows want to answer the same message: only one replies', async () => {
    const other = await Workflow.create({ tenantId, name: 'Old auto-reply', status: 'active', trigger: { type: 'message_received', config: { match: 'any' } }, settings: { sendWindow: 'any', allowReentry: true, cooldownMinutes: 0, stopOnReply: false, runWhenHumanTakenOver: false, stopStageIds: [] }, steps: cleanSteps([{ type: 'send_message', config: { text: 'Thanks, we got your message!' } }]) });
    const p = phoneNo();
    await lead('Two', p);
    await onInbound(tenantId, p, 'Two', 'java fees');
    expect(texts(p)).toHaveLength(1);
    expect(texts(p)[0]).toMatch(/Java Full Stack with AI fee/); // the admission bot wins over a catch-all
    await setActive(other._id, false);
  });

  it('18 Workflow 1 switched off: no welcome; the bot still answers', async () => {
    await setActive(welcomeId, false);
    const p = phoneNo();
    const id = await lead('No welcome', p);
    await newLead(id);
    await onInbound(tenantId, p, 'No welcome', 'java fees');
    expect(to(p, 'template')).toEqual([]);
    expect(texts(p)[0]).toMatch(/fee/);
    await setActive(welcomeId, true);
  });

  it('19 Workflow 2 switched off: the welcome still goes; no bot replies', async () => {
    await setActive(botId, false);
    const p = phoneNo();
    const id = await lead('No bot', p);
    await newLead(id);
    await onInbound(tenantId, p, 'No bot', 'java fees');
    expect(to(p, 'template')).toHaveLength(1);
    expect(texts(p)).toEqual([]);
    await setActive(botId, true);
  });

  it('20 Both switched off: nothing automatic', async () => {
    await setActive(welcomeId, false);
    await setActive(botId, false);
    const p = phoneNo();
    const id = await lead('Nothing', p);
    await newLead(id);
    await onInbound(tenantId, p, 'Nothing', 'java fees');
    expect(sent.filter((x) => x.to === p.slice(-10))).toEqual([]);
    await setActive(welcomeId, true);
    await setActive(botId, true);
  });
});
