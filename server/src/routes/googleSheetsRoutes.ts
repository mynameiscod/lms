/**
 * /google-sheets — the institute's Google account for Google Sheets Sync (2026-12-09).
 *
 *   GET  /status            connected? which account? is the server set up?
 *   GET  /connect           the Google sign-in address (the page sends the admin there)
 *   GET  /oauth/callback    Google sends the admin back here (public; the signed state names the institute)
 *   POST /disconnect        sign out and revoke
 *   GET  /picker            what Google's file picker needs ("Use an existing sheet")
 *   POST /test              create a small test sheet, to prove the connection works
 *
 * Placement staff (manage_placement), or any role a super admin gave manage_sheet_sync.
 */
import express, { Response } from 'express';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import { AuthenticatedRequest } from '../types';
import { GoogleConnection } from '../models/GoogleConnection';
import * as g from '../services/googleSheets/googleClient';

const router = express.Router();
export const SHEET_SYNC_PERMS = ['manage_sheet_sync', 'manage_placement'];

const page = () => `${(process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '')}/drives/sheets-sync`;
const fail = (res: Response, e: any, what: string) => {
  const status = e instanceof g.GoogleError ? e.status : 500;
  if (status >= 500) console.error(`[google-sheets] ${what}:`, e?.message);
  res.status(status).json({ success: false, message: status >= 500 && !(e instanceof g.GoogleError) ? `Could not ${what}.` : e.message });
};

// Google sends the browser here, without our login header: the signed state says who and which institute.
router.get('/oauth/callback', async (req, res) => {
  const back = (q: Record<string, string>) => res.redirect(`${page()}?${new URLSearchParams(q).toString()}`);
  try {
    if (req.query.error) return back({ google: 'error', message: req.query.error === 'access_denied' ? 'Google sign-in was cancelled.' : String(req.query.error) });
    const { tenantId, userId } = g.readState(String(req.query.state || ''));
    const { email } = await g.finishConnect(tenantId, userId, String(req.query.code || ''));
    return back({ google: 'connected', email });
  } catch (e: any) {
    console.error('[google-sheets] connect:', e?.message);
    return back({ google: 'error', message: e instanceof g.GoogleError ? e.message : 'Could not connect Google. Try again.' });
  }
});

router.use(authMiddleware as any, tenantResolver as any, roleGuard(SHEET_SYNC_PERMS) as any);

router.get('/status', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const conn: any = await GoogleConnection.findOne({ tenantId: req.tenantId }).select('email connectedAt lastError lastErrorAt').lean();
    const c = g.googleConfig();
    res.json({ success: true, data: {
      configured: g.googleConfigured(),
      pickerReady: !!(c.pickerKey && c.projectNumber),
      connected: !!conn, email: conn?.email || '', connectedAt: conn?.connectedAt || null,
      problem: conn?.lastError || '',
    } });
  } catch (e) { fail(res, e, 'load the Google connection'); }
});

router.get('/connect', async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: { url: g.authUrl(g.signState(String(req.tenantId), String(req.user!.id))) } }); } catch (e) { fail(res, e, 'start Google sign-in'); }
});

router.post('/disconnect', async (req: AuthenticatedRequest, res: Response) => {
  try { await g.disconnect(String(req.tenantId)); res.json({ success: true }); } catch (e) { fail(res, e, 'disconnect Google'); }
});

router.get('/picker', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const c = g.googleConfig();
    if (!c.pickerKey || !c.projectNumber) throw new g.GoogleError('"Use an existing sheet" is not set up on this server yet (GOOGLE_PICKER_API_KEY, GOOGLE_CLOUD_PROJECT_NUMBER). Create a new sheet instead.', 503);
    res.json({ success: true, data: { clientId: c.clientId, apiKey: c.pickerKey, appId: c.projectNumber, token: await g.accessToken(String(req.tenantId)) } });
  } catch (e) { fail(res, e, 'open the Google picker'); }
});

router.post('/test', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const t = String(req.tenantId);
    const sheet = await g.createSpreadsheet(t, 'CodeBegun — connection test', 'LMS data');
    await g.writeTab(t, sheet.spreadsheetId, 'LMS data', [['Check', 'Result'], ['Created by the LMS', 'OK'], ['Time', new Date().toISOString()]]);
    res.json({ success: true, data: sheet });
  } catch (e) { fail(res, e, 'create the test sheet'); }
});

export default router;
