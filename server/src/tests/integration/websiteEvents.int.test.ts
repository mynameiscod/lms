/**
 * Website visitor tracking, Phase 1 — POST /api/v1/public/:slug/website-events (spec "Website
 * Visitor Tracking — LMS Spec", 5 Dec 2026). Real routes, real database. Covers the spec's
 * acceptance items for this phase: 50 events → 202 in < 300 ms; the same batch twice stores each
 * event once; wrong key 401; 65 KB 413; an unknown type rejects only that event — plus consent,
 * personal data, the two keys and the test key, bots, the 429, and the visitor/session counters.
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(180_000);

import Tenant from '../../models/Tenant';
import { WebVisitor, WebSession, WebEvent } from '../../models/WebTracking';
import publicLeadRoutes from '../../routes/publicLeadRoutes';
import { __resetRateLimits } from '../../middleware/rateLimit';
import { stripPii, cleanPath, sourceOf } from '../../services/websiteTracking/ingest';

const KEY = 'live-key-0123456789abcdef';
const NEXT = 'next-key-0123456789abcdef';
const TEST = 'test-key-0123456789abcdef';
const URL = '/api/v1/public/codebegun/website-events';

// As in app.ts: JSON with the raw body kept (the 64 KB check reads it).
const app = express();
app.use(express.json({ limit: '10mb', verify: (req, _res, buf) => { (req as any).rawBody = buf; } }));
app.use('/api/v1/public', publicLeadRoutes);

let n = 0;
const id = (p: string) => `${p}_${Date.now().toString(36)}_${++n}`;
const ev = (type: string, extra: Record<string, any> = {}) => ({ eventId: id('e'), type, ts: new Date().toISOString(), path: '/courses/java-full-stack', ...extra });
const batch = (events: any[], extra: Record<string, any> = {}) => ({
  visitorId: extra.visitorId || id('v'), sessionId: extra.sessionId || id('s'),
  consent: { analytics: true, version: '2026-12' },
  device: { type: 'mobile', os: 'Android', browser: 'Chrome', screen: '412x915', lang: 'en-IN' },
  geo: { country: 'IN', region: 'Telangana', city: 'Hyderabad' },
  ipHash: 'abc123', events, ...extra,
});
const post = (body: any, key: string | null = KEY) => {
  const r = request(app).post(URL).set('Content-Type', 'application/json');
  return key ? r.set('X-Tracking-Key', key).send(body) : r.send(body);
};

beforeAll(async () => {
  await startMongo();
  await Promise.all([WebEvent.init(), WebSession.init(), WebVisitor.init()]);
  await Tenant.create({ name: 'CodeBegun', slug: 'codebegun', domain: 'codebegun.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  process.env.WEBSITE_TRACKING_KEY = KEY;
  process.env.WEBSITE_TRACKING_KEY_NEXT = NEXT;
  process.env.WEBSITE_TRACKING_TEST_KEY = TEST;
});
afterAll(stopMongo);
beforeEach(() => __resetRateLimits());

describe('website-events: the door', () => {
  it('a missing or wrong key → 401; both production keys work (rotation)', async () => {
    expect((await post(batch([ev('page_view')]), null)).status).toBe(401);
    expect((await post(batch([ev('page_view')]), 'wrong-key-0123456789')).status).toBe(401);
    expect((await post(batch([ev('page_view')]), KEY)).status).toBe(202);
    expect((await post(batch([ev('page_view')]), NEXT)).status).toBe(202);
  });

  it('a browser (Origin header) is refused — no CORS', async () => {
    const r = await request(app).post(URL).set('Origin', 'https://codebegun.com').set('X-Tracking-Key', KEY).send(batch([ev('page_view')]));
    expect(r.status).toBe(403);
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('a body over 64 KB → 413', async () => {
    const big = batch(Array.from({ length: 50 }, () => ev('page_view', { props: { title: 'x'.repeat(1300) } })));
    expect(Buffer.byteLength(JSON.stringify(big))).toBeGreaterThan(65 * 1024);
    expect((await post(big)).status).toBe(413);
  });

  it('300 batches a minute per key, then 429 with Retry-After', async () => {
    const tiny = batch([ev('scroll', { props: { depth: 25 } })]);
    let last: any;
    for (let i = 0; i < 301; i++) last = await post({ ...tiny, events: [ev('scroll', { props: { depth: 25 } })] });
    expect(last.status).toBe(429);
    expect(Number(last.headers['retry-after'])).toBeGreaterThan(0);
  });
});

describe('website-events: the batch', () => {
  it('50 valid events → 202 in under 300 ms; the same batch twice stores each event once', async () => {
    const b = batch(Array.from({ length: 50 }, (_, i) => ev(i % 5 === 0 ? 'click' : 'page_view', { props: { label: 'Book a free demo', x: 40, y: 12 } })));
    await post(batch([ev('page_view')])); // warm up (indexes, connections)
    const t0 = Date.now();
    const r1 = await post(b);
    const ms = Date.now() - t0;
    expect(r1.status).toBe(202);
    expect(r1.body).toEqual({ accepted: 50, duplicates: 0 });
    expect(ms).toBeLessThan(300);
    const r2 = await post(b);
    expect(r2.status).toBe(202);
    expect(r2.body).toEqual({ accepted: 0, duplicates: 50 });
    expect(await WebEvent.countDocuments({ sessionId: b.sessionId })).toBe(50);
  });

  it('an unknown type rejects only that event: 400 with its index, the rest are kept', async () => {
    const b = batch([ev('page_view'), ev('page_view'), ev('mouse_wiggle'), ev('click')]);
    const r = await post(b);
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ index: 2, accepted: 3, duplicates: 0 });
    expect(r.body.error).toMatch(/Unknown type "mouse_wiggle"/);
    expect(await WebEvent.countDocuments({ sessionId: b.sessionId })).toBe(3);
  });

  it('bad envelope or events → 400: ids, consent fields, 0 or 51 events, a bad time, a bad path, 2 KB props', async () => {
    expect((await post(batch([ev('page_view')], { visitorId: '' }))).status).toBe(400);
    expect((await post(batch([ev('page_view')], { consent: { analytics: true } }))).status).toBe(400);
    expect((await post(batch([]))).status).toBe(400);
    expect((await post(batch(Array.from({ length: 51 }, () => ev('scroll'))))).status).toBe(400);
    for (const bad of [ev('page_view', { ts: 'yesterday' }), ev('page_view', { path: 'courses' }), ev('page_view', { props: { title: 'y'.repeat(2100) } })]) {
      const r = await post(batch([ev('page_view'), bad]));
      expect(r.status).toBe(400);
      expect(r.body.index).toBe(1);
      expect(r.body.accepted).toBe(1);
    }
  });

  it('consent.analytics false → the whole batch is refused', async () => {
    const b = batch([ev('page_view')], { consent: { analytics: false, version: '2026-12' } });
    expect((await post(b)).status).toBe(403);
    expect(await WebEvent.countDocuments({ visitorId: b.visitorId })).toBe(0);
  });

  it('personal data is removed from props; the query string goes except utm_* on session_start', async () => {
    const b = batch([
      ev('form_start', { props: { formId: 'enquiry', course: 'Java', phone: '9876543210', email: 'a@b.c', name: 'Ravi', fullName: 'Ravi K', password: 'x', user_otp: '1234', footprint: 'kept' } }),
      ev('page_view', { path: '/courses/java?ref=abc&phone=9876543210' }),
      ev('session_start', { path: '/?utm_source=instagram&utm_campaign=Dec-Java&email=a@b.c', props: { landingPage: '/', utm_source: 'instagram', utm_campaign: 'Dec-Java' } }),
    ]);
    expect((await post(b)).status).toBe(202);
    const rows: any[] = await WebEvent.find({ sessionId: b.sessionId }).lean();
    const form = rows.find((x) => x.type === 'form_start');
    expect(form.props).toEqual({ formId: 'enquiry', course: 'Java', footprint: 'kept' });
    expect(rows.find((x) => x.type === 'page_view').path).toBe('/courses/java');
    expect(rows.find((x) => x.type === 'session_start').path).toBe('/?utm_source=instagram&utm_campaign=Dec-Java');
    expect(JSON.stringify(rows)).not.toMatch(/9876543210|a@b\.c|Ravi/);
    // Unit checks.
    expect(stripPii({ mobileNumber: 1, emailAddress: 2, your_name: 3, label: 'ok', nested: { phone: 1, a: 2 } })).toEqual({ label: 'ok', nested: { a: 2 } });
    expect(cleanPath('https://codebegun.com/a?b=1', false)).toBe('/a');
    expect(sourceOf({ referrer: 'https://www.google.com/' })).toBe('google.com');
    expect(sourceOf({ gclid: 'x' })).toBe('google ads');
  });

  it('bots are dropped: a bot browser, and a visitor above 500 events an hour', async () => {
    const bot = batch([ev('page_view')], { device: { type: 'desktop', os: 'Linux', browser: 'Googlebot' } });
    const r = await post(bot);
    expect(r.status).toBe(202);
    expect(r.body).toMatchObject({ accepted: 0, dropped: 1 });
    const v = id('v');
    for (let i = 0; i < 10; i++) await post(batch(Array.from({ length: 50 }, () => ev('scroll')), { visitorId: v, sessionId: `${v}-s` }));
    const over = await post(batch([ev('scroll')], { visitorId: v, sessionId: `${v}-s` }));
    expect(over.body).toMatchObject({ accepted: 0, dropped: 1 });
    expect(await WebEvent.countDocuments({ visitorId: v })).toBe(500);
  });

  it('the visitor and the session: counters, source, landing and exit page, converted, consent version', async () => {
    const v = id('v');
    const s1 = id('s');
    const base = Date.now() - 600_000;
    const t = (sec: number) => new Date(base + sec * 1000).toISOString();
    await post(batch([
      ev('session_start', { ts: t(0), path: '/', props: { landingPage: '/', referrer: 'https://www.instagram.com/', utm_source: 'instagram', utm_medium: 'paid', utm_campaign: 'Dec-Java' } }),
      ev('page_view', { ts: t(1), path: '/' }),
      ev('page_view', { ts: t(20), path: '/courses/java-full-stack' }),
      ev('click', { ts: t(30), props: { label: 'Fees', elementId: 'fees-tab', x: 50, y: 30 } }),
      ev('page_leave', { ts: t(60), props: { path: '/courses/java-full-stack', activeSeconds: 38 } }),
    ], { visitorId: v, sessionId: s1 }));
    await post(batch([ev('form_submit', { ts: t(90), path: '/contact', props: { formId: 'enquiry', course: 'Java' } })], { visitorId: v, sessionId: s1 }));
    await post(batch([ev('session_start', { ts: t(300), path: '/', props: { landingPage: '/', utm_source: 'google' } }), ev('page_view', { ts: t(301), path: '/' })], { visitorId: v, sessionId: id('s') }));
    const sess: any = await WebSession.findOne({ sessionId: s1 }).lean();
    expect(sess).toMatchObject({ visitorId: v, landingPage: '/', exitPage: '/contact', utmSource: 'instagram', utmMedium: 'paid', utmCampaign: 'Dec-Java', referrer: 'https://www.instagram.com/', pageViews: 2, clicks: 1, activeSeconds: 38, converted: true, deviceType: 'mobile', os: 'Android', city: 'Hyderabad', country: 'IN' });
    expect(new Date(sess.startedAt).toISOString()).toBe(t(0));
    expect(new Date(sess.endedAt).toISOString()).toBe(t(90));
    const vis: any = await WebVisitor.findOne({ visitorId: v }).lean();
    expect(vis).toMatchObject({ sessionCount: 2, pageViewCount: 3, firstSource: 'instagram', firstUtmCampaign: 'Dec-Java', consentVersion: '2026-12', deviceType: 'mobile', city: 'Hyderabad', leadId: null, test: false });
    expect(new Date(vis.firstSeenAt).toISOString()).toBe(t(0));
    // Not linked to a lead: kept 13 months from now.
    const months = (new Date(vis.expireAt).getTime() - Date.now()) / (30 * 86400000);
    expect(months).toBeGreaterThan(12.9);
    expect(months).toBeLessThan(13.4);
  });

  it('the test key: stored as test data and gone after 7 days', async () => {
    const b = batch([ev('page_view')]);
    expect((await post(b, TEST)).status).toBe(202);
    const e: any = await WebEvent.findOne({ visitorId: b.visitorId }).lean();
    expect(e.test).toBe(true);
    const days = (new Date(e.expireAt).getTime() - Date.now()) / 86400000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThan(7.1);
    expect(((await WebVisitor.findOne({ visitorId: b.visitorId }).lean()) as any).test).toBe(true);
  });
});
