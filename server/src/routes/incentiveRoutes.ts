import express, { Request } from 'express';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import * as svc from '../services/incentiveService';
import * as pay from '../services/incentivePayoutService';
import { EmployeeError } from '../services/employeeService';
import { t, u, wrap, nameOf } from './employeeHttp';

/**
 * Sales incentive programs, the admin side (/api/v1/incentives). Setting up programs, plans, teams and
 * people needs manage_incentives; approving, rejecting and moving credit needs approve_incentives.
 * Either may look. The employee's own view is in employeePortalRoutes (/employee-portal/incentives).
 */
const router = express.Router();
router.use(authMiddleware, tenantResolver);

const view = roleGuard(['manage_incentives', 'approve_incentives']);
const manage = roleGuard(['manage_incentives']);
const approve = roleGuard(['approve_incentives']);
const actor = async (req: Request): Promise<svc.Actor> => ({ userId: u(req), name: await nameOf(req) });
const W = (fn: (req: Request) => Promise<any>) => wrap('incentives', fn);

router.get('/programs', view, W((req) => svc.listPrograms(t(req))));
router.post('/programs', manage, W(async (req) => svc.createProgram(t(req), await actor(req), req.body || {})));
router.get('/programs/:id', view, W((req) => svc.getProgram(t(req), req.params.id)));
router.put('/programs/:id', manage, W((req) => svc.updateProgram(t(req), req.params.id, req.body || {})));
router.get('/programs/:id/overview', view, W((req) => svc.overview(t(req), req.params.id, String(req.query.month || ''))));
router.post('/programs/:id/sync', view, W(async (req) => { await svc.getProgram(t(req), req.params.id); return svc.syncProgram(req.params.id); }));

router.get('/people', view, W((req) => svc.people(t(req))));

router.get('/programs/:id/plans', view, W((req) => svc.listPlans(t(req), req.params.id)));
router.post('/programs/:id/plans', manage, W(async (req) => svc.savePlan(t(req), await actor(req), req.params.id, null, req.body || {})));
router.put('/programs/:id/plans/:planId', manage, W(async (req) => svc.savePlan(t(req), await actor(req), req.params.id, req.params.planId, req.body || {})));
router.delete('/programs/:id/plans/:planId', manage, W((req) => svc.deletePlan(t(req), req.params.id, req.params.planId)));

router.get('/programs/:id/teams', view, W((req) => svc.listTeams(t(req), req.params.id)));
router.post('/programs/:id/teams', manage, W((req) => svc.saveTeam(t(req), req.params.id, null, req.body || {})));
router.put('/programs/:id/teams/:teamId', manage, W((req) => svc.saveTeam(t(req), req.params.id, req.params.teamId, req.body || {})));
router.delete('/programs/:id/teams/:teamId', manage, W((req) => svc.deleteTeam(t(req), req.params.id, req.params.teamId)));

router.get('/programs/:id/participants', view, W((req) => svc.listParticipants(t(req), req.params.id)));
router.get('/programs/:id/eligibility/:employeeId', manage, W((req) => svc.eligibility(t(req), req.params.id, req.params.employeeId)));
router.post('/programs/:id/participants', manage, W(async (req) => svc.addParticipant(t(req), await actor(req), req.params.id, req.body || {})));
router.put('/programs/:id/participants/:pid', manage, W((req) => svc.updateParticipant(t(req), req.params.id, req.params.pid, req.body || {})));

router.get('/programs/:id/credits', view, W((req) => svc.listCredits(t(req), req.params.id, req.query)));
router.get('/programs/:id/lead-search', approve, W((req) => svc.searchLeads(t(req), req.params.id, String(req.query.q || ''))));
router.post('/programs/:id/credits', approve, W(async (req) => svc.addCredit(t(req), await actor(req), req.params.id, req.body || {})));
router.post('/programs/:id/credits/approve-many', approve, W(async (req) => svc.approveMany(t(req), await actor(req), req.params.id, Array.isArray(req.body?.ids) ? req.body.ids : [])));
router.post('/programs/:id/credits/:cid/approve', approve, W(async (req) => svc.approveCredit(t(req), await actor(req), req.params.id, req.params.cid, req.body || {})));
router.post('/programs/:id/credits/:cid/reject', approve, W(async (req) => svc.rejectCredit(t(req), await actor(req), req.params.id, req.params.cid, String(req.body?.reason || ''))));
router.post('/programs/:id/credits/:cid/reopen', approve, W(async (req) => svc.reopenCredit(t(req), await actor(req), req.params.id, req.params.cid)));
router.put('/programs/:id/credits/:cid/credit-to', approve, W(async (req) => svc.setCreditTo(t(req), await actor(req), req.params.id, req.params.cid, req.body || {})));

// Payouts: close a month, statements, adjustments, payments, CSV (manage_incentives)
router.get('/programs/:id/payouts', view, W((req) => pay.payoutView(t(req), req.params.id, String(req.query.month || ''))));
router.post('/programs/:id/payouts/close', manage, W(async (req) => pay.closeMonth(t(req), await actor(req), req.params.id, String(req.body?.month || ''))));
router.post('/programs/:id/payouts/reopen', manage, W((req) => pay.reopenMonth(t(req), req.params.id, String(req.body?.month || ''))));
router.post('/programs/:id/payouts/pay', manage, W(async (req) => pay.markPaid(t(req), await actor(req), req.params.id, Array.isArray(req.body?.ids) ? req.body.ids : [], req.body || {})));
router.post('/programs/:id/statements/:sid/adjust', manage, W(async (req) => pay.addAdjustment(t(req), await actor(req), req.params.id, req.params.sid, req.body || {})));
router.post('/programs/:id/statements/:sid/undo-payment', manage, W(async (req) => pay.undoLastPayment(t(req), await actor(req), req.params.id, req.params.sid)));
router.get('/programs/:id/payouts/export', view, async (req, res) => {
  try {
    const month = String(req.query.month || '');
    const csv = await pay.exportCsv(t(req), req.params.id, month);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="incentives-${month.replace(/[^\d-]/g, '')}.csv"`);
    res.send('﻿' + csv);
  } catch (e: any) {
    const status = e instanceof EmployeeError ? e.status : 500;
    if (status === 500) console.error('[incentives] export', e);
    res.status(status).json({ success: false, message: status === 500 ? 'Could not export' : e.message });
  }
});

export default router;
