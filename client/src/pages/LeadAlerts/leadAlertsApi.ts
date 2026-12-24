/** /lead-alerts — admin screen calls (server: controllers/leadAlertController.ts). */
const base = () => process.env.REACT_APP_API_URL || '/api/v1';
const headers = () => {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  const t = localStorage.getItem('token'); if (t) h.Authorization = `Bearer ${t}`;
  const x = localStorage.getItem('tenantId'); if (x) h['X-Tenant-Id'] = x;
  return h;
};
async function call(method: string, path: string, body?: any) {
  const r = await fetch(`${base()}${path}`, { method, headers: headers(), body: body ? JSON.stringify(body) : undefined });
  const b = await r.json().catch(() => ({}));
  if (!r.ok || b.success === false) throw new Error(b.message || 'Something went wrong');
  return b;
}

export interface Settings {
  enabled: boolean; enabledAt?: string;
  channels: { sound: boolean; push: boolean; email: boolean; whatsapp: boolean };
  whatsapp: { templateId: string | null; monthlyLimit: number; onEscalations: boolean; pricePerMessage: number };
  escalation: { remindOn: boolean; remindAfterMin: number; managerOn: boolean; managerAfterMin: number; reassignOn: boolean };
  quiet: { on: boolean; start: string; end: string };
  /** Tell the lead's owner when the lead replies on WhatsApp (missing on older settings = on). */
  replies?: { on: boolean };
  /** Follow-up alerts to the lead owner (server fills the defaults). Independent of `enabled`. */
  followUps: FollowUpAlerts;
}
export interface FollowUpAlerts {
  on: boolean;
  soonOn: boolean; soonMin: number;
  overdueOn: boolean; overdueAfterMin: number;
  morningOn: boolean; morningAt: string;
  managerOn: boolean; managerAfterMin: number;
  push: boolean; email: boolean; whatsapp: boolean;
  onAt?: string;
}
export interface Template { _id: string; name: string; language: string; category: string; status: string; body: string; variables: number; urlButton: boolean }
export interface Person { _id: string; name: string; email: string; roleName?: string; profilePhone: string; whatsapp: string; whatsappOff: boolean; devices: number }
export interface Screen { settings: Settings; usage: { sent: number; cost: number; limit: number; month: string }; templates: Template[]; counsellors: Person[] }
export interface LogRow {
  _id: string; at: string; person: string; userId: string; stage: string; stageLabel: string; channel: string; status: string;
  delivery?: string; title: string; link: string; to: string; error: string; cost: number; releasedAt?: string;
}
export interface LogPage { from: string; to: string; page: number; pages: number; total: number; counts: { channel: string; status: string; n: number; cost: number }[]; rows: LogRow[] }

export const leadAlertsApi = {
  get: async (): Promise<Screen> => (await call('GET', '/lead-alerts/settings')).data,
  save: async (s: Settings): Promise<{ message: string; data: Screen }> => call('PUT', '/lead-alerts/settings', s),
  savePerson: async (userId: string, p: { whatsapp?: string; whatsappOff?: boolean }) => (await call('PUT', `/lead-alerts/people/${userId}`, p)).data,
  log: async (q: Record<string, string | number>): Promise<LogPage> => {
    const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v !== undefined).map(([k, v]) => [k, String(v)])).toString();
    return (await call('GET', `/lead-alerts/log?${qs}`)).data;
  },
  test: async (): Promise<{ channel: string; status: string; error?: string; to?: string }[]> => (await call('POST', '/lead-alerts/test')).data,
};
