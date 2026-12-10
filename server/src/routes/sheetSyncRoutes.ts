/**
 * /sheet-syncs — Google Sheets Sync (services/sheetSync/sheetSyncService.ts), 2026-12-09.
 *
 *   GET    /options              columns, batches, courses, drives to choose from
 *   GET    /students?q= | ?ids=  students by name / email (Individual), or by id (names when editing)
 *   POST   /preview              { criteria, columns } → how many students, how many left out for empty fields, the first rows
 *   POST   /excel                { criteria, columns } → the same rows as an .xlsx download
 *   GET    /                     the institute's syncs
 *   POST   /                     create (creates or checks the sheet, shares it, writes it)
 *   PUT    /:id                  change criteria / columns / sharing / auto sync / pause
 *   POST   /:id/sync             write it now
 *   DELETE /:id                  stop syncing (the Google Sheet itself is kept)
 *
 * Placement staff (manage_placement), or any role a super admin gave manage_sheet_sync.
 */
import express, { Response } from 'express';
import mongoose from 'mongoose';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import { AuthenticatedRequest } from '../types';
import { SheetSync } from '../models/SheetSync';
import { GoogleError } from '../services/googleSheets/googleClient';
import * as svc from '../services/sheetSync/sheetSyncService';
import { SHEET_SYNC_PERMS } from './googleSheetsRoutes';

const router = express.Router();
router.use(authMiddleware as any, tenantResolver as any, roleGuard(SHEET_SYNC_PERMS) as any);

const fail = (res: Response, e: any, what: string) => {
  const known = e instanceof svc.SheetSyncError || e instanceof GoogleError;
  const status = known ? e.status : 500;
  if (!known) console.error(`[sheet-sync] ${what}:`, e?.message);
  res.status(status).json({ success: false, message: known ? e.message : `Could not ${what}.` });
};
const T = (req: AuthenticatedRequest) => String(req.tenantId);

/** What the list shows: never the Google permission ids. */
const present = (s: any) => s && ({
  _id: String(s._id), name: s.name, criteria: s.criteria, columns: s.columns,
  sheet: { url: s.sheet?.url, title: s.sheet?.title, tab: s.sheet?.tab, spreadsheetId: s.sheet?.spreadsheetId },
  share: (s.share || []).map((x: any) => ({ email: x.email, role: x.role, error: x.error || undefined })),
  autoSync: s.autoSync, intervalMinutes: s.intervalMinutes, active: s.active,
  lastSyncAt: s.lastSyncAt || null, lastResult: s.lastResult || null, createdAt: s.createdAt, updatedAt: s.updatedAt,
});

router.get('/options', async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: await svc.options(T(req)) }); } catch (e) { fail(res, e, 'load the choices'); }
});

router.get('/students', async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: await svc.searchStudents(T(req), String(req.query.q || ''), String(req.query.ids || '').split(',').filter(Boolean)) }); } catch (e) { fail(res, e, 'search students'); }
});

router.post('/preview', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const criteria = svc.cleanCriteria(req.body?.criteria);
    const columns = svc.cleanColumns(req.body?.columns);
    const r = await svc.buildRows(T(req), criteria, columns);
    res.json({ success: true, data: { count: r.count, missing: r.missing, header: r.header, rows: r.rows.slice(0, 5) } });
  } catch (e) { fail(res, e, 'preview'); }
});

router.post('/excel', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const criteria = svc.cleanCriteria(req.body?.criteria);
    const columns = svc.cleanColumns(req.body?.columns);
    const r = await svc.buildRows(T(req), criteria, columns);
    const name = String(req.body?.name || 'Student details').replace(/[^A-Za-z0-9 _-]+/g, '').trim().slice(0, 60) || 'Student details';
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${name}.xlsx"`);
    res.send(svc.workbook(r.header, r.rows));
  } catch (e) { fail(res, e, 'make the Excel file'); }
});

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const list = await SheetSync.find({ tenantId: new mongoose.Types.ObjectId(T(req)) }).sort({ createdAt: -1 }).lean();
    res.json({ success: true, data: list.map(present) });
  } catch (e) { fail(res, e, 'load the syncs'); }
});

router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try { res.status(201).json({ success: true, data: present(await svc.createSync(T(req), String(req.user!.id), req.body)) }); } catch (e) { fail(res, e, 'create the sync'); }
});

const byId = (req: AuthenticatedRequest) => {
  const id = String(req.params.id || '');
  if (!mongoose.isValidObjectId(id)) throw new svc.SheetSyncError('Sync not found.', 404);
  return id;
};

router.put('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: present(await svc.updateSync(T(req), String(req.user!.id), byId(req), req.body || {})) }); } catch (e) { fail(res, e, 'save the sync'); }
});

router.post('/:id/sync', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = byId(req);
    const s = await SheetSync.findOne({ _id: id, tenantId: T(req) }).select('active').lean();
    if (!s) throw new svc.SheetSyncError('Sync not found.', 404);
    if (!s.active) throw new svc.SheetSyncError('This sync is paused. Resume it first.', 409);
    const result = await svc.runSync(id);
    res.json({ success: true, data: present(await SheetSync.findById(id).lean()), result });
  } catch (e) { fail(res, e, 'sync'); }
});

router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const r = await SheetSync.deleteOne({ _id: byId(req), tenantId: T(req) });
    if (!r.deletedCount) throw new svc.SheetSyncError('Sync not found.', 404);
    res.json({ success: true });
  } catch (e) { fail(res, e, 'delete the sync'); }
});

export default router;
