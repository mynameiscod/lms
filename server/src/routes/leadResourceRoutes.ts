/**
 * One-click Send on a lead (services/leadResourceService.ts).
 *
 *   GET  /lead-resources/lead/:leadId          what can be sent to this lead, the suggested brochure, the channel
 *   POST /lead-resources/lead/:leadId/send     { keys, again? } → WhatsApp; per-item results + a fallback message
 *                                              (the same item again within a minute is skipped unless again: true)
 *   POST /lead-resources/lead/:leadId/manual   { labels } → "sent from own WhatsApp" on the timeline
 *   GET  /lead-resources/settings              (manage_leads) the list, the brochures, template status
 *   PUT  /lead-resources/settings              (manage_leads) save the list
 *   POST /lead-resources/settings/pdf?key=     (manage_leads) upload a PDF → its public link
 */
import express, { Response } from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import { buildLeadScopeFilter } from '../middleware/leadScope';
import { AuthenticatedRequest } from '../types';
import Lead from '../models/Lead';
import Tenant from '../models/Tenant';
import { MAX_BROCHURE_BYTES } from '../services/websiteBrochureService';
import { WebsiteContentError } from '../services/websiteMediaService';
import * as svc from '../services/leadResourceService';

const router = express.Router();
router.use(authMiddleware as any, tenantResolver as any);
const canView = roleGuard(['view_leads', 'manage_leads', 'edit_leads']);
const canManage = roleGuard(['manage_leads']);

const fail = (res: Response, e: any, what: string) => {
  const status = e instanceof svc.ResourceError || e instanceof WebsiteContentError ? (e as any).status || 400 : 500;
  if (status >= 500) console.error(`[lead-resources] ${what}`, e?.message);
  res.status(status).json({ success: false, message: status >= 500 ? `Could not ${what}.` : e.message });
};

/** The lead, if this person may see it (same scope as the Leads list). */
async function visibleLead(req: AuthenticatedRequest) {
  const id = String(req.params.leadId || '');
  if (!mongoose.isValidObjectId(id)) return null;
  const scope = await buildLeadScopeFilter(req);
  return Lead.findOne({ $and: [{ _id: new mongoose.Types.ObjectId(id), tenantId: new mongoose.Types.ObjectId(String(req.tenantId)) }, scope] }).select('name phone courseInterest').lean();
}

router.get('/lead/:leadId', canView, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const lead: any = await visibleLead(req);
    if (!lead) { res.status(404).json({ success: false, message: 'Lead not found' }); return; }
    const t = String(req.tenantId);
    const [{ brochures, items }, ch] = await Promise.all([svc.availableResources(t), svc.channelFor(t, lead.phone)]);
    res.json({ success: true, data: {
      brochures, items, suggested: svc.suggestedBrochure(lead, brochures),
      channel: { connected: ch.connected, windowOpen: ch.windowOpen, windowClosesAt: ch.windowClosesAt, pdfTemplate: !!ch.pdfTemplate, linksTemplate: !!ch.linksTemplate },
      lead: { name: lead.name, phone: lead.phone },
    } });
  } catch (e) { fail(res, e, 'load what can be sent'); }
});

router.post('/lead/:leadId/send', canView, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const lead: any = await visibleLead(req);
    if (!lead) { res.status(404).json({ success: false, message: 'Lead not found' }); return; }
    const out = await svc.sendResources(String(req.tenantId), String(req.user!.id), String(lead._id), req.body?.keys, { again: req.body?.again === true });
    res.json({ success: true, data: out });
  } catch (e) { fail(res, e, 'send'); }
});

router.post('/lead/:leadId/manual', canView, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const lead: any = await visibleLead(req);
    if (!lead) { res.status(404).json({ success: false, message: 'Lead not found' }); return; }
    const labels = (Array.isArray(req.body?.labels) ? req.body.labels : []).map((x: any) => String(x).slice(0, 80)).filter(Boolean).slice(0, 20);
    await svc.noteManualSend(String(req.tenantId), String(req.user!.id), String(lead._id), labels);
    res.json({ success: true, data: { noted: labels.length } });
  } catch (e) { fail(res, e, 'note the send'); }
});

router.get('/settings', canManage, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const t = String(req.tenantId);
    const [s, brochures, status] = await Promise.all([svc.getSettings(t), svc.courseBrochures(t), svc.templateStatus(t)]);
    res.json({ success: true, data: { ...s, courseBrochures: brochures, templates: status } });
  } catch (e) { fail(res, e, 'load the settings'); }
});

router.put('/settings', canManage, async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.json({ success: true, data: await svc.saveSettings(String(req.tenantId), String(req.user!.id), req.body) });
  } catch (e) { fail(res, e, 'save'); }
});

const pdfUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BROCHURE_BYTES, files: 1 } });
const onePdf: express.RequestHandler = (req, res, next) => pdfUpload.single('file')(req, res, (err: any) => {
  if (!err) return next();
  res.status(400).json({ success: false, message: err?.code === 'LIMIT_FILE_SIZE' ? 'The PDF is larger than 30 MB. Make it smaller and try again.' : 'Could not read the upload.' });
});

router.post('/settings/pdf', canManage, onePdf, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const file = (req as any).file;
    if (!file) { res.status(400).json({ success: false, message: 'Choose a PDF.' }); return; }
    const t: any = await Tenant.findById(req.tenantId).select('slug').lean();
    if (!t?.slug) { res.status(400).json({ success: false, message: 'This institute has no web address (slug) set.' }); return; }
    const base = `${req.protocol}://${req.get('host')}`;
    res.status(201).json({ success: true, data: await svc.uploadPdf(String(req.tenantId), t.slug, base, String(req.user!.id), String(req.query.key || ''), file) });
  } catch (e) { fail(res, e, 'upload the PDF'); }
});

export default router;
