/**
 * Where a website enquiry came from — campaign attribution for leads (ChatGPT Ads, Google Ads,
 * Meta Ads, organic …). Contract: docs/integration/openai-ads-website-contract.md.
 *
 * The website sends one `attribution` object with each enquiry (website-lead, course-lead, demo book):
 *   consent      { analytics, adMeasurement, version } — advertising measurement is DENIED unless
 *                adMeasurement === true. The enquiry itself never depends on consent.
 *   firstTouch   the visitor's first landing (kept by the website), never overwritten here
 *   lastTouch    the landing that led to this enquiry
 *   openai       { oppref, obref? } — OpenAI's click reference from the landing URL's `oppref`
 *                parameter (obref optional; no Pixel in the first release). Stored ONLY with
 *                adMeasurement consent, in their own collection (LeadAdIdentifier), never on the lead.
 *
 * The lead keeps `source: 'website'` (lead assignment rules and workflow triggers match on it); the
 * acquisition channel lives in `lead.attribution.channel`. Nothing here throws into the enquiry: a
 * tracking problem must never lose a lead.
 */
import mongoose from 'mongoose';
import Lead, { ILeadAttribution, IAttributionTouch, AcquisitionChannel } from '../models/Lead';
import LeadAdIdentifier from '../models/LeadAdIdentifier';
import { parseConsent } from './metaWebsiteTracking';
import { queueLeadConversion } from './openAiConversionService';

export type { AcquisitionChannel };

export const CHANNEL_LABELS: Record<AcquisitionChannel, string> = {
  chatgpt_ads: 'ChatGPT Ads',
  chatgpt_organic: 'ChatGPT (organic)',
  google_ads: 'Google Ads',
  meta_ads: 'Meta Ads',
  organic_search: 'Organic search',
  organic_social: 'Social (organic)',
  whatsapp: 'WhatsApp',
  email: 'Email',
  other_ads: 'Other ads',
  referral: 'Other website',
  direct: 'Direct',
  unknown: 'Not known',
};
export const CHANNELS = Object.keys(CHANNEL_LABELS) as AcquisitionChannel[];

/** OpenAI's references are kept for 35 days: the 30-day click window plus a margin. */
export const AD_IDENTIFIER_KEEP_DAYS = 35;

const DAY = 86_400_000;
const clip = (v: unknown, n: number) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, n) : '');
const OWN_SITE = /(^|\.)codebegun\.com$/i;
const PAID_MEDIUM = /^(cpc|ppc|paid|paid[_-]?(search|social|media)?|ads?|display|cpm|cpv|sponsored|banner|retargeting|remarketing)$/i;
const SEARCH = /(^|\.)(google|bing|yahoo|duckduckgo|yandex|baidu|ecosia|search\.brave)\./i;
const SOCIAL = /(^|\.)(facebook|fb|instagram|linkedin|lnkd|youtube|youtu|t|twitter|x|reddit|quora|pinterest|threads)\.(com|in|be|co|net)$/i;
const CHATGPT_HOST = /(^|\.)(chatgpt\.com|chat\.openai\.com|openai\.com)$/i;
const CHATGPT_SOURCE = /^(chatgpt(\.com)?|openai|chat\.openai\.com|chatgpt[_-]?ads|openai[_-]?ads)$/i;
const GOOGLE_SOURCE = /^(google|google[_-]?ads|adwords|gads)$/i;
const META_SOURCE = /^(facebook|fb|instagram|ig|meta|meta[_-]?ads|facebook[_-]?ads|an|audience[_-]?network|messenger)$/i;

/** An opaque reference from OpenAI (oppref / obref): printable, no spaces; kept exactly as sent. */
export function cleanRef(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return /^[\x21-\x7E]+$/.test(v) && v.length <= max ? v : '';
}

const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };

/**
 * A URL safe to store: http(s) only, no login part or #fragment, and only the utm_* query parameters
 * (everything else — names, phones, click ids, OpenAI references — is dropped). '' when unusable.
 */
export function sanitizeUrl(raw: unknown, max = 500): string {
  const s = clip(raw, 2000);
  if (!s) return '';
  let u: URL;
  try { u = new URL(s); } catch { return ''; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
  const keep = new URLSearchParams();
  u.searchParams.forEach((v, k) => { if (/^utm_[a-z_]{2,20}$/i.test(k) && v.length <= 200) keep.append(k.toLowerCase(), v); });
  const q = keep.toString();
  return `${u.protocol}//${u.host}${u.pathname}${q ? `?${q}` : ''}`.slice(0, max);
}

/** The referring page: origin and path only (a search query or token in it is not ours to keep). */
export function sanitizeReferrer(raw: unknown): string {
  const s = clip(raw, 2000);
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    return `${u.protocol}//${u.host}${u.pathname}`.slice(0, 300);
  } catch { return ''; }
}

export interface TouchSignals {
  source?: string; medium?: string; referrer?: string; landingUrl?: string;
  hasOppref?: boolean; hasGclid?: boolean; hasFbclid?: boolean;
}

/**
 * The acquisition channel of one landing.
 * ChatGPT Ads needs OpenAI's click reference, or ChatGPT as utm_source with a paid medium — a
 * chatgpt.com referral (ChatGPT tags its own citations utm_source=chatgpt.com) is organic.
 */
export function classifyTouch(t: TouchSignals): AcquisitionChannel {
  const source = clip(t.source, 100).toLowerCase();
  const medium = clip(t.medium, 100).toLowerCase();
  const paid = PAID_MEDIUM.test(medium);
  const ref = hostOf(clip(t.referrer, 2000));
  const external = ref && !OWN_SITE.test(ref) ? ref : '';

  if (t.hasOppref) return 'chatgpt_ads';
  if (CHATGPT_SOURCE.test(source)) return paid || /ads$/.test(source) ? 'chatgpt_ads' : 'chatgpt_organic';
  if (t.hasGclid || (GOOGLE_SOURCE.test(source) && (paid || /ads$/.test(source)))) return 'google_ads';
  if (t.hasFbclid && !source) return 'meta_ads';
  if (META_SOURCE.test(source)) return paid || /ads$/.test(source) || t.hasFbclid ? 'meta_ads' : 'organic_social';
  if (/whatsapp|^wa$/.test(source) || /(^|\.)(whatsapp\.com|wa\.me)$/.test(external)) return 'whatsapp';
  if (/^(e-?mail|newsletter)$/.test(source) || /^e-?mail$/.test(medium)) return 'email';
  if (source) {
    if (paid) return 'other_ads';
    if (GOOGLE_SOURCE.test(source) || /^(bing|yahoo|duckduckgo)$/.test(source)) return 'organic_search';
    return medium === 'social' ? 'organic_social' : 'referral';
  }
  if (external) {
    if (CHATGPT_HOST.test(external)) return 'chatgpt_organic';
    if (SEARCH.test(`${external}.`) || SEARCH.test(external)) return 'organic_search';
    if (SOCIAL.test(external)) return 'organic_social';
    return 'referral';
  }
  return 'direct';
}

const bool = (v: unknown) => v === true || v === 'true' || v === 1 || v === '1';

/** One landing as the website described it, cleaned. undefined when it says nothing usable. */
export function cleanTouch(raw: any, now = new Date()): IAttributionTouch | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const landingUrl = sanitizeUrl(raw.landingUrl ?? raw.landingPage ?? raw.url);
  const fromUrl = (k: string) => { try { return landingUrl ? clip(new URL(landingUrl).searchParams.get(k), 200) : ''; } catch { return ''; } };
  const pick = (k: string, n = 200) => clip(raw[`utm_${k}`] ?? raw[k] ?? raw.utm?.[k], n) || fromUrl(`utm_${k}`);
  const touch: IAttributionTouch = {
    source: pick('source', 100), medium: pick('medium', 100), campaign: pick('campaign'), content: pick('content'), term: pick('term'),
    campaignId: pick('id', 100),
    landingUrl, referrer: sanitizeReferrer(raw.referrer),
    hasOppref: bool(raw.hasOppref), hasGclid: bool(raw.hasGclid), hasFbclid: bool(raw.hasFbclid),
  };
  const at = new Date(raw.at ?? raw.ts ?? '');
  if (!Number.isNaN(at.getTime()) && at.getTime() <= now.getTime() + DAY && at.getTime() >= now.getTime() - 400 * DAY) touch.at = at;
  const said = touch.source || touch.medium || touch.campaign || touch.landingUrl || touch.referrer || touch.hasOppref || touch.hasGclid || touch.hasFbclid;
  if (!said) return undefined;
  touch.channel = classifyTouch(touch);
  // Drop empty strings so the stored touch is small and readable.
  for (const k of Object.keys(touch) as (keyof IAttributionTouch)[]) if (touch[k] === '' || touch[k] === false) delete touch[k];
  return touch;
}

export interface ParsedAttribution {
  /** What goes on the lead (no advertising identifiers). undefined = the request said nothing at all. */
  attribution?: ILeadAttribution;
  /** OpenAI's references — present only with advertising measurement consent. */
  openai?: { oppref?: string; obref?: string };
  /** The visitor's ids from the attribution block (or the old flat fields). */
  visitorId?: string; sessionId?: string;
}

/** The `attribution` object (JSON, or a JSON string in a multipart form) or undefined. */
function attributionBlock(body: any): any {
  const a = body?.attribution;
  if (a && typeof a === 'object' && !Array.isArray(a)) return a;
  if (typeof a === 'string' && a.length <= 8000) { try { const p = JSON.parse(a); return p && typeof p === 'object' && !Array.isArray(p) ? p : undefined; } catch { return undefined; } }
  return undefined;
}

const TRACK_ID = /^[A-Za-z0-9_.:-]{1,64}$/;

/**
 * Read an enquiry's attribution. Old website builds send only flat utm_* fields (and pageUrl):
 * those become the last touch, exactly as before, with consent denied.
 */
export function attributionFrom(body: any, opts: { form: string; courseKey?: string; now?: Date } = { form: 'website' }): ParsedAttribution {
  const now = opts.now || new Date();
  const b = body || {};
  const a = attributionBlock(b) || {};
  const c = a.consent && typeof a.consent === 'object' ? a.consent : {};
  // Default denied: only an explicit true counts. The flat field is for multipart forms.
  const adMeasurement = parseConsent(c.adMeasurement ?? b.adMeasurementConsent) === true;
  const analyticsSaid = parseConsent(c.analytics);
  const version = clip(c.version, 40);

  const flatTouch = cleanTouch({
    utm_source: b.utm_source, utm_medium: b.utm_medium, utm_campaign: b.utm_campaign, utm_content: b.utm_content, utm_term: b.utm_term, utm_id: b.utm_id,
    landingUrl: b.landingUrl ?? b.pageUrl,
  }, now);
  const lastTouch = cleanTouch(a.lastTouch, now) || flatTouch;
  const firstTouch = cleanTouch(a.firstTouch, now) || lastTouch;

  // Refused, not shortened: a 65-character id is not some other visitor's 64-character one.
  const trackId = (v: unknown) => (typeof v === 'string' && TRACK_ID.test(v.trim()) ? v.trim() : '');
  const visitorId = [a.visitorId, b.visitorId].map(trackId).find(Boolean);
  const sessionId = [a.sessionId, b.sessionId].map(trackId).find(Boolean);

  const o = a.openai && typeof a.openai === 'object' ? a.openai : {};
  const oppref = adMeasurement ? cleanRef(o.oppref ?? b.oppref, 1024) : '';
  const obref = adMeasurement ? cleanRef(o.obref ?? b.obref, 256) : '';

  const saidConsent = a.consent !== undefined || b.adMeasurementConsent !== undefined;
  if (!firstTouch && !lastTouch && !saidConsent && !visitorId) return {};

  // The lead's channel: the landing that brought this enquiry, unless that was a plain direct visit
  // and an earlier landing was not ("last non-direct click").
  const channel: AcquisitionChannel = lastTouch?.channel && lastTouch.channel !== 'direct'
    ? lastTouch.channel
    : firstTouch?.channel || lastTouch?.channel || 'unknown';

  const attribution: ILeadAttribution = {
    channel,
    ...(firstTouch ? { firstTouch } : {}),
    ...(lastTouch ? { lastTouch } : {}),
    consent: {
      adMeasurement,
      ...(analyticsSaid !== undefined ? { analytics: analyticsSaid } : {}),
      ...(version ? { version } : {}),
      ...(saidConsent ? { at: now } : {}),
    },
    form: clip(opts.form, 40),
    ...(opts.courseKey ? { courseKey: clip(opts.courseKey, 40) } : {}),
    ...(visitorId ? { visitorId } : {}),
    ...(sessionId ? { sessionId } : {}),
    hasOpenAiClick: !!oppref,
  };
  return { attribution, ...(oppref || obref ? { openai: { ...(oppref ? { oppref } : {}), ...(obref ? { obref } : {}) } } : {}), visitorId, sessionId };
}

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));

/**
 * Save an enquiry's attribution on its lead. New lead: everything. Repeat enquiry: the first touch
 * and the acquisition channel stay as they were; the latest touch and consent are updated, and a
 * withdrawn advertising consent removes OpenAI's references. Never throws.
 */
export async function applyAttribution(tenantId: any, leadId: any, parsed: ParsedAttribution, o: { isNew: boolean; pageUrl?: string; now?: Date }): Promise<void> {
  const a = parsed.attribution;
  if (!a) return;
  const now = o.now || new Date();
  const t = oid(tenantId); const l = oid(leadId);
  try {
    if (o.isNew) {
      await Lead.updateOne({ _id: l, tenantId: t }, { $set: { attribution: { ...a, enquiryAt: now, lastEnquiryAt: now } } });
    } else {
      const set: Record<string, any> = { 'attribution.lastEnquiryAt': now, 'attribution.form': a.form };
      if (a.lastTouch) { set['attribution.lastTouch'] = a.lastTouch; set['attribution.latestChannel'] = a.lastTouch.channel; }
      if (a.consent?.at) set['attribution.consent'] = a.consent;
      if (a.visitorId) set['attribution.visitorId'] = a.visitorId;
      if (a.sessionId) set['attribution.sessionId'] = a.sessionId;
      await Lead.updateOne({ _id: l, tenantId: t }, { $set: set });
      // Leads from before attribution existed get their channel and first touch once.
      await Lead.updateOne({ _id: l, tenantId: t, 'attribution.channel': { $exists: false } }, {
        $set: { 'attribution.channel': a.channel, ...(a.firstTouch ? { 'attribution.firstTouch': a.firstTouch } : {}), 'attribution.enquiryAt': now },
      });
    }
    if (a.consent?.at && !a.consent.adMeasurement) {
      await withdrawLeadAdConsent(t, [l], now);
    } else if (parsed.openai?.oppref || parsed.openai?.obref) {
      // A repeat enquiry keeps the first click reference; only a new lead can ever be a conversion.
      await LeadAdIdentifier.updateOne(
        { tenantId: t, leadId: l, provider: 'openai' },
        {
          $setOnInsert: { ...parsed.openai, capturedAt: now, form: a.form, sourceUrl: a.lastTouch?.landingUrl || sanitizeUrl(o.pageUrl) || undefined },
          $set: { consentAt: now, consentVersion: a.consent?.version, expireAt: new Date(now.getTime() + AD_IDENTIFIER_KEEP_DAYS * DAY) },
          $unset: { withdrawnAt: 1 },
        },
        { upsert: true },
      );
      // OpenAI Ads: a new lead with a consented click reference → lead_created (PR B). Checks its own
      // eligibility (institute, switch, consent, 7 days) and never throws.
      if (o.isNew && parsed.openai?.oppref) await queueLeadConversion(tenantId, leadId, 'lead');
    }
  } catch (e: any) {
    console.error('[ad-attribution] could not save', e?.message);
  }
}

/** Advertising measurement withdrawn: OpenAI's references are deleted, the lead remembers the choice. */
export async function withdrawLeadAdConsent(tenantId: any, leadIds: any[], now = new Date()): Promise<number> {
  if (!leadIds.length) return 0;
  const t = oid(tenantId); const ids = leadIds.map(oid);
  await Lead.updateMany({ tenantId: t, _id: { $in: ids }, attribution: { $exists: true } }, {
    $set: { 'attribution.consent.adMeasurement': false, 'attribution.consent.withdrawnAt': now, 'attribution.hasOpenAiClick': false },
  });
  const r = await LeadAdIdentifier.updateMany({ tenantId: t, leadId: { $in: ids } }, {
    $set: { withdrawnAt: now }, $unset: { oppref: 1, obref: 1 },
  });
  return r.modifiedCount || 0;
}

/** Everything OpenAI-related for a lead, e.g. when the lead is deleted. */
export async function deleteLeadAdIdentifiers(tenantId: any, leadId: any): Promise<void> {
  await LeadAdIdentifier.deleteMany({ tenantId: oid(tenantId), leadId: oid(leadId) });
}
