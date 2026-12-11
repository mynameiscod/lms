/**
 * Google Sheets Sync (2026-12-09): a placement officer picks students (by batch, course, a drive's
 * applicants, or one by one) and the details a company asked for, and the LMS keeps a Google Sheet
 * of them up to date. One row per student, built by the same code as the Talent Pool export
 * (services/talentPoolService.studentViews), so a field means the same thing everywhere.
 *
 * The sheet belongs to the institute's connected Google account (googleSheets/googleClient). The sync
 * owns one tab and replaces it each time; the team's own tabs are never touched.
 */
import mongoose from 'mongoose';
import * as XLSX from 'xlsx';
import User from '../../models/User';
import Batch from '../../models/Batch';
import Course from '../../models/Course';
import Enrollment from '../../models/Enrollment';
import PlacementDrive from '../../models/PlacementDrive';
import CollegeMembership from '../../models/CollegeMembership';
import { SheetSync, ISheetSync, ISheetCriteria, ISheetColumn, ISheetShare, SheetCriteriaKind } from '../../models/SheetSync';
import { FIELDS, studentViews } from '../talentPoolService';
import * as g from '../googleSheets/googleClient';
import { cachedResumeLinks, syncDriveResumes, DriveResumeResult } from './driveResumes';

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const validIds = (a: any): mongoose.Types.ObjectId[] => [...new Set((Array.isArray(a) ? a : []).map(String))].filter((x) => mongoose.isValidObjectId(x)).map(oid);

export class SheetSyncError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

/* ── The columns an officer can pick ─────────────────────────────────────── */
/** aliases: other words people search for ("B.Tech %" finds Graduation %). */
export interface ColumnDef { field: string; label: string; group: string; aliases: string[] }
const GROUP: Record<string, string> = {
  fullName: 'Basic', email: 'Basic', phone: 'Basic', gender: 'Basic', dateOfBirth: 'Basic', address: 'Basic', city: 'Basic', state: 'Basic',
  resumeUrl: 'Profiles', linkedInUrl: 'Profiles', githubUrl: 'Profiles', portfolioUrl: 'Profiles',
  skills: 'Career', expectedRole: 'Career', preferredLocation: 'Career',
};
export const COLUMNS: ColumnDef[] = [
  ...FIELDS.filter((f) => !['status', 'partnerNote'].includes(f.key)).map((f) => ({
    field: f.key, label: f.label === 'Contact Number' ? 'Mobile Number' : f.label, group: GROUP[f.key] || 'Academics',
    aliases: [...f.aliases, ...(f.key === 'graduationPercent' ? ['b.tech', 'btech', 'b.e', 'degree', 'bsc', 'bcom'] : []), ...(f.key === 'fullName' ? ['first name', 'surname'] : [])],
  })),
  { field: 'cgpa', label: 'CGPA', group: 'Academics', aliases: ['gpa', 'grade point'] },
  { field: 'backlogs', label: 'Backlogs', group: 'Academics', aliases: ['arrears', 'kt'] },
  { field: 'rollNumber', label: 'Roll Number', group: 'Basic', aliases: ['hall ticket', 'registration number', 'reg no'] },
  { field: 'batch', label: 'Batch', group: 'LMS', aliases: [] },
  { field: 'course', label: 'Course', group: 'LMS', aliases: ['program'] },
  { field: 'driveStatus', label: 'Drive Status', group: 'LMS', aliases: ['shortlisted', 'selected', 'applied'] },
];
const COLUMN_KEYS = new Map(COLUMNS.map((c) => [c.field, c]));
export const DEFAULT_SHEET_COLUMNS: ISheetColumn[] = ['fullName', 'email', 'phone', 'branch', 'tenthPercent', 'twelfthPercent', 'graduationPercent', 'resumeUrl', 'linkedInUrl', 'githubUrl']
  .map((f) => ({ field: f, label: COLUMN_KEYS.get(f)!.label }));

export function cleanColumns(cols: any): ISheetColumn[] {
  const seen = new Set<string>();
  const out: ISheetColumn[] = [];
  for (const c of Array.isArray(cols) ? cols : []) {
    const field = String(c?.field || '').trim();
    const def = COLUMN_KEYS.get(field);
    if (!def || seen.has(field)) continue;
    seen.add(field);
    out.push({ field, label: String(c?.label || '').trim().slice(0, 80) || def.label });
  }
  return out;
}

/** The filtered profile fields a student may have left empty. */
export type MissingField = 'tenthPercent' | 'twelfthPercent' | 'graduationPercent' | 'graduationYear' | 'branch';

const STATUSES = ['applied', 'shortlisted', 'selected', 'rejected', 'placed'];
const pct = (v: any) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Math.max(0, Math.min(100, Number(v))));

export function cleanCriteria(c: any): ISheetCriteria {
  const kind = String(c?.kind || '') as SheetCriteriaKind;
  if (!['batch', 'course', 'individual', 'drive'].includes(kind)) throw new SheetSyncError('Choose whose details to send: by batch, by course, by drive or individual students.');
  const out: any = {
    kind,
    batchIds: kind === 'batch' ? validIds(c.batchIds) : [],
    courseIds: kind === 'course' ? validIds(c.courseIds) : [],
    userIds: kind === 'individual' ? validIds(c.userIds).slice(0, 2000) : [],
    driveId: kind === 'drive' && mongoose.isValidObjectId(String(c.driveId || '')) ? oid(c.driveId) : null,
    driveStatuses: kind === 'drive' ? [...new Set((Array.isArray(c.driveStatuses) ? c.driveStatuses : []).map(String))].filter((s) => STATUSES.includes(s as string)) : [],
    minTenth: pct(c.minTenth), minTwelfth: pct(c.minTwelfth), minGraduation: pct(c.minGraduation),
    graduationYears: [...new Set((Array.isArray(c.graduationYears) ? c.graduationYears : []).map(Number).filter((y: number) => y > 1950 && y < 2100))],
    branches: [...new Set((Array.isArray(c.branches) ? c.branches : []).map((b: any) => String(b).trim()).filter(Boolean))].slice(0, 50),
    includeMissing: c.includeMissing === true,
  };
  if (kind === 'batch' && !out.batchIds.length) throw new SheetSyncError('Choose at least one batch.');
  if (kind === 'course' && !out.courseIds.length) throw new SheetSyncError('Choose at least one course.');
  if (kind === 'individual' && !out.userIds.length) throw new SheetSyncError('Choose at least one student.');
  if (kind === 'drive' && !out.driveId) throw new SheetSyncError('Choose a placement drive.');
  return out;
}

/* ── Who is in the sheet ─────────────────────────────────────────────────── */
async function chosenStudents(tenantId: string, c: ISheetCriteria): Promise<{ ids: string[]; driveStatus: Map<string, string> }> {
  const t = oid(tenantId);
  const student = { tenantId: t, role: 'STUDENT', isActive: { $ne: false } };
  const driveStatus = new Map<string, string>();
  let ids: string[] = [];
  if (c.kind === 'batch') {
    // Both a student's own batch and the placement batches they were added to.
    const batchIds = (await Batch.find({ _id: { $in: c.batchIds }, tenantId: t }).select('_id').lean()).map((b: any) => b._id);
    ids = (await User.find({ ...student, $or: [{ batchId: { $in: batchIds } }, { placementBatchIds: { $in: batchIds } }] }).select('_id').lean()).map((u: any) => String(u._id));
  } else if (c.kind === 'course') {
    const courseIds = (await Course.find({ _id: { $in: c.courseIds }, tenantId: t }).select('_id').lean()).map((x: any) => x._id);
    const enrolled = (await Enrollment.find({ tenantId: t, courseId: { $in: courseIds }, status: { $ne: 'dropped' } }).select('userId').lean()).map((e: any) => e.userId);
    const batchIds = (await Batch.find({ tenantId: t, courseId: { $in: courseIds } }).select('_id').lean()).map((b: any) => b._id);
    ids = (await User.find({ ...student, $or: [{ _id: { $in: enrolled } }, { batchId: { $in: batchIds } }] }).select('_id').lean()).map((u: any) => String(u._id));
  } else if (c.kind === 'individual') {
    ids = (await User.find({ ...student, _id: { $in: c.userIds } }).select('_id').lean()).map((u: any) => String(u._id));
  } else {
    const d: any = await PlacementDrive.findOne({ _id: c.driveId, tenantId: t }).select('applicants applicantStatuses').lean();
    if (!d) throw new SheetSyncError('That placement drive is no longer there.', 404);
    const statuses: Record<string, string> = d.applicantStatuses instanceof Map ? Object.fromEntries(d.applicantStatuses) : (d.applicantStatuses || {});
    for (const a of d.applicants || []) {
      const st = statuses[String(a)] || 'applied';
      if (c.driveStatuses.length && !c.driveStatuses.includes(st as any)) continue;
      driveStatus.set(String(a), st);
    }
    ids = (await User.find({ ...student, _id: { $in: [...driveStatus.keys()].map(oid) } }).select('_id').lean()).map((u: any) => String(u._id));
  }
  return { ids, driveStatus };
}

const STATUS_LABEL: Record<string, string> = { applied: 'Applied', shortlisted: 'Shortlisted', selected: 'Selected', rejected: 'Rejected', placed: 'Placed' };

/**
 * The students' rows, in name order, with only the chosen columns.
 * resumes: 'drive' copies uploaded resumes to Google Drive first (a sync); 'cached' only uses copies
 * already made (preview, Excel download — nothing goes to Google).
 */
export async function buildRows(tenantId: string, criteria: ISheetCriteria, columns: ISheetColumn[], opts: { resumes?: 'drive' | 'cached' } = {}) {
  const cols = columns.length ? columns : DEFAULT_SHEET_COLUMNS;
  const { ids, driveStatus } = await chosenStudents(tenantId, criteria);
  const views = await studentViews(tenantId, ids);
  const need = new Set(cols.map((c) => c.field));
  // Extras that live outside the student profile.
  const members: any[] = need.has('cgpa') || need.has('backlogs') || need.has('rollNumber')
    ? await CollegeMembership.find({ tenantId: oid(tenantId), userId: { $in: ids.map(oid) } }).select('userId cgpa backlogs rollNumber').lean() : [];
  const mmap = new Map(members.map((m) => [String(m.userId), m]));
  let courseOf = new Map<string, string>();
  if (need.has('course')) {
    const users: any[] = await User.find({ _id: { $in: ids.map(oid) } }).select('batchId').lean();
    const batches: any[] = await Batch.find({ _id: { $in: users.map((u) => u.batchId).filter(Boolean) } }).select('courseId').lean();
    const courses: any[] = await Course.find({ _id: { $in: batches.map((b) => b.courseId).filter(Boolean) } }).select('title').lean();
    const cName = new Map(courses.map((c) => [String(c._id), c.title]));
    const bCourse = new Map(batches.map((b) => [String(b._id), cName.get(String(b.courseId)) || '']));
    courseOf = new Map(users.map((u) => [String(u._id), bCourse.get(String(u.batchId)) || '']));
  }
  // Each filter that is set: a student who fails it is out. A student who has NOT FILLED that field
  // in their profile is "missing" — left out by default and counted, or kept with includeMissing.
  const empty = (x: any) => x === null || x === undefined || String(x).trim() === '';
  const checks: { key: MissingField; value: (v: any) => any; pass: (x: any) => boolean }[] = [];
  if (criteria.minTenth != null) checks.push({ key: 'tenthPercent', value: (v) => v.tenthPercent, pass: (x) => Number(x) >= criteria.minTenth! });
  if (criteria.minTwelfth != null) checks.push({ key: 'twelfthPercent', value: (v) => v.twelfthPercent, pass: (x) => Number(x) >= criteria.minTwelfth! });
  if (criteria.minGraduation != null) checks.push({ key: 'graduationPercent', value: (v) => v.graduationPercent, pass: (x) => Number(x) >= criteria.minGraduation! });
  if (criteria.graduationYears.length) checks.push({ key: 'graduationYear', value: (v) => v.graduationYear, pass: (x) => criteria.graduationYears.includes(Number(x)) });
  if (criteria.branches.length) checks.push({ key: 'branch', value: (v) => v.branch, pass: (x) => criteria.branches.some((b) => String(x).toLowerCase().includes(b.toLowerCase())) });
  const missing = { students: 0, included: !!criteria.includeMissing, byField: {} as Partial<Record<MissingField, number>> };
  let list = [...views.values()].filter((v) => {
    const gaps: MissingField[] = [];
    for (const c of checks) {
      const x = c.value(v);
      if (empty(x)) gaps.push(c.key);
      else if (!c.pass(x)) return false;
    }
    if (!gaps.length) return true;
    missing.students++;
    for (const k of gaps) missing.byField[k] = (missing.byField[k] || 0) + 1;
    return !!criteria.includeMissing;
  });
  list = list.sort((a, b) => a.fullName.localeCompare(b.fullName));
  // Resume links: the file name showing, opening the Drive copy (or the LMS copy until there is one).
  let drive: DriveResumeResult | null = null;
  let resumeLinks = new Map<string, { text: string; url: string }>();
  if (need.has('resumeUrl')) {
    const people = list.map((v) => ({ userId: v.candidateId, fullName: v.fullName, resumeUrl: v.resumeUrl }));
    if (opts.resumes === 'drive') { drive = await syncDriveResumes(tenantId, people); resumeLinks = drive.links; }
    else resumeLinks = await cachedResumeLinks(tenantId, people);
  }
  const cell = (v: any, field: string): g.SheetCell => {
    switch (field) {
      case 'cgpa': return mmap.get(v.candidateId)?.cgpa ?? '';
      case 'backlogs': return mmap.get(v.candidateId)?.backlogs ?? '';
      case 'rollNumber': return mmap.get(v.candidateId)?.rollNumber ?? '';
      case 'batch': return v.batchName || '';
      case 'course': return courseOf.get(v.candidateId) || '';
      case 'driveStatus': return STATUS_LABEL[driveStatus.get(v.candidateId) || ''] || '';
      case 'resumeUrl': {
        const l = resumeLinks.get(v.candidateId);
        return l ? { text: l.text, url: l.url } : '';
      }
      default: { const x = (v as any)[field]; return x === null || x === undefined ? '' : x; }
    }
  };
  const resumes = drive ? { onDrive: drive.onDrive, uploaded: drive.uploaded, failed: drive.failed, error: drive.error } : undefined;
  return { header: cols.map((c) => c.label), rows: list.map((v) => cols.map((c) => cell(v, c.field))), count: list.length, missing, resumes };
}

/* ── Sharing ─────────────────────────────────────────────────────────────── */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function cleanShare(a: any): { email: string; role: 'writer' | 'reader' }[] {
  const seen = new Set<string>();
  const out: { email: string; role: 'writer' | 'reader' }[] = [];
  for (const s of Array.isArray(a) ? a : []) {
    const email = String(s?.email || '').trim().toLowerCase();
    if (!EMAIL.test(email) || seen.has(email)) continue;
    seen.add(email);
    out.push({ email, role: s?.role === 'writer' ? 'writer' : 'reader' });
  }
  if (out.length > 25) throw new SheetSyncError('Share with at most 25 people.');
  return out;
}

/** Bring the sheet's sharing in line with the list: add the new, take back the removed, change roles. */
async function applySharing(tenantId: string, spreadsheetId: string, before: ISheetShare[], want: { email: string; role: 'writer' | 'reader' }[]): Promise<ISheetShare[]> {
  const had = new Map(before.map((s) => [s.email, s]));
  const out: ISheetShare[] = [];
  for (const s of before) {
    const keep = want.find((w) => w.email === s.email);
    if ((!keep || keep.role !== s.role) && s.permissionId) await g.unshare(tenantId, spreadsheetId, s.permissionId);
  }
  const toAdd = want.filter((w) => { const h = had.get(w.email); return !h || h.role !== w.role || !h.permissionId; });
  const added = toAdd.length ? await g.share(tenantId, spreadsheetId, toAdd) : [];
  for (const w of want) {
    const a = added.find((x) => x.email === w.email);
    out.push(a ? { email: w.email, role: w.role, permissionId: a.permissionId, error: a.error } : (had.get(w.email) as ISheetShare));
  }
  return out;
}

/* ── Create, change, run ─────────────────────────────────────────────────── */
export interface SyncInput {
  name?: string;
  criteria: any;
  columns: any;
  sheet: { mode: 'new' | 'existing'; title?: string; spreadsheetId?: string };
  share?: any;
  autoSync?: boolean;
  intervalMinutes?: number;
}

const interval = (n: any) => { const v = Math.round(Number(n)); return Number.isFinite(v) ? Math.min(1440, Math.max(15, v)) : 30; };

export async function createSync(tenantId: string, userId: string, input: SyncInput) {
  const criteria = cleanCriteria(input?.criteria);
  const columns = cleanColumns(input?.columns);
  if (!columns.length) throw new SheetSyncError('Choose at least one column.');
  const people = cleanShare(input?.share);
  const name = String(input?.name || input?.sheet?.title || '').trim().slice(0, 120) || 'Student details';
  let sheet: { spreadsheetId: string; url: string; title: string };
  if (input?.sheet?.mode === 'existing') {
    const id = String(input.sheet.spreadsheetId || '').trim();
    if (!/^[A-Za-z0-9_-]{20,}$/.test(id)) throw new SheetSyncError('Pick the Google Sheet to use.');
    const info = await g.spreadsheetInfo(tenantId, id);
    sheet = { spreadsheetId: id, url: info.url, title: info.title };
  } else {
    sheet = await g.createSpreadsheet(tenantId, String(input?.sheet?.title || name).trim().slice(0, 120) || name, 'LMS data');
  }
  const doc = await SheetSync.create({
    tenantId: oid(tenantId), name, criteria, columns, sheet: { ...sheet, tab: 'LMS data' }, share: [],
    autoSync: input?.autoSync !== false, intervalMinutes: interval(input?.intervalMinutes), active: true,
    createdBy: oid(userId), updatedBy: oid(userId),
  });
  doc.share = await applySharing(tenantId, sheet.spreadsheetId, [], people);
  await doc.save();
  await runSync(String(doc._id));
  return SheetSync.findById(doc._id).lean();
}

export async function updateSync(tenantId: string, userId: string, id: string, input: Partial<SyncInput> & { active?: boolean }) {
  const doc = await SheetSync.findOne({ _id: id, tenantId: oid(tenantId) });
  if (!doc) throw new SheetSyncError('Sync not found.', 404);
  if (input.criteria !== undefined) doc.criteria = cleanCriteria(input.criteria) as any;
  if (input.columns !== undefined) {
    const cols = cleanColumns(input.columns);
    if (!cols.length) throw new SheetSyncError('Choose at least one column.');
    doc.columns = cols;
  }
  if (input.name !== undefined) doc.name = String(input.name).trim().slice(0, 120) || doc.name;
  if (input.autoSync !== undefined) doc.autoSync = !!input.autoSync;
  if (input.intervalMinutes !== undefined) doc.intervalMinutes = interval(input.intervalMinutes);
  if (input.active !== undefined) doc.active = !!input.active;
  if (input.share !== undefined) doc.share = await applySharing(tenantId, doc.sheet.spreadsheetId, doc.share, cleanShare(input.share));
  doc.updatedBy = oid(userId);
  await doc.save();
  if (doc.active && (input.criteria !== undefined || input.columns !== undefined)) await runSync(String(doc._id));
  return SheetSync.findById(doc._id).lean();
}

const running = new Set<string>();

/** Write the sheet now. Never throws: the outcome is saved on the sync (lastResult). */
export async function runSync(id: string): Promise<ISheetSync['lastResult']> {
  if (running.has(id)) return { ok: false, error: 'Already syncing.', at: new Date() };
  running.add(id);
  try {
    const doc = await SheetSync.findById(id);
    if (!doc) return { ok: false, error: 'Sync not found.', at: new Date() };
    let result: NonNullable<ISheetSync['lastResult']>;
    try {
      const t = String(doc.tenantId);
      const { header, rows, count, resumes } = await buildRows(t, doc.criteria, doc.columns, { resumes: 'drive' });
      const w = await g.writeTab(t, doc.sheet.spreadsheetId, doc.sheet.tab || 'LMS data', [header, ...rows]);
      if (w.url) doc.sheet.url = w.url;
      if (w.title) doc.sheet.title = w.title;
      result = { ok: true, rows: count, at: new Date(), ...(resumes ? { resumesOnDrive: resumes.onDrive, resumesFailed: resumes.failed, warning: resumes.error } : {}) };
    } catch (e: any) {
      result = { ok: false, error: String(e?.message || 'Sync failed').slice(0, 300), at: new Date() };
      if (!(e instanceof g.GoogleError) && !(e instanceof SheetSyncError)) console.error('[sheet-sync]', id, e?.message);
    }
    doc.lastResult = result;
    doc.lastSyncAt = result.at;
    await doc.save();
    return result;
  } finally { running.delete(id); }
}

/** The scheduler: every active auto-sync whose interval has passed. One at a time, so Google is not flooded. */
export async function runDueSyncs(now = new Date()) {
  const due = await SheetSync.find({ active: true, autoSync: true }).select('_id lastSyncAt intervalMinutes').lean();
  let ran = 0;
  for (const s of due) {
    const last = s.lastSyncAt ? new Date(s.lastSyncAt).getTime() : 0;
    if (now.getTime() - last < (s.intervalMinutes || 30) * 60_000) continue;
    await runSync(String(s._id));
    ran++;
  }
  return ran;
}

/** The same rows as a file, for a download without Google. */
export function workbook(header: string[], rows: g.SheetCell[][]): Buffer {
  const ws = XLSX.utils.aoa_to_sheet([header, ...rows.map((r) => r.map((v) => (g.isLinkCell(v) ? v.text : v)))]);
  // Links (resume, LinkedIn, GitHub…) clickable in Excel, not plain text. A resume shows its file name.
  rows.forEach((r, ri) => r.forEach((v, ci) => {
    const target = g.isLinkCell(v) ? v.url : typeof v === 'string' && /^https?:\/\//i.test(v) ? v : '';
    if (!target) return;
    const cell = ws[XLSX.utils.encode_cell({ r: ri + 1, c: ci })];
    if (cell) cell.l = { Target: target, Tooltip: 'Open' };
  }));
  ws['!freeze'] = { xSplit: 0, ySplit: 1 } as any;
  ws['!cols'] = header.map((h) => ({ wch: Math.min(45, Math.max(12, h.length + 2)) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Students');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

/** What the page needs to offer choices: batches, courses, drives. */
export async function options(tenantId: string) {
  const t = oid(tenantId);
  const [batches, courses, drives] = await Promise.all([
    Batch.find({ tenantId: t }).select('name kind isActive courseId').sort({ isActive: -1, name: 1 }).limit(500).lean(),
    Course.find({ tenantId: t }).select('title').sort({ title: 1 }).limit(500).lean(),
    PlacementDrive.find({ tenantId: t }).select('companyName role driveDate status applicants').sort({ driveDate: -1, createdAt: -1 }).limit(200).lean(),
  ]);
  return {
    columns: COLUMNS, defaultColumns: DEFAULT_SHEET_COLUMNS,
    batches: batches.map((b: any) => ({ _id: String(b._id), name: b.name, placement: b.kind === 'placement', active: b.isActive !== false })),
    courses: courses.map((c: any) => ({ _id: String(c._id), name: c.title })),
    drives: drives.map((d: any) => ({ _id: String(d._id), name: `${d.companyName}${d.role ? ` — ${d.role}` : ''}`, date: d.driveDate || null, status: d.status, applicants: (d.applicants || []).length })),
  };
}

/** Students matching a name / email, for "Individual" — or, with ids, those students (names when editing). */
export async function searchStudents(tenantId: string, q: string, ids: string[] = []) {
  const s = String(q || '').trim();
  const byIds = validIds(ids).slice(0, 2000);
  if (s.length < 2 && !byIds.length) return [];
  const re = new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const find = byIds.length ? { _id: { $in: byIds } } : { isActive: { $ne: false }, $or: [{ firstName: re }, { lastName: re }, { email: re }] };
  const users: any[] = await User.find({ tenantId: oid(tenantId), role: 'STUDENT', ...find })
    .select('firstName lastName email').limit(byIds.length ? 2000 : 20).lean();
  return users.map((u) => ({ _id: String(u._id), name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email, email: u.email }));
}
