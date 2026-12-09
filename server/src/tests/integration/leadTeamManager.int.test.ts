/**
 * Lead Dashboard: each lead shows its counsellor's Sales Team manager, and "Team manager" filters
 * to the leads of that manager and their team (2026-12-08).
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(180_000);

import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import User from '../../models/User';
import { SalesTeam } from '../../models/SalesTeam';
import { getLeads, getLeadTeamManagers } from '../../controllers/leadController';
import { teamManagerIndex } from '../../services/salesTeamService';

let tenantId: any; let admin: any; let mgr: any; let bda1: any; let bda2: any; let loner: any;
const app = express();
app.use(express.json());
app.use((req: any, _res, next) => { req.user = { id: String(admin), role: 'TENANT_ADMIN', tenantId: String(tenantId) }; req.userId = String(admin); req.tenantId = String(tenantId); next(); });
app.get('/leads/team-managers', getLeadTeamManagers as any);
app.get('/leads', getLeads as any);

beforeAll(async () => {
  await startMongo();
  [admin, mgr, bda1, bda2, loner] = Array.from({ length: 5 }, () => new mongoose.Types.ObjectId());
  tenantId = (await Tenant.create({ name: 'CB', slug: 'cb-tm', domain: 'cb-tm.test', isActive: true, adminId: admin } as any))._id;
  await User.collection.insertMany([
    { _id: admin, tenantId, firstName: 'Admin', lastName: 'A', email: 'a@x.test', role: 'TENANT_ADMIN', isActive: true },
    { _id: mgr, tenantId, firstName: 'Kavitha', lastName: 'R', email: 'k@x.test', role: 'STAFF', isActive: true },
    { _id: bda1, tenantId, firstName: 'Ravi', lastName: 'S', email: 'r@x.test', role: 'STAFF', isActive: true },
    { _id: bda2, tenantId, firstName: 'Sita', lastName: 'P', email: 's@x.test', role: 'STAFF', isActive: true },
    { _id: loner, tenantId, firstName: 'Lone', lastName: 'L', email: 'l@x.test', role: 'STAFF', isActive: true },
  ] as any);
  await SalesTeam.create({ tenantId, name: 'Hyderabad', managerId: mgr, memberIds: [bda1, bda2] } as any);
  await SalesTeam.create({ tenantId, name: 'Old team', managerId: loner, memberIds: [], active: false } as any);
  const stage = await LeadStage.create({ tenantId, name: 'New', isDefault: true, order: 1 } as any);
  const lead = (name: string, assignedTo?: any) => ({ tenantId, stageId: stage._id, createdBy: admin, name, phone: `9${Math.floor(Math.random() * 1e9)}`, source: 'facebook', assignedTo, archivedAt: null, activities: [], createdAt: new Date(), updatedAt: new Date() });
  await Lead.collection.insertMany([lead('By Ravi', bda1), lead('By Sita', bda2), lead('By Kavitha', mgr), lead('By Lone', loner), lead('Nobody')] as any);
});
afterAll(stopMongo);

it('the index: members and the manager point at the manager; an inactive team counts for nothing', async () => {
  const ix = await teamManagerIndex(String(tenantId));
  expect(ix.byUser.get(String(bda1))?.name).toBe('Kavitha R');
  expect(ix.byUser.get(String(mgr))?.name).toBe('Kavitha R');
  expect(ix.byUser.has(String(loner))).toBe(false);
  expect([...ix.owners.get(String(mgr))!].sort()).toEqual([mgr, bda1, bda2].map(String).sort());
});

it('the filter list: one entry per active manager, with the team name', async () => {
  const r = await request(app).get('/leads/team-managers');
  expect(r.body.data).toEqual([{ _id: String(mgr), name: 'Kavitha R', team: 'Hyderabad' }]);
});

it('every lead in the list carries its team manager (none for a counsellor outside a team or unassigned)', async () => {
  const r = await request(app).get('/leads?limit=50');
  const by = Object.fromEntries(r.body.data.leads.map((l: any) => [l.name, l.teamManager?.name || null]));
  expect(by).toEqual({ 'By Ravi': 'Kavitha R', 'By Sita': 'Kavitha R', 'By Kavitha': 'Kavitha R', 'By Lone': null, Nobody: null });
  expect(r.body.data.leads.find((l: any) => l.name === 'By Ravi').teamManager.team).toBe('Hyderabad');
});

it('?teamManager= shows the manager\'s and their members\' leads only, and combines with the counsellor filter', async () => {
  const r = await request(app).get(`/leads?teamManager=${mgr}`);
  expect(r.body.data.leads.map((l: any) => l.name).sort()).toEqual(['By Kavitha', 'By Ravi', 'By Sita']);
  const both = await request(app).get(`/leads?teamManager=${mgr}&assignedTo=${bda2}`);
  expect(both.body.data.leads.map((l: any) => l.name)).toEqual(['By Sita']);
  const notTheirs = await request(app).get(`/leads?teamManager=${mgr}&assignedTo=${loner}`);
  expect(notTheirs.body.data.total).toBe(0);
  const junk = await request(app).get('/leads?teamManager=nonsense');
  expect(junk.body.data.total).toBe(5); // an unreadable id is ignored
});
