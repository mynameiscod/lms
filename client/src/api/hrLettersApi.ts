import axios from 'axios';

/**
 * HR Letters (offer letters). Staff: /api/v1/hr-letters. The person who received a letter:
 * /api/v1/public/letters/:token (no login).
 */
const API = '/api/v1';
const authHeader = () => {
  const token = localStorage.getItem('token');
  const tenantId = localStorage.getItem('tenantId');
  return { ...(token && { Authorization: `Bearer ${token}` }), ...(tenantId && { 'X-Tenant-Id': tenantId }) };
};
const h = () => ({ headers: authHeader() });
const d = (r: any) => r.data.data;
export const letterErr = (e: any, fallback = 'Something went wrong') => e?.response?.data?.message || e?.message || fallback;

export type LetterStatus = 'draft' | 'pending_approval' | 'approved' | 'sent' | 'viewed' | 'accepted' | 'declined' | 'expired' | 'withdrawn';
export type SalaryBasis = 'percent_ctc' | 'percent_basic' | 'fixed_annual' | 'remainder';

export interface SalaryRule { name: string; basis: SalaryBasis; value: number; capMonthly: number }
export interface SalaryRow { name: string; annual: number; monthly: number }
export interface RequiredDoc { key: string; label: string; required: boolean }

export interface LetterSettings {
  companyName: string; address: string; footer: string; logoFileId: string | null;
  signatoryName: string; signatoryTitle: string; signatureFileId: string | null;
  refPrefix: string; offerValidDays: number; salaryRules: SalaryRule[]; requiredDocs: RequiredDoc[];
  hrNotifyPhones: string[]; hrNotifyEmails: string[]; configured: boolean;
  reminderDaysBefore: number; appointmentOnJoining: 'off' | 'approval' | 'auto';
}

export interface LetterTemplate {
  _id: string; type: string; name: string; subject: string; body: string; includeSalaryTable: boolean; requiresAcceptance: boolean; updatedAt?: string;
}

export interface LetterFields {
  designation: string; department: string; employmentType: string; workLocation: string; joiningDate: string | null;
  ctc: number; probationMonths: number; noticeDays: number; reportingManagerId: string | null; reportingManagerName: string;
  previousCtc?: number; previousDesignation?: string; effectiveDate?: string | null; exitDate?: string | null;
}

export interface TrailEntry { at: string; byName?: string; action: string; note?: string }

export interface Letter {
  _id: string; type: string; typeLabel: string; templateId?: string; employeeId?: string | null; newHire: boolean;
  candidate?: { firstName: string; lastName: string; email: string; phone: string; address: string };
  name: string; contact?: { email: string; phone: string };
  fields: LetterFields; subject: string; body: string; includeSalaryTable: boolean; requiresAcceptance: boolean; source?: 'manual' | 'joining_day'; salaryRows: SalaryRow[];
  status: LetterStatus; refNo: string; validUntil?: string | null;
  submittedAt?: string; approvedAt?: string; approvedByName?: string; rejectionNote?: string;
  sentAt?: string; sentVia?: string[]; sendErrors?: string[]; viewedAt?: string; hasLink: boolean;
  pdfFileId?: string | null; signedPdfFileId?: string | null;
  acceptedAt?: string; signature?: { typedName: string; ip: string; otpPhone: string };
  declinedAt?: string; declineReason?: string; withdrawnAt?: string; withdrawReason?: string;
  candidateDocs?: { key: string; label: string; fileId: string; at: string }[]; docsCompletedAt?: string; createdEmployeeId?: string | null;
  trail: TrailEntry[]; createdByName?: string; createdAt: string;
}

export interface LetterRow {
  _id: string; type: string; typeLabel: string; status: LetterStatus; name: string; employeeCode: string; newHire: boolean;
  requiresAcceptance?: boolean; source?: string;
  fields: { designation?: string; department?: string; ctc?: number; joiningDate?: string; effectiveDate?: string; exitDate?: string };
  refNo: string; validUntil?: string; sentAt?: string; viewedAt?: string; acceptedAt?: string; declinedAt?: string;
  createdAt: string; createdByName?: string; approvedByName?: string; createdEmployeeId?: string; docsCompletedAt?: string; employeeId?: string;
}

export const hrLettersApi = {
  meta: (): Promise<{ placeholders: [string, string][]; types: Record<string, string> }> => axios.get(`${API}/hr-letters/meta`, h()).then(d),
  people: (): Promise<{ _id: string; name: string; code: string; designation: string }[]> => axios.get(`${API}/hr-letters/people`, h()).then(d),
  settings: (): Promise<LetterSettings> => axios.get(`${API}/hr-letters/settings`, h()).then(d),
  saveSettings: (body: Partial<LetterSettings>): Promise<LetterSettings> => axios.put(`${API}/hr-letters/settings`, body, h()).then(d),
  uploadAsset: (which: 'logo' | 'signature', file: File): Promise<LetterSettings> => {
    const fd = new FormData(); fd.append('file', file);
    return axios.post(`${API}/hr-letters/settings/${which}`, fd, h()).then(d);
  },
  removeAsset: (which: 'logo' | 'signature'): Promise<LetterSettings> => axios.delete(`${API}/hr-letters/settings/${which}`, h()).then(d),
  assetUrl: async (which: 'logo' | 'signature'): Promise<string> => {
    const r = await axios.get(`${API}/hr-letters/settings/${which}`, { ...h(), responseType: 'blob' });
    return URL.createObjectURL(r.data);
  },
  templates: (): Promise<LetterTemplate[]> => axios.get(`${API}/hr-letters/templates`, h()).then(d),
  createTemplate: (body: Partial<LetterTemplate>): Promise<LetterTemplate> => axios.post(`${API}/hr-letters/templates`, body, h()).then(d),
  saveTemplate: (id: string, body: Partial<LetterTemplate>): Promise<LetterTemplate> => axios.put(`${API}/hr-letters/templates/${id}`, body, h()).then(d),
  deleteTemplate: (id: string) => axios.delete(`${API}/hr-letters/templates/${id}`, h()).then(d),
  salaryPreview: (ctc: number, rules?: SalaryRule[]): Promise<SalaryRow[]> => axios.post(`${API}/hr-letters/salary-preview`, { ctc, rules }, h()).then(d),

  list: (q: { status?: string; type?: string; search?: string; employeeId?: string } = {}): Promise<{ letters: LetterRow[]; counts: Record<string, number> }> =>
    axios.get(`${API}/hr-letters`, { ...h(), params: q }).then(d),
  get: (id: string): Promise<Letter> => axios.get(`${API}/hr-letters/${id}`, h()).then(d),
  create: (body: any): Promise<Letter> => axios.post(`${API}/hr-letters`, body, h()).then(d),
  update: (id: string, body: any): Promise<Letter> => axios.put(`${API}/hr-letters/${id}`, body, h()).then(d),
  remove: (id: string) => axios.delete(`${API}/hr-letters/${id}`, h()).then(d),
  submit: (id: string): Promise<Letter> => axios.post(`${API}/hr-letters/${id}/submit`, {}, h()).then(d),
  approve: (id: string, note = ''): Promise<Letter> => axios.post(`${API}/hr-letters/${id}/approve`, { note }, h()).then(d),
  reject: (id: string, note: string): Promise<Letter> => axios.post(`${API}/hr-letters/${id}/reject`, { note }, h()).then(d),
  send: (id: string, linkOnly = false): Promise<{ letter: Letter; link: string; sentVia: string[]; errors: string[] }> =>
    axios.post(`${API}/hr-letters/${id}/send`, { linkOnly }, h()).then(d),
  withdraw: (id: string, reason: string): Promise<Letter> => axios.post(`${API}/hr-letters/${id}/withdraw`, { reason }, h()).then(d),
  /** Opens a PDF (preview, issued or signed) in a new tab — fetched with the login header, then shown from memory. */
  openPdf: async (id: string, which: 'preview' | 'issued' | 'signed') => {
    const win = window.open('', '_blank');
    const r = await axios.get(`${API}/hr-letters/${id}/${which}.pdf`, { ...h(), responseType: 'blob' });
    const url = URL.createObjectURL(new Blob([r.data], { type: 'application/pdf' }));
    if (win) win.location.href = url; else window.location.href = url;
  },
};

/* ── Public (the person's own page) ─────────────────────────────────────────── */

export interface PublicLetter {
  status: LetterStatus; type: string; typeLabel: string; refNo: string; sentAt?: string; validUntil?: string; requiresAcceptance: boolean;
  company: { name: string; address: string; footer: string; hasLogo: boolean };
  toName: string; phoneMasked: string; hasEmail: boolean; subject: string; body: string; salaryRows: SalaryRow[]; ctc: number;
  signatory: { name: string; title: string }; acceptedAt?: string; declinedAt?: string; signedName: string;
  newHire: boolean; documents: (RequiredDoc & { uploaded: boolean })[]; docsCompletedAt: string | null;
}

const pub = (token: string) => `${API}/public/letters/${encodeURIComponent(token)}`;
export const publicLetterApi = {
  get: (token: string): Promise<PublicLetter> => axios.get(pub(token)).then(d),
  logoUrl: (token: string) => `${pub(token)}/logo`,
  pdfUrl: (token: string, download = false) => `${pub(token)}/letter.pdf${download ? '?download=1' : ''}`,
  otp: (token: string): Promise<{ sent: boolean; channel: string; throttledSeconds?: number; devCode?: string; phoneMasked: string }> => axios.post(`${pub(token)}/otp`).then(d),
  accept: (token: string, body: { name: string; code: string; agree: boolean; signature?: string }) => axios.post(`${pub(token)}/accept`, body).then(d),
  decline: (token: string, reason: string) => axios.post(`${pub(token)}/decline`, { reason }).then(d),
  uploadDoc: (token: string, key: string, file: File): Promise<PublicLetter> => {
    const fd = new FormData(); fd.append('file', file);
    return axios.post(`${pub(token)}/documents/${encodeURIComponent(key)}`, fd).then(d);
  },
  finishDocs: (token: string): Promise<PublicLetter> => axios.post(`${pub(token)}/documents-done`).then(d),
};

export const STATUS_LABEL: Record<LetterStatus, string> = {
  draft: 'Draft', pending_approval: 'Waiting for approval', approved: 'Approved — ready to send', sent: 'Sent', viewed: 'Opened',
  accepted: 'Accepted', declined: 'Declined', expired: 'Expired', withdrawn: 'Withdrawn',
};
export const STATUS_TONE: Record<LetterStatus, string> = {
  draft: 'grey', pending_approval: 'amber', approved: 'violet', sent: 'blue', viewed: 'blue', accepted: 'green', declined: 'red', expired: 'grey', withdrawn: 'grey',
};
export const inr = (n?: number) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

export type LetterType = 'offer' | 'appointment' | 'hike' | 'experience' | 'relieving';
export const LETTER_TYPES: { key: LetterType; label: string; hint: string }[] = [
  { key: 'offer', label: 'Offer letter', hint: 'Before joining. The person accepts online; a new candidate becomes an employee.' },
  { key: 'appointment', label: 'Appointment letter', hint: 'On joining. Filled in from the employee record.' },
  { key: 'hike', label: 'Hike / promotion letter', hint: 'Filled in from the latest pay change on the profile (Pay & hikes).' },
  { key: 'experience', label: 'Experience letter', hint: 'When someone leaves. Needs the last working day.' },
  { key: 'relieving', label: 'Relieving letter', hint: 'When someone leaves. Needs the last working day.' },
];

/** A letter that needs no reply is simply "Issued" once sent. */
export const statusLabel = (status: LetterStatus, requiresAcceptance = true) =>
  !requiresAcceptance && status === 'sent' ? 'Issued' : !requiresAcceptance && status === 'viewed' ? 'Issued · opened' : STATUS_LABEL[status];
export const statusTone = (status: LetterStatus, requiresAcceptance = true) =>
  !requiresAcceptance && (status === 'sent' || status === 'viewed') ? 'green' : STATUS_TONE[status];
