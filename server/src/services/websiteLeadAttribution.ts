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
