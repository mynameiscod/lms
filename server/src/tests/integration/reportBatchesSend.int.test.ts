/**
 * Reports for chosen batches and custom dates (2026-12-19), against a real database.
 *
 * - Only the ticked batches are sent to; an inactive or unknown batch never widens to "all".
 * - Custom dates: the email reads "in this period", the log keeps the range, and pressing Send
 *   twice for the same batches and dates sends nobody twice. The weekly report is a different key.
 * - The automatic Monday send goes only to the batches the institute chose.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);

const mails: { to: string; subject: string; html: string; text: string }[] = [];
jest.mock('../../services/emailService', () => ({
  EmailService: class {
    async sendGenericEmail(to: string, subject: string, html: string, text: string) { mails.push({ to, subject, html, text }); return true; }
  },
}));

import User from '../../models/User';
import Batch from '../../models/Batch';
import Tenant from '../../models/Tenant';
import CommunicationAttempt from '../../models/CommunicationAttempt';
import WeeklyReportLog from '../../models/WeeklyReportLog';
import WeeklyReportSetting from '../../models/WeeklyReportSetting';
import { resolveWeek, ymd } from '../../services/weeklyReportService';
import { sendMany, studentsOfBatches, resolveSendPeriod } from '../../services/weeklyReportSender';
import { runWeeklyReportTick } from '../../jobs/weeklyReportCron';
import { sendToBatches, updateSettings, getBatches } from '../../controllers/weeklyReportController';

const ADMIN = new mongoose.Types.ObjectId();
let TENANT: string;
let A: any, B: any, C: any, OFF: any;
let a1: any, a2: any, b1: any, c1: any, off1: any;

const evaluation = (overall: number) => ({
  overallScore: overall, clarityScore: 70, fluencyScore: 60, grammarScore: 90, confidenceScore: 50,
  speakingSpeed: { wordsPerMinute: 120, status: 'ok', recommendedRange: '110-150' },
  fillerWords: { total: 4, words: {} },
  strengths: ['Clear structure'], areasToImprove: ['Fewer filler words'], nextPracticeFocus: 'Slow down',
});

/** A day of last week ('YYYY-MM-DD'), so the Monday send has something to report. */
const lastWeekDay = (offset: number) => { const d = new Date(resolveWeek().start); d.setDate(d.getDate() + offset); return ymd(d); };

const resMock = () => {
  const r: any = { statusCode: 200, body: null };
  r.status = (c: number) => { r.statusCode = c; return r; };
  r.json = (b: any) => { r.body = b; return r; };
  return r;
};
const flush = () => new Promise((ok) => setTimeout(ok, 400));

beforeAll(startMongo);
afterAll(stopMongo);
beforeEach(async () => {
  mails.length = 0;
  const t: any = await Tenant.create({ name: 'Inst', slug: `inst-${Date.now()}`, adminId: ADMIN } as any);
  TENANT = String(t._id);
  const mk = (name: string, isActive = true) => Batch.create({ name, tenantId: TENANT, startDate: new Date(2026, 0, 1), endDate: new Date(2027, 0, 1), isActive } as any);
  [A, B, C, OFF] = [await mk('Batch A'), await mk('Batch B'), await mk('Batch C'), await mk('Old batch', false)];
  const st = (email: string, batch: any) => User.create({ tenantId: TENANT, firstName: email.split('@')[0], lastName: 'X', email, password: 'x', role: 'STUDENT', isActive: true, batchId: batch._id } as any);
  [a1, a2, b1, c1, off1] = [await st('a1@x.com', A), await st('a2@x.com', A), await st('b1@x.com', B), await st('c1@x.com', C), await st('off1@x.com', OFF)];
  // Everyone practised speaking on a day last week and on 2 Dec, so no one is "nothing in the period".
  const challengeId = new mongoose.Types.ObjectId();
  for (const s of [a1, a2, b1, c1, off1]) {
    for (const d of [lastWeekDay(1), '2026-12-02']) {
      await CommunicationAttempt.create({ tenantId: TENANT, studentId: s._id, challengeId, practiceDate: d, status: 'completed', evaluation: evaluation(70) } as any);
    }
  }
});
afterEach(clearCollections);

describe('studentsOfBatches', () => {
  it('keeps to the ticked active batches and never widens to all', async () => {
    const ids = (rows: any[]) => rows.map((r) => String(r._id)).sort();
    expect(ids(await studentsOfBatches(TENANT, [String(A._id)]))).toEqual(ids([a1, a2]));
    expect(ids(await studentsOfBatches(TENANT, [String(A._id), String(C._id)]))).toEqual(ids([a1, a2, c1]));
    // Inactive, unknown or junk ids reach nobody.
    expect(await studentsOfBatches(TENANT, [String(OFF._id)])).toEqual([]);
    expect(await studentsOfBatches(TENANT, [String(new mongoose.Types.ObjectId())])).toEqual([]);
    expect(await studentsOfBatches(TENANT, ['not-an-id'])).toEqual([]);
    // Nothing ticked = every active batch (the old "all batches").
    expect(ids(await studentsOfBatches(TENANT))).toEqual(ids([a1, a2, b1, c1]));
  });
});

describe('custom-dates send', () => {
  it('sends the period report once per student and keeps it apart from the weekly one', async () => {
    const period = { from: '2026-12-01', to: '2026-12-14' };
    const ids = [a1, a2, b1].map((s) => String(s._id));
    const r1 = await sendMany(TENANT, ids, { ...period, channels: ['email'], skipEmpty: true, skipAlreadySent: true });
    expect(r1).toMatchObject({ total: 3, sent: 3, failed: 0 });
    expect(mails).toHaveLength(3);
    const m = mails[0];
    expect(m.subject).toMatch(/^Your report(: \d+\/100)? \(1 Dec 2026 – 14 Dec 2026\) — CodeBegun$/);
    expect(m.html).toContain('At a glance');
    expect(m.html).not.toMatch(/this week|Weekly score|Weekly learning report/i);
    expect(m.text).toMatch(/Your learning report for 1 Dec 2026 – 14 Dec 2026/);
    // A 14-day strip wraps and names the day of the month.
    expect(m.html).toMatch(/Wed 2</);

    const logs = await WeeklyReportLog.find({ tenantId: TENANT }).lean();
    expect(logs).toHaveLength(3);
    const per = resolveSendPeriod(period);
    for (const l of logs) {
      expect(l.weekStart.getTime()).toBe(per.start.getTime());
      expect(l.periodEnd?.getTime()).toBe(per.periodEnd!.getTime());
    }

    // Pressing Send again for the same dates sends nobody twice.
    mails.length = 0;
    const r2 = await sendMany(TENANT, ids, { ...period, channels: ['email'], skipEmpty: true, skipAlreadySent: true });
    expect(r2).toMatchObject({ sent: 0, skippedAlreadySent: 3 });
    expect(mails).toHaveLength(0);

    // Different dates are a new report.
    const r3 = await sendMany(TENANT, ids, { from: '2026-12-01', to: '2026-12-10', channels: ['email'], skipEmpty: true, skipAlreadySent: true });
    expect(r3.sent).toBe(3);
  });

  it('a range over a month leaves out the day strip', async () => {
    await sendMany(TENANT, [String(a1._id)], { from: '2026-10-01', to: '2026-12-14', channels: ['email'] });
    expect(mails).toHaveLength(1);
    expect(mails[0].html).not.toMatch(/Wed 2</);
    expect(mails[0].html).toContain('in this period');
  });

  it('the weekly send ignores custom-dates logs that start on the same Monday', async () => {
    const wk = resolveWeek();
    const from = ymd(wk.start);
    const to = ymd(new Date(wk.start.getTime() + 3 * 86_400_000));
    await sendMany(TENANT, [String(a1._id)], { from, to, channels: ['email'], skipAlreadySent: true });
    mails.length = 0;
    const r = await sendMany(TENANT, [String(a1._id)], { weekStart: from, channels: ['email'], skipAlreadySent: true });
    expect(r.sent).toBe(1);
    expect(mails[0].subject).toMatch(/^Your weekly report/);
  });
});

describe('POST /weekly-reports/send-batches', () => {
  const call = async (body: any) => {
    const res = resMock();
    await sendToBatches({ tenantId: TENANT, user: { id: String(ADMIN) }, body } as any, res);
    return res;
  };

  it('needs a batch and good dates', async () => {
    expect((await call({ batchIds: [], from: '2026-12-01', to: '2026-12-10' })).statusCode).toBe(400);
    expect((await call({ batchIds: [String(A._id)], from: '2026-12-10', to: '2026-12-01' })).statusCode).toBe(400);
    expect((await call({ batchIds: [String(A._id)], from: '2025-01-01', to: '2026-12-10' })).body.message).toMatch(/12 months/);
    expect((await call({ batchIds: [String(OFF._id)], from: '2026-12-01', to: '2026-12-10' })).body.message).toMatch(/No active students/);
  });

  it('sends to the ticked batches only', async () => {
    const res = await call({ batchIds: [String(A._id), String(C._id)], from: '2026-12-01', to: '2026-12-10', channels: ['email'] });
    expect(res.statusCode).toBe(200);
    expect(res.body.data.queued).toBe(3);
    for (let i = 0; i < 20 && mails.length < 3; i++) await flush();
    expect(mails.map((m) => m.to).sort()).toEqual(['a1@x.com', 'a2@x.com', 'c1@x.com']);
  });
});

describe('batches list', () => {
  it('carries each batch\'s active student count', async () => {
    const res = resMock();
    await getBatches({ tenantId: TENANT } as any, res);
    const byName = Object.fromEntries(res.body.data.map((b: any) => [b.name, b.students]));
    expect(byName).toEqual({ 'Batch A': 2, 'Batch B': 1, 'Batch C': 1 });
  });
});

describe('automatic Monday send, only these batches', () => {
  it('saves only this institute\'s batches and sends only to them', async () => {
    const other: any = await Batch.create({ name: 'Elsewhere', tenantId: String(new mongoose.Types.ObjectId()), startDate: new Date(), endDate: new Date(), isActive: true } as any);
    const res = resMock();
    await updateSettings({ tenantId: TENANT, user: { id: String(ADMIN) }, body: { autoSend: true, channels: ['email'], autoBatchIds: [String(B._id), String(other._id)] } } as any, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.message).toMatch(/for 1 batch\b/);
    const row: any = await WeeklyReportSetting.findOne({ tenantId: TENANT }).lean();
    expect(row.autoBatchIds.map(String)).toEqual([String(B._id)]);

    // Let the run happen now (switching on claims the current week so it waits for next Monday).
    await WeeklyReportSetting.updateOne({ tenantId: TENANT }, { $set: { lastAutoWeek: '2000-01-03' } });
    const saturday = new Date(Date.UTC(2026, 11, 19, 6, 0));
    expect(await runWeeklyReportTick(saturday)).toBe(1);
    expect(mails.map((m) => m.to)).toEqual(['b1@x.com']);

    // Back to every active batch.
    const res2 = resMock();
    await updateSettings({ tenantId: TENANT, user: { id: String(ADMIN) }, body: { autoSend: true, channels: ['email'], autoBatchIds: [] } } as any, res2);
    const row2: any = await WeeklyReportSetting.findOne({ tenantId: TENANT }).lean();
    expect(row2.autoBatchIds).toEqual([]);
  });
});
