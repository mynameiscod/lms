/**
 * One source for "Next follow-up" (2026-12-19). The leads list / Overdue / Due today read
 * Lead.nextFollowUp; the lead page card reads the earliest open follow-up task. They drifted (card:
 * 21 Dec, list: "Today 5:10 pm" overdue). Now every task change, from any code path, sets the lead's
 * date from its tasks, and Edit lead only changes the follow-up when the date was really changed.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';
import Lead from '../../models/Lead';
import FollowUpReminder from '../../models/FollowUpReminder';
import { completeFollowUp, createFollowUp, rescheduleFollowUp, deleteFollowUp } from '../../controllers/followUpController';
import { updateLead } from '../../controllers/leadController';
import { syncLeadFollowUpDates } from '../../scripts/syncLeadFollowUpDates';

jest.setTimeout(240_000);
const tid = new mongoose.Types.ObjectId();
const uid = new mongoose.Types.ObjectId();
const H = 3600_000;

const run = async (fn: any, req: any) => {
  const res: any = { statusCode: 200, body: null, status(c: number) { this.statusCode = c; return this; }, json(b: any) { this.body = b; return this; } };
  await fn({ tenantId: String(tid), userId: String(uid), user: { id: String(uid), role: 'TENANT_ADMIN' }, params: {}, body: {}, query: {}, headers: {}, get: () => '', header: () => '', ip: '127.0.0.1', app: { get: () => null }, ...req } as any, res);
  return res;
};
let n = 300;
const newLead = () => new Lead({ tenantId: tid, name: 'Jayanth', phone: `9000000${n++}`, source: 'walkin', stageId: new mongoose.Types.ObjectId(), createdBy: uid, assignedTo: uid } as any).save();
const task = (leadId: any, at: Date, extra: any = {}) => FollowUpReminder.create({ tenantId: tid, leadId, assignedTo: uid, createdBy: uid, type: 'call', title: 'Follow up', scheduledAt: at, ...extra } as any);
const dateOf = async (leadId: any) => { const l: any = await Lead.findById(leadId).lean(); return l.nextFollowUp ? new Date(l.nextFollowUp).getTime() : null; };

describe('lead next follow-up follows its tasks', () => {
  beforeAll(startMongo);
  afterAll(stopMongo);

  it('a new task sets the lead date, from any code path (even a direct create)', async () => {
    const lead: any = await newLead();
    const at = new Date(Date.now() + 5 * H);
    await task(lead._id, at);
    expect(await dateOf(lead._id)).toBe(at.getTime());
  });

  it('the JAYANTH case: a stale overdue date on the lead is replaced when the follow-up changes', async () => {
    const lead: any = await newLead();
    const t: any = await task(lead._id, new Date(Date.now() + 48 * H));
    await Lead.updateOne({ _id: lead._id }, { $set: { nextFollowUp: new Date(Date.now() - 1 * H) } }); // drifted: "Today 5:10 pm" overdue
    const to = new Date(Date.now() + 72 * H);
    const r = await run(rescheduleFollowUp, { params: { id: String(t._id) }, body: { scheduledAt: to.toISOString(), reason: 'Asked for Monday' } });
    expect(r.statusCode).toBe(200);
    expect(await dateOf(lead._id)).toBe(to.getTime());
  });

  it('Mark done on the only task clears a stale overdue date too', async () => {
    const lead: any = await newLead();
    const t: any = await task(lead._id, new Date(Date.now() + 48 * H));
    await Lead.updateOne({ _id: lead._id }, { $set: { nextFollowUp: new Date(Date.now() - 2 * H) } });
    const r = await run(completeFollowUp, { params: { id: String(t._id) }, body: { outcome: 'done' } });
    expect(r.statusCode).toBe(200);
    expect(await dateOf(lead._id)).toBeNull();
  });

  it('closing with updateMany (another follow-up replaces it) moves the date to the one left', async () => {
    const lead: any = await newLead();
    await task(lead._id, new Date(Date.now() + 2 * H));
    const later = new Date(Date.now() + 30 * H);
    await run(createFollowUp, { body: { leadId: String(lead._id), type: 'call', title: 'Follow up', scheduledAt: later.toISOString() } });
    expect(await dateOf(lead._id)).toBe(later.getTime());
  });

  it('deleting the task: a past date goes, a future date typed by hand stays', async () => {
    const a: any = await newLead();
    const ta: any = await task(a._id, new Date(Date.now() - 3 * H));
    await run(deleteFollowUp, { params: { id: String(ta._id) } });
    expect(await dateOf(a._id)).toBeNull();

    const b: any = await newLead();
    const typed = new Date(Date.now() + 10 * 24 * H);
    await Lead.updateOne({ _id: b._id }, { $set: { nextFollowUp: typed } });
    const tb: any = await task(b._id, new Date(Date.now() + 3 * H), { status: 'completed' }); // a closed task: nothing open
    await FollowUpReminder.updateOne({ _id: tb._id }, { $set: { scheduledAt: new Date() } });
    expect(await dateOf(b._id)).toBe(typed.getTime());
  });

  it('reminder flags alone do not touch the lead (no extra work for the reminder cron)', async () => {
    const lead: any = await newLead();
    const t: any = await task(lead._id, new Date(Date.now() + 4 * H));
    const hand = new Date(Date.now() + 9 * H);
    await Lead.updateOne({ _id: lead._id }, { $set: { nextFollowUp: hand } });
    await FollowUpReminder.updateOne({ _id: t._id }, { $set: { reminderSent: true } });
    expect(await dateOf(lead._id)).toBe(hand.getTime());
  });

  it('Edit lead: an unchanged date does nothing; a changed date becomes the follow-up; emptied closes it', async () => {
    const lead: any = await newLead();
    const t: any = await task(lead._id, new Date(Date.now() + 48 * H));
    const card = await dateOf(lead._id);
    // The form re-sends the date it loaded: no change, the follow-up stays.
    await run(updateLead, { params: { leadId: String(lead._id) }, body: { name: 'Jayanth K', nextFollowUp: new Date(card!).toISOString() } });
    expect(await dateOf(lead._id)).toBe(card);
    expect(await FollowUpReminder.countDocuments({ leadId: lead._id, status: { $in: ['scheduled', 'pending', 'rescheduled'] } })).toBe(1);

    const picked = new Date(Date.now() + 5 * 24 * H);
    const r = await run(updateLead, { params: { leadId: String(lead._id) }, body: { nextFollowUp: picked.toISOString() } });
    expect(r.statusCode).toBe(200);
    expect(await dateOf(lead._id)).toBe(picked.getTime());
    const openNow: any[] = await FollowUpReminder.find({ leadId: lead._id, status: { $in: ['scheduled', 'pending', 'rescheduled'] } }).lean();
    expect(openNow).toHaveLength(1);
    expect(new Date(openNow[0].scheduledAt).getTime()).toBe(picked.getTime());
    expect((await FollowUpReminder.findById(t._id).lean() as any).status).toBe('cancelled');

    await run(updateLead, { params: { leadId: String(lead._id) }, body: { nextFollowUp: null } });
    expect(await dateOf(lead._id)).toBeNull();
    expect(await FollowUpReminder.countDocuments({ leadId: lead._id, status: { $in: ['scheduled', 'pending', 'rescheduled'] } })).toBe(0);
  });

  it('repair script: reports first, then fixes leads out of step with their open follow-up', async () => {
    const lead: any = await newLead();
    const at = new Date(Date.now() + 40 * H);
    await task(lead._id, at);
    await Lead.collection.updateOne({ _id: lead._id }, { $set: { nextFollowUp: new Date(Date.now() - 5 * H) } }); // bypasses hooks, like old data
    const quiet = () => undefined;
    const dry = await syncLeadFollowUpDates({ tenant: String(tid), log: quiet });
    expect(dry.wrong).toBeGreaterThanOrEqual(1);
    expect(await dateOf(lead._id)).not.toBe(at.getTime());
    await syncLeadFollowUpDates({ tenant: String(tid), apply: true, log: quiet });
    expect(await dateOf(lead._id)).toBe(at.getTime());
    expect((await syncLeadFollowUpDates({ tenant: String(tid), log: quiet })).wrong).toBe(0);
  });

  describe('automatic to-dos are not follow-ups (2026-12-20)', () => {
    it('a new lead with only its "call this lead" to-do shows no follow-up', async () => {
      const lead: any = await newLead();
      await FollowUpReminder.updateOne({ tenantId: tid, automationKey: `first-contact:${lead._id}` },
        { $setOnInsert: { tenantId: tid, leadId: lead._id, assignedTo: uid, createdBy: uid, type: 'call', title: 'Call (new lead assigned to you)', scheduledAt: new Date(Date.now() + 14 * H), status: 'scheduled', automationKey: `first-contact:${lead._id}` } }, { upsert: true });
      await task(lead._id, new Date(Date.now() + 20 * H), { automationKey: `bulk-reassign:r1:${lead._id}` });
      expect(await dateOf(lead._id)).toBeNull();
    });

    it('the ladder and workflow follow-ups do count', async () => {
      const a: any = await newLead();
      const at = new Date(Date.now() + 3 * H);
      await task(a._id, at, { automationKey: `ladder:${a._id}:2` });
      expect(await dateOf(a._id)).toBe(at.getTime());
      const b: any = await newLead();
      const wf = new Date(Date.now() + 6 * H);
      await task(b._id, wf, { automationKey: `wf:run1:step1` });
      expect(await dateOf(b._id)).toBe(wf.getTime());
    });

    it('an earlier to-do never overrides a real follow-up, and is not used after Mark done', async () => {
      const lead: any = await newLead();
      const real: any = await task(lead._id, new Date(Date.now() + 30 * H));
      await task(lead._id, new Date(Date.now() + 1 * H), { automationKey: `first-contact:${lead._id}` });
      expect(await dateOf(lead._id)).toBe(new Date(real.scheduledAt).getTime());
      await run(completeFollowUp, { params: { id: String(real._id) }, body: { outcome: 'done' } });
      expect(await dateOf(lead._id)).toBeNull();
    });

    it('repair script clears a date copied from a to-do, and keeps real follow-ups', async () => {
      const lead: any = await newLead();
      const todo: any = await task(lead._id, new Date(Date.now() + 14 * H), { automationKey: `first-contact:${lead._id}` });
      await Lead.collection.updateOne({ _id: lead._id }, { $set: { nextFollowUp: todo.scheduledAt } }); // what the 2026-12-19 run wrote
      const keep: any = await newLead();
      const realAt = new Date(Date.now() + 50 * H);
      await task(keep._id, realAt);
      const quiet = () => undefined;
      const dry = await syncLeadFollowUpDates({ tenant: String(tid), log: quiet });
      expect(dry.fromTodo).toBeGreaterThanOrEqual(1);
      await syncLeadFollowUpDates({ tenant: String(tid), apply: true, log: quiet });
      expect(await dateOf(lead._id)).toBeNull();
      expect(await dateOf(keep._id)).toBe(realAt.getTime());
      const again = await syncLeadFollowUpDates({ tenant: String(tid), log: quiet });
      expect(again.fromTodo + again.wrong).toBe(0);
    });
  });
});
