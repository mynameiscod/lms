/**
 * "Called X min after assigned" (2026-12-15): each owner's own first call, counted from when they got
 * the lead. A reassigned old lead counts from the reassignment, not from the enquiry. Only the owner's
 * own call counts (the Call button, a manual call log, a Callyzer outgoing call); AI calls and missed
 * incoming calls do not. Earlier owners keep their own period and first call.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);

import Lead from '../../models/Lead';
import CallyzerCall from '../../models/CallyzerCall';
import * as settings from '../../services/settingsService';
import { ingest, NormCall } from '../../services/callyzerService';
import { logCallClick, addLeadActivity, updateLead } from '../../controllers/leadController';
import {
  isOwnerCallActivity, markOwnerCall, ownerChange, firstCallInfo, ownerPeriods, firstCallsFromHistory, ownerFirstCallAt,
} from '../../services/leadFirstCallService';
import { liveSnapshot } from '../../services/leadLive';
import { teamOverview } from '../../services/teamActivityService';
import { DEFAULT_OFFICE_HOURS } from '../../services/workflow/officeHours';
import { forgetSavedOfficeHours } from '../../services/workflow/officeHoursStore';
import { backfillOwnerFirstCalls } from '../../scripts/backfillOwnerFirstCalls';

const oid = () => new mongoose.Types.ObjectId();
const tenant = oid(); const ana = oid(); const ravi = oid(); const stage = oid();
const T = String(tenant);
const IST = (s: string) => new Date(`${s}+05:30`);
const OH = { ...DEFAULT_OFFICE_HOURS, enabled: true }; // Mon–Sat 9:30–18:30 IST
const fakeRes = () => { const r: any = {}; r.json = (b: any) => { r.body = b; return r; }; r.status = (c: number) => { r.code = c; return r; }; return r; };
const reqAs = (user: any, leadId: any, body: any = {}) => ({ user: { id: String(user), role: 'TENANT_ADMIN' }, tenantId: T, params: { leadId: String(leadId) }, body, query: {}, headers: {}, ip: '127.0.0.1', get: () => undefined, header: () => undefined, app: { get: () => undefined } } as any);
const leads = () => mongoose.connection.collection('leads');
const get = async (id: any): Promise<any> => leads().findOne({ _id: id });

async function newLead(f: Record<string, any> = {}) {
  const l: any = {
    _id: oid(), tenantId: tenant, name: 'Lead', phone: `+9190000${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`, stageId: stage,
    assignedTo: ana, archivedAt: null, createdAt: new Date(Date.now() - 30 * 86_400_000), activities: [], ...f,
  };
  await leads().insertOne(l);
  return l;
}

beforeAll(async () => {
  await startMongo();
  await mongoose.connection.collection('users').insertMany([
    { _id: ana, tenantId: tenant, firstName: 'Ana', lastName: 'Rao', email: 'ana@x.in', role: 'TENANT_ADMIN', phone: '+91 98111 11111', isActive: true },
    { _id: ravi, tenantId: tenant, firstName: 'Ravi', lastName: 'S', email: 'ravi@x.in', role: 'TENANT_ADMIN', phone: '+91 98222 22222', isActive: true },
  ]);
  await mongoose.connection.collection('leadstages').insertOne({ _id: stage, tenantId: tenant, name: 'New', isDefault: true, order: 1, isActive: true });
  await settings.loadAll();
});
afterAll(stopMongo);

describe('which calls count', () => {
  it('a person calling out counts; AI calls, workflow calls and missed incoming calls do not', () => {
    expect(isOwnerCallActivity({ type: 'call', description: 'Called' })).toBe(true);
    expect(isOwnerCallActivity({ type: 'call', metadata: { direction: 'outgoing' } })).toBe(true);
    expect(isOwnerCallActivity({ type: 'call', metadata: { direction: 'incoming' } })).toBe(false);
    expect(isOwnerCallActivity({ type: 'call', metadata: { automation: 'callyzer-missed' } })).toBe(false);
    expect(isOwnerCallActivity({ type: 'call', metadata: { aiCall: true } })).toBe(false);
    expect(isOwnerCallActivity({ type: 'call', description: '📞 AI call — answered' })).toBe(false);
    expect(isOwnerCallActivity({ type: 'call', metadata: { workflowId: 'w1' } })).toBe(false);
    expect(isOwnerCallActivity({ type: 'whatsapp' })).toBe(false);
  });
});

describe('reassigning an old lead', () => {
  it('the new owner\'s clock starts at the reassignment; the old owner keeps their own first call', async () => {
    const l = await newLead({ assignment: { assignedTo: ana, assignedAt: new Date(Date.now() - 20 * 86_400_000) } });
    await logCallClick(reqAs(ana, l._id), fakeRes()); // Ana calls (her first call)
    let doc = await get(l._id);
    const anaCall = doc.assignment.firstCallAt;
    expect(anaCall).toBeTruthy();

    const res = fakeRes();
    await updateLead(reqAs(ana, l._id, { assignedTo: String(ravi) }), res);
    expect(res.body?.success).toBe(true);
    doc = await get(l._id);
    expect(String(doc.assignedTo)).toBe(String(ravi));
    expect(doc.assignment.firstCallAt).toBeNull();
    expect(Date.now() - new Date(doc.assignment.assignedAt).getTime()).toBeLessThan(60_000);
    const prev = doc.assignment.previousAssignees.at(-1);
    expect(String(prev.userId)).toBe(String(ana));
    expect(new Date(prev.firstCallAt)).toEqual(new Date(anaCall));

    // Ana calls again: it is not Ravi's call.
    await logCallClick(reqAs(ana, l._id), fakeRes());
    expect((await get(l._id)).assignment.firstCallAt).toBeNull();

    // Ravi presses Call: that is his first call.
    await logCallClick(reqAs(ravi, l._id), fakeRes());
    doc = await get(l._id);
    expect(doc.assignment.firstCallAt).toBeTruthy();
    const info = firstCallInfo(doc, null)!;
    expect(info.minutes).toBe(0);
    expect(info.level).toBe('ok');

    const owners = ownerPeriods(doc, new Map([[String(ana), 'Ana Rao'], [String(ravi), 'Ravi S']]), null);
    expect(owners.map((o) => [o.name, o.current])).toEqual([['Ravi S', true], ['Ana Rao', false]]);
    expect(owners[1].firstCallAt).toBeTruthy();
  });

  it('giving the lead to the same person again does not restart the clock', () => {
    const at = new Date('2026-12-01T05:00:00Z');
    const u = ownerChange({ assignedTo: ana, assignment: { assignedAt: at, firstCallAt: at } }, ana, new Date(), 'x');
    expect(u.$set['assignment.assignedAt']).toBeUndefined();
    expect(u.$set['assignment.firstCallAt']).toBeUndefined();
    expect(u.$push).toBeUndefined();
  });

  it('a manual call log by the owner counts; a later call does not replace the first', async () => {
    const l = await newLead({ assignment: { assignedTo: ana, assignedAt: new Date(Date.now() - 3600_000), firstCallAt: null } });
    await addLeadActivity(reqAs(ana, l._id, { type: 'call', description: 'Spoke', callOutcome: 'connected' }), fakeRes());
    const first = (await get(l._id)).assignment.firstCallAt;
    expect(first).toBeTruthy();
    await markOwnerCall(T, l._id, ana, new Date());
    expect((await get(l._id)).assignment.firstCallAt).toEqual(first);
    // A call reported late (phone sync) that happened earlier — but after the assignment — wins.
    const earlier = new Date(Date.now() - 1800_000);
    await markOwnerCall(T, l._id, ana, earlier);
    expect((await get(l._id)).assignment.firstCallAt).toEqual(earlier);
    // One from before the assignment does not.
    await markOwnerCall(T, l._id, ana, new Date(Date.now() - 2 * 3600_000));
    expect((await get(l._id)).assignment.firstCallAt).toEqual(earlier);
  });
});

describe('Callyzer', () => {
  const phoneCall = (id: string, client: string, over: Partial<NormCall> = {}): NormCall =>
    ({ callyzerId: id, empName: 'Ana', empNumber: '9811111111', clientNumber: client, callType: 'Outgoing', durationSec: 70, callAt: new Date(), ...over });

  it('an outgoing call from the owner\'s phone counts; a missed incoming call does not', async () => {
    await CallyzerCall.deleteMany({});
    const missed = await newLead({ phone: '+919000011111', assignment: { assignedTo: ana, assignedAt: new Date(Date.now() - 3600_000), firstCallAt: null } });
    await ingest(T, [phoneCall('M1', '9000011111', { callType: 'Missed', durationSec: 0 })], 'webhook');
    expect((await get(missed._id)).assignment.firstCallAt).toBeNull();

    const out = await newLead({ phone: '+919000022222', assignment: { assignedTo: ana, assignedAt: new Date(Date.now() - 3600_000), firstCallAt: null } });
    await ingest(T, [phoneCall('O1', '9000022222')], 'webhook');
    expect((await get(out._id)).assignment.firstCallAt).toBeTruthy();
  });
});

describe('office hours and old leads', () => {
  it('a lead assigned at night counts from opening time', () => {
    const lead = { assignedTo: ana, createdAt: IST('2026-12-01T09:00:00'), assignment: { assignedAt: IST('2026-12-07T22:00:00'), firstCallAt: IST('2026-12-08T09:42:00') } };
    expect(firstCallInfo(lead, OH)!.minutes).toBe(12);
    expect(firstCallInfo(lead, OH)!.level).toBe('amber');
    const waiting = { ...lead, assignment: { ...lead.assignment, firstCallAt: null } };
    const w = firstCallInfo(waiting, OH, IST('2026-12-08T08:00:00'))!;
    expect(w.waitingMin).toBe(0);
    expect(w.clockStartsAt).toEqual(IST('2026-12-08T09:30:00'));
  });

  it('a lead saved before this existed falls back to its first call ever, only if it came after the assignment', () => {
    const at = new Date('2026-12-01T05:00:00Z');
    expect(ownerFirstCallAt({ assignment: { assignedAt: at }, telecallerMetrics: { firstCallAt: new Date(at.getTime() + 60_000) } })).toEqual(new Date(at.getTime() + 60_000));
    expect(ownerFirstCallAt({ assignment: { assignedAt: at }, telecallerMetrics: { firstCallAt: new Date(at.getTime() - 60_000) } })).toBeNull();
    expect(ownerFirstCallAt({ assignment: { assignedAt: at, firstCallAt: null }, telecallerMetrics: { firstCallAt: new Date(at.getTime() + 60_000) } })).toBeNull();
  });

  it('the history gives each owner the first call they made in their own period', () => {
    const t = (h: number) => new Date(Date.UTC(2026, 11, 1, h));
    const lead = {
      assignedTo: ravi, createdAt: t(0),
      assignment: { assignedAt: t(5), previousAssignees: [{ userId: ana, from: t(0), to: t(5) }] },
      activities: [
        { type: 'call', createdBy: ana, createdAt: t(1) },
        { type: 'call', createdBy: ana, createdAt: t(6) }, // after she lost it
        { type: 'call', createdBy: ravi, createdAt: t(7), metadata: { aiCall: true } },
        { type: 'call', createdBy: ravi, createdAt: t(8) },
      ],
    };
    const r = firstCallsFromHistory(lead);
    expect(r.past).toEqual([t(1)]);
    expect(r.current).toEqual(t(8));
  });
});

describe('the Live Dashboard', () => {
  it('a reassigned old lead the new owner has not called waits from the reassignment', async () => {
    await leads().deleteMany({});
    const now = new Date();
    await newLead({
      name: 'Old Reassigned', assignedTo: ravi, createdAt: new Date(now.getTime() - 40 * 86_400_000),
      telecallerMetrics: { firstCallAt: new Date(now.getTime() - 39 * 86_400_000) },
      assignment: { assignedTo: ravi, assignedAt: new Date(now.getTime() - 20 * 60_000), firstCallAt: null },
    });
    forgetSavedOfficeHours();
    const snap: any = await liveSnapshot(tenant, {}, { id: String(ana), personal: false }, now);
    const row = snap.waiting.find((w: any) => w.name === 'Old Reassigned');
    expect(row).toBeTruthy();
    expect(row.reassigned).toBe(true);
    expect(row.waitMin).toBe(20);
    expect(row.level).toBe('red');
  });
});

describe('Team Activity', () => {
  it('a reassigned old lead counts for the new owner from the reassignment; the old owner keeps their own call', async () => {
    await leads().deleteMany({});
    const now = Date.now(); const ago = (m: number) => new Date(now - m * 60_000);
    await newLead({
      assignedTo: ravi, createdAt: new Date(now - 40 * 86_400_000),
      assignment: { assignedTo: ravi, assignedAt: ago(30), firstCallAt: ago(20), previousAssignees: [{ userId: ana, from: ago(90), to: ago(30), firstCallAt: ago(85) }] },
    });
    const rows = (await teamOverview(T)).rows as any[];
    const r = rows.find((u) => u.name === 'Ravi S'); const a = rows.find((u) => u.name === 'Ana Rao');
    expect([r.newLeads, r.newLeadsCalled, r.avgFirstCallMin]).toEqual([1, 1, 10]);
    expect([a.newLeads, a.newLeadsCalled, a.avgFirstCallMin]).toEqual([1, 1, 5]);
  });
});

describe('the backfill script', () => {
  it('fills each owner\'s first call from the timeline, and a second run changes nothing', async () => {
    await leads().deleteMany({});
    const t = (h: number) => new Date(Date.UTC(2026, 11, 1, h));
    const l = await newLead({
      assignedTo: ravi, createdAt: t(0),
      assignment: { assignedTo: ravi, assignedAt: t(5), previousAssignees: [{ userId: ana, from: t(0), to: t(5) }] },
      activities: [{ type: 'call', createdBy: ana, createdAt: t(1) }, { type: 'call', createdBy: ravi, createdAt: t(6) }],
    });
    const run = async (apply = false) => { const out: string[] = []; await backfillOwnerFirstCalls({ apply, log: (x) => out.push(x) }); return out.join('\n'); };
    expect(await run()).toContain('Nothing written');
    expect((await get(l._id)).assignment.firstCallAt).toBeUndefined();
    expect(await run(true)).toContain('Written: 1');
    const doc = await get(l._id);
    expect(doc.assignment.firstCallAt).toEqual(t(6));
    expect(doc.assignment.previousAssignees[0].firstCallAt).toEqual(t(1));
    expect(await run(true)).toContain('Written: 0');
  });
});
