/**
 * The System counsellor (owner decision 2026-12-18): a sub-stage such as "Looking for placements"
 * hands the lead to "System" — off every counsellor's list, follow-ups closed — and when it
 * enquires again it goes to a real counsellor as a fresh lead, notes kept.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(240_000);

jest.mock('../../services/settingsService', () => ({
  getStr: (_k: string, fallback = '') => fallback,
  getNum: (_k: string, fallback: number) => fallback,
  setMany: jest.fn(),
}));
jest.mock('../../services/googleSheetSyncService', () => ({ pushLeadStageChange: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../services/whatsAppDripService', () => ({ scheduleDripOnStageEntry: jest.fn().mockResolvedValue(undefined) }));

import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import LeadSubStage from '../../models/LeadSubStage';
import User from '../../models/User';
import FollowUpReminder from '../../models/FollowUpReminder';
import { changeStage } from '../../services/leadLifecycleService';
import { saveAssignmentConfig } from '../../services/leadAssignmentService';
import { recordReEnquiry } from '../../services/leadReEnquiryService';
import { forgetComeback } from '../../services/leadComebackService';
import { isCounsellor, listCounsellorsWithLoad, listCounsellors } from '../../services/leadCounsellorService';
import { systemCounsellorId, forgetSystemCounsellors, isSystemCounsellor, afterHandedToSystem } from '../../services/systemCounsellorService';

const T = new mongoose.Types.ObjectId();
let fresh: any, contacting: any, placement: any, callBack: any;
let ADMIN = ''; let A = ''; let B = '';

const staff = async (email: string, role = 'TENANT_ADMIN') =>
  String((await User.collection.insertOne({ tenantId: T, email, firstName: email.split('@')[0], lastName: 'X', role, isActive: true } as any)).insertedId);

beforeAll(async () => { await startMongo(); });
afterAll(async () => { await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  forgetComeback();
  forgetSystemCounsellors();
  const mk = (name: string, order: number, extra: any = {}) => LeadStage.create({ tenantId: T, name, order, color: '#000000', isActive: true, ...extra } as any);
  fresh = await mk('New Lead', 0, { milestone: 'new', isDefault: true });
  contacting = await mk('Contacting', 1, { milestone: 'contacting' });
  placement = await LeadSubStage.create({ tenantId: T, stageId: contacting._id, name: 'Looking for placements', requiresFollowUp: true, assignToSystem: true });
  callBack = await LeadSubStage.create({ tenantId: T, stageId: contacting._id, name: 'Interested', requiresFollowUp: true });
  ADMIN = await staff('admin@x.in');
  A = await staff('kavitha@x.in'); B = await staff('ameesha@x.in');
  await saveAssignmentConfig(String(T), { mode: 'round_robin', members: [{ userId: A }, { userId: B }], rules: [] } as any, ADMIN);
});

const newLead = (owner: string) => Lead.create({
  tenantId: T, name: 'Ravi', phone: `98765${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`, stageId: fresh._id, createdBy: ADMIN,
  assignedTo: owner, assignment: { assignedTo: owner, assignedAt: new Date() }, courseInterest: [],
} as any);
const reload = (id: any): Promise<any> => Lead.findById(id).lean() as any;

describe('the System account', () => {
  it('is created once per institute, cannot log in, and can be given leads', async () => {
    const id = await systemCounsellorId(String(T));
    forgetSystemCounsellors();
    expect(await systemCounsellorId(String(T))).toBe(id);
    const u: any = await User.findById(id).lean();
    expect(u).toMatchObject({ firstName: 'System', isActive: false, isSystemUser: true });
    expect(await isCounsellor(String(T), id)).toBe(true);
    expect(await isSystemCounsellor(String(T), id)).toBe(true);
    expect(await isSystemCounsellor(String(T), A)).toBe(false);
  });

  it('is last in the assign picker, and not in the plain counsellor list (round robin, reports)', async () => {
    const id = await systemCounsellorId(String(T));
    const picker: any[] = await listCounsellorsWithLoad(String(T));
    expect(picker[picker.length - 1]).toMatchObject({ _id: id, isSystem: true });
    expect((await listCounsellors(String(T))).map((c: any) => c._id)).not.toContain(id);
  });
});

describe('moving a lead to a "hand to System" sub-stage', () => {
  it('gives it to System, closes its follow-ups, and asks for no follow-up date', async () => {
    const l = await newLead(A);
    await changeStage({ tenantId: String(T), leadId: String(l._id), stageId: String(contacting._id), subStageId: String(callBack._id), nextFollowUp: new Date(Date.now() + 86_400_000), actor: { id: A, role: 'STAFF' }, source: 'manual' });
    expect(await FollowUpReminder.countDocuments({ leadId: l._id, status: 'scheduled' })).toBe(1);

    // No date given, even though the sub-stage says "follow-up required".
    await changeStage({ tenantId: String(T), leadId: String(l._id), stageId: String(contacting._id), subStageId: String(placement._id), actor: { id: A, role: 'STAFF' }, source: 'manual' });
    const after = await reload(l._id);
    const systemId = await systemCounsellorId(String(T));
    expect(String(after.assignedTo)).toBe(systemId);
    expect(String(after.assignment.assignedTo)).toBe(systemId);
    expect(after.nextFollowUp).toBeNull();
    expect(after.assignment.previousAssignees.map((p: any) => String(p.userId))).toContain(A);
    expect(after.activities.some((a: any) => /handed to the System counsellor \("Looking for placements"\)/.test(a.description))).toBe(true);
    expect(await FollowUpReminder.countDocuments({ leadId: l._id, status: 'scheduled' })).toBe(0);
    expect(await FollowUpReminder.countDocuments({ leadId: l._id, status: 'cancelled' })).toBe(1);
  });

  it('drops a follow-up date sent with it', async () => {
    const l = await newLead(A);
    await changeStage({ tenantId: String(T), leadId: String(l._id), stageId: String(contacting._id), subStageId: String(placement._id), nextFollowUp: new Date(Date.now() + 86_400_000), actor: { id: A, role: 'STAFF' }, source: 'manual' });
    expect(await FollowUpReminder.countDocuments({ leadId: l._id, status: 'scheduled' })).toBe(0);
    expect((await reload(l._id)).nextFollowUp).toBeNull();
  });

  it('a normal sub-stage still needs its follow-up and keeps the owner', async () => {
    const l = await newLead(A);
    await expect(changeStage({ tenantId: String(T), leadId: String(l._id), stageId: String(contacting._id), subStageId: String(callBack._id), actor: { id: A, role: 'STAFF' }, source: 'manual' }))
      .rejects.toMatchObject({ code: 'FOLLOW_UP_REQUIRED' });
    expect(String((await reload(l._id)).assignedTo)).toBe(A);
  });
});

describe('assigning to System by hand', () => {
  it('closes the open follow-ups', async () => {
    const l = await newLead(A);
    await FollowUpReminder.create({ tenantId: T, leadId: l._id, assignedTo: A, createdBy: A, type: 'call', title: 'x', scheduledAt: new Date(Date.now() + 3600_000) } as any);
    await Lead.updateOne({ _id: l._id }, { $set: { assignedTo: await systemCounsellorId(String(T)), nextFollowUp: new Date() } });
    await afterHandedToSystem(String(T), [l._id]);
    expect(await FollowUpReminder.countDocuments({ leadId: l._id, status: 'scheduled' })).toBe(0);
    expect((await reload(l._id)).nextFollowUp).toBeNull();
  });
});

describe('a System lead that enquires again', () => {
  it('goes to a real counsellor as a fresh lead, old notes kept', async () => {
    const l = await newLead(A);
    await Lead.updateOne({ _id: l._id }, { $push: { activities: { type: 'note', description: 'Only wants placement help', createdAt: new Date() } } });
    await changeStage({ tenantId: String(T), leadId: String(l._id), stageId: String(contacting._id), subStageId: String(placement._id), actor: { id: A, role: 'STAFF' }, source: 'manual' });
    const systemId = await systemCounsellorId(String(T));

    const out: any = await recordReEnquiry(String(T), l._id, { channel: 'meta_form' as const, campaignName: 'Java FS', adName: 'Reel 1' });
    expect(out).toMatchObject({ fromSystem: true, reopened: true, toStageName: 'New Lead' });
    const after = await reload(l._id);
    expect([A, B]).toContain(String(after.assignedTo));
    expect(String(after.assignedTo)).not.toBe(systemId);
    expect(String(after.stageId)).toBe(String(fresh._id));
    expect(after.subStageId).toBeUndefined();
    const notes = after.activities.map((a: any) => a.description);
    expect(notes).toContain("Only wants placement help");
    expect(notes.some((d: string) => /Was parked with the System counsellor \(Contacting › Looking for placements\)\. Given to a counsellor as a fresh lead\./.test(d))).toBe(true);
    expect(after.assignment.previousAssignees.map((p: any) => String(p.userId))).toContain(systemId);
    expect(await FollowUpReminder.countDocuments({ leadId: l._id, status: 'scheduled', assignedTo: after.assignedTo })).toBe(1);
  });
});
