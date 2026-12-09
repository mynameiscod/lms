import axios from 'axios';

/** College Data: /api/v1/college-data. Design: docs/design/college-data.md. */
const API = '/api/v1/college-data';
const authHeader = () => {
  const token = localStorage.getItem('token');
  const tenantId = localStorage.getItem('tenantId');
  return { ...(token && { Authorization: `Bearer ${token}` }), ...(tenantId && { 'X-Tenant-Id': tenantId }) };
};
const h = () => ({ headers: authHeader() });
const d = (r: any) => r.data.data;
export const cdErr = (e: any, fallback = 'Something went wrong') => e?.response?.data?.message || e?.message || fallback;

export interface College {
  _id: string; name: string; city?: string; state?: string; university?: string; type?: string;
  tpoName?: string; tpoPhone?: string; tpoEmail?: string; notes?: string; archived: boolean;
  total: number; optedOut: number; messaged: number; contacted30: number; converted: number; replied: number; years: number[]; lastAdded?: string;
}
export interface LastConnected { at: string; how: string; what: string; status?: string }
export interface Contact {
  _id: string; name: string; phone: string; phoneKey: string; email?: string; branch?: string; passoutYear?: number; tags: string[];
  collegeId: string; collegeName: string; optedOut?: { at: string; reason: string }; leadId?: string; createdAt: string;
  lastContactAt?: string; last: LastConnected | null;
  lead: { _id: string; name: string; stage: string; owner: string } | null;
  student: { _id: string; name: string } | null;
}
export interface HistoryItem { at: string; kind: string; text: string; status?: string; byName?: string; error?: string; outside?: boolean }
export interface ContactDetail extends Contact {
  history: HistoryItem[];
  sources: { source: string; importName: string; at: string }[];
  extra?: Record<string, string>;
}
export interface Filter {
  collegeIds?: string[]; passoutYears?: number[]; branches?: string[]; sources?: string[]; tags?: string[]; importIds?: string[];
  notContactedDays?: number; neverContacted?: boolean; search?: string;
}
export interface ContactQuery extends Filter { status?: 'active' | 'opted_out' | 'converted' | 'all'; page?: number; limit?: number; sort?: string }
export interface Facets { years: { value: number; count: number }[]; branches: { value: string; count: number }[]; sources: { value: string; count: number }[]; tags: { value: string; count: number }[] }
export interface ImportRow { name?: string; phone?: string; email?: string; branch?: string; passoutYear?: string; college?: string; tags?: string; extra?: Record<string, string> }
export interface ImportCounts { total: number; added: number; updated: number; duplicates: number; rejected: number }
export interface Upload {
  _id: string; method: string; source: string; collegeId?: string; collegeName?: string; fileName?: string; counts: ImportCounts;
  status: 'open' | 'done' | 'undone'; undoneCount?: number; keptCount?: number; byName?: string; apiKeyName?: string; createdAt: string;
  rejected?: { row: number; reason: string; data: string }[];
}
export interface Settings {
  dailyLimit: number; quietDays: number; firstBatch: number;
  apiKeys: { _id: string; name: string; prefix: string; source: string; collegeId?: string; createdAt: string; lastUsedAt?: string; revokedAt?: string; byName?: string }[];
  exports: { at: string; byName: string; count: number }[];
}
export interface Template {
  _id: string; name: string; language: string; category: string; body: string;
  shape: { bodyVarCount: number; urlButtonIndex: number; headerFormat: string };
}
export interface Preview {
  count: number; matched: number; optedOut: number; quietSkipped: number; label: string; cost: { low: number; high: number };
  dailyLimit: number; sentToday: number; quietDays: number; firstBatch: number; days: number; sample: string[];
}
export type CampaignStatus = 'scheduled' | 'running' | 'check' | 'paused' | 'done' | 'cancelled' | 'failed';
export interface Campaign {
  _id: string; name: string; templateName: string; purpose: string; filterLabel: string; scheduledAt: string; status: CampaignStatus;
  total: number; sent: number; failed: number; skipped: number; cursor: number; firstBatch: number; firstBatchApproved: boolean;
  note?: string; byName?: string; createdAt: string; startedAt?: string; finishedAt?: string;
  failures?: { phone: string; error: string }[];
  delivery: { accepted: number; sent: number; delivered: number; read: number; failed: number } | null;
  replied?: number;
}
export interface Overview { colleges: number; contacts: number; optedOut: number; converted: number; contacted30: number; never: number; imports: number }
export interface ReportRow { _id: string; name: string; city?: string; total: number; optedOut: number; messaged: number; replied: number; contacted30: number; converted: number; joined: number; years: number[] }

const params = (q: ContactQuery) => {
  const p: Record<string, string> = {};
  Object.entries(q).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) || v === false) return;
    p[k] = Array.isArray(v) ? v.join(',') : String(v);
  });
  return p;
};

export const collegeDataApi = {
  overview: (): Promise<Overview> => axios.get(`${API}/overview`, h()).then(d),
  report: (): Promise<ReportRow[]> => axios.get(`${API}/report`, h()).then(d),

  colleges: (archived = false): Promise<College[]> => axios.get(`${API}/colleges`, { ...h(), params: { archived } }).then(d),
  saveCollege: (id: string | null, body: Partial<College>) => (id ? axios.put(`${API}/colleges/${id}`, body, h()) : axios.post(`${API}/colleges`, body, h())).then(d),
  deleteCollege: (id: string) => axios.delete(`${API}/colleges/${id}`, h()).then(d),
  mergeCollege: (id: string, intoId: string) => axios.post(`${API}/colleges/${id}/merge`, { intoId }, h()).then(d),

  contacts: (q: ContactQuery): Promise<{ rows: Contact[]; total: number; page: number; limit: number }> => axios.get(`${API}/contacts`, { ...h(), params: params(q) }).then(d),
  facets: (collegeIds?: string[]): Promise<Facets> => axios.get(`${API}/facets`, { ...h(), params: params({ collegeIds }) }).then(d),
  contact: (id: string): Promise<ContactDetail> => axios.get(`${API}/contacts/${id}`, h()).then(d),
  updateContact: (id: string, body: any): Promise<ContactDetail> => axios.put(`${API}/contacts/${id}`, body, h()).then(d),
  deleteContacts: (ids: string[]) => axios.post(`${API}/contacts/delete`, { ids }, h()).then(d),
  logTouch: (id: string, body: { kind: string; text: string; at?: string }): Promise<ContactDetail> => axios.post(`${API}/contacts/${id}/touch`, body, h()).then(d),
  optOut: (ids: string[], optedOut: boolean, reason?: string) => axios.post(`${API}/contacts/opt-out`, { ids, optedOut, reason }, h()).then(d),
  tags: (ids: string[], add: string, remove = '') => axios.post(`${API}/contacts/tags`, { ids, add, remove }, h()).then(d),
  convert: (id: string, body: { course?: string; note?: string }): Promise<{ leadId: string; linked: boolean }> => axios.post(`${API}/contacts/${id}/convert`, body, h()).then(d),
  exportCsv: async (q: ContactQuery) => {
    const r = await axios.get(`${API}/contacts/export`, { ...h(), params: params(q), responseType: 'blob' });
    const url = URL.createObjectURL(r.data);
    const a = document.createElement('a');
    a.href = url; a.download = `college-data-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  },

  parse: (file: File, sheet?: string): Promise<{ fileName: string; sheets: string[]; sheet: string; headers: string[]; rows: string[][]; truncated: boolean }> => {
    const f = new FormData();
    f.append('file', file);
    if (sheet) f.append('sheet', sheet);
    return axios.post(`${API}/parse`, f, h()).then(d);
  },
  importChunk: (body: { importId?: string; method: string; source: string; collegeId?: string; fileName?: string; rows: ImportRow[]; firstRow: number; done?: boolean }):
    Promise<{ importId: string; chunk: ImportCounts; totals: ImportCounts; status: string }> => axios.post(`${API}/imports`, body, h()).then(d),
  finishImport: (id: string) => axios.post(`${API}/imports/${id}/finish`, {}, h()).then(d),
  uploads: (): Promise<Upload[]> => axios.get(`${API}/imports`, h()).then(d),
  upload: (id: string): Promise<Upload> => axios.get(`${API}/imports/${id}`, h()).then(d),
  undoUpload: (id: string): Promise<{ deleted: number; kept: number }> => axios.post(`${API}/imports/${id}/undo`, {}, h()).then(d),

  settings: (): Promise<Settings> => axios.get(`${API}/settings`, h()).then(d),
  saveSettings: (body: Partial<Settings>): Promise<Settings> => axios.put(`${API}/settings`, body, h()).then(d),
  createKey: (body: { name: string; source?: string; collegeId?: string }): Promise<{ key: string; view: Settings }> => axios.post(`${API}/api-keys`, body, h()).then(d),
  revokeKey: (id: string): Promise<Settings> => axios.post(`${API}/api-keys/${id}/revoke`, {}, h()).then(d),

  templates: (): Promise<Template[]> => axios.get(`${API}/campaigns/templates`, h()).then(d),
  uploadChoices: (): Promise<{ _id: string; label: string; count: number }[]> => axios.get(`${API}/campaigns/uploads`, h()).then(d),
  campaigns: (): Promise<Campaign[]> => axios.get(`${API}/campaigns`, h()).then(d),
  campaign: (id: string): Promise<Campaign> => axios.get(`${API}/campaigns/${id}`, h()).then(d),
  preview: (filter: Filter): Promise<Preview> => axios.post(`${API}/campaigns/preview`, { filter }, h()).then(d),
  createCampaign: (body: { name: string; templateId: string; values: string[]; buttonParam?: string; purpose: string; filter: Filter; scheduledAt?: string; firstBatch?: number }): Promise<Campaign> =>
    axios.post(`${API}/campaigns`, body, h()).then(d),
  campaignAction: (id: string, action: 'continue' | 'pause' | 'resume' | 'cancel'): Promise<Campaign> => axios.post(`${API}/campaigns/${id}/${action}`, {}, h()).then(d),
};

export const fmtDay = (s?: string) => (s ? new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const fmtWhen = (s?: string) => (s ? new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
export const inr = (n: number) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
export function ago(s?: string) {
  if (!s) return '';
  const days = Math.floor((Date.now() - new Date(s).getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  if (days < 365) return `${Math.floor(days / 30)} month${days >= 60 ? 's' : ''} ago`;
  return `${Math.floor(days / 365)} year${days >= 730 ? 's' : ''} ago`;
}
export const HOW: Record<string, string> = {
  whatsapp: 'WhatsApp', reply: 'Replied', call: 'Call', visit: 'Visit', note: 'Note', converted: 'Converted to lead',
  opt_out: 'Opted out', opt_in: 'Opt-out removed', lead: 'CRM',
};
