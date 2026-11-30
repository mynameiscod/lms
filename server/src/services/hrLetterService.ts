import crypto from 'crypto';
import mongoose from 'mongoose';
import { HrLetter, HrLetterSettings, HrLetterTemplate, LETTER_TYPES, LetterType, COMPONENT_BASES } from '../models/HrLetter';
import Employee from '../models/Employee';
import Tenant from '../models/Tenant';
import * as emp from './employeeService';
import { letterPdf, acceptedLetterPdf, rupees, LetterPdfInput } from './hrLetterPdf';
import { sendOtp, verifyOtp } from './assessmentOtpService';
import { sendByPurpose } from './purposeMessaging';
import { EmailService } from './emailService';
import { encryptField, decryptField } from '../utils/fieldCrypto';

/**
 * HR Letters (P1: offer letters, end to end).
 *
 *   HR prepares → an approver approves → HR sends (email with the PDF + WhatsApp link)
 *   → the person opens the secret link → accepts (typed name, optional drawn signature, a code on
 *   their mobile) or declines → for a new hire: an employee record is created and they upload
 *   their documents on the same link → HR is told.
 *
 * A letter's text, salary table and PDF are frozen once sent. Design: docs/design/hr-letters.md
 */

export class HrLetterError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

export const SENT_PURPOSE = 'HR_LETTER_SENT';
export const UPDATE_PURPOSE = 'HR_LETTER_UPDATE';

const oid = (id: any) => new mongoose.Types.ObjectId(String(id));
const validId = (id: any) => mongoose.isValidObjectId(String(id || ''));
const s = (v: unknown, max = 500) => (v === undefined || v === null ? '' : String(v).trim().slice(0, max));
const PUBLIC_BASE = () => (process.env.CLIENT_URL || process.env.PUBLIC_APP_URL || 'https://platform.codebegun.com').replace(/\/+$/, '');
export const letterLink = (token: string) => `${PUBLIC_BASE()}/letters/${token}`;
const hashToken = (t: string) => crypto.createHash('sha256').update(String(t)).digest('hex');
const normName = (v: string) => String(v || '').toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
const longDate = (d?: Date | string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '');

export const TYPE_LABEL: Record<LetterType, string> = {
  offer: 'Offer letter', appointment: 'Appointment letter', hike: 'Hike / promotion letter', experience: 'Experience letter', relieving: 'Relieving letter',
};

// ── Defaults ─────────────────────────────────────────────────────────────────

/** A common Indian structure. Every institute can change it in Letter settings. */
export const DEFAULT_RULES = [
  { name: 'Basic salary', basis: 'percent_ctc', value: 40, capMonthly: 0 },
  { name: 'House rent allowance (HRA)', basis: 'percent_basic', value: 50, capMonthly: 0 },
  { name: 'Employer PF contribution', basis: 'percent_basic', value: 12, capMonthly: 1800 },
  { name: 'Special allowance', basis: 'remainder', value: 0, capMonthly: 0 },
];

export const DEFAULT_DOCS = [
  { key: 'photo', label: 'Passport-size photo', required: true },
  { key: 'pan', label: 'PAN card', required: true },
  { key: 'aadhaar', label: 'Aadhaar card', required: true },
  { key: 'bank', label: 'Cancelled cheque or bank passbook', required: false },
  { key: 'education', label: 'Highest qualification certificate', required: false },
  { key: 'relieving', label: 'Relieving letter from previous employer', required: false },
];

export const PLACEHOLDERS: [string, string][] = [
  ['name', 'Full name'], ['first_name', 'First name'], ['designation', 'Designation'], ['department', 'Department'],
  ['employment_type', 'Employment type'], ['work_location', 'Work location'], ['joining_date', 'Date of joining'],
  ['reporting_manager', 'Reporting manager'], ['ctc', 'Annual CTC (Rs.)'], ['monthly_gross', 'Monthly CTC (Rs.)'],
  ['probation_months', 'Probation (months)'], ['notice_days', 'Notice period (days)'], ['offer_valid_until', 'Offer valid until'],
  ['company', 'Company name'], ['today', "Today's date"], ['signatory', 'Signatory name'], ['employee_code', 'Employee code'],
  ['previous_ctc', 'Previous CTC (hike)'], ['hike_percent', 'Hike % (hike)'], ['effective_date', 'Effective date (hike)'],
  ['previous_designation', 'Previous designation (promotion)'], ['exit_date', 'Last working day (exit)'], ['tenure', 'Time with the company'],
];

const DEFAULT_OFFER = {
  name: 'Standard offer letter',
  subject: 'Offer of employment — {{designation}}',
  body: `Dear {{first_name}},

We are pleased to offer you the position of {{designation}} in the {{department}} team at {{company}}. We enjoyed getting to know you and believe you will be a valuable addition to our team.

The key terms of your employment are:
- Designation: {{designation}}
- Department: {{department}}
- Employment type: {{employment_type}}
- Work location: {{work_location}}
- Date of joining: {{joining_date}}
- Reporting to: {{reporting_manager}}
- Annual cost to company (CTC): {{ctc}}

You will be on probation for {{probation_months}} months from your date of joining. On successful completion, your employment will be confirmed in writing. After confirmation, either party may end the employment by giving {{notice_days}} days' notice in writing.

Your compensation structure is set out in Annexure A. Your employment will be governed by the company's policies, rules and code of conduct as in force from time to time. You will keep all company and student information confidential, during and after your employment.

This offer is valid until {{offer_valid_until}}. Please accept it online using the secure link shared with you. On your first day, please bring the originals of your educational certificates, identity proof and, if applicable, the relieving letter from your previous employer.

We look forward to welcoming you to {{company}}.`,
};

/** Starting wording for each type. Every institute edits these under Templates. */
export const DEFAULT_TEMPLATES: Record<LetterType, { name: string; subject: string; body: string; includeSalaryTable: boolean; requiresAcceptance: boolean }> = {
  offer: { ...DEFAULT_OFFER, includeSalaryTable: true, requiresAcceptance: true },
  appointment: {
    name: 'Standard appointment letter', includeSalaryTable: true, requiresAcceptance: true,
    subject: 'Letter of appointment — {{designation}}',
    body: `Dear {{first_name}},

Further to your acceptance of our offer, we are pleased to appoint you as {{designation}} in the {{department}} team at {{company}}, with effect from {{joining_date}}. Your employee code is {{employee_code}}.

The terms of your appointment are:
- Designation: {{designation}}
- Department: {{department}}
- Employment type: {{employment_type}}
- Work location: {{work_location}}
- Reporting to: {{reporting_manager}}
- Annual cost to company (CTC): {{ctc}}

You will be on probation for {{probation_months}} months. On successful completion, your appointment will be confirmed in writing. After confirmation, either party may end the employment by giving {{notice_days}} days' notice in writing.

Your compensation structure is set out in Annexure A. You will follow the company's policies, rules and code of conduct as in force from time to time, and keep all company and student information confidential during and after your employment.

Please confirm your acceptance of these terms online using the secure link shared with you.

We wish you a rewarding career with {{company}}.`,
  },
  hike: {
    name: 'Salary revision / promotion letter', includeSalaryTable: true, requiresAcceptance: false,
    subject: 'Revision of compensation — effective {{effective_date}}',
    body: `Dear {{first_name}},

In recognition of your contribution to {{company}}, we are pleased to inform you that your annual cost to company has been revised from {{previous_ctc}} to {{ctc}} (an increase of {{hike_percent}}), with effect from {{effective_date}}.

Your designation with effect from the same date is {{designation}}.

Your revised compensation structure is set out in Annexure A. All other terms of your employment remain unchanged.

We appreciate your efforts and look forward to your continued growth with us.`,
  },
  experience: {
    name: 'Experience letter', includeSalaryTable: false, requiresAcceptance: false,
    subject: 'Experience certificate',
    body: `TO WHOMSOEVER IT MAY CONCERN

This is to certify that {{name}} (Employee code: {{employee_code}}) worked with {{company}} from {{joining_date}} to {{exit_date}}, a period of {{tenure}}. At the time of leaving, the designation held was {{designation}} in the {{department}} team.

During this period, we found {{first_name}} sincere, hardworking and dependable.

We wish {{first_name}} every success in future endeavours.`,
  },
  relieving: {
    name: 'Relieving letter', includeSalaryTable: false, requiresAcceptance: false,
    subject: 'Relieving letter',
    body: `Dear {{first_name}},

This is to confirm that you have been relieved from your duties at {{company}} at the close of working hours on {{exit_date}}, after serving as {{designation}} in the {{department}} team since {{joining_date}}.

We confirm that you have handed over your responsibilities and company assets, and that there are no dues pending from you as on the date of relieving.

We thank you for your contributions and wish you the very best for the future.`,
  },
};

// ── Settings ─────────────────────────────────────────────────────────────────

export async function getSettings(tenantId: string) {
  const [row, tenant]: any[] = await Promise.all([
    HrLetterSettings.findOne({ tenantId: oid(tenantId) }).lean(),
    Tenant.findById(tenantId).select('name receipt website').lean(),
  ]);
  const r: any = row || {};
  return {
    companyName: r.companyName || tenant?.name || '',
    address: r.address || tenant?.receipt?.address || '',
    footer: r.footer || tenant?.website || '',
    logoFileId: r.logoFileId ? String(r.logoFileId) : null,
    signatoryName: r.signatoryName || '',
    signatoryTitle: r.signatoryTitle || '',
    signatureFileId: r.signatureFileId ? String(r.signatureFileId) : null,
    refPrefix: r.refPrefix || 'HR',
    offerValidDays: r.offerValidDays || 7,
    salaryRules: r.salaryRules?.length ? r.salaryRules : DEFAULT_RULES,
    requiredDocs: r.requiredDocs?.length ? r.requiredDocs : DEFAULT_DOCS,
    hrNotifyPhones: r.hrNotifyPhones || [],
    hrNotifyEmails: r.hrNotifyEmails || [],
    reminderDaysBefore: r.reminderDaysBefore ?? 2,
    appointmentOnJoining: (r.appointmentOnJoining || 'approval') as 'off' | 'approval' | 'auto',
    configured: !!row,
  };
}

const cleanList = (v: unknown, max: number, re?: RegExp) =>
  (Array.isArray(v) ? v : String(v || '').split(/[,\n]/)).map((x) => s(x, 120)).filter((x) => x && (!re || re.test(x))).slice(0, max);

export async function saveSettings(tenantId: string, actorId: string, b: any) {
  const set: any = { updatedBy: oid(actorId) };
  for (const k of ['companyName', 'address', 'footer', 'signatoryName', 'signatoryTitle']) if (b[k] !== undefined) set[k] = s(b[k], k === 'address' ? 400 : 200);
  if (b.refPrefix !== undefined) set.refPrefix = s(b.refPrefix, 20).replace(/[^A-Za-z0-9\-/]/g, '') || 'HR';
  if (b.offerValidDays !== undefined) {
    const n = Math.round(Number(b.offerValidDays));
    if (!(n >= 1 && n <= 90)) throw new HrLetterError('Offer validity must be between 1 and 90 days.');
    set.offerValidDays = n;
  }
  if (b.salaryRules !== undefined) {
    if (!Array.isArray(b.salaryRules) || !b.salaryRules.length) throw new HrLetterError('Add at least one salary component.');
    const rules = b.salaryRules.slice(0, 15).map((r: any) => ({
      name: s(r?.name, 80), basis: String(r?.basis || ''), value: Math.max(0, Number(r?.value) || 0), capMonthly: Math.max(0, Number(r?.capMonthly) || 0),
    }));
    if (rules.some((r: any) => !r.name)) throw new HrLetterError('Every salary component needs a name.');
    if (rules.some((r: any) => !(COMPONENT_BASES as readonly string[]).includes(r.basis))) throw new HrLetterError('Choose how each component is worked out.');
    if (rules.filter((r: any) => r.basis === 'remainder').length > 1) throw new HrLetterError('Only one component can take the remainder.');
    if (rules.some((r: any) => r.basis === 'percent_basic') && !rules.some((r: any) => /basic/i.test(r.name) && r.basis !== 'percent_basic')) {
      throw new HrLetterError('A component worked out as "% of Basic" needs a component named "Basic" first.');
    }
    set.salaryRules = rules;
  }
  if (b.requiredDocs !== undefined) {
    const docs = (Array.isArray(b.requiredDocs) ? b.requiredDocs : []).slice(0, 15).map((d: any, i: number) => ({
      key: s(d?.key, 40).replace(/[^a-z0-9_]/gi, '').toLowerCase() || `doc${i + 1}`, label: s(d?.label, 100), required: !!d?.required,
    })).filter((d: any) => d.label);
    if (new Set(docs.map((d: any) => d.key)).size !== docs.length) throw new HrLetterError('Two documents have the same key.');
    set.requiredDocs = docs;
  }
  if (b.hrNotifyPhones !== undefined) set.hrNotifyPhones = cleanList(b.hrNotifyPhones, 5, /^\+?\d[\d\s-]{8,15}$/);
  if (b.hrNotifyEmails !== undefined) set.hrNotifyEmails = cleanList(b.hrNotifyEmails, 5, /^\S+@\S+\.\S+$/);
  if (b.reminderDaysBefore !== undefined) {
    const n = Math.round(Number(b.reminderDaysBefore));
    if (!(n >= 0 && n <= 30)) throw new HrLetterError('Reminder days must be between 0 (off) and 30.');
    set.reminderDaysBefore = n;
  }
  if (b.appointmentOnJoining !== undefined) {
    if (!['off', 'approval', 'auto'].includes(String(b.appointmentOnJoining))) throw new HrLetterError('Choose what happens on the joining date.');
    set.appointmentOnJoining = String(b.appointmentOnJoining);
  }
  await HrLetterSettings.updateOne({ tenantId: oid(tenantId) }, { $set: set }, { upsert: true });
  return getSettings(tenantId);
}

const PNG_OR_JPEG = ['image/png', 'image/jpeg'];

/** The logo or the signatory's signature, kept as a company file (no employee). */
export async function uploadAsset(tenantId: string, actorId: string, which: 'logo' | 'signature', file: any) {
  if (!file?.buffer?.length) throw new HrLetterError('Choose an image to upload.');
  if (!PNG_OR_JPEG.includes(file.mimetype)) throw new HrLetterError('Use a PNG or JPG image (PNG with a transparent background works best for a signature).');
  if (file.size > 1024 * 1024) throw new HrLetterError('Keep the image under 1 MB.');
  const saved = await emp.saveFile(tenantId, null, actorId, 'letter', { ...file, originalname: `${which}-${file.originalname || 'image'}` });
  await HrLetterSettings.updateOne({ tenantId: oid(tenantId) }, { $set: { [which === 'logo' ? 'logoFileId' : 'signatureFileId']: oid(saved.fileId), updatedBy: oid(actorId) } }, { upsert: true });
  return getSettings(tenantId);
}

export async function removeAsset(tenantId: string, which: 'logo' | 'signature') {
  await HrLetterSettings.updateOne({ tenantId: oid(tenantId) }, { $set: { [which === 'logo' ? 'logoFileId' : 'signatureFileId']: null } });
  return getSettings(tenantId);
}

async function bytesOf(tenantId: string, fileId?: string | null): Promise<Buffer | null> {
  if (!fileId || !validId(fileId)) return null;
  try { return await emp.fileBytes(await emp.fileMeta(tenantId, fileId)); } catch { return null; }
}

export async function assetBytes(tenantId: string, which: 'logo' | 'signature') {
  const st = await getSettings(tenantId);
  const fileId = which === 'logo' ? st.logoFileId : st.signatureFileId;
  const bytes = await bytesOf(tenantId, fileId);
  if (!bytes) throw new HrLetterError('Not uploaded yet', 404);
  const meta = await emp.fileMeta(tenantId, fileId as string);
  return { bytes, mime: meta.mime || 'image/png' };
}

// ── Templates ────────────────────────────────────────────────────────────────

export async function listTemplates(tenantId: string, type?: string) {
  const t = oid(tenantId);
  // Every type starts with one ready-made template, created the first time anyone looks.
  const have: string[] = await HrLetterTemplate.distinct('type', { tenantId: t });
  const missing = LETTER_TYPES.filter((x) => !have.includes(x));
  if (missing.length) await HrLetterTemplate.insertMany(missing.map((x) => ({ tenantId: t, type: x, ...DEFAULT_TEMPLATES[x] })));
  const filter: any = { tenantId: t, active: true };
  if (type && (LETTER_TYPES as readonly string[]).includes(type)) filter.type = type;
  return HrLetterTemplate.find(filter).sort({ type: 1, name: 1 }).lean();
}

function cleanTemplate(b: any) {
  const out: any = {};
  if (b.name !== undefined) { out.name = s(b.name, 120); if (!out.name) throw new HrLetterError('Give the template a name.'); }
  if (b.subject !== undefined) out.subject = s(b.subject, 200);
  if (b.body !== undefined) { out.body = String(b.body || '').slice(0, 20000); if (!out.body.trim()) throw new HrLetterError('The letter text cannot be empty.'); }
  if (b.includeSalaryTable !== undefined) out.includeSalaryTable = !!b.includeSalaryTable;
  if (b.requiresAcceptance !== undefined) out.requiresAcceptance = !!b.requiresAcceptance;
  return out;
}

export async function createTemplate(tenantId: string, actorId: string, b: any) {
  const type = String(b?.type || 'offer') as LetterType;
  if (!(LETTER_TYPES as readonly string[]).includes(type)) throw new HrLetterError('Choose a letter type.');
  const base = DEFAULT_TEMPLATES[type];
  const data = cleanTemplate({
    name: b?.name || `New ${TYPE_LABEL[type].toLowerCase()}`, subject: b?.subject ?? base.subject, body: b?.body ?? base.body,
    includeSalaryTable: b?.includeSalaryTable ?? base.includeSalaryTable, requiresAcceptance: type === 'offer' ? true : (b?.requiresAcceptance ?? base.requiresAcceptance),
  });
  return (await HrLetterTemplate.create({ tenantId: oid(tenantId), type, ...data, createdBy: oid(actorId), updatedBy: oid(actorId) })).toObject();
}

export async function saveTemplate(tenantId: string, actorId: string, id: string, b: any) {
  if (!validId(id)) throw new HrLetterError('Template not found', 404);
  const data = cleanTemplate(b || {});
  const cur: any = await HrLetterTemplate.findOne({ _id: oid(id), tenantId: oid(tenantId), active: true }).select('type').lean();
  if (!cur) throw new HrLetterError('Template not found', 404);
  if (cur.type === 'offer') delete data.requiresAcceptance; // offers are always accepted online
  const r: any = await HrLetterTemplate.findOneAndUpdate({ _id: oid(id), tenantId: oid(tenantId), active: true }, { $set: { ...data, updatedBy: oid(actorId) } }, { new: true }).lean();
  if (!r) throw new HrLetterError('Template not found', 404);
  return r;
}

export async function deleteTemplate(tenantId: string, id: string) {
  if (!validId(id)) throw new HrLetterError('Template not found', 404);
  const t: any = await HrLetterTemplate.findOne({ _id: oid(id), tenantId: oid(tenantId), active: true }).lean();
  if (!t) throw new HrLetterError('Template not found', 404);
  if ((await HrLetterTemplate.countDocuments({ tenantId: oid(tenantId), type: t.type, active: true })) <= 1) throw new HrLetterError('Keep at least one template for this letter type.');
  // Letters keep their own frozen copy, so retiring a template never changes them.
  await HrLetterTemplate.updateOne({ _id: t._id }, { $set: { active: false } });
  return { ok: true };
}

// ── Salary ───────────────────────────────────────────────────────────────────

/** Works the CTC into lines using the institute's rules. The remainder line makes the total exactly the CTC. */
export function computeSalary(ctc: number, rules: any[]): { name: string; annual: number; monthly: number }[] {
  const total = Math.max(0, Math.round(Number(ctc) || 0));
  if (!total) return [];
  const rows: { name: string; annual: number; remainder: boolean }[] = [];
  let basic = 0;
  for (const r of rules) {
    let annual = 0;
    if (r.basis === 'percent_ctc') annual = (total * r.value) / 100;
    else if (r.basis === 'percent_basic') annual = (basic * r.value) / 100;
    else if (r.basis === 'fixed_annual') annual = r.value;
    if (r.capMonthly > 0) annual = Math.min(annual, r.capMonthly * 12);
    annual = Math.round(annual);
    if (/basic/i.test(r.name) && r.basis !== 'percent_basic' && !basic) basic = annual;
    rows.push({ name: r.name, annual, remainder: r.basis === 'remainder' });
  }
  const fixed = rows.filter((r) => !r.remainder).reduce((n, r) => n + r.annual, 0);
  const rem = rows.find((r) => r.remainder);
  if (rem) rem.annual = Math.max(0, total - fixed);
  return rows.filter((r) => r.annual > 0 || r.remainder).map((r) => ({ name: r.name, annual: r.annual, monthly: Math.round(r.annual / 12) }));
}

function cleanRows(rows: any): { name: string; annual: number; monthly: number }[] {
  if (!Array.isArray(rows)) throw new HrLetterError('The salary table is not valid.');
  return rows.slice(0, 20).map((r: any) => {
    const annual = Math.max(0, Math.round(Number(r?.annual) || 0));
    return { name: s(r?.name, 80), annual, monthly: Math.round(annual / 12) };
  }).filter((r) => r.name);
}

// ── Letters ──────────────────────────────────────────────────────────────────

const personName = (l: any, e?: any) => (l.employeeId && e ? [e.firstName, e.lastName] : [l.candidate?.firstName, l.candidate?.lastName]).filter(Boolean).join(' ').trim();

async function vars(tenantId: string, l: any, st?: any): Promise<Record<string, string>> {
  st = st || await getSettings(tenantId);
  const e: any = l.employeeId ? await Employee.findOne({ _id: l.employeeId, tenantId: oid(tenantId) }).select('firstName lastName employeeCode').lean() : null;
  const name = personName(l, e);
  const f = l.fields || {};
  const validUntil = l.validUntil || new Date(Date.now() + (st.offerValidDays || 7) * 86_400_000);
  const out: Record<string, string | undefined> = {
    name, first_name: name.split(' ')[0] || name, designation: f.designation, department: f.department, employment_type: f.employmentType,
    work_location: f.workLocation, joining_date: longDate(f.joiningDate), reporting_manager: f.reportingManagerName,
    ctc: f.ctc ? rupees(f.ctc) : '', monthly_gross: f.ctc ? rupees(f.ctc / 12) : '', probation_months: String(f.probationMonths ?? ''),
    notice_days: String(f.noticeDays ?? ''), offer_valid_until: longDate(validUntil), company: st.companyName, today: longDate(new Date()),
    signatory: st.signatoryName, employee_code: e?.employeeCode || '',
    previous_ctc: f.previousCtc ? rupees(f.previousCtc) : '', previous_designation: f.previousDesignation,
    hike_percent: f.previousCtc && f.ctc ? `${Math.round(((f.ctc - f.previousCtc) / f.previousCtc) * 1000) / 10}%` : '',
    effective_date: longDate(f.effectiveDate), exit_date: longDate(f.exitDate), tenure: tenure(f.joiningDate, f.exitDate),
  };
  // An empty detail prints as "—"; only an unknown {{name}} is left for HR to notice.
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v === undefined || v === null ? '' : String(v)]));
}

/** "2 years 3 months" between two dates (or up to today). */
export function tenure(from?: Date | string | null, to?: Date | string | null): string {
  if (!from) return '';
  const a = new Date(from); const b = to ? new Date(to) : new Date();
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) months -= 1;
  if (months < 0) return '';
  const y = Math.floor(months / 12); const m = months % 12;
  const part = (n: number, w: string) => (n ? `${n} ${w}${n === 1 ? '' : 's'}` : '');
  return [part(y, 'year'), part(m, 'month')].filter(Boolean).join(' ') || 'less than a month';
}

export const fill = (text: string, v: Record<string, string>) =>
  String(text || '').replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_m, k) => {
    const val = v[String(k).toLowerCase()];
    return val === undefined ? `{{${k}}}` : (String(val).trim() || '—');
  });

function cleanFields(b: any, prev: any = {}) {
  const f: any = { ...prev };
  for (const k of ['designation', 'department', 'employmentType', 'workLocation', 'reportingManagerName', 'previousDesignation']) if (b?.[k] !== undefined) f[k] = s(b[k], 120);
  const dates: [string, string][] = [['joiningDate', 'joining date'], ['effectiveDate', 'effective date'], ['exitDate', 'last working day']];
  for (const [k, label] of dates) {
    if (b?.[k] === undefined) continue;
    if (!b[k]) { f[k] = null; continue; }
    const d = new Date(String(b[k])); if (Number.isNaN(d.getTime())) throw new HrLetterError(`Choose a valid ${label}.`); f[k] = d;
  }
  for (const [k, label] of [['ctc', 'annual CTC'], ['previousCtc', 'previous CTC']] as [string, string][]) {
    if (b?.[k] === undefined) continue;
    const n = Math.round(Number(b[k])); if (!(n >= 0 && n <= 1e9)) throw new HrLetterError(`Enter the ${label} in rupees.`); f[k] = n;
  }
  if (b?.probationMonths !== undefined) f.probationMonths = Math.min(24, Math.max(0, Math.round(Number(b.probationMonths) || 0)));
  if (b?.noticeDays !== undefined) f.noticeDays = Math.min(180, Math.max(0, Math.round(Number(b.noticeDays) || 0)));
  if (b?.reportingManagerId !== undefined) f.reportingManagerId = b.reportingManagerId && validId(b.reportingManagerId) ? oid(b.reportingManagerId) : null;
  return f;
}

function cleanCandidate(b: any, prev: any = {}) {
  const c: any = { ...prev };
  for (const k of ['firstName', 'lastName', 'address']) if (b?.[k] !== undefined) c[k] = s(b[k], k === 'address' ? 300 : 80);
  if (b?.email !== undefined) {
    c.email = s(b.email, 120).toLowerCase();
    if (c.email && !/^\S+@\S+\.\S+$/.test(c.email)) throw new HrLetterError('That email does not look right.');
  }
  if (b?.phone !== undefined) {
    c.phone = s(b.phone, 20).replace(/[^\d+]/g, '');
    if (c.phone && !/^\+?\d{10,14}$/.test(c.phone)) throw new HrLetterError('Enter a 10-digit mobile number (with country code if outside India).');
  }
  return c;
}

const trail = (l: any, by: { id?: string; name?: string } | null, action: string, note = '') =>
  l.trail.push({ at: new Date(), by: by?.id && validId(by.id) ? oid(by.id) : null, byName: by?.name || '', action, note });

/** Lazily retires offers whose acceptance window has closed. */
async function expireDue(tenantId: string) {
  await HrLetter.updateMany(
    { tenantId: oid(tenantId), status: { $in: ['sent', 'viewed'] }, validUntil: { $lt: new Date() } },
    { $set: { status: 'expired' }, $push: { trail: { at: new Date(), byName: 'System', action: 'expired', note: 'Not accepted in time' } } },
  );
}

async function load(tenantId: string, id: string) {
  if (!validId(id)) throw new HrLetterError('Letter not found', 404);
  const l: any = await HrLetter.findOne({ _id: oid(id), tenantId: oid(tenantId) });
  if (!l) throw new HrLetterError('Letter not found', 404);
  return l;
}

async function contactOf(tenantId: string, l: any) {
  if (l.employeeId) {
    const e: any = await Employee.findOne({ _id: l.employeeId, tenantId: oid(tenantId) }).select('firstName lastName personalEmail workEmail phone currentAddress').lean();
    const a = e?.currentAddress || {};
    return {
      name: [e?.firstName, e?.lastName].filter(Boolean).join(' '), email: e?.personalEmail || e?.workEmail || '', phone: e?.phone || '',
      address: [a.line1, a.line2, a.city, a.state, a.pincode].filter(Boolean).join(', '),
    };
  }
  const c = l.candidate || {};
  return { name: [c.firstName, c.lastName].filter(Boolean).join(' '), email: c.email || '', phone: c.phone || '', address: c.address || '' };
}

function shape(l: any, extra: any = {}) {
  const o = typeof l.toObject === 'function' ? l.toObject() : l;
  const { tokenHash, tokenEnc, ...rest } = o;
  return { ...rest, hasLink: !!tokenHash, typeLabel: TYPE_LABEL[o.type as LetterType], ...extra };
}

export interface ListQuery { status?: string; type?: string; search?: string; employeeId?: string }

export async function listLetters(tenantId: string, q: ListQuery = {}) {
  await expireDue(tenantId);
  const filter: any = { tenantId: oid(tenantId) };
  if (q.status === 'open') filter.status = { $in: ['draft', 'pending_approval', 'approved', 'sent', 'viewed'] };
  else if (q.status === 'awaiting') filter.status = { $in: ['sent', 'viewed'] };
  else if (q.status) filter.status = q.status;
  if (q.type) filter.type = q.type;
  if (q.employeeId && validId(q.employeeId)) filter.$or = [{ employeeId: oid(q.employeeId) }, { createdEmployeeId: oid(q.employeeId) }];
  if (q.search) {
    const re = new RegExp(String(q.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const emps: any[] = await Employee.find({ tenantId: oid(tenantId), $or: [{ firstName: re }, { lastName: re }, { employeeCode: re }] }).select('_id').limit(50).lean();
    filter.$and = [{ $or: [{ 'candidate.firstName': re }, { 'candidate.lastName': re }, { 'candidate.email': re }, { 'candidate.phone': re }, { refNo: re }, { 'fields.designation': re }, { employeeId: { $in: emps.map((e) => e._id) } }] }];
  }
  const rows: any[] = await HrLetter.find(filter).sort({ createdAt: -1 }).limit(300)
    .select('type status requiresAcceptance source employeeId candidate fields.designation fields.department fields.ctc fields.joiningDate fields.effectiveDate fields.exitDate refNo validUntil sentAt viewedAt acceptedAt declinedAt createdAt createdByName approvedByName createdEmployeeId docsCompletedAt').lean();
  const ids = rows.filter((r) => r.employeeId).map((r) => r.employeeId);
  const emps: any[] = ids.length ? await Employee.find({ _id: { $in: ids } }).select('firstName lastName employeeCode').lean() : [];
  const byId = new Map(emps.map((e) => [String(e._id), e]));
  const counts: any[] = await HrLetter.aggregate([{ $match: { tenantId: oid(tenantId) } }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  return {
    letters: rows.map((r) => {
      const e = r.employeeId ? byId.get(String(r.employeeId)) : null;
      return { ...r, typeLabel: TYPE_LABEL[r.type as LetterType], name: personName(r, e), employeeCode: e?.employeeCode || '', newHire: !r.employeeId };
    }),
    counts: Object.fromEntries(counts.map((c) => [c._id, c.n])),
  };
}

export async function getLetter(tenantId: string, id: string) {
  await expireDue(tenantId);
  const l = await load(tenantId, id);
  const contact = await contactOf(tenantId, l);
  return shape(l, { name: contact.name, contact: { email: contact.email, phone: contact.phone }, newHire: !l.employeeId });
}

/**
 * What a letter of each type starts with, read from the employee's record:
 *   appointment - role, joining date, CTC, manager, probation from the probation end date
 *   hike        - the latest pay change (new and previous CTC, effective date) and, after a promotion, the old designation
 *   experience / relieving - joining date, exit date and the role held at exit
 */
export function prefillFromEmployee(type: LetterType, e: any, mgr?: any) {
  const joining = e.joiningDate ? new Date(e.joiningDate) : null;
  const probationEnd = e.probationEndDate ? new Date(e.probationEndDate) : null;
  const probationMonths = joining && probationEnd ? Math.max(0, Math.round((probationEnd.getTime() - joining.getTime()) / (30.44 * 86_400_000))) : 6;
  const f: any = {
    designation: e.designation, department: e.department, employmentType: e.employmentType, workLocation: e.workLocation,
    joiningDate: e.joiningDate || null, ctc: e.currentCtc || 0, noticeDays: e.noticePeriodDays ?? 30, probationMonths,
    reportingManagerId: e.reportingManagerId || null, reportingManagerName: mgr ? [mgr.firstName, mgr.lastName].filter(Boolean).join(' ') : '',
  };
  if (type === 'hike') {
    const byDate = (a: any, b: any) => new Date(a.effectiveFrom).getTime() - new Date(b.effectiveFrom).getTime();
    const pay = [...(e.compensationHistory || [])].sort(byDate);
    const last = pay[pay.length - 1];
    if (last) { f.ctc = last.ctc || f.ctc; f.previousCtc = last.previousCtc || 0; f.effectiveDate = last.effectiveFrom || null; }
    const roles = [...(e.roleHistory || [])].sort(byDate);
    const lastRole = roles[roles.length - 1];
    if (lastRole && ['promotion', 'role_change'].includes(lastRole.type) && roles.length > 1) f.previousDesignation = roles[roles.length - 2].designation || '';
  }
  if (type === 'experience' || type === 'relieving') f.exitDate = e.exitDate || null;
  return f;
}

export async function createLetter(tenantId: string, actor: { id: string; name: string }, b: any) {
  const type = String(b?.type || 'offer') as LetterType;
  if (!(LETTER_TYPES as readonly string[]).includes(type)) throw new HrLetterError('Choose a letter type.');
  if (type !== 'offer' && !b?.employeeId) throw new HrLetterError(`The ${TYPE_LABEL[type].toLowerCase()} is for someone already in Employees. Choose the employee.`);
  const templates: any[] = await listTemplates(tenantId, type);
  const tpl: any = (b?.templateId && templates.find((t) => String(t._id) === String(b.templateId))) || templates[0];
  if (!tpl) throw new HrLetterError(`Add a template for the ${TYPE_LABEL[type].toLowerCase()} first.`);
  const st = await getSettings(tenantId);

  const doc: any = { tenantId: oid(tenantId), type, templateId: tpl._id, createdBy: oid(actor.id), createdByName: actor.name, trail: [] };
  if (b?.employeeId) {
    if (!validId(b.employeeId)) throw new HrLetterError('Choose a valid employee.');
    const e: any = await Employee.findOne({ _id: oid(b.employeeId), tenantId: oid(tenantId) }).lean();
    if (!e) throw new HrLetterError('That employee was not found.', 404);
    doc.employeeId = e._id;
    const mgr: any = e.reportingManagerId ? await Employee.findById(e.reportingManagerId).select('firstName lastName').lean() : null;
    doc.fields = cleanFields(prefillFromEmployee(type, e, mgr));
    doc.fields = cleanFields(b?.fields || {}, doc.fields);
  } else {
    doc.candidate = cleanCandidate(b?.candidate || {});
    if (!doc.candidate.firstName) throw new HrLetterError("Enter the candidate's first name.");
    if (!doc.candidate.phone && !doc.candidate.email) throw new HrLetterError('Enter a mobile number or email so the letter can be sent.');
    doc.fields = cleanFields({ probationMonths: 6, noticeDays: 30, ...(b?.fields || {}) });
  }
  if (doc.fields.reportingManagerId && !doc.fields.reportingManagerName) {
    const m: any = await Employee.findOne({ _id: doc.fields.reportingManagerId, tenantId: oid(tenantId) }).select('firstName lastName').lean();
    doc.fields.reportingManagerName = m ? [m.firstName, m.lastName].filter(Boolean).join(' ') : '';
  }
  doc.includeSalaryTable = tpl.includeSalaryTable !== false;
  doc.requiresAcceptance = type === 'offer' ? true : tpl.requiresAcceptance === true;
  if (b?.source === 'joining_day') { doc.source = 'joining_day'; doc.sourceLetterId = b.sourceLetterId || null; }
  doc.salaryRows = computeSalary(doc.fields.ctc, st.salaryRules);
  const v = await vars(tenantId, doc, st);
  doc.subject = fill(tpl.subject, v);
  doc.body = fill(tpl.body, v);
  const l: any = new HrLetter(doc);
  trail(l, actor, 'created');
  await l.save();
  return getLetter(tenantId, String(l._id));
}

/**
 * Edits are only for a draft. Editing an approved letter puts it back to draft, so the approver
 * always approves the exact words that go out. `refill` re-renders the text from the template.
 */
export async function updateLetter(tenantId: string, actor: { id: string; name: string }, id: string, b: any) {
  const l = await load(tenantId, id);
  if (!['draft', 'approved', 'pending_approval'].includes(l.status)) throw new HrLetterError('A sent letter cannot be changed. Withdraw it and prepare a new one.', 409);
  const st = await getSettings(tenantId);
  const before = l.status;
  if (b?.candidate && !l.employeeId) {
    l.candidate = cleanCandidate(b.candidate, l.candidate?.toObject ? l.candidate.toObject() : l.candidate);
    if (!l.candidate.firstName) throw new HrLetterError("Enter the candidate's first name.");
  }
  const prevCtc = l.fields?.ctc;
  if (b?.fields) {
    l.fields = cleanFields(b.fields, l.fields?.toObject ? l.fields.toObject() : l.fields);
    if (b.fields.reportingManagerId !== undefined && l.fields.reportingManagerId && b.fields.reportingManagerName === undefined) {
      const m: any = await Employee.findOne({ _id: l.fields.reportingManagerId, tenantId: oid(tenantId) }).select('firstName lastName').lean();
      l.fields.reportingManagerName = m ? [m.firstName, m.lastName].filter(Boolean).join(' ') : '';
    }
  }
  if (b?.salaryRows !== undefined) l.salaryRows = cleanRows(b.salaryRows);
  else if (l.fields?.ctc !== prevCtc) l.salaryRows = computeSalary(l.fields.ctc, st.salaryRules);
  if (b?.recomputeSalary) l.salaryRows = computeSalary(l.fields.ctc, st.salaryRules);
  if (b?.includeSalaryTable !== undefined) l.includeSalaryTable = !!b.includeSalaryTable;
  if (b?.refill) {
    const tpl: any = b.templateId && validId(b.templateId)
      ? await HrLetterTemplate.findOne({ _id: oid(b.templateId), tenantId: oid(tenantId), active: true }).lean()
      : await HrLetterTemplate.findOne({ _id: l.templateId, tenantId: oid(tenantId) }).lean();
    if (!tpl) throw new HrLetterError('That template was not found.', 404);
    l.templateId = tpl._id;
    const v = await vars(tenantId, l, st);
    l.subject = fill(tpl.subject, v);
    l.body = fill(tpl.body, v);
  } else {
    if (b?.subject !== undefined) l.subject = s(b.subject, 200);
    if (b?.body !== undefined) { l.body = String(b.body || '').slice(0, 20000); if (!l.body.trim()) throw new HrLetterError('The letter text cannot be empty.'); }
  }
  if (l.fields?.ctc && l.includeSalaryTable) {
    const total = (l.salaryRows || []).reduce((n: number, r: any) => n + (r.annual || 0), 0);
    if (total && Math.abs(total - l.fields.ctc) > 12) throw new HrLetterError(`The salary table adds up to ${rupees(total)} but the CTC is ${rupees(l.fields.ctc)}. Make them match, or click "Recalculate".`);
  }
  if (before !== 'draft') {
    l.status = 'draft'; l.approvedAt = undefined; l.approvedBy = null; l.approvedByName = '';
    trail(l, actor, 'back_to_draft', before === 'approved' ? 'Edited after approval — needs approval again' : 'Edited while waiting for approval');
  } else trail(l, actor, 'edited');
  await l.save();
  return getLetter(tenantId, id);
}

function assertReady(l: any) {
  const f = l.fields || {};
  const need: Record<string, [boolean, string][]> = {
    offer: [[!f.designation, 'designation'], [!f.joiningDate, 'joining date'], [!(f.ctc > 0), 'CTC']],
    appointment: [[!f.designation, 'designation'], [!f.joiningDate, 'joining date']],
    hike: [[!(f.ctc > 0), 'new CTC'], [!f.effectiveDate, 'effective date']],
    experience: [[!f.joiningDate, 'joining date'], [!f.exitDate, 'last working day']],
    relieving: [[!f.joiningDate, 'joining date'], [!f.exitDate, 'last working day']],
  };
  const missing = (need[l.type] || need.offer).filter(([gap]) => gap).map(([, label]) => label);
  if (missing.length) throw new HrLetterError(`Fill in the ${missing.join(', ')} first.`);
  if (/\{\{\s*[a-z_]+\s*\}\}/i.test(`${l.subject}\n${l.body}`)) throw new HrLetterError('The letter still has a {{placeholder}} that was not filled. Fix the text first.');
}

export async function submitForApproval(tenantId: string, actor: { id: string; name: string }, id: string) {
  const l = await load(tenantId, id);
  if (l.status !== 'draft') throw new HrLetterError('Only a draft can be sent for approval.', 409);
  assertReady(l);
  l.status = 'pending_approval'; l.submittedAt = new Date(); l.submittedBy = oid(actor.id); l.rejectionNote = '';
  trail(l, actor, 'submitted');
  await l.save();
  return getLetter(tenantId, id);
}

export async function approve(tenantId: string, actor: { id: string; name: string }, id: string, note = '') {
  const l = await load(tenantId, id);
  if (l.status !== 'pending_approval') throw new HrLetterError('This letter is not waiting for approval.', 409);
  assertReady(l);
  l.status = 'approved'; l.approvedAt = new Date(); l.approvedBy = oid(actor.id); l.approvedByName = actor.name;
  trail(l, actor, 'approved', s(note, 500));
  await l.save();
  return getLetter(tenantId, id);
}

export async function reject(tenantId: string, actor: { id: string; name: string }, id: string, note: string) {
  const l = await load(tenantId, id);
  if (l.status !== 'pending_approval') throw new HrLetterError('This letter is not waiting for approval.', 409);
  const why = s(note, 500);
  if (!why) throw new HrLetterError('Say what needs to change, so HR can fix it.');
  l.status = 'draft'; l.rejectionNote = why;
  trail(l, actor, 'rejected', why);
  await l.save();
  return getLetter(tenantId, id);
}

async function pdfInput(tenantId: string, l: any, opts: { draft?: boolean } = {}): Promise<LetterPdfInput> {
  const st = await getSettings(tenantId);
  const [logo, signature, contact] = await Promise.all([bytesOf(tenantId, st.logoFileId), bytesOf(tenantId, st.signatureFileId), contactOf(tenantId, l)]);
  return {
    companyName: st.companyName, address: st.address, footer: st.footer, logo, signature,
    refNo: opts.draft ? (l.refNo || 'DRAFT — not issued') : l.refNo, date: l.sentAt || new Date(),
    toName: contact.name, toAddress: contact.address, subject: l.subject, body: l.body,
    signatoryName: st.signatoryName, signatoryTitle: st.signatoryTitle,
    salaryRows: l.includeSalaryTable ? l.salaryRows : [], ctc: l.fields?.ctc,
  };
}

/** The letter as it would go out right now (drafts are marked as not issued). */
export async function previewPdf(tenantId: string, id: string) {
  const l = await load(tenantId, id);
  if (l.pdfFileId) return issuedPdf(tenantId, l);
  return letterPdf(await pdfInput(tenantId, l, { draft: true }));
}

async function issuedPdf(tenantId: string, l: any) {
  const id = l.signedPdfFileId || l.pdfFileId;
  const b = await bytesOf(tenantId, id ? String(id) : null);
  if (!b) throw new HrLetterError('The letter file is missing.', 404);
  return b;
}

export async function downloadPdf(tenantId: string, id: string, which: 'issued' | 'signed') {
  const l = await load(tenantId, id);
  const fileId = which === 'signed' ? l.signedPdfFileId : l.pdfFileId;
  const b = await bytesOf(tenantId, fileId ? String(fileId) : null);
  if (!b) throw new HrLetterError(which === 'signed' ? 'There is no signed copy yet.' : 'This letter has not been issued yet.', 404);
  return { bytes: b, name: `${(l.refNo || 'letter').replace(/[^\w-]+/g, '-')}${which === 'signed' ? '-signed' : ''}.pdf` };
}

async function nextRef(tenantId: string, prefix: string) {
  const year = new Date(Date.now() + 330 * 60_000).getUTCFullYear();
  const stem = `${prefix}/${year}/`;
  const last: any = await HrLetter.findOne({ tenantId: oid(tenantId), refNo: { $regex: `^${stem.replace(/[/]/g, '\\/')}` } }).sort({ refNo: -1 }).select('refNo').lean();
  const n = last ? (parseInt(String(last.refNo).slice(stem.length), 10) || 0) + 1 : 1;
  return `${stem}${String(n).padStart(4, '0')}`;
}

function emailHtml(company: string, name: string, typeLabel: string, link: string, validUntil?: Date | null, respond = true) {
  const esc = (v: string) => String(v || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#0f172a">
  <h2 style="color:#1e3a8a;margin:0 0 12px">${esc(company)}</h2>
  <p>Dear ${esc(name)},</p>
  <p>Your <b>${esc(typeLabel.toLowerCase())}</b> from ${esc(company)} is attached as a PDF.</p>
  <p>${respond ? 'Please read it and respond online:' : 'You can also view and download it online at any time:'}</p>
  <p style="margin:22px 0"><a href="${link}" style="background:#4f46e5;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">${respond ? 'View and respond' : 'View letter'}</a></p>
  ${validUntil ? `<p style="color:#64748b;font-size:13px">Please respond by ${esc(longDate(validUntil))}.</p>` : ''}
  <p style="color:#64748b;font-size:12px">The link is personal to you. If the button does not work, copy this address into your browser:<br>${link}</p>
</div>`;
}

/** `linkOnly`: issue it and hand the link back for HR to share themselves (e.g. before the WhatsApp template is approved). */
export async function send(tenantId: string, actor: { id: string; name: string }, id: string, opts: { linkOnly?: boolean } = {}) {
  await expireDue(tenantId);
  const l = await load(tenantId, id);
  const resend = ['sent', 'viewed'].includes(l.status);
  if (!resend && l.status !== 'approved') throw new HrLetterError(l.status === 'pending_approval' ? 'This letter is still waiting for approval.' : 'Only an approved letter can be sent.', 409);
  const st = await getSettings(tenantId);
  const contact = await contactOf(tenantId, l);
  if (!contact.email && !contact.phone) throw new HrLetterError('Add a mobile number or email for this person first.');

  if (!resend) {
    l.validUntil = l.requiresAcceptance ? new Date(Date.now() + st.offerValidDays * 86_400_000) : null;
  }
  // Issued once: a retry after a failed delivery reuses the same number and PDF.
  if (!resend && !l.pdfFileId) {
    l.refNo = l.refNo || await nextRef(tenantId, st.refPrefix);
    l.sentAt = new Date();
    const pdf = await letterPdf(await pdfInput(tenantId, l));
    const saved = await emp.saveFile(tenantId, l.employeeId ? String(l.employeeId) : null, actor.id, 'letter', { originalname: `${l.refNo.replace(/[^\w-]+/g, '-')}.pdf`, mimetype: 'application/pdf', buffer: pdf, size: pdf.length });
    l.pdfFileId = oid(saved.fileId);
    l.pdfHash = crypto.createHash('sha256').update(pdf).digest('hex');
  }
  // A fresh link every send: an old message can no longer be used once a new one goes out.
  const token = crypto.randomBytes(32).toString('base64url');
  l.tokenHash = hashToken(token);
  l.tokenEnc = encryptField(token);
  l.reminderSentAt = undefined;
  const link = letterLink(token);
  const pdf = await issuedPdf(tenantId, l);
  const typeLabel = TYPE_LABEL[l.type as LetterType];
  const via: string[] = []; const errors: string[] = [];

  if (opts.linkOnly) via.push('link');
  if (contact.email && !opts.linkOnly) {
    const ok = await new EmailService(tenantId).sendGenericEmail(contact.email, `${typeLabel} — ${st.companyName}`, emailHtml(st.companyName, contact.name, typeLabel, link, l.validUntil, l.requiresAcceptance), undefined,
      [{ filename: `${(l.refNo || 'letter').replace(/[^\w-]+/g, '-')}.pdf`, content: pdf }], { ignoreSuppression: true } as any).catch(() => false);
    if (ok) via.push('email'); else errors.push('Email could not be sent.');
  }
  if (contact.phone && !opts.linkOnly) {
    const wa: any = await sendByPurpose(tenantId, contact.phone, SENT_PURPOSE, [contact.name.split(' ')[0] || contact.name, typeLabel.toLowerCase(), st.companyName, link]).catch((e: any) => ({ ok: false, error: e?.message }));
    if (wa?.ok) via.push('whatsapp'); else errors.push(`WhatsApp: ${wa?.error || 'not sent'}`);
  }
  if (!via.length) {
    // Keep the issued PDF and number, but stay "approved" so HR can fix the channel and try again.
    l.sendErrors = errors;
    trail(l, actor, 'send_failed', errors.join(' '));
    await l.save();
    throw new HrLetterError(`Nothing could be delivered. ${errors.join(' ')} Use "Copy link instead" to share it yourself.`, 502);
  }
  // A letter that needs no reply is complete once issued: file it on the employee's profile now.
  if (!resend && !l.requiresAcceptance && l.employeeId) {
    await Employee.updateOne({ _id: l.employeeId, tenantId: oid(tenantId), 'documents.fileId': { $ne: l.pdfFileId } },
      { $push: { documents: { fileId: l.pdfFileId, name: `${typeLabel} ${l.refNo}`, kind: typeLabel, uploadedAt: new Date(), uploadedBy: oid(actor.id) } } });
  }
  l.status = resend ? l.status : 'sent';
  l.sentBy = oid(actor.id);
  l.sentVia = via; l.sendErrors = errors;
  trail(l, actor, resend ? 'resent' : 'sent', `${via.join(' + ')}${errors.length ? ` (${errors.join(' ')})` : ''}`);
  await l.save();
  return { letter: await getLetter(tenantId, id), link, sentVia: via, errors };
}

export async function withdraw(tenantId: string, actor: { id: string; name: string }, id: string, reason: string) {
  const l = await load(tenantId, id);
  if (['accepted', 'declined', 'withdrawn'].includes(l.status)) throw new HrLetterError('This letter can no longer be withdrawn.', 409);
  const why = s(reason, 500);
  if (['sent', 'viewed', 'expired'].includes(l.status) && !why) throw new HrLetterError('Give a reason — it is kept on the record.');
  l.status = 'withdrawn'; l.withdrawnAt = new Date(); l.withdrawReason = why; l.tokenHash = ''; l.tokenEnc = '';
  trail(l, actor, 'withdrawn', why);
  await l.save();
  return getLetter(tenantId, id);
}

export async function deleteDraft(tenantId: string, id: string) {
  const l = await load(tenantId, id);
  if (l.status !== 'draft' || l.pdfFileId) throw new HrLetterError('Only an unsent draft can be deleted. Withdraw it instead.', 409);
  await HrLetter.deleteOne({ _id: l._id });
  return { ok: true };
}

// ── The person's side (public, by secret link) ───────────────────────────────

async function byToken(token: string) {
  const t = String(token || '');
  if (t.length < 20) throw new HrLetterError('This link is not valid.', 404);
  const l: any = await HrLetter.findOne({ tokenHash: hashToken(t) });
  if (!l) throw new HrLetterError('This link is not valid or has been replaced by a newer one.', 404);
  if (['sent', 'viewed'].includes(l.status) && l.validUntil && l.validUntil < new Date()) {
    l.status = 'expired'; trail(l, null, 'expired', 'Not accepted in time'); await l.save();
  }
  return l;
}

const maskPhone = (p: string) => (p ? p.replace(/\d(?=\d{4})/g, '•') : '');

export async function publicView(token: string) {
  const l = await byToken(token);
  const tenantId = String(l.tenantId);
  if (l.status === 'sent') { l.status = 'viewed'; l.viewedAt = new Date(); trail(l, null, 'viewed'); await l.save(); }
  const [st, contact] = await Promise.all([getSettings(tenantId), contactOf(tenantId, l)]);
  return {
    status: l.status, type: l.type, typeLabel: TYPE_LABEL[l.type as LetterType], refNo: l.refNo, requiresAcceptance: !!l.requiresAcceptance, sentAt: l.sentAt, validUntil: l.validUntil,
    company: { name: st.companyName, address: st.address, footer: st.footer, hasLogo: !!st.logoFileId },
    toName: contact.name, phoneMasked: maskPhone(contact.phone), hasEmail: !!contact.email,
    subject: l.subject, body: l.body, salaryRows: l.includeSalaryTable ? l.salaryRows : [], ctc: l.fields?.ctc || 0,
    signatory: { name: st.signatoryName, title: st.signatoryTitle },
    acceptedAt: l.acceptedAt, declinedAt: l.declinedAt, signedName: l.signature?.typedName || '',
    newHire: !l.employeeId,
    documents: !l.employeeId && l.type === 'offer' ? st.requiredDocs.map((d: any) => ({ ...d, uploaded: (l.candidateDocs || []).some((c: any) => c.key === d.key) })) : [],
    docsCompletedAt: l.docsCompletedAt || null,
  };
}

export async function publicLogo(token: string) {
  const l = await byToken(token);
  return assetBytes(String(l.tenantId), 'logo');
}

export async function publicPdf(token: string) {
  const l = await byToken(token);
  return downloadPdf(String(l.tenantId), String(l._id), l.signedPdfFileId ? 'signed' : 'issued');
}

const otpKey = (l: any) => `hr-letter:${l._id}`;

function assertOpen(l: any) {
  if (!l.requiresAcceptance) throw new HrLetterError('This letter does not need a response.', 409);
  if (l.status === 'accepted') throw new HrLetterError('You have already accepted this letter.', 409);
  if (l.status === 'declined') throw new HrLetterError('You declined this letter.', 409);
  if (l.status === 'expired') throw new HrLetterError('This offer has expired. Please contact HR.', 410);
  if (l.status === 'withdrawn') throw new HrLetterError('This letter has been withdrawn.', 410);
  if (!['sent', 'viewed'].includes(l.status)) throw new HrLetterError('This letter is not open for a response.', 409);
}

export async function publicOtp(token: string) {
  const l = await byToken(token);
  assertOpen(l);
  const contact = await contactOf(String(l.tenantId), l);
  if (!contact.phone && !contact.email) throw new HrLetterError('There is no mobile number on this letter. Please contact HR.');
  const r = await sendOtp(String(l.tenantId), otpKey(l), contact.phone, contact.email || undefined);
  return { sent: r.sent, channel: r.channel, throttledSeconds: r.throttledSeconds, devCode: r.devCode, phoneMasked: maskPhone(contact.phone) };
}

function dataUrlPng(v: unknown): Buffer | null {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(v || ''));
  if (!m) return null;
  const b = Buffer.from(m[1], 'base64');
  return b.length > 100 && b.length < 400_000 ? b : null;
}

export async function publicAccept(token: string, body: any, ip: string, userAgent: string) {
  const l = await byToken(token);
  assertOpen(l);
  const tenantId = String(l.tenantId);
  if (body?.agree !== true) throw new HrLetterError('Tick the box to confirm you have read and accept the letter.');
  const contact = await contactOf(tenantId, l);
  const typed = s(body?.name, 120);
  if (normName(typed) !== normName(contact.name)) throw new HrLetterError(`Type your full name exactly as on the letter: ${contact.name}`);
  const v = await verifyOtp(otpKey(l), s(body?.code, 10));
  if (v !== 'ok') throw new HrLetterError(v === 'expired' ? 'That code has expired. Send a new one.' : v === 'too_many_attempts' ? 'Too many wrong codes. Send a new one.' : v === 'not_found' ? 'Send yourself a code first.' : 'That code is not correct.');

  const acceptedAt = new Date();
  const sigImg = dataUrlPng(body?.signature);
  let sigFileId: string | null = null;
  if (sigImg) sigFileId = (await emp.saveFile(tenantId, l.employeeId ? String(l.employeeId) : null, String(l.createdBy || l.sentBy), 'letter', { originalname: 'signature.png', mimetype: 'image/png', buffer: sigImg, size: sigImg.length })).fileId;

  const input = await pdfInput(tenantId, l);
  const signed = await acceptedLetterPdf(input, { typedName: typed, acceptedAt, ip: s(ip, 64), phone: contact.phone, pdfHash: l.pdfHash, signature: sigImg });

  l.status = 'accepted'; l.acceptedAt = acceptedAt;
  l.signature = { typedName: typed, imageFileId: sigFileId ? oid(sigFileId) : null, ip: s(ip, 64), userAgent: s(userAgent, 300), otpPhone: contact.phone };
  trail(l, null, 'accepted', `Signed as "${typed}" (code verified)`);

  // A new hire becomes an employee now; their documents follow on the same page.
  let employeeId = l.employeeId ? String(l.employeeId) : '';
  if (!employeeId) {
    try { employeeId = await createEmployeeFromOffer(tenantId, l); l.createdEmployeeId = oid(employeeId); trail(l, null, 'employee_created'); } catch (e: any) {
      console.error('[hr-letters] employee not created', e?.message);
      trail(l, null, 'employee_not_created', s(e?.message, 300));
    }
  }
  const saved = await emp.saveFile(tenantId, employeeId || null, String(l.createdBy || l.sentBy), 'letter', { originalname: `${(l.refNo || 'letter').replace(/[^\w-]+/g, '-')}-signed.pdf`, mimetype: 'application/pdf', buffer: signed, size: signed.length });
  l.signedPdfFileId = oid(saved.fileId);
  await l.save();
  if (employeeId) {
    await Employee.updateOne({ _id: oid(employeeId), tenantId: oid(tenantId) }, { $push: { documents: { fileId: oid(saved.fileId), name: `${TYPE_LABEL[l.type as LetterType]} (signed) ${l.refNo}`, kind: 'Offer letter', uploadedAt: new Date(), uploadedBy: l.createdBy || null } } });
  }
  await notifyHr(tenantId, l, contact.name, 'accepted').catch((e) => console.error('[hr-letters] notify', e?.message));
  return { ok: true, newHire: !l.employeeId };
}

/** Same phone or email as someone already on the books → link to them instead of creating a duplicate. */
async function createEmployeeFromOffer(tenantId: string, l: any): Promise<string> {
  const c = l.candidate || {};
  const or: any[] = [];
  if (c.phone) or.push({ phone: c.phone }, { phone: c.phone.replace(/^\+91/, '') });
  if (c.email) or.push({ personalEmail: c.email }, { workEmail: c.email });
  if (or.length) {
    const existing: any = await Employee.findOne({ tenantId: oid(tenantId), status: { $ne: 'exited' }, $or: or }).select('_id').lean();
    if (existing) return String(existing._id);
  }
  const f = l.fields || {};
  const joining = f.joiningDate ? new Date(f.joiningDate) : null;
  const probationEnd = joining && f.probationMonths ? new Date(new Date(joining).setMonth(joining.getMonth() + Number(f.probationMonths))) : null;
  const created: any = await emp.createEmployee(tenantId, String(l.createdBy || l.approvedBy), {
    firstName: c.firstName, lastName: c.lastName, personalEmail: c.email || undefined, phone: c.phone || undefined,
    designation: f.designation, department: f.department, employmentType: f.employmentType || undefined, workLocation: f.workLocation || undefined,
    status: f.probationMonths ? 'probation' : 'active', joiningDate: joining ? joining.toISOString() : undefined,
    probationEndDate: probationEnd ? probationEnd.toISOString() : undefined, noticePeriodDays: f.noticeDays,
    reportingManagerId: f.reportingManagerId ? String(f.reportingManagerId) : undefined,
    currentCtc: f.ctc, payFrequency: 'annual',
    currentAddress: c.address ? { line1: c.address } : undefined,
  }, true);
  return String(created._id);
}

export async function publicDecline(token: string, reason: string) {
  const l = await byToken(token);
  assertOpen(l);
  const why = s(reason, 500);
  if (!why) throw new HrLetterError('Please tell us briefly why — it helps us.');
  l.status = 'declined'; l.declinedAt = new Date(); l.declineReason = why;
  trail(l, null, 'declined', why);
  await l.save();
  const contact = await contactOf(String(l.tenantId), l);
  await notifyHr(String(l.tenantId), l, contact.name, 'declined').catch((e) => console.error('[hr-letters] notify', e?.message));
  return { ok: true };
}

export async function publicUploadDoc(token: string, key: string, file: any) {
  const l = await byToken(token);
  if (l.status !== 'accepted') throw new HrLetterError('Accept the letter first, then upload your documents.', 409);
  if (l.employeeId) throw new HrLetterError('Documents are only collected for new joiners here.', 409);
  const tenantId = String(l.tenantId);
  const st = await getSettings(tenantId);
  const d = st.requiredDocs.find((x: any) => x.key === String(key));
  if (!d) throw new HrLetterError('Unknown document.', 404);
  const empId = l.createdEmployeeId ? String(l.createdEmployeeId) : null;
  const saved = await emp.saveFile(tenantId, empId, String(l.createdBy || l.sentBy), 'document', { ...file, originalname: `${d.label} — ${file?.originalname || 'file'}` }).catch((e: any) => { throw new HrLetterError(e?.message || 'Upload failed'); });
  const old = (l.candidateDocs || []).find((c: any) => c.key === d.key);
  l.candidateDocs = (l.candidateDocs || []).filter((c: any) => c.key !== d.key);
  l.candidateDocs.push({ key: d.key, label: d.label, fileId: oid(saved.fileId), at: new Date() });
  trail(l, null, 'document_uploaded', d.label);
  await l.save();
  if (empId) {
    const pull: any = old?.fileId ? { $pull: { documents: { fileId: old.fileId } } } : null;
    if (pull) await Employee.updateOne({ _id: oid(empId), tenantId: oid(tenantId) }, pull);
    await Employee.updateOne({ _id: oid(empId), tenantId: oid(tenantId) }, { $push: { documents: { fileId: oid(saved.fileId), name: d.label, kind: d.label, uploadedAt: new Date(), uploadedBy: l.createdBy || null } } });
  }
  return publicView(token);
}

export async function publicFinishDocs(token: string) {
  const l = await byToken(token);
  if (l.status !== 'accepted' || l.employeeId) throw new HrLetterError('Nothing to finish here.', 409);
  const st = await getSettings(String(l.tenantId));
  const missing = st.requiredDocs.filter((d: any) => d.required && !(l.candidateDocs || []).some((c: any) => c.key === d.key));
  if (missing.length) throw new HrLetterError(`Please upload: ${missing.map((d: any) => d.label).join(', ')}.`);
  l.docsCompletedAt = new Date();
  trail(l, null, 'documents_completed');
  await l.save();
  const contact = await contactOf(String(l.tenantId), l);
  await notifyHr(String(l.tenantId), l, contact.name, 'documents').catch((e) => console.error('[hr-letters] notify', e?.message));
  return publicView(token);
}

async function notifyHr(tenantId: string, l: any, name: string, what: 'accepted' | 'declined' | 'documents') {
  const st = await getSettings(tenantId);
  const label = `${TYPE_LABEL[l.type as LetterType]}${l.fields?.designation ? ` — ${l.fields.designation}` : ''}`;
  const text = what === 'accepted' ? 'accepted' : what === 'declined' ? `declined (${l.declineReason || 'no reason'})` : 'uploaded their joining documents';
  for (const phone of st.hrNotifyPhones) await sendByPurpose(tenantId, phone, UPDATE_PURPOSE, [name, text, label]).catch(() => undefined);
  const mail = new EmailService(tenantId);
  for (const to of st.hrNotifyEmails) {
    await mail.sendGenericEmail(to, `${name} ${text} — ${label}`,
      `<p><b>${name}</b> ${text}.</p><p>${label}${l.refNo ? ` · ${l.refNo}` : ''}</p><p>Open Employees → Offer letters in the LMS to see it.</p>`, undefined, undefined, { ignoreSuppression: true } as any).catch(() => undefined);
  }
}

// ── Scheduled work (jobs/hrLetterCron.ts) ────────────────────────────────────

const istDay = (d = new Date()) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);

/** Institutes that have used letters at all — nobody else is touched by the jobs. */
export async function letterTenants(): Promise<string[]> {
  return (await HrLetter.distinct('tenantId')).map(String);
}

/**
 * Joining day: for each new joiner whose accepted offer says they join today, prepare the
 * appointment letter from the employee record (once). `approval` leaves it waiting for an
 * approver; `auto` approves and sends it. HR is told either way.
 */
export async function runJoiningDay(tenantId: string, today = istDay()) {
  const st = await getSettings(tenantId);
  if (st.appointmentOnJoining === 'off') return { prepared: 0, sent: 0, skipped: 0 };
  const start = new Date(`${today}T00:00:00+05:30`); const end = new Date(start.getTime() + 86_400_000);
  const offers: any[] = await HrLetter.find({
    tenantId: oid(tenantId), type: 'offer', status: 'accepted', createdEmployeeId: { $ne: null },
    'fields.joiningDate': { $gte: start, $lt: end },
  }).select('createdEmployeeId createdBy createdByName fields').lean();
  let prepared = 0; let sent = 0; let skipped = 0;
  for (const o of offers) {
    const employeeId = String(o.createdEmployeeId);
    if (await HrLetter.exists({ tenantId: oid(tenantId), type: 'appointment', employeeId: oid(employeeId), status: { $ne: 'withdrawn' } })) { skipped++; continue; }
    const actor = { id: String(o.createdBy || ''), name: 'System (joining day)' };
    try {
      const l: any = await createLetter(tenantId, actor, { type: 'appointment', employeeId, source: 'joining_day', sourceLetterId: o._id });
      await submitForApproval(tenantId, actor, String(l._id));
      prepared++;
      const name = l.name || 'New joiner';
      if (st.appointmentOnJoining === 'auto') {
        await approve(tenantId, { id: actor.id, name: 'Auto-approved (joining day)' }, String(l._id), 'Approved automatically from the accepted offer');
        await send(tenantId, actor, String(l._id));
        sent++;
        await notifyHrText(tenantId, name, 'joins today — the appointment letter was sent', 'Appointment letter');
      } else {
        await notifyHrText(tenantId, name, 'joins today — the appointment letter is waiting for approval', 'Appointment letter');
      }
    } catch (e: any) {
      console.error('[hr-letters] joining day', tenantId, employeeId, e?.message);
      skipped++;
    }
  }
  return { prepared, sent, skipped };
}

/** One reminder per sent offer, `reminderDaysBefore` days before it expires, repeating the same link. */
export async function runReminders(tenantId: string, now = new Date()) {
  const st = await getSettings(tenantId);
  if (!st.reminderDaysBefore) return { reminded: 0 };
  const due: any[] = await HrLetter.find({
    tenantId: oid(tenantId), status: { $in: ['sent', 'viewed'] }, requiresAcceptance: true, reminderSentAt: null,
    validUntil: { $gt: now, $lte: new Date(now.getTime() + st.reminderDaysBefore * 86_400_000) },
  }).select('+tokenEnc');
  let reminded = 0;
  for (const l of due) {
    const token = l.tokenEnc ? decryptField(l.tokenEnc) : '';
    if (!token || hashToken(token) !== l.tokenHash) continue;
    const contact = await contactOf(tenantId, l);
    const typeLabel = TYPE_LABEL[l.type as LetterType];
    const link = letterLink(token);
    const via: string[] = [];
    if (contact.email) {
      const ok = await new EmailService(tenantId).sendGenericEmail(contact.email, `Reminder: your ${typeLabel.toLowerCase()} — ${st.companyName}`,
        emailHtml(st.companyName, contact.name, typeLabel, link, l.validUntil, true).replace('is attached as a PDF', 'is waiting for your response'), undefined, undefined, { ignoreSuppression: true } as any).catch(() => false);
      if (ok) via.push('email');
    }
    if (contact.phone) {
      const wa: any = await sendByPurpose(tenantId, contact.phone, SENT_PURPOSE, [contact.name.split(' ')[0] || contact.name, typeLabel.toLowerCase(), st.companyName, link]).catch(() => ({ ok: false }));
      if (wa?.ok) via.push('whatsapp');
    }
    l.reminderSentAt = now;
    trail(l, null, 'reminded', via.length ? via.join(' + ') : 'no channel worked');
    await l.save();
    if (via.length) reminded++;
  }
  return { reminded };
}

async function notifyHrText(tenantId: string, name: string, text: string, label: string) {
  const st = await getSettings(tenantId);
  for (const phone of st.hrNotifyPhones) await sendByPurpose(tenantId, phone, UPDATE_PURPOSE, [name, text, label]).catch(() => undefined);
  const mail = new EmailService(tenantId);
  for (const to of st.hrNotifyEmails) {
    await mail.sendGenericEmail(to, `${name} ${text}`, `<p><b>${name}</b> ${text}.</p><p>Open Employees → HR Letters in the LMS.</p>`, undefined, undefined, { ignoreSuppression: true } as any).catch(() => undefined);
  }
}
