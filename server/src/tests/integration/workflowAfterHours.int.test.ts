/**
 * After-hours leads and joined paths (2026-12-02):
 *   - every trigger can be limited to outside / during office hours (a New lead at night)
 *   - "Wait until office opens" holds a person until the office opens, or goes straight on
 *   - paths join again: steps below a Paths block run for everyone, unless the path ends with Stop
 *   - counsellor timers start at office opening for after-hours leads — only for institutes that
 *     saved office hours; everyone else keeps today's numbers
 * WhatsApp is replaced by a recorder (as in workflows.int.test.ts).
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);

const sent: { kind: string; to: string; body: string }[] = [];
jest.mock('../../services/workflow/whatsapp', () => ({
  threadOf: async () => ({ automationOptOutAt: null }),
  windowOpen: async () => false,
  setOptOut: async () => undefined,
  sendText: async () => ({ ok: false, skipped: true, error: 'the 24-hour window is closed' }),
  sendChoices: async () => ({ ok: false, skipped: true, error: 'the 24-hour window is closed' }),
  sendMediaLink: async () => ({ ok: true }),
  sendTemplate: async (_t: string, p: string, id: string, values: string[]) => { sent.push({ kind: 'template', to: String(p).slice(-10), body: `${id}:${values.join(',')}` }); return { ok: true }; },
  templateName: async () => 'tpl',
}));

import User from '../../models/User';
import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import FollowUpReminder from '../../models/FollowUpReminder';
import { Workflow, WorkflowRun, WorkflowSettings } from '../../models/Workflow';
import { fire, resumeDue, forgetOfficeHours } from '../../services/workflow/engine';
import { cleanSteps, indexSteps } from '../../services/workflow/shape';
import { clockStart, localParts, OfficeHours } from '../../services/workflow/officeHours';
import { createFirstContactTask } from '../../services/leadFirstContactService';
import { analyseLead } from '../../services/salesDayAnalysis';

let tenantId = '';
let ownerId: any;
let stageId: any;
const TPL = new mongoose.Types.ObjectId().toString();
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const todayIst = () => localParts(new Date(), 'Asia/Kolkata').ymd;

/** Open all day every day; `closedToday` makes today a holiday, so the office opens tomorrow at 00:00 IST. */
async function officeHours(closedToday: boolean) {
  await WorkflowSettings.deleteMany({ tenantId });
  await WorkflowSettings.create({
    tenantId, timezone: 'Asia/Kolkata',
    days: Object.fromEntries(DAYS.map((d) => [d, { open: true, start: '00:00', end: '23:59' }])),
    holidays: closedToday ? [{ date: todayIst(), name: 'Test holiday' }] : [],
  });
  forgetOfficeHours(tenantId);
}

async function makeLead(name: string, phone: string, source = 'website') {
  const r = await Lead.collection.insertOne({
    tenantId: new mongoose.Types.ObjectId(tenantId), name, phone, source, stageId, assignedTo: ownerId,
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
const runOf = (workflowId: any, leadId?: any) => WorkflowRun.findOne({ workflowId, ...(leadId ? { leadId } : {}) }).sort({ createdAt: -1 }).lean() as Promise<any>;
const notesOf = async (leadId: any) => ((await Lead.findById(leadId).lean() as any).activities || []).map((a: any) => a.description).join(' | ');

beforeAll(async () => {
  await startMongo();
  await WorkflowRun.init();
  const t = await Tenant.create({ name: 'Night Institute', slug: 'night', domain: 'night.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  const u = await User.create({ tenantId, email: 'counsellor@example.com', password: 'Passw0rd!xyz', firstName: 'Asha', lastName: 'K', role: 'TENANT_ADMIN' } as any);
  ownerId = u._id;
  stageId = (await LeadStage.create({ tenantId, name: 'New', order: 1 } as any))._id;
});
afterAll(stopMongo);
beforeEach(() => { sent.length = 0; });
afterEach(async () => { await Workflow.updateMany({}, { $set: { status: 'paused' } }); });

describe('"When" on the New lead trigger', () => {
  it('an after-hours workflow starts only for leads that arrive while the office is closed', async () => {
    const wf = await workflow({
      name: 'After-hours lead',
      trigger: { type: 'lead_created', config: { officeHours: 'outside' } },
      steps: [{ id: 't', type: 'send_template', config: { templateId: TPL, values: ['{{first_name}}'] } }],
    });
    const day = await workflow({
      name: 'Daytime lead',
      trigger: { type: 'lead_created', config: { officeHours: 'inside' } },
      steps: [{ id: 'n', type: 'update_lead', config: { note: 'daytime welcome' } }],
    });

    await officeHours(true); // closed today
    const night = await makeLead('Ravi Kumar', '919100000001');
    expect(await fire({ tenantId, type: 'lead_created', leadId: night, data: { source: 'website' } })).toBe(1);
    expect(sent).toEqual([{ kind: 'template', to: '9100000001', body: `${TPL}:Ravi` }]);
    expect(await WorkflowRun.countDocuments({ workflowId: day._id })).toBe(0);

    await officeHours(false); // open
    const morning = await makeLead('Sita Devi', '919100000002');
    expect(await fire({ tenantId, type: 'lead_created', leadId: morning, data: { source: 'website' } })).toBe(1);
    expect(await WorkflowRun.countDocuments({ workflowId: wf._id, leadId: morning })).toBe(0);
    expect(await notesOf(morning)).toMatch(/daytime welcome/);
  });
});

describe('"Wait until office opens"', () => {
  it('holds an after-hours lead until the office opens, then carries on', async () => {
    await officeHours(true);
    const leadId = await makeLead('Kiran Rao', '919100000003');
    const wf = await workflow({
      name: 'Wait for office', trigger: { type: 'manual', config: {} },
      steps: [
        { id: 'w', type: 'wait_office', config: { afterMinutes: 15 } },
        { id: 'n', type: 'update_lead', config: { note: 'called at opening' } },
      ],
    });
    await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, leadId });
    let run = await runOf(wf._id, leadId);
    expect(run).toMatchObject({ status: 'waiting', waitingFor: 'time', stepId: 'w' });
    // Tomorrow 00:00 IST (the holiday is today) + 15 minutes.
    const opening = clockStart(new Date(), { timezone: 'Asia/Kolkata', days: Object.fromEntries(DAYS.map((d) => [d, { open: true, start: '00:00', end: '23:59' }])) as any, holidays: [{ date: todayIst() }], enabled: true });
    expect(new Date(run.resumeAt).getTime()).toBe(opening.getTime() + 15 * 60_000);
    expect(run.log.map((l: any) => l.note).join(' | ')).toMatch(/Waiting for the office to open/);

    await WorkflowRun.updateOne({ _id: run._id }, { $set: { resumeAt: new Date(Date.now() - 1000) } });
    expect(await resumeDue()).toBe(1);
    run = await runOf(wf._id, leadId);
    expect(run.status).toBe('completed');
    expect(await notesOf(leadId)).toMatch(/called at opening/);
  });

  it('goes straight on when the office is already open', async () => {
    await officeHours(false);
    const leadId = await makeLead('Meena Iyer', '919100000004');
    const wf = await workflow({
      name: 'Open now', trigger: { type: 'manual', config: {} },
      steps: [{ id: 'w', type: 'wait_office', config: {} }, { id: 'n', type: 'update_lead', config: { note: 'no wait needed' } }],
    });
    await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, leadId });
    const run = await runOf(wf._id, leadId);
    expect(run.status).toBe('completed');
    expect(run.log.map((l: any) => l.note).join(' | ')).toMatch(/office is open — no wait/);
  });
});

describe('paths join again', () => {
  it('steps below a Paths block run for every path, except a path that ends with Stop', async () => {
    await officeHours(false);
    const steps = cleanSteps([
      { id: 'p', type: 'paths', paths: [
        { id: 'a', name: 'Website', conditions: [{ field: 'lead.source', op: 'is', value: 'website' }], steps: [{ id: 'na', type: 'update_lead', config: { note: 'website brochure' } }] },
        { id: 'b', name: 'Meta', conditions: [{ field: 'lead.source', op: 'is', value: 'meta_form' }], steps: [{ id: 'nb', type: 'update_lead', config: { note: 'meta brochure' } }] },
        { id: 'c', name: 'Everyone else', conditions: [], steps: [{ id: 'nc', type: 'update_lead', config: { note: 'not interested list' } }, { id: 'sc', type: 'stop', config: {} }] },
      ] },
      { id: 'j', type: 'update_lead', config: { note: 'joined: follow-up for everyone' } },
    ]);
    // The join is in the tree: the last step of a path goes on to the step after the Paths block.
    const idx = indexSteps(steps);
    expect(idx.get('na')!.next).toBe('j');
    expect(idx.get('nb')!.next).toBe('j');

    const wf = await workflow({ name: 'Join', trigger: { type: 'manual', config: {} }, steps });
    const web = await makeLead('Web Lead', '919100000005', 'website');
    const meta = await makeLead('Meta Lead', '919100000006', 'meta_form');
    const other = await makeLead('Other Lead', '919100000007', 'walk_in');
    for (const id of [web, meta, other]) await fire({ tenantId, type: 'manual', workflowId: String(wf._id), test: true, leadId: id });

    expect(await notesOf(web)).toMatch(/website brochure.*joined: follow-up for everyone/);
    expect(await notesOf(meta)).toMatch(/meta brochure.*joined: follow-up for everyone/);
    const o = await notesOf(other);
    expect(o).toMatch(/not interested list/);
    expect(o).not.toMatch(/joined/);
  });
});

describe('counsellor timers start at office opening', () => {
  const hours = (holidayToday: boolean): OfficeHours => ({
    timezone: 'Asia/Kolkata', days: Object.fromEntries(DAYS.map((d) => [d, { open: true, start: '09:30', end: '18:30' }])) as any,
    holidays: holidayToday ? [{ date: todayIst() }] : [], enabled: true,
  });

  it('clockStart: open → then; closed → the next opening; no office hours → then', () => {
    // 22:00 IST on a working day → 09:30 IST the next day.
    const night = new Date('2026-12-01T16:30:00Z');
    expect(clockStart(night, hours(false)).toISOString()).toBe('2026-12-02T04:00:00.000Z');
    const noon = new Date('2026-12-01T06:30:00Z');
    expect(clockStart(noon, hours(false)).toISOString()).toBe(noon.toISOString());
    expect(clockStart(night, null).toISOString()).toBe(night.toISOString());
    expect(clockStart(night, { ...hours(false), enabled: false }).toISOString()).toBe(night.toISOString());
  });

  it('speed to call is measured from the opening for a lead assigned at night', () => {
    const assignedAt = new Date('2026-12-01T16:30:00Z'); // 22:00 IST
    const call = new Date('2026-12-02T04:30:00Z'); // 10:00 IST next day
    const lead = { _id: new mongoose.Types.ObjectId(), assignedTo: ownerId, assignment: { assignedAt }, activities: [{ type: 'call', createdBy: ownerId, createdAt: call, description: 'Called' }] };
    const start = new Date('2026-12-01T18:30:00Z'), end = new Date('2026-12-02T18:29:59Z');
    const plain = analyseLead(lead, String(ownerId), new Date('2026-12-01T00:00:00Z'), end, call).row;
    expect(plain.minutesToCall).toBe(720); // 12 hours, as before
    const fair = analyseLead(lead, String(ownerId), new Date('2026-12-01T00:00:00Z'), end, call, (d) => clockStart(d, hours(false))).row;
    expect(fair.minutesToCall).toBe(30); // from 09:30
    void start;
  });

  it('the "call within 30 minutes" task falls due 30 minutes after opening — only with saved office hours', async () => {
    await officeHours(true); // saved, and closed today
    const leadId = await makeLead('Night Lead', '919100000008');
    await createFirstContactTask(tenantId, String(leadId), String(ownerId));
    const task: any = await FollowUpReminder.findOne({ leadId }).lean();
    const opens = clockStart(new Date(), { timezone: 'Asia/Kolkata', days: Object.fromEntries(DAYS.map((d) => [d, { open: true, start: '00:00', end: '23:59' }])) as any, holidays: [{ date: todayIst() }], enabled: true });
    expect(new Date(task.scheduledAt).getTime()).toBe(opens.getTime() + 30 * 60_000);
    expect(task.description).toMatch(/after office hours/);

    // No saved office hours → exactly as before: due 30 minutes from now.
    await WorkflowSettings.deleteMany({ tenantId });
    forgetOfficeHours(tenantId);
    const dayLead = await makeLead('Day Lead', '919100000009');
    const before = Date.now();
    await createFirstContactTask(tenantId, String(dayLead), String(ownerId));
    const t2: any = await FollowUpReminder.findOne({ leadId: dayLead }).lean();
    expect(new Date(t2.scheduledAt).getTime() - before).toBeGreaterThanOrEqual(29 * 60_000);
    expect(new Date(t2.scheduledAt).getTime() - before).toBeLessThan(31 * 60_000);
    expect(t2.description).not.toMatch(/after office hours/);
  });
});
