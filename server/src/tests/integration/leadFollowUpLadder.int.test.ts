/**
 * Follow-up ladder (owner decision 2026-12-09): automatic follow-ups for unanswered calls, through
 * the real changeStage() against a real database. The owner's example, step by step:
 *   no answer → +3 h → tomorrow morning → +3 h → +3 days → +7 days → +21 days → Lost
 *   ("Tried multiple times", reason set by the automation). Call back requested starts the count
 *   again; any other stage or sub-stage stops the ladder.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);
jest.mock('../../services/settingsService', () => ({ getStr: (_k: string, f = '') => f, getNum: (_k: string, f: number) => f, setMany: jest.fn() }));
jest.mock('../../services/googleSheetSyncService', () => ({ pushLeadStageChange: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../services/whatsAppDripService', () => ({ scheduleDripOnStageEntry: jest.fn().mockResolvedValue(undefined) }));

import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import LeadSubStage from '../../models/LeadSubStage';
import FollowUpReminder from '../../models/FollowUpReminder';
import { changeStage, LifecycleError } from '../../services/leadLifecycleService';
import * as ladder from '../../services/leadFollowUpLadderService';
import { DEFAULT_OFFICE_HOURS, isOpen, localParts } from '../../services/workflow/officeHours';
import { DEFAULT_LOST_REASON } from '../../models/LeadFollowUpLadder';

const T = new mongoose.Types.ObjectId();
const OWNER = new mongoose.Types.ObjectId();
const ACTOR = { id: String(OWNER), role: 'STAFF' };
let fresh: any, contacted: any, lost: any, cna: any, busy: any, callback: any, interested: any, tried: any;

beforeAll(startMongo);
afterAll(stopMongo);
beforeEach(async () => {
  await clearCollections();
  ladder.forgetLadder();
  const mk = (name: string, order: number, extra: any = {}) => LeadStage.create({ tenantId: T, name, order, color: '#000', isActive: true, ...extra } as any);
  fresh = await mk('New Lead', 0, { milestone: 'new', isDefault: true });
  contacted = await mk('Contacted', 1, { milestone: 'contacting' });
  lost = await mk('Lost', 5, { milestone: 'lost', isLostStage: true, category: 'lost' });
  cna = await LeadSubStage.create({ tenantId: T, stageId: contacted._id, name: 'Call not answered', requiresFollowUp: true, order: 1 });
  busy = await LeadSubStage.create({ tenantId: T, stageId: contacted._id, name: 'Busy', order: 2 });
  callback = await LeadSubStage.create({ tenantId: T, stageId: contacted._id, name: 'Call back requested', requiresFollowUp: true, order: 3 });
  interested = await LeadSubStage.create({ tenantId: T, stageId: contacted._id, name: 'Interested', order: 4 });
  tried = await LeadSubStage.create({ tenantId: T, stageId: lost._id, name: 'Tried multiple times', order: 1 });
});

const enable = async (over: any = {}) => {
  const v = await ladder.settingsView(String(T));
  return ladder.saveSettings(String(T), String(OWNER), { enabled: true, noAnswer: [cna._id, busy._id], callback: [callback._id], steps: v.steps, lostStageId: v.lostStageId, lostSubStageId: v.lostSubStageId, lostReason: v.lostReason, ...over });
};
const newLead = () => Lead.create({ tenantId: T, name: 'Ravi', phone: '9876543210', stageId: fresh._id, createdBy: OWNER, assignedTo: OWNER, courseInterest: [] } as any);
const move = (lead: any, sub: any, over: any = {}) => changeStage({ tenantId: String(T), leadId: String(lead._id), stageId: String(sub.stageId), subStageId: String(sub._id), actor: ACTOR, source: 'manual', ...over });
const reload = async (lead: any) => (await Lead.findById(lead._id).lean()) as any;
const openTasks = (lead: any) => FollowUpReminder.find({ leadId: lead._id, status: { $in: ['scheduled', 'pending', 'rescheduled'] } }).lean();

describe('when each step falls', () => {
  const oh = DEFAULT_OFFICE_HOURS; // Mon–Sat 9:30–18:30 IST
  const ist = (s: string) => new Date(`${s}+05:30`);
  it('+3 h inside office hours; past closing it moves to the next opening', () => {
    expect(ladder.stepTime({ kind: 'hours', value: 3 }, ist('2026-12-09T11:00:00'), oh).toISOString()).toBe(ist('2026-12-09T14:00:00').toISOString());
    expect(ladder.stepTime({ kind: 'hours', value: 3 }, ist('2026-12-09T17:00:00'), oh).toISOString()).toBe(ist('2026-12-10T09:30:00').toISOString());
  });
  it('next morning = the next working day at opening (Saturday evening → Monday, Sunday is closed)', () => {
    expect(ladder.stepTime({ kind: 'next_morning', value: 0 }, ist('2026-12-09T11:00:00'), oh).toISOString()).toBe(ist('2026-12-10T09:30:00').toISOString());
    expect(ladder.stepTime({ kind: 'next_morning', value: 0 }, ist('2026-12-12T17:00:00'), oh).toISOString()).toBe(ist('2026-12-14T09:30:00').toISOString());
  });
  it('+3 days keeps the time of day, inside office hours', () => {
    expect(ladder.stepTime({ kind: 'days', value: 3 }, ist('2026-12-09T15:00:00'), oh).toISOString()).toBe(ist('2026-12-12T15:00:00').toISOString());
    expect(ladder.stepTime({ kind: 'days', value: 3 }, ist('2026-12-10T15:00:00'), oh).toISOString()).toBe(ist('2026-12-14T09:30:00').toISOString()); // Sunday → Monday
  });
});

describe('the ladder', () => {
  it('off by default: nothing happens, and the follow-up date is still required', async () => {
    const lead = await newLead();
    await expect(move(lead, cna)).rejects.toBeInstanceOf(LifecycleError);
    expect((await reload(lead)).noAnswer?.count || 0).toBe(0);
  });

  it('settings suggest the lost stage and its "Tried multiple times" sub-stage', async () => {
    const v = await ladder.settingsView(String(T));
    expect(v.lostStageId).toBe(String(lost._id));
    expect(v.lostSubStageId).toBe(String(tried._id));
    expect(v.steps.map((s) => ladder.stepLabel(s))).toEqual(['+3 hours', 'next morning', '+3 hours', '+3 days', '+7 days', '+21 days']);
    expect(v.lostReason).toBe(DEFAULT_LOST_REASON);
  });

  it('the owner\'s example: six unanswered calls step down the ladder, the seventh moves the lead to Lost', async () => {
    await enable();
    const lead = await newLead();
    for (let n = 1; n <= 6; n++) {
      const before = Date.now();
      await move(lead, n % 2 ? cna : busy); // Busy counts the same as Call not answered
      const l = await reload(lead);
      expect(l.noAnswer).toMatchObject({ count: n, of: 6 });
      const tasks = await openTasks(lead);
      expect(tasks).toHaveLength(1); // the newest replaces the older one
      const at = new Date(tasks[0].scheduledAt);
      expect(isOpen(at, DEFAULT_OFFICE_HOURS)).toBe(true);
      expect(at.getTime()).toBeGreaterThan(before);
      expect(new Date(l.nextFollowUp).getTime()).toBe(at.getTime());
      expect(tasks[0].title).toBe(`Call again (no answer: attempt ${n} of 6)`);
    }
    // Same sub-stage picked again counts as another attempt (not "no change").
    const sixth = await openTasks(lead);
    expect(sixth[0].priority).toBe('high');
    await move(lead, busy);
    const l = await reload(lead);
    expect(String(l.stageId)).toBe(String(lost._id));
    expect(String(l.subStageId)).toBe(String(tried._id));
    expect(l.lostReason).toBe(DEFAULT_LOST_REASON);
    expect(await openTasks(lead)).toHaveLength(0);
    expect(l.activities.some((a: any) => /Moved to Lost automatically/.test(a.description))).toBe(true);
  });

  it('a time the counsellor picks wins, and still counts as an attempt', async () => {
    await enable();
    const lead = await newLead();
    const mine = new Date(Date.now() + 26 * 3600_000);
    await move(lead, cna, { nextFollowUp: mine.toISOString() });
    const l = await reload(lead);
    expect(l.noAnswer.count).toBe(1);
    const tasks = await openTasks(lead);
    expect(tasks).toHaveLength(1);
    expect(new Date(tasks[0].scheduledAt).getTime()).toBe(mine.getTime());
  });

  it('call back requested starts the count again; the counsellor\'s time is used, else the next morning', async () => {
    await enable();
    const lead = await newLead();
    await move(lead, cna); await move(lead, cna);
    expect((await reload(lead)).noAnswer.count).toBe(2);
    await move(lead, callback);
    const l = await reload(lead);
    expect(l.noAnswer.count).toBe(0);
    const tasks = await openTasks(lead);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].title).toBe('Call back (requested)');
    const p = localParts(new Date(tasks[0].scheduledAt), 'Asia/Kolkata');
    expect([p.hh, p.mm]).toEqual([9, 30]);
    // Back to no answer: attempt 1 again.
    await move(lead, cna);
    expect((await reload(lead)).noAnswer.count).toBe(1);
  });

  it('answered (another sub-stage) stops the ladder and closes its follow-up; a manual follow-up is left alone', async () => {
    await enable();
    const lead = await newLead();
    await move(lead, cna);
    await move(lead, interested, { nextFollowUp: new Date(Date.now() + 5 * 86_400_000).toISOString() });
    const l = await reload(lead);
    expect(l.noAnswer.count).toBe(0);
    const tasks = await openTasks(lead);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].automationKey).toBeUndefined(); // the counsellor's own follow-up
  });

  it('the dialog preview says what the next pick would do', async () => {
    await enable();
    const lead = await newLead();
    expect((await ladder.planFor(String(T), await reload(lead), String(cna._id))).kind).toBe('no_answer');
    for (let n = 0; n < 6; n++) await move(lead, cna);
    expect(await ladder.planFor(String(T), await reload(lead), String(cna._id))).toEqual({ kind: 'lost', attempt: 7, of: 6 });
    expect((await ladder.planFor(String(T), await reload(lead), String(interested._id))).kind).toBe('none');
  });

  it('without a lost stage set, the ladder stops at the last step instead of moving the lead', async () => {
    await enable({ lostStageId: null, lostSubStageId: null });
    const lead = await newLead();
    for (let n = 0; n < 7; n++) await move(lead, cna, n === 6 ? { nextFollowUp: new Date(Date.now() + 86_400_000).toISOString() } : {});
    expect(String((await reload(lead)).stageId)).toBe(String(contacted._id));
  });

  it('refuses settings that cannot work', async () => {
    await expect(ladder.saveSettings(String(T), String(OWNER), { enabled: true, noAnswer: [], steps: [{ kind: 'hours', value: 3 }] })).rejects.toThrow(/no answer/);
    await expect(ladder.saveSettings(String(T), String(OWNER), { enabled: true, noAnswer: [cna._id], steps: [{ kind: 'hours', value: 3 }], lostStageId: contacted._id })).rejects.toThrow(/lost stage/);
  });
});

describe('leaving the ladder clears its date from the lead (bug 2026-12-15)', () => {
  const called = async (lead: any) => Lead.updateOne({ _id: lead._id }, { $push: { activities: { type: 'call', description: 'No answer', createdBy: OWNER, createdAt: new Date() } } });

  it('"No answer 3 of 6", then moved to Lost by hand: no follow-up left on the card', async () => {
    await enable();
    const lead = await newLead(); await called(lead);
    await move(lead, cna); await move(lead, cna); await move(lead, cna);
    expect((await reload(lead)).nextFollowUp).toBeTruthy();
    await move(lead, tried, { reasonText: 'Not interested' });
    const after = await reload(lead);
    expect(after.nextFollowUp).toBeNull();
    expect(await openTasks(lead)).toHaveLength(0);
    expect(after.noAnswer.count).toBe(0);
  });

  it('a follow-up the counsellor added by hand stays, and the card shows it', async () => {
    await enable();
    const lead = await newLead(); await called(lead);
    await move(lead, cna);
    const mine = new Date(Date.now() + 5 * 86_400_000);
    await FollowUpReminder.create({ tenantId: T, leadId: lead._id, assignedTo: OWNER, createdBy: OWNER, type: 'call', title: 'My call', scheduledAt: mine } as any);
    await move(lead, interested);
    const after = await reload(lead);
    expect(new Date(after.nextFollowUp).getTime()).toBe(mine.getTime());
    const open = await openTasks(lead);
    expect(open.map((t: any) => t.title)).toEqual(['My call']);
  });

  it('a pending call back is closed too when the lead moves on', async () => {
    await enable();
    const lead = await newLead(); await called(lead);
    await move(lead, callback);
    expect(await openTasks(lead)).toHaveLength(1);
    await move(lead, interested);
    expect(await openTasks(lead)).toHaveLength(0);
    expect((await reload(lead)).nextFollowUp).toBeNull();
  });

  it('a date the counsellor typed in the move itself is kept', async () => {
    await enable();
    const lead = await newLead(); await called(lead);
    await move(lead, cna);
    const typed = new Date(Date.now() + 2 * 86_400_000);
    await move(lead, interested, { nextFollowUp: typed });
    expect(new Date((await reload(lead)).nextFollowUp).getTime()).toBe(typed.getTime());
  });
});

describe('clean-up script for leads already affected', () => {
  it('clears only a leftover ladder date; a hand-added date stays; a second run changes nothing', async () => {
    const { clearStaleLadderFollowUps } = await import('../../scripts/clearStaleLadderFollowUps');
    const at = new Date(Date.now() + 3 * 3600_000);
    const stale = await newLead();
    await FollowUpReminder.create({ tenantId: T, leadId: stale._id, assignedTo: OWNER, createdBy: OWNER, type: 'call', title: 'ladder', scheduledAt: at, status: 'cancelled', automationKey: `ladder:${stale._id}:3:1` } as any);
    await Lead.updateOne({ _id: stale._id }, { $set: { nextFollowUp: at } });
    const own = await newLead();
    const mine = new Date(Date.now() + 86_400_000);
    await FollowUpReminder.create({ tenantId: T, leadId: own._id, assignedTo: OWNER, createdBy: OWNER, type: 'call', title: 'ladder', scheduledAt: at, status: 'cancelled', automationKey: `ladder:${own._id}:1:1` } as any);
    await Lead.updateOne({ _id: own._id }, { $set: { nextFollowUp: mine } });

    const quiet = { log: () => undefined };
    expect(await clearStaleLadderFollowUps(quiet)).toMatchObject({ cleared: 1, moved: 0 });
    expect((await reload(stale)).nextFollowUp).toBeTruthy(); // dry run
    await clearStaleLadderFollowUps({ ...quiet, apply: true });
    expect((await reload(stale)).nextFollowUp).toBeNull();
    expect(new Date((await reload(own)).nextFollowUp).getTime()).toBe(mine.getTime());
    expect(await clearStaleLadderFollowUps({ ...quiet, apply: true })).toMatchObject({ cleared: 0, moved: 0 });
  });
});
