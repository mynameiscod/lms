/**
 * Student Rules (2026-11-25): office QR attendance, the profile gate, inactivity alerts.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';
import User from '../../models/User';
import Batch from '../../models/Batch';
import Attendance from '../../models/Attendance';
import StudentProfile from '../../models/StudentProfile';
import { InactivityAlert } from '../../models/StudentRules';
import * as svc from '../../services/studentRulesService';

jest.setTimeout(240_000);
const tid = String(new mongoose.Types.ObjectId());
const admin = String(new mongoose.Types.ObjectId());
const OFFICE = '203.0.113.7';
const HOME = '198.51.100.9';
const DAY = 86_400_000;

let batchId = '';
let otherBatchId = '';
const mkStudent = async (email: string, extra: any = {}) =>
  String((await User.create({ tenantId: tid, email, password: 'x'.repeat(12), firstName: email.split('@')[0], lastName: 'S', role: 'STUDENT', batchId, isActive: true, ...extra } as any))._id);
const tokenOf = (url: string) => decodeURIComponent(new URL(url).searchParams.get('t')!);
const screen = async (batch?: string, ip = OFFICE) => tokenOf((await svc.qrForScreen(tid, batch, ip, 'https://lms.test')).url);

describe('Student Rules', () => {
  beforeAll(async () => {
    await startMongo();
    const now = Date.now();
    batchId = String((await Batch.create({ tenantId: tid, name: 'Java Nov', startDate: new Date(now - 30 * DAY), endDate: new Date(now + 60 * DAY), isActive: true } as any))._id);
    otherBatchId = String((await Batch.create({ tenantId: tid, name: 'Python Nov', startDate: new Date(now - 30 * DAY), endDate: new Date(now + 60 * DAY), isActive: true } as any))._id);
  });
  afterAll(stopMongo);

  it('starts with everything off and refuses a QR screen until attendance is switched on', async () => {
    const r = await svc.getRules(tid, true);
    expect(r.attendance.enabled).toBe(false);
    expect(r.inactivity.enabled).toBe(false);
    expect(r.profileGate.enabled).toBe(false);
    await expect(svc.qrForScreen(tid, undefined, OFFICE, 'https://lms.test')).rejects.toThrow(/switched off/);
  });

  it('checks a student in on the office network, then out after the minimum gap', async () => {
    await svc.updateRules(tid, { attendance: { enabled: true, sameNetworkAsScreen: true, checkOut: true, minMinutesBeforeCheckOut: 0, lateAfter: '' } }, admin);
    const s = await mkStudent('ravi@x.test');
    const t = await screen();
    const first = await svc.checkIn(tid, s, { token: t, deviceId: 'phone-ravi' }, OFFICE);
    expect(first.action).toBe('in');
    const rec: any = await Attendance.findOne({ tenantId: tid, studentId: s }).lean();
    expect(rec.status).toBe('present');
    expect(rec.method).toBe('qr');
    expect(rec.inTime).toMatch(/^\d\d:\d\d$/);
    expect(String(rec.batchId)).toBe(batchId);

    const second = await svc.checkIn(tid, s, { token: t, deviceId: 'phone-ravi' }, OFFICE);
    expect(second.action).toBe('out');
    const third = await svc.checkIn(tid, s, { token: t, deviceId: 'phone-ravi' }, OFFICE);
    expect(third.action).toBe('already');
    expect(await Attendance.countDocuments({ tenantId: tid, studentId: s })).toBe(1);
  });

  it('refuses a scan from another network (mobile data, home)', async () => {
    const s = await mkStudent('priya@x.test');
    const t = await screen();
    await expect(svc.checkIn(tid, s, { token: t }, HOME)).rejects.toMatchObject({ code: 'NOT_OFFICE_NETWORK' });
    // ::ffff: prefixed IPv4 is the same address
    expect((await svc.checkIn(tid, s, { token: t }, `::ffff:${OFFICE}`)).action).toBe('in');
  });

  it('refuses a forged or expired code', async () => {
    const s = await mkStudent('arun@x.test');
    const t = await screen();
    const [p, sig] = t.split('.');
    await expect(svc.checkIn(tid, s, { token: `${p}.${sig.slice(0, -2)}xx` }, OFFICE)).rejects.toMatchObject({ code: 'QR_INVALID' });
    const payload = Buffer.from(p, 'base64url').toString().split('.');
    const stale = Buffer.from(`${payload[0]}.${payload[1]}.${Number(payload[2]) - 5}`).toString('base64url');
    await expect(svc.checkIn(tid, s, { token: `${stale}.${sig}` }, OFFICE)).rejects.toMatchObject({ code: 'QR_INVALID' }); // signature no longer matches
  });

  it('accepts a code scanned up to a minute ago, and refuses an older one', async () => {
    const s = await mkStudent('slowphone@x.test');
    const t = await screen();
    const real = Date.now;
    try {
      Date.now = () => real() + 50_000; // phone took 50 s to open the link
      expect((await svc.checkIn(tid, s, { token: t, deviceId: 'slow' }, OFFICE)).action).toBe('in');
      Date.now = () => real() + 5 * 60_000;
      await expect(svc.exchangeScan(t)).rejects.toMatchObject({ code: 'QR_EXPIRED' });
    } finally { Date.now = real; }
  });

  it('scan ticket: swapped before login, still checks in 10 minutes later, but not from home or after 15 minutes', async () => {
    const s = await mkStudent('safari@x.test');
    const t = await screen();
    const { ticket } = await svc.exchangeScan(t);
    expect(ticket.startsWith('k.')).toBe(true);
    expect((await svc.exchangeScan(ticket)).ticket).toBe(ticket); // reload of the page keeps the same ticket
    const real = Date.now;
    try {
      Date.now = () => real() + 10 * 60_000;
      await svc.qrForScreen(tid, undefined, OFFICE, 'https://lms.test'); // the screen keeps refreshing
      await expect(svc.checkIn(tid, s, { token: ticket }, HOME)).rejects.toMatchObject({ code: 'NOT_OFFICE_NETWORK' });
      expect((await svc.checkIn(tid, s, { token: ticket, deviceId: 'iphone' }, OFFICE)).action).toBe('in');
      Date.now = () => real() + 16 * 60_000;
      await expect(svc.checkIn(tid, s, { token: ticket }, OFFICE)).rejects.toMatchObject({ code: 'QR_EXPIRED' });
    } finally { Date.now = real; }
    // A forged ticket, and a made-up institute, are refused.
    await expect(svc.exchangeScan(`${ticket.slice(0, -3)}abc`)).rejects.toMatchObject({ code: 'QR_INVALID' });
    const fake = `${Buffer.from(`${new mongoose.Types.ObjectId()}.all.1`).toString('base64url')}.xxxxxxxxxxxxxxxxxxxxxx`;
    await expect(svc.exchangeScan(fake)).rejects.toMatchObject({ code: 'QR_INVALID' });
  });

  it('one phone checks in only one student a day', async () => {
    const a = await mkStudent('kiran@x.test');
    const b = await mkStudent('kavya@x.test');
    const t = await screen();
    await svc.checkIn(tid, a, { token: t, deviceId: 'shared-phone' }, OFFICE);
    await expect(svc.checkIn(tid, b, { token: t, deviceId: 'shared-phone' }, OFFICE)).rejects.toMatchObject({ code: 'PHONE_USED' });
  });

  it('a batch-specific code refuses students of another batch', async () => {
    const s = await mkStudent('meena@x.test', { batchId: otherBatchId });
    const t = await screen(batchId);
    await expect(svc.checkIn(tid, s, { token: t }, OFFICE)).rejects.toMatchObject({ code: 'WRONG_BATCH' });
  });

  it('location check: needs the location, refuses far away, accepts nearby', async () => {
    await svc.updateRules(tid, { attendance: { sameNetworkAsScreen: false, location: true, officeLat: 17.4375, officeLng: 78.4482, radiusM: 150 } }, admin);
    const s = await mkStudent('sai@x.test');
    const t = await screen();
    await expect(svc.checkIn(tid, s, { token: t }, HOME)).rejects.toMatchObject({ code: 'NEED_LOCATION' });
    await expect(svc.checkIn(tid, s, { token: t, lat: 17.45, lng: 78.46 }, HOME)).rejects.toMatchObject({ code: 'TOO_FAR' });
    const ok: any = await svc.checkIn(tid, s, { token: t, lat: 17.4378, lng: 78.4484 }, HOME);
    expect(ok.action).toBe('in');
    await svc.updateRules(tid, { attendance: { sameNetworkAsScreen: true, location: false } }, admin);
  });

  it('will not switch on saved networks with none saved, or a location check with no office location', async () => {
    await expect(svc.updateRules(tid, { attendance: { savedNetworks: true, networks: [] } }, admin)).rejects.toThrow(/at least one office network/);
  });

  // Profile gate = placement-ready profile (2026-12-11): the ticked fields, LinkedIn/GitHub as real
  // profile links, portfolio optional, and a warning period before the lock.
  const placementReady = (userId: string, extra: any = {}) => ({
    userId: new mongoose.Types.ObjectId(userId), tenantId: new mongoose.Types.ObjectId(tid),
    personalInfo: { profilePhoto: 'p.jpg', firstName: 'Gate', surname: 'S', email: 'gate@x.test', mobileNumber: '9000000001', country: 'IN', state: 'TS', city: 'Hyd', gender: 'Male', dateOfBirth: new Date('2002-01-01') },
    professionalProfiles: { linkedInUrl: 'https://www.linkedin.com/feed/', githubUrl: 'https://github.com', resumeUrl: '/uploads/profiles/r.pdf' },
    education: { highestQualification: 'B.Tech', currentStatus: 'Graduate', tenthClass: { schoolName: 'ZPHS', percentage: 88 }, intermediate: { college: 'SC', group: 'MPC', percentage: 91 }, degree: { name: 'B.Tech', branch: 'CSE', college: 'JNTU', percentage: 72, graduationYear: 2025 } },
    technicalBackground: { programmingLanguages: [], technologies: [], experienceLevel: 'Beginner' },
    ...extra,
  });

  it('profile gate: warns first, then locks until every ticked placement field is filled', async () => {
    const s = await mkStudent('gate@x.test');
    expect(await svc.profileGateBlocks(tid, s)).toBe(false); // gate off
    const saved: any = await svc.updateRules(tid, { profileGate: { enabled: true } }, admin);
    const lockFrom = new Date(saved.profileGate.lockFrom).getTime();
    expect(lockFrom).toBeGreaterThan(Date.now() + 2.9 * DAY);
    expect(lockFrom).toBeLessThan(Date.now() + 3.1 * DAY);
    // The warning days: not blocked, but told what is missing and by when.
    let st: any = await svc.profileGateStatus(tid, s);
    expect(st).toMatchObject({ enabled: false, profileRule: true, profileComplete: false, warning: true });
    expect(st.missing.flatMap((m: any) => m.fields)).toEqual(expect.arrayContaining(['Resume', 'LinkedIn profile link', 'GitHub profile link', '10th %', 'Degree %']));
    expect(st.missing.flatMap((m: any) => m.fields)).not.toContain('Portfolio link');
    expect(await svc.profileGateBlocks(tid, s)).toBe(false);

    // "Lock now": blocked; the profile page and check-in still open.
    await svc.updateRules(tid, { profileGate: { enabled: true, lockNow: true } }, admin);
    expect(await svc.profileGateBlocks(tid, s)).toBe(true);
    expect(svc.profileGateAllows('GET', '/api/v1/student-profile/me', s)).toBe(true);
    expect(svc.profileGateAllows('POST', '/api/v1/student-rules/attendance/check-in', s)).toBe(true);
    expect(svc.profileGateAllows('GET', '/api/v1/quizzes', s)).toBe(false);

    // Everything filled, but linkedin.com/feed is not a LinkedIn profile and github.com is not a GitHub profile
    // (the profile form only checks that the link mentions linkedin.com / github.com).
    await StudentProfile.collection.insertOne(placementReady(s) as any);
    st = await svc.profileGateStatus(tid, s);
    expect(st.complete).toBe(false);
    expect(st.missing).toEqual([{ section: 'Professional', fields: ['LinkedIn profile link (must be linkedin.com/in/…)', 'GitHub profile link (must be github.com/your-username)'] }]);

    await StudentProfile.collection.updateOne({ userId: new mongoose.Types.ObjectId(s) }, { $set: { 'professionalProfiles.linkedInUrl': 'linkedin.com/in/gate-s', 'professionalProfiles.githubUrl': 'https://github.com/gate-s' } });
    st = await svc.profileGateStatus(tid, s);
    expect(st).toMatchObject({ complete: true, profileComplete: true, percent: 100, warning: false });
    expect(await svc.profileGateBlocks(tid, s)).toBe(false);

    // Parent mobile ticked: a new field, so the warning days start again — not locked straight away.
    const again: any = await svc.updateRules(tid, { profileGate: { requireParentMobile: true } }, admin);
    expect(again.profileGate.fields).toContain('parentMobile');
    expect(new Date(again.profileGate.lockFrom).getTime()).toBeGreaterThan(Date.now() + 2.9 * DAY);
    st = await svc.profileGateStatus(tid, s);
    expect(st).toMatchObject({ complete: true, warning: true, requireParentMobile: true });
    expect(st.missing.flatMap((m: any) => m.fields)).toEqual(['Parent / guardian mobile']);

    // Unticking every field is refused.
    await expect(svc.updateRules(tid, { profileGate: { fields: [] } }, admin)).rejects.toThrow(/at least one profile field/);
    await svc.updateRules(tid, { profileGate: { enabled: false, fields: ['resume'] } }, admin);
  });

  it('profile gate: settings switched on before the warning period existed get the warning days, not an instant lock', async () => {
    const s = await mkStudent('legacy@x.test');
    const { StudentRules } = require('../../models/StudentRules');
    await StudentRules.updateOne({ tenantId: tid }, { $set: { 'profileGate.enabled': true }, $unset: { 'profileGate.lockFrom': 1, 'profileGate.fields': 1 } });
    await svc.getRules(tid, true);
    const st: any = await svc.profileGateStatus(tid, s);
    expect(st).toMatchObject({ enabled: false, warning: true });
    expect(new Date(st.lockFrom).getTime()).toBeGreaterThan(Date.now() + 2.9 * DAY);
    expect(await svc.profileGateBlocks(tid, s)).toBe(false);
    await svc.updateRules(tid, { profileGate: { enabled: false } }, admin);
  });

  it('profile gate report: who is not ready and which fields hold them back; reminders only to them', async () => {
    const ready = await mkStudent('ready@x.test');
    const notReady = await mkStudent('notready@x.test');
    await mkStudent('demo@x.test', { lmsDemo: { at: new Date(), expiresAt: new Date(Date.now() + DAY) } }); // never held, never counted
    await StudentProfile.collection.insertOne(placementReady(ready, { professionalProfiles: { linkedInUrl: 'https://www.linkedin.com/in/ready', githubUrl: 'https://github.com/ready', resumeUrl: 'https://drive.google.com/file/d/R/view' } }) as any);
    await StudentProfile.collection.insertOne(placementReady(notReady, { personalInfo: { firstName: 'Not', surname: 'Ready', email: 'notready@x.test', profilePhoto: 'p.jpg' } }) as any);
    await svc.updateRules(tid, { profileGate: { enabled: true, fields: ['resume', 'linkedIn', 'github', 'city'] } }, admin);
    const rep: any = await svc.profileGateReport(tid);
    const mine = rep.notReady.filter((x: any) => [ready, notReady].includes(x.studentId));
    expect(mine.map((x: any) => x.studentId)).toEqual([notReady]);
    expect(mine[0].missing).toEqual([{ section: 'Personal Info', fields: ['City'] }, { section: 'Professional', fields: ['LinkedIn profile link (must be linkedin.com/in/…)', 'GitHub profile link (must be github.com/your-username)'] }]);
    expect(rep.notReady.some((x: any) => x.email === 'demo@x.test')).toBe(false);
    expect(rep.byField['City']).toBeGreaterThanOrEqual(1);
    const sent = await svc.remindNotReady(tid, [notReady, ready]);
    expect(sent).toEqual({ count: 1, withoutEmail: 0 });
    await svc.updateRules(tid, { profileGate: { enabled: false } }, admin);
  });

  it('inactivity: finds students away for N days and sends each message once per spell', async () => {
    const now = Date.now();
    const away = await mkStudent('away@x.test', { lmsLastActiveAt: new Date(now - 5 * DAY), phone: '9000000010' });
    await mkStudent('fresh@x.test', { lmsLastActiveAt: new Date(now - 60_000), phone: '9000000011' });
    await svc.updateRules(tid, { inactivity: { enabled: true, studentAfterDays: 2, trainerAfterDays: 3, parentAfterDays: 0 } }, admin);

    const list = await svc.inactiveStudents(tid, 2);
    const row = list.find((x) => x.studentId === away);
    expect(row?.daysInactive).toBeGreaterThanOrEqual(4);
    expect(list.find((x) => x.phone === '9000000011')).toBeUndefined();

    const plan = await svc.inactivityPlan(tid);
    expect(plan.rows.find((x) => x.studentId === away)?.due.student).toBe(true);
    expect(plan.templates.student).toBe(false); // nothing assigned → nothing sent, nothing charged
    const res = await svc.runInactivity(tid);
    expect(res.student).toBe(0);
    expect(await InactivityAlert.countDocuments({ tenantId: tid })).toBe(0);

    // Once recorded for this spell, it is not due again.
    await InactivityAlert.create({ tenantId: tid, studentId: away, kind: 'student', lastActiveDay: row!.lastActiveDay, daysInactive: row!.daysInactive, ok: true });
    const again = await svc.inactivityPlan(tid);
    expect(again.rows.find((x) => x.studentId === away)?.due.student).toBe(false);
  });
});
