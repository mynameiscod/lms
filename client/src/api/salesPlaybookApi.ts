import axios from 'axios';

/** /api/v1/sales-playbook: what the sales call coach judges calls against (docs/design/sales-call-coach.md). */
const API = '/api/v1';
const h = () => {
  const token = localStorage.getItem('token');
  const tenantId = localStorage.getItem('tenantId');
  return { headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(tenantId && { 'X-Tenant-Id': tenantId }) } };
};
export const playbookErr = (e: any, fallback = 'Something went wrong') => e?.response?.data?.message || e?.message || fallback;

export interface PlaybookCourse { name: string; duration?: string; fee?: string; emi?: string; suits?: string }
export interface PlaybookOffer { text: string; validUntil?: string | null }
export interface PlaybookStep { name: string; detail?: string }
export interface PlaybookObjection { objection: string; answer: string; avoid?: string; seen?: number }
export interface Playbook {
  version: number;
  coachEnabled: boolean;
  isStarter?: boolean;
  about: string;
  courses: PlaybookCourse[];
  offers: PlaybookOffer[];
  steps: PlaybookStep[];
  objections: PlaybookObjection[];
  neverSay: string[];
  tone: string[];
  updatedAt?: string;
}

export const salesPlaybookApi = {
  get: async (): Promise<Playbook> => (await axios.get(`${API}/sales-playbook`, h())).data.data,
  save: async (p: Playbook): Promise<Playbook> => (await axios.put(`${API}/sales-playbook`, p, h())).data.data,
  setCoach: async (enabled: boolean): Promise<Playbook> => (await axios.put(`${API}/sales-playbook/coach`, { enabled }, h())).data.data,
  suggestObjections: async (): Promise<PlaybookObjection[]> => (await axios.post(`${API}/sales-playbook/suggest-objections`, {}, h())).data.data,
};
