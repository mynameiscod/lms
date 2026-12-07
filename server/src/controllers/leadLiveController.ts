import { Response } from 'express';
import { AuthenticatedRequest } from '../types';
import { buildLeadScopeFilter } from '../middleware/leadScope';
import { liveSnapshot } from '../services/leadLive';

/** GET /api/v1/leads/live — the Live Leads Dashboard, limited to the viewer's own lead scope. */
export async function getLeadLive(req: AuthenticatedRequest, res: Response) {
  try {
    const scope = await buildLeadScopeFilter(req);
    const data = await liveSnapshot(req.tenantId, scope, { id: String(req.user!.id), personal: Object.keys(scope).length > 0 });
    res.json({ success: true, data });
  } catch (e: any) {
    console.error('[lead-live]', e?.message);
    res.status(500).json({ success: false, message: 'Could not load the live dashboard' });
  }
}
