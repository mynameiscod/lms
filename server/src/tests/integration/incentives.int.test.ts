/**
 * Sales incentives end to end on a real MongoDB: an enrolled lead becomes an admission for its
 * owner, the fee moves it to approval, approval puts it on hold, the hold confirms it, a refund in
 * the hold reverses it; team leaders are judged on their team; the portal hides numbers until the
 * terms are accepted; only the right permissions reach the admin routes.
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'incentives-integration-test-secret-0123456789abcdef0123';

import User from '../../models/User';
import Role from '../../models/Role';
import Tenant from '../../models/Tenant';
import Employee from '../../models/Employee';
import Lead from '../../models/Lead';
import Fee from '../../models/Fee';
import { IncentiveCredit } from '../../models/Incentive';
import incentiveRoutes from '../../routes/incentiveRoutes';
import employeePortalRoutes from '../../routes/employeePortalRoutes';
import * as inc from '../../services/incentiveService';

const app = express();
app.use(express.json());
app.use('/incentives', incentiveRoutes);
app.use('/employee-portal', employeePortalRoutes);

const tokens: Record<string, string> = {};
const ids: Record<string, string> = {};
let tenantId = '';
let programId = '';
const admin = { userId: '', name: 'Admin' };
const call = (method: string, path: string, who: string, body: any = {}) =>
  (request(app) as any)[method](path).set('Authorization', `Bearer ${tokens[who]}`).set('X-Tenant-Id', tenantId).send(body);

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function enrolledLead(owner: string, name: string, phone: string, studentId?: string) {
  // Straight into the collection: the lead's own create hooks (assignment, Outpero, workflows) are not under test.
  const r = await Lead.collection.insertOne({
    tenantId: new mongoose.Types.ObjectId(tenantId), name, phone, source: 'manual', stageId: new mongoose.Types.ObjectId(),
    assignedTo: new mongoose.Types.ObjectId(ids[owner]), milestones: { enrolledAt: new Date() }, courseInterest: ['Java Full Stack'],
    ...(studentId ? { convertedStudentId: new mongoose.Types.ObjectId(studentId) } : {}),
  } as any);
  return String(r.insertedId);
}

beforeAll(async () => {
  await startMongo();
  const t = await Tenant.create({ name: 'Inc', slug: 'inc', domain: 'inc.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  const portalRole = await Role.create({ name: 'Portal', permissions: ['use_employee_portal'], tenantId: t._id } as any);
  const approverRole = await Role.create({ name: 'Approver', permissions: ['approve_incentives'], tenantId: t._id } as any);
  const mk = async (who: string, role: string, extra: any = {}) => {
    const u: any = await User.create({ tenantId: t._id, firstName: who, lastName: 'T', email: `${who}@inc.test`, password: 'x', role, isActive: true, ...extra });
    ids[who] = String(u._id);
    tokens[who] = jwt.sign({ id: String(u._id), email: u.email, role, tenantId }, process.env.JWT_SECRET as string);
  };
  await mk('admin', 'TENANT_ADMIN');
  await mk('approver', 'STAFF', { customRoleId: approverRole._id });
  for (const who of ['asha', 'bala', 'lead']) await mk(who, 'STAFF', { customRoleId: portalRole._id });
  await mk('plain', 'STAFF');
  admin.userId = ids.admin;
  let n = 0;
  for (const who of ['asha', 'bala', 'lead']) {
    const e: any = await Employee.create({ tenantId: t._id, userId: ids[who], employeeCode: `EMP-${++n}`, firstName: who, lastName: 'T' });
    ids[`${who}Emp`] = String(e._id);
  }
  const s1: any = await User.create({ tenantId: t._id, firstName: 'Stu', lastName: 'One', email: 's1@inc.test', password: 'x', role: 'STUDENT', phone: '9000000001' });
  ids.s1 = String(s1._id);
  const s2: any = await User.create({ tenantId: t._id, firstName: 'Stu', lastName: 'Two', email: 's2@inc.test', password: 'x', role: 'STUDENT', phone: '9000000002' });
  ids.s2 = String(s2._id);
});
afterAll(stopMongo);

describe('setting up a program', () => {
  it('starts with the example plans and the draft terms', async () => {
    const p: any = await inc.createProgram(tenantId, admin, { name: 'Sales Champions', startDate: '2020-01-01', settings: { minFeeValue: 10000, holdDays: 30 } });
    programId = String(p._id);
    const plans = await inc.listPlans(tenantId, programId);
    expect(plans.map((x: any) => x.name)).toEqual(['Sales Executive', 'Team Leader']);
    expect(p.terms.text).toContain('₹10,000');
    ids.execPlan = String(plans[0]._id); ids.leadPlan = String(plans[1]._id);
  });

  it('asks for a reason before adding someone without a login, and adds people', async () => {
    const loose: any = await Employee.create({ tenantId, employeeCode: 'EMP-9', firstName: 'Nologin' });
    await expect(inc.addParticipant(tenantId, admin, programId, { employeeId: String(loose._id), planId: ids.execPlan })).rejects.toThrow(/reason/);
    for (const who of ['asha', 'bala']) await inc.addParticipant(tenantId, admin, programId, { employeeId: ids[`${who}Emp`], planId: ids.execPlan, startDate: '2020-01-01' });
    await inc.addParticipant(tenantId, admin, programId, { employeeId: ids.leadEmp, planId: ids.leadPlan, startDate: '2020-01-01' });
    await expect(inc.saveTeam(tenantId, programId, null, { name: 'Alpha', leaderEmployeeId: ids.ashaEmp, memberEmployeeIds: [ids.balaEmp] })).rejects.toThrow(/team plan/);
    await inc.saveTeam(tenantId, programId, null, { name: 'Alpha', leaderEmployeeId: ids.leadEmp, memberEmployeeIds: [ids.ashaEmp, ids.balaEmp] });
    await inc.updateProgram(tenantId, programId, { status: 'active' });
  });
});

describe('an admission from lead to confirmed', () => {
  it('waits for the fee, then for approval when the fee is saved', async () => {
    const leadId = await enrolledLead('asha', 'Stu One', '+919000000001', ids.s1);
    await inc.syncProgram(programId);
    let c: any = await IncentiveCredit.findOne({ leadId }).lean();
    expect(c.status).toBe('waiting_fee');
    expect(String(c.creditTo[0].employeeId)).toBe(ids.ashaEmp);
    ids.c1 = String(c._id);

    await Fee.create({ tenantId, studentId: ids.s1, totalAmount: 40000, paidAmount: 12000, payments: [{ amount: 12000, paymentDate: new Date(), receivedBy: ids.admin }] } as any);
    await wait(800); // the Fee save hook moves it on by itself
    c = await IncentiveCredit.findById(ids.c1).lean();
    expect(c.status).toBe('waiting_approval');
    expect(c.feeReceived).toBe(12000);
    expect(c.month).toMatch(/^\d{4}-\d{2}$/);
  });

  it('approval puts it on hold; the hold ending confirms it', async () => {
    const a: any = await inc.approveCredit(tenantId, admin, programId, ids.c1);
    expect(a.status).toBe('on_hold');
    await inc.syncProgram(programId, new Date(Date.now() + 31 * 86_400_000));
    const c: any = await IncentiveCredit.findById(ids.c1).lean();
    expect(c.status).toBe('confirmed');
    await expect(inc.rejectCredit(tenantId, admin, programId, ids.c1, 'oops')).rejects.toThrow(/locked/);
  });

  it('a refund during the hold reverses the admission', async () => {
    const leadId = await enrolledLead('bala', 'Stu Two', '9000000002'); // no student link: found by phone
    await Fee.create({ tenantId, studentId: ids.s2, totalAmount: 40000, paidAmount: 15000, payments: [{ amount: 15000, paymentDate: new Date(), receivedBy: ids.admin }] } as any);
    await inc.syncProgram(programId);
    const c: any = await IncentiveCredit.findOne({ leadId }).lean();
    expect(c.status).toBe('waiting_approval');
    await inc.approveCredit(tenantId, admin, programId, String(c._id));
    const fee: any = await Fee.findOne({ studentId: ids.s2 });
    fee.payments[0].refundedAmount = 10000; fee.paidAmount = 5000;
    await fee.save();
    await wait(800);
    expect((await IncentiveCredit.findById(c._id).lean() as any).status).toBe('reversed');
  });

  it('a split credit counts as half for each person, and the leader is judged on the team', async () => {
    const m = await inc.addCredit(tenantId, admin, programId, {
      studentName: 'Walk-in', feeReceived: 20000, feeDate: new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10),
      creditTo: [{ employeeId: ids.ashaEmp, share: 50 }, { employeeId: ids.balaEmp, share: 50 }],
    });
    await inc.approveCredit(tenantId, admin, programId, String(m._id));
    const o = await inc.overview(tenantId, programId);
    const row = (who: string) => o.rows.find((r: any) => r.employeeId === ids[`${who}Emp`])!;
    expect(row('asha').count).toBe(1.5);
    expect(row('bala').count).toBe(0.5);
    expect(row('lead').count).toBe(2); // team: 1.5 + 0.5, leader's own not added
  });
});

describe('who can see what', () => {
  it('admin routes need the incentive permissions', async () => {
    expect((await call('get', '/incentives/programs', 'plain')).status).toBe(403);
    expect((await call('get', '/incentives/programs', 'asha')).status).toBe(403);
    expect((await call('get', '/incentives/programs', 'approver')).status).toBe(200);
    expect((await call('put', `/incentives/programs/${programId}`, 'approver', { name: 'X' })).status).toBe(403);
    expect((await call('get', '/incentives/programs', 'admin')).status).toBe(200);
  });

  it('the portal hides numbers until the terms are accepted, then shows progress', async () => {
    let r = (await call('get', '/employee-portal/incentives', 'asha')).body.data;
    expect(r.programs[0].accepted).toBe(false);
    expect(r.programs[0].progress).toBeUndefined();
    expect((await call('post', `/employee-portal/incentives/${programId}/accept`, 'asha', { version: 99 })).status).toBe(409);
    expect((await call('post', `/employee-portal/incentives/${programId}/accept`, 'asha', { version: r.programs[0].terms.version })).status).toBe(200);
    r = (await call('get', '/employee-portal/incentives', 'asha')).body.data;
    expect(r.programs[0].progress.count).toBe(1.5);
    expect(r.programs[0].progress.next).toMatchObject({ name: 'Rising Star' });

    await inc.updateProgram(tenantId, programId, { terms: { text: 'New terms' } });
    r = (await call('get', '/employee-portal/incentives', 'asha')).body.data;
    expect(r.programs[0].accepted).toBe(false); // changed wording: accept again
  });

  it('a team leader sees members\' admissions but not their money', async () => {
    const v = (await call('get', '/employee-portal/incentives', 'lead')).body.data.programs[0].terms.version;
    await call('post', `/employee-portal/incentives/${programId}/accept`, 'lead', { version: v });
    const p = (await call('get', '/employee-portal/incentives', 'lead')).body.data.programs[0];
    expect(p.team.isLeader).toBe(true);
    expect(p.team.members.map((m: any) => m.count).sort()).toEqual([0.5, 1.5]);
    expect(p.team.members[0].amount).toBeUndefined();
  });
});
