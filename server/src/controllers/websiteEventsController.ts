import { Request, Response, NextFunction } from 'express';
import Tenant from '../models/Tenant';
import { ingestBatch, trackingKeyKind, MAX_BODY_BYTES } from '../services/websiteTracking/ingest';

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
