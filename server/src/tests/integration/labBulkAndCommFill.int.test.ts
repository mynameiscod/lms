/**
 * Daily lab tracks (2026-11-30): one track for many batches at once, and "Fill the track for me" for a
 * Communication Lab track (live challenges only, by type mix, repeats never within 30 days).
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';
import Batch from '../../models/Batch';
import CommunicationChallenge from '../../models/CommunicationChallenge';
import { LabTrack, LabTrackItem, LabTrackAssignment } from '../../models/LabTrack';
import { bulkAssign, autofillTrack, COMM_REPEAT_GAP } from '../../controllers/labTrackController';

jest.setTimeout(180_000);
const TENANT = String(new mongoose.Types.ObjectId());
const fakeRes = () => {
  const r: any = { statusCode: 200, body: null };
  r.status = (c: number) => { r.statusCode = c; return r; };
  r.json = (b: any) => { r.body = b; return r; };
  return r;
};
const call = async (fn: any, body: any, params: any = {}) => {
  const res = fakeRes();
  await fn({ user: { tenantId: TENANT, id: String(new mongoose.Types.ObjectId()), role: 'TENANT_ADMIN' }, body, params, query: {} } as any, res);
  return res;
};
const batch = (name: string) => Batch.create({ name, tenantId: TENANT, startDate: new Date(), endDate: new Date(Date.now() + 864e5 * 30), isActive: true } as any);

beforeAll(startMongo);
afterAll(stopMongo);
afterEach(clearCollections);

describe('bulk assign', () => {
  it('puts one track on many batches and says per batch what happened', async () => {
    const [a, b, c]: any[] = await Promise.all([batch('Alpha'), batch('Beta'), batch('Gamma')]);
    const t1: any = await LabTrack.create({ tenantId: TENANT, name: 'T1', lab: 'communication', totalDays: 5, status: 'published' } as any);
    const t2: any = await LabTrack.create({ tenantId: TENANT, name: 'T2', lab: 'communication', totalDays: 5, status: 'published' } as any);
    // Beta already has T2 (will be replaced); Gamma already has T1 (settings updated).
    await LabTrackAssignment.create({ tenantId: TENANT, batchId: b._id, trackId: t2._id, lab: 'communication', startDate: new Date(), status: 'active' } as any);
    await LabTrackAssignment.create({ tenantId: TENANT, batchId: c._id, trackId: t1._id, lab: 'communication', startDate: new Date(), status: 'active' } as any);

    const res = await call(bulkAssign, {
      batchIds: [String(a._id), String(b._id), String(c._id), String(new mongoose.Types.ObjectId())],
      trackId: String(t1._id), lab: 'communication', startDate: '2026-12-01', workingDays: [1, 2, 3, 4, 5],
      window: { startTime: '09:00', endTime: '21:00', tz: 'Asia/Kolkata' }, gate: { mode: 'off' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.data).toMatchObject({ assigned: 1, replaced: 1, updated: 1, failed: 1 });
    const byName = Object.fromEntries(res.body.data.results.map((r: any) => [r.batchName || 'missing', r.status]));
    expect(byName).toEqual({ Alpha: 'assigned', Beta: 'replaced', Gamma: 'updated', missing: 'failed' });

    const rows: any[] = await LabTrackAssignment.find({ lab: 'communication', status: 'active' }).lean();
    expect(rows).toHaveLength(3);                                        // one per batch, never two
    expect(rows.every((r) => String(r.trackId) === String(t1._id) && r.window.startTime === '09:00')).toBe(true);
  });

  it('refuses a track of the other lab and an empty selection', async () => {
    const a: any = await batch('Alpha');
    const t: any = await LabTrack.create({ tenantId: TENANT, name: 'T', lab: 'thinking', totalDays: 5, status: 'published' } as any);
    expect((await call(bulkAssign, { batchIds: [String(a._id)], trackId: String(t._id), lab: 'communication', startDate: '2026-12-01' })).statusCode).toBe(400);
    expect((await call(bulkAssign, { batchIds: [], trackId: String(t._id), lab: 'thinking', startDate: '2026-12-01' })).statusCode).toBe(400);
  });
});

describe('Communication Lab: fill the track for me', () => {
  const challenge = (type: string, n: number, over: any = {}) => ({
    tenantId: new mongoose.Types.ObjectId(TENANT), title: `${type} ${n}`, challengeType: type, active: true, sequenceNumber: n, ...over,
  });

  it('uses live challenges by the mix, in list order, and repeats only after 30 days', async () => {
    await CommunicationChallenge.create([
      ...[1, 2, 3, 4, 5].map((i) => challenge('self_introduction', i)),
      ...[11, 12, 13].map((i) => challenge('hr_questions', i)),
      challenge('hr_questions', 14, { active: false, pendingReview: true }),   // a draft: never used
      challenge('presentation', 21, { active: false }),                        // switched off: never used
      challenge('self_introduction', 99, { isCoach: true, active: true }),      // a coach holder: never used
    ] as any);
    const t: any = await LabTrack.create({ tenantId: TENANT, name: 'C', lab: 'communication', totalDays: 70, status: 'draft' } as any);
    const res = await call(autofillTrack, { mix: { self_introduction: 1, hr_questions: 1 }, onlyEmpty: true, perDay: 1 }, { id: String(t._id) });
    expect(res.statusCode).toBe(200);
    const d = res.body.data;
    expect(d.poolSize).toBe(8);

    const items: any[] = await LabTrackItem.find({ trackId: t._id }).sort({ dayIndex: 1 }).lean();
    const all = await CommunicationChallenge.find({}).lean() as any[];
    const titleOf = new Map(all.map((c) => [String(c._id), c.title]));
    const seq = items.map((i) => titleOf.get(String(i.contentId)));
    // Alternates the two types, each in list order first.
    expect(seq.slice(0, 6)).toEqual(['self_introduction 1', 'hr_questions 11', 'self_introduction 2', 'hr_questions 12', 'self_introduction 3', 'hr_questions 13']);
    expect(seq.some((x) => /14|21|99/.test(String(x)))).toBe(false);
    // No challenge comes back within the gap.
    const last = new Map<string, number>();
    for (const it of items) {
      const k = String(it.contentId);
      if (last.has(k)) expect(it.dayIndex - last.get(k)!).toBeGreaterThanOrEqual(COMM_REPEAT_GAP);
      last.set(k, it.dayIndex);
    }
    // 8 challenges cannot fill 70 days without repeats; with a 30-day gap some days stay empty.
    expect(d.repeats).toBeGreaterThan(0);
    expect(d.filled + d.short).toBe(70);
    expect(d.message).toMatch(/came round again/);
  });

  it('says so when no live challenge of the chosen types exists', async () => {
    await CommunicationChallenge.create(challenge('group_discussion', 1, { active: false }) as any);
    const t: any = await LabTrack.create({ tenantId: TENANT, name: 'C', lab: 'communication', totalDays: 5, status: 'draft' } as any);
    const res = await call(autofillTrack, { mix: { group_discussion: 1 }, onlyEmpty: true }, { id: String(t._id) });
    expect(res.statusCode).toBe(400);
    expect(res.body.message).toMatch(/no live challenges/i);
  });
});
