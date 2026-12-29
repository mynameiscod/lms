/**
 * Follow-up alerts (2026-12-24): the lead's owner hears about follow-ups before they are due, when
 * they are overdue, and in a morning list; the manager when asked. Push etc. are faked.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import User from '../../models/User';
import Notification from '../../models/Notification';
import { SalesTeam } from '../../models/SalesTeam';
import { LeadAlertSetting, LeadAlertLog, PushDevice, LeadAlertMark } from '../../models/LeadAlert';
import * as alerts from '../../services/leadAlertService';
import { runFollowUpAlertsFor, followUpsOf } from '../../services/leadFollowUpAlertService';
import { saveSettings } from '../../controllers/leadAlertController';

jest.setTimeout(180_000);

const tid = new mongoose.Types.ObjectId();
const T = String(tid);
let openStage: any; let lostStage: any;
const pushed: any[] = [];
const emailed: any[] = [];

beforeAll(async () => {
  await startMongo();
  // "Alerted once" is a unique index: wait for it, not for autoIndex to win a race with the first claim.
  await LeadAlertMark.syncIndexes();
  alerts.outbound.push = (async (_s: any, payload: any) => { pushed.push(payload); return { ok: true, status: 201 }; }) as any;
  alerts.outbound.email = (async (_t: string, to: string, subject: string) => { emailed.push({ to, subject }); return true; }) as any;
});
afterAll(stopMongo);
beforeEach(async () => {
  pushed.length = 0; emailed.length = 0; alerts._resetVapidCache();
  openStage = await LeadStage.create({ tenantId: tid, name: 'Contacting', order: 0, color: '#000000', milestone: 'contacting' } as any);
  lostStage = await LeadStage.create({ tenantId: tid, name: 'Lost', order: 1, color: '#000000', milestone: 'lost' } as any);
});
afterEach(clearCollections);

let n = 0;
const user = (first: string, extra: any = {}) => User.create({
  tenantId: tid, firstName: first, lastName: 'K', email: `${first.toLowerCase()}${++n}@example.com`, password: 'Password1!', role: 'STAFF', ...extra,
} as any);
const lead = (name: string, owner: any, nextFollowUp: Date | null, extra: any = {}) => new Lead({
  tenantId: tid, name, phone: `91000${String(++n).padStart(5, '0')}`, source: 'website', courseInterest: ['Java Full Stack'], stageId: openStage._id,
  createdBy: owner._id, assignedTo: owner._id, nextFollowUp, ...extra,
} as any).save();
const device = (u: any) => PushDevice.create({ tenantId: tid, userId: u._id, endpoint: `https://push.example.com/${u._id}`, p256dh: 'x', auth: 'y' });
// 14:00 IST on a Wednesday: after the 09:30 morning window, not quiet.
const NOW = new Date('2026-12-23T08:30:00.000Z');
const min = (m: number) => new Date(NOW.getTime() + m * 60_000);
const titles = async (u: any) => (await Notification.find({ userId: u._id }).sort({ createdAt: 1 }).lean()).map((x: any) => x.title);

describe('follow-up alerts', () => {
  it('are on by default even with lead alerts off: due soon and overdue, once each, push but no email', async () => {
    const ravi = await user('Ravi'); await device(ravi);
    await lead('Priya', ravi, min(10));      // due in 10 min → soon
    await lead('Anu', ravi, min(-30));       // 30 min late → overdue
    await lead('Kiran', ravi, min(-5));      // only 5 min late → not yet
    await lead('Old', ravi, min(-20 * 60));  // 20 h ago → morning list only
    await lead('Later', ravi, min(90));      // later today → nothing

    const out = await runFollowUpAlertsFor(T, NOW);
    expect(out).toMatchObject({ soon: 1, overdue: 1, manager: 0, morning: 0 });
    expect(await titles(ravi)).toEqual(['⏰ Follow-up in 10 min: Priya', '🔴 Follow-up overdue: Anu']);
    expect(pushed.map((p) => p.title)).toEqual(['Follow-up in 10 min: Priya', 'Follow-up overdue: Anu']);
    expect(emailed).toHaveLength(0);

    // Next minute: nothing again.
    expect(await runFollowUpAlertsFor(T, new Date(NOW.getTime() + 60_000))).toMatchObject({ soon: 0, overdue: 0 });
    expect(await Notification.countDocuments({ userId: ravi._id })).toBe(2);
  });

  it('a follow-up moved to a new time alerts again; Lost leads, unassigned and the system counsellor never alert', async () => {
    const ravi = await user('Ravi');
    const sys = await user('System', { isSystemUser: true });
    const p = await lead('Priya', ravi, min(-30));
    await lead('Gone', ravi, min(-30), { stageId: lostStage._id });
    await lead('Bot', sys, min(-30));
    await new Lead({ tenantId: tid, name: 'Nobody', phone: '9199999999', source: 'website', stageId: openStage._id, createdBy: ravi._id, nextFollowUp: min(-30) } as any).save();

    expect((await runFollowUpAlertsFor(T, NOW)).overdue).toBe(1);
    await Lead.updateOne({ _id: p._id }, { $set: { nextFollowUp: min(40) } });
    // 30 min later the new time is 10 min away.
    expect((await runFollowUpAlertsFor(T, min(30))).soon).toBe(1);
    expect(await titles(ravi)).toEqual(['🔴 Follow-up overdue: Priya', '⏰ Follow-up in 10 min: Priya']);
    expect(await Notification.countDocuments({ userId: sys._id })).toBe(0);
  });

  it('many at once are one alert per person', async () => {
    const ravi = await user('Ravi');
    for (const nm of ['A1', 'A2', 'A3', 'A4']) await lead(nm, ravi, min(-40));
    expect((await runFollowUpAlertsFor(T, NOW)).overdue).toBe(1);
    expect(await titles(ravi)).toEqual(['🔴 4 follow-ups overdue']);
  });

  it('switched off: nothing; quiet hours: nothing until they end', async () => {
    const ravi = await user('Ravi');
    await lead('Priya', ravi, min(-30));
    await LeadAlertSetting.create({ tenantId: tid, quiet: { on: true, start: '13:00', end: '15:00' } });
    expect((await runFollowUpAlertsFor(T, NOW)).overdue).toBe(0);
    expect((await runFollowUpAlertsFor(T, min(70))).overdue).toBe(1); // 15:10 IST
    await LeadAlertSetting.updateOne({ tenantId: tid }, { $set: { 'followUps.on': false } });
    await lead('Anu', ravi, min(30));
    expect(await runFollowUpAlertsFor(T, min(80))).toMatchObject({ soon: 0, overdue: 0 });
  });

  it('the manager hears about it when switched on, after the set minutes', async () => {
    const ravi = await user('Ravi'); const mgr = await user('Meena');
    await SalesTeam.create({ tenantId: tid, name: 'Team A', managerId: mgr._id, memberIds: [ravi._id], active: true } as any);
    await LeadAlertSetting.create({ tenantId: tid, followUps: { ...followUpsOf(null), managerOn: true, managerAfterMin: 60 } });
    await lead('Priya', ravi, min(-90));
    await lead('Anu', ravi, min(-30));
    const out = await runFollowUpAlertsFor(T, NOW);
    expect(out).toMatchObject({ overdue: 1, manager: 1 });
    expect(await titles(mgr)).toEqual(["⚠️ Ravi K's follow-up with Priya is overdue"]);
  });

  it('morning list once a working day at the set time', async () => {
    const ravi = await user('Ravi');
    await lead('Old', ravi, new Date('2026-12-20T05:00:00Z'));
    await lead('Older', ravi, new Date('2026-12-19T05:00:00Z'));
    await lead('Today', ravi, new Date('2026-12-23T10:00:00Z'));
    await lead('Tomorrow', ravi, new Date('2026-12-24T10:00:00Z'));
    const nine = new Date('2026-12-23T03:50:00Z'); // 09:20 IST
    expect((await runFollowUpAlertsFor(T, nine)).morning).toBe(0);
    const at = new Date('2026-12-23T04:01:00Z'); // 09:31 IST
    expect((await runFollowUpAlertsFor(T, at)).morning).toBe(1);
    expect((await runFollowUpAlertsFor(T, new Date(at.getTime() + 60_000))).morning).toBe(0);
    expect(await titles(ravi)).toEqual(['🌅 Your follow-ups today: 1 due today, 2 overdue']);
  });

  it('saving settings keeps follow-ups, checks the times, and a log row names the stage', async () => {
    const admin = await user('Admin', { role: 'TENANT_ADMIN' });
    const res: any = { statusCode: 200 }; res.status = (c: number) => { res.statusCode = c; return res; }; res.json = (b: any) => { res.body = b; return res; };
    const base = { enabled: false, channels: { sound: true, push: true, email: false, whatsapp: false }, whatsapp: {}, escalation: { remindOn: true, remindAfterMin: 30, managerOn: true, managerAfterMin: 60 }, quiet: { on: false, start: '21:00', end: '08:00' } };
    const req = (body: any) => ({ user: { id: String(admin._id), role: 'TENANT_ADMIN', tenantId: T }, tenantId: T, body, params: {}, query: {} } as any);

    await saveSettings(req({ ...base, followUps: { ...followUpsOf(null), soonMin: 999, morningAt: '8:45', managerOn: true, managerAfterMin: 10, overdueAfterMin: 15 } }), res);
    expect(res.statusCode).toBe(400);

    res.statusCode = 200;
    await saveSettings(req({ ...base, followUps: { ...followUpsOf(null), soonMin: 999, morningAt: '8:45', email: true } }), res);
    expect(res.statusCode).toBe(200);
    const fu = res.body.data.settings.followUps;
    expect(fu).toMatchObject({ on: true, soonMin: 120, morningAt: '8:45', email: true });
    expect(fu.onAt).toBeTruthy();

    // An older screen without followUps keeps what is saved.
    await saveSettings(req(base), res);
    expect(res.body.data.settings.followUps).toMatchObject({ soonMin: 120, email: true });

    const ravi = await user('Ravi');
    await lead('Priya', ravi, new Date(Date.now() + 5 * 60_000));
    await runFollowUpAlertsFor(T);
    expect(emailed.map((e) => e.subject)).toEqual([expect.stringMatching(/^Follow-up in \d+ min: Priya/)]);
    expect(await LeadAlertLog.countDocuments({ stage: 'fu_soon', channel: 'email', status: 'sent' })).toBe(1);
  });
});
