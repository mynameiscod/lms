/**
 * Website visitor tracking, Phase 4 — performance, alerts and the click heatmap.
 * Events go in through the real website-events endpoint. Covers the spec's acceptance items:
 * "Performance p75 values match a manual calculation from raw web_vitals events", "An LCP over 4 s
 * on a test page raises an alert", "Heatmap dots for a test page appear where the test clicks were
 * made" — plus the hourly roll-up, the site score, device / network split, JS errors, the 3× error
 * jump, one alert per day, test-key alerts (in-app only), and the screenshot store.
 */
const sentMail: string[] = [];
jest.mock('../../services/emailService', () => ({
  EmailService: jest.fn().mockImplementation(() => ({ sendGenericEmail: jest.fn(async (to: string) => { sentMail.push(to); return true; }) })),
}));

import express from 'express';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(180_000);

import Tenant from '../../models/Tenant';
import User from '../../models/User';
import Notification from '../../models/Notification';
import { WebVisitor, WebSession, WebEvent, WebPerfDaily, WebPerfAlert, WebHeatmapShot } from '../../models/WebTracking';
import publicLeadRoutes from '../../routes/publicLeadRoutes';
import { __resetRateLimits } from '../../middleware/rateLimit';
import { p75, rating, isGoodView, rollupPerfForDay, performanceReport, checkPerfAlerts } from '../../services/websiteTracking/performance';
import { heatmapPoints, heatmapPages, saveShot, shotFile, deleteShot, SHOT_DIR } from '../../services/websiteTracking/heatmap';
import { istDay } from '../../utils/istTime';
import { PERMISSION_MODULE } from '../../config/permissionModules';
import { ROLE_PERMISSIONS } from '../../middleware/roleGuard';

const KEY = 'live-key-0123456789abcdef';
const TEST = 'test-key-0123456789abcdef';
const app = express();
app.use(express.json({ limit: '10mb', verify: (req, _res, buf) => { (req as any).rawBody = buf; } }));
app.use('/api/v1/public', publicLeadRoutes);

const DAY = 86_400_000;
const D = istDay(new Date(Date.now() - 3 * DAY));
const at = (day: string, minute: number) => new Date(new Date(`${day}T10:00:00+05:30`).getTime() + minute * 60_000).toISOString();
let tenantId: any; let adminId: any;
let n = 0;
const id = (p: string) => `${p}_${++n}`;

async function send(events: { type: string; path: string; props?: any; ts?: string }[], o: { device?: string; key?: string; day?: string } = {}) {
  __resetRateLimits();
  const r = await request(app).post('/api/v1/public/codebegun/website-events').set('X-Tracking-Key', o.key || KEY).send({
    visitorId: id('v'), sessionId: id('s'), consent: { analytics: true, version: '2026-12' },
    device: { type: o.device || 'mobile', os: 'Android', browser: 'Chrome' }, geo: { country: 'IN', city: 'Hyderabad' },
    events: events.map((e, i) => ({ eventId: id('e'), type: e.type, path: e.path, ts: e.ts || at(o.day || D, i), props: e.props || {} })),
  });
  expect(r.status).toBe(202);
}
const vit = (path: string, props: Record<string, any>, ts?: string) => ({ type: 'web_vitals', path, props, ts });

// The test day's web_vitals, by hand: [device, path, lcp, inp, cls, fcp, ttfb, loadMs, connection]
const VITALS: [string, string, number, number | null, number, number, number, number, string][] = [
  ['mobile', '/', 1200, 80, 0.02, 900, 300, 2000, '4g'],
  ['mobile', '/', 2100, 150, 0.05, 1100, 500, 2600, '4g'],
  ['mobile', '/', 2600, 260, 0.08, 1500, 700, 3400, '3g'],
  ['mobile', '/courses/java', 3900, null, 0.3, 2500, 900, 5200, '3g'],
  ['mobile', '/courses/java', 5200, 600, 0.12, 3200, 1900, 7000, '3g'],
  ['desktop', '/', 900, 40, 0.01, 600, 200, 1500, 'wifi'],
  ['desktop', '/courses/java', 1800, 120, 0.04, 1000, 400, 2200, 'wifi'],
];
const manualP75 = (vals: number[]) => { const v = [...vals].sort((a, b) => a - b); return v[Math.ceil(0.75 * v.length) - 1]; };

beforeAll(async () => {
  await startMongo();
  await Promise.all([WebEvent.init(), WebSession.init(), WebVisitor.init(), WebPerfDaily.init(), WebPerfAlert.init(), WebHeatmapShot.init()]);
  const t: any = await Tenant.create({ name: 'CodeBegun', slug: 'codebegun', domain: 'codebegun.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = t._id;
  adminId = new mongoose.Types.ObjectId();
  await User.collection.insertMany([
    { _id: adminId, tenantId, email: 'admin@x.test', role: 'TENANT_ADMIN', isActive: true },
    { _id: new mongoose.Types.ObjectId(), tenantId, email: 'staff@x.test', role: 'STAFF', isActive: true },
  ] as any);
  process.env.WEBSITE_TRACKING_KEY = KEY;
  process.env.WEBSITE_TRACKING_TEST_KEY = TEST;

  for (const [device, p, lcp, inp, cls, fcp, ttfb, loadMs, connection] of VITALS) {
    await send([vit(p, { lcp, ...(inp == null ? {} : { inp }), cls, fcp, ttfb, loadMs, connection })], { device });
  }
  await send([{ type: 'js_error', path: '/courses/java', props: { message: 'x is undefined', source: '/app.js', line: 10 } }, { type: 'js_error', path: '/courses/java', props: { message: 'x is undefined', source: '/app.js', line: 10 } }, { type: 'js_error', path: '/', props: { message: 'fetch failed' } }]);
  // Test-key vitals the same day: never counted.
  await send([vit('/', { lcp: 9000, cls: 0.9 })], { key: TEST });
  await rollupPerfForDay(tenantId, D);
});
afterAll(async () => {
  fs.rmSync(path.join(SHOT_DIR, String(tenantId)), { recursive: true, force: true });
  await stopMongo();
});

describe('p75 and ratings', () => {
  it('nearest-rank 75th percentile, Google thresholds, good page view', () => {
    expect(p75([1, 2, 3, 4])).toBe(3);
    expect(p75([5])).toBe(5);
    expect(p75([])).toBeNull();
    expect(p75([10, 1, 7, 3, 9, 2, 8, 4])).toBe(8);
    expect(rating('lcp', 2500)).toBe('good');
    expect(rating('lcp', 4000)).toBe('needs-work');
    expect(rating('lcp', 4001)).toBe('poor');
    expect(rating('cls', 0.25)).toBe('needs-work');
    expect(isGoodView({ lcp: 2000, cls: 0.05 })).toBe(true); // INP not measured: not held against it
    expect(isGoodView({ lcp: 2000, inp: 300, cls: 0.05 })).toBe(false);
  });
});

describe('performance: p75 matches a manual calculation from the raw events', () => {
  it('the hourly roll-up: whole site, per page, per device', async () => {
    const all: any = await WebPerfDaily.findOne({ day: D, path: '*', deviceType: '*' }).lean();
    expect(all.samples).toBe(7);
    expect(all.lcpP75).toBe(manualP75(VITALS.map((v) => v[2])));
    expect(all.inpP75).toBe(manualP75(VITALS.map((v) => v[3]).filter((x) => x != null) as number[]));
    expect(all.clsP75).toBe(manualP75(VITALS.map((v) => v[4])));
    expect(all.loadP75).toBe(manualP75(VITALS.map((v) => v[7])));
    expect(all.jsErrors).toBe(3);
    // good = LCP ≤ 2.5 s, INP ≤ 200, CLS ≤ 0.1 → rows 1, 2, 6, 7 → 4 of 7.
    expect(all.goodPct).toBe(57.14);
    const mobile: any = await WebPerfDaily.findOne({ day: D, path: '*', deviceType: 'mobile' }).lean();
    expect(mobile.samples).toBe(5);
    expect(mobile.goodPct).toBe(40);
    const java: any = await WebPerfDaily.findOne({ day: D, path: '/courses/java', deviceType: '*' }).lean();
    expect(java.lcpP75).toBe(manualP75([3900, 5200, 1800]));
    expect(java.jsErrors).toBe(2);
  });

  it('the report: overall, slowest pages, device and network, errors, per-day series', async () => {
    const r = await performanceReport(tenantId, { from: D, to: D });
    expect(r.overall.samples).toBe(7);
    expect(r.overall.lcpP75).toBe(manualP75(VITALS.map((v) => v[2])));
    expect(r.overall.ttfbP75).toBe(manualP75(VITALS.map((v) => v[6])));
    expect(r.pages.map((p: any) => p.path)).toEqual(['/courses/java', '/']); // slowest first
    expect(r.pages[0]).toMatchObject({ samples: 3, lcpP75: 5200 });
    expect(r.devices.find((d: any) => d.device === 'desktop')).toMatchObject({ samples: 2, goodPct: 100 });
    expect(r.networks.find((x: any) => x.connection === '3g')).toMatchObject({ samples: 3, lcpP75: 5200 });
    expect(r.errors[0]).toMatchObject({ message: 'x is undefined', path: '/courses/java', count: 2, source: '/app.js', line: 10 });
    expect(r.series).toEqual([expect.objectContaining({ day: D, samples: 7, mobileGood: 40, desktopGood: 100 })]);
    const mob = await performanceReport(tenantId, { from: D, to: D, device: 'mobile', connection: '4g' });
    expect(mob.overall.samples).toBe(2);
    expect(mob.overall.lcpP75).toBe(2100);
  });

  it('test-key data never counts', async () => {
    const r = await performanceReport(tenantId, { from: D, to: D });
    expect(r.overall.samples).toBe(7);
    expect(r.overall.lcpP75).toBeLessThan(9000);
  });
});

describe('alerts', () => {
  it('a page with LCP over 4 s today raises one alert: in-app notice + email to performance viewers', async () => {
    const now = new Date();
    await send([vit('/slow', { lcp: 4800 }, now.toISOString()), vit('/slow', { lcp: 5100 }, now.toISOString()), vit('/slow', { lcp: 3000 }, now.toISOString())]);
    expect(await checkPerfAlerts(tenantId, now)).toBe(1);
    const a: any = await WebPerfAlert.findOne({ kind: 'slow_lcp', path: '/slow' }).lean();
    expect(a).toMatchObject({ test: false, value: 5100, samples: 3, notified: 1 });
    const notes = await Notification.find({ userId: adminId }).lean();
    expect(notes.map((x: any) => x.title)).toEqual(['Slow page on your website']);
    expect((notes[0] as any).link).toBe('/website-analytics?tab=performance');
    expect(sentMail).toEqual(['admin@x.test']); // the STAFF user has no performance permission
    // Again the same day: no second alert.
    expect(await checkPerfAlerts(tenantId, now)).toBe(0);
    expect(await Notification.countDocuments({ userId: adminId })).toBe(1);
  });

  it('fewer than 3 page views measured: no alert yet', async () => {
    const now = new Date();
    await send([vit('/rare', { lcp: 9000 }, now.toISOString())]);
    await checkPerfAlerts(tenantId, now);
    expect(await WebPerfAlert.countDocuments({ path: '/rare' })).toBe(0);
  });

  it('the website team can test alerts with the test key: marked test, in-app only', async () => {
    const now = new Date();
    sentMail.length = 0;
    await send([1, 2, 3].map(() => vit('/test-page', { lcp: 6000 }, now.toISOString())), { key: TEST });
    expect(await checkPerfAlerts(tenantId, now)).toBe(1);
    expect(await WebPerfAlert.findOne({ path: '/test-page' }).lean()).toMatchObject({ test: true, kind: 'slow_lcp' });
    expect(await Notification.countDocuments({ userId: adminId, title: '[Test] Slow page on your website' })).toBe(1);
    expect(sentMail).toEqual([]);
    // Real reports still ignore it.
    expect((await performanceReport(tenantId, {})).pages.some((p: any) => p.path === '/test-page')).toBe(false);
  });

  it('JS errors 3× yesterday (and at least 10) raise an alert', async () => {
    const now = new Date();
    const yesterday = new Date(now.getTime() - DAY).toISOString();
    await send([1, 2, 3].map(() => ({ type: 'js_error', path: '/', props: { message: 'old' }, ts: yesterday })));
    await send(Array.from({ length: 8 }, () => ({ type: 'js_error', path: '/', props: { message: 'boom' }, ts: now.toISOString() })));
    await checkPerfAlerts(tenantId, now);
    expect(await WebPerfAlert.countDocuments({ kind: 'js_errors' })).toBe(0); // 8 < 10 and < 3 × 3
    await send(Array.from({ length: 2 }, () => ({ type: 'js_error', path: '/', props: { message: 'boom' }, ts: now.toISOString() })));
    expect(await checkPerfAlerts(tenantId, now)).toBe(1); // 10 ≥ 3 × 3
    expect(await WebPerfAlert.findOne({ kind: 'js_errors' }).lean()).toMatchObject({ value: 10, previous: 3 });
    const r = await performanceReport(tenantId, {});
    expect(r.alerts.map((x: any) => x.kind).sort()).toEqual(['js_errors', 'slow_lcp', 'slow_lcp']);
  });
});

describe('heatmap: dots where the test clicks were made', () => {
  it('clicks grouped into 1% cells for one page and device; test data and other pages left out', async () => {
    const P = '/courses/heat';
    await send([
      { type: 'click', path: P, props: { label: 'Enquire now', x: 80.2, y: 12.4 } },
      { type: 'click', path: P, props: { label: 'Enquire now', x: 79.8, y: 11.6 } },
      { type: 'whatsapp_click', path: P, props: { x: 95, y: 90 } },
      { type: 'click', path: P, props: { label: 'No position' } },
      { type: 'click', path: '/other', props: { label: 'Elsewhere', x: 5, y: 5 } },
    ], { device: 'mobile' });
    await send([{ type: 'click', path: P, props: { label: 'Desk', x: 10, y: 10 } }], { device: 'desktop' });
    await send([{ type: 'click', path: P, props: { label: 'Test', x: 50, y: 50 } }], { device: 'mobile', key: TEST });
    const h = await heatmapPoints(tenantId, { path: P, device: 'mobile', from: D, to: istDay() });
    expect(h.total).toBe(3);
    expect(h.cells).toEqual(expect.arrayContaining([{ x: 80, y: 12, n: 2 }, { x: 95, y: 90, n: 1 }]));
    expect(h.cells).toHaveLength(2);
    expect(h.labels[0]).toMatchObject({ label: 'Enquire now', clicks: 2, x: 80, y: 12 });
    const desk = await heatmapPoints(tenantId, { path: P, device: 'desktop', from: D, to: istDay() });
    expect(desk.cells).toEqual([{ x: 10, y: 10, n: 1 }]);
    const pages = await heatmapPages(tenantId);
    expect(pages.pages[0]).toEqual({ path: P, clicks: 4 });
  });

  it('screenshots: one per page and device, replaced on a new upload, private, deleted with the row', async () => {
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a5a30000000049454e44ae426082', 'hex');
    const a: any = await saveShot(tenantId, adminId, '/courses/heat', 'mobile', { buffer: png, mimetype: 'image/png', size: png.length });
    const fileA = (await shotFile(tenantId, String(a._id)))!.file;
    expect(fs.existsSync(fileA)).toBe(true);
    expect(fileA).toContain(`${path.sep}.private${path.sep}`);
    const b: any = await saveShot(tenantId, adminId, '/courses/heat', 'mobile', { buffer: png, mimetype: 'image/png', size: png.length });
    expect(String(b._id)).toBe(String(a._id));
    expect(await WebHeatmapShot.countDocuments({ path: '/courses/heat' })).toBe(1);
    await new Promise((r) => setTimeout(r, 100));
    expect(fs.existsSync(fileA)).toBe(false); // the old file is gone
    const h = await heatmapPoints(tenantId, { path: '/courses/heat', device: 'mobile' });
    expect(h.shot?.id).toBe(String(a._id));
    await expect(saveShot(tenantId, adminId, '/x', 'mobile', { buffer: Buffer.from('gif'), mimetype: 'image/gif', size: 3 })).rejects.toMatchObject({ status: 400 });
    expect(await shotFile(new mongoose.Types.ObjectId(), String(a._id))).toBeNull(); // another institute
    const fileB = (await shotFile(tenantId, String(a._id)))!.file;
    expect(await deleteShot(tenantId, String(a._id))).toBe(true);
    await new Promise((r) => setTimeout(r, 100));
    expect(fs.existsSync(fileB)).toBe(false);
  });
});

describe('access', () => {
  it('performance has its own permission, in the same CRM switch, given to institute admins', () => {
    expect(PERMISSION_MODULE.view_website_performance).toBe('crmWebsiteAnalytics');
    expect(ROLE_PERMISSIONS.TENANT_ADMIN).toContain('view_website_performance');
    expect(ROLE_PERMISSIONS.STAFF).not.toContain('view_website_performance');
  });
});
