import crypto from 'crypto';
import mongoose from 'mongoose';
import { sourceOf, sourceLabel } from './sources';
import { WebVisitor, WebSession, WebEvent, WEB_EVENT_TYPES, WebEventType } from '../../models/WebTracking';
import { classifyTouch } from '../adAttribution';

/**
 * POST /api/v1/public/:tenantSlug/website-events — the website relay's batches (spec "Website
 * Visitor Tracking — LMS Spec", 5 Dec 2026). One batch = one visitor, one session, 1–50 events.
 *
 *   keys       X-Tracking-Key: WEBSITE_TRACKING_KEY or WEBSITE_TRACKING_KEY_NEXT (rotation), or
 *              WEBSITE_TRACKING_TEST_KEY (no staging server: test data, kept 7 days, never reported)
 *   consent    consent.analytics false → the whole batch is refused
 *   events     each checked on its own: a bad one is rejected (400 names the first), the rest kept
 *   privacy    props keys named like a phone, email, name or password are removed; no raw IP
 *   duplicates a repeated eventId is skipped and counted
 *   bots       a bot browser, or a visitor above 500 events in an hour, is dropped quietly
 */

export const MAX_BODY_BYTES = 64 * 1024;
const MAX_EVENTS = 50;
const MAX_PROPS_BYTES = 2048;
const BOT_HOURLY_LIMIT = 500;
const DAY = 86400_000;
const KEEP_MS = 395 * DAY; // 13 months
const TEST_KEEP_MS = 7 * DAY;
const BOT_RE = /bot\b|bot\/|crawler|spider|slurp|headless|lighthouse|pagespeed|bingpreview|facebookexternalhit|python-requests|curl\/|wget|scrapy|phantomjs|puppeteer|playwright/i;
const PII_KEY = /(phone|mobile|e[-_]?mail|passw|pwd|aadhaar)|(^|[_-])otp|^pan(_?no)?$|^(name|full_?name|first_?name|last_?name|user_?name|your_?name)$/i;

/** Advertising identifiers need advertising consent, not analytics consent: never kept from events. */
const AD_ID_KEY = /^_*(oppref|obref)$/i;

/**
 * The funnel names in the website contract (§6) → the stored type. Both spellings are accepted, so a
 * website built from either list works.
 */
export const EVENT_ALIASES: Record<string, WebEventType> = {
  page_viewed: 'page_view', contents_viewed: 'content_view', course_cta_clicked: 'cta_click',
  form_started: 'form_start', form_validation_failed: 'form_invalid', otp_requested: 'otp_request',
  otp_verified: 'otp_verify', otp_failed: 'otp_fail', form_submitted: 'form_submit',
  form_submission_failed: 'form_error', whatsapp_clicked: 'whatsapp_click', phone_clicked: 'call_click',
};
/** Recorded by the CRM itself (or worked out from other events) — a browser cannot claim them. */
const SERVER_ONLY = new Set(['lead_created', 'appointment_scheduled', 'admission_completed', 'payment_received', 'form_abandoned', 'form_abandon']);

/* ── The key ──────────────────────────────────────────────────────────────── */
const digest = (s: string) => crypto.createHash('sha256').update(s).digest();
const same = (a: string, b: string) => crypto.timingSafeEqual(digest(a), digest(b));
/** 'live' (either production key), 'test', or null (missing / wrong). */
export function trackingKeyKind(header: unknown): 'live' | 'test' | null {
  const k = typeof header === 'string' ? header.trim() : '';
  if (!k) return null;
  const live = [process.env.WEBSITE_TRACKING_KEY, process.env.WEBSITE_TRACKING_KEY_NEXT].map((x) => String(x || '').trim()).filter((x) => x.length >= 16);
  if (live.some((x) => same(k, x))) return 'live';
  const test = String(process.env.WEBSITE_TRACKING_TEST_KEY || '').trim();
  if (test.length >= 16 && same(k, test)) return 'test';
  return null;
}

/* ── Checking one batch ───────────────────────────────────────────────────── */
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isId = (v: unknown) => typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= 64;

/** Path only; on session_start the utm_* query parameters may stay. */
export function cleanPath(raw: unknown, keepUtm: boolean): string | null {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 300) return null;
  let p = raw.trim();
  if (/^https?:\/\//i.test(p)) { try { const u = new URL(p); p = u.pathname + u.search; } catch { return null; } }
  if (!p.startsWith('/')) return null;
  const [path, query] = p.split('?');
  if (!keepUtm || !query) return path.slice(0, 300);
  const utm = query.split('&').filter((kv) => /^utm_[a-z]+=/i.test(kv));
  return (utm.length ? `${path}?${utm.join('&')}` : path).slice(0, 300);
}

/** Props without anything that looks like what a person typed about themselves. */
export function stripPii(props: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(props || {})) {
    if (PII_KEY.test(k) || AD_ID_KEY.test(k) || k.startsWith('$') || k.includes('.')) continue;
    out[k] = v && typeof v === 'object' && !Array.isArray(v) ? stripPii(v) : v;
  }
  return out;
}

/** Per-type limits from the spec (label 80, message 200, x/y as % of the page). */
function shapeProps(type: WebEventType, p: Record<string, any>): Record<string, any> {
  const o = { ...p };
  const cut = (k: string, n: number) => { if (o[k] != null) o[k] = String(o[k]).slice(0, n); };
  const pct = (k: string) => { if (o[k] != null) { const n = Number(o[k]); if (Number.isFinite(n)) o[k] = Math.max(0, Math.min(100, Math.round(n * 100) / 100)); else delete o[k]; } };
  const num = (k: string, max: number) => { if (o[k] != null) { const n = Number(o[k]); if (Number.isFinite(n) && n >= 0) o[k] = Math.min(max, n); else delete o[k]; } };
  if (type === 'click') { cut('label', 80); cut('target', 300); cut('section', 80); cut('elementId', 80); pct('x'); pct('y'); }
  if (type === 'js_error') { cut('message', 200); cut('source', 300); num('line', 10_000_000); }
  if (type === 'page_leave') num('activeSeconds', 4 * 3600);
  if (type === 'scroll') num('depth', 100);
  if (type === 'web_vitals') { for (const k of ['lcp', 'inp', 'fcp', 'ttfb', 'loadMs']) num(k, 600_000); num('cls', 100); cut('connection', 20); }
  if (['cta_click', 'content_view', 'form_invalid', 'otp_request', 'otp_verify', 'otp_fail', 'form_error'].includes(type)) {
    // Codes and names only — never what the visitor typed.
    cut('label', 80); cut('section', 80); cut('field', 40); cut('reason', 60); cut('step', 40); cut('contentId', 80); cut('contentType', 40);
    num('attempt', 20); num('status', 999);
    for (const k of Object.keys(o)) if (!['label', 'section', 'field', 'reason', 'step', 'contentId', 'contentType', 'attempt', 'status', 'formId', 'course', 'title', 'target'].includes(k)) delete o[k];
  }
  if (type === 'session_start' && o.hasOppref != null) o.hasOppref = o.hasOppref === true;
  for (const k of ['title', 'prevPath', 'landingPage', 'referrer', 'file', 'formId', 'course', 'target']) cut(k, 300);
  return o;
}

export interface CleanEvent { eventId: string; type: WebEventType; ts: Date; path: string; props: Record<string, any> }
export interface Checked {
  status?: number; error?: string;
  envelope?: { visitorId: string; sessionId: string; consentVersion: string; device: Record<string, string>; geo: Record<string, string>; ipHash: string };
  events: CleanEvent[];
  firstBad?: { index: number; error: string };
}

export function checkBatch(body: any): Checked {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { status: 400, error: 'The body must be a JSON object', events: [] };
  if (!isId(body.visitorId)) return { status: 400, error: 'visitorId is required (at most 64 characters)', events: [] };
  if (!isId(body.sessionId)) return { status: 400, error: 'sessionId is required (at most 64 characters)', events: [] };
  const consent = body.consent;
  if (!consent || typeof consent !== 'object' || typeof consent.analytics !== 'boolean' || !str(consent.version, 40)) return { status: 400, error: 'consent.analytics (boolean) and consent.version are required', events: [] };
  if (consent.analytics === false) return { status: 403, error: 'No analytics consent — batch refused', events: [] };
  if (!Array.isArray(body.events) || body.events.length < 1 || body.events.length > MAX_EVENTS) return { status: 400, error: `events must hold 1 to ${MAX_EVENTS} events`, events: [] };
  const d = body.device && typeof body.device === 'object' ? body.device : {};
  const g = body.geo && typeof body.geo === 'object' ? body.geo : {};
  const envelope = {
    visitorId: body.visitorId.trim(), sessionId: body.sessionId.trim(), consentVersion: str(consent.version, 40),
    device: { type: str(d.type, 20).toLowerCase(), os: str(d.os, 40), browser: str(d.browser, 60), screen: str(d.screen, 20), lang: str(d.lang, 20) },
    geo: { country: str(g.country, 2).toUpperCase(), region: str(g.region, 80), city: str(g.city, 80) },
    ipHash: str(body.ipHash, 128),
  };
  const events: CleanEvent[] = [];
  let firstBad: Checked['firstBad'];
  const seen = new Set<string>();
  body.events.forEach((e: any, index: number) => {
    const bad = (error: string) => { if (!firstBad) firstBad = { index, error }; };
    if (!e || typeof e !== 'object') return bad('Each event must be an object');
    if (!isId(e.eventId)) return bad('eventId is required (at most 64 characters)');
    if (typeof e.type === 'string' && SERVER_ONLY.has(e.type)) return bad(`"${e.type}" is recorded by the CRM itself — do not send it`);
    const type: string = typeof e.type === 'string' ? (EVENT_ALIASES[e.type] || e.type) : '';
    if (!(WEB_EVENT_TYPES as readonly string[]).includes(type)) return bad(`Unknown type "${String(e.type).slice(0, 40)}"`);
    const ts = new Date(e.ts);
    if (typeof e.ts !== 'string' || Number.isNaN(ts.getTime())) return bad('ts must be an ISO 8601 time');
    if (ts.getTime() > Date.now() + DAY || ts.getTime() < Date.now() - 30 * DAY) return bad('ts is more than a day ahead or 30 days old');
    const path = cleanPath(e.path, type === 'session_start');
    if (!path) return bad('path is required: a path starting with / (at most 300 characters)');
    if (e.props != null && (typeof e.props !== 'object' || Array.isArray(e.props))) return bad('props must be an object');
    if (e.props && Buffer.byteLength(JSON.stringify(e.props)) > MAX_PROPS_BYTES) return bad('props is larger than 2 KB');
    if (seen.has(e.eventId.trim())) return; // the same event twice in one batch: once
    seen.add(e.eventId.trim());
    events.push({ eventId: e.eventId.trim(), type: type as WebEventType, ts, path, props: shapeProps(type as WebEventType, stripPii(e.props || {})) });
  });
  return { envelope, events, firstBad };
}

/* ── Storing it ────────────────────────────────────────────────────────────── */
const hourOf = (d: Date) => d.toISOString().slice(0, 13);
export { sourceOf, sourceLabel };

export interface IngestResult { status: number; body: Record<string, any> }

export async function ingestBatch(tenantId: string, body: any, o: { test?: boolean } = {}): Promise<IngestResult> {
  const c = checkBatch(body);
  if (c.status) return { status: c.status, body: { error: c.error } };
  const env = c.envelope!;
  const t = new mongoose.Types.ObjectId(tenantId);
  const now = new Date();
  const badBody = c.firstBad ? { error: c.firstBad.error, index: c.firstBad.index } : {};
  const reply = (accepted: number, duplicates: number, extra: Record<string, any> = {}): IngestResult =>
    ({ status: c.firstBad ? 400 : 202, body: { ...badBody, accepted, duplicates, ...extra } });
  if (!c.events.length) return reply(0, 0);
  // Bots: by the browser the relay read from the user agent, or by sheer volume.
  if (BOT_RE.test(`${env.device.browser} ${env.device.os}`)) return reply(0, 0, { dropped: c.events.length });
  const visitor: any = await WebVisitor.findOne({ tenantId: t, visitorId: env.visitorId }).select('leadId hourBucket hourEvents test').lean();
  const hour = hourOf(now);
  const inHour = visitor?.hourBucket === hour ? Number(visitor.hourEvents || 0) : 0;
  if (inHour + c.events.length > BOT_HOURLY_LIMIT) return reply(0, 0, { dropped: c.events.length });

  const test = !!o.test;
  const leadId = visitor?.leadId || null;
  // Kept while linked to a lead; else 13 months after it was last seen (test data: 7 days).
  const expireAt = test ? new Date(now.getTime() + TEST_KEEP_MS) : leadId ? null : new Date(now.getTime() + KEEP_MS);

  // Events: duplicates are skipped (the unique index also catches two relays at the same moment).
  const ids = c.events.map((e) => e.eventId);
  const existing = new Set((await WebEvent.find({ tenantId: t, eventId: { $in: ids } }).select('eventId').lean()).map((x: any) => x.eventId));
  const fresh = c.events.filter((e) => !existing.has(e.eventId));
  let inserted: CleanEvent[] = fresh;
  if (fresh.length) {
    const docs = fresh.map((e) => ({ tenantId: t, eventId: e.eventId, sessionId: env.sessionId, visitorId: env.visitorId, type: e.type, path: e.path, ts: e.ts, receivedAt: now, props: e.props, deviceType: env.device.type || undefined, test, expireAt }));
    try {
      await WebEvent.collection.insertMany(docs, { ordered: false });
    } catch (err: any) {
      if (err?.code !== 11000 && !(err?.writeErrors || []).every((w: any) => w.code === 11000)) throw err;
      const ok = new Set(Object.keys(err.insertedIds || err.result?.insertedIds || {}).map(Number));
      inserted = fresh.filter((_, i) => ok.has(i));
    }
  }
  const duplicates = c.events.length - inserted.length;
  if (!inserted.length) return reply(0, duplicates);

  // The session's counters.
  const byType = (ty: string) => inserted.filter((e) => e.type === ty);
  const tsList = inserted.map((e) => e.ts.getTime());
  const last = inserted.reduce((a, b) => (b.ts > a.ts ? b : a));
  const start = byType('session_start')[0];
  const sp = start?.props || {};
  const active = byType('page_leave').reduce((n, e) => n + (Number(e.props.activeSeconds) || 0), 0);
  const geo = Object.fromEntries(Object.entries({ city: env.geo.city, region: env.geo.region, country: env.geo.country }).filter(([, v]) => v));
  const dev = Object.fromEntries(Object.entries({ deviceType: env.device.type, os: env.device.os, browser: env.device.browser, screen: env.device.screen, lang: env.device.lang }).filter(([, v]) => v));
  const sess = await WebSession.updateOne({ tenantId: t, sessionId: env.sessionId }, {
    $setOnInsert: { visitorId: env.visitorId, leadId, test },
    $min: { startedAt: new Date(Math.min(...tsList)) },
    $max: { endedAt: new Date(Math.max(...tsList)) },
    $inc: { pageViews: byType('page_view').length, clicks: byType('click').length + byType('whatsapp_click').length + byType('call_click').length, activeSeconds: Math.round(active), events: inserted.length },
    $set: {
      exitPage: last.path, expireAt, ...geo, ...dev,
      ...(byType('form_submit').length ? { converted: true } : {}),
      ...(start ? {
        landingPage: cleanPath(sp.landingPage, true) || start.path, referrer: str(sp.referrer, 300),
        // The readable source ("Instagram ad", "Google", "Direct"): the dashboard groups and filters by it.
        source: sourceLabel({ utmSource: str(sp.utm_source ?? sp.utmSource, 120), utmMedium: str(sp.utm_medium ?? sp.utmMedium, 120), gclid: str(sp.gclid, 200), fbclid: str(sp.fbclid, 200), referrer: str(sp.referrer, 300) }),
        utmSource: str(sp.utm_source ?? sp.utmSource, 120), utmMedium: str(sp.utm_medium ?? sp.utmMedium, 120), utmCampaign: str(sp.utm_campaign ?? sp.utmCampaign, 200),
        utmTerm: str(sp.utm_term ?? sp.utmTerm, 200), utmContent: str(sp.utm_content ?? sp.utmContent, 200), gclid: str(sp.gclid, 200), fbclid: str(sp.fbclid, 200),
        channel: classifyTouch({ source: str(sp.utm_source ?? sp.utmSource, 120), medium: str(sp.utm_medium ?? sp.utmMedium, 120), referrer: str(sp.referrer, 300), hasOppref: sp.hasOppref === true, hasGclid: !!sp.gclid, hasFbclid: !!sp.fbclid }),
      } : {}),
    },
  }, { upsert: true });
  const newSession = !!sess.upsertedCount;

  // The visitor's.
  await WebVisitor.updateOne({ tenantId: t, visitorId: env.visitorId }, {
    $setOnInsert: { leadId: null, test },
    $min: { firstSeenAt: new Date(Math.min(...tsList)) },
    $max: { lastSeenAt: new Date(Math.max(...tsList)) },
    $inc: { pageViewCount: byType('page_view').length, eventCount: inserted.length, sessionCount: newSession ? 1 : 0, ...(visitor?.hourBucket === hour ? { hourEvents: inserted.length } : {}) },
    $set: {
      consentVersion: env.consentVersion, expireAt, ...(env.device.type ? { deviceType: env.device.type } : {}), ...geo,
      ...(visitor?.hourBucket === hour ? {} : { hourBucket: hour, hourEvents: inserted.length }),
    },
  }, { upsert: true });
  if (start) {
    // The first source and campaign, from the visitor's first session_start only.
    await WebVisitor.updateOne({ tenantId: t, visitorId: env.visitorId, firstSource: { $exists: false } }, { $set: { firstSource: sourceOf(sp), firstUtmCampaign: str(sp.utm_campaign ?? sp.utmCampaign, 200) } });
  }
  return reply(inserted.length, duplicates);
}
