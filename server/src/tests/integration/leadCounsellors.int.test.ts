/**
 * Who can be assigned leads: Super Admin, Tenant ("System") Admin and staff whose custom role
 * name contains "BDM". Everyone else is left out of counsellor lists and refused on assign.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';
jest.setTimeout(120_000);

import User from '../../models/User';
import Role from '../../models/Role';
import { listCounsellors, isCounsellor } from '../../services/leadCounsellorService';

const T = new mongoose.Types.ObjectId();
const OTHER = new mongoose.Types.ObjectId();
const mk = (email: string, role: string, extra: any = {}) =>
  User.collection.insertOne({ tenantId: T, email, firstName: email.split('@')[0], lastName: 'x', role, isActive: true, ...extra }).then(r => String(r.insertedId));

beforeAll(async () => { await startMongo(); });
afterAll(async () => { await stopMongo(); });
beforeEach(async () => { await clearCollections(); });

it('lists admins and BDM roles only; isCounsellor agrees', async () => {
  const bdm = await Role.create({ tenantId: T, name: 'BDM', permissions: ['view_leads'] });
  const senior = await Role.create({ tenantId: T, name: 'Senior Bdm', permissions: ['view_leads'] });
  const trainer = await Role.create({ tenantId: T, name: 'Trainer', permissions: ['view_leads'] });
  const sa = await mk('owner@x.in', 'SUPER_ADMIN');
  const ta = await mk('admin@x.in', 'TENANT_ADMIN');
  const b1 = await mk('kavitha@x.in', 'STAFF', { customRoleId: bdm._id });
  const b2 = await mk('ameesha@x.in', 'STAFF', { customRoleId: senior._id });
  const tr = await mk('trainer@x.in', 'STAFF', { customRoleId: trainer._id });
  const plain = await mk('plain@x.in', 'STAFF');
  const gone = await mk('left@x.in', 'STAFF', { customRoleId: bdm._id, isActive: false });
  await User.collection.insertOne({ tenantId: OTHER, email: 'theirs@x.in', role: 'TENANT_ADMIN', isActive: true });

  const list = await listCounsellors(String(T));
  expect(new Set(list.map(u => u._id))).toEqual(new Set([sa, ta, b1, b2]));
  expect(list[0].roleName).toBe('Super Admin');
  expect(list[1].roleName).toBe('System Admin');

  for (const id of [sa, ta, b1, b2]) expect(await isCounsellor(String(T), id)).toBe(true);
  for (const id of [tr, plain, gone]) expect(await isCounsellor(String(T), id)).toBe(false);
  expect(await isCounsellor(String(OTHER), b1)).toBe(false);
});

/* ── Who can receive leads is a setting (owner decision 2026-12-12: managers handle leads too) ── */
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import { leadReceiverRoles, saveLeadReceiverRoles, counsellorWorkload, listCounsellorsWithLoad } from '../../services/leadCounsellorService';
import LeadAssignmentConfig from '../../models/LeadAssignmentConfig';

it('until the setting is saved, BDM roles are ticked; once saved, exactly the ticked roles receive leads', async () => {
  const bdm = await Role.create({ tenantId: T, name: 'BDM', permissions: ['view_leads'] });
  const manager = await Role.create({ tenantId: T, name: 'Sales Manager', permissions: ['view_leads', 'assign_leads'] });
  const b = await mk('bdm@x.in', 'STAFF', { customRoleId: bdm._id });
  const m = await mk('mgr@x.in', 'STAFF', { customRoleId: manager._id });
  const ta = await mk('admin@x.in', 'TENANT_ADMIN');

  const before = await leadReceiverRoles(String(T));
  expect(before.custom).toBe(false);
  expect(before.roles.find(r => r.name === 'BDM')?.receives).toBe(true);
  expect(before.roles.find(r => r.name === 'Sales Manager')?.receives).toBe(false);
  expect(await isCounsellor(String(T), m)).toBe(false);

  await saveLeadReceiverRoles(String(T), [String(bdm._id), String(manager._id), String(new mongoose.Types.ObjectId())]);
  const after = await leadReceiverRoles(String(T));
  expect(after.custom).toBe(true);
  expect(after.roles.filter(r => r.receives).map(r => r.name).sort()).toEqual(['BDM', 'Sales Manager']);
  expect(await isCounsellor(String(T), m)).toBe(true);
  expect(new Set((await listCounsellors(String(T))).map(u => u._id))).toEqual(new Set([ta, b, m]));

  // Unticking BDM removes BDMs, but admins can always receive leads.
  await saveLeadReceiverRoles(String(T), [String(manager._id)]);
  expect(await isCounsellor(String(T), b)).toBe(false);
  expect(await isCounsellor(String(T), ta)).toBe(true);
  // An empty list means only admins.
  await saveLeadReceiverRoles(String(T), []);
  expect((await listCounsellors(String(T))).map(u => u._id)).toEqual([ta]);
});

it('workload: what is still pending now (to call, follow-ups today, overdue), ignoring closed and archived leads', async () => {
  const bdm = await Role.create({ tenantId: T, name: 'BDM', permissions: ['view_leads'] });
  const a = await mk('a@x.in', 'STAFF', { customRoleId: bdm._id });
  const b = await mk('b@x.in', 'STAFF', { customRoleId: bdm._id });
  const open = await LeadStage.create({ tenantId: T, name: 'Contacting', order: 1, milestone: 'contacting' } as any);
  const won = await LeadStage.create({ tenantId: T, name: 'Enrolled', order: 9, milestone: 'enrolled' } as any);
  const now = new Date();
  const day = 86_400_000;
  const lead = (owner: string, extra: any) => Lead.collection.insertOne({
    tenantId: T, name: 'L', phone: String(Math.random()).slice(2, 12), assignedTo: new mongoose.Types.ObjectId(owner),
    stageId: open._id, archivedAt: null, createdAt: new Date(now.getTime() - 10 * day), ...extra,
  });
  const called = { telecallerMetrics: { firstCallAt: new Date(now.getTime() - 9 * day) } };
  await lead(a, { assignment: { assignedAt: now } });                                   // new today
  await lead(a, { assignment: { assignedAt: now }, nextFollowUp: now, ...called });     // called before, due today: a follow-up
  await lead(a, { assignment: { assignedAt: new Date(now.getTime() - 3 * day) }, nextFollowUp: new Date(now.getTime() - 2 * day), ...called }); // overdue
  await lead(a, { stageId: won._id, nextFollowUp: now });                               // closed: not counted as due / open
  await lead(a, { archivedAt: now, assignment: { assignedAt: now } });                  // archived: nothing
  await lead(b, { assignment: { assignedAt: new Date(now.getTime() - 5 * day) } });     // got it 5 days ago, still not called

  const load = await counsellorWorkload(String(T), [a, b]);
  expect(load.get(a)).toEqual({ toCall: 1, dueToday: 1, overdue: 1, pending: 3, newToday: 2 });
  expect(load.get(b)).toEqual({ toCall: 1, dueToday: 0, overdue: 0, pending: 1, newToday: 0 });

  // Least busy first; someone switched off on Lead Assignment goes last.
  // The System counsellor is always listed last (leads nobody should work); people come first.
  const people = async () => { const all: any[] = await listCounsellorsWithLoad(String(T)); expect(all[all.length - 1].isSystem).toBe(true); return all.filter(u => !u.isSystem); };
  let list = await people();
  expect(list.map(u => u._id)).toEqual([b, a]);
  await LeadAssignmentConfig.create({ tenantId: T, mode: 'manual', members: [{ userId: new mongoose.Types.ObjectId(b), available: false }] });
  list = await people();
  expect(list.map(u => u._id)).toEqual([a, b]);
  expect(list[1].available).toBe(false);
});

it('"new to call" goes down as calls are made, and a reassigned lead counts until its new owner calls', async () => {
  const bdm = await Role.create({ tenantId: T, name: 'BDM', permissions: ['view_leads'] });
  const a = await mk('a@x.in', 'STAFF', { customRoleId: bdm._id });
  const other = await mk('b@x.in', 'STAFF', { customRoleId: bdm._id });
  const open = await LeadStage.create({ tenantId: T, name: 'Contacting', order: 1, milestone: 'contacting' } as any);
  const now = Date.now();
  const ago = (h: number) => new Date(now - h * 3_600_000);
  const act = (type: string, by: string, at: Date, extra: any = {}) => ({ _id: new mongoose.Types.ObjectId(), type, description: 'x', createdBy: new mongoose.Types.ObjectId(by), createdAt: at, ...extra });
  const lead = (extra: any) => Lead.collection.insertOne({
    tenantId: T, name: 'L', phone: String(Math.random()).slice(2, 12), assignedTo: new mongoose.Types.ObjectId(a),
    stageId: open._id, archivedAt: null, createdAt: ago(240), assignment: { assignedAt: ago(1) }, ...extra,
  }).then((r) => r.insertedId);
  const load = async () => (await counsellorWorkload(String(T), [a])).get(a)!;

  // Assigned and called: assigned today, but nothing left to call.
  const first = await lead({});
  expect((await load()).toCall).toBe(1);
  await Lead.collection.updateOne({ _id: first }, { $set: { activities: [act('call', a, new Date())] } } as any);
  expect((await load()).toCall).toBe(0);

  await lead({ activities: [act('call', other, ago(100))], telecallerMetrics: { firstCallAt: ago(100) } });  // old owner called: still to call
  await lead({ activities: [act('call', a, ago(0.5), { metadata: { automation: 'callyzer-missed' } })] });     // only a missed incoming call: to call
  await lead({ activities: [act('whatsapp', a, ago(0.5))] });                                                // only a WhatsApp: to call
  await lead({ activities: [act('status_change', a, ago(0.5))] });                                           // owner moved it on: worked
  await lead({ nextFollowUp: ago(1) });                                                                      // never called, date set: new, once
  await lead({ nextFollowUp: ago(-72) });                                                                    // planned for later: nothing now
  await lead({ activities: [act('call', other, ago(100))], nextFollowUp: ago(72) });                         // spoken to, date passed: a follow-up
  await lead({ activities: [act('call', a, ago(0.5))], reEnquiryUnseen: true });                             // enquired again: to call
  expect(await load()).toMatchObject({ toCall: 5, overdue: 1, dueToday: 0, pending: 6 });
});
