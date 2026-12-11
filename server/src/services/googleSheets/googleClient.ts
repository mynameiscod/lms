/**
 * Google for Sheets sync (2026-12-09): the institute's connected account (models/GoogleConnection),
 * and the few Sheets / Drive calls the sync needs, over Google's REST API (no googleapis package).
 *
 * Scope drive.file: the app reaches only the sheets it created, or that someone picked in Google's
 * picker. That scope needs no Google app review.
 *
 * Settings (server/.env — never in code):
 *   GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET   the OAuth client (type "Web application")
 *   GOOGLE_OAUTH_REDIRECT_URL                            https://<platform>/api/v1/google-sheets/oauth/callback
 *   GOOGLE_PICKER_API_KEY, GOOGLE_CLOUD_PROJECT_NUMBER   for "Use an existing sheet" (Google Picker)
 */
import jwt from 'jsonwebtoken';
import { jwtSecret } from '../../config/secrets';
import { encryptField, decryptField } from '../../utils/fieldCrypto';
import { GoogleConnection } from '../../models/GoogleConnection';

export const GOOGLE_SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/drive.file'];

export class GoogleError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

export function googleConfig() {
  return {
    clientId: process.env.GOOGLE_OAUTH_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET || '',
    redirectUrl: process.env.GOOGLE_OAUTH_REDIRECT_URL || '',
    pickerKey: process.env.GOOGLE_PICKER_API_KEY || '',
    projectNumber: process.env.GOOGLE_CLOUD_PROJECT_NUMBER || '',
  };
}
export const googleConfigured = () => { const c = googleConfig(); return !!(c.clientId && c.clientSecret && c.redirectUrl); };

// ── Signing in ────────────────────────────────────────────────────────────────

/** Signed, so a forged callback cannot attach someone's Google account to another institute. */
export function signState(tenantId: string, userId: string): string {
  return jwt.sign({ t: tenantId, u: userId, k: 'google-sheets' }, jwtSecret(), { expiresIn: '15m' });
}
export function readState(state: string): { tenantId: string; userId: string } {
  try {
    const p: any = jwt.verify(String(state || ''), jwtSecret());
    if (p?.k !== 'google-sheets' || !p.t) throw new Error('bad');
    return { tenantId: String(p.t), userId: String(p.u || '') };
  } catch { throw new GoogleError('The Google sign-in link expired. Try Connect again.'); }
}

export function authUrl(state: string): string {
  const c = googleConfig();
  if (!googleConfigured()) throw new GoogleError('Google is not set up on this server yet (GOOGLE_OAUTH_* settings).', 503);
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.searchParams.set('client_id', c.clientId);
  u.searchParams.set('redirect_uri', c.redirectUrl);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', GOOGLE_SCOPES.join(' '));
  u.searchParams.set('access_type', 'offline');
  u.searchParams.set('prompt', 'consent'); // always hand back a refresh token
  u.searchParams.set('include_granted_scopes', 'true');
  u.searchParams.set('state', state);
  return u.toString();
}

async function tokenCall(body: Record<string, string>) {
  const c = googleConfig();
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, ...body }).toString(),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new GoogleError(j.error_description || j.error || `Google sign-in failed (${r.status})`, r.status === 400 || r.status === 401 ? 401 : 502);
  return j;
}

/** The code Google sent back → the stored connection. */
export async function finishConnect(tenantId: string, userId: string, code: string) {
  const t = await tokenCall({ code, grant_type: 'authorization_code', redirect_uri: googleConfig().redirectUrl });
  if (!t.refresh_token) throw new GoogleError('Google did not give a lasting sign-in. Remove the app at myaccount.google.com/permissions and connect again.');
  const scope = String(t.scope || '');
  if (!scope.includes('drive.file')) throw new GoogleError('Allow "See, edit, create and delete only the specific Google Drive files you use with this app" on the Google screen, then connect again.');
  let email = '';
  try {
    const p: any = jwt.decode(String(t.id_token || ''));
    email = String(p?.email || '');
  } catch { /* the email is a label only */ }
  const doc = await GoogleConnection.findOneAndUpdate(
    { tenantId },
    { $set: { email, refreshTokenEnc: encryptField(t.refresh_token), scope, connectedBy: userId || undefined, connectedAt: new Date() }, $unset: { lastError: 1, lastErrorAt: 1 } },
    { upsert: true, new: true },
  );
  tokens.set(String(tenantId), { token: t.access_token, until: Date.now() + (Number(t.expires_in || 3600) - 120) * 1000 });
  return { email: doc.email };
}

const tokens = new Map<string, { token: string; until: number }>();

/** A fresh access token for the institute's account (cached until shortly before it expires). */
export async function accessToken(tenantId: string): Promise<string> {
  const hit = tokens.get(String(tenantId));
  if (hit && hit.until > Date.now()) return hit.token;
  const conn = await GoogleConnection.findOne({ tenantId }).lean();
  if (!conn) throw new GoogleError('Connect a Google account first (Google Sheets Sync → Connect Google).', 409);
  const refresh = decryptField(conn.refreshTokenEnc);
  if (!refresh) throw new GoogleError('The saved Google sign-in can no longer be read. Connect Google again.', 409);
  try {
    const t = await tokenCall({ refresh_token: refresh, grant_type: 'refresh_token' });
    tokens.set(String(tenantId), { token: t.access_token, until: Date.now() + (Number(t.expires_in || 3600) - 120) * 1000 });
    return t.access_token;
  } catch (e: any) {
    if (e instanceof GoogleError && e.status === 401) {
      await GoogleConnection.updateOne({ tenantId }, { $set: { lastError: 'Google refused the saved sign-in (it was removed or the password changed). Connect Google again.', lastErrorAt: new Date() } });
      throw new GoogleError('Google refused the saved sign-in. Connect Google again.', 409);
    }
    throw e;
  }
}

export async function disconnect(tenantId: string) {
  const conn = await GoogleConnection.findOne({ tenantId }).lean();
  tokens.delete(String(tenantId));
  if (!conn) return;
  const refresh = decryptField(conn.refreshTokenEnc);
  if (refresh) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refresh)}`, { method: 'POST' }).catch(() => undefined);
  await GoogleConnection.deleteOne({ tenantId });
}

/** Tests: forget cached access tokens. */
export function forgetTokens() { tokens.clear(); }

// ── Sheets and Drive ──────────────────────────────────────────────────────────

async function call(tenantId: string, url: string, init: RequestInit = {}) {
  const token = await accessToken(tenantId);
  const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j?.error?.message || `Google returned ${r.status}`;
    if (r.status === 404) throw new GoogleError('The Google Sheet was not found. It may have been deleted, or it was not picked through "Use an existing sheet".', 404);
    if (r.status === 403) throw new GoogleError(`Google refused: ${msg}`, 403);
    throw new GoogleError(msg, r.status >= 500 ? 502 : 400);
  }
  return j;
}

const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const range = (tab: string, cell = 'A1') => encodeURIComponent(`'${tab.replace(/'/g, "''")}'!${cell}`);

export async function createSpreadsheet(tenantId: string, title: string, tab: string): Promise<{ spreadsheetId: string; url: string; title: string }> {
  const j = await call(tenantId, SHEETS, { method: 'POST', body: JSON.stringify({ properties: { title }, sheets: [{ properties: { title: tab, gridProperties: { frozenRowCount: 1 } } }] }) });
  return { spreadsheetId: j.spreadsheetId, url: j.spreadsheetUrl, title: j.properties?.title || title };
}

export async function spreadsheetInfo(tenantId: string, spreadsheetId: string): Promise<{ title: string; url: string; tabs: { id: number; title: string }[] }> {
  const j = await call(tenantId, `${SHEETS}/${encodeURIComponent(spreadsheetId)}?fields=properties.title,spreadsheetUrl,sheets.properties(sheetId,title)`);
  return { title: j.properties?.title || '', url: j.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`, tabs: (j.sheets || []).map((s: any) => ({ id: s.properties.sheetId, title: s.properties.title })) };
}

/**
 * Replace everything in the tab with these rows (header first). The tab is made if it is missing.
 * Other tabs of the sheet are never touched, so the placement team can add their own.
 */
/** A cell that shows text (e.g. "Ravi Kumar - Resume.pdf") and opens a link when clicked. */
export interface LinkCell { text: string; url: string }
export type SheetCell = string | number | LinkCell;
export const isLinkCell = (v: any): v is LinkCell => !!v && typeof v === 'object' && typeof v.url === 'string';

export async function writeTab(tenantId: string, spreadsheetId: string, tab: string, rows: SheetCell[][]) {
  const info = await spreadsheetInfo(tenantId, spreadsheetId);
  let sheet = info.tabs.find((t) => t.title === tab);
  if (!sheet) {
    const add = await call(tenantId, `${SHEETS}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests: [{ addSheet: { properties: { title: tab, gridProperties: { frozenRowCount: 1 } } } }] }) });
    sheet = { id: add.replies?.[0]?.addSheet?.properties?.sheetId, title: tab };
  }
  await call(tenantId, `${SHEETS}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`'${tab.replace(/'/g, "''")}'`)}:clear`, { method: 'POST', body: '{}' });
  // Links from the last sync stay on a cell after its value is cleared: take them all off first.
  await call(tenantId, `${SHEETS}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests: [{ updateCells: { range: { sheetId: sheet.id }, fields: 'textFormatRuns' } }] }) });
  const values = rows.map((r) => r.map((v) => (isLinkCell(v) ? v.text : v)));
  await call(tenantId, `${SHEETS}/${encodeURIComponent(spreadsheetId)}/values/${range(tab)}?valueInputOption=RAW`, { method: 'PUT', body: JSON.stringify({ values }) });
  // Link cells: the text stays, a link is put on it (the file name shows, a click opens the file).
  const links: any[] = [];
  rows.forEach((r, ri) => r.forEach((v, ci) => {
    if (!isLinkCell(v) || !v.text) return;
    links.push({ updateCells: {
      range: { sheetId: sheet!.id, startRowIndex: ri, endRowIndex: ri + 1, startColumnIndex: ci, endColumnIndex: ci + 1 },
      rows: [{ values: [{ userEnteredValue: { stringValue: v.text }, textFormatRuns: [{ startIndex: 0, format: { link: { uri: v.url }, underline: true, foregroundColor: { red: 0.07, green: 0.33, blue: 0.8 } } }] }] }],
      fields: 'userEnteredValue,textFormatRuns',
    } });
  }));
  for (let i = 0; i < links.length; i += 500) {
    await call(tenantId, `${SHEETS}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests: links.slice(i, i + 500) }) });
  }
  // A bold, frozen header row and columns sized to their content.
  const cols = Math.max(1, rows[0]?.length || 1);
  await call(tenantId, `${SHEETS}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ requests: [
      { repeatCell: { range: { sheetId: sheet.id, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true }, backgroundColor: { red: 0.9, green: 0.96, blue: 0.97 } } }, fields: 'userEnteredFormat(textFormat,backgroundColor)' } },
      { updateSheetProperties: { properties: { sheetId: sheet.id, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
      { autoResizeDimensions: { dimensions: { sheetId: sheet.id, dimension: 'COLUMNS', startIndex: 0, endIndex: cols } } },
    ] }),
  });
  return { url: info.url, title: info.title };
}

export type ShareRole = 'writer' | 'reader';

/** Share the sheet with these people; returns the permission ids so they can be taken back later. */
export async function share(tenantId: string, fileId: string, people: { email: string; role: ShareRole }[], notify = true) {
  const out: { email: string; role: ShareRole; permissionId?: string; error?: string }[] = [];
  for (const p of people) {
    try {
      const j = await call(tenantId, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions?sendNotificationEmail=${notify}&fields=id`, { method: 'POST', body: JSON.stringify({ type: 'user', role: p.role, emailAddress: p.email }) });
      out.push({ ...p, permissionId: j.id });
    } catch (e: any) { out.push({ ...p, error: e.message }); }
  }
  return out;
}

export async function unshare(tenantId: string, fileId: string, permissionId: string) {
  await call(tenantId, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions/${encodeURIComponent(permissionId)}`, { method: 'DELETE' }).catch((e) => {
    if (!(e instanceof GoogleError && e.status === 404)) throw e; // already gone
  });
}

// ── Drive files (resumes for Sheets Sync, 2026-12-11) ─────────────────────────
// drive.file covers these too: the app only ever sees the folder and files it made itself.

const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
export interface DriveFile { id: string; url: string; name: string }
const asFile = (j: any): DriveFile => ({ id: j.id, url: j.webViewLink || `https://drive.google.com/file/d/${j.id}/view`, name: j.name });

/** Is this file (or folder) still there and not in the bin? */
export async function driveFileAlive(tenantId: string, fileId: string): Promise<boolean> {
  try {
    const j = await call(tenantId, `${DRIVE}/${encodeURIComponent(fileId)}?fields=id,trashed`);
    return !!j.id && !j.trashed;
  } catch (e: any) {
    if (e instanceof GoogleError && e.status === 404) return false;
    throw e;
  }
}

export async function createFolder(tenantId: string, name: string): Promise<DriveFile> {
  const j = await call(tenantId, `${DRIVE}?fields=id,name,webViewLink`, { method: 'POST', body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder' }) });
  return asFile(j);
}

/** Sends the bytes. With fileId the file's content is replaced and its link stays the same. */
async function sendMedia(tenantId: string, opts: { fileId?: string; name: string; mimeType: string; data: Buffer; parentId?: string }): Promise<DriveFile> {
  const token = await accessToken(tenantId);
  const boundary = `cb${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  const meta: any = { name: opts.name };
  if (!opts.fileId && opts.parentId) meta.parents = [opts.parentId];
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${opts.mimeType}\r\n\r\n`),
    opts.data,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const url = `${DRIVE_UPLOAD}${opts.fileId ? `/${encodeURIComponent(opts.fileId)}` : ''}?uploadType=multipart&fields=id,name,webViewLink`;
  const r = await fetch(url, { method: opts.fileId ? 'PATCH' : 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new GoogleError(j?.error?.message || `Google returned ${r.status}`, r.status === 404 ? 404 : r.status >= 500 ? 502 : r.status === 403 ? 403 : 400);
  return asFile(j);
}

export const uploadFile = (tenantId: string, parentId: string, name: string, mimeType: string, data: Buffer) => sendMedia(tenantId, { parentId, name, mimeType, data });
export const replaceFile = (tenantId: string, fileId: string, name: string, mimeType: string, data: Buffer) => sendMedia(tenantId, { fileId, name, mimeType, data });

export async function renameFile(tenantId: string, fileId: string, name: string): Promise<DriveFile> {
  return asFile(await call(tenantId, `${DRIVE}/${encodeURIComponent(fileId)}?fields=id,name,webViewLink`, { method: 'PATCH', body: JSON.stringify({ name }) }));
}

/** Anyone who has the link can view (owner decision 2026-12-11: sheets get forwarded to companies). */
export async function anyoneWithLinkCanView(tenantId: string, fileId: string) {
  await call(tenantId, `${DRIVE}/${encodeURIComponent(fileId)}/permissions?fields=id`, { method: 'POST', body: JSON.stringify({ type: 'anyone', role: 'reader', allowFileDiscovery: false }) });
}
