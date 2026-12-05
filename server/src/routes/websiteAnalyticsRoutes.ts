import express, { Response } from 'express';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import { AuthenticatedRequest } from '../types';
import { dashboard, liveNow, popularClicks, filterOptions } from '../services/websiteTracking/reports';

/**
 * /api/v1/website-analytics — website visitor tracking, phase 3 (spec: admins and marketing see the
 * dashboard and popular clicks). The CRM switch "Website analytics" gates the whole prefix.
 */
const router = express.Router();
router.use(authMiddleware, tenantResolver, roleGuard(['view_website_analytics']));

const q = (req: AuthenticatedRequest, k: string) => (typeof req.query[k] === 'string' ? (req.query[k] as string) : undefined);
const send = (fn: (req: AuthenticatedRequest) => Promise<any>) => async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.json({ success: true, data: await fn(req) });
  } catch (e: any) {
    console.error('[website-analytics]', e?.message);
    res.status(500).json({ success: false, message: 'Could not load the website report' });
  }
};

router.get('/dashboard', send((req) => dashboard(req.tenantId, { from: q(req, 'from'), to: q(req, 'to'), source: q(req, 'source'), device: q(req, 'device'), city: q(req, 'city') })));
router.get('/live', send((req) => liveNow(req.tenantId)));
router.get('/clicks', send((req) => popularClicks(req.tenantId, { from: q(req, 'from'), to: q(req, 'to'), path: q(req, 'path') })));
router.get('/filters', send((req) => filterOptions(req.tenantId)));

export default router;
