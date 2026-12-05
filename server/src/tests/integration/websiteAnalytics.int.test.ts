/**
 * Website visitor tracking, Phase 3 — the website dashboard and most popular clicks.
 * Events go in through the real website-events endpoint; the numbers are checked against a manual
 * count of what was sent (the spec's acceptance items: "Dashboard numbers for one test day match a
 * manual count of the events" and "Top-clicks list for a test day matches a manual count of click
 * events"). Also: test-key data never counts, the filters, funnel, live now, % change, leads after a
 * click, dead buttons, and that the roll-up can run twice.
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(180_000);

import Tenant from '../../models/Tenant';
import { WebVisitor, WebSession, WebEvent, WebClickDaily } from '../../models/WebTracking';
import publicLeadRoutes from '../../routes/publicLeadRoutes';
import { __resetRateLimits } from '../../middleware/rateLimit';
import { dashboard, liveNow, popularClicks, filterOptions } from '../../services/websiteTracking/reports';
import { rollupClicksForDay, rollupRecentClicks, elementOf } from '../../services/websiteTracking/rollup';
import { istDay } from '../../utils/istTime';
import { CRM_FEATURES } from '../../config/crmFeatures';
import { PERMISSION_MODULE } from '../../config/permissionModules';
import { ROLE_PERMISSIONS } from '../../middleware/roleGuard';

const KEY = 'live-key-0123456789abcdef';
const TEST = 'test-key-0123456789abcdef';
const app = express();
app.use(express.json({ limit: '10mb', verify: (req, _res, buf) => { (req as any).rawBody = buf; } }));
app.use('/api/v1/public', publicLeadRoutes);

const DAY = 86_400_000;
// The test day: 3 days ago (IST), from 10:00 IST. The previous day for "% change".
const D = istDay(new Date(Date.now() - 3 * DAY));
const P = istDay(new Date(Date.now() - 4 * DAY));
const at = (day: string, minute: number) => new Date(new Date(`${day}T10:00:00+05:30`).getTime() + minute * 60_000).toISOString();

let tenantId: any;
let n = 0;
const id = (p: string) => `${p}_${++n}`;
interface Visit { visitor: string; day?: string; minute: number; source?: Record<string, string>; device?: string; city?: string; steps: [string, string, Record<string, any>?][]; key?: string }
async function visit(v: Visit) {
  const day = v.day || D; const sessionId = id('s');
  const events = v.steps.map(([type, path, props], i) => ({ eventId: id('e'), type, path, ts: at(day, v.minute + i), props: props || {} }));
  if (v.source) events.unshift({ eventId: id('e'), type: 'session_start', path: v.steps[0][1], ts: at(day, v.minute), props: v.source });
  const r = await request(app).post('/api/v1/public/codebegun/website-events').set('X-Tracking-Key', v.key || KEY).send({
    visitorId: v.visitor, sessionId, consent: { analytics: true, version: '2026-12' },
    device: { type: v.device || 'mobile', os: 'Android', browser: 'Chrome' }, geo: { country: 'IN', city: v.city || 'Hyderabad' }, events,
  });
  expect(r.status).toBe(202);
  return sessionId;
}

const JAVA = '/courses/java-full-stack';
const pv = (path: string, title = ''): [string, string, any] => ['page_view', path, { title }];
const leave = (path: string, s: number): [string, string, any] => ['page_leave', path, { activeSeconds: s }];
const click = (path: string, label: string, elementId?: string): [string, string, any] => ['click', path, { label, ...(elementId ? { elementId } : {}), x: 10, y: 10 }];

beforeAll(async () => {
  await startMongo();
  await Promise.all([WebEvent.init(), WebSession.init(), WebVisitor.init(), WebClickDaily.init()]);
  const t: any = await Tenant.create({ name: 'CodeBegun', slug: 'codebegun', domain: 'codebegun.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = t._id;
  process.env.WEBSITE_TRACKING_KEY = KEY;
  process.env.WEBSITE_TRACKING_TEST_KEY = TEST;
  __resetRateLimits();

  // ── The test day D: 4 visitors, 5 sessions. ──
  // A: Instagram ad, mobile, Hyderabad — home → Java → enquiry form sent (clicked "Enquire now" first).
  await visit({ visitor: 'vA', minute: 0, source: { utm_source: 'instagram', utm_medium: 'paid_social', utm_campaign: 'Dec-Java' }, steps: [
    pv('/', 'Home'), leave('/', 20), pv(JAVA, 'Java'), click(JAVA, 'Enquire now', 'enquire-btn'), ['form_start', JAVA], ['form_submit', JAVA, { formId: 'enq' }], leave(JAVA, 100),
  ] });
  // A again, later: Java fees, a WhatsApp click — no enquiry this time.
  await visit({ visitor: 'vA', minute: 60, steps: [pv('/courses/java-full-stack/fees', 'Java fees'), ['whatsapp_click', '/courses/java-full-stack/fees', { section: 'hero' }], leave('/courses/java-full-stack/fees', 40)] });
  // B: Google, desktop, Bengaluru — Java, clicks Enquire now, starts the form, leaves.
  await visit({ visitor: 'vB', minute: 5, device: 'desktop', city: 'Bengaluru', source: { referrer: 'https://www.google.com/' }, steps: [
    pv(JAVA, 'Java'), click(JAVA, 'Enquire now', 'enquire-btn'), click(JAVA, 'Syllabus'), ['form_start', JAVA], leave(JAVA, 60),
  ] });
  // C: direct, mobile, Hyderabad — home only, clicks "Syllabus" on home.
  await visit({ visitor: 'vC', minute: 10, source: { referrer: '' }, steps: [pv('/', 'Home'), click('/', 'Courses'), leave('/', 15)] });
  // D: Instagram ad, mobile, Hyderabad — Data Science, enquiry sent without a click.
  await visit({ visitor: 'vD', minute: 20, source: { utm_source: 'instagram', utm_medium: 'paid_social', utm_campaign: 'Dec-DS' }, steps: [
    pv('/courses/data-science', 'DS'), ['form_start', '/courses/data-science'], ['form_submit', '/courses/data-science'], leave('/courses/data-science', 80),
  ] });
  // Test key on the same day: must never count.
  await visit({ visitor: 'vTest', minute: 30, key: TEST, source: { utm_source: 'instagram' }, steps: [pv(JAVA), click(JAVA, 'Enquire now', 'enquire-btn'), ['form_submit', JAVA]] });
  // The previous day P: "Enquire now" clicked twice (for % change); "Old banner" clicked (for dead buttons it is too recent).
  await visit({ visitor: 'vE', day: P, minute: 0, source: { referrer: '' }, steps: [pv(JAVA), click(JAVA, 'Enquire now', 'enquire-btn'), click(JAVA, 'Enquire now', 'enquire-btn')] });
  await rollupClicksForDay(tenantId, D);
  await rollupClicksForDay(tenantId, P);
  // A button clicked 60 days ago and never since: a dead button (written straight to the roll-up).
  await WebClickDaily.create({ tenantId, day: istDay(new Date(Date.now() - 60 * DAY)), path: '/old', element: 'id:old-banner', kind: 'click', label: 'Old banner', clicks: 7, uniqueVisitors: 5, leadsAfter: 0 } as any);
});
afterAll(stopMongo);

describe('dashboard: one test day matches a manual count', () => {
  it('totals and the day row', async () => {
    const d = await dashboard(tenantId, { from: D, to: D });
    // visitors A B C D = 4; sessions 5; page views 1+1 (A) + 1 (A2) + 1 (B) + 1 (C) + 1 (D) = 6; enquiries A, D = 2.
    expect(d.totals).toMatchObject({ visitors: 4, sessions: 5, pageViews: 6, enquiries: 2, conversion: 50 });
    expect(d.series).toEqual([expect.objectContaining({ day: D, visitors: 4, sessions: 5, pageViews: 6, enquiries: 2, conversion: 50 })]);
    expect(d.totals.pageViews).toBe(await WebEvent.countDocuments({ type: 'page_view', test: { $ne: true }, ts: { $gte: new Date(`${D}T00:00:00+05:30`), $lte: new Date(`${D}T23:59:59.999+05:30`) } }));
  });

  it('top pages: views, average active time, exits, forms started', async () => {
    const d = await dashboard(tenantId, { from: D, to: D });
    const java = d.topPages.find((p) => p.path === JAVA)!;
    expect(java).toMatchObject({ views: 2, avgActiveSeconds: 80, exits: 2, formStarts: 2 }); // (100+60)/2; A and B ended there
    expect(d.topPages.find((p) => p.path === '/')).toMatchObject({ views: 2, avgActiveSeconds: 18, exits: 1, formStarts: 0 });
  });

  it('sources, cities, devices', async () => {
    const d = await dashboard(tenantId, { from: D, to: D });
    const insta = d.sources.filter((s) => s.source === 'Instagram ad');
    expect(insta.map((s) => s.campaign).sort()).toEqual(['Dec-DS', 'Dec-Java']);
    expect(insta.reduce((n, s) => n + s.enquiries, 0)).toBe(2);
    expect(d.sources.find((s) => s.source === 'Google')).toMatchObject({ visitors: 1, enquiries: 0 });
    expect(d.cities.find((c) => c.city === 'Hyderabad')).toMatchObject({ visitors: 3, enquiries: 2 });
    expect(d.cities.find((c) => c.city === 'Bengaluru')).toMatchObject({ visitors: 1, enquiries: 0 });
    expect(d.devices.find((x) => x.device === 'mobile')).toMatchObject({ visitors: 3, sessions: 4, share: 80 }); // share of sessions
  });

  it('the funnel: landed → viewed a course → started the form → sent it', async () => {
    const d = await dashboard(tenantId, { from: D, to: D });
    expect(d.funnel.map((s) => s.sessions)).toEqual([5, 4, 3, 2]);
    expect(d.funnel.map((s) => s.dropOff)).toEqual([0, 20, 25, 33.3]);
  });

  it('filters by source, device and city', async () => {
    const insta = await dashboard(tenantId, { from: D, to: D, source: 'Instagram ad' });
    expect(insta.totals).toMatchObject({ visitors: 2, sessions: 2, enquiries: 2 });
    expect(insta.topPages.map((p) => p.path).sort()).toEqual(['/', '/courses/data-science', JAVA]);
    const desk = await dashboard(tenantId, { from: D, to: D, device: 'desktop' });
    expect(desk.totals).toMatchObject({ visitors: 1, sessions: 1, enquiries: 0 });
    const blr = await dashboard(tenantId, { from: D, to: D, city: 'Bengaluru' });
    expect(blr.funnel.map((s) => s.sessions)).toEqual([1, 1, 1, 0]);
    const f = await filterOptions(tenantId);
    expect(f.sources).toEqual(expect.arrayContaining(['Direct', 'Google', 'Instagram ad']));
    expect(f.cities).toEqual(['Bengaluru', 'Hyderabad']);
  });

  it('a range fills quiet days with zeros and is clipped at 92 days', async () => {
    const d = await dashboard(tenantId, { from: P, to: D });
    expect(d.series.map((s) => s.day)[0]).toBe(P);
    expect(d.series).toHaveLength(2);
    const long = await dashboard(tenantId, { from: '2020-01-01', to: D });
    expect(long.range.clipped).toBe(true);
    expect(long.series).toHaveLength(92);
  });
});

describe('popular clicks: one test day matches a manual count', () => {
  it('top clicks: clicks, unique visitors, enquiries after, % change vs the day before', async () => {
    const c = await popularClicks(tenantId, { from: D, to: D });
    // Manual count on D (test key excluded): Enquire now ×2 (A, B), Syllabus ×1 (B), Courses ×1 (C), WhatsApp ×1 (A).
    expect(c.totalClicks).toBe(5);
    expect(c.totalClicks).toBe(await WebEvent.countDocuments({ type: { $in: ['click', 'whatsapp_click', 'call_click', 'download'] }, test: { $ne: true }, ts: { $gte: new Date(`${D}T00:00:00+05:30`), $lte: new Date(`${D}T23:59:59.999+05:30`) } }));
    expect(c.top[0]).toMatchObject({ path: JAVA, label: 'Enquire now', clicks: 2, uniqueVisitors: 2, leadsAfter: 1, enquiryRate: 50, previousClicks: 2, change: 0 });
    expect(c.top.find((x) => x.kind === 'whatsapp_click')).toMatchObject({ label: 'WhatsApp (hero)', clicks: 1, change: null });
    expect(c.range.previous).toEqual({ from: P, to: P });
  });

  it('per page, and the page picker', async () => {
    const c = await popularClicks(tenantId, { from: D, to: D, path: JAVA });
    expect(c.page).toBe(JAVA);
    expect(c.pageButtons.map((b) => [b.label, b.clicks])).toEqual([['Enquire now', 2], ['Syllabus', 1]]);
    expect(c.pages[0]).toEqual({ path: JAVA, clicks: 3 });
  });

  it('dead buttons: clicked before, not once in the last 30 days', async () => {
    const c = await popularClicks(tenantId, { from: D, to: D });
    expect(c.dead).toEqual([expect.objectContaining({ path: '/old', label: 'Old banner', clicksBefore: 7 })]);
  });

  it('clicks that lead to enquiries need at least 5 clicks', async () => {
    const c = await popularClicks(tenantId, { from: D, to: D });
    expect(c.leadingToEnquiries).toEqual([]);
    await WebClickDaily.create({ tenantId, day: D, path: '/fees', element: 'id:pay', kind: 'click', label: 'Pay fees', clicks: 10, uniqueVisitors: 9, leadsAfter: 4 } as any);
    const c2 = await popularClicks(tenantId, { from: D, to: D });
    expect(c2.leadingToEnquiries[0]).toMatchObject({ label: 'Pay fees', enquiryRate: 40 });
    await WebClickDaily.deleteOne({ element: 'id:pay' });
  });

  it('the roll-up can run again (and on today + yesterday) without double counting', async () => {
    const before = await WebClickDaily.countDocuments({ day: D });
    await rollupClicksForDay(tenantId, D);
    await rollupRecentClicks();
    expect(await WebClickDaily.countDocuments({ day: D })).toBe(before);
    expect((await popularClicks(tenantId, { from: D, to: D })).totalClicks).toBe(5);
  });

  it("the dashboard's home widget shows today's top 5", async () => {
    // Stamped 10:00 IST today (accepted even before then: up to a day ahead is allowed).
    await visit({ visitor: 'vNow', day: istDay(), minute: 0, steps: [pv('/'), click('/', 'Apply'), click('/', 'Apply')] });
    await rollupRecentClicks();
    const d = await dashboard(tenantId, { from: D, to: D });
    expect(d.topClicksToday).toEqual([expect.objectContaining({ path: '/', label: 'Apply', clicks: 2, uniqueVisitors: 1 })]);
  });

  it('elementOf: id, else text, else kind', () => {
    expect(elementOf('click', { elementId: 'x', label: 'Go' })).toEqual({ element: 'id:x', label: 'Go' });
    expect(elementOf('click', { label: 'Go' })).toEqual({ element: 'text:go', label: 'Go' });
    expect(elementOf('call_click', {})).toEqual({ element: 'call_click', label: 'Call' });
    expect(elementOf('download', { file: '/b/java.pdf' })).toEqual({ element: 'download:java.pdf', label: 'Download: java.pdf' });
  });
});

describe('live now', () => {
  it('visitors active in the last 5 minutes and their current page; test data hidden', async () => {
    const now = new Date();
    await WebSession.create([
      { tenantId, sessionId: 'live1', visitorId: 'vLive1', startedAt: new Date(now.getTime() - 120_000), endedAt: new Date(now.getTime() - 30_000), exitPage: JAVA, source: 'Google', deviceType: 'mobile', city: 'Hyderabad' },
      { tenantId, sessionId: 'live2', visitorId: 'vLive2', startedAt: new Date(now.getTime() - 600_000), endedAt: new Date(now.getTime() - 400_000), exitPage: '/' },
      { tenantId, sessionId: 'live3', visitorId: 'vLive3', startedAt: now, endedAt: now, exitPage: '/', test: true },
    ] as any);
    const l = await liveNow(tenantId, now);
    expect(l.count).toBe(1);
    expect(l.visitors[0]).toMatchObject({ page: JAVA, source: 'Google' });
    expect(l.visitors[0].visitor).toBe('…vLive1'); // only the end of the id
    expect(l.pages).toEqual([{ path: JAVA, visitors: 1 }]);
  });
});

describe('access', () => {
  it('a CRM switch and a permission, given to institute admins by default', () => {
    expect(CRM_FEATURES.find((f) => f.key === 'crmWebsiteAnalytics')).toMatchObject({ paths: ['/website-analytics'], gate: ['/website-analytics'] });
    expect(PERMISSION_MODULE.view_website_analytics).toBe('crmWebsiteAnalytics');
    expect(ROLE_PERMISSIONS.TENANT_ADMIN).toContain('view_website_analytics');
    expect(ROLE_PERMISSIONS.STAFF).not.toContain('view_website_analytics');
  });
});
