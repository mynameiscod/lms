/**
 * Owner history (2026-12-12): a reassign — single or bulk — keeps who had the lead before in
 * assignment.previousAssignees, for the lead page's Assignments history. A manager in a role ticked
 * under "Who can receive leads" can be assigned; one in an unticked role is refused.
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(180_000);

import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import Role from '../../models/Role';
import User from '../../models/User';
import { updateLead, bulkAssignLeads } from '../../controllers/leadController';
import { saveLeadReceiverRoles } from '../../services/leadCounsellorService';

let T: any; let adminId: any; let bdmId: any; let mgrId: any; let managerRole: any;
const app = express();
app.use(express.json());
const staff = express.Router();
staff.use((req: any, _res, next) => { req.user = { id: String(adminId), role: 'TENANT_ADMIN', tenantId: String(T) }; req.userId = String(adminId); req.tenantId = String(T); next(); });
staff.put('/leads/:leadId', updateLead as any);
staff.post('/leads/bulk/assign', bulkAssignLeads as any);
app.use('/api', staff);

const get = (id: any): Promise<any> => Lead.findById(id).lean() as any;

beforeAll(async () => {
  await startMongo();
  adminId = new mongoose.Types.ObjectId();
  T = (await Tenant.create({ name: 'CodeBegun', slug: 'cb-hist', domain: 'cb-hist.test', isActive: true, adminId } as any))._id;
  const bdm = await Role.create({ tenantId: T, name: 'BDM', permissions: ['view_leads'] });
  managerRole = await Role.create({ tenantId: T, name: 'Sales Manager', permissions: ['view_leads', 'assign_leads'] });
  await User.collection.insertOne({ _id: adminId, tenantId: T, email: 'admin@x.test', firstName: 'Ad', lastName: 'Min', role: 'TENANT_ADMIN', isActive: true } as any);
  bdmId = (await User.collection.insertOne({ tenantId: T, email: 'bdm@x.test', firstName: 'Sree', lastName: 'Latha', role: 'STAFF', customRoleId: bdm._id, isActive: true } as any)).insertedId;
  mgrId = (await User.collection.insertOne({ tenantId: T, email: 'mgr@x.test', firstName: 'Dee', lastName: 'Pak', role: 'STAFF', customRoleId: managerRole._id, isActive: true } as any)).insertedId;
  await LeadStage.create({ tenantId: T, name: 'New', isDefault: true, order: 1 } as any);
});
afterAll(stopMongo);

const newLead = async (phone: string) => {
  const stage: any = await LeadStage.findOne({ tenantId: T }).lean();
  return Lead.create({ tenantId: T, createdBy: adminId, stageId: stage._id, name: 'Vamshi', phone, source: 'facebook', activities: [] } as any);
};

it('a manager can be assigned only once their role is ticked', async () => {
  const l = await newLead('9000000101');
  const refused = await request(app).put(`/api/leads/${l._id}`).send({ assignedTo: String(mgrId) });
  expect(refused.status).toBe(400);
  expect(refused.body.message).toContain('Who can receive leads');

  await saveLeadReceiverRoles(String(T), [String(managerRole._id)]);
  const ok = await request(app).put(`/api/leads/${l._id}`).send({ assignedTo: String(mgrId) });
  expect(ok.status).toBe(200);
  expect(String((await get(l._id)).assignedTo)).toBe(String(mgrId));
});

it('a single reassign keeps the previous owner; the first assignment adds nothing', async () => {
  await saveLeadReceiverRoles(String(T), [String(managerRole._id), String((await Role.findOne({ name: 'BDM' }))!._id)]);
  const l = await newLead('9000000102');
  await request(app).put(`/api/leads/${l._id}`).send({ assignedTo: String(bdmId) }).expect(200);
  expect((await get(l._id)).assignment?.previousAssignees || []).toHaveLength(0);

  await request(app).put(`/api/leads/${l._id}`).send({ assignedTo: String(mgrId) }).expect(200);
  const saved = await get(l._id);
  expect(saved.assignment.previousAssignees).toHaveLength(1);
  expect(String(saved.assignment.previousAssignees[0].userId)).toBe(String(bdmId));
  expect(saved.assignment.previousAssignees[0].to).toBeTruthy();
  expect(String(saved.assignment.assignedTo)).toBe(String(mgrId));
});

it('a bulk reassign keeps each previous owner', async () => {
  const a = await newLead('9000000103');
  const b = await newLead('9000000104');
  await request(app).post('/api/leads/bulk/assign').send({ leadIds: [String(a._id), String(b._id)], assignedTo: String(bdmId) }).expect(200);
  await request(app).post('/api/leads/bulk/assign').send({ leadIds: [String(a._id), String(b._id)], assignedTo: String(mgrId) }).expect(200);
  for (const id of [a._id, b._id]) {
    const s = await get(id);
    expect(s.assignment.previousAssignees.map((p: any) => String(p.userId))).toEqual([String(bdmId)]);
  }
});
