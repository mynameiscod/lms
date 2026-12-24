/**
 * Lost leads that come back, and "no Lost without a contact attempt" (owner decisions 2026-12-11).
 * Real database: services/leadComebackService.ts through recordReEnquiry and changeStage.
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
import LeadComebackConfig from '../../models/LeadComebackConfig';
import { recordReEnquiry, RE_ENQUIRY_QUIET_MS } from '../../services/leadReEnquiryService';
import { changeStage, LifecycleError } from '../../services/leadLifecycleService';
import { saveAssignmentConfig } from '../../services/leadAssignmentService';
import {
  forgetComeback, comebackSettingsView, saveComebackSettings, comebackReport, contactAttempted, lostCheckForLead, ComebackError,
} from '../../services/leadComebackService';

const T = new mongoose.Types.ObjectId();
const DAY = 86_400_000;
let fresh: any, contacting: any, lost: any, wrongNo: any, enrolled: any, notInterested: any, duplicate: any;
let ADMIN = ''; let A = ''; let B = ''; let C = '';

const staff = async (email: string, role = 'TENANT_ADMIN', isActive = true) =>
  String((await User.collection.insertOne({ tenantId: T, email, firstName: email.split('@')[0], role, isActive } as any)).insertedId);

beforeAll(async () => { await startMongo(); });
afterAll(async () => { await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  forgetComeback();
  const mk = (name: string, order: number, extra: any = {}) => LeadStage.create({ tenantId: T, name, order, color: '#000000', isActive: true, ...extra } as any);
  fresh = await mk('New Lead', 0, { milestone: 'new', isDefault: true });
  contacting = await mk('Contacting', 1, { milestone: 'contacting' });
  enrolled = await mk('Enrolled', 2, { milestone: 'enrolled' });
  lost = await mk('Lost', 3, { milestone: 'lost', isLostStage: true, category: 'lost' });
  wrongNo = await mk('Wrong Number', 4, { milestone: 'lost', isLostStage: true, category: 'lost' });
  notInterested = await LeadSubStage.create({ tenantId: T, stageId: lost._id, name: 'Not interested' });
  duplicate = await LeadSubStage.create({ tenantId: T, stageId: lost._id, name: 'Duplicate lead' });
  ADMIN = await staff('admin@x.in', 'TENANT_ADMIN');
  A = await staff('kavitha@x.in'); B = await staff('ameesha@x.in'); C = await staff('ravi.c@x.in');
  await saveAssignmentConfig(String(T), { mode: 'round_robin', members: [{ userId: A }, { userId: B }], rules: [] } as any, ADMIN);
});

/** A lead closed as Lost `daysAgo` days ago, owned by `owner`. */
const lostLead = (daysAgo: number, owner: string | null, over: any = {}) => Lead.create({
  tenantId: T, name: 'Jagadeesh', phone: `98765${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`, stageId: lost._id, createdBy: ADMIN,
  assignedTo: owner, assignment: owner ? { assignedTo: owner, assignedAt: new Date(Date.now() - (daysAgo + 1) * DAY) } : undefined,
  lostAt: new Date(Date.now() - daysAgo * DAY), lostReason: 'Wrong audience', courseInterest: [], ...over,
} as any);
const reload = (id: any): Promise<any> => Lead.findById(id).lean() as any;
const meta = { channel: 'meta_form' as const, campaignName: 'Career Foundation', adName: 'Reel 3' };

describe('a Lost lead that comes back (default: reopen)', () => {
  it('moves to New Lead with the old close in the note, keeps its owner, and gets a follow-up due now', async () => {
    const l = await lostLead(30, A);
    const out = await recordReEnquiry(String(T), l._id, meta);
    expect(out).toMatchObject({ reopened: true, toStageName: 'New Lead', wasLost: { stageName: 'Lost', reason: 'Wrong audience', days: 30 } });
    const after = await reload(l._id);
    expect(String(after.stageId)).toBe(String(fresh._id));
    expect(String(after.assignedTo)).toBe(A);
    expect(after.lostAt).toBeUndefined();
    expect(after.reEnquiryUnseen).toBe(true);
    const notes = after.activities.map((a: any) => a.description);
    expect(notes.some((d: string) => d.startsWith('🔁 Enquired again via a Meta ad form (Career Foundation › Reel 3)'))).toBe(true);
    expect(notes.some((d: string) => /Came back via a Meta ad form.*Was Lost \(Lost · Wrong audience\) on .*30 days ago\. Reopened automatically\./.test(d))).toBe(true);
    expect(notes.some((d: string) => d.startsWith('Stage changed from "Lost" to "New Lead"'))).toBe(true);
    const fu: any = await FollowUpReminder.findOne({ leadId: l._id }).lean();
    expect(String(fu.assignedTo)).toBe(A);
    expect(Math.abs(new Date(fu.scheduledAt).getTime() - Date.now())).toBeLessThan(60_000);
    const last = after.reEnquiries[after.reEnquiries.length - 1];
    expect(last).toMatchObject({ channel: 'meta_form', wasLost: true, lostStage: 'Lost', lostReason: 'Wrong audience', lostDays: 30, reopened: true, reopenedTo: 'New Lead' });
  });

  it('goes through Lead Assignment when it was lost 90+ days ago', async () => {
    const l = await lostLead(160, C);
    const out = await recordReEnquiry(String(T), l._id, meta);
    expect(out?.reopened).toBe(true);
    const after = await reload(l._id);
    expect([A, B]).toContain(String(after.assignedTo));
    expect(out?.reassignedTo).toBe(String(after.assignedTo));
    const fu: any = await FollowUpReminder.findOne({ leadId: l._id }).lean();
    expect(String(fu.assignedTo)).toBe(String(after.assignedTo));
  });

  it('goes through Lead Assignment when the owner has left, or nobody owns it', async () => {
    const gone = await staff('left@x.in', 'TENANT_ADMIN', false);
    const l1 = await lostLead(10, gone);
    await recordReEnquiry(String(T), l1._id, meta);
    expect([A, B]).toContain(String((await reload(l1._id)).assignedTo));
    const l2 = await lostLead(10, null);
    await recordReEnquiry(String(T), l2._id, meta);
    expect([A, B]).toContain(String((await reload(l2._id)).assignedTo));
  });

  it('keeps a working owner when Lead Assignment picks nobody (manual mode)', async () => {
    await saveAssignmentConfig(String(T), { mode: 'manual', members: [], rules: [] } as any, ADMIN);
    const l = await lostLead(200, C);
    await recordReEnquiry(String(T), l._id, meta);
    const after = await reload(l._id);
    expect(String(after.stageId)).toBe(String(fresh._id));
    expect(String(after.assignedTo)).toBe(C);
  });

  it('a second submission within the quiet window is the same enquiry', async () => {
    const l = await lostLead(30, A);
    await recordReEnquiry(String(T), l._id, meta);
    // Someone moves it back to Lost, then the same person taps submit again a minute later.
    await Lead.updateOne({ _id: l._id }, { $set: { stageId: lost._id } });
    expect(await recordReEnquiry(String(T), l._id, { ...meta, at: new Date(Date.now() + 60_000) })).toBeUndefined();
    expect(String((await reload(l._id)).stageId)).toBe(String(lost._id));
    expect(RE_ENQUIRY_QUIET_MS).toBe(600_000);
  });

  it('an Enrolled lead is flagged, never reopened', async () => {
    const l = await Lead.create({ tenantId: T, name: 'Sita', phone: '9000000001', stageId: enrolled._id, createdBy: ADMIN, assignedTo: A, courseInterest: [] } as any);
    const out = await recordReEnquiry(String(T), l._id, meta);
    expect(out).toMatchObject({ enrolled: true });
    const after = await reload(l._id);
    expect(String(after.stageId)).toBe(String(enrolled._id));
    expect(after.reEnquiryUnseen).toBe(true);
    expect(after.reEnquiries[0].enrolled).toBe(true);
  });

  it('a lead in a working stage keeps its stage', async () => {
    const l = await Lead.create({ tenantId: T, name: 'Ravi', phone: '9000000002', stageId: contacting._id, createdBy: ADMIN, assignedTo: A, courseInterest: [] } as any);
    const out = await recordReEnquiry(String(T), l._id, meta);
    expect(out?.wasLost).toBeUndefined();
    expect(String((await reload(l._id)).stageId)).toBe(String(contacting._id));
  });
});

describe('the other modes', () => {
  it('flag only: the stage stays Lost and the return is recorded as Lost', async () => {
    await saveComebackSettings(String(T), ADMIN, { mode: 'flag_only' });
    const l = await lostLead(30, A);
    const out = await recordReEnquiry(String(T), l._id, meta);
    expect(out).toMatchObject({ reopened: false, wasLost: { days: 30 } });
    const after = await reload(l._id);
    expect(String(after.stageId)).toBe(String(lost._id));
    expect(after.reEnquiries[0]).toMatchObject({ wasLost: true, reopened: false });
  });

  it('reopen after N days: lost recently stays Lost, lost long enough reopens', async () => {
    await saveComebackSettings(String(T), ADMIN, { mode: 'reopen_after_days', afterDays: 7 });
    const recent = await lostLead(3, A);
    await recordReEnquiry(String(T), recent._id, meta);
    expect(String((await reload(recent._id)).stageId)).toBe(String(lost._id));
    const old = await lostLead(10, A);
    await recordReEnquiry(String(T), old._id, meta);
    expect(String((await reload(old._id)).stageId)).toBe(String(fresh._id));
  });

  it('reopens to the stage the admin picked', async () => {
    await saveComebackSettings(String(T), ADMIN, { mode: 'reopen', reopenStageId: String(contacting._id) });
    const l = await lostLead(30, A);
    await recordReEnquiry(String(T), l._id, meta);
    expect(String((await reload(l._id)).stageId)).toBe(String(contacting._id));
  });
});

describe('every channel', () => {
  it('WhatsApp (onlyIfLost) counts only for a Lost lead', async () => {
    const open = await Lead.create({ tenantId: T, name: 'Open', phone: '9000000003', stageId: contacting._id, createdBy: ADMIN, assignedTo: A, courseInterest: [] } as any);
    expect(await recordReEnquiry(String(T), open._id, { channel: 'whatsapp', onlyIfLost: true })).toBeUndefined();
    expect((await reload(open._id)).reEnquiryCount || 0).toBe(0);
    const l = await lostLead(30, A);
    const out = await recordReEnquiry(String(T), l._id, { channel: 'whatsapp', onlyIfLost: true });
    expect(out?.reopened).toBe(true);
    expect((await reload(l._id)).activities.some((a: any) => /Came back via WhatsApp/.test(a.description))).toBe(true);
  });

  it('Google Ads and the skill assessment have their own words', async () => {
    const l1 = await lostLead(30, A);
    await recordReEnquiry(String(T), l1._id, { channel: 'google_ads' });
    expect((await reload(l1._id)).activities.some((a: any) => /Enquired again via a Google Ads form/.test(a.description))).toBe(true);
    const l2 = await lostLead(30, A);
    await recordReEnquiry(String(T), l2._id, { channel: 'assessment' });
    expect((await reload(l2._id)).activities.some((a: any) => /Came back via the skill assessment/.test(a.description))).toBe(true);
  });
});

describe('no Lost without a contact attempt', () => {
  const COUNSELLOR = () => ({ id: A, role: 'STAFF' });
  const BOSS = () => ({ id: ADMIN, role: 'TENANT_ADMIN' });
  const newLead = (over: any = {}) => Lead.create({ tenantId: T, name: 'Kiran', phone: `91${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, stageId: fresh._id, createdBy: ADMIN, assignedTo: A, courseInterest: [], ...over } as any);
  const toLost = (l: any, actor: any, over: any = {}) => changeStage({ tenantId: String(T), leadId: String(l._id), stageId: String(lost._id), subStageId: String(notInterested._id), reasonText: 'Not interested', actor, source: 'manual', ...over });
  const refused = async (p: Promise<any>) => { const e = await p.then(() => null, (err) => err); expect(e).toBeInstanceOf(LifecycleError); expect(e.code).toBe('CONTACT_REQUIRED'); return e; };

  it('a counsellor cannot mark a never-contacted lead Lost', async () => {
    const l = await newLead();
    const e = await refused(toLost(l, COUNSELLOR()));
    expect(e.message).toMatch(/Call or message this lead before marking it Lost/);
    expect(String((await reload(l._id)).stageId)).toBe(String(fresh._id));
  });

  it('nor in bulk or from the edit form', async () => {
    const l = await newLead();
    await refused(toLost(l, COUNSELLOR(), { source: 'bulk' }));
    await refused(toLost(l, COUNSELLOR(), { source: 'edit', subStageId: undefined }));
  });

  it('an admin is asked to confirm, and the override is written on the lead', async () => {
    const l = await newLead();
    const e = await refused(toLost(l, BOSS()));
    expect(e.message).toMatch(/Mark Lost anyway/);
    const r = await toLost(l, BOSS(), { overrideNoContact: true });
    expect(r.status).toBe('moved');
    const act = (await reload(l._id)).activities.find((a: any) => a.type === 'status_change');
    expect(act.description).toContain('closed without a contact attempt (admin override)');
    expect(act.metadata.noContactOverride).toBe(true);
  });

  it('a counsellor\'s override flag does nothing', async () => {
    await refused(toLost(await newLead(), COUNSELLOR(), { overrideNoContact: true }));
  });

  it('a logged call, a dialled call, an unanswered-call step or a person\'s WhatsApp each count', async () => {
    const withCall = await newLead({ activities: [{ type: 'call', description: 'Called, no answer', createdBy: A, createdAt: new Date() }] });
    expect((await toLost(withCall, COUNSELLOR())).status).toBe('moved');
    const dialled = await newLead({ telecallerMetrics: { firstCallAt: new Date() } });
    expect((await toLost(dialled, COUNSELLOR())).status).toBe('moved');
    const ladder = await newLead({ noAnswer: { count: 2, of: 6 } });
    expect((await toLost(ladder, COUNSELLOR())).status).toBe('moved');
    const wa = await newLead({ activities: [{ type: 'whatsapp', description: 'WhatsApp opened', createdBy: A, createdAt: new Date(), metadata: { opened: true } }] });
    expect((await toLost(wa, COUNSELLOR())).status).toBe('moved');
  });

  it('automated messages and the lead\'s own messages do not count', async () => {
    const l = await newLead({ activities: [
      { type: 'whatsapp', description: 'WhatsApp template "welcome" sent', createdBy: ADMIN, createdAt: new Date() },
      { type: 'whatsapp', description: 'WhatsApp: hi, I want details', createdBy: String(T), createdAt: new Date() },
      { type: 'note', description: 'Looks like a student', createdBy: A, createdAt: new Date() },
    ] });
    expect(await contactAttempted(String(T), await reload(l._id))).toBe(false);
    await refused(toLost(l, COUNSELLOR()));
  });

  it('wrong numbers and duplicates need no call (picked by name until the admin saves)', async () => {
    expect((await changeStage({ tenantId: String(T), leadId: String((await newLead())._id), stageId: String(wrongNo._id), reasonText: 'Number does not exist', actor: COUNSELLOR(), source: 'manual' })).status).toBe('moved');
    expect((await toLost(await newLead(), COUNSELLOR(), { subStageId: String(duplicate._id) })).status).toBe('moved');
    const view = await comebackSettingsView(String(T));
    expect(view.exemptStageIds).toEqual([String(wrongNo._id)]);
    expect(view.exemptSubStageIds).toEqual([String(duplicate._id)]);
  });

  it('once saved, the admin\'s exemptions are the list', async () => {
    await saveComebackSettings(String(T), ADMIN, { exemptStageIds: [], exemptSubStageIds: [String(notInterested._id)] });
    expect((await toLost(await newLead(), COUNSELLOR())).status).toBe('moved');
    await refused(changeStage({ tenantId: String(T), leadId: String((await newLead())._id), stageId: String(wrongNo._id), reasonText: 'Number does not exist', actor: COUNSELLOR(), source: 'manual' }));
  });

  it('the follow-up ladder and other automations are never blocked', async () => {
    const l = await newLead();
    expect((await toLost(l, { id: A, role: 'SYSTEM' }, { source: 'automation' })).status).toBe('moved');
  });

  it('switched off, anyone may close a lead', async () => {
    await saveComebackSettings(String(T), ADMIN, { lostNeedsContact: false });
    expect((await toLost(await newLead(), COUNSELLOR())).status).toBe('moved');
  });

  it('the stage dialog\'s check says whether a contact is logged', async () => {
    const l = await newLead();
    expect(await lostCheckForLead(String(T), String(l._id))).toMatchObject({ enforced: true, contacted: false, exemptStageIds: [String(wrongNo._id)] });
    await Lead.updateOne({ _id: l._id }, { $set: { lastContactedAt: new Date() } });
    expect((await lostCheckForLead(String(T), String(l._id))).contacted).toBe(true);
  });
});

describe('settings', () => {
  it('defaults: reopen to the first New Lead stage, 90 days to reassign, contact required', async () => {
    const v = await comebackSettingsView(String(T));
    expect(v).toMatchObject({ mode: 'reopen', afterDays: 7, reopenStageId: String(fresh._id), reassignAfterDays: 90, lostNeedsContact: true });
  });

  it('refuses a Lost or Enrolled stage as the place to reopen to', async () => {
    await expect(saveComebackSettings(String(T), ADMIN, { reopenStageId: String(lost._id) })).rejects.toBeInstanceOf(ComebackError);
    await expect(saveComebackSettings(String(T), ADMIN, { reopenStageId: String(enrolled._id) })).rejects.toBeInstanceOf(ComebackError);
    expect(await LeadComebackConfig.countDocuments({ tenantId: T })).toBe(0);
  });
});

describe('the dashboard report', () => {
  it('counts comebacks by campaign: reopened, and enrolled since', async () => {
    const l1 = await lostLead(30, A); await recordReEnquiry(String(T), l1._id, meta);
    const l2 = await lostLead(50, A); await recordReEnquiry(String(T), l2._id, meta);
    const l3 = await lostLead(10, A); await recordReEnquiry(String(T), l3._id, { channel: 'website' });
    await Lead.updateOne({ _id: l2._id }, { $set: { 'milestones.enrolledAt': new Date(Date.now() + 1000) } });
    const r = await comebackReport(String(T), {});
    expect(r).toMatchObject({ total: 3, reopened: 3, enrolled: 1 });
    expect(r.rows[0]).toMatchObject({ campaign: 'Career Foundation', count: 2, reopened: 2, enrolled: 1, avgDaysLost: 40 });
    expect(r.rows[1]).toMatchObject({ campaign: null, channel: 'website', count: 1 });
    expect((await comebackReport(String(T), {}, new Date(Date.now() + DAY))).total).toBe(0);
  });
});
