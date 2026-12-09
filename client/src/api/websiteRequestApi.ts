import axios from 'axios';

/** Website Requests: forms from the website worked here, not as leads — server routes at /api/v1/website-requests. */
const base = process.env.REACT_APP_API_URL || '/api/v1';
const api = axios.create({ baseURL: `${base}/website-requests` });
api.interceptors.request.use(cfg => {
  const token = localStorage.getItem('token');
  const tenantId = localStorage.getItem('tenantId');
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  if (tenantId) cfg.headers['X-Tenant-Id'] = tenantId;
  return cfg;
});
const data = <T,>(p: Promise<any>): Promise<T> => p.then(r => r.data.data).catch(e => {
  throw new Error(e?.response?.data?.message || e.message);
});

export type WrKind = 'join_team' | 'hire' | 'internship' | 'campus2career' | 'project';
export type WrSettingsKey = 'joinTeamEmails' | 'hireEmails' | 'internshipEmails' | 'campus2careerEmails' | 'projectEmails';
export interface WrOption { value: string; label: string }
export interface WrMeta {
  kinds: WrKind[];
  counts: Partial<Record<WrKind, number>>;
  settings: Partial<Record<WrSettingsKey, string[]>>;
  statuses: Partial<Record<WrKind, WrOption[]>>;
  roles: string[];
  experience: string[];
}
export interface WrRow {
  id: string; kind: WrKind; status: string; createdAt: string;
  assignedTo: { _id: string; name: string } | null;
  email: string; phone: string;
  name?: string; role?: string; experience?: string; profileUrl?: string;
  company?: string; hrName?: string; positions?: number; address?: string;
  college?: string; course?: string; yearOfStudy?: string; mode?: 'online' | 'offline' | ''; degree?: string; domain?: string;
}
export interface WrDetail extends WrRow {
  pageUrl: string; message: string; jobDescription: string;
  notes: { id: string; byName: string; text: string; at: string }[];
  history: { byName: string; change: string; at: string }[];
  alerts: { email: string; bell: string };
}
export interface WrFilters {
  q?: string; status?: string; role?: string; experience?: string; assignedTo?: string; from?: string; to?: string; page?: number;
}

const clean = (f: WrFilters) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== ''));

export const websiteRequestApi = {
  meta: () => data<WrMeta>(api.get('/meta')),
  people: (kind: WrKind) => data<{ _id: string; name: string }[]>(api.get('/people', { params: { kind } })),
  list: (kind: WrKind, f: WrFilters) => data<{ rows: WrRow[]; total: number; page: number; pageSize: number }>(api.get('/', { params: { kind, ...clean(f) } })),
  get: (id: string) => data<WrDetail>(api.get(`/${id}`)),
  update: (id: string, body: { status?: string; assignedTo?: string | null }) => data<WrDetail>(api.patch(`/${id}`, body)),
  addNote: (id: string, text: string) => data<WrDetail>(api.post(`/${id}/notes`, { text })),
  saveSettings: (body: Partial<Record<WrSettingsKey, string[]>>) => data<WrMeta['settings']>(api.put('/settings', body)),
  /** The CSV as a file the browser saves (same filters as the list). */
  downloadCsv: async (kind: WrKind, f: WrFilters) => {
    try {
      const r = await api.get('/export.csv', { params: { kind, ...clean({ ...f, page: undefined }) }, responseType: 'blob' });
      const cd = String(r.headers['content-disposition'] || '');
      const name = /filename="([^"]+)"/.exec(cd)?.[1] || `${kind}.csv`;
      const url = URL.createObjectURL(r.data);
      const a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e: any) {
      throw new Error(e?.response?.status === 403 ? 'You do not have access to these requests.' : 'Could not download the CSV.');
    }
  },
};
