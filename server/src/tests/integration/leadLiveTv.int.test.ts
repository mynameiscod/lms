/**
 * Live Dashboard → TV mode (2026-12-22): what each counsellor is doing right now, what they missed
 * today, calls by hour, today's funnel, and the TV settings (call target OFF until switched on).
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
import LeadAssignmentConfig from '../../models/LeadAssignmentConfig';
import { DEFAULT_OFFICE_HOURS } from '../../services/workflow/officeHours';
import { forgetSavedOfficeHours } from '../../services/workflow/officeHoursStore';
import { tvSnapshot, tvSettings, saveTvSettings, DEFAULT_TV_SETTINGS } from '../../services/leadLiveTv';
import { istDay } from '../../utils/istTime';

const IST = (s: string) => new Date(`${s}+05:30`);
const OH = { ...DEFAULT_OFFICE_HOURS, enabled: true }; // Mon–Sat 9:30–18:30 IST
const NOW = IST('2026-12-08T11:00:00'); // Tuesday, office open
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000);

describe('TV mode', () => {
  let tenantId: any; let stage: any;
  const u: Record<string, any> = {};
  const lead = (f: Record<string, any>) => Lead.collection.insertOne({
    tenantId, stageId: stage._id, createdBy: u.priya, source: 'facebook', archivedAt: null, activities: [], courseInterest: ['Python Full Stack'],
    priority: 'warm', updatedAt: NOW, ...f,
  } as any);
  const act = (by: any, type: string, at: Date, extra: Record<string, any> = {}) => ({ type, description: type, createdBy: by, createdAt: at, ...extra });
  const seen = (who: any, min: number) => StaffPresence.create({ tenantId, userId: who, day: istDay(NOW), lastSeenAt: ago(min), activeSeconds: 1800 } as any);

  beforeAll(async () => {
    await startMongo();
    tenantId = (await Tenant.create({ name: 'CB', slug: 'cb-tv', domain: 'cb-tv.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any))._id;
    stage = await LeadStage.create({ tenantId, name: 'New', isDefault: true, order: 1 } as any);
    for (const n of ['priya', 'kavitha', 'divya', 'suresh', 'anil']) u[n] = new mongoose.Types.ObjectId();
    await User.collection.insertMany(Object.entries(u).map(([n, id]) => ({
      _id: id, tenantId, firstName: n[0].toUpperCase() + n.slice(1), lastName: 'T', email: `${n}@x.test`, role: 'TENANT_ADMIN', isActive: true,
    })) as any);
    await WorkflowSettings.create({ tenantId, enabled: true, timezone: 'Asia/Kolkata', days: OH.days, holidays: [] } as any);
    forgetSavedOfficeHours();

    // Priya: pressed Call 3 min ago on Rahul, no outcome yet → on call. Earlier she called Kiran (called 3 min after assign).
    await lead({ name: 'Kiran', assignedTo: u.priya, createdAt: IST('2026-12-08T10:00:00'), assignment: { assignedAt: IST('2026-12-08T10:00:00'), firstCallAt: IST('2026-12-08T10:03:00') },
      telecallerMetrics: { firstCallAt: IST('2026-12-08T10:03:00') }, milestones: { connectedAt: IST('2026-12-08T10:05:00'), qualifiedAt: IST('2026-12-08T10:06:00') },
      demoBookedAt: IST('2026-12-08T10:07:00'),
      activities: [act(u.priya, 'call', IST('2026-12-08T10:03:00'), { callOutcome: 'connected' })] });
    await lead({ name: 'Rahul', priority: 'hot', assignedTo: u.priya, createdAt: ago(5), assignment: { assignedAt: ago(5), firstCallAt: ago(3) },
      telecallerMetrics: { firstCallAt: ago(3) }, activities: [act(u.priya, 'call', ago(3), { metadata: { dialed: true } })] });
    await seen(u.priya, 10); // the phone is in her hand: not seen in the app, still "on call"

    // Kavitha: online, sent a WhatsApp 1 min ago → following up.
    await lead({ name: 'Lokesh', assignedTo: u.kavitha, createdAt: IST('2026-12-07T12:00:00'), activities: [act(u.kavitha, 'whatsapp', ago(1))] });
    await seen(u.kavitha, 0);

    // Divya: online, added a note 2 min ago → free. A follow-up still due later today.
    await lead({ name: 'Harsha', assignedTo: u.divya, createdAt: IST('2026-12-07T12:00:00'), nextFollowUp: IST('2026-12-08T16:00:00'), activities: [act(u.divya, 'note', ago(2))] });
    await seen(u.divya, 0);

    // Suresh: online, last action 40 min ago → idle. Missed: a new lead waiting 20 min, a follow-up due at 10:00,
    // and a first call made 32 min after he got the lead.
    await lead({ name: 'Teja', assignedTo: u.suresh, createdAt: IST('2026-12-08T09:50:00'), assignment: { assignedAt: IST('2026-12-08T09:50:00'), firstCallAt: IST('2026-12-08T10:20:00') },
      telecallerMetrics: { firstCallAt: IST('2026-12-08T10:20:00') }, activities: [act(u.suresh, 'call', IST('2026-12-08T10:20:00'), { callOutcome: 'not_answered' })] });
    await lead({ name: 'Sneha', priority: 'hot', assignedTo: u.suresh, createdAt: ago(20), assignment: { assignedAt: ago(20) } });
    await lead({ name: 'Old follow', assignedTo: u.suresh, createdAt: IST('2026-12-01T10:00:00'), nextFollowUp: IST('2026-12-08T10:00:00'),
      telecallerMetrics: { firstCallAt: IST('2026-12-01T10:05:00') } });
    await seen(u.suresh, 1);
    // Anil: never in today → offline.
  });
  afterAll(stopMongo);

  const snap = () => tvSnapshot(tenantId, {}, { id: String(u.priya), personal: false }, NOW);
  const person = (s: any, n: string) => s.tv.people[String(u[n])];

  it('right now: on call, following up, free, idle, offline', async () => {
    const s = await snap();
    expect(person(s, 'priya')).toMatchObject({ status: 'call', now: { lead: 'Rahul', type: 'call', priority: 'hot' }, before: { lead: 'Kiran', type: 'call' } });
    expect(person(s, 'kavitha')).toMatchObject({ status: 'follow', now: { lead: 'Lokesh', type: 'whatsapp' } });
    expect(person(s, 'divya')).toMatchObject({ status: 'free', followUpsLeft: 1 });
    expect(person(s, 'suresh')).toMatchObject({ status: 'idle', quietMin: 40 });
    expect(person(s, 'anil')).toMatchObject({ status: 'off', inToday: false });
  });

  it('idle follows the saved setting', async () => {
    await saveTvSettings(tenantId, { idleMin: 60 });
    expect(person(await snap(), 'suresh').status).toBe('free');
    await saveTvSettings(tenantId, { idleMin: 15 });
  });

  it('missed today: late new lead, follow-up not done, late first call', async () => {
    const s = await snap();
    expect(person(s, 'suresh').missed).toEqual({ total: 3, lateNew: 1, followUps: 1, lateFirst: 1 });
    expect(person(s, 'suresh').missedItems.map((m: any) => m.kind)).toEqual(['new', 'followup', 'late']);
    expect(person(s, 'suresh').missedItems[0].detail).toContain('Sneha');
    expect(person(s, 'priya').missed.total).toBe(0);
    expect(person(s, 'priya').avgFirstCallMin).toBe(3); // Kiran 3 min, Rahul 2 min → 2.5 → 3
    expect(s.tv.missedFollowUps).toBe(1);
  });

  it('calls by hour and today\'s funnel', async () => {
    const s = await snap();
    expect(person(s, 'priya').callsByHour[10]).toBe(2);
    expect(person(s, 'suresh').callsByHour[10]).toBe(1);
    expect(s.tv.hourlyCalled[10]).toBe(3); // Kiran 10:03, Teja 10:20, Rahul 10:57; Sneha not called
    const f = Object.fromEntries(s.tv.funnel.map((x: any) => [x.key, x.n]));
    expect(f).toMatchObject({ created: 4, called: 3, connected: 1, qualified: 1, demo: 1, enrolled: 0 });
  });

  it('settings: call target is off until switched on; values kept in range; unknown keys ignored', async () => {
    expect(DEFAULT_TV_SETTINGS.callTargetOn).toBe(false);
    expect((await snap()).tv.settings.callTargetOn).toBe(false);
    const saved = await saveTvSettings(tenantId, { callTargetOn: true, callTarget: 9999, slides: { team: 1, person: 30 }, evil: { $set: 1 } } as any);
    expect(saved).toMatchObject({ callTargetOn: true, callTarget: 500, slides: { team: 5, person: 30, now: 20 } });
    expect((saved as any).evil).toBeUndefined();
    expect(await tvSettings(tenantId)).toMatchObject({ callTargetOn: true, callTarget: 500 });
    await saveTvSettings(tenantId, { callTargetOn: false, callTarget: 20 });
  });
  it('waiting leads carry the exact moment their wait began', async () => {
    const s = await snap();
    const sneha = s.waiting.find((l: any) => l.name === 'Sneha');
    expect(new Date(sneha.waitStartsAt).getTime()).toBe(ago(20).getTime());
  });

  it('only the Lead Assignment team (switched on) is shown; totals still count every lead', async () => {
    const before = await snap();
    await LeadAssignmentConfig.create({ tenantId, mode: 'round_robin', members: [
      { userId: u.priya, available: true }, { userId: u.suresh, available: true }, { userId: u.divya, available: false },
    ] } as any);
    const s = await snap();
    expect(s.counsellors.map((c: any) => c.id).sort()).toEqual([String(u.priya), String(u.suresh)].sort());
    expect(Object.keys(s.tv.people).sort()).toEqual([String(u.priya), String(u.suresh)].sort());
    expect(s.totals.created).toBe(before.totals.created);
    expect(s.waiting.length).toBe(before.waiting.length);
    // Everyone listed is on leave: nobody, not everyone.
    await LeadAssignmentConfig.updateOne({ tenantId }, { $set: { 'members.0.available': false, 'members.1.available': false } });
    expect((await snap()).counsellors).toHaveLength(0);
    await LeadAssignmentConfig.deleteOne({ tenantId });
    expect((await snap()).counsellors.length).toBe(before.counsellors.length);
  });

  it('sound, volume, repeat and quotes: buzzer by default, old "chime off" stays silent, quotes cleaned', async () => {
    expect(DEFAULT_TV_SETTINGS).toMatchObject({ sound: 'buzzer', volume: 80, repeatBuzz: true, quotesOn: true, quotes: [] });
    const saved = await saveTvSettings(tenantId, { sound: 'nope', volume: 250, quotes: ['  Call  now ', '', 7, 'x'.repeat(300)] } as any);
    expect(saved).toMatchObject({ sound: 'buzzer', volume: 100 });
    expect(saved.quotes).toEqual(['Call now', 'x'.repeat(160)]);
    await saveTvSettings(tenantId, { sound: 'off' });
    expect((await tvSettings(tenantId))).toMatchObject({ sound: 'off', chimeOn: false });
    const LeadLiveTvConfig = (await import('../../models/LeadLiveTvConfig')).default;
    await LeadLiveTvConfig.updateOne({ tenantId }, { $set: { chimeOn: false }, $unset: { sound: '' } });
    const { forgetTvSettings } = await import('../../services/leadLiveTv');
    forgetTvSettings(tenantId);
    expect((await tvSettings(tenantId)).sound).toBe('off');
    await saveTvSettings(tenantId, { sound: 'buzzer', volume: 80, quotes: [] });
  });
  it('SLA: first call within 5 min; leads still waiting past 5 min count as misses', async () => {
    const s = await snap();
    // First calls today: Kiran 3 min, Rahul 2 min (both Priya, met), Teja 30 min (Suresh, missed).
    // Still waiting past 5 min: Sneha (Suresh). Lokesh and Harsha came in yesterday noon: not today's leads.
    expect(s.tv.sla).toMatchObject({ minutes: 5, met: 2, total: 4, pct: 50 });
    expect(person(s, 'priya').sla).toEqual({ met: 2, total: 2, pct: 100 });
    expect(person(s, 'suresh').sla).toEqual({ met: 0, total: 2, pct: 0 });
    const teja = s.tv.sla.rows.find((r: any) => r.lead === 'Teja');
    expect(teja).toMatchObject({ status: 'violated', responseMin: 30, owner: 'Suresh T' });
    expect(s.tv.sla.rows.find((r: any) => r.lead === 'Rahul')).toMatchObject({ status: 'met', responseMin: 2 });
    expect(s.tv.sla.rows.find((r: any) => r.lead === 'Sneha')).toMatchObject({ status: 'violated', firstCallAt: null });
  });

  it('only today\'s leads: an old lead reassigned and called today is not counted; its call and follow-ups still are', async () => {
    const before = await snap();
    const r = await lead({ name: 'Old moved', assignedTo: u.anil, createdAt: IST('2026-11-20T10:00:00'),
      assignment: { assignedAt: ago(30), firstCallAt: ago(20) }, telecallerMetrics: { firstCallAt: ago(20) },
      milestones: { connectedAt: ago(19) }, activities: [act(u.anil, 'call', ago(20), { callOutcome: 'connected' })] });
    const s = await snap();
    const f = (x: any) => Object.fromEntries(x.tv.funnel.map((y: any) => [y.key, y.n]));
    expect(f(s)).toEqual(f(before));
    expect(s.tv.sla.total).toBe(before.tv.sla.total);
    expect(s.tv.missedFollowUps).toBe(1); // Old follow (created 1 Dec) is still a missed follow-up
    expect(person(s, 'anil').callsByHour[10]).toBe(1); // his work on the old lead still shows
    await Lead.deleteOne({ _id: r.insertedId });
  });
});
