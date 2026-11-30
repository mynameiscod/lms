/**
 * Lead Alerts (2026-11-30): the admin's switches decide who hears about a new lead, how, and the
 * escalations when nobody calls. Outside services (mail, push, WhatsApp) are faked.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';
import Lead from '../../models/Lead';
import User from '../../models/User';
import Notification from '../../models/Notification';
import WhatsAppTemplate from '../../models/WhatsAppTemplate';
import { SalesTeam } from '../../models/SalesTeam';
import { LeadAlertSetting, LeadAlertLog, PushDevice, LeadAlertPerson } from '../../models/LeadAlert';
import * as alerts from '../../services/leadAlertService';
import { saveSettings, savePerson, subscribe } from '../../controllers/leadAlertController';

jest.setTimeout(180_000);

const tid = new mongoose.Types.ObjectId();
const stage = new mongoose.Types.ObjectId();
const sent = { email: [] as any[], push: [] as any[], whatsapp: [] as any[] };
let pushStatus = 201;

beforeAll(async () => {
  await startMongo();
  alerts.outbound.email = (async (_t: string, to: string, subject: string) => { sent.email.push({ to, subject }); return true; }) as any;
  alerts.outbound.push = (async (sub: any, payload: any) => { sent.push.push({ endpoint: sub.endpoint, payload }); return { ok: pushStatus < 300, status: pushStatus, gone: pushStatus === 410, error: pushStatus < 300 ? undefined : `push service said ${pushStatus}` }; }) as any;
  alerts.outbound.whatsapp = (async (_t: string, t: any, phone: string, opts: any) => { sent.whatsapp.push({ template: t.name, phone, opts }); return { ok: true, messageId: `wamid.${sent.whatsapp.length}` }; }) as any;
});
afterAll(stopMongo);
beforeEach(() => { sent.email = []; sent.push = []; sent.whatsapp = []; pushStatus = 201; alerts._resetVapidCache(); });
afterEach(clearCollections);

let n = 0;
const user = (first: string, extra: any = {}) => User.create({
  tenantId: tid, firstName: first, lastName: 'K', email: `${first.toLowerCase()}${++n}@example.com`, password: 'Password1!', role: 'STAFF', ...extra,
} as any);
const lead = (name: string, owner: any, assignedAt: Date, extra: any = {}) => new Lead({
  tenantId: tid, name, phone: `90000${String(++n).padStart(5, '0')}`, source: 'website', courseInterest: ['Java Full Stack'], stageId: stage,
  createdBy: owner._id, assignedTo: owner._id, assignment: { assignedTo: owner._id, assignedAt }, ...extra,
} as any).save();
const settings = (over: any = {}) => LeadAlertSetting.create({ tenantId: tid, enabled: true, enabledAt: new Date(Date.now() - 864e5), ...over });
const at = (iso: string) => new Date(iso);
const fakeRes = () => { const r: any = { statusCode: 200 }; r.status = (c: number) => { r.statusCode = c; return r; }; r.json = (b: any) => { r.body = b; return r; }; return r; };
const call = async (fn: any, u: any, body: any, params: any = {}) => {
  const res = fakeRes();
  await fn({ user: { id: String(u._id), role: u.role, tenantId: String(tid) }, tenantId: String(tid), body, params, query: {} } as any, res);
  return res;
};

describe('switched off', () => {
  it('does what it always did: bell + popup, nothing else, no log', async () => {
    const ravi = await user('Ravi');
    await PushDevice.create({ tenantId: tid, userId: ravi._id, endpoint: 'https://push.example.com/1', p256dh: 'x', auth: 'y' });
    await lead('Priya', ravi, new Date());
    expect(await alerts.alertNewAssignments()).toBe(1);
    expect(await Notification.countDocuments({ userId: ravi._id, title: /New lead assigned: Priya/ })).toBe(1);
    expect(sent.push.length + sent.email.length + sent.whatsapp.length).toBe(0);
    expect(await LeadAlertLog.countDocuments()).toBe(0);
  });
});

describe('switched on', () => {
  it('sends on every channel that is on, one alert for a bulk assignment', async () => {
    const ravi = await user('Ravi', { phone: '9876543210' });
    const tpl = await WhatsAppTemplate.create({ tenantId: tid, name: 'lead_alert', category: 'UTILITY', status: 'APPROVED', body: 'Hi {{1}}, CRM alert: {{2}}.', buttons: [{ type: 'URL', text: 'Open', url: 'https://platform.codebegun.com/{{1}}' }] } as any);
    await settings({ channels: { sound: true, push: true, email: true, whatsapp: true }, whatsapp: { templateId: tpl._id, monthlyLimit: 100, pricePerMessage: 0.14 } });
    await PushDevice.create({ tenantId: tid, userId: ravi._id, endpoint: 'https://push.example.com/1', p256dh: 'x', auth: 'y' });
    const now = new Date();
    for (const nm of ['Priya', 'Anu', 'Kiran', 'Sita']) await lead(nm, ravi, now);
    expect(await alerts.alertNewAssignments(now)).toBe(1);

    expect(sent.push).toHaveLength(1);
    expect(sent.push[0].payload.title).toBe('4 new leads assigned to you');
    expect(sent.email).toHaveLength(1);
    expect(sent.whatsapp).toHaveLength(1);
    expect(sent.whatsapp[0]).toMatchObject({ template: 'lead_alert', phone: '9876543210' });
    expect(sent.whatsapp[0].opts.body).toEqual(['Ravi', expect.stringMatching(/^4 new leads are assigned to you \(Priya, Anu, Kiran and 1 more\)/)]);
    expect(sent.whatsapp[0].opts.urlButtonParam).toBe('follow-up-queue');

    const logs: any[] = await LeadAlertLog.find({}).lean();
    expect(logs.map((l) => `${l.channel}:${l.status}`).sort()).toEqual(['email:sent', 'inapp:sent', 'push:sent', 'whatsapp:sent']);
    expect(logs.find((l) => l.channel === 'whatsapp')).toMatchObject({ cost: 0.14, wamid: 'wamid.1' });
    expect((await alerts.whatsAppUsage(String(tid))).sent).toBe(1);
  });

  it('WhatsApp: the person’s own number wins, "off" for a person and the monthly limit are respected', async () => {
    const [ravi, sita, admin] = await Promise.all([user('Ravi', { phone: '9876543210' }), user('Sita', { phone: '9876500000' }), user('Boss', { role: 'TENANT_ADMIN' })]);
    const tpl = await WhatsAppTemplate.create({ tenantId: tid, name: 'lead_alert', category: 'UTILITY', status: 'APPROVED', body: 'Hi {{1}}, {{2}}' } as any);
    await settings({ channels: { push: false, email: false, whatsapp: true }, whatsapp: { templateId: tpl._id, monthlyLimit: 1 } });
    await LeadAlertPerson.create({ tenantId: tid, userId: ravi._id, whatsapp: '+919111111111' });
    await LeadAlertPerson.create({ tenantId: tid, userId: sita._id, whatsappOff: true });
    const now = new Date();
    await lead('Priya', ravi, now);
    await lead('Anu', sita, now);
    await alerts.alertNewAssignments(now);
    expect(sent.whatsapp.map((w) => w.phone)).toEqual(['+919111111111']);
    expect(await LeadAlertLog.findOne({ userId: sita._id, channel: 'whatsapp' }).lean()).toMatchObject({ status: 'skipped', error: /off for this person/ });

    // The limit (1) is used: the next one is skipped and the admin is told, once.
    await lead('Kiran', ravi, new Date(now.getTime() + 1000));
    await alerts.alertNewAssignments(new Date(now.getTime() + 1500));
    await lead('Mina', ravi, new Date(now.getTime() + 2000));
    await alerts.alertNewAssignments(new Date(now.getTime() + 2500));
    expect(sent.whatsapp).toHaveLength(1);
    expect(await LeadAlertLog.countDocuments({ channel: 'whatsapp', status: 'skipped', error: /Monthly limit reached/ })).toBe(2);
    expect(await Notification.countDocuments({ userId: admin._id, title: /WhatsApp lead alerts paused/ })).toBe(1);
  });

  it('a phone that dropped its subscription is forgotten', async () => {
    const ravi = await user('Ravi');
    await settings({ channels: { push: true, email: false, whatsapp: false } });
    await PushDevice.create({ tenantId: tid, userId: ravi._id, endpoint: 'https://push.example.com/gone', p256dh: 'x', auth: 'y' });
    pushStatus = 410;
    await lead('Priya', ravi, new Date());
    await alerts.alertNewAssignments();
    expect(await PushDevice.countDocuments()).toBe(0);
    expect(await LeadAlertLog.findOne({ channel: 'push' }).lean()).toMatchObject({ status: 'failed', error: /410/ });
  });
});

describe('quiet hours', () => {
  it('holds push and email at night, then sends one summary per channel', async () => {
    const ravi = await user('Ravi');
    await settings({ channels: { push: true, email: true, whatsapp: false }, quiet: { on: true, start: '21:00', end: '08:00' } });
    await PushDevice.create({ tenantId: tid, userId: ravi._id, endpoint: 'https://push.example.com/1', p256dh: 'x', auth: 'y' });
    const night = at('2026-12-01T22:30:00+05:30');
    await lead('Priya', ravi, night);
    await alerts.alertNewAssignments(night);
    await lead('Anu', ravi, at('2026-12-01T23:30:00+05:30'));
    await alerts.alertNewAssignments(at('2026-12-01T23:30:10+05:30'));
    expect(sent.push.length + sent.email.length).toBe(0);
    expect(await Notification.countDocuments({ userId: ravi._id })).toBe(2);       // the bell still has both
    expect(await LeadAlertLog.countDocuments({ status: 'held' })).toBe(4);

    expect(await alerts.releaseHeld(at('2026-12-02T07:00:00+05:30'))).toBe(0);    // still quiet
    expect(await alerts.releaseHeld(at('2026-12-02T08:01:00+05:30'))).toBe(2);    // push + email
    expect(await alerts.releaseHeld(at('2026-12-02T08:02:00+05:30'))).toBe(0);    // once
    expect(sent.push).toHaveLength(1);
    expect(sent.push[0].payload.title).toBe('While you were away: 2 lead alerts');
    expect(sent.email).toHaveLength(1);
    expect(await LeadAlertLog.countDocuments({ status: 'released' })).toBe(4);
  });

  it('knows a range over midnight', () => {
    const s = { quiet: { on: true, start: '21:00', end: '08:00' } };
    expect(alerts.inQuietHours(s, at('2026-12-01T21:00:00+05:30'))).toBe(true);
    expect(alerts.inQuietHours(s, at('2026-12-01T07:59:00+05:30'))).toBe(true);
    expect(alerts.inQuietHours(s, at('2026-12-01T08:00:00+05:30'))).toBe(false);
    expect(alerts.inQuietHours({ quiet: { on: true, start: '13:00', end: '14:00' } }, at('2026-12-01T13:30:00+05:30'))).toBe(true);
    expect(alerts.inQuietHours({ quiet: { on: false, start: '00:00', end: '23:59' } }, new Date())).toBe(false);
  });
});

describe('escalation', () => {
  it('reminds the owner, then tells the team manager, once each; a call stops it; no team is logged', async () => {
    const [ravi, sita, mgr, loner] = await Promise.all([user('Ravi'), user('Sita'), user('Manager'), user('Loner')]);
    await SalesTeam.create({ tenantId: tid, name: 'Team A', managerId: mgr._id, memberIds: [ravi._id, sita._id], active: true } as any);
    await settings({ channels: { push: false, email: false, whatsapp: false }, escalation: { remindOn: true, remindAfterMin: 30, managerOn: true, managerAfterMin: 60, reassignOn: true } });
    const t0 = new Date(Date.now() - 2 * 3600_000);
    const priya = await lead('Priya', ravi, t0);
    await lead('Anu', sita, t0, { activities: [{ type: 'call', createdBy: sita._id, createdAt: new Date(t0.getTime() + 5 * 60_000), description: 'Called' }] });
    await lead('Kiran', loner, t0);

    const r1 = await alerts.runEscalations(new Date(t0.getTime() + 31 * 60_000));
    expect(r1).toEqual({ remind: 2, manager: 0 });   // Ravi + Loner; Sita called
    expect(await Notification.countDocuments({ userId: ravi._id, title: /Not called yet: Priya/ })).toBe(1);
    expect(await Notification.countDocuments({ userId: sita._id })).toBe(0);
    expect((await alerts.runEscalations(new Date(t0.getTime() + 40 * 60_000))).remind).toBe(0);   // once

    const r2 = await alerts.runEscalations(new Date(t0.getTime() + 61 * 60_000));
    expect(r2.manager).toBe(1);
    const n: any = await Notification.findOne({ userId: mgr._id }).lean();
    expect(n.title).toBe("⚠️ Ravi K hasn't called Priya");
    expect(n.link).toBe(`/leads/${priya._id}?reassign=1`);
    expect(await LeadAlertLog.findOne({ userId: loner._id, stage: 'manager' }).lean()).toMatchObject({ status: 'skipped', error: /not in an active sales team/ });
  });

  it('never escalates leads assigned before the switch was turned on', async () => {
    const ravi = await user('Ravi');
    const on = new Date(Date.now() - 3600_000);
    await settings({ enabledAt: on });
    await lead('Old', ravi, new Date(on.getTime() - 10 * 60_000));
    expect(await alerts.runEscalations(new Date())).toEqual({ remind: 0, manager: 0 });
  });
});

describe('admin screen', () => {
  it('checks the settings before saving and stamps when it was switched on', async () => {
    const admin = await user('Boss', { role: 'TENANT_ADMIN' });
    const base = { enabled: true, channels: { sound: true, push: true, email: true, whatsapp: false }, escalation: { remindOn: true, remindAfterMin: 30, managerOn: true, managerAfterMin: 20 }, quiet: { on: false } };
    expect((await call(saveSettings, admin, base)).statusCode).toBe(400);
    const pending = await WhatsAppTemplate.create({ tenantId: tid, name: 'lead_alert', category: 'UTILITY', status: 'PENDING', body: 'Hi {{1}}' } as any);
    const r2 = await call(saveSettings, admin, { ...base, escalation: { ...base.escalation, managerAfterMin: 60 }, channels: { ...base.channels, whatsapp: true }, whatsapp: { templateId: String(pending._id) } });
    expect(r2.statusCode).toBe(400);
    expect(r2.body.message).toMatch(/PENDING/);
    const ok = await call(saveSettings, admin, { ...base, escalation: { ...base.escalation, managerAfterMin: 60 } });
    expect(ok.statusCode).toBe(200);
    const s: any = await LeadAlertSetting.findOne({ tenantId: tid }).lean();
    expect(s).toMatchObject({ enabled: true, escalation: { remindAfterMin: 30, managerAfterMin: 60 } });
    expect(s.enabledAt).toBeTruthy();
    const staff = await user('Ravi');
    expect((await call(saveSettings, staff, base)).statusCode).toBe(403);
  });

  it('saves a counsellor’s WhatsApp number in one format and refuses junk', async () => {
    const admin = await user('Boss', { role: 'TENANT_ADMIN' });
    const ravi = await user('Ravi');
    expect((await call(savePerson, admin, { whatsapp: '919876543210' }, { userId: String(ravi._id) })).body.data.whatsapp).toBe('+919876543210');
    expect((await call(savePerson, admin, { whatsapp: '12345' }, { userId: String(ravi._id) })).statusCode).toBe(400);
  });

  it('a counsellor registers a device for themselves', async () => {
    const ravi = await user('Ravi');
    const r = await call(subscribe, ravi, { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } });
    expect(r.body.data.devices).toBe(1);
    expect((await call(subscribe, ravi, { endpoint: 'http://evil', keys: { p256dh: 'p', auth: 'a' } })).statusCode).toBe(400);
  });
});
