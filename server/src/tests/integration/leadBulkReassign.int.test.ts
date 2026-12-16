/**
 * Bulk reassign (Lead Dashboard): share leads between counsellors, optional stage, undo. Real database.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);
jest.mock('../../services/settingsService', () => ({
  getStr: (_k: string, fallback = '') => fallback,
  getNum: (_k: string, fallback: number) => fallback,
  setMany: jest.fn(),
}));

import Lead from '../../models/Lead';
import User from '../../models/User';
import LeadStage from '../../models/LeadStage';
import LeadSubStage from '../../models/LeadSubStage';
import LeadReason from '../../models/LeadReason';
import FollowUpReminder from '../../models/FollowUpReminder';
import Notification from '../../models/Notification';
import LeadBulkReassign from '../../models/LeadBulkReassign';
import { assignLead, saveAssignmentConfig } from '../../services/leadAssignmentService';
import { planReassign, startReassign, startUndo, getRun, reassignOptions, ReassignInput } from '../../services/leadBulkReassignService';

const T = new mongoose.Types.ObjectId();
const TID = String(T);
let OLD = '', A = '', B = '', C = '';
let NEW_STAGE = '', FOLLOW_STAGE = '', ENROLLED = '';

const mkUser = async (email: string, role = 'TENANT_ADMIN', extra: any = {}) =>
  String((await User.collection.insertOne({ tenantId: T, email, firstName: email.split('@')[0], role, isActive: true, ...extra } as any)).insertedId);
let n = 0;
const lead = async (owner: string | null, over: any = {}) => {
  const l: any = await Lead.create({ tenantId: T, name: `Lead ${++n}`, phone: String(9000000000 + n), source: 'meta_form', courseInterest: [], stageId: FOLLOW_STAGE, createdBy: OLD, assignedTo: owner || OLD, ...over } as any);
  if (!owner) await Lead.updateOne({ _id: l._id }, { $set: { assignedTo: null, 'assignment.assignedTo': null } });
  else await Lead.updateOne({ _id: l._id }, { $set: { 'assignment.assignedTo': owner } });
  return String(l._id);
};
const get = async (id: string): Promise<any> => Lead.findById(id).lean();
const input = (over: Partial<ReassignInput> = {}): ReassignInput => ({
  tenantId: TID, actor: { id: OLD, role: 'TENANT_ADMIN', name: 'Admin' }, leadFilter: { tenantId: T, assignedTo: new mongoose.Types.ObjectId(OLD), archivedAt: null },
  pickedLabel: 'test', counsellorIds: [A, B, C], split: 'round_robin', genderPreference: false, ...over,
});
const run = async (over: Partial<ReassignInput> = {}) => { const r = await startReassign(input(over)); await r.done; return getRun(TID, String(r.run._id)); };

beforeAll(async () => { await startMongo(); });
afterAll(async () => { await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  OLD = await mkUser('old@x.in');
  A = await mkUser('anil@x.in'); B = await mkUser('bhavya@x.in'); C = await mkUser('chandu@x.in');
  NEW_STAGE = String((await LeadStage.create({ tenantId: T, name: 'New', order: 0, color: '#000000', milestone: 'new' } as any))._id);
  FOLLOW_STAGE = String((await LeadStage.create({ tenantId: T, name: 'Follow-up', order: 1, color: '#000000', milestone: 'contacting' } as any))._id);
  ENROLLED = String((await LeadStage.create({ tenantId: T, name: 'Enrolled', order: 2, color: '#000000', milestone: 'enrolled' } as any))._id);
});

it('round robin shares the leads equally, skips enrolled / do-not-contact / archived, and keeps history', async () => {
  const ids: string[] = [];
  for (let i = 0; i < 9; i++) ids.push(await lead(OLD));
  await lead(OLD, { stageId: ENROLLED });
  await lead(OLD, { aiFeedback: { doNotContact: true } });
  const archived = await lead(OLD); await Lead.updateOne({ _id: archived }, { $set: { archivedAt: new Date() } });

  const plan = await planReassign(input({ leadFilter: { tenantId: T, assignedTo: new mongoose.Types.ObjectId(OLD) } }));
  expect(plan.planned).toHaveLength(9);
  expect(plan.perCounsellor.map((p) => p.count)).toEqual([3, 3, 3]);
  expect(Object.fromEntries(plan.skipped.map((s) => [s.reason, s.count]))).toEqual({ 'Already enrolled': 1, 'Asked not to be contacted': 1, Archived: 1 });

  const r: any = await run({ leadFilter: { tenantId: T, assignedTo: new mongoose.Types.ObjectId(OLD) } });
  expect(r.status).toBe('done');
  expect(r.reassigned).toBe(9);
  const owners = await Promise.all(ids.map(async (id) => String((await get(id)).assignedTo)));
  expect(owners).toEqual([A, B, C, A, B, C, A, B, C]);
  const l = await get(ids[0]);
  expect(String(l.assignment.bulkRunId)).toBe(String(r._id));
  expect(l.assignment.previousAssignees.at(-1).reason).toBe('reassigned (bulk)');
  expect(l.activities.at(-1).description).toMatch(/Reassigned from old to anil by Admin \(bulk, round robin\)/);
  // Enrolled stays with the old owner.
  expect(await Lead.countDocuments({ tenantId: T, assignedTo: OLD, stageId: ENROLLED })).toBe(1);
  // One bell notice per counsellor.
  const notes = await Notification.find({ tenantId: T }).lean();
  expect(notes).toHaveLength(3);
  expect(notes[0].title).toBe('3 leads reassigned to you');
});

it('never gives a lead back to its owner; one counsellor picked who already owns it = skipped', async () => {
  const mine = await lead(A);
  const plan = await planReassign(input({ leadFilter: { tenantId: T, _id: new mongoose.Types.ObjectId(mine) }, counsellorIds: [A] }));
  expect(plan.planned).toHaveLength(0);
  expect(plan.skipped).toEqual([{ reason: 'Already with the only counsellor picked', count: 1 }]);
  const plan2 = await planReassign(input({ leadFilter: { tenantId: T, _id: new mongoose.Types.ObjectId(mine) }, counsellorIds: [A, B] }));
  expect(plan2.planned[0].to).toBe(B);
});

it('fewest open leads first fills up the person with the least work', async () => {
  for (let i = 0; i < 4; i++) await lead(A);
  for (let i = 0; i < 2; i++) await lead(B);
  for (let i = 0; i < 6; i++) await lead(OLD);
  const plan = await planReassign(input({ split: 'least_loaded' }));
  const got = Object.fromEntries(plan.perCounsellor.map((p) => [p.userId, p.count]));
  // Start A 4, B 2, C 0 → after 6: everyone at 4.
  expect(got).toEqual({ [A]: 0, [B]: 2, [C]: 4 });
});

it('gender preference gives a female lead to a male counsellor first', async () => {
  await User.updateOne({ _id: A }, { $set: { firstName: 'Anil' } });
  await saveAssignmentConfig(TID, { mode: 'round_robin', members: [{ userId: A, gender: 'male' }, { userId: B, gender: 'female' }], rules: [] }, OLD);
  const f1 = await lead(OLD, { name: 'Priya', gender: 'female' });
  const f2 = await lead(OLD, { name: 'Lakshmi', gender: 'female' });
  const m1 = await lead(OLD, { name: 'Ravi', gender: 'male' });
  const plan = await planReassign(input({ counsellorIds: [A, B], genderPreference: true }));
  const to = Object.fromEntries(plan.planned.map((p) => [p.leadId, p.to]));
  expect(to[f1]).toBe(A); expect(to[f2]).toBe(A); expect(to[m1]).toBe(B);
});

it('moves open follow-ups to the new owner, gives a call task where there is none, and changes the stage', async () => {
  const withTask = await lead(OLD);
  const without = await lead(OLD);
  const task = await FollowUpReminder.create({ tenantId: T, leadId: withTask, assignedTo: OLD, createdBy: OLD, type: 'call', title: 'Call back', scheduledAt: new Date(Date.now() + 3600_000) } as any);
  const done = await FollowUpReminder.create({ tenantId: T, leadId: withTask, assignedTo: OLD, createdBy: OLD, type: 'call', title: 'Old', scheduledAt: new Date(), status: 'completed' } as any);

  const r: any = await run({ counsellorIds: [A], stageId: NEW_STAGE, note: 'Old leads from Ravi' });
  expect(r.stage.moved).toBe(2);
  expect(String((await FollowUpReminder.findById(task._id).lean() as any).assignedTo)).toBe(A);
  expect(String((await FollowUpReminder.findById(done._id).lean() as any).assignedTo)).toBe(OLD); // closed tasks stay
  const callTasks = await FollowUpReminder.find({ leadId: without, assignedTo: A }).lean();
  expect(callTasks).toHaveLength(1);
  expect(callTasks[0].title).toMatch(/reassigned to you/);
  expect(await FollowUpReminder.countDocuments({ leadId: withTask, assignedTo: A, automationKey: /bulk-reassign/ })).toBe(0);
  const l = await get(without);
  expect(String(l.stageId)).toBe(NEW_STAGE);
  expect(l.activities.some((a: any) => a.type === 'note' && a.description === 'Old leads from Ravi')).toBe(true);
});

it('does not use up the daily limit for new leads', async () => {
  await saveAssignmentConfig(TID, { mode: 'round_robin', members: [{ userId: A, maxPerDay: 1 }], rules: [] }, OLD);
  for (let i = 0; i < 3; i++) await lead(OLD);
  await run({ counsellorIds: [A] });
  expect(await Lead.countDocuments({ tenantId: T, assignedTo: A })).toBe(3);
  const fresh = await lead(null);
  expect(await assignLead(TID, fresh)).toBe(A);
  const opts = await reassignOptions(TID);
  expect(opts.defaultIds).toEqual([A]);
  expect(opts.counsellors.find((c) => c._id === A)?.openLeads).toBe(4);
});

it('undo puts owner, stage and tasks back, cancels the call tasks, and leaves leads worked on since', async () => {
  const a = await lead(OLD);
  const b = await lead(OLD);
  const task = await FollowUpReminder.create({ tenantId: T, leadId: a, assignedTo: OLD, createdBy: OLD, type: 'call', title: 'Call back', scheduledAt: new Date(Date.now() + 3600_000) } as any);
  const r: any = await run({ counsellorIds: [A], stageId: NEW_STAGE });
  // Someone reassigns b by hand afterwards: undo must not touch it.
  await Lead.updateOne({ _id: b }, { $set: { assignedTo: C, 'assignment.assignedTo': C, 'assignment.bulkRunId': null } });

  const { done } = await startUndo(TID, String(r._id), { id: OLD, role: 'TENANT_ADMIN', name: 'Admin' });
  await done;
  const after: any = await getRun(TID, String(r._id));
  expect(after.status).toBe('undone');
  expect(after.undo).toEqual({ restored: 1, leftAlone: 1, stageFailed: 0 });
  const la = await get(a);
  expect(String(la.assignedTo)).toBe(OLD);
  expect(String(la.stageId)).toBe(FOLLOW_STAGE);
  expect(la.assignment.bulkRunId).toBeNull();
  expect(String((await FollowUpReminder.findById(task._id).lean() as any).assignedTo)).toBe(OLD);
  expect(String((await get(b)).assignedTo)).toBe(C);
  const callTask: any = await FollowUpReminder.findOne({ leadId: b, automationKey: /bulk-reassign/ }).lean();
  expect(callTask.status).toBe('scheduled'); // b was left alone, so its task stays
  await expect(startUndo(TID, String(r._id), { id: OLD, role: 'TENANT_ADMIN', name: 'Admin' })).rejects.toThrow(/already undone/);
});

it('only the person who ran it or an admin can undo, and only within 7 days', async () => {
  await lead(OLD);
  const r: any = await run({ counsellorIds: [A] });
  await expect(startUndo(TID, String(r._id), { id: B, role: 'STAFF', name: 'B' })).rejects.toThrow(/Only the person/);
  await LeadBulkReassign.collection.updateOne({ _id: r._id }, { $set: { createdAt: new Date(Date.now() - 8 * 86_400_000) } });
  await expect(startUndo(TID, String(r._id), { id: OLD, role: 'TENANT_ADMIN', name: 'Admin' })).rejects.toThrow(/within 7 days/);
});

it('refuses a non-counsellor and a bulk move to Enrolled', async () => {
  const trainer = await mkUser('trainer@x.in', 'STAFF');
  await lead(OLD);
  await expect(planReassign(input({ counsellorIds: [trainer] }))).rejects.toThrow(/cannot be assigned leads/);
  await expect(planReassign(input({ stageId: ENROLLED }))).rejects.toThrow(/cannot be enrolled in bulk/);
});

it('the new owner\'s first-call clock starts at the bulk reassignment; the old owner keeps their first call, undo too', async () => {
  const called = new Date(Date.now() - 86_400_000);
  const id = await lead(OLD);
  await Lead.updateOne({ _id: id }, { $set: { 'assignment.assignedAt': new Date(Date.now() - 2 * 86_400_000), 'assignment.firstCallAt': called } });
  const r: any = await run({ leadFilter: { tenantId: T, _id: new mongoose.Types.ObjectId(id) }, counsellorIds: [A] });
  let l = await get(id);
  expect(String(l.assignedTo)).toBe(A);
  expect(l.assignment.firstCallAt).toBeNull();
  expect(new Date(l.assignment.previousAssignees.at(-1).firstCallAt).getTime()).toBe(called.getTime());

  const aCall = new Date();
  await Lead.updateOne({ _id: id }, { $set: { 'assignment.firstCallAt': aCall } });
  const u = await startUndo(TID, String(r._id), { id: OLD, role: 'TENANT_ADMIN', name: 'Admin' } as any); await (u as any).done;
  l = await get(id);
  expect(String(l.assignedTo)).toBe(OLD);
  expect(l.assignment.firstCallAt).toBeNull();
  const last = l.assignment.previousAssignees.at(-1);
  expect(String(last.userId)).toBe(A);
  expect(new Date(last.firstCallAt).getTime()).toBe(aCall.getTime());
});

it('a sub-stage that needs a reason: refused before anything changes without one, moved with one, undo puts the old reason back', async () => {
  const reassigned: any = await LeadSubStage.create({ tenantId: T, stageId: NEW_STAGE, name: 'Re-Assigned', order: 0, requiresReason: true } as any);
  const why: any = await LeadReason.create({ tenantId: T, stageId: NEW_STAGE, subStageId: reassigned._id, name: 'Counsellor changed', order: 0 } as any);
  const noAns: any = await LeadSubStage.create({ tenantId: T, stageId: FOLLOW_STAGE, name: 'No answer', order: 0, requiresReason: true } as any);
  const busy: any = await LeadReason.create({ tenantId: T, stageId: FOLLOW_STAGE, subStageId: noAns._id, name: 'Busy', order: 0 } as any);
  const id = await lead(OLD, { subStageId: noAns._id, reasonId: busy._id });

  // Bug 2026-12-16: the run reassigned 23 leads and then refused every stage move.
  await expect(planReassign(input({ counsellorIds: [A], stageId: NEW_STAGE, subStageId: String(reassigned._id) }))).rejects.toThrow(/needs a reason/);
  await expect(startReassign(input({ counsellorIds: [A], stageId: NEW_STAGE, subStageId: String(reassigned._id) }))).rejects.toThrow(/needs a reason/);
  expect(String((await get(id)).assignedTo)).toBe(OLD);

  const r: any = await run({ counsellorIds: [A], stageId: NEW_STAGE, subStageId: String(reassigned._id), reasonId: String(why._id) });
  expect(r.stage).toMatchObject({ moved: 1, failed: 0 });
  expect(r.stageName).toBe('New › Re-Assigned · Counsellor changed');
  const moved = await get(id);
  expect(String(moved.stageId)).toBe(NEW_STAGE);
  expect(String(moved.reasonId)).toBe(String(why._id));

  const { done } = await startUndo(TID, String(r._id), { id: OLD, role: 'TENANT_ADMIN', name: 'Admin' });
  await done;
  const back = await get(id);
  expect(String(back.stageId)).toBe(FOLLOW_STAGE);
  expect(String(back.subStageId)).toBe(String(noAns._id));
  expect(String(back.reasonId)).toBe(String(busy._id));
  expect((await getRun(TID, String(r._id)) as any).undo.stageFailed).toBe(0);
});

it('a sub-stage that needs a reason but has no list takes a typed one; a refused move is reported with its reason', async () => {
  const sub: any = await LeadSubStage.create({ tenantId: T, stageId: NEW_STAGE, name: 'Re-Assigned', order: 0, requiresReason: true } as any);
  await lead(OLD);
  await expect(planReassign(input({ counsellorIds: [A], stageId: NEW_STAGE, subStageId: String(sub._id) }))).rejects.toThrow(/type one/);
  const r: any = await run({ counsellorIds: [A], stageId: NEW_STAGE, subStageId: String(sub._id), reasonText: 'Old leads' });
  expect(r.stage.moved).toBe(1);
  expect(r.stageErrors).toEqual([]);
});
