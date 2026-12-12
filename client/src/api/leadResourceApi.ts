import axios from 'axios';

/** One-click Send on a lead: brochures, PDFs, location and social links (server: routes/leadResourceRoutes.ts). */
const BASE = '/api/v1/lead-resources';
const authHeader = () => {
  const token = localStorage.getItem('token');
  const tenantId = localStorage.getItem('tenantId');
  return { ...(token && { Authorization: `Bearer ${token}` }), ...(tenantId && { 'X-Tenant-Id': tenantId }) };
};
const h = () => ({ headers: authHeader() });
const d = (r: any) => r.data?.data;
/** The server's own words when it refused, else axios's. */
export const resourceError = (e: any) => e?.response?.data?.message || e?.message || 'Something went wrong';

export type ResourceKind = 'pdf' | 'link' | 'location' | 'brochure' | 'demo';
/** `time` (demo slots only): "15:00", 24-hour IST. */
export interface Resource { key: string; kind: ResourceKind; label: string; url: string; fileName?: string; address?: string; icon: string; course?: string; time?: string }
export interface LeadResources {
  brochures: Resource[];
  items: Resource[];
  suggested: string | null;
  channel: { connected: boolean; windowOpen: boolean; windowClosesAt: string | null; pdfTemplate: boolean; linksTemplate: boolean };
  lead: { name: string; phone: string };
}
export interface SendResult { results: { key: string; label: string; ok: boolean; via?: 'whatsapp' | 'template' | 'duplicate'; error?: string }[]; sent: number; failed: number; skipped?: number; fallbackText: string; phone: string }
export interface ResourceItem { key: string; kind: 'pdf' | 'link' | 'location' | 'demo'; label: string; url: string; fileName?: string; address?: string; time?: string; icon?: string; enabled: boolean }
export interface ResourceSettings {
  items: ResourceItem[]; brochures: boolean; saved: boolean;
  courseBrochures: Resource[];
  templates: { connected: boolean; pdfTemplate: string | null; linksTemplate: string | null };
}

export const leadResourceApi = {
  forLead: (leadId: string): Promise<LeadResources> => axios.get(`${BASE}/lead/${leadId}`, h()).then(d),
  /** `again`: the counsellor chose Send again — otherwise the same item within a minute is skipped as a double tap. */
  send: (leadId: string, keys: string[], again = false): Promise<SendResult> => axios.post(`${BASE}/lead/${leadId}/send`, { keys, ...(again ? { again: true } : {}) }, h()).then(d),
  noteManual: (leadId: string, labels: string[]) => axios.post(`${BASE}/lead/${leadId}/manual`, { labels }, h()).then(d),
  settings: (): Promise<ResourceSettings> => axios.get(`${BASE}/settings`, h()).then(d),
  save: (body: { items: ResourceItem[]; brochures: boolean }): Promise<ResourceSettings> => axios.put(`${BASE}/settings`, body, h()).then(d),
  uploadPdf: (key: string, file: File): Promise<{ url: string; fileName: string; bytes: number }> => {
    const f = new FormData(); f.append('file', file);
    return axios.post(`${BASE}/settings/pdf?key=${encodeURIComponent(key)}`, f, h()).then(d);
  },
};

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
/** "15:00" → "3:00 PM" (same as the server's). */
export function fmtTime(t?: string) {
  const m = TIME_RE.exec(String(t || ''));
  if (!m) return '';
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}
/** The clock face nearest the time (same as the server's). */
export function clockFor(t?: string) {
  const m = TIME_RE.exec(String(t || ''));
  if (!m) return '🎥';
  let h = Number(m[1]) % 12; const min = Number(m[2]);
  let half = min >= 15 && min < 45;
  if (min >= 45) { h = (h + 1) % 12; half = false; }
  return String.fromCodePoint((half ? 0x1F55C : 0x1F550) + (h || 12) - 1);
}

/** The message for the counsellor's own WhatsApp (same words as the server's). */
export function shareText(leadName: string, list: Resource[], institute = 'CodeBegun') {
  const first = String(leadName || '').trim().split(/\s+/)[0] || 'there';
  const demos = list.filter(r => r.kind === 'demo').sort((a, b) => String(a.time || '99').localeCompare(String(b.time || '99')));
  const lines = list.filter(r => r.kind !== 'demo').map(r => {
    if (r.kind === 'location') return `📍 ${r.label}: ${[r.address, r.url].filter(Boolean).join('\n')}`;
    if (r.kind === 'pdf' || r.kind === 'brochure') return `📄 ${r.label}: ${r.url}`;
    return `🔗 ${r.label}: ${r.url}`;
  });
  if (demos.length) {
    const head = `Hi ${first}, join our free live demo class:\n${demos.map(r => `${clockFor(r.time)} ${fmtTime(r.time) || r.label} : ${r.url}`).join('\n')}`;
    return lines.length ? `${head}\n\nMore details from ${institute}:\n${lines.join('\n')}` : head;
  }
  return `Hi ${first}, here are the details from ${institute}:\n\n${lines.join('\n')}`;
}
