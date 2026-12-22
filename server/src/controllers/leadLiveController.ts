import { Response } from 'express';
import { AuthenticatedRequest } from '../types';
import { buildLeadScopeFilter } from '../middleware/leadScope';
import { liveSnapshot } from '../services/leadLive';
import { tvSnapshot, tvSettings, saveTvSettings } from '../services/leadLiveTv';

/**
 * GET /api/v1/leads/live — the Live Leads Dashboard, limited to the viewer's own lead scope.
 * ?tv=1 adds what the TV slides need (services/leadLiveTv); the normal page does not ask for it.
 */
export async function getLeadLive(req: AuthenticatedRequest, res: Response) {
  try {
    const scope = await buildLeadScopeFilter(req);
    const viewer = { id: String(req.user!.id), personal: Object.keys(scope).length > 0 };
    const data = String(req.query.tv || '') === '1'
      ? await tvSnapshot(req.tenantId, scope, viewer)
      : await liveSnapshot(req.tenantId, scope, viewer);
    res.json({ success: true, data });
  } catch (e: any) {
    console.error('[lead-live]', e?.message);
    res.status(500).json({ success: false, message: 'Could not load the live dashboard' });
  }
}

/** GET /api/v1/leads/live/tv-settings */
export async function getLeadLiveTvSettings(req: AuthenticatedRequest, res: Response) {
  try {
    res.json({ success: true, data: await tvSettings(req.tenantId) });
  } catch (e: any) {
    res.status(500).json({ success: false, message: 'Could not load the TV settings' });
  }
}

/** PUT /api/v1/leads/live/tv-settings (manage_leads) */
export async function putLeadLiveTvSettings(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ success: false, message: 'Send the settings as an object' });
    res.json({ success: true, data: await saveTvSettings(req.tenantId, req.body, req.user?.id) });
  } catch (e: any) {
    res.status(500).json({ success: false, message: 'Could not save the TV settings' });
  }
}
