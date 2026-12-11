/**
 * Google Sheets Sync (2026-12-09): the connected Google account, choosing students, building the rows,
 * writing the sheet, sharing it, and the schedule. Real database; Google's REST API is faked here.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);

import User from '../../models/User';
import Batch from '../../models/Batch';
import StudentProfile from '../../models/StudentProfile';
import PlacementDrive from '../../models/PlacementDrive';
import { GoogleConnection } from '../../models/GoogleConnection';
import { SheetSync } from '../../models/SheetSync';
import * as g from '../../services/googleSheets/googleClient';
import * as svc from '../../services/sheetSync/sheetSyncService';
import { decryptField } from '../../utils/fieldCrypto';

const T = new mongoose.Types.ObjectId();
const TID = String(T);
const ADMIN = new mongoose.Types.ObjectId();
let batchA: any; let batchP: any; let ravi: any; let sita: any; let arjun: any; let other: any;

/* ── A fake Google ──────────────────────────────────────────────────────── */
type Call = { method: string; url: string; body: any };
let calls: Call[] = [];
let tokenOk = true;
let permSeq = 0;
let fileSeq = 0; let folderSeq = 0; let uploadFails = false;
const goneFiles = new Set<string>();
const json = (status: number, body: any) => ({ ok: status < 400, status, json: async () => body }) as any;
const fakeFetch = jest.fn(async (url: any, init: any = {}) => {
  const u = String(url); const method = init.method || 'GET';
  let body: any = init.body;
  try { body = typeof body === 'string' && body.startsWith('{') ? JSON.parse(body) : body; } catch { /* form body */ }
  calls.push({ method, url: u, body });
  if (u.startsWith('https://oauth2.googleapis.com/token')) {
    if (!tokenOk) return json(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' });
    const b64 = (o: any) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const idToken = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ email: 'placements@college.edu' })}.sig`;
    return json(200, { access_token: 'at-1', expires_in: 3600, refresh_token: 'rt-secret', scope: 'openid email https://www.googleapis.com/auth/drive.file', id_token: idToken });
  }
  if (u.startsWith('https://oauth2.googleapis.com/revoke')) return json(200, {});
  if (u === 'https://sheets.googleapis.com/v4/spreadsheets' && method === 'POST') return json(200, { spreadsheetId: 'SHEET1234567890abcdefghij', spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/SHEET1234567890abcdefghij/edit', properties: { title: body.properties.title } });
  if (u.includes('/spreadsheets/') && method === 'GET') return json(200, { properties: { title: 'Infosys drive' }, spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/X/edit', sheets: [{ properties: { sheetId: 0, title: 'LMS data' } }] });
  // Drive files (resumes)
  if (u.startsWith('https://www.googleapis.com/upload/drive/v3/files')) {
    if (uploadFails) return json(500, { error: { message: 'Backend Error' } });
    const meta = JSON.parse(/\{.*?\}(?=\r\n)/.exec(Buffer.from(init.body).toString('latin1'))![0]);
    const id = method === 'PATCH' ? decodeURIComponent(u.split('/files/')[1].split('?')[0]) : `FILE${++fileSeq}`;
    if (method === 'PATCH' && goneFiles.has(id)) return json(404, { error: { message: 'File not found' } });
    return json(200, { id, name: meta.name, webViewLink: `https://drive.google.com/file/d/${id}/view` });
  }
  if (u.startsWith('https://www.googleapis.com/drive/v3/files?') && method === 'POST') return json(200, { id: `FOLDER${++folderSeq}`, name: body.name, webViewLink: 'https://drive.google.com/drive/folders/F' });
  if (/drive\/v3\/files\/[^/?]+\?fields=id,trashed/.test(u)) { const id = u.split('/files/')[1].split('?')[0]; return goneFiles.has(id) ? json(404, { error: { message: 'File not found' } }) : json(200, { id, trashed: false }); }
  if (/drive\/v3\/files\/[^/?]+\?fields=id,name,webViewLink/.test(u) && method === 'PATCH') { const id = u.split('/files/')[1].split('?')[0]; return goneFiles.has(id) ? json(404, { error: { message: 'File not found' } }) : json(200, { id, name: body.name, webViewLink: `https://drive.google.com/file/d/${id}/view` }); }
  if (u.includes('/permissions') && method === 'POST') return json(200, { id: `perm-${++permSeq}` });
  if (u.includes('/permissions/') && method === 'DELETE') return json(204, {});
  return json(200, {});
});

/** The link put on the cell showing this text (Sheets updateCells). */
const linkOn = (text: string) => calls.filter((c) => c.url.endsWith(':batchUpdate')).flatMap((c) => c.body.requests || [])
  .map((r: any) => r.updateCells?.rows?.[0]?.values?.[0]).filter((v: any) => v?.userEnteredValue?.stringValue === text).at(-1)?.textFormatRuns?.[0]?.format?.link?.uri;
const valuesWritten = () => calls.filter((c) => c.method === 'PUT' && c.url.includes('/values/')).map((c) => c.body.values).at(-1);

beforeAll(async () => { await startMongo(); (global as any).fetch = fakeFetch; process.env.GOOGLE_OAUTH_CLIENT_ID = 'cid'; process.env.GOOGLE_OAUTH_CLIENT_SECRET = 'cs'; process.env.GOOGLE_OAUTH_REDIRECT_URL = 'https://lms.test/api/v1/google-sheets/oauth/callback'; process.env.FRONTEND_URL = 'https://lms.test'; });
afterAll(stopMongo);
beforeEach(async () => {
  await clearCollections();
  calls = []; tokenOk = true; permSeq = 0; fileSeq = 0; folderSeq = 0; uploadFails = false; goneFiles.clear(); g.forgetTokens();
  batchA = await Batch.create({ tenantId: T, name: 'JFS Jan 2026', courseId: new mongoose.Types.ObjectId(), startDate: new Date(), endDate: new Date(), createdBy: ADMIN } as any).catch(async () => (await Batch.collection.insertOne({ tenantId: T, name: 'JFS Jan 2026', isActive: true } as any)).insertedId);
  batchA = batchA._id || batchA;
  batchP = (await Batch.collection.insertOne({ tenantId: T, name: 'Placement Batch 1', kind: 'placement', isActive: true } as any)).insertedId;
  const mk = async (firstName: string, extra: any = {}) => (await User.collection.insertOne({ tenantId: T, firstName, lastName: 'K', email: `${firstName.toLowerCase()}@x.test`, role: 'STUDENT', isActive: true, ...extra } as any)).insertedId;
  ravi = await mk('Ravi', { batchId: batchA });
  sita = await mk('Sita', { batchId: batchA });
  arjun = await mk('Arjun', { placementBatchIds: [batchP] });
  other = await mk('Other');
  await StudentProfile.collection.insertMany([
    { userId: ravi, tenantId: T, personalInfo: { firstName: 'Ravi', surname: 'Kumar', email: 'ravi@x.test', mobileNumber: '9000000001' }, education: { tenthClass: { percentage: 88 }, intermediate: { percentage: 91 }, degree: { branch: 'CSE', percentage: 72, graduationYear: 2025 } }, professionalProfiles: { linkedInUrl: 'https://linkedin.com/in/ravi', resumeUrl: '/uploads/profiles/resume-1.pdf' } },
    { userId: sita, tenantId: T, personalInfo: { firstName: 'Sita', surname: 'Devi', email: 'sita@x.test', mobileNumber: '9000000002' }, education: { tenthClass: { percentage: 95 }, degree: { branch: 'ECE', percentage: 58, graduationYear: 2024 } } },
  ] as any);
  await GoogleConnection.create({ tenantId: T, email: 'placements@college.edu', refreshTokenEnc: require('../../utils/fieldCrypto').encryptField('rt-secret'), scope: 'drive.file' });
});

const COLS = [{ field: 'fullName' }, { field: 'email' }, { field: 'phone' }, { field: 'tenthPercent', label: 'SSC %' }, { field: 'graduationPercent' }, { field: 'resumeUrl' }];

it('connecting: the signed state names the institute; the sign-in is stored encrypted; a forged state is refused', async () => {
  await GoogleConnection.deleteMany({});
  const state = g.signState(TID, String(ADMIN));
  expect(g.authUrl(state)).toContain('scope=openid+email+https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive.file');
  const r = await g.finishConnect(g.readState(state).tenantId, String(ADMIN), 'code-1');
  expect(r.email).toBe('placements@college.edu');
  const c: any = await GoogleConnection.findOne({ tenantId: T }).lean();
  expect(c.refreshTokenEnc).not.toContain('rt-secret');
  expect(decryptField(c.refreshTokenEnc)).toBe('rt-secret');
  expect(() => g.readState(Buffer.from(JSON.stringify({ t: TID })).toString('base64'))).toThrow(/expired/);
});

it('by batch: the batch\'s students and the placement batch\'s, chosen columns and labels, name order; a new sheet shared with the people', async () => {
  const s: any = await svc.createSync(TID, String(ADMIN), {
    name: 'Infosys drive', criteria: { kind: 'batch', batchIds: [batchA, batchP] }, columns: COLS,
    sheet: { mode: 'new', title: 'Infosys drive — students' },
    share: [{ email: 'Officer@College.edu', role: 'writer' }, { email: 'hr@infosys.test', role: 'reader' }, { email: 'not-an-email' }],
  });
  expect(s.lastResult).toMatchObject({ ok: true, rows: 3 });
  expect(s.share.map((x: any) => [x.email, x.role, x.permissionId])).toEqual([['officer@college.edu', 'writer', 'perm-1'], ['hr@infosys.test', 'reader', 'perm-2']]);
  const created = calls.find((c) => c.url === 'https://sheets.googleapis.com/v4/spreadsheets')!;
  expect(created.body.properties.title).toBe('Infosys drive — students');
  const v = valuesWritten();
  expect(v[0]).toEqual(['Full Name', 'Email', 'Mobile Number', 'SSC %', 'Graduation %', 'Resume Link']);
  expect(v.slice(1).map((r: any[]) => r[0])).toEqual(['Arjun K', 'Ravi Kumar', 'Sita Devi']);
  const raviRow = v.find((r: any[]) => r[0] === 'Ravi Kumar');
  expect(raviRow.slice(1, 5)).toEqual(['ravi@x.test', '9000000001', 88, 72]);
  // The resume shows its file name; resume-1.pdf is not on this server, so it links to the LMS copy.
  expect(raviRow[5]).toBe('Ravi Kumar - Resume.pdf');
  expect(linkOn('Ravi Kumar - Resume.pdf')).toBe('https://lms.test/resume/file?src=%2Fuploads%2Fprofiles%2Fresume-1.pdf&name=Ravi+Kumar');
  expect(s.lastResult.warning).toMatch(/could not be put in Google Drive/);
  expect(v.find((r: any[]) => r[0] === 'Arjun K')[1]).toBe('arjun@x.test'); // no profile: the account's details
  // Only the sync's own tab is cleared and written.
  expect(calls.some((c) => c.url.includes(encodeURIComponent("'LMS data'")) && c.url.endsWith(':clear'))).toBe(true);
});

it('filters on top: minimum graduation %, graduation year, branch', async () => {
  const r = await svc.buildRows(TID, svc.cleanCriteria({ kind: 'batch', batchIds: [batchA], minGraduation: 60 }), svc.cleanColumns(COLS));
  expect(r.rows.map((x) => x[0])).toEqual(['Ravi Kumar']);
  const y = await svc.buildRows(TID, svc.cleanCriteria({ kind: 'batch', batchIds: [batchA], graduationYears: [2024] }), svc.cleanColumns(COLS));
  expect(y.rows.map((x) => x[0])).toEqual(['Sita Devi']);
  const b = await svc.buildRows(TID, svc.cleanCriteria({ kind: 'batch', batchIds: [batchA], branches: ['cse'] }), svc.cleanColumns(COLS));
  expect(b.rows.map((x) => x[0])).toEqual(['Ravi Kumar']);
});

it('empty profile fields: left out and counted by default; the switch keeps them; failing a filter is not "empty"', async () => {
  // Ravi has a 12th %, Sita has none, Arjun (placement batch) has no profile at all.
  const both = [batchA, batchP];
  const off = await svc.buildRows(TID, svc.cleanCriteria({ kind: 'batch', batchIds: both, minTwelfth: 60 }), svc.cleanColumns(COLS));
  expect(off.rows.map((x) => x[0])).toEqual(['Ravi Kumar']);
  expect(off.missing).toEqual({ students: 2, included: false, byField: { twelfthPercent: 2 } });

  const on = await svc.buildRows(TID, svc.cleanCriteria({ kind: 'batch', batchIds: both, minTwelfth: 60, includeMissing: true }), svc.cleanColumns(COLS));
  expect(on.count).toBe(3);
  expect(on.missing).toMatchObject({ students: 2, included: true });

  // Sita's graduation % is 58: she FAILS that filter, so she is out and not counted as empty.
  const two = await svc.buildRows(TID, svc.cleanCriteria({ kind: 'batch', batchIds: both, minTwelfth: 60, minGraduation: 60, includeMissing: true }), svc.cleanColumns(COLS));
  expect(two.rows.map((x) => x[0]).sort()).toEqual(['Arjun K', 'Ravi Kumar'].sort());
  expect(two.missing).toEqual({ students: 1, included: true, byField: { twelfthPercent: 1, graduationPercent: 1 } });

  // No filters set: nobody is "missing" anything.
  const none = await svc.buildRows(TID, svc.cleanCriteria({ kind: 'batch', batchIds: both }), svc.cleanColumns(COLS));
  expect(none.missing.students).toBe(0);
  // The choice is saved with the sync's criteria.
  expect(svc.cleanCriteria({ kind: 'batch', batchIds: both, includeMissing: 'yes' }).includeMissing).toBe(false);
});

it('by drive: its applicants, narrowed to the chosen statuses, with a Drive Status column', async () => {
  const d = await PlacementDrive.collection.insertOne({ tenantId: T, companyName: 'Infosys', role: 'SE', applicants: [ravi, sita, arjun], applicantStatuses: { [String(ravi)]: 'shortlisted', [String(sita)]: 'rejected' }, isActive: true } as any);
  const all = await svc.buildRows(TID, svc.cleanCriteria({ kind: 'drive', driveId: d.insertedId }), svc.cleanColumns([{ field: 'fullName' }, { field: 'driveStatus' }]));
  expect(all.rows).toEqual([['Arjun K', 'Applied'], ['Ravi Kumar', 'Shortlisted'], ['Sita Devi', 'Rejected']]);
  const short = await svc.buildRows(TID, svc.cleanCriteria({ kind: 'drive', driveId: d.insertedId, driveStatuses: ['shortlisted', 'applied'] }), svc.cleanColumns([{ field: 'fullName' }]));
  expect(short.rows.map((x) => x[0])).toEqual(['Arjun K', 'Ravi Kumar']);
});

it('individual students only from this institute; another institute\'s student is ignored', async () => {
  const outsider = (await User.collection.insertOne({ tenantId: new mongoose.Types.ObjectId(), firstName: 'Outsider', role: 'STUDENT', email: 'o@y.test' } as any)).insertedId;
  const r = await svc.buildRows(TID, svc.cleanCriteria({ kind: 'individual', userIds: [sita, outsider] }), svc.cleanColumns([{ field: 'fullName' }]));
  expect(r.rows).toEqual([['Sita Devi']]);
});

it('changing the sharing: removed people lose access, a role change re-shares, the rest are left alone', async () => {
  const s: any = await svc.createSync(TID, String(ADMIN), { criteria: { kind: 'batch', batchIds: [batchA] }, columns: COLS, sheet: { mode: 'new', title: 'X' }, share: [{ email: 'a@c.edu', role: 'writer' }, { email: 'b@c.edu', role: 'reader' }, { email: 'c@c.edu', role: 'reader' }] });
  calls = [];
  const u: any = await svc.updateSync(TID, String(ADMIN), s._id, { share: [{ email: 'a@c.edu', role: 'writer' }, { email: 'b@c.edu', role: 'writer' }] });
  expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.url.split('/permissions/')[1])).toEqual(['perm-2', 'perm-3']);
  expect(calls.filter((c) => c.method === 'POST' && c.url.includes('/permissions')).map((c) => c.body.emailAddress)).toEqual(['b@c.edu']);
  expect(u.share.map((x: any) => [x.email, x.role, x.permissionId])).toEqual([['a@c.edu', 'writer', 'perm-1'], ['b@c.edu', 'writer', 'perm-4']]);
});

it('the schedule: due auto-syncs only — not a paused one, not one synced a moment ago', async () => {
  const s: any = await svc.createSync(TID, String(ADMIN), { criteria: { kind: 'batch', batchIds: [batchA] }, columns: COLS, sheet: { mode: 'new', title: 'X' }, intervalMinutes: 30 });
  expect(await svc.runDueSyncs(new Date(Date.now() + 5 * 60_000))).toBe(0);
  expect(await svc.runDueSyncs(new Date(Date.now() + 31 * 60_000))).toBe(1);
  await svc.updateSync(TID, String(ADMIN), s._id, { active: false });
  expect(await svc.runDueSyncs(new Date(Date.now() + 120 * 60_000))).toBe(0);
});

it('Google refusing the saved sign-in: the sync records the problem and the connection asks to reconnect', async () => {
  const s: any = await svc.createSync(TID, String(ADMIN), { criteria: { kind: 'batch', batchIds: [batchA] }, columns: COLS, sheet: { mode: 'new', title: 'X' } });
  g.forgetTokens(); tokenOk = false;
  const r = await svc.runSync(s._id);
  expect(r).toMatchObject({ ok: false });
  expect(r!.error).toMatch(/Connect Google again/);
  expect(((await GoogleConnection.findOne({ tenantId: T }).lean()) as any).lastError).toMatch(/Connect Google again/);
  expect(((await SheetSync.findById(s._id).lean()) as any).lastResult.ok).toBe(false);
});

it('refuses: no columns, no batch chosen, an unknown kind', async () => {
  await expect(svc.createSync(TID, String(ADMIN), { criteria: { kind: 'batch', batchIds: [batchA] }, columns: [{ field: 'nonsense' }], sheet: { mode: 'new' } })).rejects.toThrow(/at least one column/);
  expect(() => svc.cleanCriteria({ kind: 'batch', batchIds: [] })).toThrow(/at least one batch/);
  expect(() => svc.cleanCriteria({ kind: 'everyone' })).toThrow(/Choose whose details/);
});

it('Excel without Google: students from two batches, the chosen columns, links clickable; "B.Tech" finds Graduation %', async () => {
  const XLSX = require('xlsx');
  const r = await svc.buildRows(TID, svc.cleanCriteria({ kind: 'batch', batchIds: [batchA, batchP] }), svc.cleanColumns([{ field: 'fullName' }, { field: 'email' }, { field: 'graduationPercent', label: 'B.Tech %' }, { field: 'resumeUrl' }, { field: 'linkedInUrl' }]));
  const wb = XLSX.read(svc.workbook(r.header, r.rows), { type: 'buffer' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  expect(XLSX.utils.sheet_to_json(ws, { header: 1 })[0]).toEqual(['Full Name', 'Email', 'B.Tech %', 'Resume Link', 'LinkedIn']);
  expect(r.rows.map((x) => x[0])).toEqual(['Arjun K', 'Ravi Kumar', 'Sita Devi']);
  expect(ws.D3.l.Target).toMatch(/^https:\/\/lms\.test\/resume\/file\?/); // Ravi's resume
  expect(ws.E3.l.Target).toBe('https://linkedin.com/in/ravi');
  expect(calls.length).toBe(0); // nothing went to Google
  const grad = svc.COLUMNS.find((c) => c.field === 'graduationPercent')!;
  expect(grad.aliases).toEqual(expect.arrayContaining(['b.tech', 'btech %']));
});

/* ── Resumes in Google Drive (2026-12-11) ─────────────────────────────────── */
describe('resumes in Google Drive', () => {
  const fsx = require('fs'); const pathx = require('path');
  const dir = pathx.resolve(__dirname, '..', '..', '..', 'uploads', 'profiles');
  const tag = `drive-test-${Date.now()}`;
  const made: string[] = [];
  const file = (n: string, body = `%PDF-1.4 ${n}`) => { fsx.mkdirSync(dir, { recursive: true }); const f = `${tag}-${n}.pdf`; fsx.writeFileSync(pathx.join(dir, f), body); made.push(pathx.join(dir, f)); return `/uploads/profiles/${f}`; };
  afterAll(() => { for (const f of made) { try { fsx.unlinkSync(f); } catch { /* gone */ } } });
  const uploads = () => calls.filter((c) => c.url.startsWith('https://www.googleapis.com/upload/'));
  const setResume = (userId: any, resumeUrl: string) => StudentProfile.collection.updateOne({ userId }, { $set: { 'professionalProfiles.resumeUrl': resumeUrl } });
  const mkSync = () => svc.createSync(TID, String(ADMIN), { name: 'TCS', criteria: { kind: 'batch', batchIds: [batchA] }, columns: [{ field: 'fullName' }, { field: 'resumeUrl' }], sheet: { mode: 'new' } }) as any;

  it('copies each resume once into a "Student Resumes" folder, anyone with the link can view, the sheet shows the file name', async () => {
    await setResume(ravi, file('ravi'));
    const s = await mkSync();
    expect(s.lastResult).toMatchObject({ ok: true, rows: 2, resumesOnDrive: 1, resumesFailed: 0 });
    expect(s.lastResult.warning).toBeFalsy();
    const folder = calls.find((c) => c.url.startsWith('https://www.googleapis.com/drive/v3/files?') && c.method === 'POST')!;
    expect(folder.body).toEqual({ name: 'Student Resumes', mimeType: 'application/vnd.google-apps.folder' });
    expect(uploads().length).toBe(1);
    expect(Buffer.from(uploads()[0].body).toString('latin1')).toContain('"parents":["FOLDER1"]');
    const anyone = calls.find((c) => c.url.includes('/files/FILE1/permissions'))!;
    expect(anyone.body).toMatchObject({ type: 'anyone', role: 'reader' });
    expect(valuesWritten().find((r: any[]) => r[0] === 'Ravi Kumar')[1]).toBe('Ravi Kumar - Resume.pdf');
    expect(linkOn('Ravi Kumar - Resume.pdf')).toBe('https://drive.google.com/file/d/FILE1/view');

    // Next sync: nothing uploaded again.
    calls = [];
    await svc.runSync(String(s._id));
    expect(uploads().length).toBe(0);
    expect(linkOn('Ravi Kumar - Resume.pdf')).toBe('https://drive.google.com/file/d/FILE1/view');

    // Excel download: the Drive link, and still nothing sent to Google.
    calls = [];
    const XLSX = require('xlsx');
    const r = await svc.buildRows(TID, svc.cleanCriteria({ kind: 'batch', batchIds: [batchA] }), svc.cleanColumns([{ field: 'fullName' }, { field: 'resumeUrl' }]));
    const ws = XLSX.read(svc.workbook(r.header, r.rows), { type: 'buffer' }).Sheets.Students;
    expect(ws.B2.v).toBe('Ravi Kumar - Resume.pdf');
    expect(ws.B2.l.Target).toBe('https://drive.google.com/file/d/FILE1/view');
    expect(calls.length).toBe(0);
  });

  it('a new resume replaces the same Drive file (the link stays); a corrected name renames it', async () => {
    await setResume(ravi, file('v1'));
    const s = await mkSync();
    await setResume(ravi, file('v2', '%PDF-1.4 second version'));
    calls = [];
    await svc.runSync(String(s._id));
    expect(uploads().map((c) => [c.method, c.url.includes('/files/FILE1?')])).toEqual([['PATCH', true]]);
    expect(Buffer.from(uploads()[0].body).toString('latin1')).toContain('second version');
    expect(linkOn('Ravi Kumar - Resume.pdf')).toBe('https://drive.google.com/file/d/FILE1/view');

    await StudentProfile.collection.updateOne({ userId: ravi }, { $set: { 'personalInfo.surname': 'Kumar Reddy' } });
    calls = [];
    await svc.runSync(String(s._id));
    const rename = calls.find((c) => c.method === 'PATCH' && c.url.includes('/drive/v3/files/FILE1?'))!;
    expect(rename.body).toEqual({ name: 'Ravi Kumar Reddy - Resume.pdf' });
    expect(uploads().length).toBe(0);
    expect(linkOn('Ravi Kumar Reddy - Resume.pdf')).toBe('https://drive.google.com/file/d/FILE1/view');
  });

  it('the folder or a file deleted in Drive: copied again', async () => {
    await setResume(ravi, file('again'));
    const s = await mkSync();
    goneFiles.add('FOLDER1');
    calls = [];
    await svc.runSync(String(s._id));
    expect(uploads().length).toBe(1);
    expect(Buffer.from(uploads()[0].body).toString('latin1')).toContain('"parents":["FOLDER2"]');
    expect(linkOn('Ravi Kumar - Resume.pdf')).toBe('https://drive.google.com/file/d/FILE2/view');

    // The file itself deleted, then the student uploads a new resume: a fresh copy, not an error.
    goneFiles.add('FILE2');
    await setResume(ravi, file('again2'));
    calls = [];
    const r: any = await svc.runSync(String(s._id));
    expect(r).toMatchObject({ ok: true, resumesOnDrive: 1, resumesFailed: 0 });
    expect(linkOn('Ravi Kumar - Resume.pdf')).toBe('https://drive.google.com/file/d/FILE3/view');
  });

  it('Drive failing: the sheet is still written, with LMS links and a warning; a link the student typed is kept', async () => {
    await setResume(ravi, file('fail'));
    await setResume(sita, 'https://drive.google.com/file/d/SITA/view');
    uploadFails = true;
    const s = await mkSync();
    expect(s.lastResult).toMatchObject({ ok: true, rows: 2, resumesOnDrive: 0, resumesFailed: 1 });
    expect(s.lastResult.warning).toMatch(/A resume could not be put in Google Drive.*LMS copy/);
    expect(linkOn('Ravi Kumar - Resume.pdf')).toMatch(/^https:\/\/lms\.test\/resume\/file\?src=/);
    expect(linkOn('Sita Devi - Resume')).toBe('https://drive.google.com/file/d/SITA/view');
  });
});
