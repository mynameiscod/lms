import { Request, Response, NextFunction } from 'express';
import Tenant from '../models/Tenant';
import { ingestBatch, trackingKeyKind, MAX_BODY_BYTES } from '../services/websiteTracking/ingest';
import { cleanTrackingId, deleteVisitorData } from '../services/websiteTracking/link';
import { WebVisitor } from '../models/WebTracking';
import Lead from '../models/Lead';
import { withdrawLeadAdConsent } from '../services/adAttribution';
import { parseConsent } from '../services/metaWebsiteTracking';

/** Every lead this visitor is linked to (the visitor row, or the id saved with an enquiry). */
async function leadsOfVisitor(tenantId: string, visitorId: string): Promise<string[]> {
  const v: any = await WebVisitor.findOne({ tenantId, visitorId }).select('leadId').lean();
  const leads: any[] = await Lead.find({ tenantId, $or: [{ visitorId }, { 'attribution.visitorId': visitorId }] }).select('_id').limit(20).lean();
  return [...new Set([...(v?.leadId ? [String(v.leadId)] : []), ...leads.map((l) => String(l._id))])];
}

/**
 * POST /api/v1/public/:tenantSlug/website-events (spec "Website Visitor Tracking — LMS Spec").
 * Called only by the website's server relay: a browser (any Origin header) is refused, there is no
 * CORS. The order: browser? → key (401) → rate limit (429, in the route) → size (413) → the batch.
 */

/** No browser, and a valid X-Tracking-Key. Runs before the rate limit, so wrong keys never count. */
export function requireTrackingKey(req: Request, res: Response, next: NextFunction) {
  if (req.headers.origin) return res.status(403).json({ error: 'Browser calls are not allowed — send events through the website server' });
  const kind = trackingKeyKind(req.headers['x-tracking-key']);
  if (!kind) return res.status(401).json({ error: 'Missing or wrong X-Tracking-Key' });
  (req as any).trackingKind = kind;
  return next();
}

const tenantCache = new Map<string, { at: number; id: string | null }>();
async function tenantIdOf(slug: string): Promise<string | null> {
  const c = tenantCache.get(slug);
  if (c && Date.now() - c.at < 5 * 60_000) return c.id;
  const t: any = await Tenant.findOne({ slug, isActive: true }).select('_id').lean();
  const id = t ? String(t._id) : null;
  tenantCache.set(slug, { at: Date.now(), id });
  return id;
}

export async function receiveWebsiteEvents(req: Request, res: Response) {
  try {
    const size = ((req as any).rawBody as Buffer | undefined)?.length ?? Number(req.headers['content-length'] || 0);
    if (size > MAX_BODY_BYTES) return res.status(413).json({ error: 'The body is larger than 64 KB — send fewer events per batch' });
    if (!req.is('application/json')) return res.status(400).json({ error: 'Content-Type must be application/json' });
    const tenantId = await tenantIdOf(String(req.params.tenantSlug || ''));
    if (!tenantId) return res.status(404).json({ error: 'Unknown institute' });
    const r = await ingestBatch(tenantId, req.body, { test: (req as any).trackingKind === 'test' });
    return res.status(r.status).json(r.body);
  } catch (e: any) {
    console.error('[website-events]', e?.message);
    return res.status(500).json({ error: 'Could not store the events — retry later' });
  }
}

/**
 * DELETE /api/v1/public/:tenantSlug/website-visitors/:visitorId — a visitor's delete request,
 * sent by the website's server (same key, no browser). Removes the visitor, sessions and events.
 * The test key can only delete test data.
 */
export async function deleteWebsiteVisitor(req: Request, res: Response) {
  try {
    const tenantId = await tenantIdOf(String(req.params.tenantSlug || ''));
    if (!tenantId) return res.status(404).json({ error: 'Unknown institute' });
    const visitorId = cleanTrackingId(req.params.visitorId);
    if (!visitorId) return res.status(400).json({ error: 'visitorId must be 1 to 64 letters, digits, _ . : or -' });
    if ((req as any).trackingKind === 'test') {
      const real = await WebVisitor.exists({ tenantId, visitorId, test: { $ne: true } });
      if (real) return res.status(403).json({ error: 'The test key can only delete test data' });
    }
    // A delete request also ends advertising measurement for the leads this visitor became.
    await withdrawLeadAdConsent(tenantId, await leadsOfVisitor(tenantId, visitorId));
    const deleted = await deleteVisitorData(tenantId, [visitorId]);
    return res.json({ deleted });
  } catch (e: any) {
    console.error('[website-visitors delete]', e?.message);
    return res.status(500).json({ error: 'Could not delete — retry later' });
  }
}

/**
 * POST /api/v1/public/:tenantSlug/website-consent — the visitor changed their consent (website
 * server, same key, no browser). Withdrawing advertising measurement deletes OpenAI's references
 * for every lead this visitor is linked to, and queued conversions for them are not sent.
 * Body: { visitorId, consent: { adMeasurement: boolean, analytics?: boolean, version } }
 */
export async function receiveWebsiteConsent(req: Request, res: Response) {
  try {
    const tenantId = await tenantIdOf(String(req.params.tenantSlug || ''));
    if (!tenantId) return res.status(404).json({ error: 'Unknown institute' });
    const b = req.body || {};
    const visitorId = cleanTrackingId(b.visitorId);
    if (!visitorId) return res.status(400).json({ error: 'visitorId must be 1 to 64 letters, digits, _ . : or -' });
    const ad = parseConsent(b.consent?.adMeasurement);
    if (ad === undefined) return res.status(400).json({ error: 'consent.adMeasurement (boolean) is required' });
    if (ad) return res.json({ ok: true, leads: 0, withdrawn: 0 }); // granting applies to the next enquiry; nothing to undo
    const leads = await leadsOfVisitor(tenantId, visitorId);
    const withdrawn = await withdrawLeadAdConsent(tenantId, leads);
    return res.json({ ok: true, leads: leads.length, withdrawn });
  } catch (e: any) {
    console.error('[website-consent]', e?.message);
    return res.status(500).json({ error: 'Could not save the consent change — retry later' });
  }
}
