/**
 * /api/v1/openai-ads — OpenAI Ads conversion delivery: status, history, validate, retry, settings
 * (services/openAiConversionService.ts). The API key is write-only: it is never returned.
 *
 *   view   view_ad_conversions or manage_ad_integrations
 *   manage manage_ad_integrations
 */
import express, { Response } from 'express';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import { AuthenticatedRequest } from '../types';
import * as settings from '../services/settingsService';
import * as svc from '../services/openAiConversionService';

const router = express.Router();
const view = [authMiddleware, tenantResolver, roleGuard(['view_ad_conversions', 'manage_ad_integrations'])];
const manage = [authMiddleware, tenantResolver, roleGuard(['manage_ad_integrations'])];
const fail = (res: Response, status: number, message: string) => res.status(status).json({ success: false, message });
const t = (req: AuthenticatedRequest) => String(req.tenantId);

router.get('/status', ...view, async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: await svc.statusFor(t(req)) }); } catch (e: any) { fail(res, 500, svc.scrub(e?.message)); }
});

router.get('/conversions', ...view, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const q = req.query as Record<string, string>;
    res.json({ success: true, data: await svc.listConversions(t(req), { status: q.status, leadId: q.leadId, page: Number(q.page) || 1, limit: Number(q.limit) || 50 }) });
  } catch (e: any) { fail(res, 500, svc.scrub(e?.message)); }
});

router.post('/validate', ...manage, async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: await svc.validateConfiguration(t(req)) }); } catch (e: any) { fail(res, 500, svc.scrub(e?.message)); }
});

router.post('/retry-failed', ...manage, async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: { requeued: await svc.retry(t(req)) } }); } catch (e: any) { fail(res, 500, svc.scrub(e?.message)); }
});

router.post('/conversions/:id/retry', ...manage, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const n = await svc.retry(t(req), String(req.params.id));
    if (!n) return fail(res, 404, 'Nothing to retry: not found, not failed, or older than OpenAI’s 7-day limit.');
    res.json({ success: true, data: { requeued: n } });
  } catch (e: any) { fail(res, 500, svc.scrub(e?.message)); }
});

/**
 * PUT /settings { enabled?, validateOnly?, pixelId?, apiKey?, clearApiKey? } — only for the
 * institute configured for OpenAI Ads. Switching on needs a complete configuration.
 */
router.put('/settings', ...manage, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = t(req);
    if (svc.configuredTenant() !== tenantId) return fail(res, 403, 'This institute is not the one configured for OpenAI Ads.');
    const b = req.body || {};
    const entries: { key: string; value: string }[] = [];
    if (b.pixelId !== undefined) {
      const v = String(b.pixelId).trim();
      if (v && !/^[A-Za-z0-9_-]{8,64}$/.test(v)) return fail(res, 400, 'The Pixel ID is letters, digits, _ or - (Ads Manager → Conversions → your pixel).');
      entries.push({ key: 'OPENAI_ADS_PIXEL_ID', value: v });
    }
    if (typeof b.apiKey === 'string' && b.apiKey.trim()) {
      if (b.apiKey.trim().length < 16) return fail(res, 400, 'That does not look like a conversion API key.');
      entries.push({ key: 'OPENAI_ADS_CONVERSION_API_KEY', value: b.apiKey.trim() });
    }
    if (b.clearApiKey === true) entries.push({ key: 'OPENAI_ADS_CONVERSION_API_KEY', value: '' });
    if (typeof b.validateOnly === 'boolean') entries.push({ key: 'OPENAI_ADS_VALIDATE_ONLY', value: b.validateOnly ? 'true' : 'false' });
    if (typeof b.enabled === 'boolean') entries.push({ key: 'OPENAI_ADS_CONVERSION_ENABLED', value: b.enabled ? 'true' : 'false' });
    if (b.enabled === true) {
      // What the config will be once saved.
      const now = svc.config();
      const next = {
        ...now,
        pixelId: entries.find((e) => e.key === 'OPENAI_ADS_PIXEL_ID')?.value ?? now.pixelId,
        apiKey: b.clearApiKey === true ? '' : entries.find((e) => e.key === 'OPENAI_ADS_CONVERSION_API_KEY')?.value ?? now.apiKey,
      };
      const problems = svc.configProblems(next);
      if (problems.length) return fail(res, 400, `Cannot switch on yet: ${problems.join(' ')}`);
    }
    await settings.setMany(entries, String(req.user!.id), tenantId);
    res.json({ success: true, data: await svc.statusFor(tenantId) });
  } catch (e: any) { fail(res, 500, svc.scrub(e?.message)); }
});

export default router;
