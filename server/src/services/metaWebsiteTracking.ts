/**
 * What a website form submission carries for Meta (see docs/integration/website-meta-tracking-spec.md).
 *
 * The website sends, next to the form fields:
 *   fbp          the _fbp cookie                      fb.1.1700000000000.1234567890
 *   fbc          the _fbc cookie, or                  fb.1.1700000000000.IwAR...
 *   fbclid       the fbclid from the landing URL (turned into fbc when there is no _fbc)
 *   adConsent    the visitor's advertising-cookie choice (true / false)
 *   leadEventId  the eventID the browser pixel (and the website's server) used for its "Lead" event,
 *                so Meta counts one lead (older name: metaEventId)
 *   pageUrl      the page the form was on
 * IP and browser are read from the request itself (the browser posts straight to us; trust proxy is set).
 */
import { Request } from 'express';
import { IMetaWebTracking } from '../models/Lead';

const clip = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);

const FBP_RE = /^fb\.\d\.\d{10,14}\.\d{1,20}$/;
const FBC_RE = /^fb\.\d\.\d{10,14}\.[A-Za-z0-9_\-.]{4,400}$/;
const FBCLID_RE = /^[A-Za-z0-9_\-.]{4,400}$/;
const EVENT_ID_RE = /^[A-Za-z0-9_.:-]{6,100}$/;

/** true / false from a JSON boolean or a multipart string; undefined when the website did not say. */
export function parseConsent(v: unknown): boolean | undefined {
  if (v === true || v === false) return v;
  const s = String(v ?? '').trim().toLowerCase();
  if (['true', '1', 'yes', 'granted'].includes(s)) return true;
  if (['false', '0', 'no', 'denied'].includes(s)) return false;
  return undefined;
}

/**
 * The tracking block for a lead, or undefined when the request carries nothing of it at all
 * (an old website build, a manual post). `now` is injectable for tests.
 */
export function websiteTrackingFrom(req: Pick<Request, 'ip' | 'headers'> & { body?: any }, now = new Date()): IMetaWebTracking | undefined {
  const b = req.body || {};
  const fbp = clip(b.fbp, 200);
  let fbc = clip(b.fbc, 500);
  const fbclid = clip(b.fbclid, 400);
  if (!FBC_RE.test(fbc)) fbc = FBCLID_RE.test(fbclid) ? `fb.1.${now.getTime()}.${fbclid}` : '';
  const adConsent = parseConsent(b.adConsent);

  // Only a website that knows about this spec sends any of these; without them we store nothing,
  // so an old form's leads stay exactly as before.
  if (!FBP_RE.test(fbp) && !fbc && adConsent === undefined) return undefined;

  return {
    ...(FBP_RE.test(fbp) ? { fbp } : {}),
    ...(fbc ? { fbc } : {}),
    clientIp: clip(req.ip, 64) || undefined,
    userAgent: clip(req.headers?.['user-agent'], 500) || undefined,
    pageUrl: clip(b.pageUrl, 500) || clip(req.headers?.referer, 500) || undefined,
    ...(adConsent !== undefined ? { adConsent } : {}),
    capturedAt: now,
  };
}

/**
 * The Meta event id for this enquiry's "Lead", when the website sent a usable one. The website sends
 * `leadEventId` (2026-12-24): the same value is the pixel's eventID and the event_id of the website's
 * own server-side Lead, so with ours Meta counts the lead once. `metaEventId` (the older spec name,
 * never sent by the live site) is still read as a fallback.
 */
export function browserEventId(body: any): string | undefined {
  for (const v of [body?.leadEventId, body?.metaEventId]) {
    const id = clip(v, 100);
    if (EVENT_ID_RE.test(id)) return id;
  }
  return undefined;
}
