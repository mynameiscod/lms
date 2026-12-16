import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest, ApiResponse } from '../types';
import User from '../models/User';
import { buildLeadScopeFilter } from '../middleware/leadScope';
import { resolveLeadListFilter } from './leadController';
import {
  reassignOptions, planReassign, startReassign, getRun, listRuns, startUndo, BulkReassignError, ReassignInput, Actor,
} from '../services/leadBulkReassignService';
import { BULK_REASSIGN_MAX } from '../models/LeadBulkReassign';

/**
 * Lead Dashboard → "Bulk reassign": share leads out between counsellors (round robin or fewest
 * open leads first), optionally moving them to a stage, with undo. See leadBulkReassignService.
 */

async function actorOf(req: AuthenticatedRequest): Promise<Actor> {
  const u: any = await User.findById(req.user!.id).select('firstName lastName email').lean();
  const name = `${u?.firstName || ''} ${u?.lastName || ''}`.trim() || u?.email || 'Someone';
  return { id: String(req.user!.id), role: req.user!.role, name };
}

const fail = (res: Response, e: any, what: string) => {
  if (e instanceof BulkReassignError) return res.status(e.status).json({ success: false, message: e.message });
  console.error(`[bulk-reassign] ${what}:`, e?.message);
  return res.status(500).json({ success: false, message: `${what} failed`, error: e?.message });
};

/** Which leads the request means: the ticked ids, or every lead matching the table's filters. */
async function inputFrom(req: AuthenticatedRequest): Promise<ReassignInput> {
  const b = req.body || {};
  let leadFilter: Record<string, any>;
  let pickedLabel: string;
  if (Array.isArray(b.leadIds)) {
    const ids = [...new Set(b.leadIds.map(String))] as string[];
    if (!ids.length || ids.length > BULK_REASSIGN_MAX || !ids.every((id) => mongoose.Types.ObjectId.isValid(id))) {
      throw new BulkReassignError(400, `Pick between 1 and ${BULK_REASSIGN_MAX} leads`);
    }
    const scope = await buildLeadScopeFilter(req);
    leadFilter = { _id: { $in: ids.map((id) => new mongoose.Types.ObjectId(id)) }, tenantId: req.tenantId, ...scope };
    pickedLabel = `${ids.length} ticked lead${ids.length === 1 ? '' : 's'}`;
  } else if (b.filters && typeof b.filters === 'object' && !Array.isArray(b.filters)) {
    // Only plain values: the table's query params, never operators.
    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(b.filters)) {
      if (['page', 'limit', 'sort', 'dir'].includes(k) || v === null || v === undefined || v === '') continue;
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') params[k] = String(v);
    }
    ({ filter: leadFilter } = await resolveLeadListFilter(req, params));
    pickedLabel = 'leads matching the filters';
  } else {
    throw new BulkReassignError(400, 'Pick the leads to reassign');
  }
  const split = b.split === 'least_loaded' ? 'least_loaded' : 'round_robin';
  return {
    tenantId: String(req.tenantId), actor: await actorOf(req), leadFilter, pickedLabel,
    counsellorIds: Array.isArray(b.counsellorIds) ? b.counsellorIds.map(String) : [],
    split, genderPreference: b.genderPreference === true,
    stageId: b.stageId ? String(b.stageId) : null, subStageId: b.subStageId ? String(b.subStageId) : null,
    reasonId: b.reasonId ? String(b.reasonId) : null,
    reasonText: typeof b.reasonText === 'string' ? b.reasonText : null,
    reasonDetail: typeof b.reasonDetail === 'string' ? b.reasonDetail : null,
    note: typeof b.note === 'string' ? b.note : null,
  };
}

/** GET /leads/bulk-reassign/options */
export const getBulkReassignOptions = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try { res.json({ success: true, message: 'OK', data: await reassignOptions(String(req.tenantId)) }); }
  catch (e: any) { fail(res, e, 'Loading counsellors'); }
};

/** POST /leads/bulk-reassign/preview — who would get how many; nothing changes. */
export const previewBulkReassign = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const input = await inputFrom(req);
    const plan = await planReassign(input);
    const { planned, ...summary } = plan;
    res.json({ success: true, message: 'OK', data: { ...summary, toReassign: planned.length, pickedLabel: input.pickedLabel } });
  } catch (e: any) { fail(res, e, 'Preview'); }
};

/** POST /leads/bulk-reassign — start a run (it works in the background; read it for progress). */
export const runBulkReassign = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const input = await inputFrom(req);
    const { run, done } = await startReassign(input);
    done.then(() => {
      const io = req.app.get('io');
      if (io && req.tenantId) io.to(`tenant_${req.tenantId}`).emit('leads_bulk_updated', { bulkRunId: String(run._id) });
    }).catch(() => {});
    res.status(202).json({ success: true, message: `Reassigning ${run.total} lead(s)…`, data: { runId: String(run._id), total: run.total } });
  } catch (e: any) { fail(res, e, 'Bulk reassign'); }
};

/** GET /leads/bulk-reassign/runs */
export const listBulkReassignRuns = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try { res.json({ success: true, message: 'OK', data: await listRuns(String(req.tenantId), await actorOf(req)) }); }
  catch (e: any) { fail(res, e, 'Loading reassignments'); }
};

/** GET /leads/bulk-reassign/runs/:runId — progress and result. */
export const getBulkReassignRun = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try { res.json({ success: true, message: 'OK', data: await getRun(String(req.tenantId), String(req.params.runId)) }); }
  catch (e: any) { fail(res, e, 'Loading the reassignment'); }
};

/** POST /leads/bulk-reassign/runs/:runId/undo */
export const undoBulkReassign = async (req: AuthenticatedRequest, res: Response<ApiResponse<any>>) => {
  try {
    const { done } = await startUndo(String(req.tenantId), String(req.params.runId), await actorOf(req));
    done.then(() => {
      const io = req.app.get('io');
      if (io && req.tenantId) io.to(`tenant_${req.tenantId}`).emit('leads_bulk_updated', { bulkRunId: String(req.params.runId), undo: true });
    }).catch(() => {});
    res.status(202).json({ success: true, message: 'Undoing…', data: { runId: String(req.params.runId) } });
  } catch (e: any) { fail(res, e, 'Undo'); }
};
