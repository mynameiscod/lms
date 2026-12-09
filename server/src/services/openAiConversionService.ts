/**
 * OpenAI Ads Conversions API — server-side `lead_created` for new website leads from ChatGPT ads.
 * Source of truth: https://developers.openai.com/ads/conversions-api (read 2026-12-09).
 *
 *   POST {OPENAI_ADS_CONVERSION_API_URL}?pid={OPENAI_ADS_PIXEL_ID}
 *   Authorization: Bearer {OPENAI_ADS_CONVERSION_API_KEY}
 *   { validate_only, events: [{ id, type: 'lead_created', timestamp_ms, source_url,
 *     action_source: 'web', oppref, user: { obref }, data: { type: 'customer_action' } }] }
 *
 * Server-side only: no OpenAI browser Pixel; the website captures oppref from the landing URL
 * (with advertising measurement consent) and sends it with the enquiry.
 * What is sent: OpenAI's click reference (oppref, unchanged), obref only if present (normally not), the
 * lead's creation time, the landing page (utm_* only). Never a phone, email, name, hash, IP or
 * browser string (owner's decision for the first release).
 *
 * Who is sent — all of these, checked when queued AND again just before sending:
 *   - the institute configured for OpenAI Ads (OPENAI_ADS_TENANT_ID, else the platform owner);
 *   - a NEW lead created by a website enquiry (website / course / book-demo form), not a manual
 *     lead and not a repeat enquiry (those never queue: the lead already existed);
 *   - advertising measurement consent given and not withdrawn, and an oppref captured with it;
 *   - created within OpenAI's 7-day limit.
 *
 * Delivery: an outbox (models/AdConversion). The enquiry never waits on OpenAI and never fails
 * because of it. A worker claims rows atomically (so two processes never send the same row),
 * takes back claims stuck in `processing`, retries temporary failures with exponential backoff and
 * jitter (honouring Retry-After), and stops at OPENAI_ADS_MAX_RETRIES. The event id is stable, so
 * a retry after a lost answer is deduplicated by OpenAI (Pixel ID + event name + id). This is
 * at-least-once with provider deduplication — not exactly-once.
 *
 * MongoDB here is a single node (no transactions), so instead of a transactional outbox a
 * reconciler re-queues eligible leads of the last 7 days that have no row (a crash between saving
 * the lead and queueing it).
 */
import mongoose from 'mongoose';
import * as settings from './settingsService';
import Lead from '../models/Lead';
import LeadAdIdentifier from '../models/LeadAdIdentifier';
import AdConversion, { IAdConversion, AdConversionStatus, AD_CONVERSION_STATUSES } from '../models/AdConversion';

export const DEFAULT_API_URL = 'https://bzr.openai.com/v1/events';
const DAY = 86_400_000;
/** OpenAI: timestamp "within the last 7 days"; an hour of margin for the send itself. */
const MAX_AGE_MS = 7 * DAY - 3600_000;
const LOCK_MS = 2 * 60_000;
const BASE_BACKOFF_MS = 60_000;
const MAX_BACKOFF_MS = 6 * 3600_000;
const PER_TICK = 50;
/** The enquiry that created the lead: its time and the lead's creation must agree. */
const SAME_ENQUIRY_MS = 10 * 60_000;
const WEBSITE_FORMS = ['website', 'course', 'book-demo'];
const oid = (v: any) => new mongoose.Types.ObjectId(String(v));

// ─────────────────────────── configuration ───────────────────────────

export interface OpenAiAdsConfig {
  /** The one institute whose leads may go to this Pixel ('' = none). */
  tenantId: string;
  enabled: boolean;
  pixelId: string;
  apiKey: string;
  apiUrl: string;
  validateOnly: boolean;
  timeoutMs: number;
  maxRetries: number;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));

/** The configured institute: OPENAI_ADS_TENANT_ID (platform level only), else the platform owner. */
export function configuredTenant(): string {
  const explicit = settings.getStr('OPENAI_ADS_TENANT_ID', '').trim();
  if (explicit) return mongoose.Types.ObjectId.isValid(explicit) ? explicit : '';
  return settings.getPlatformOwnerTenant() || '';
}

export function config(): OpenAiAdsConfig {
  const t = configuredTenant();
  const tid = t || undefined;
  return {
    tenantId: t,
    enabled: settings.getStr('OPENAI_ADS_CONVERSION_ENABLED', 'false', tid).trim().toLowerCase() === 'true',
    pixelId: settings.getStr('OPENAI_ADS_PIXEL_ID', '', tid).trim(),
    apiKey: t ? settings.getCredential('OPENAI_ADS_CONVERSION_API_KEY', t).trim() : '',
    apiUrl: settings.getStr('OPENAI_ADS_CONVERSION_API_URL', DEFAULT_API_URL, tid).trim() || DEFAULT_API_URL,
    // Validation-only unless explicitly 'false'.
    validateOnly: settings.getStr('OPENAI_ADS_VALIDATE_ONLY', 'true', tid).trim().toLowerCase() !== 'false',
    timeoutMs: clamp(settings.getNum('OPENAI_ADS_REQUEST_TIMEOUT_MS', 10_000, tid), 1000, 30_000),
    maxRetries: clamp(settings.getNum('OPENAI_ADS_MAX_RETRIES', 5, tid), 0, 10),
  };
}

/** What stops delivery, in words for the admin screen. Empty = ready. */
export function configProblems(c: OpenAiAdsConfig): string[] {
  const p: string[] = [];
  if (!c.tenantId) p.push('No institute is configured for OpenAI Ads (OPENAI_ADS_TENANT_ID or the platform owner).');
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(c.pixelId)) p.push('The Pixel ID is missing or not in the expected form.');
  if (c.apiKey.length < 16) p.push('The conversion API key is not set.');
  let host = '';
  try { const u = new URL(c.apiUrl); host = u.protocol === 'https:' ? u.hostname : ''; } catch { /* bad url */ }
  // The key goes to this URL: only OpenAI's own hosts.
  if (!host || !/(^|\.)openai\.com$/i.test(host)) p.push('The conversion API URL must be an https address on openai.com.');
  return p;
}

/** First 4 + last 4 of the Pixel ID; the API key is never shown, only whether it is set. */
export const maskPixel = (id: string) => (id.length > 10 ? `${id.slice(0, 4)}…${id.slice(-4)}` : id ? '••••' : '');

/** Any credential-looking text out of a message before it is stored or logged. */
export function scrub(text: unknown, c?: Pick<OpenAiAdsConfig, 'apiKey'>): string {
  let s = String(text ?? '');
  if (c?.apiKey && c.apiKey.length >= 8) s = s.split(c.apiKey).join('[redacted]');
  s = s.replace(/Bearer\s+[^\s"']+/gi, 'Bearer [redacted]')
    .replace(/\b(sk|key|api[_-]?key)[-_:=\s"]*[A-Za-z0-9_\-]{12,}/gi, '$1 [redacted]')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ');
  return s.trim().slice(0, 300);
}

// ─────────────────────────── eligibility ───────────────────────────

interface Eligible { ok: true; eventTime: Date; sourceUrl: string; oppref: string; obref?: string }
interface NotEligible { ok: false; reason: string }

/** Is this lead (still) a conversion OpenAI may receive? Checked when queued and before each send. */
export async function eligibility(tenantId: string, leadId: any, now = new Date()): Promise<Eligible | NotEligible> {
  const c = config();
  if (!c.tenantId || String(tenantId) !== c.tenantId) return { ok: false, reason: 'This institute is not the one configured for OpenAI Ads' };
  const lead: any = await Lead.findOne({ _id: oid(leadId), tenantId: oid(tenantId) }).select('source createdAt attribution').lean();
  if (!lead) return { ok: false, reason: 'The lead no longer exists' };
  const a = lead.attribution;
  if (lead.source !== 'website' || !a?.enquiryAt || !WEBSITE_FORMS.includes(String(a.form || ''))) return { ok: false, reason: 'Not a lead created by a website enquiry' };
  const created = new Date(lead.createdAt);
  if (Math.abs(new Date(a.enquiryAt).getTime() - created.getTime()) > SAME_ENQUIRY_MS) return { ok: false, reason: 'The lead existed before this website enquiry' };
  if (a.consent?.withdrawnAt) return { ok: false, reason: 'Advertising measurement consent was withdrawn' };
  if (a.consent?.adMeasurement !== true) return { ok: false, reason: 'No advertising measurement consent' };
  const ids: any = await LeadAdIdentifier.findOne({ tenantId: oid(tenantId), leadId: oid(leadId), provider: 'openai' }).lean();
  if (!ids || ids.withdrawnAt) return { ok: false, reason: ids?.withdrawnAt ? 'Advertising measurement consent was withdrawn' : 'No OpenAI click reference' };
  if (!ids.oppref) return { ok: false, reason: 'No OpenAI click reference (oppref)' };
  if (now.getTime() - created.getTime() > MAX_AGE_MS) return { ok: false, reason: 'Older than OpenAI’s 7-day limit' };
  return { ok: true, eventTime: created, sourceUrl: ids.sourceUrl || '', oppref: ids.oppref, ...(ids.obref ? { obref: ids.obref } : {}) };
}

export const eventIdFor = (leadId: any) => `cb-lead-${String(leadId)}-lead_created`;

// ─────────────────────────── queueing ───────────────────────────

/**
 * Queue `lead_created` for a new website lead, if it is eligible and delivery is on. Called right
 * after the lead's attribution is saved; never throws into the enquiry. Not eligible → nothing
 * is stored (most leads have no ChatGPT click). Delivery off → nothing is stored either; the
 * reconciler queues the last 7 days' eligible leads once it is switched on.
 */
export async function queueLeadConversion(tenantId: any, leadId: any, by: 'lead' | 'reconcile' = 'lead'): Promise<boolean> {
  try {
    const c = config();
    if (!c.enabled || !c.tenantId || String(tenantId) !== c.tenantId) return false;
    const e = await eligibility(String(tenantId), leadId);
    if (!e.ok) return false;
    const now = new Date();
    const eventId = eventIdFor(leadId);
    const r = await AdConversion.updateOne(
      { provider: 'openai', eventId },
      { $setOnInsert: {
        tenantId: oid(tenantId), leadId: oid(leadId), provider: 'openai', eventType: 'lead_created', eventId,
        eventTime: e.eventTime, sourceUrl: e.sourceUrl || undefined, status: 'pending', attempts: 0, nextAttemptAt: now, queuedBy: by,
      } },
      { upsert: true },
    ).catch((err: any) => { if (err?.code !== 11000) throw err; return { upsertedCount: 0 }; });
    return !!(r as any).upsertedCount;
  } catch (err: any) {
    console.error('[OPENAI-ADS] queue failed:', scrub(err?.message));
    return false;
  }
}

/** Safety net: eligible leads of the last 7 days that never got a row. */
export async function reconcile(now = new Date()): Promise<number> {
  const c = config();
  if (!c.enabled || !c.tenantId) return 0;
  const t = oid(c.tenantId);
  const ids: any[] = await LeadAdIdentifier.find({
    tenantId: t, provider: 'openai', oppref: { $exists: true }, withdrawnAt: { $exists: false }, capturedAt: { $gte: new Date(now.getTime() - MAX_AGE_MS) },
  }).select('leadId').limit(1000).lean();
  if (!ids.length) return 0;
  const have = new Set((await AdConversion.find({ provider: 'openai', tenantId: t, leadId: { $in: ids.map((i) => i.leadId) } }).select('leadId').lean()).map((r: any) => String(r.leadId)));
  let queued = 0;
  for (const i of ids) if (!have.has(String(i.leadId)) && await queueLeadConversion(c.tenantId, i.leadId, 'reconcile')) queued += 1;
  return queued;
}

// ─────────────────────────── sending ───────────────────────────

export interface EventPayload {
  id: string; type: 'lead_created'; timestamp_ms: number; source_url: string; action_source: 'web';
  oppref: string; user?: { obref: string }; data: { type: 'customer_action' };
}

export function buildPayload(row: Pick<IAdConversion, 'eventId' | 'eventTime'>, e: Eligible, validateOnly: boolean): { validate_only: boolean; events: EventPayload[] } {
  let sourceUrl = e.sourceUrl;
  try { const u = new URL(sourceUrl); if (!/^https?:$/.test(u.protocol) || !u.host) sourceUrl = ''; } catch { sourceUrl = ''; }
  return {
    validate_only: validateOnly,
    events: [{
      id: row.eventId,
      type: 'lead_created',
      timestamp_ms: new Date(row.eventTime).getTime(),
      source_url: sourceUrl || 'https://www.codebegun.com/',
      action_source: 'web',
      oppref: e.oppref,
      ...(e.obref ? { user: { obref: e.obref } } : {}),
      data: { type: 'customer_action' },
    }],
  };
}

export interface SendOutcome { ok: boolean; status?: number; body?: string; error?: string; retryable: boolean; retryAfterMs?: number; duplicate?: boolean }

/** One POST to OpenAI. The key goes only in the Authorization header. */
export async function postEvents(c: OpenAiAdsConfig, body: unknown): Promise<SendOutcome> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), c.timeoutMs);
  try {
    const url = `${c.apiUrl}${c.apiUrl.includes('?') ? '&' : '?'}pid=${encodeURIComponent(c.pixelId)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${c.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = scrub(await res.text().catch(() => ''), c);
    if (res.ok) return { ok: true, status: res.status, body: text, retryable: false };
    const ra = res.headers?.get?.('retry-after');
    const raSec = ra ? Number(ra) : NaN;
    const retryAfterMs = Number.isFinite(raSec) ? raSec * 1000 : ra && !Number.isNaN(Date.parse(ra)) ? Math.max(0, Date.parse(ra) - Date.now()) : undefined;
    let msg = text;
    try { const j = JSON.parse(text); msg = scrub(j?.error?.message || j?.message || text, c); } catch { /* plain text */ }
    // Not documented by OpenAI: a 409 is read as "this id was already received" (deduplicated).
    if (res.status === 409) return { ok: true, status: 409, body: text, retryable: false, duplicate: true };
    const retryable = res.status === 408 || res.status === 425 || res.status === 429 || res.status >= 500;
    return { ok: false, status: res.status, body: text, error: `HTTP ${res.status}${msg ? `: ${msg}` : ''}`.slice(0, 300), retryable, retryAfterMs };
  } catch (err: any) {
    return { ok: false, error: err?.name === 'AbortError' ? `OpenAI did not answer within ${c.timeoutMs} ms` : scrub(err?.message || 'network error', c), retryable: true };
  } finally {
    clearTimeout(timer);
  }
}

/** Exponential backoff with ±20 % jitter, at least what Retry-After asked for. */
export function backoffMs(attempt: number, retryAfterMs = 0, rand = Math.random): number {
  const exp = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** Math.max(0, attempt - 1));
  return Math.round(Math.max(exp * (0.8 + rand() * 0.4), Math.min(retryAfterMs, MAX_BACKOFF_MS)));
}

/** Take one due row (or a stuck one) for this worker. Atomic: no two workers get the same row. */
export async function claimNext(tenantId: string, now = new Date()): Promise<IAdConversion | null> {
  return AdConversion.findOneAndUpdate(
    {
      provider: 'openai', tenantId: oid(tenantId),
      $or: [
        { status: { $in: ['pending', 'retry_scheduled'] }, nextAttemptAt: { $lte: now } },
        { status: 'processing', lockedUntil: { $lt: now } },
      ],
    },
    { $set: { status: 'processing', lockedUntil: new Date(now.getTime() + LOCK_MS), lastAttemptAt: now }, $inc: { attempts: 1 } },
    { sort: { nextAttemptAt: 1, createdAt: 1 }, new: true },
  );
}

/** Send one claimed row and record what happened. Only the claim's own worker writes the result. */
export async function sendClaimed(row: IAdConversion, now = new Date()): Promise<AdConversionStatus> {
  const c = config();
  const mine = { _id: row._id, status: 'processing', lockedUntil: row.lockedUntil };
  const finish = async (status: AdConversionStatus, set: Record<string, any> = {}) => {
    await AdConversion.updateOne(mine, { $set: { status, lockedUntil: null, ...set } });
    return status;
  };

  // Switched off, or the key went missing, since the claim: give it back untouched.
  if (!c.enabled || configProblems(c).length) return finish('pending', { attempts: Math.max(0, row.attempts - 1), nextAttemptAt: now });

  const e = await eligibility(String(row.tenantId), row.leadId, now);
  if (!e.ok) return finish('skipped', { lastError: (e as NotEligible).reason, nextAttemptAt: null });

  const out = await postEvents(c, buildPayload(row, e as Eligible, c.validateOnly));
  const common = { httpStatus: out.status, providerResponse: out.body ? out.body.slice(0, 300) : undefined, validateOnly: c.validateOnly };
  if (out.ok) {
    return finish(c.validateOnly ? 'validated' : 'delivered', { ...common, deliveredAt: c.validateOnly ? undefined : now, lastError: out.duplicate ? 'OpenAI already had this event (409)' : '', nextAttemptAt: null });
  }
  const tooOld = (at: number) => at - new Date(row.eventTime).getTime() > MAX_AGE_MS;
  if (out.retryable && row.attempts <= c.maxRetries) {
    const next = now.getTime() + backoffMs(row.attempts, out.retryAfterMs);
    if (!tooOld(next)) return finish('retry_scheduled', { ...common, lastError: out.error, nextAttemptAt: new Date(next) });
    return finish('failed', { ...common, lastError: `${out.error} — a retry would pass OpenAI’s 7-day limit`, nextAttemptAt: null });
  }
  return finish('failed', { ...common, lastError: out.retryable ? `${out.error} — gave up after ${row.attempts} attempt(s)` : out.error, nextAttemptAt: null });
}

/** Worker tick: send what is due for the configured institute. Returns how many rows were handled. */
export async function processDueConversions(limit = PER_TICK): Promise<number> {
  const c = config();
  if (!c.enabled || configProblems(c).length) return 0;
  let n = 0;
  for (; n < limit; n++) {
    const row = await claimNext(c.tenantId);
    if (!row) break;
    try { await sendClaimed(row); } catch (err: any) {
      console.error('[OPENAI-ADS] send error:', scrub(err?.message, c));
      // Leave it to the stuck-claim recovery (lockedUntil) rather than guess.
    }
  }
  return n;
}

// ─────────────────────────── admin ───────────────────────────

export interface ConversionStatusView {
  configuredForThisInstitute: boolean;
  enabled: boolean;
  validateOnly: boolean;
  pixelId: string;
  credentialConfigured: boolean;
  problems: string[];
  counts: Record<AdConversionStatus, number>;
  retries: number;
  lastDelivered?: { at?: Date; eventId: string };
  lastFailed?: { at?: Date; eventId: string; error?: string };
}

export async function statusFor(tenantId: string): Promise<ConversionStatusView> {
  const c = config();
  const mine = !!c.tenantId && c.tenantId === String(tenantId);
  const counts = Object.fromEntries(AD_CONVERSION_STATUSES.map((s) => [s, 0])) as Record<AdConversionStatus, number>;
  let retries = 0;
  let lastDelivered: ConversionStatusView['lastDelivered'];
  let lastFailed: ConversionStatusView['lastFailed'];
  if (mine) {
    const t = oid(tenantId);
    const agg: any[] = await AdConversion.aggregate([
      { $match: { tenantId: t, provider: 'openai' } },
      { $group: { _id: '$status', n: { $sum: 1 }, retries: { $sum: { $max: [0, { $subtract: ['$attempts', 1] }] } } } },
    ]);
    for (const g of agg) { counts[g._id as AdConversionStatus] = g.n; retries += g.retries; }
    const d: any = await AdConversion.findOne({ tenantId: t, provider: 'openai', status: { $in: ['delivered', 'validated'] } }).sort({ lastAttemptAt: -1 }).select('eventId lastAttemptAt').lean();
    if (d) lastDelivered = { at: d.lastAttemptAt, eventId: d.eventId };
    const f: any = await AdConversion.findOne({ tenantId: t, provider: 'openai', status: 'failed' }).sort({ lastAttemptAt: -1 }).select('eventId lastAttemptAt lastError').lean();
    if (f) lastFailed = { at: f.lastAttemptAt, eventId: f.eventId, error: f.lastError };
  }
  return {
    configuredForThisInstitute: mine,
    enabled: mine && c.enabled,
    validateOnly: c.validateOnly,
    pixelId: mine ? maskPixel(c.pixelId) : '',
    credentialConfigured: mine && c.apiKey.length >= 16,
    problems: mine ? configProblems(c) : ['This institute is not the one configured for OpenAI Ads.'],
    counts, retries, lastDelivered, lastFailed,
  };
}

/** Delivery history — no references, no personal data. */
export async function listConversions(tenantId: string, q: { status?: string; leadId?: string; page?: number; limit?: number } = {}) {
  const filter: any = { tenantId: oid(tenantId), provider: 'openai' };
  if (q.status && (AD_CONVERSION_STATUSES as string[]).includes(q.status)) filter.status = q.status;
  if (q.leadId && mongoose.Types.ObjectId.isValid(q.leadId)) filter.leadId = oid(q.leadId);
  const limit = clamp(q.limit || 50, 1, 200);
  const page = Math.max(1, Math.floor(q.page || 1));
  const [rows, total] = await Promise.all([
    AdConversion.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .select('leadId eventId eventType eventTime status attempts nextAttemptAt lastAttemptAt deliveredAt validateOnly httpStatus lastError queuedBy createdAt').lean(),
    AdConversion.countDocuments(filter),
  ]);
  return { rows, total, page, limit };
}

/**
 * Admin retry: failed (or validation-only) rows go back in the queue with their SAME event id, if
 * still inside OpenAI's 7-day limit. `id` = one row; none = every failed row.
 */
export async function retry(tenantId: string, id?: string, now = new Date()): Promise<number> {
  const filter: any = { tenantId: oid(tenantId), provider: 'openai', eventTime: { $gte: new Date(now.getTime() - MAX_AGE_MS) } };
  if (id) {
    if (!mongoose.Types.ObjectId.isValid(id)) return 0;
    filter._id = oid(id);
    filter.status = { $in: ['failed', 'validated', 'skipped'] };
  } else filter.status = 'failed';
  const r = await AdConversion.updateMany(filter, { $set: { status: 'pending', attempts: 0, nextAttemptAt: now, lockedUntil: null, lastError: '' } });
  return r.modifiedCount || 0;
}

/**
 * "Validate configuration": one validation-only request with a made-up event id and no click
 * reference. OpenAI validates without storing it, so it can never count as a conversion.
 */
export async function validateConfiguration(tenantId: string): Promise<{ ok: boolean; message: string; httpStatus?: number }> {
  const c = config();
  if (!c.tenantId || c.tenantId !== String(tenantId)) return { ok: false, message: 'This institute is not the one configured for OpenAI Ads.' };
  const p = configProblems(c);
  if (p.length) return { ok: false, message: p.join(' ') };
  const out = await postEvents(c, {
    validate_only: true,
    events: [{ id: `cb-config-check-${Date.now()}`, type: 'lead_created', timestamp_ms: Date.now(), source_url: 'https://www.codebegun.com/', action_source: 'web', data: { type: 'customer_action' } }],
  });
  return out.ok
    ? { ok: true, message: 'OpenAI accepted a validation-only test event. Nothing was stored.', httpStatus: out.status }
    : { ok: false, message: `OpenAI refused the test event: ${out.error}`, httpStatus: out.status };
}
