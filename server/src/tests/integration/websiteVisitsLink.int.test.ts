/**
 * Website visitor tracking, Phase 2 — visits ↔ leads (spec "Website Visitor Tracking — LMS Spec",
 * "Linking visits to leads"). Real routes, real database. Covers the acceptance items:
 * a lead sent with visitorId shows all earlier visits; a lead without it works exactly as today;
 * deleting a visitor removes all their sessions and events — plus the five linking rules, the
 * lead-page panel (summary, top interest, hot badge), the audit log, scope, and the delete APIs.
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
import AuditLog from '../../models/AuditLog';
import { WebVisitor, WebSession, WebEvent } from '../../models/WebTracking';
import publicLeadRoutes from '../../routes/publicLeadRoutes';
import { __resetRateLimits } from '../../middleware/rateLimit';
import { getLeadWebsiteVisits, deleteLeadWebsiteVisits, deleteWebsiteVisitorById } from '../../controllers/websiteVisitsController';
import { sourceLabel, moveVisitorsToLead, deleteLeadVisitorData, visitsForLead } from '../../services/websiteTracking/link';

const KEY = 'live-key-0123456789abcdef';
const TEST = 'test-key-0123456789abcdef';
const SLUG = 'codebegun';

let tenantId: any; let adminId: any; let ownId: any;
let asUser: any = null;

const app = express();
app.use(express.json({ limit: '10mb', verify: (req, _res, buf) => { (req as any).rawBody = buf; } }));
app.use('/api/v1/public', publicLeadRoutes);
// Staff routes with a stand-in for auth + tenant middleware (the controllers do the scope check).
const staff = express.Router();
staff.use((req: any, _res, next) => { req.user = asUser; req.tenantId = String(tenantId); next(); });
staff.delete('/website-visitors/:visitorId', deleteWebsiteVisitorById as any);
staff.get('/:leadId/website-visits', getLeadWebsiteVisits as any);
staff.delete('/:leadId/website-visits', deleteLeadWebsiteVisits as any);
app.use('/api/v1/leads', staff);

let n = 0;
const id = (p: string) => `${p}_${Date.now().toString(36)}_${++n}`;
const DAY = 86_400_000;
const at = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
const ev = (type: string, path: string, ts: string, props: Record<string, any> = {}) => ({ eventId: id('e'), type, ts, path, props });
const send = (visitorId: string, sessionId: string, events: any[], key = KEY) =>
  request(app).post(`/api/v1/public/${SLUG}/website-events`).set('X-Tracking-Key', key).send({
    visitorId, sessionId, consent: { analytics: true, version: '2026-12' },
    device: { type: 'mobile', os: 'Android', browser: 'Chrome' }, geo: { country: 'IN', city: 'Hyderabad' }, events,
  });
const enquire = (body: Record<string, any>) => request(app).post(`/api/v1/public/${SLUG}/website-lead`).send(body);

/** One visit: landing, a page or two, time on each, clicks. */
async function visit(visitorId: string, msAgo: number, o: { utm?: Record<string, string>; referrer?: string; pages: [string, string, number][]; clicks?: string[]; key?: string }) {
  const sessionId = id('s');
  const ts = (k: number) => at(msAgo - k * 1000);
  const events: any[] = [ev('session_start', o.pages[0][0], ts(0), { ...(o.utm || {}), referrer: o.referrer || '' })];
  o.pages.forEach(([path, title, secs], i) => {
    events.push(ev('page_view', path, ts(i * 10 + 1), { title }));
    events.push(ev('page_leave', path, ts(i * 10 + 5), { activeSeconds: secs }));
  });
  (o.clicks || []).forEach((label, i) => events.push(ev('click', o.pages[0][0], ts(i + 2), { label, x: 10, y: 20 })));
  const r = await send(visitorId, sessionId, events, o.key);
  expect(r.status).toBe(202);
  return sessionId;
}

beforeAll(async () => {
  await startMongo();
  await Promise.all([WebEvent.init(), WebSession.init(), WebVisitor.init()]);
  const t: any = await Tenant.create({ name: 'CodeBegun', slug: SLUG, domain: 'codebegun.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = t._id;
  await LeadStage.create({ tenantId, name: 'New', isDefault: true, order: 1 } as any).catch(() => undefined);
  adminId = new mongoose.Types.ObjectId(); ownId = new mongoose.Types.ObjectId();
  await User.collection.insertMany([
    { _id: adminId, tenantId, email: 'admin@x.test', role: 'admin', leadDataScope: 'ALL', isActive: true },
    { _id: ownId, tenantId, email: 'caller@x.test', role: 'telecaller', leadDataScope: 'OWN', isActive: true },
  ] as any);
  process.env.WEBSITE_TRACKING_KEY = KEY;
  process.env.WEBSITE_TRACKING_TEST_KEY = TEST;
});
afterAll(stopMongo);
beforeEach(() => { __resetRateLimits(); asUser = { id: String(adminId), email: 'admin@x.test', role: 'admin', tenantId: String(tenantId) }; });

describe('website-lead with visitorId (the five rules)', () => {
  it('rules 1–2: the lead gets the visitorId; earlier visits show at once and lose their expiry', async () => {
    const v = id('v');
    await visit(v, 8 * DAY, { utm: { utm_source: 'instagram', utm_medium: 'paid_social', utm_campaign: 'Dec-Java' }, pages: [['/courses/java-full-stack', 'Java Full Stack', 120]] });
    await visit(v, 3 * DAY, { referrer: 'https://www.google.com/', pages: [['/courses/java-full-stack/fees', 'Java fees', 60]] });
    const enquirySession = await visit(v, 60_000, { pages: [['/courses/java-full-stack/fees', 'Java fees', 40]], clicks: ['Enquire now'] });

    expect(await WebVisitor.countDocuments({ visitorId: v, expireAt: { $ne: null } })).toBe(1);
    const r = await enquire({ name: 'Ravi', phone: '9876500001', courseInterest: 'Java Full Stack', visitorId: v, sessionId: enquirySession });
    expect(r.status).toBe(201);

    const lead: any = await Lead.findOne({ name: 'Ravi' }).lean();
    expect(lead.visitorId).toBe(v);
    const visitor: any = await WebVisitor.findOne({ visitorId: v }).lean();
    expect(String(visitor.leadId)).toBe(String(lead._id));
    // Kept as long as the lead: no expiry on the visitor, its sessions or its events.
    expect(visitor.expireAt).toBeUndefined();
    expect(await WebSession.countDocuments({ visitorId: v, expireAt: { $ne: null } })).toBe(0);
    expect(await WebEvent.countDocuments({ visitorId: v, expireAt: { $ne: null } })).toBe(0);
    expect(await WebSession.countDocuments({ visitorId: v, leadId: lead._id })).toBe(3);
    expect((await WebSession.findOne({ sessionId: enquirySession }).lean() as any).converted).toBe(true);

    const p = await request(app).get(`/api/v1/leads/${lead._id}/website-visits`);
    expect(p.status).toBe(200);
    const d = p.body.data;
    expect(d.linked).toBe(true);
    expect(d.totalSessions).toBe(3);
    expect(d.sessions.map((s: any) => s.source)).toEqual(['Direct', 'Google', 'Instagram ad']); // newest first
    expect(d.sessions[2].campaign).toBe('Dec-Java');
    expect(d.sessions[0].clicks).toEqual(['Enquire now']);
    expect(d.summary).toBe('3 visits in 8 days · viewed Java fees 2 times · came from Instagram ad "Dec-Java"');
    expect(d.topInterest[0]).toMatchObject({ path: '/courses/java-full-stack', seconds: 120 });
    expect(d.topInterest[1]).toMatchObject({ path: '/courses/java-full-stack/fees', seconds: 100, views: 2 });
    expect(d.hot).toBe(false); // nothing after the enquiry yet
  });

  it('rule 3: later visits by the same visitorId land on the lead, without expiry; a return in 24 h is hot', async () => {
    const lead: any = await Lead.findOne({ name: 'Ravi' }).lean();
    await visit(lead.visitorId, -30_000, { pages: [['/courses/java-full-stack/fees', 'Java fees', 25]] });
    const s: any = await WebSession.findOne({ visitorId: lead.visitorId }).sort({ startedAt: -1 }).lean();
    expect(String(s.leadId)).toBe(String(lead._id));
    expect(s.expireAt).toBeFalsy();
    expect(await WebEvent.countDocuments({ sessionId: s.sessionId, expireAt: { $ne: null } })).toBe(0);
    const d = (await request(app).get(`/api/v1/leads/${lead._id}/website-visits`)).body.data;
    expect(d.totalSessions).toBe(4);
    expect(d.hot).toBe(true);
  });

  it('rule 4: the same phone from another device links the new visitor to the same lead', async () => {
    const lead: any = await Lead.findOne({ name: 'Ravi' }).lean();
    const laptop = id('v');
    await visit(laptop, 2 * DAY, { referrer: 'https://www.youtube.com/', pages: [['/courses/data-science', 'Data Science', 90]] });
    const r = await enquire({ name: 'Ravi', phone: '+91 98765 00001', visitorId: laptop });
    expect(r.status).toBe(200);
    expect(r.body.isExisting).toBe(true);
    expect(await Lead.countDocuments({ name: 'Ravi' })).toBe(1);
    expect(await WebVisitor.countDocuments({ leadId: lead._id })).toBe(2);
    const d = (await request(app).get(`/api/v1/leads/${lead._id}/website-visits`)).body.data;
    expect(d.visitors).toBe(2);
    expect(d.totalSessions).toBe(5);
    expect(d.sessions.some((s: any) => s.source === 'YouTube')).toBe(true);
  });

  it('rule 5: an unseen visitorId still saves the lead, and its events arriving later link to it', async () => {
    const v = id('v');
    const r = await enquire({ name: 'Sita', phone: '9876500002', visitorId: v });
    expect(r.status).toBe(201);
    const lead: any = await Lead.findOne({ name: 'Sita' }).lean();
    expect(lead.visitorId).toBe(v);
    await visit(v, 5 * 60_000, { pages: [['/courses/python-full-stack', 'Python Full Stack', 50]] });
    const s: any = await WebSession.findOne({ visitorId: v }).lean();
    expect(String(s.leadId)).toBe(String(lead._id));
    expect(s.expireAt).toBeFalsy();
    expect((await WebVisitor.findOne({ visitorId: v }).lean() as any).sessionCount).toBe(1);
    const d = (await request(app).get(`/api/v1/leads/${lead._id}/website-visits`)).body.data;
    expect(d.totalSessions).toBe(1);
  });

  it('a lead without visitorId works exactly as today; a malformed one is ignored', async () => {
    const before = await WebVisitor.countDocuments();
    expect((await enquire({ name: 'Plain', phone: '9876500003' })).status).toBe(201);
    expect((await enquire({ name: 'Odd', phone: '9876500004', visitorId: 'x'.repeat(65) })).status).toBe(201);
    expect((await enquire({ name: 'Odd2', phone: '9876500005', visitorId: { $ne: null } })).status).toBe(201);
    expect(await WebVisitor.countDocuments()).toBe(before);
    for (const name of ['Plain', 'Odd', 'Odd2']) {
      const lead: any = await Lead.findOne({ name }).lean();
      expect(lead.visitorId).toBeUndefined();
      const d = (await request(app).get(`/api/v1/leads/${lead._id}/website-visits`)).body.data;
      expect(d).toMatchObject({ linked: false, sessions: [], totalSessions: 0 });
    }
  });
});

describe('the lead page panel: access and audit', () => {
  it('each view is written to the audit log', async () => {
    const lead: any = await Lead.findOne({ name: 'Ravi' }).lean();
    const before = await AuditLog.countDocuments({ targetId: lead._id, action: 'VIEW' });
    await request(app).get(`/api/v1/leads/${lead._id}/website-visits`);
    const log: any = await AuditLog.findOne({ targetId: lead._id, action: 'VIEW' }).sort({ createdAt: -1 }).lean();
    expect(await AuditLog.countDocuments({ targetId: lead._id, action: 'VIEW' })).toBe(before + 1);
    expect(String(log.userId)).toBe(String(adminId));
    expect(log.targetType).toBe('LeadWebsiteVisits');
  });

  it('a counsellor sees only leads in their scope', async () => {
    const lead: any = await Lead.findOne({ name: 'Ravi' }).lean();
    asUser = { id: String(ownId), email: 'caller@x.test', role: 'telecaller', tenantId: String(tenantId) };
    expect((await request(app).get(`/api/v1/leads/${lead._id}/website-visits`)).status).toBe(404);
    await Lead.updateOne({ _id: lead._id }, { $set: { assignedTo: ownId } });
    const r = await request(app).get(`/api/v1/leads/${lead._id}/website-visits`);
    expect(r.status).toBe(200);
    expect(r.body.data.totalSessions).toBe(5);
  });
});

describe('delete requests', () => {
  it('by visitorId (admin): the visitor, all their sessions and events go; the lead stays', async () => {
    const lead: any = await Lead.findOne({ name: 'Sita' }).lean();
    const r = await request(app).delete(`/api/v1/leads/website-visitors/${lead.visitorId}`);
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ visitors: 1, sessions: 1 });
    expect(r.body.data.events).toBeGreaterThan(0);
    expect(await WebEvent.countDocuments({ visitorId: lead.visitorId })).toBe(0);
    expect(await WebSession.countDocuments({ visitorId: lead.visitorId })).toBe(0);
    const after: any = await Lead.findById(lead._id).lean();
    expect(after).toBeTruthy();
    expect(after.visitorId).toBeUndefined();
    expect(await AuditLog.countDocuments({ action: 'DELETE', targetType: 'LeadWebsiteVisits' })).toBe(1);
  });

  it('by lead: every device linked to it goes', async () => {
    const lead: any = await Lead.findOne({ name: 'Ravi' }).lean();
    const ids = (await WebVisitor.find({ leadId: lead._id }).lean()).map((v: any) => v.visitorId);
    expect(ids.length).toBe(2);
    const r = await request(app).delete(`/api/v1/leads/${lead._id}/website-visits`);
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ visitors: 2, sessions: 5 });
    for (const m of [WebVisitor, WebSession, WebEvent] as any[]) expect(await m.countDocuments({ visitorId: { $in: ids } })).toBe(0);
    const d = (await request(app).get(`/api/v1/leads/${lead._id}/website-visits`)).body.data;
    expect(d.linked).toBe(false);
  });

  it('from the website relay: the key is needed, a browser is refused, the test key only deletes test data', async () => {
    const real = id('v'); const test = id('v');
    await visit(real, 60_000, { pages: [['/', 'Home', 5]] });
    await visit(test, 60_000, { pages: [['/', 'Home', 5]], key: TEST });
    const del = (v: string, key: string | null, origin?: string) => {
      let r = request(app).delete(`/api/v1/public/${SLUG}/website-visitors/${v}`);
      if (key) r = r.set('X-Tracking-Key', key);
      if (origin) r = r.set('Origin', origin);
      return r;
    };
    expect((await del(real, null)).status).toBe(401);
    expect((await del(real, KEY, 'https://codebegun.com')).status).toBe(403);
    expect((await del(real, TEST)).status).toBe(403);
    expect(await WebEvent.countDocuments({ visitorId: real })).toBeGreaterThan(0);
    const t = await del(test, TEST);
    expect(t.status).toBe(200);
    expect(t.body.deleted.visitors).toBe(1);
    const r = await del(real, KEY);
    expect(r.status).toBe(200);
    for (const m of [WebVisitor, WebSession, WebEvent] as any[]) expect(await m.countDocuments({ visitorId: { $in: [real, test] } })).toBe(0);
    expect((await del('bad id!', KEY)).status).toBe(400);
  });
});

describe('lead merge and lead delete', () => {
  it('merging duplicates moves their visitors to the lead that stays; deleting a lead deletes its visits', async () => {
    const a = id('v'); const b = id('v');
    await enquire({ name: 'Keep', phone: '9876500011', visitorId: a });
    await enquire({ name: 'Dup', phone: '9876500012', visitorId: b });
    await visit(b, 60_000, { pages: [['/courses/genai', 'GenAI', 30]] });
    const keep: any = await Lead.findOne({ name: 'Keep' }).lean();
    const dup: any = await Lead.findOne({ name: 'Dup' }).lean();
    await moveVisitorsToLead(tenantId, [dup._id], keep._id);
    const d = await visitsForLead(tenantId, keep._id);
    expect(d.visitors).toBe(2);
    expect(d.totalSessions).toBe(1);
    const gone = await deleteLeadVisitorData(tenantId, keep._id, keep.visitorId);
    expect(gone.visitors).toBe(2);
    expect(await WebEvent.countDocuments({ visitorId: b })).toBe(0);
  });
});

describe('sourceLabel', () => {
  it('names sources the way a counsellor reads them', () => {
    expect(sourceLabel({ utmSource: 'instagram', utmMedium: 'paid_social' })).toBe('Instagram ad');
    expect(sourceLabel({ utmSource: 'ig', utmMedium: 'cpc' })).toBe('Instagram ad');
    expect(sourceLabel({ utmSource: 'google', utmMedium: 'cpc' })).toBe('Google ad');
    expect(sourceLabel({ utmSource: 'newsletter', utmMedium: 'email' })).toBe('Newsletter');
    expect(sourceLabel({ gclid: 'abc' })).toBe('Google ad');
    expect(sourceLabel({ referrer: 'https://www.google.co.in/' })).toBe('Google');
    expect(sourceLabel({ referrer: 'https://l.instagram.com/' })).toBe('Instagram');
    expect(sourceLabel({ referrer: 'https://codebegun.com/about' })).toBe('Direct');
    expect(sourceLabel({})).toBe('Direct');
  });
});
