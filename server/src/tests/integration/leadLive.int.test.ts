/**
 * Live Leads Dashboard (2026-12-07). "Today" follows the institute's office hours: it starts when
 * the office closed on the previous working day, so overnight leads are today's work; a lead that
 * arrived after hours starts waiting when the office opens (amber after 5 min, red after 15). An admin sees the
 * whole institute and every counsellor; a counsellor sees only their own leads and card.
 * Every lead change tells the staff room ("lead:live").
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(180_000);

import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import User from '../../models/User';
import StaffPresence from '../../models/StaffPresence';
import { WorkflowSettings } from '../../models/Workflow';
import { liveWindow, liveSnapshot } from '../../services/leadLive';
import { DEFAULT_OFFICE_HOURS } from '../../services/workflow/officeHours';
import { forgetSavedOfficeHours } from '../../services/workflow/officeHoursStore';
import { setLeadLiveIO } from '../../services/leadLiveBus';
import { istDay } from '../../utils/istTime';

const IST = (s: string) => new Date(`${s}+05:30`);
const OH = { ...DEFAULT_OFFICE_HOURS, enabled: true }; // Mon–Sat 9:30–18:30 IST

describe('the office-hours day', () => {
  it('a weekday: from yesterday 6:30 pm, so overnight leads count today', () => {
    const w = liveWindow(IST('2026-12-08T11:00:00'), OH); // Tuesday
    expect(w.start).toEqual(IST('2026-12-07T18:30:00'));
    expect(w.open).toEqual(IST('2026-12-08T09:30:00'));
    expect(w.officeOpenNow).toBe(true);
    expect(w.prevStart).toEqual(IST('2026-12-05T18:30:00')); // Monday's window began Saturday evening
  });
  it('Monday starts at Saturday 6:30 pm (Sunday closed); before opening the office is shown closed', () => {
    const w = liveWindow(IST('2026-12-07T08:00:00'), OH);
    expect(w.start).toEqual(IST('2026-12-05T18:30:00'));
    expect(w.officeOpenNow).toBe(false);
  });
  it('on a closed day (Sunday) the last working day stays on screen', () => {
    const w = liveWindow(IST('2026-12-06T12:00:00'), OH);
    expect(w.open).toEqual(IST('2026-12-05T09:30:00'));
    expect(w.start).toEqual(IST('2026-12-04T18:30:00'));
  });
  it('a holiday is skipped like a Sunday', () => {
    const w = liveWindow(IST('2026-12-09T11:00:00'), { ...OH, holidays: [{ date: '2026-12-08' }] });
    expect(w.start).toEqual(IST('2026-12-07T18:30:00'));
  });
  it('no office hours saved: today is from midnight', () => {
    const w = liveWindow(IST('2026-12-08T11:00:00'), null);
    expect(w.start).toEqual(IST('2026-12-08T00:00:00'));
    expect(w.usesOfficeHours).toBe(false);
  });
});

describe('the snapshot', () => {
  let tenantId: any; let a: any; let b: any; let stage: any;
  const NOW = IST('2026-12-08T11:00:00'); // Tuesday, office open
  const lead = (f: Record<string, any>) => Lead.collection.insertOne({
    tenantId, stageId: stage._id, createdBy: a, source: 'facebook', archivedAt: null, activities: [], courseInterest: ['Java Full Stack'],
    updatedAt: NOW, ...f,
  } as any);

  beforeAll(async () => {
    await startMongo();
    tenantId = (await Tenant.create({ name: 'CB', slug: 'cb-live', domain: 'cb-live.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any))._id;
    stage = await LeadStage.create({ tenantId, name: 'New', isDefault: true, order: 1 } as any);
    a = new mongoose.Types.ObjectId(); b = new mongoose.Types.ObjectId();
    await User.collection.insertMany([
      { _id: a, tenantId, firstName: 'Kavitha', lastName: 'R', email: 'k@x.test', role: 'TENANT_ADMIN', isActive: true },
      { _id: b, tenantId, firstName: 'Ravi', lastName: 'S', email: 'r@x.test', role: 'TENANT_ADMIN', isActive: true },
    ] as any);
    await WorkflowSettings.create({ tenantId, enabled: true, timezone: 'Asia/Kolkata', days: OH.days, holidays: [] } as any);
    forgetSavedOfficeHours();

    // Overnight (after Monday 6:30 pm): hot, not called — its clock starts at 9:30 → waited 90 min → red.
    await lead({ name: 'Night Hot', priority: 'hot', assignedTo: a, createdAt: IST('2026-12-07T22:00:00') });
    // This morning: warm, assigned to Ravi, waited 8 min → amber.
    await lead({ name: 'Fresh Warm', priority: 'warm', assignedTo: b, createdAt: IST('2026-12-08T10:52:00') });
    // This morning, called after 4 min, connected.
    await lead({ name: 'Called One', priority: 'hot', assignedTo: a, createdAt: IST('2026-12-08T10:00:00'),
      telecallerMetrics: { firstCallAt: IST('2026-12-08T10:04:00') }, milestones: { connectedAt: IST('2026-12-08T10:10:00') },
      activities: [{ type: 'call', description: 'Called', createdBy: a, createdAt: IST('2026-12-08T10:04:00') }] });
    // Just now, cold, unassigned: 1 min → ok.
    await lead({ name: 'Just Now', priority: 'cold', createdAt: IST('2026-12-08T10:59:00') });
    // Yesterday morning (previous window, by this time): 2 leads, one called.
    await lead({ name: 'Yday 1', priority: 'warm', assignedTo: a, createdAt: IST('2026-12-07T10:00:00'), telecallerMetrics: { firstCallAt: IST('2026-12-07T10:30:00') } });
    await lead({ name: 'Yday 2', priority: 'warm', assignedTo: a, createdAt: IST('2026-12-07T15:00:00') }); // after "this time" yesterday
    // Lost and archived ones never wait.
    await lead({ name: 'Lost', priority: 'hot', assignedTo: a, createdAt: IST('2026-12-08T09:45:00'), milestones: { lostAt: IST('2026-12-08T09:50:00') } });
    await lead({ name: 'Archived', priority: 'hot', createdAt: IST('2026-12-08T09:45:00'), archivedAt: IST('2026-12-08T09:46:00') });
    await StaffPresence.create({ tenantId, userId: a, day: istDay(NOW), lastSeenAt: new Date(NOW.getTime() - 60_000), activeSeconds: 3600 } as any);
  });
  afterAll(stopMongo);

  it('today: counts, priority split, after-hours, first-call time in office minutes, vs yesterday by this time', async () => {
    const s = await liveSnapshot(tenantId, {}, { id: String(a), personal: false }, NOW);
    expect(s.window.start).toEqual(IST('2026-12-07T18:30:00'));
    expect(s.totals).toMatchObject({
      created: 5, createdPrev: 1, called: 1, calledPrev: 1, connected: 1, afterHours: 1,
      priority: { hot: 3, warm: 1, cold: 1 }, avgFirstCallMin: 4, medianFirstCallMin: 4,
    });
  });

  it('waiting to be called: Hot first, then the longest wait; after-hours leads start at opening; lost / archived / called left out', async () => {
    const s = await liveSnapshot(tenantId, {}, { id: String(a), personal: false }, NOW);
    // Hot first; then the longest wait (Yday 2 has waited since Monday 3 pm = 1200 min).
    expect(s.waiting.map((l: any) => [l.name, l.waitMin, l.level])).toEqual([
      ['Night Hot', 90, 'red'], ['Yday 2', 1200, 'red'], ['Fresh Warm', 8, 'amber'], ['Just Now', 1, 'ok'],
    ]);
    const names = s.waiting.map((l: any) => l.name);
    expect(names[0]).toBe('Night Hot');
    expect(names).not.toContain('Lost');
    expect(names).not.toContain('Archived');
    expect(names).not.toContain('Called One');
    expect(s.waiting.find((l: any) => l.name === 'Night Hot')).toMatchObject({ waitMin: 90, level: 'red' });
    expect(s.waiting.find((l: any) => l.name === 'Fresh Warm')).toMatchObject({ waitMin: 8, level: 'amber' });
    expect(s.waiting.find((l: any) => l.name === 'Just Now')).toMatchObject({ waitMin: 1, level: 'ok' });
    expect(s.totals.overdue).toBe(s.waiting.filter((l: any) => l.level === 'red').length);
  });

  it('feed, hours, sources', async () => {
    const s = await liveSnapshot(tenantId, {}, { id: String(a), personal: false }, NOW);
    expect(s.feed.map((l: any) => l.name)).toEqual(['Just Now', 'Fresh Warm', 'Called One', 'Lost', 'Night Hot']);
    expect(s.hourly[22].today).toBe(1);
    expect(s.hourly[10].today).toBe(3);
    expect(s.sources[0]).toMatchObject({ source: 'facebook', leads: 5, hot: 3 });
  });

  it('counsellor cards: online, assigned, first calls, calls logged, waiting, overdue, last action', async () => {
    const s = await liveSnapshot(tenantId, {}, { id: String(a), personal: false }, NOW);
    const k = s.counsellors.find((c: any) => c.name === 'Kavitha R');
    expect(k).toMatchObject({ online: true, activeMinutes: 60, firstCalls: 1, calls: 1, connected: 1, last: { type: 'call', lead: 'Called One' } });
    expect(k.overdue).toBeGreaterThanOrEqual(1);
    expect(s.counsellors.find((c: any) => c.name === 'Ravi S')).toMatchObject({ online: false, waiting: 1, calls: 0 });
    expect(s.counsellors[0].name).toBe('Kavitha R'); // online first
  });

  it('a counsellor sees only their own leads and their own card', async () => {
    const s = await liveSnapshot(tenantId, { assignedTo: b }, { id: String(b), personal: true }, NOW);
    expect(s.totals.created).toBe(1);
    expect(s.waiting.map((l: any) => l.name)).toEqual(['Fresh Warm']);
    expect(s.counsellors.map((c: any) => c.name)).toEqual(['Ravi S']);
    expect(s.personal).toBe(true);
  });

  it('every lead change tells the staff room: new at once, changes at most every 1.5 s', async () => {
    const sent: any[] = [];
    setLeadLiveIO({ to: (room: string) => ({ emit: (ev: string, data: any) => sent.push({ room, ev, data }) }) } as any);
    const l = await Lead.create({ tenantId, stageId: stage._id, createdBy: a, name: 'Live One', phone: '9000099001', source: 'website', priority: 'warm', activities: [] } as any);
    await new Promise((r) => setTimeout(r, 50));
    expect(sent.find((x) => x.data.kind === 'created')).toMatchObject({ room: `staff_${tenantId}`, ev: 'lead:live', data: { leadId: String(l._id) } });
    await Lead.updateOne({ _id: l._id, tenantId }, { $set: { priority: 'hot' } });
    await Lead.updateOne({ _id: l._id, tenantId }, { $set: { priority: 'cold' } });
    await new Promise((r) => setTimeout(r, 1800));
    expect(sent.filter((x) => x.data.kind === 'changed')).toHaveLength(1);
    setLeadLiveIO(null);
  });
});
