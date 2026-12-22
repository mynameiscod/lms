/**
 * /sales-playbook — the institute's sales playbook that the call coach judges calls against
 * (docs/design/sales-call-coach.md). Anyone who works leads can read it; managers edit it.
 */
import express from 'express';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import { getPlaybook, savePlaybook, setCoachEnabled, suggestObjections } from '../services/salesPlaybookService';

const router = express.Router();
router.use(authMiddleware as any, tenantResolver as any);

const fail = (res: any, e: any, what: string) => res.status(e?.status || 500).json({ success: false, message: e?.message || what });

router.get('/', roleGuard(['manage_leads', 'view_leads', 'create_leads', 'edit_leads']) as any, async (req: any, res) => {
  try { res.json({ success: true, data: await getPlaybook(String(req.tenantId)) }); } catch (e) { fail(res, e, 'Could not load the playbook'); }
});

router.put('/', roleGuard(['manage_leads']) as any, async (req: any, res) => {
  try { res.json({ success: true, message: 'Playbook saved', data: await savePlaybook(String(req.tenantId), req.body, String(req.user.id)) }); } catch (e) { fail(res, e, 'Could not save the playbook'); }
});

router.put('/coach', roleGuard(['manage_leads']) as any, async (req: any, res) => {
  try {
    const on = req.body?.enabled === true;
    res.json({ success: true, message: on ? 'Sales coach switched on' : 'Sales coach switched off', data: await setCoachEnabled(String(req.tenantId), on, String(req.user.id)) });
  } catch (e) { fail(res, e, 'Could not change the switch'); }
});

router.post('/suggest-objections', roleGuard(['manage_leads']) as any, async (req: any, res) => {
  try { res.json({ success: true, data: await suggestObjections(String(req.tenantId)) }); } catch (e) { fail(res, e, 'Could not read past calls'); }
});

export default router;
