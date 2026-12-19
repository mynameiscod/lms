/**
 * Lead access on roles (services/leadAccess.ts): a role set to "Only these campaigns" sees those
 * campaigns' leads only — whatever permissions it has, on every screen, because the filter sits at the
 * database layer for that request. Roles without the setting behave exactly as before:
 * BDMs see their own leads, managers their team's, Full Lead Management all.
 * Real login middleware, real routes, real database.
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(240_000);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'role-lead-access-integration-test-secret-0123456789ab';

// The Meta ad account's campaign list (no network in tests).
let metaCampaigns: any[] | Error = [];
jest.mock('../../services/metaAdSpendService', () => ({
  ...jest.requireActual('../../services/metaAdSpendService'),
  listAdAccountCampaigns: async () => { if (metaCampaigns instanceof Error) throw metaCampaigns; return metaCampaigns; },
}));

import User from '../../models/User';
import Tenant from '../../models/Tenant';
import Role from '../../models/Role';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import FollowUpReminder from '../../models/FollowUpReminder';
import WhatsAppThread from '../../models/WhatsAppThread';
import WhatsAppChatMessage from '../../models/WhatsAppChatMessage';
import { Workflow } from '../../models/Workflow';
import leadRoutes from '../../routes/leadRoutes';
import roleRoutes from '../../routes/roleRoutes';
import workflowRoutes from '../../routes/workflowRoutes';
import whatsAppTemplateRoutes from '../../routes/whatsAppTemplateRoutes';
import { runWithLeadScope, runUnscoped, campaignFilter, normalizeLeadAccess, NAME_KEY, forgetRoleAccess } from '../../services/leadAccess';
import { resolveLeadScope } from '../../middleware/leadScope';

const app = express();
app.use(express.json());
app.use('/api/v1/leads', leadRoutes);
app.use('/api/v1/roles', roleRoutes);
app.use('/api/v1/workflows', workflowRoutes);
app.use('/api/v1/whatsapp-templates', whatsAppTemplateRoutes);

let T: any; let tenantId = '';
const tok: Record<string, string> = {};
const usr: Record<string, any> = {};
const lead: Record<string, any> = {};
let stage: any; let agencyRole: any;

const sign = (u: any) => jwt.sign({ id: String(u._id), email: u.email, role: u.role, tenantId }, process.env.JWT_SECRET as string);
const as = (who: string) => ({
  get: (p: string) => request(app).get(p).set('Authorization', `Bearer ${tok[who]}`).set('X-Tenant-Id', tenantId),
  post: (p: string, b: any = {}) => request(app).post(p).set('Authorization', `Bearer ${tok[who]}`).set('X-Tenant-Id', tenantId).send(b),
  put: (p: string, b: any = {}) => request(app).put(p).set('Authorization', `Bearer ${tok[who]}`).set('X-Tenant-Id', tenantId).send(b),
});
/** How WhatsApp stores a number: digits with the country code. */
const wa = (l: any) => String(l.phone).replace(/\D/g, '');
const names = (rows: any[]) => rows.map((l: any) => l.name).sort();

beforeAll(async () => {
  await startMongo();
  await clearCollections();
  T = await Tenant.create({ name: 'Inst', slug: 'inst', domain: 'inst.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(T._id);
  const bdmRole = await Role.create({ tenantId: T._id, name: 'BDM', permissions: ['view_leads', 'edit_leads', 'create_leads'] } as any);
  const mgrRole = await Role.create({ tenantId: T._id, name: 'Sales Manager', permissions: ['view_leads', 'assign_leads', 'edit_leads'] } as any);
  // What the user gave the agency: Full Lead Management and more. Lead access is set through the API below.
  agencyRole = await Role.create({ tenantId: T._id, name: 'Agency', permissions: ['manage_leads', 'view_leads', 'create_leads', 'edit_leads', 'export_leads', 'view_lead_analytics', 'manage_whatsapp_templates', 'chat_whatsapp'] } as any);
  const mk = (key: string, extra: any) => User.create({ tenantId: T._id, firstName: key, lastName: 'X', email: `${key}@inst.test`, password: 'x', isActive: true, role: 'STAFF', ...extra } as any).then((u) => { usr[key] = u; tok[key] = sign(u); });
  await mk('admin', { role: 'TENANT_ADMIN' });
  await mk('mgr', { customRoleId: mgrRole._id });
  await mk('bdm', { customRoleId: bdmRole._id, managerId: undefined });
  await mk('bdm2', { customRoleId: bdmRole._id });
  await mk('agency', { customRoleId: agencyRole._id });
  await User.updateOne({ _id: usr.bdm._id }, { $set: { managerId: usr.mgr._id } });

  stage = await LeadStage.create({ tenantId: T._id, name: 'New Lead', order: 0, color: '#000000', milestone: 'new', isDefault: true, isActive: true } as any);
  let n = 0;
  const L = async (key: string, extra: any) => {
    lead[key] = await Lead.create({ tenantId: T._id, name: key, phone: `98765${String(n++).padStart(5, '0')}`, stageId: stage._id, createdBy: usr.admin._id, source: 'meta_ads', ...extra } as any);
  };
  await L('javaAd', { sourceDetails: { platform: 'meta', metaCampaignId: '111', campaignName: 'Agency Java Dec' }, assignedTo: usr.bdm._id });
  await L('javaRenamed', { sourceDetails: { platform: 'meta', metaCampaignId: '111', campaignName: 'Agency Java Dec v2' }, assignedTo: usr.bdm2._id });
  await L('prefixAd', { sourceDetails: { platform: 'meta', metaCampaignId: '222', campaignName: 'CB-Agency-Python' } });
  await L('inhouse', { sourceDetails: { platform: 'meta', metaCampaignId: '999', campaignName: 'Inhouse Brand' }, assignedTo: usr.bdm._id });
  await L('walkIn', { source: 'walk_in', assignedTo: usr.bdm2._id });
  await L('webUtm', { source: 'website', utmParams: { campaign: 'agency-web' } });
  // Auto-assignment / workflows on create are not under test here.
  await new Promise((r) => setTimeout(r, 50));
  await Lead.updateMany({ tenantId: T._id, name: { $in: ['prefixAd', 'webUtm'] } }, { $unset: { assignedTo: 1 } });
});
afterAll(stopMongo);

describe('roles without a lead access setting work exactly as before', () => {
  const scopeOf = (u: any) => resolveLeadScope({ user: { id: String(u._id), role: u.role, tenantId } , tenantId } as any);
  it('BDM → own, manager → team, Full Lead Management → all', async () => {
    expect(await scopeOf(usr.bdm)).toBe('OWN');
    expect(await scopeOf(usr.mgr)).toBe('TEAM');
    expect(await scopeOf(usr.admin)).toBe('ALL');
  });
  it('a BDM lists only their own leads; the manager their team’s; the admin all', async () => {
    const bdm = await as('bdm').get('/api/v1/leads?limit=100');
    expect(bdm.status).toBe(200);
    expect(names(bdm.body.data.leads)).toEqual(['inhouse', 'javaAd']);
    const mgr = await as('mgr').get('/api/v1/leads?limit=100');
    expect(names(mgr.body.data.leads)).toEqual(['inhouse', 'javaAd']);
    const admin = await as('admin').get('/api/v1/leads?limit=100');
    expect(admin.body.data.leads).toHaveLength(6);
  });
});

describe('lead access setting on a role', () => {
  it('normalizes: unknown mode → default; short prefixes refused', () => {
    expect(normalizeLeadAccess({ mode: 'everything' }).mode).toBe('default');
    expect(normalizeLeadAccess({ mode: 'own', campaigns: [{ key: '1', name: 'x' }] })).toEqual({ mode: 'own', campaigns: [], prefixes: [] });
    expect(() => normalizeLeadAccess({ mode: 'campaigns', prefixes: ['ab'] })).toThrow(/3 characters/);
  });
  it('no campaigns chosen = no campaign leads, never all', async () => {
    expect(campaignFilter({})).toEqual({ _id: { $in: [] } });
  });
  it('the campaign picker lists every campaign with counts; the preview counts the choice', async () => {
    const r = await as('admin').get('/api/v1/roles/lead-access/campaigns');
    expect(r.status).toBe(200);
    const byKey = Object.fromEntries(r.body.data.map((c: any) => [c.key, c]));
    expect(byKey['111'].leads).toBe(2);
    expect(byKey['111'].name).toBe('Agency Java Dec v2'); // the latest name of a renamed campaign
    expect(byKey[`${NAME_KEY}agency-web`].leads).toBe(1);
    expect(r.body.meta.ok).toBe(true);
    const p = await as('admin').post('/api/v1/roles/lead-access/preview', { campaigns: [{ key: '111', name: 'Agency Java Dec' }], prefixes: ['CB-Agency-'] });
    expect(p.body.data.leads).toBe(3);
  });
  it('a new Meta campaign with no leads yet is listed, so it can be given straight away', async () => {
    metaCampaigns = [
      { id: '555', name: 'Brand New Jan Campaign', status: 'ACTIVE', createdAt: new Date(Date.now() + 60_000).toISOString() },
      { id: '111', name: 'Agency Java Dec v3', status: 'PAUSED' },
    ];
    const r = await as('admin').get('/api/v1/roles/lead-access/campaigns');
    const byKey = Object.fromEntries(r.body.data.map((c: any) => [c.key, c]));
    expect(byKey['555']).toMatchObject({ name: 'Brand New Jan Campaign', leads: 0, status: 'ACTIVE', platform: 'meta' });
    expect(byKey['111']).toMatchObject({ name: 'Agency Java Dec v3', leads: 2, status: 'PAUSED' }); // Meta's current name
    expect(r.body.data[0].key).toBe('555'); // newest first
    // Picking it before any lead arrives: the first lead from it is then theirs.
    const p = await as('admin').post('/api/v1/roles/lead-access/preview', { campaigns: [{ key: '555', name: 'Brand New Jan Campaign' }] });
    expect(p.body.data.leads).toBe(0);
    metaCampaigns = [];
  });
  it('without a connected Meta ad account the picker still lists campaigns from leads, and says why', async () => {
    metaCampaigns = new Error('Meta ad account not connected');
    const r = await as('admin').get('/api/v1/roles/lead-access/campaigns');
    expect(r.status).toBe(200);
    expect(r.body.meta).toMatchObject({ ok: false, message: 'Meta ad account not connected' });
    expect(r.body.data.some((c: any) => c.key === '111')).toBe(true);
    metaCampaigns = [];
  });
  it('the admin saves "Only these campaigns" on the agency role', async () => {
    const r = await as('admin').put(`/api/v1/roles/${agencyRole._id}`, {
      leadAccess: { mode: 'campaigns', campaigns: [{ key: '111', name: 'Agency Java Dec' }, { key: `${NAME_KEY}agency-web`, name: 'agency-web' }], prefixes: ['CB-Agency-'] },
    });
    expect(r.status).toBe(200);
    const saved: any = await Role.findById(agencyRole._id).lean();
    expect(saved.leadAccess.mode).toBe('campaigns');
    expect(saved.leadAccess.prefixes).toEqual(['CB-Agency-']);
    expect(saved.permissions).toContain('manage_leads'); // permissions untouched
  });
});

describe('a campaign-limited person (with Full Lead Management) sees only their campaigns', () => {
  const theirs = ['javaAd', 'javaRenamed', 'prefixAd', 'webUtm'];
  it('lead list, even though the role has Full Lead Management', async () => {
    const r = await as('agency').get('/api/v1/leads?limit=100');
    expect(r.status).toBe(200);
    expect(names(r.body.data.leads)).toEqual(theirs);
    expect(r.body.data.scope).toBe('CAMPAIGNS');
  });
  it('another lead cannot be opened, edited or exported', async () => {
    expect((await as('agency').get(`/api/v1/leads/${lead.inhouse._id}`)).status).toBe(404);
    expect((await as('agency').get(`/api/v1/leads/${lead.javaAd._id}`)).status).toBe(200);
    const put = await as('agency').put(`/api/v1/leads/${lead.inhouse._id}`, { notes: 'hijack' });
    expect([403, 404]).toContain(put.status);
    expect(((await Lead.findById(lead.inhouse._id).lean()) as any).notes || '').not.toBe('hijack');
    const csv = await as('agency').get('/api/v1/leads/export');
    expect(csv.status).toBe(200);
    expect(csv.text).toContain('javaAd');
    expect(csv.text).not.toContain('inhouse');
    expect(csv.text).not.toContain('walkIn');
  });
  it('a lead they add stays visible to them; a number that already exists elsewhere is refused without details', async () => {
    const r = await as('agency').post('/api/v1/leads', { name: 'agencyAdded', phone: '9123456789', source: 'other' });
    expect(r.status).toBe(201);
    const list = await as('agency').get('/api/v1/leads?limit=100');
    expect(names(list.body.data.leads)).toContain('agencyAdded');
    const dup = await as('agency').post('/api/v1/leads', { name: 'copy', phone: lead.inhouse.phone, source: 'other' });
    expect(dup.status).toBe(409);
    expect(dup.body.data).toBeUndefined();
  });
  it('the database filter covers linked collections and aggregates for the whole request', async () => {
    await FollowUpReminder.create([
      { tenantId: T._id, leadId: lead.javaAd._id, assignedTo: usr.bdm._id, dueAt: new Date(), scheduledAt: new Date(), type: 'call', status: 'pending', createdBy: usr.admin._id },
      { tenantId: T._id, leadId: lead.inhouse._id, assignedTo: usr.bdm._id, dueAt: new Date(), scheduledAt: new Date(), type: 'call', status: 'pending', createdBy: usr.admin._id },
    ].map((x) => ({ ...x })) as any).catch(() => undefined);
    await WhatsAppThread.create([{ tenantId: T._id, phone: wa(lead.javaAd) }, { tenantId: T._id, phone: wa(lead.inhouse) }] as any);
    await WhatsAppChatMessage.create([
      { tenantId: T._id, phone: wa(lead.javaAd), direction: 'in', text: 'hi', waMessageId: 'a1' },
      { tenantId: T._id, phone: wa(lead.inhouse), direction: 'in', text: 'hi', waMessageId: 'a2' },
    ] as any).catch(() => undefined);
    const pick = { campaigns: [{ key: '111', name: 'Agency Java Dec' }], prefixes: [] };
    await runWithLeadScope({ tenantId, userId: String(usr.agency._id), pick }, async () => {
      expect(await Lead.countDocuments({ tenantId: T._id })).toBe(3); // 2 campaign leads + the one they added
      const agg = await Lead.aggregate([{ $match: { tenantId: T._id } }, { $group: { _id: null, n: { $sum: 1 } } }]);
      expect(agg[0].n).toBe(3);
      const fus: any[] = await FollowUpReminder.find({ tenantId: T._id }).lean();
      expect(fus.every((f) => String(f.leadId) === String(lead.javaAd._id))).toBe(true);
      const threads: any[] = await WhatsAppThread.find({ tenantId: T._id }).lean();
      expect(threads.map((t) => t.phone)).toEqual([wa(lead.javaAd)]);
      const msgs: any[] = await WhatsAppChatMessage.find({ tenantId: T._id }).lean();
      expect(msgs.every((m) => m.phone === wa(lead.javaAd))).toBe(true);
      // System work inside the same request sees everything.
      expect(await runUnscoped(() => Lead.countDocuments({ tenantId: T._id }))).toBe(7);
      // An update aimed at another lead does nothing.
      const u = await Lead.updateOne({ _id: lead.inhouse._id }, { $set: { notes: 'x' } });
      expect(u.matchedCount).toBe(0);
    });
    // Outside the request, nothing is filtered.
    expect(await Lead.countDocuments({ tenantId: T._id })).toBe(7);
  });
  it('they cannot change lead access, nor touch the WhatsApp connection', async () => {
    const r = await as('agency').put(`/api/v1/roles/${agencyRole._id}`, { leadAccess: { mode: 'all' } });
    expect(r.status).toBe(403); // no manage_roles, and limited anyway
    // They may read WHICH account is connected (the templates page needs it to open; no token
    // comes back), but not change or test it. Bug 2026-12-19: reading was blocked too, so the
    // page never showed "New Template" and they could not submit one.
    const conn = await as('agency').get('/api/v1/whatsapp-templates/connection');
    expect(conn.status).toBe(200);
    expect(Object.keys(conn.body.data).sort()).toEqual(['source', 'wabaId']);
    expect((await as('agency').put('/api/v1/whatsapp-templates/connection', { wabaId: '123' })).status).toBe(403);
    expect((await as('agency').post('/api/v1/whatsapp-templates/connection/test', {})).status).toBe(403);
    expect((await as('agency').get('/api/v1/whatsapp-templates/batches')).status).toBe(403);
    expect((await as('admin').get('/api/v1/whatsapp-templates/batches')).status).not.toBe(403);
  });
  it('workflows: they see all, change only their own, which are limited to their leads', async () => {
    const inst = await Workflow.create({ tenantId: T._id, name: 'Welcome', status: 'draft', trigger: { type: 'lead_created', config: {} }, steps: [], createdBy: usr.admin._id } as any);
    const list = await as('agency').get('/api/v1/workflows');
    expect(list.status).toBe(200);
    expect(list.body.data.map((w: any) => w.name)).toContain('Welcome');
    expect((await as('agency').put(`/api/v1/workflows/${inst._id}`, { name: 'Mine now', trigger: { type: 'lead_created' }, steps: [] })).status).toBe(403);
    expect((await as('agency').post(`/api/v1/workflows/${inst._id}/status`, { status: 'paused' })).status).toBe(403);
    const made = await as('agency').post('/api/v1/workflows', { name: 'Agency nurture', trigger: { type: 'lead_created' }, steps: [] });
    expect(made.status).toBe(201);
    const w: any = await Workflow.findById(made.body.data._id).lean();
    expect(String(w.campaignLimit.by)).toBe(String(usr.agency._id));
    expect(w.campaignLimit.prefixes).toEqual(['CB-Agency-']);
    expect((await as('agency').put(`/api/v1/workflows/${w._id}`, { name: 'Agency nurture 2', trigger: { type: 'lead_created' }, steps: [] })).status).toBe(200);
    expect((await as('agency').put('/api/v1/workflows/settings', { sendWindow: 'any' })).status).toBe(403);
    // The admin can still edit the agency's workflow, and it stays limited.
    expect((await as('admin').put(`/api/v1/workflows/${w._id}`, { name: 'Agency nurture 3', trigger: { type: 'lead_created' }, steps: [] })).status).toBe(200);
    expect(((await Workflow.findById(w._id).lean()) as any).campaignLimit.by).toBeTruthy();
  });
  it('switching the role back to default restores the old rule (Full Lead Management → all)', async () => {
    await as('admin').put(`/api/v1/roles/${agencyRole._id}`, { leadAccess: { mode: 'default' } });
    forgetRoleAccess();
    const r = await as('agency').get('/api/v1/leads?limit=100');
    expect(r.body.data.scope).toBe('ALL');
    expect(r.body.data.leads.length).toBe(7);
  });
});
