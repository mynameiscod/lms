/**
 * The lab Progress tab's "Today" view and its bulk reminder (2026-11-30), against a real database.
 *
 * Who finished a day's questions and who did not, by name; a day with two questions counts only when
 * both are done. Reminders go only to students still not complete, only for today, only while the
 * window is open; each gets an in-app notification and an email, and a second send inside the hour
 * asks first.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';
import Batch from '../../models/Batch';
import User from '../../models/User';
import CommunicationAttempt from '../../models/CommunicationAttempt';
import Notification from '../../models/Notification';
import LabReminder from '../../models/LabReminder';
import { LabTrack, LabTrackItem, LabTrackAssignment } from '../../models/LabTrack';
import { buildDayReport, sendLabReminder, fillMessage, clock12 } from '../../services/labDayReport';

jest.setTimeout(180_000);

const TENANT = String(new mongoose.Types.ObjectId());
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const flush = () => new Promise((r) => setTimeout(r, 300));

let BATCH: any; let asha: string; let ravi: string; let kiran: string;
const C1 = new mongoose.Types.ObjectId(); const C2 = new mongoose.Types.ObjectId();

async function seed(window = { startTime: '00:00', endTime: '23:59', tz: 'Asia/Kolkata' }) {
  BATCH = await Batch.create({ name: 'Alpha-06', tenantId: TENANT, startDate: new Date(), endDate: new Date(Date.now() + 30 * 864e5), isActive: true } as any);
  const mk = async (firstName: string, email: string) => String((await User.create({
    tenantId: TENANT, firstName, lastName: 'S', email, password: 'x', role: 'STUDENT', isActive: true, batchId: BATCH._id,
  } as any))._id);
  asha = await mk('Asha', 'asha@x.com'); ravi = await mk('Ravi', 'ravi@x.com'); kiran = await mk('Kiran', 'kiran@x.com');
  const t: any = await LabTrack.create({ tenantId: TENANT, name: 'Comm plan', lab: 'communication', totalDays: 3, status: 'published' } as any);
  await LabTrackItem.create([
    { tenantId: TENANT, trackId: t._id, dayIndex: 1, position: 0, contentId: C1 },
    { tenantId: TENANT, trackId: t._id, dayIndex: 1, position: 1, contentId: C2 },
  ] as any);
  await LabTrackAssignment.create({
    tenantId: TENANT, batchId: BATCH._id, trackId: t._id, lab: 'communication', startDate: new Date(),
    workingDays: [0, 1, 2, 3, 4, 5, 6], window, status: 'active',
  } as any);
  // Asha finished both questions; Ravi did one of two; Kiran nothing.
  const attempt = (studentId: string, challengeId: any) => ({
    tenantId: new mongoose.Types.ObjectId(TENANT), studentId, challengeId, practiceDate: today(), status: 'completed', submittedAt: new Date(),
  });
  await CommunicationAttempt.create([attempt(asha, C1), attempt(asha, C2), attempt(ravi, C1)] as any);
}

beforeAll(startMongo);
afterAll(stopMongo);
afterEach(clearCollections);

it('lists who finished today and who did not, by name', async () => {
  await seed();
  const r: any = await buildDayReport({ tenantId: TENANT, lab: 'communication', batchId: 'all' });
  expect(r.assigned).toBe(true);
  expect(r.isToday).toBe(true);
  expect(r.completed.map((s: any) => s.name)).toEqual(['Asha S']);
  expect(r.completed[0].finishedAt).toBeTruthy();
  expect(r.notCompleted.map((s: any) => [s.name, s.done, s.total])).toEqual([['Kiran S', 0, 2], ['Ravi S', 1, 2]]);
  expect(r.batches[0]).toMatchObject({ batchName: 'Alpha-06', labDay: true, questions: 2, phase: 'open', students: 3, completed: 1 });
});

it('a past day has no lab before the track started', async () => {
  await seed();
  const yesterday = new Date(Date.now() - 864e5);
  const r: any = await buildDayReport({ tenantId: TENANT, lab: 'communication', batchId: String(BATCH._id), date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(yesterday) });
  expect(r.isToday).toBe(false);
  expect(r.batches[0]).toMatchObject({ labDay: false, phase: 'past' });
  expect(r.completed).toHaveLength(0);
  expect(r.notCompleted).toHaveLength(0);
});

it('reminds only those still not complete, in-app and by email, and records it', async () => {
  await seed();
  const sendGenericEmail = jest.fn(async () => true);
  const out = await sendLabReminder({
    tenantId: TENANT, lab: 'communication', batchId: 'all', studentIds: [asha, ravi, kiran],
    message: 'Hi {name}, finish {lab} by {closes}.', sentBy: String(new mongoose.Types.ObjectId()), sentByName: 'Trainer T',
    emailService: { sendGenericEmail } as any,
  });
  expect(out).toMatchObject({ reminded: 2, inApp: 2, emailing: 2, skipped: { alreadyDone: 1 } });

  const notes: any[] = await Notification.find({}).lean();
  expect(notes.map((n) => String(n.userId)).sort()).toEqual([ravi, kiran].sort());
  expect(notes.find((n) => String(n.userId) === ravi).body).toBe('Hi Ravi, finish Communication Lab by 11:59 pm.');
  expect(notes[0].link).toBe('/ai-communication-lab');

  await flush();
  expect(sendGenericEmail).toHaveBeenCalledTimes(2);
  expect((sendGenericEmail.mock.calls as any[]).map((c) => c[0]).sort()).toEqual(['kiran@x.com', 'ravi@x.com']);
  const rec: any = await LabReminder.findOne({}).lean();
  expect(rec).toMatchObject({ emailSent: 2, emailFailed: 0, emailDone: true, sentByName: 'Trainer T', inApp: 2 });

  // The list now says when each was reminded.
  const r: any = await buildDayReport({ tenantId: TENANT, lab: 'communication', batchId: 'all' });
  expect(r.notCompleted.every((s: any) => s.remindedAt)).toBe(true);
  expect(r.reminders).toHaveLength(1);
  expect(r.reminders[0]).toMatchObject({ by: 'Trainer T', count: 2 });
});

it('asks before reminding the same people again within the hour', async () => {
  await seed();
  const mail = { sendGenericEmail: jest.fn(async () => true) } as any;
  const base = { tenantId: TENANT, lab: 'communication' as const, batchId: 'all', studentIds: [ravi], sentBy: '', sentByName: 'T', emailService: mail };
  await sendLabReminder(base);
  await expect(sendLabReminder(base)).rejects.toMatchObject({ status: 409 });
  const again = await sendLabReminder({ ...base, force: true });
  expect(again.reminded).toBe(1);
  await flush();
});

it('sends nothing once the window has closed, or when everyone chosen is done', async () => {
  await seed({ startTime: '00:00', endTime: '00:01', tz: 'Asia/Kolkata' });
  const mail = { sendGenericEmail: jest.fn(async () => true) } as any;
  const late = new Date(`${today()}T12:00:00+05:30`);
  await expect(sendLabReminder({ tenantId: TENANT, lab: 'communication', batchId: 'all', studentIds: [ravi], sentBy: '', sentByName: 'T', emailService: mail, now: late }))
    .rejects.toThrow(/closed/);
  await LabTrackAssignment.updateMany({}, { $set: { 'window.endTime': '23:59' } });
  await expect(sendLabReminder({ tenantId: TENANT, lab: 'communication', batchId: 'all', studentIds: [asha], sentBy: '', sentByName: 'T', emailService: mail }))
    .rejects.toThrow(/already finished/);
  expect(await Notification.countDocuments({})).toBe(0);
});

it('fills the message', () => {
  expect(fillMessage('Hi {name}, {lab} closes at {closes}', { name: 'Sneha Reddy', lab: 'thinking', closes: clock12('21:00') }))
    .toBe('Hi Sneha, Thinking Lab closes at 9:00 pm');
  expect(clock12('00:05')).toBe('12:05 am');
});
