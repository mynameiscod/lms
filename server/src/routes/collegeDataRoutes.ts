import express, { Request, Response } from 'express';
import multer from 'multer';
import { authMiddleware } from '../middleware/auth';
import { tenantMiddleware } from '../middleware/tenantMiddleware';
import { roleGuard } from '../middleware/roleGuard';
import { rateLimit } from '../middleware/rateLimit';
import * as svc from '../services/collegeDataService';
import * as send from '../services/collegeCampaignService';
import { nameOf } from './employeeHttp';

/**
 * College Data (/api/v1/college-data) and its intake API (/api/v1/public/college-data).
 * Design: docs/design/college-data.md.
 */

const VIEW = ['view_college_data', 'manage_college_data', 'send_college_messages', 'export_college_data'];
const MANAGE = ['manage_college_data'];
const SEND = ['send_college_messages'];
const EXPORT = ['export_college_data'];

const t = (req: Request) => String((req as any).tenantId || '');
const actor = async (req: Request): Promise<svc.Actor> => ({ id: String((req as any).user?.id || ''), name: await nameOf(req) });

const fail = (res: Response, e: any) => {
  const invalid = e?.name === 'ValidationError' || e?.name === 'CastError';
  const status = e instanceof svc.CollegeDataError ? e.status : invalid ? 400 : 500;
  if (status === 500) console.error('[college-data]', e);
  if (!res.headersSent) res.status(status).json({ success: false, message: status === 500 ? 'Something went wrong' : e?.message });
};
const wrap = (fn: (req: Request, res: Response) => Promise<any>) => async (req: Request, res: Response) => {
  try { const data = await fn(req, res); if (!res.headersSent) res.json({ success: true, data }); } catch (e) { fail(res, e); }
};
const list = (v: any): string[] => (Array.isArray(v) ? v : v ? String(v).split(',') : []).map(String).filter(Boolean);
const query = (req: Request): svc.ContactQuery => ({
  collegeIds: list(req.query.collegeIds), passoutYears: list(req.query.passoutYears).map(Number), branches: list(req.query.branches),
  sources: list(req.query.sources), tags: list(req.query.tags), importIds: list(req.query.importIds),
  notContactedDays: Number(req.query.notContactedDays) || undefined, neverContacted: req.query.neverContacted === 'true',
  search: req.query.search ? String(req.query.search) : undefined, status: (req.query.status as any) || 'active',
  page: Number(req.query.page) || 1, limit: Number(req.query.limit) || 50, sort: req.query.sort ? String(req.query.sort) : undefined,
});

const sheetUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

const router = express.Router();
router.use(authMiddleware, tenantMiddleware, roleGuard(VIEW));

router.get('/overview', wrap((req) => svc.overview(t(req))));
router.get('/report', wrap((req) => svc.collegeReport(t(req))));

/* Colleges */
router.get('/colleges', wrap((req) => svc.listColleges(t(req), { archived: req.query.archived === 'true' })));
router.post('/colleges', roleGuard(MANAGE), wrap(async (req) => svc.saveCollege(t(req), await actor(req), null, req.body || {})));
router.put('/colleges/:id', roleGuard(MANAGE), wrap(async (req) => svc.saveCollege(t(req), await actor(req), req.params.id, req.body || {})));
router.delete('/colleges/:id', roleGuard(MANAGE), wrap((req) => svc.deleteCollege(t(req), req.params.id)));
router.post('/colleges/:id/merge', roleGuard(MANAGE), wrap((req) => svc.mergeCollege(t(req), req.params.id, String(req.body?.intoId || ''))));

/* Contacts */
router.get('/contacts', wrap((req) => svc.listContacts(t(req), query(req))));
router.get('/facets', wrap((req) => svc.facets(t(req), list(req.query.collegeIds))));
router.get('/contacts/export', roleGuard(EXPORT), async (req, res) => {
  try {
    const csv = await svc.exportCsv(t(req), await actor(req), query(req));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="college-data-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(csv);
  } catch (e) { fail(res, e); }
});
router.get('/contacts/:id', wrap((req) => svc.getContact(t(req), req.params.id)));
router.put('/contacts/:id', roleGuard(MANAGE), wrap((req) => svc.updateContact(t(req), req.params.id, req.body || {})));
router.post('/contacts/delete', roleGuard(MANAGE), wrap((req) => svc.deleteContacts(t(req), list(req.body?.ids))));
router.post('/contacts/:id/touch', roleGuard(MANAGE), wrap(async (req) => svc.logTouch(t(req), await actor(req), req.params.id, req.body || {})));
router.post('/contacts/opt-out', roleGuard(MANAGE), wrap(async (req) => svc.setOptOut(t(req), await actor(req), list(req.body?.ids), req.body?.optedOut !== false, req.body?.reason)));
router.post('/contacts/tags', roleGuard(MANAGE), wrap((req) => svc.bulkTags(t(req), list(req.body?.ids), req.body?.add, req.body?.remove)));
router.post('/contacts/:id/convert', roleGuard(MANAGE), wrap(async (req) => svc.convertToLead(t(req), await actor(req), req.params.id, req.body || {})));

/* Uploads */
router.post('/parse', roleGuard(MANAGE), (req, res, next) => sheetUpload.single('file')(req, res, (err: any) => {
  if (err) return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ success: false, message: err.code === 'LIMIT_FILE_SIZE' ? 'That file is larger than 15 MB.' : err.message });
  return next();
}), wrap(async (req) => {
  const f = (req as any).file;
  if (!f) throw new svc.CollegeDataError('Choose an Excel or CSV file.');
  return svc.parseSheet(f.buffer, f.originalname, req.body?.sheet ? String(req.body.sheet) : undefined);
}));
router.post('/imports', roleGuard(MANAGE), wrap(async (req) => svc.importChunk(t(req), await actor(req), { ...(req.body || {}), method: req.body?.method === 'api' ? 'paste' : req.body?.method })));
router.post('/imports/:id/finish', roleGuard(MANAGE), wrap((req) => svc.finishImport(t(req), req.params.id)));
router.get('/imports', wrap((req) => svc.listImports(t(req))));
router.get('/imports/:id', wrap((req) => svc.getImport(t(req), req.params.id)));
router.post('/imports/:id/undo', roleGuard(MANAGE), wrap((req) => svc.undoImport(t(req), req.params.id)));

/* Settings and API keys */
router.get('/settings', wrap((req) => svc.settingsView(t(req))));
router.put('/settings', roleGuard(MANAGE), wrap((req) => svc.saveSettings(t(req), req.body || {})));
router.post('/api-keys', roleGuard(MANAGE), wrap(async (req) => svc.createApiKey(t(req), await actor(req), req.body || {})));
router.post('/api-keys/:id/revoke', roleGuard(MANAGE), wrap((req) => svc.revokeApiKey(t(req), req.params.id)));

/* WhatsApp sends */
router.get('/campaigns', wrap((req) => send.listCampaigns(t(req))));
router.get('/campaigns/uploads', wrap((req) => send.uploadNames(t(req))));
router.get('/campaigns/templates', roleGuard(SEND), wrap((req) => send.approvedTemplates(t(req))));
router.post('/campaigns/preview', roleGuard(SEND), wrap((req) => send.preview(t(req), req.body || {})));
router.post('/campaigns', roleGuard(SEND), wrap(async (req) => send.createCampaign(t(req), await actor(req), req.body || {})));
router.get('/campaigns/:id', wrap((req) => send.getCampaign(t(req), req.params.id)));
router.post('/campaigns/:id/:action', roleGuard(SEND), wrap(async (req) => send.campaignAction(t(req), await actor(req), req.params.id, req.params.action)));

export default router;

/* ── Intake API: POST /api/v1/public/college-data/contacts with X-Api-Key ── */
export const publicCollegeDataRoutes = express.Router();
publicCollegeDataRoutes.post('/contacts', rateLimit('collegeDataApi'), async (req, res) => {
  try {
    const found = await svc.apiKeyLookup(String(req.headers['x-api-key'] || ''));
    if (!found) return res.status(401).json({ success: false, message: 'Missing or invalid X-Api-Key.' });
    const b = req.body || {};
    const contacts = Array.isArray(b.contacts) ? b.contacts : [];
    if (!contacts.length) return res.status(400).json({ success: false, message: 'Send "contacts": an array of { name, phone, email, branch, passoutYear, tags }.' });
    if (contacts.length > 1000) return res.status(400).json({ success: false, message: 'At most 1000 contacts per call.' });
    const college = b.college ? String(b.college) : '';
    const rows = contacts.map((c: any) => ({ ...c, college: c?.college || college }));
    const r = await svc.importChunk(found.tenantId, null, {
      method: 'api', source: String(b.source || found.key.source || found.key.name), rows, done: true,
      collegeId: !college && found.key.collegeId ? String(found.key.collegeId) : undefined, apiKeyName: found.key.name,
    });
    return res.json({ success: true, data: { importId: r.importId, ...r.totals } });
  } catch (e) { return fail(res, e); }
});
