/**
 * Website Requests (2026-12-03): "Join our team" and "Hire from us" from www.codebegun.com.
 *
 * Public side: validate every field, drop bots (hidden "website" field), save the same submission
 * only once within 10 minutes, then tell HR / placement by email and the LMS bell. Saving never
 * waits on, or fails because of, an alert.
 *
 * LMS side: two tabs, each behind its own permission —
 *   view_job_applications  Join our team (HR)
 *   view_hiring_requests   Hire from us  (placement team)
 * Admins hold both. The server checks the permission on every call, list and single entry alike.
 *
 * Nothing here writes a name, email or phone number to the server log.
 */
import crypto from 'crypto';
import mongoose from 'mongoose';
import User from '../models/User';
import {
  WebsiteRequest, WebsiteRequestSettings, WebsiteRequestKind, JOIN_STATUSES, HIRE_STATUSES,
} from '../models/WebsiteRequest';
import { permissionsOf } from '../middleware/roleGuard';
import { createNotifications } from '../notifications/notificationService';
import { EmailService } from './emailService';
import { CODEBEGUN_LOGO_URL, appBase, escapeHtml } from './assessmentEmailTemplate';

export class WebsiteRequestError extends Error {
  constructor(message: string, public status = 400, public fields?: Record<string, string>) { super(message); }
}

export const KINDS: WebsiteRequestKind[] = ['join_team', 'hire'];
export const PERMISSION: Record<WebsiteRequestKind, string> = { join_team: 'view_job_applications', hire: 'view_hiring_requests' };
export const STATUSES: Record<WebsiteRequestKind, readonly string[]> = { join_team: JOIN_STATUSES, hire: HIRE_STATUSES };
export const STATUS_LABEL: Record<string, string> = {
  new: 'New', contacted: 'Contacted', shortlisted: 'Shortlisted', interview: 'Interview', selected: 'Selected', rejected: 'Rejected',
  profiles_shared: 'Profiles shared', interviews: 'Interviews', closed: 'Closed', not_interested: 'Not interested',
};
const KIND_LABEL: Record<WebsiteRequestKind, string> = { join_team: 'Join Our Team', hire: 'Hire From Us' };
export const TAB_SLUG: Record<WebsiteRequestKind, string> = { join_team: 'join-team', hire: 'hire-from-us' };

export const ROLES = ['Technical Trainer', 'Teaching Assistant', 'Career Counsellor', 'Placement / HR', 'Operations', 'Other'];
export const EXPERIENCE = ['Fresher', '1-3 years', '3-6 years', '6-10 years', '10+ years'];

export const isKind = (k: unknown): k is WebsiteRequestKind => k === 'join_team' || k === 'hire';

/* ── Validation ─────────────────────────────────────────────────────────────────────────────── */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Control characters (except tab and newlines) never belong in a form answer.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

type Fields = Record<string, string>;

/** A trimmed string, or undefined when the field is missing. A non-text value is an error. */
function text(b: any, k: string, errors: Fields): string | undefined {
  const v = b?.[k];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string' && typeof v !== 'number') { errors[k] = 'This must be text.'; return undefined; }
  return String(v).replace(CONTROL, '').trim();
}

function required(b: any, k: string, min: number, max: number, errors: Fields, label: string) {
  const v = text(b, k, errors);
  if (errors[k]) return '';
  if (!v) { errors[k] = `${label} is required.`; return ''; }
  if (v.length < min) errors[k] = `${label} must be at least ${min} characters.`;
  else if (v.length > max) errors[k] = `${label} must be ${max} characters or fewer.`;
  return v;
}

function optional(b: any, k: string, max: number, errors: Fields, label: string) {
  const v = text(b, k, errors) || '';
  if (!errors[k] && v.length > max) errors[k] = `${label} must be ${max} characters or fewer.`;
  return v;
}

function email(b: any, errors: Fields) {
  const v = required(b, 'email', 1, 150, errors, 'Email');
  if (!errors.email && !EMAIL_RE.test(v)) errors.email = 'Enter a valid email.';
  return v.toLowerCase();
}

function phone(b: any, re: RegExp, min: number, max: number, errors: Fields) {
  const v = required(b, 'phone', min, max, errors, 'Phone');
  if (!errors.phone && (!re.test(v) || v.replace(/\D/g, '').length < 7)) errors.phone = 'Enter a valid phone number.';
  return v;
}

/** The website sends a normal hyphen; an en dash ("1–3 years") is accepted too. */
const dash = (s: string) => s.replace(/[‐-―]/g, '-').replace(/\s+/g, ' ');

export function validateJoin(b: any) {
  const errors: Fields = {};
  const name = required(b, 'name', 2, 100, errors, 'Name');
  const mail = email(b, errors);
  const tel = phone(b, /^[0-9+\-\s]+$/, 10, 15, errors);
  const roleRaw = required(b, 'role', 1, 60, errors, 'Role');
  const role = ROLES.find((r) => r.toLowerCase() === roleRaw.toLowerCase());
  if (!errors.role && !role) errors.role = 'Choose a role from the list.';
  const expRaw = dash(required(b, 'experience', 1, 30, errors, 'Experience'));
  const experience = EXPERIENCE.find((x) => x.toLowerCase() === expRaw.toLowerCase());
  if (!errors.experience && !experience) errors.experience = 'Choose your experience from the list.';
  const profileUrl = optional(b, 'profileUrl', 500, errors, 'Profile link');
  if (!errors.profileUrl && profileUrl && !/^https?:\/\/[^\s]+$/i.test(profileUrl)) errors.profileUrl = 'The profile link must start with http:// or https://.';
  const message = optional(b, 'message', 3000, errors, 'Message');
  const pageUrl = optional(b, 'pageUrl', 500, errors, 'Page link');
  return { errors, data: { name, email: mail, phone: tel, role: role || '', experience: experience || '', profileUrl, message, pageUrl } };
}

export function validateHire(b: any) {
  const errors: Fields = {};
  const company = required(b, 'company', 2, 150, errors, 'Company');
  const hrName = required(b, 'hrName', 2, 100, errors, 'HR name');
  let positions = 0;
  const p = b?.positions;
  if (p === undefined || p === null || p === '') errors.positions = 'Number of positions is required.';
  else {
    positions = typeof p === 'number' ? p : /^\s*\d+\s*$/.test(String(p)) ? Number(p) : NaN;
    if (!Number.isInteger(positions) || positions < 1 || positions > 1000) errors.positions = 'Enter a whole number from 1 to 1000.';
  }
  const mail = email(b, errors);
  const tel = phone(b, /^[0-9+\-\s()]+$/, 7, 20, errors);
  const address = required(b, 'address', 2, 200, errors, 'Company location');
  const jobDescription = required(b, 'jobDescription', 10, 10000, errors, 'Job description');
  const pageUrl = optional(b, 'pageUrl', 500, errors, 'Page link');
  return { errors, data: { company, hrName, positions, email: mail, phone: tel, address, jobDescription, pageUrl } };
}

/* ── Public submit ──────────────────────────────────────────────────────────────────────────── */

const DEDUPE_MS = 10 * 60_000;
const inFlight = new Set<string>();

function dedupeKeyOf(kind: WebsiteRequestKind, data: Record<string, unknown>) {
  const norm = Object.keys(data).filter((k) => k !== 'pageUrl').sort()
    .map((k) => `${k}=${k === 'phone' ? String(data[k]).replace(/\D/g, '') : String(data[k] ?? '').toLowerCase().replace(/\s+/g, ' ')}`);
  return crypto.createHash('sha256').update(`${kind}|${norm.join('|')}`).digest('hex');
}

/**
 * Save one website submission. Returns the entry id and whether it was new (false = the same
 * form, email, phone and every other field arrived again within 10 minutes).
 */
export async function submit(tenantId: string, kind: WebsiteRequestKind, body: any): Promise<{ id: string; isNew: boolean }> {
  const { errors, data } = kind === 'join_team' ? validateJoin(body) : validateHire(body);
  if (Object.keys(errors).length) throw new WebsiteRequestError('Please check the form.', 400, errors);
  const dedupeKey = dedupeKeyOf(kind, data);
  const lockKey = `${tenantId}:${dedupeKey}`;
  // Two presses arriving together: the second waits for the first, then finds it.
  for (let i = 0; inFlight.has(lockKey) && i < 50; i++) await new Promise((r) => setTimeout(r, 100));
  inFlight.add(lockKey);
  try {
    const dup: any = await WebsiteRequest.findOne({ tenantId, kind, dedupeKey, createdAt: { $gte: new Date(Date.now() - DEDUPE_MS) } }).select('_id').lean();
    if (dup) return { id: String(dup._id), isNew: false };
    const doc = await WebsiteRequest.create({
      tenantId, kind, status: 'new', dedupeKey, ...data,
      history: [{ by: null, byName: 'Website', change: 'Received from the website form', at: new Date() }],
    });
    return { id: String(doc._id), isNew: true };
  } finally {
    inFlight.delete(lockKey);
  }
}

/* ── Who may see what ───────────────────────────────────────────────────────────────────────── */

type Viewer = { id: string; role: string; customRoleId?: any; tenantId?: any };

export async function kindsFor(user: Viewer): Promise<WebsiteRequestKind[]> {
  const perms = await permissionsOf(user);
  return KINDS.filter((k) => perms.includes(PERMISSION[k]));
}

export async function assertKind(user: Viewer, kind: unknown): Promise<WebsiteRequestKind> {
  if (!isKind(kind)) throw new WebsiteRequestError('Unknown tab.', 400);
  if (!(await kindsFor(user)).includes(kind)) throw new WebsiteRequestError('You do not have access to these requests.', 403);
  return kind;
}

const ADMIN_ROLES = ['SUPER_ADMIN', 'TENANT_ADMIN'];
const nameOf = (u: any) => `${u?.firstName || ''} ${u?.lastName || ''}`.trim() || u?.email || 'Someone';

/** Staff of this institute who can open this tab (admins included). */
export async function peopleFor(tenantId: string, kind: WebsiteRequestKind) {
  const users: any[] = await User.find({ tenantId, isActive: { $ne: false }, role: { $nin: ['STUDENT', 'GUEST', 'PLACEMENT_PARTNER'] } })
    .select('firstName lastName email role customRoleId tenantId').lean();
  const out: { _id: string; name: string; email: string; isAdmin: boolean }[] = [];
  for (const u of users) {
    const perms = await permissionsOf({ role: u.role, customRoleId: u.customRoleId, tenantId: u.tenantId });
    if (perms.includes(PERMISSION[kind])) out.push({ _id: String(u._id), name: nameOf(u), email: u.email || '', isAdmin: ADMIN_ROLES.includes(u.role) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/* ── Alerts ─────────────────────────────────────────────────────────────────────────────────── */

export const outbound = {
  email: (tenantId: string, to: string, subject: string, html: string, textBody: string) =>
    new EmailService(tenantId).sendGenericEmail(to, subject, html, textBody),
  bell: (tenantId: string, userIds: string[], title: string, body: string, link: string) =>
    createNotifications(tenantId, userIds, 'general', title, body, link),
};

function detailRows(doc: any): [string, string][] {
  if (doc.kind === 'join_team') {
    return [['Name', doc.name], ['Role', doc.role], ['Experience', doc.experience], ['Phone', doc.phone], ['Email', doc.email],
      ['Profile', doc.profileUrl || '-'], ['Message', doc.message || '-']];
  }
  return [['Company', doc.company], ['HR name', doc.hrName], ['Positions', String(doc.positions)], ['Location', doc.address],
    ['Phone', doc.phone], ['Email', doc.email], ['Job description', doc.jobDescription]];
}

function alertEmail(doc: any, link: string) {
  const isJoin = doc.kind === 'join_team';
  const subject = isJoin ? `New job application: ${doc.role} (${doc.name})` : `New hiring request: ${doc.company} (${doc.positions} position${doc.positions === 1 ? '' : 's'})`;
  const lead = isJoin ? 'Someone applied through "Join our team" on the website.' : 'A company asked to hire from us through the website. The website promises a reply within 24 hours.';
  const rows = detailRows(doc).map(([k, v]) =>
    `<tr><td style="padding:6px 12px 6px 0;color:#475569;vertical-align:top;white-space:nowrap">${escapeHtml(k)}</td><td style="padding:6px 0;white-space:pre-wrap">${escapeHtml(v)}</td></tr>`).join('');
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#F4F8FC;font-family:Arial,Helvetica,sans-serif;color:#102A4F">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F8FC;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #DCE5EF">
<tr><td style="background:#051D64;padding:18px 24px"><img src="${CODEBEGUN_LOGO_URL}" alt="CodeBegun" height="28" style="display:block"></td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 8px;font-size:20px;color:#051D64">${escapeHtml(subject)}</h1>
<p style="margin:0 0 16px;font-size:14px;line-height:1.6">${escapeHtml(lead)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.5;margin-bottom:20px">${rows}</table>
<a href="${link}" style="display:inline-block;background:#359AAD;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px">Open in the LMS</a>
</td></tr></table></td></tr></table></body></html>`;
  const textBody = `${subject}\n${lead}\n\n${detailRows(doc).map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${link}`;
  return { subject, html, text: textBody };
}

/**
 * Tell the team about one new entry: the bell for everyone on that tab (people given the
 * permission; admins only when nobody else holds it), and an email to the addresses set on the
 * page (or, when none are set, to those same people). Never throws.
 */
export async function alertNew(tenantId: string, id: string): Promise<void> {
  try {
    const doc: any = await WebsiteRequest.findById(id).lean();
    if (!doc) return;
    const kind = doc.kind as WebsiteRequestKind;
    const people = await peopleFor(tenantId, kind);
    const team = people.filter((p) => !p.isAdmin);
    const told = team.length ? team : people;
    const link = `/website-requests?tab=${TAB_SLUG[kind]}&open=${id}`;
    const title = kind === 'join_team' ? `🧑‍💼 New job application: ${doc.role}` : `🏢 New hiring request: ${doc.company}`;
    const body = kind === 'join_team' ? `${doc.name} · ${doc.experience}` : `${doc.positions} position${doc.positions === 1 ? '' : 's'} · ${doc.address}. Reply within 24 hours.`;

    let bell = 'nobody to tell';
    if (told.length) {
      try { await outbound.bell(tenantId, told.map((p) => p._id), title, body, link); bell = `sent to ${told.length}`; }
      catch (e: any) { bell = `failed: ${String(e?.message || e).slice(0, 120)}`; }
    }

    const settings: any = await WebsiteRequestSettings.findOne({ tenantId }).lean();
    const typed: string[] = (kind === 'join_team' ? settings?.joinTeamEmails : settings?.hireEmails) || [];
    const to = typed.length ? typed : told.map((p) => p.email).filter(Boolean);
    let email = 'no address';
    if (to.length) {
      const e = alertEmail(doc, `${appBase()}${link}`);
      let ok = 0;
      for (const addr of to) {
        try { if (await outbound.email(tenantId, addr, e.subject, e.html, e.text)) ok++; } catch { /* counted as failed */ }
      }
      email = ok === to.length ? `sent to ${ok}` : `sent to ${ok} of ${to.length}`;
    }
    await WebsiteRequest.updateOne({ _id: id }, { $set: { alerts: { email, bell } } });
    if (!ok(email) || !ok(bell)) console.warn(`[website-requests] alert for ${kind} ${id}: email ${email}; bell ${bell}`);
  } catch (e: any) {
    console.error(`[website-requests] alert failed for ${id}:`, e?.message);
  }
}
const ok = (s: string) => s.startsWith('sent to') && !/ of /.test(s);

/* ── LMS page ───────────────────────────────────────────────────────────────────────────────── */

export const PAGE_SIZE = 25;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface ListFilters {
  status?: string; role?: string; experience?: string; assignedTo?: string; from?: string; to?: string; q?: string; page?: number;
}

/** Date filters are whole days in India time. */
const istDay = (d: string, end: boolean) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const t = new Date(`${d}T${end ? '23:59:59.999' : '00:00:00.000'}+05:30`);
  return isNaN(t.getTime()) ? null : t;
};

function filterOf(tenantId: string, kind: WebsiteRequestKind, f: ListFilters) {
  const q: any = { tenantId: new mongoose.Types.ObjectId(tenantId), kind };
  if (f.status && STATUSES[kind].includes(f.status)) q.status = f.status;
  if (kind === 'join_team' && f.role && ROLES.includes(f.role)) q.role = f.role;
  if (kind === 'join_team' && f.experience && EXPERIENCE.includes(f.experience)) q.experience = f.experience;
  if (f.assignedTo === 'none') q.assignedTo = null;
  else if (f.assignedTo && mongoose.isValidObjectId(f.assignedTo)) q.assignedTo = new mongoose.Types.ObjectId(f.assignedTo);
  const from = f.from ? istDay(f.from, false) : null;
  const to = f.to ? istDay(f.to, true) : null;
  if (from || to) q.createdAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  const s = String(f.q || '').trim().slice(0, 100);
  if (s) {
    const re = new RegExp(esc(s), 'i');
    const or: any[] = [{ name: re }, { company: re }, { hrName: re }, { email: re }, { phone: re }];
    const digits = s.replace(/\D/g, '');
    // "98765 43210" finds "+91 9876543210": digits in any spacing.
    if (digits.length >= 4) or.push({ phone: new RegExp(digits.split('').join('[^0-9]*')) });
    q.$or = or;
  }
  return q;
}

const LIST_FIELDS = 'kind status assignedTo email phone name role experience profileUrl company hrName positions address createdAt';

function row(d: any, names: Map<string, string>) {
  return {
    id: String(d._id), kind: d.kind, status: d.status, createdAt: d.createdAt,
    assignedTo: d.assignedTo ? { _id: String(d.assignedTo), name: names.get(String(d.assignedTo)) || 'Former staff' } : null,
    email: d.email || '', phone: d.phone || '',
    ...(d.kind === 'join_team'
      ? { name: d.name || '', role: d.role || '', experience: d.experience || '', profileUrl: d.profileUrl || '' }
      : { company: d.company || '', hrName: d.hrName || '', positions: d.positions || 0, address: d.address || '' }),
  };
}

async function namesFor(ids: any[]) {
  const uniq = [...new Set(ids.filter(Boolean).map(String))];
  if (!uniq.length) return new Map<string, string>();
  const users: any[] = await User.find({ _id: { $in: uniq } }).select('firstName lastName email').lean();
  return new Map(users.map((u) => [String(u._id), nameOf(u)]));
}

export async function list(tenantId: string, kind: WebsiteRequestKind, f: ListFilters) {
  const q = filterOf(tenantId, kind, f);
  const page = Math.max(1, Math.min(10_000, Number(f.page) || 1));
  const [rows, total] = await Promise.all([
    WebsiteRequest.find(q).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).select(LIST_FIELDS).lean(),
    WebsiteRequest.countDocuments(q),
  ]);
  const names = await namesFor(rows.map((r: any) => r.assignedTo));
  return { rows: rows.map((r) => row(r, names)), total, page, pageSize: PAGE_SIZE };
}

export async function counts(tenantId: string, kinds: WebsiteRequestKind[]) {
  const out: Partial<Record<WebsiteRequestKind, number>> = {};
  for (const k of kinds) out[k] = await WebsiteRequest.countDocuments({ tenantId, kind: k, status: 'new' });
  return out;
}

export async function detail(tenantId: string, id: string) {
  if (!mongoose.isValidObjectId(id)) throw new WebsiteRequestError('Not found.', 404);
  const d: any = await WebsiteRequest.findOne({ _id: id, tenantId }).lean();
  if (!d) throw new WebsiteRequestError('Not found.', 404);
  return d;
}

export async function detailView(d: any) {
  const names = await namesFor([d.assignedTo]);
  return {
    ...row(d, names), pageUrl: d.pageUrl || '',
    message: d.message || '', jobDescription: d.jobDescription || '',
    notes: (d.notes || []).map((n: any) => ({ id: String(n._id), byName: n.byName, text: n.text, at: n.at })).reverse(),
    history: [...(d.history || [])].reverse(),
    alerts: d.alerts || { email: '', bell: '' },
  };
}

type Actor = { id: string; name: string };

export async function update(tenantId: string, d: any, actor: Actor, b: any) {
  const kind = d.kind as WebsiteRequestKind;
  const set: any = {};
  const changes: string[] = [];
  if (b?.status !== undefined) {
    const s = String(b.status);
    if (!STATUSES[kind].includes(s)) throw new WebsiteRequestError('Pick a status from the list.');
    if (s !== d.status) { set.status = s; changes.push(`Status: ${STATUS_LABEL[d.status] || d.status} → ${STATUS_LABEL[s]}`); }
  }
  let notify: string | null = null;
  if (b?.assignedTo !== undefined) {
    const to = b.assignedTo ? String(b.assignedTo) : null;
    if (to) {
      const person = (await peopleFor(tenantId, kind)).find((p) => p._id === to);
      if (!person) throw new WebsiteRequestError('That person cannot open this tab. Give their role the permission first.');
      if (String(d.assignedTo || '') !== to) { set.assignedTo = new mongoose.Types.ObjectId(to); changes.push(`Assigned to ${person.name}`); if (to !== actor.id) notify = to; }
    } else if (d.assignedTo) { set.assignedTo = null; changes.push('Unassigned'); }
  }
  if (!changes.length) return;
  await WebsiteRequest.updateOne({ _id: d._id, tenantId }, {
    $set: set, $push: { history: { $each: changes.map((change) => ({ by: actor.id, byName: actor.name, change, at: new Date() })) } },
  });
  if (notify) {
    const what = kind === 'join_team' ? `${d.name}'s job application (${d.role})` : `the hiring request from ${d.company}`;
    await outbound.bell(tenantId, [notify], `📌 ${actor.name} assigned you a website request`, `Take it forward: ${what}.`,
      `/website-requests?tab=${TAB_SLUG[kind]}&open=${d._id}`).catch((e: any) => console.error('[website-requests] assign bell failed', e?.message));
  }
}

export async function addNote(tenantId: string, d: any, actor: Actor, raw: unknown) {
  const note = String(raw ?? '').replace(CONTROL, '').trim().slice(0, 2000);
  if (!note) throw new WebsiteRequestError('Type a note first.');
  await WebsiteRequest.updateOne({ _id: d._id, tenantId }, {
    $push: {
      notes: { by: actor.id, byName: actor.name, text: note, at: new Date() },
      history: { by: actor.id, byName: actor.name, change: 'Added a note', at: new Date() },
    },
  });
}

/* ── CSV ────────────────────────────────────────────────────────────────────────────────────── */

/** A cell a spreadsheet will show as text: never a formula, always quoted. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

const fmtIst = (d: Date) => new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export async function csv(tenantId: string, kind: WebsiteRequestKind, f: ListFilters) {
  const rows: any[] = await WebsiteRequest.find(filterOf(tenantId, kind, f)).sort({ createdAt: -1 }).limit(10_000).lean();
  const names = await namesFor(rows.map((r) => r.assignedTo));
  const notes = (r: any) => (r.notes || []).map((n: any) => `${n.byName}: ${n.text}`).join(' | ');
  const head = kind === 'join_team'
    ? ['Date', 'Name', 'Phone', 'Email', 'Role', 'Experience', 'Profile link', 'Message', 'Status', 'Assigned to', 'Notes', 'Page']
    : ['Date', 'Company', 'HR name', 'Phone', 'Email', 'Positions', 'Location', 'Job description', 'Status', 'Assigned to', 'Notes', 'Page'];
  const lines = rows.map((r) => {
    const who = r.assignedTo ? names.get(String(r.assignedTo)) || '' : '';
    const cells = kind === 'join_team'
      ? [fmtIst(r.createdAt), r.name, r.phone, r.email, r.role, r.experience, r.profileUrl, r.message, STATUS_LABEL[r.status] || r.status, who, notes(r), r.pageUrl]
      : [fmtIst(r.createdAt), r.company, r.hrName, r.phone, r.email, r.positions, r.address, r.jobDescription, STATUS_LABEL[r.status] || r.status, who, notes(r), r.pageUrl];
    return cells.map(csvCell).join(',');
  });
  // The BOM makes Excel read the file as UTF-8 (names in Telugu, ₹, dashes).
  return `﻿${[head.map(csvCell).join(','), ...lines].join('\r\n')}\r\n`;
}

/* ── Alert email settings ───────────────────────────────────────────────────────────────────── */

export async function getSettings(tenantId: string, kinds: WebsiteRequestKind[]) {
  const s: any = await WebsiteRequestSettings.findOne({ tenantId }).lean();
  return {
    ...(kinds.includes('join_team') ? { joinTeamEmails: s?.joinTeamEmails || [] } : {}),
    ...(kinds.includes('hire') ? { hireEmails: s?.hireEmails || [] } : {}),
  };
}

function cleanEmails(v: unknown, label: string): string[] {
  const arr = (Array.isArray(v) ? v : String(v ?? '').split(/[,;\s]+/)).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  const bad = arr.find((x) => !EMAIL_RE.test(x) || x.length > 150);
  if (bad) throw new WebsiteRequestError(`${label}: "${bad.slice(0, 60)}" is not a valid email.`);
  const uniq = [...new Set(arr)];
  if (uniq.length > 10) throw new WebsiteRequestError(`${label}: at most 10 emails.`);
  return uniq;
}

/** Each team sets the emails for its own tab; an admin sets both. */
export async function saveSettings(tenantId: string, kinds: WebsiteRequestKind[], actor: Actor, b: any) {
  const set: any = {};
  const changes: string[] = [];
  if (b?.joinTeamEmails !== undefined) {
    if (!kinds.includes('join_team')) throw new WebsiteRequestError('You do not have access to Join Our Team.', 403);
    set.joinTeamEmails = cleanEmails(b.joinTeamEmails, 'Join Our Team'); changes.push('Join Our Team alert emails');
  }
  if (b?.hireEmails !== undefined) {
    if (!kinds.includes('hire')) throw new WebsiteRequestError('You do not have access to Hire From Us.', 403);
    set.hireEmails = cleanEmails(b.hireEmails, 'Hire From Us'); changes.push('Hire From Us alert emails');
  }
  if (!changes.length) return getSettings(tenantId, kinds);
  await WebsiteRequestSettings.updateOne({ tenantId }, {
    $set: set, $setOnInsert: { tenantId },
    $push: { history: { $each: [{ by: actor.id, byName: actor.name, change: `Changed ${changes.join(' and ')}`, at: new Date() }], $slice: -50 } },
  }, { upsert: true });
  return getSettings(tenantId, kinds);
}

export const kindLabel = (k: WebsiteRequestKind) => KIND_LABEL[k];
