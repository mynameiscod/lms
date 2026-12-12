/**
 * /lead-assignment — the one Lead Assignment setting (manual | round robin | rules).
 * Replaces /lead-distribution-config and Lead Scoring's assignment tab (2026-11-09).
 */
import express from 'express';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import { getAssignmentConfig, saveAssignmentConfig, memberGenders } from '../services/leadAssignmentService';
import { listCounsellors, leadReceiverRoles, saveLeadReceiverRoles } from '../services/leadCounsellorService';

const router = express.Router();
router.use(authMiddleware, tenantResolver);

/** `genders` fills a member's empty gender from their Employee record, marked so the page can say so. */
const present = (c: any, genders?: Map<string, string>) => ({
  mode: c.mode,
  genderPreference: c.genderPreference === 'opposite' ? 'opposite' : 'off',
  members: (c.members || []).map((m: any) => {
    const id = String(m.userId);
    const fromHr = !m.gender && !!genders?.get(id);
    return { userId: id, available: m.available !== false, maxPerDay: m.maxPerDay ?? null, gender: m.gender || genders?.get(id) || null, genderFromHr: fromHr };
  }),
  rules: (c.rules || []).map((r: any) => ({ name: r.name, enabled: r.enabled !== false, sources: r.sources || [], courses: r.courses || [], members: (r.members || []).map(String) })),
  updatedAt: c.updatedAt,
});

/** Only Super Admin and System Admin choose which roles receive leads (owner decision 2026-12-12). */
const canChooseReceivers = (req: any) => ['SUPER_ADMIN', 'TENANT_ADMIN'].includes(String(req.user?.role || ''));

router.get('/', roleGuard(['manage_leads']), async (req: any, res) => {
  try {
    const tenantId = String(req.tenantId);
    const [config, counsellors, receivers] = await Promise.all([getAssignmentConfig(tenantId), listCounsellors(tenantId), leadReceiverRoles(tenantId)]);
    res.json({ success: true, data: { ...present(config, await memberGenders(tenantId, config)), counsellors, receiverRoles: receivers.roles, canChooseReceivers: canChooseReceivers(req) } });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message || 'Could not load lead assignment' }); }
});

router.put('/', roleGuard(['manage_leads']), async (req: any, res) => {
  try {
    const tenantId = String(req.tenantId);
    if (Array.isArray(req.body?.receiverRoleIds)) {
      if (!canChooseReceivers(req)) return res.status(403).json({ success: false, message: 'Only Super Admin or System Admin can choose who receives leads' });
      // Saved first, so members from newly allowed roles are kept by the save below.
      await getAssignmentConfig(tenantId);
      await saveLeadReceiverRoles(tenantId, req.body.receiverRoleIds);
    }
    const saved = await saveAssignmentConfig(tenantId, req.body, String(req.user.id));
    res.json({ success: true, message: 'Lead assignment saved', data: present(saved, await memberGenders(String(req.tenantId), saved)) });
  } catch (e: any) { res.status(e.status || 500).json({ success: false, message: e.message || 'Could not save' }); }
});

export default router;
