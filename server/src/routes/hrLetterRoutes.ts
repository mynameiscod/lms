import express, { Request, Response } from 'express';
import multer from 'multer';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import { rateLimit } from '../middleware/rateLimit';
import * as svc from '../services/hrLetterService';
import { EmployeeError, pickList } from '../services/employeeService';
import { t, u, nameOf, oneFile } from './employeeHttp';

/**
 * HR Letters. Staff: prepare, approve, send and track letters (/api/v1/hr-letters).
 * The person: opens the secret link, accepts or declines, uploads joining documents
 * (/api/v1/public/letters/:token — no login).
 */

const wrap = (tag: string, fn: (req: Request, res: Response) => Promise<any>) => async (req: Request, res: Response) => {
  try {
    const data = await fn(req, res);
    if (!res.headersSent) res.json({ success: true, data });
  } catch (e: any) {
    const status = e instanceof svc.HrLetterError || e instanceof EmployeeError ? e.status : e?.name === 'ValidationError' ? 400 : 500;
    if (status === 500) console.error(`[${tag}]`, e);
    if (!res.headersSent) res.status(status).json({ success: false, message: status === 500 ? 'Something went wrong' : e.message });
  }
};

const pdf = (res: Response, bytes: Buffer, name: string, inline = true) => {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Length', String(bytes.length));
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${name.replace(/[^\w.\- ]/g, '_')}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.end(bytes);
};

const actor = async (req: Request) => ({ id: u(req), name: await nameOf(req) });

const router = express.Router();
router.use(authMiddleware, tenantResolver);

/** Preparing and sending needs manage_hr_letters; approving needs approve_hr_letters. Either may look. */
const view = roleGuard(['manage_hr_letters', 'approve_hr_letters']);
const manage = roleGuard(['manage_hr_letters']);
const approver = roleGuard(['approve_hr_letters']);

router.get('/meta', view, wrap('hr-letters', async () => ({ placeholders: svc.PLACEHOLDERS, types: svc.TYPE_LABEL })));

/** Who a letter can go to — without needing the employee directory permission. */
router.get('/people', view, wrap('hr-letters', (req) => pickList(t(req))));

router.get('/settings', view, wrap('hr-letters', (req) => svc.getSettings(t(req))));
router.put('/settings', manage, wrap('hr-letters', (req) => svc.saveSettings(t(req), u(req), req.body || {})));
router.post('/settings/:which(logo|signature)', manage, oneFile('file'), wrap('hr-letters', (req) => svc.uploadAsset(t(req), u(req), req.params.which as any, (req as any).file)));
router.delete('/settings/:which(logo|signature)', manage, wrap('hr-letters', (req) => svc.removeAsset(t(req), req.params.which as any)));
router.get('/settings/:which(logo|signature)', view, async (req, res) => {
  try {
    const a = await svc.assetBytes(t(req), req.params.which as any);
    res.setHeader('Content-Type', a.mime); res.setHeader('Cache-Control', 'private, max-age=60'); res.end(a.bytes);
  } catch (e: any) { res.status(e?.status || 404).end(); }
});

router.get('/templates', view, wrap('hr-letters', (req) => svc.listTemplates(t(req), String(req.query.type || '') || undefined)));
router.post('/templates', manage, wrap('hr-letters', (req) => svc.createTemplate(t(req), u(req), req.body || {})));
router.put('/templates/:id', manage, wrap('hr-letters', (req) => svc.saveTemplate(t(req), u(req), req.params.id, req.body || {})));
router.delete('/templates/:id', manage, wrap('hr-letters', (req) => svc.deleteTemplate(t(req), req.params.id)));

router.post('/salary-preview', view, wrap('hr-letters', async (req) => {
  const st = await svc.getSettings(t(req));
  return svc.computeSalary(Number(req.body?.ctc) || 0, Array.isArray(req.body?.rules) ? req.body.rules : st.salaryRules);
}));

router.get('/', view, wrap('hr-letters', (req) => svc.listLetters(t(req), req.query as any)));
router.post('/', manage, wrap('hr-letters', async (req) => svc.createLetter(t(req), await actor(req), req.body || {})));
router.get('/:id', view, wrap('hr-letters', (req) => svc.getLetter(t(req), req.params.id)));
router.put('/:id', manage, wrap('hr-letters', async (req) => svc.updateLetter(t(req), await actor(req), req.params.id, req.body || {})));
router.delete('/:id', manage, wrap('hr-letters', (req) => svc.deleteDraft(t(req), req.params.id)));
router.post('/:id/submit', manage, wrap('hr-letters', async (req) => svc.submitForApproval(t(req), await actor(req), req.params.id)));
router.post('/:id/approve', approver, wrap('hr-letters', async (req) => svc.approve(t(req), await actor(req), req.params.id, String(req.body?.note || ''))));
router.post('/:id/reject', approver, wrap('hr-letters', async (req) => svc.reject(t(req), await actor(req), req.params.id, String(req.body?.note || ''))));
router.post('/:id/send', manage, wrap('hr-letters', async (req) => svc.send(t(req), await actor(req), req.params.id, { linkOnly: req.body?.linkOnly === true })));
router.post('/:id/withdraw', manage, wrap('hr-letters', async (req) => svc.withdraw(t(req), await actor(req), req.params.id, String(req.body?.reason || ''))));
router.get('/:id/preview.pdf', view, wrap('hr-letters', async (req, res) => { pdf(res, await svc.previewPdf(t(req), req.params.id), 'letter-preview.pdf'); }));
router.get('/:id/:which(issued|signed).pdf', view, wrap('hr-letters', async (req, res) => {
  const f = await svc.downloadPdf(t(req), req.params.id, req.params.which as any);
  pdf(res, f.bytes, f.name, req.query.download !== '1');
}));

export default router;

/* ── Public: the person who received the letter ─────────────────────────────── */

const docUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const oneDoc = (req: Request, res: Response, next: any) => docUpload.single('file')(req, res, (err: any) => {
  if (err) return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ success: false, message: err.code === 'LIMIT_FILE_SIZE' ? 'That file is larger than 5 MB.' : err.message });
  next();
});

export const publicLetterRoutes = express.Router();
publicLetterRoutes.get('/:token', rateLimit('websiteRead'), wrap('hr-letters-public', (req) => svc.publicView(req.params.token)));
publicLetterRoutes.get('/:token/logo', rateLimit('websiteRead'), async (req, res) => {
  try { const a = await svc.publicLogo(req.params.token); res.setHeader('Content-Type', a.mime); res.setHeader('Cache-Control', 'private, max-age=300'); res.end(a.bytes); } catch { res.status(404).end(); }
});
publicLetterRoutes.get('/:token/letter.pdf', rateLimit('websiteRead'), wrap('hr-letters-public', async (req, res) => {
  const f = await svc.publicPdf(req.params.token);
  pdf(res, f.bytes, f.name, req.query.download !== '1');
}));
publicLetterRoutes.post('/:token/otp', rateLimit('otp'), wrap('hr-letters-public', (req) => svc.publicOtp(req.params.token)));
publicLetterRoutes.post('/:token/accept', rateLimit('hackathonPayment'), wrap('hr-letters-public', (req) =>
  svc.publicAccept(req.params.token, req.body || {}, String(req.ip || ''), String(req.headers['user-agent'] || ''))));
publicLetterRoutes.post('/:token/decline', rateLimit('hackathonPayment'), wrap('hr-letters-public', (req) => svc.publicDecline(req.params.token, String(req.body?.reason || ''))));
publicLetterRoutes.post('/:token/documents/:key', rateLimit('hackathonPayment'), oneDoc, wrap('hr-letters-public', (req) => svc.publicUploadDoc(req.params.token, req.params.key, (req as any).file)));
publicLetterRoutes.post('/:token/documents-done', rateLimit('hackathonPayment'), wrap('hr-letters-public', (req) => svc.publicFinishDocs(req.params.token)));
