import express, { Response } from 'express';
import multer from 'multer';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import { AuthenticatedRequest } from '../types';
import { dashboard, liveNow, popularClicks, filterOptions } from '../services/websiteTracking/reports';
import { performanceReport } from '../services/websiteTracking/performance';
import { adFunnel } from '../services/websiteTracking/adFunnel';
import { heatmapPoints, heatmapPages, saveShot, shotFile, deleteShot, cleanPagePath, cleanDevice, MAX_SHOT_BYTES } from '../services/websiteTracking/heatmap';

/**
 * /api/v1/website-analytics — website visitor tracking (phases 3–4). Spec roles: admins and marketing
 * see the dashboard, popular clicks and heatmap (view_website_analytics); admins and developers see
 * performance (view_website_performance). The CRM switch "Website analytics" gates the whole prefix.
 */
const router = express.Router();
router.use(authMiddleware, tenantResolver);
const analytics = roleGuard(['view_website_analytics']);
const performance = roleGuard(['view_website_performance']);
// Website & Advertising Funnel: website analytics people, or lead analytics people (it shows CRM leads too).
const funnel = roleGuard(['view_website_analytics', 'view_lead_analytics']);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_SHOT_BYTES, files: 1 } });

const q = (req: AuthenticatedRequest, k: string) => (typeof req.query[k] === 'string' ? (req.query[k] as string) : undefined);
const send = (fn: (req: AuthenticatedRequest) => Promise<any>) => async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.json({ success: true, data: await fn(req) });
  } catch (e: any) {
    if (e?.status) return res.status(e.status).json({ success: false, message: e.message });
    console.error('[website-analytics]', e?.message);
    return res.status(500).json({ success: false, message: 'Could not load the website report' });
  }
};

router.get('/dashboard', analytics, send((req) => dashboard(req.tenantId, { from: q(req, 'from'), to: q(req, 'to'), source: q(req, 'source'), device: q(req, 'device'), city: q(req, 'city') })));
router.get('/ad-funnel', funnel, send((req) => adFunnel(String(req.tenantId), { from: q(req, 'from'), to: q(req, 'to'), course: q(req, 'course'), channel: q(req, 'channel'), campaign: q(req, 'campaign'), landing: q(req, 'landing'), device: q(req, 'device'), abandonMinutes: Number(q(req, 'abandonMinutes')) || undefined })));
router.get('/live', analytics, send((req) => liveNow(req.tenantId)));
router.get('/clicks', analytics, send((req) => popularClicks(req.tenantId, { from: q(req, 'from'), to: q(req, 'to'), path: q(req, 'path') })));
router.get('/filters', analytics, send((req) => filterOptions(req.tenantId)));

// Heatmap: clicks on one page and device, over an uploaded full-page screenshot.
router.get('/heatmap/pages', analytics, send((req) => heatmapPages(req.tenantId)));
router.get('/heatmap', analytics, send(async (req) => {
  const p = cleanPagePath(q(req, 'path'));
  if (!p) throw Object.assign(new Error('Pick a page'), { status: 400 });
  return heatmapPoints(req.tenantId, { path: p, device: cleanDevice(q(req, 'device')), from: q(req, 'from'), to: q(req, 'to') });
}));
router.post('/heatmap/shots', analytics, (req: AuthenticatedRequest, res: Response) => {
  upload.single('image')(req, res, async (err: any) => {
    if (err) return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ success: false, message: err.code === 'LIMIT_FILE_SIZE' ? 'The image must be 10 MB or smaller' : 'Could not read the upload' });
    const p = cleanPagePath(req.body?.path); const device = cleanDevice(req.body?.device);
    const file = (req as any).file;
    if (!p || !device || !file) return res.status(400).json({ success: false, message: 'A page, a device and an image are needed' });
    try {
      const doc: any = await saveShot(req.tenantId, req.user?.id, p, device, file);
      return res.json({ success: true, data: { id: String(doc._id), path: doc.path, device: doc.deviceType, updatedAt: doc.updatedAt } });
    } catch (e: any) {
      return res.status(e?.status || 500).json({ success: false, message: e?.status ? e.message : 'Could not save the screenshot' });
    }
  });
});
router.get('/heatmap/shots/:id/image', analytics, async (req: AuthenticatedRequest, res: Response) => {
  const f = await shotFile(req.tenantId, req.params.id);
  if (!f) return res.status(404).json({ success: false, message: 'Screenshot not found' });
  res.setHeader('Content-Type', f.mime || 'image/png');
  res.setHeader('Cache-Control', 'private, max-age=300');
  return res.sendFile(f.file);
});
router.delete('/heatmap/shots/:id', analytics, send(async (req) => {
  if (!(await deleteShot(req.tenantId, req.params.id))) throw Object.assign(new Error('Screenshot not found'), { status: 404 });
  return { deleted: true };
}));

router.get('/performance', performance, send((req) => performanceReport(req.tenantId, { from: q(req, 'from'), to: q(req, 'to'), device: q(req, 'device'), connection: q(req, 'connection') })));

export default router;
