import express, { Response } from 'express';
import mongoose from 'mongoose';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import { buildLeadScopeFilter, resolveLeadScope } from '../middleware/leadScope';
import { AuthenticatedRequest } from '../types';
import Lead from '../models/Lead';
import {
  taggablePeople, listForLead, listMine, listAll, counts, reply, markDone, markSeen, MentionError,
} from '../services/leadMentionService';

/**
 * /api/v1/lead-mentions — tags on leads ("@Kavitha please follow up"). Rules: services/leadMentionService.ts.
 * Tags are created with the note they are written in (POST /leads/:leadId/activities and
 * PATCH /leads/:leadId/stage take `mentions: [userId]`).
 */
const router = express.Router();
const LEAD_PERMS = ['view_leads', 'manage_leads', 'edit_leads', 'create_leads'];
router.use(authMiddleware, tenantResolver, roleGuard(LEAD_PERMS));

const tid = (req: AuthenticatedRequest) => String(req.tenantId);
const uid = (req: AuthenticatedRequest) => String(req.user!.id);
const isAdmin = async (req: AuthenticatedRequest) => (await resolveLeadScope(req)) === 'ALL';
const fail = (res: Response, e: any, what: string) => {
  if (e instanceof MentionError) return res.status(e.status).json({ success: false, message: e.message });
  console.error(`[tags] ${what}`, e?.message);
  return res.status(500).json({ success: false, message: `Could not ${what}`, error: e?.message });
};

/** People who can be tagged (the @ list). */
router.get('/people', async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: await taggablePeople(tid(req)) }); } catch (e: any) { fail(res, e, 'load the team'); }
});

/** Open tags for me / from me (the menu count). */
router.get('/counts', async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: await counts(tid(req), uid(req)) }); } catch (e: any) { fail(res, e, 'count tags'); }
});

/** My tags: box=to (tagged me) | from (I tagged); status=open|done|all. */
router.get('/mine', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const box = req.query.box === 'from' ? 'from' : 'to';
    const status = req.query.status === 'done' ? 'done' : req.query.status === 'all' ? 'all' : 'open';
    res.json({ success: true, data: await listMine(tid(req), uid(req), box, status) });
  } catch (e: any) { fail(res, e, 'load your tags'); }
});

/** Everyone's tags (admins / lead managers). */
router.get('/all', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!(await isAdmin(req))) return res.status(403).json({ success: false, message: 'Only admins can see everyone\'s tags' });
    const q = req.query as Record<string, any>;
    res.json({ success: true, data: await listAll(tid(req), { userId: q.userId, status: q.status, from: q.from, to: q.to }) });
  } catch (e: any) { fail(res, e, 'load the tags'); }
});

/** The tags on one lead. Opening them as the person tagged marks them seen. */
router.get('/lead/:leadId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { leadId } = req.params;
    if (!mongoose.isValidObjectId(leadId)) return res.status(400).json({ success: false, message: 'Bad lead id' });
    const scope = await buildLeadScopeFilter(req);
    const ok = await Lead.exists({ _id: leadId, tenantId: req.tenantId, ...scope });
    if (!ok) return res.status(404).json({ success: false, message: 'Lead not found' });
    await markSeen(tid(req), leadId, uid(req));
    res.json({ success: true, data: await listForLead(tid(req), leadId) });
  } catch (e: any) { fail(res, e, 'load the tags'); }
});

router.post('/:id/reply', async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, message: 'Reply sent', data: await reply(tid(req), req.params.id, uid(req), String(req.body?.text || ''), await isAdmin(req)) }); }
  catch (e: any) { fail(res, e, 'send the reply'); }
});

router.post('/:id/done', async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, message: 'Marked done', data: await markDone(tid(req), req.params.id, uid(req), String(req.body?.note || ''), await isAdmin(req)) }); }
  catch (e: any) { fail(res, e, 'mark it done'); }
});

export default router;
