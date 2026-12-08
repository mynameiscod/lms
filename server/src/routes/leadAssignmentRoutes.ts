/**
 * /lead-assignment — the one Lead Assignment setting (manual | round robin | rules).
 * Replaces /lead-distribution-config and Lead Scoring's assignment tab (2026-11-09).
 */
import express from 'express';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import { getAssignmentConfig, saveAssignmentConfig, memberGenders } from '../services/leadAssignmentService';
import { listCounsellors } from '../services/leadCounsellorService';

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

router.get('/', roleGuard(['manage_leads']), async (req: any, res) => {
  try {
    const tenantId = String(req.tenantId);
    const [config, counsellors] = await Promise.all([getAssignmentConfig(tenantId), listCounsellors(tenantId)]);
    res.json({ success: true, data: { ...present(config, await memberGenders(tenantId, config)), counsellors } });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message || 'Could not load lead assignment' }); }
});

router.put('/', roleGuard(['manage_leads']), async (req: any, res) => {
  try {
    const saved = await saveAssignmentConfig(String(req.tenantId), req.body, String(req.user.id));
    res.json({ success: true, message: 'Lead assignment saved', data: present(saved, await memberGenders(String(req.tenantId), saved)) });
  } catch (e: any) { res.status(e.status || 500).json({ success: false, message: e.message || 'Could not save' }); }
});

export default router;
