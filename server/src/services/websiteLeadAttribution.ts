/**
 * The ad details the website sends with an enquiry (POST /public/:tenantSlug/website-lead), 2026-12-24.
 *
 *   utm_source / utm_medium / utm_campaign / utm_content / utm_term   which ad brought the visitor
 *   gclid, gbraid, wbraid (Google), fbclid (Meta), oppref (ChatGPT)   ad click ids
 *   degree, graduationYear                                            the same names course-lead uses
 *   leadEventId                                                       one id per enquiry; a repeat of it
 *                                                                     ("Try again") must not count twice
 *
 * Every field is optional and anything unusable is dropped, never rejected: the website retries a
 * failed enquiry without these fields, so a 400 here would only lose the campaign.
 */

/** Click ids are matched by the ad platforms on the exact value: stored as received (no trim, no case change). */
export const CLICK_ID_KEYS = ['gclid', 'gbraid', 'wbraid', 'fbclid', 'oppref'] as const;
export type ClickIdKey = typeof CLICK_ID_KEYS[number];
export type ClickIds = Partial<Record<ClickIdKey, string>>;

export interface WebsiteAdFields {
  utm: { source?: string; medium?: string; campaign?: string; content?: string; term?: string };
  clickIds: ClickIds;
  degree?: string;
  graduationYear?: number;
  leadEventId?: string;
}

const CLICK_ID_MAX = 1000;
const EVENT_ID_RE = /^[A-Za-z0-9_.:-]{1,120}$/;

const text = (v: unknown, n: number): string | undefined => {
  if (typeof v !== 'string' && typeof v !== 'number') return undefined;
  const s = String(v).trim().slice(0, n);
  return s || undefined;
};

/** A click id as sent, or undefined when it is not a plain string we can keep whole. */
function clickId(v: unknown): string | undefined {
  if (typeof v !== 'string' || !v.length || v.length > CLICK_ID_MAX) return undefined;
  // Control characters mean a broken value, not a click id; anything else is kept byte for byte.
  if (/[\u0000-\u001f\u007f]/.test(v)) return undefined;
  return v;
}

export function graduationYearFrom(v: unknown, now = new Date()): number | undefined {
  const n = Number(String(v ?? '').trim());
  return Number.isInteger(n) && n >= 1980 && n <= now.getFullYear() + 6 ? n : undefined;
}

export function websiteAdFieldsFrom(body: any, now = new Date()): WebsiteAdFields {
  const b = body || {};
  const clickIds: ClickIds = {};
  for (const k of CLICK_ID_KEYS) {
    const v = clickId(b[k]);
    if (v) clickIds[k] = v;
  }
  const id = text(b.leadEventId, 120);
  return {
    utm: {
      source: text(b.utm_source, 100), medium: text(b.utm_medium, 100), campaign: text(b.utm_campaign, 200),
      content: text(b.utm_content, 200), term: text(b.utm_term, 200),
    },
    clickIds,
    degree: text(b.degree, 100),
    graduationYear: graduationYearFrom(b.graduationYear, now),
    leadEventId: id && EVENT_ID_RE.test(id) ? id : undefined,
  };
}

/** `test: true` (or "true" from a form post): check the enquiry, save nothing. */
export const isTestEnquiry = (body: any): boolean => body?.test === true || String(body?.test ?? '').toLowerCase() === 'true';

/* ── Which source a website enquiry gets ───────────────────────────────────────────────────── */

export const GOOGLE_ADS_SOURCE = 'google_ads';
const GOOGLE_CLICK_KEYS = ['gclid', 'gbraid', 'wbraid'] as const;
const GOOGLE_UTM_SOURCE = /^(google|adwords|google[\s_-]?ads)$/i;
/** Paid traffic only: `utm_source=google&utm_medium=organic` is not an ad. */
const PAID_MEDIUM = /^(cpc|ppc|paid|paid[\s_-]?(search|social|media)|sem|search|display|video|youtube|pmax|performance[\s_-]?max|cpm)$/i;

/** Query values of a page URL (gclid and utm_* stay in the address bar when the page sends nothing else). */
function urlParams(raw: unknown): URLSearchParams | null {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s || s.length > 4000) return null;
  try { return new URL(s).searchParams; } catch { return null; }
}

const URL_TAG_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', ...CLICK_ID_KEYS] as const;

/**
 * The form fields, with any ad tag the form left out taken from the page address (2026-12-30).
 * Some pages send the enquiry without the utm_* fields while the address bar still has them
 * (?utm_campaign=fde_hyderabad&gclid=…), so the lead came in as Google Ads with no campaign and
 * never showed under its campaign. A value the form did send always wins.
 */
export function withUrlTags(body: any, ...urls: unknown[]): any {
  const out: any = { ...(body || {}) };
  const lists = urls.map(urlParams).filter(Boolean) as URLSearchParams[];
  for (const k of URL_TAG_KEYS) {
    if (typeof out[k] === 'string' && out[k].trim()) continue;
    for (const q of lists) { const v = q.get(k); if (v && v.trim()) { out[k] = v; break; } }
  }
  return out;
}

/**
 * Did this website enquiry come from clicking a Google ad? (2026-12-28)
 *
 * Yes when Google's click id is there (gclid / gbraid / wbraid — Google adds one to every ad click
 * when auto-tagging is on), or the ad's UTM tags say google + a paid medium. Read from the form
 * fields and from the page URL the form was sent from, because some pages only pass the URL.
 * Anything else — someone typing the address, a Google search result, a Meta ad — is not a Google ad.
 */
export function isGoogleAdVisit(body: any, ...urls: unknown[]): boolean {
  const b = body || {};
  const lists = [null, ...urls.map(urlParams)];
  for (const q of lists) {
    const get = (k: string) => (q ? q.get(k) : b[k]);
    if (GOOGLE_CLICK_KEYS.some((k) => { const v = get(k); return typeof v === 'string' && v.trim().length > 0; })) return true;
    const src = String(get('utm_source') ?? '').trim();
    const med = String(get('utm_medium') ?? '').trim();
    if (GOOGLE_UTM_SOURCE.test(src) && PAID_MEDIUM.test(med)) return true;
  }
  return false;
}

/* ── ChatGPT (2026-12-30) ──────────────────────────────────────────────────────────────────── */

export const CHATGPT_ADS_SOURCE = 'chatgpt_ads';
/** utm_source values that mean ChatGPT / OpenAI. */
export const CHATGPT_UTM_SOURCE = /^(chatgpt(\.com)?|chat\.openai\.com|openai(\.com)?|chatgpt[\s_-]?ads|openai[\s_-]?ads)$/i;
const CHATGPT_HOST = /(^|\.)(chatgpt\.com|chat\.openai\.com)$/i;

/**
 * Did this enquiry come from clicking an ad in ChatGPT? Yes when ChatGPT's ad click id is there
 * (oppref), or the UTM tags say chatgpt/openai + a paid medium. Not when only
 * utm_source=chatgpt.com is there: ChatGPT adds that to ordinary links in its answers, so that is a
 * free visit (see cameViaChatGpt), not an ad.
 */
export function isChatGptAdVisit(body: any, ...urls: unknown[]): boolean {
  const b = body || {};
  for (const q of [null, ...urls.map(urlParams)]) {
    const get = (k: string) => (q ? q.get(k) : b[k]);
    const opp = get('oppref');
    if (typeof opp === 'string' && opp.trim()) return true;
    if (CHATGPT_UTM_SOURCE.test(String(get('utm_source') ?? '').trim()) && PAID_MEDIUM.test(String(get('utm_medium') ?? '').trim())) return true;
  }
  return false;
}

/**
 * A free (not paid) visit from ChatGPT: a ChatGPT answer linked to the site (utm_source=chatgpt.com),
 * or the browser says it came from chatgpt.com (`referrer` the website sends). The lead keeps its
 * normal source and gets the note "via ChatGPT".
 */
export function cameViaChatGpt(body: any, ...urls: unknown[]): boolean {
  if (isChatGptAdVisit(body, ...urls)) return false;
  const b = body || {};
  for (const q of [null, ...urls.map(urlParams)]) {
    const get = (k: string) => (q ? q.get(k) : b[k]);
    if (CHATGPT_UTM_SOURCE.test(String(get('utm_source') ?? '').trim())) return true;
  }
  for (const r of [b.referrer, b.document_referrer, b.documentReferrer]) {
    if (typeof r !== 'string' || !r.trim()) continue;
    try { if (CHATGPT_HOST.test(new URL(r.trim()).hostname)) return true; } catch { /* not a URL */ }
  }
  return false;
}

/** sourceDetails.via for a new website lead: "chatgpt" for a free ChatGPT visit, else nothing. */
export const websiteVia = (body: any, ...urls: unknown[]): { via?: 'chatgpt' } => (cameViaChatGpt(body, ...urls) ? { via: 'chatgpt' } : {});

/**
 * The source a NEW lead from a website form gets: "chatgpt_ads" from a ChatGPT ad, "google_ads" from a
 * Google ad, otherwise the form's own source ("website", "apply_page" ...). A lead that already exists
 * keeps the source it first came from; a later ad visit is a repeat enquiry with that campaign.
 */
export function websiteLeadSource(fallback: string, body: any, ...urls: unknown[]): string {
  const chatgpt = isChatGptAdVisit(body, ...urls);
  const google = isGoogleAdVisit(body, ...urls);
  // Both seen (e.g. ChatGPT's click id carried along on a Google ad link): the utm_source decides.
  if (chatgpt && google) return GOOGLE_UTM_SOURCE.test(firstUtmSource(body, ...urls)) ? GOOGLE_ADS_SOURCE : CHATGPT_ADS_SOURCE;
  return chatgpt ? CHATGPT_ADS_SOURCE : google ? GOOGLE_ADS_SOURCE : fallback;
}

/** The utm_source the form sent, else the first one in the page URLs. */
function firstUtmSource(body: any, ...urls: unknown[]): string {
  const own = String(body?.utm_source ?? '').trim();
  if (own) return own;
  for (const q of urls.map(urlParams)) { const v = q?.get('utm_source')?.trim(); if (v) return v; }
  return '';
}
