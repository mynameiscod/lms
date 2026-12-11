import mongoose from 'mongoose';
import express, { Response } from 'express';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import { AuthenticatedRequest } from '../types';
import LeadAutomationConfig from '../models/LeadAutomationConfig';
import { getRules, mergeRules } from '../services/leadAutomationService';
import * as ladder from '../services/leadFollowUpLadderService';
import * as comeback from '../services/leadComebackService';
import Lead from '../models/Lead';
import { buildLeadScopeFilter } from '../middleware/leadScope';

/** CRM automation rules — mounted at /lead-automation. */
const router = express.Router();
const guard = [authMiddleware, tenantResolver, roleGuard(['manage_leads'])];

router.get('/', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: await getRules(String(req.tenantId)) }); }
  catch (err: any) { res.status(500).json({ success: false, message: err.message }); }
});

router.put('/', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rules = mergeRules({ ...(await getRules(String(req.tenantId))), ...(req.body?.rules || {}) });
    await LeadAutomationConfig.updateOne({ tenantId: req.tenantId }, { $set: { rules, updatedBy: req.user!.id } }, { upsert: true });
    res.json({ success: true, data: rules });
  } catch (err: any) { res.status(500).json({ success: false, message: err.message }); }
});

/* ── Follow-up ladder (services/leadFollowUpLadderService.ts) ── */
router.get('/ladder', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: await ladder.settingsView(String(req.tenantId)) }); }
  catch (err: any) { res.status(500).json({ success: false, message: 'Could not load the follow-up ladder.' }); }
});

router.put('/ladder', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: await ladder.saveSettings(String(req.tenantId), String(req.user!.id), req.body || {}) }); }
  catch (err: any) {
    if (err instanceof ladder.LadderError) return res.status(err.status).json({ success: false, message: err.message });
    console.error('[follow-up-ladder] save:', err?.message);
    res.status(500).json({ success: false, message: 'Could not save the follow-up ladder.' });
  }
});

/**
 * What picking this sub-stage would do for this lead — the stage dialog shows it ("No answer:
 * attempt 3 of 6, next call Thu 10:00 AM") and fills the follow-up box. Anyone who may move the lead.
 */
router.get('/ladder/preview', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads', 'edit_leads']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const leadId = String(req.query.leadId || '');
    if (!mongoose.isValidObjectId(leadId)) return res.status(400).json({ success: false, message: 'leadId is required' });
    const scope = await buildLeadScopeFilter(req);
    const lead: any = await Lead.findOne({ $and: [{ _id: leadId, tenantId: req.tenantId }, scope] }).select('noAnswer').lean();
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });
    const plan = await ladder.planFor(String(req.tenantId), lead, String(req.query.subStageId || '') || null);
    res.json({ success: true, data: plan.kind === 'no_answer' ? { ...plan, stepLabel: ladder.stepLabel(plan.step) } : plan });
  } catch (err: any) { res.status(500).json({ success: false, message: 'Could not work out the next follow-up.' }); }
});

/* ── Lost leads that come back + "no Lost without a contact attempt" (services/leadComebackService.ts) ── */
router.get('/comeback', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: await comeback.comebackSettingsView(String(req.tenantId)) }); }
  catch (err: any) { res.status(500).json({ success: false, message: 'Could not load these settings.' }); }
});

router.put('/comeback', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: await comeback.saveComebackSettings(String(req.tenantId), String(req.user!.id), req.body || {}) }); }
  catch (err: any) {
    if (err instanceof comeback.ComebackError) return res.status(err.status).json({ success: false, message: err.message });
    console.error('[lead-comeback] save:', err?.message);
    res.status(500).json({ success: false, message: 'Could not save these settings.' });
  }
});

/** The stage dialog asks before a Lost move: is a contact attempt logged, and which closes are exempt. */
router.get('/lost-check', authMiddleware, tenantResolver, roleGuard(['view_leads', 'manage_leads', 'edit_leads']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const leadId = String(req.query.leadId || '');
    if (!mongoose.isValidObjectId(leadId)) return res.status(400).json({ success: false, message: 'leadId is required' });
    res.json({ success: true, data: await comeback.lostCheckForLead(String(req.tenantId), leadId, await buildLeadScopeFilter(req)) });
  } catch (err: any) {
    if (err instanceof comeback.ComebackError) return res.status(err.status).json({ success: false, message: err.message });
    res.status(500).json({ success: false, message: 'Could not check this lead.' });
  }
});

export default router;
