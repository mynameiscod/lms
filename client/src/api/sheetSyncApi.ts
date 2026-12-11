import axios from 'axios';

/** Google Sheets Sync (server: routes/googleSheetsRoutes.ts, routes/sheetSyncRoutes.ts), 2026-12-09. */
const authHeader = () => {
  const token = localStorage.getItem('token');
  const tenantId = localStorage.getItem('tenantId');
  return { ...(token && { Authorization: `Bearer ${token}` }), ...(tenantId && { 'X-Tenant-Id': tenantId }) };
};
const h = () => ({ headers: authHeader() });
const d = (r: any) => r.data?.data;
export const syncError = (e: any) => e?.response?.data?.message || e?.message || 'Something went wrong';

export type CriteriaKind = 'batch' | 'course' | 'individual' | 'drive';
export type DriveStatus = 'applied' | 'shortlisted' | 'selected' | 'rejected' | 'placed';
export interface Criteria {
  kind: CriteriaKind;
  batchIds: string[]; courseIds: string[]; userIds: string[];
  driveId: string | null; driveStatuses: DriveStatus[];
  minTenth: number | null; minTwelfth: number | null; minGraduation: number | null;
  graduationYears: number[]; branches: string[];
  /** Keep students whose profile leaves a filtered field empty (default: leave them out). */
  includeMissing?: boolean;
}
export interface Column { field: string; label: string }
/** Students with a filtered field empty in their profile: how many, and which fields. */
export interface MissingInfo { students: number; included: boolean; byField: Partial<Record<'tenthPercent' | 'twelfthPercent' | 'graduationPercent' | 'graduationYear' | 'branch', number>> }
export interface ColumnDef extends Column { group: string; aliases?: string[] }
export interface Share { email: string; role: 'writer' | 'reader'; error?: string }
export interface Sync {
  _id: string; name: string; criteria: Criteria; columns: Column[];
  sheet: { url: string; title: string; tab: string; spreadsheetId: string };
  share: Share[]; autoSync: boolean; intervalMinutes: number; active: boolean;
  lastSyncAt: string | null; lastResult: { ok: boolean; rows?: number; error?: string; at: string; resumesOnDrive?: number; resumesFailed?: number; warning?: string } | null;
}
export interface Options {
  columns: ColumnDef[]; defaultColumns: Column[];
  batches: { _id: string; name: string; placement: boolean; active: boolean }[];
  courses: { _id: string; name: string }[];
  drives: { _id: string; name: string; date: string | null; status: string; applicants: number }[];
}
export interface GoogleStatus { configured: boolean; pickerReady: boolean; connected: boolean; email: string; connectedAt: string | null; problem: string }

export const emptyCriteria = (): Criteria => ({ kind: 'batch', batchIds: [], courseIds: [], userIds: [], driveId: null, driveStatuses: [], minTenth: null, minTwelfth: null, minGraduation: null, graduationYears: [], branches: [], includeMissing: false });

export const googleApi = {
  status: (): Promise<GoogleStatus> => axios.get('/api/v1/google-sheets/status', h()).then(d),
  connectUrl: (): Promise<string> => axios.get('/api/v1/google-sheets/connect', h()).then((r) => d(r).url),
  disconnect: () => axios.post('/api/v1/google-sheets/disconnect', {}, h()),
  picker: (): Promise<{ clientId: string; apiKey: string; appId: string; token: string }> => axios.get('/api/v1/google-sheets/picker', h()).then(d),
  test: (): Promise<{ url: string; title: string }> => axios.post('/api/v1/google-sheets/test', {}, h()).then(d),
};

const B = '/api/v1/sheet-syncs';
export const sheetSyncApi = {
  options: (): Promise<Options> => axios.get(`${B}/options`, h()).then(d),
  students: (q: string, ids: string[] = []): Promise<{ _id: string; name: string; email: string }[]> => axios.get(`${B}/students`, { ...h(), params: ids.length ? { ids: ids.join(',') } : { q } }).then(d),
  preview: (criteria: Criteria, columns: Column[]): Promise<{ count: number; missing?: MissingInfo; header: string[]; rows: any[][] }> => axios.post(`${B}/preview`, { criteria, columns }, h()).then(d),
  excel: async (name: string, criteria: Criteria, columns: Column[]) => {
    const r = await axios.post(`${B}/excel`, { name, criteria, columns }, { ...h(), responseType: 'blob' });
    const url = URL.createObjectURL(r.data);
    const a = document.createElement('a'); a.href = url; a.download = `${(name || 'Student details').replace(/[^A-Za-z0-9 _-]+/g, '').trim() || 'Student details'}.xlsx`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  },
  list: (): Promise<Sync[]> => axios.get(B, h()).then(d),
  create: (body: any): Promise<Sync> => axios.post(B, body, h()).then(d),
  update: (id: string, body: any): Promise<Sync> => axios.put(`${B}/${id}`, body, h()).then(d),
  syncNow: (id: string): Promise<Sync> => axios.post(`${B}/${id}/sync`, {}, h()).then(d),
  remove: (id: string) => axios.delete(`${B}/${id}`, h()),
};

/** Google's own file picker ("Use an existing sheet"). Resolves with the picked sheet, or null when closed. */
export async function pickSheet(): Promise<{ id: string; name: string } | null> {
  const cfg = await googleApi.picker();
  const w = window as any;
  if (!w.gapi) {
    await new Promise<void>((resolve, reject) => {
      const s = document.createElement('script'); s.src = 'https://apis.google.com/js/api.js'; s.async = true;
      s.onload = () => resolve(); s.onerror = () => reject(new Error('Could not load Google\'s picker. Check the connection and try again.'));
      document.head.appendChild(s);
    });
  }
  await new Promise<void>((resolve) => w.gapi.load('picker', { callback: () => resolve() }));
  const google = w.google;
  return new Promise((resolve) => {
    const view = new google.picker.DocsView(google.picker.ViewId.SPREADSHEETS).setIncludeFolders(true).setSelectFolderEnabled(false).setMode(google.picker.DocsViewMode.LIST);
    const picker = new google.picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(cfg.token).setDeveloperKey(cfg.apiKey).setAppId(cfg.appId)
      .setTitle('Choose the Google Sheet to keep updated')
      .setCallback((data: any) => {
        const action = data[google.picker.Response.ACTION];
        if (action === google.picker.Action.PICKED) {
          const doc = data[google.picker.Response.DOCUMENTS][0];
          resolve({ id: doc[google.picker.Document.ID], name: doc[google.picker.Document.NAME] });
        } else if (action === google.picker.Action.CANCEL) resolve(null);
      })
      .build();
    picker.setVisible(true);
  });
}
