import axios from 'axios';

/** Tags on leads ("@Kavitha please follow up") — server routes at /api/v1/lead-mentions. */
const base = process.env.REACT_APP_API_URL || '/api/v1';
const api = axios.create({ baseURL: `${base}/lead-mentions` });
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

export interface TagPerson { _id: string; name: string; roleName?: string }
export interface TagReply { _id: string; by: { _id: string; name: string } | null; text: string; at: string }
export interface LeadTag {
  _id: string; leadId: string; leadName: string; text: string; source: 'note' | 'stage_change' | 'activity'; status: 'open' | 'done';
  from: { _id: string; name: string } | null; to: { _id: string; name: string } | null;
  seenAt?: string | null; doneAt?: string | null; doneNote?: string; doneBy?: string; remindedAt?: string | null; createdAt: string;
  replies: TagReply[];
}

export const leadMentionApi = {
  people: () => data<TagPerson[]>(api.get('/people')),
  counts: () => data<{ toMe: number; fromMe: number }>(api.get('/counts')),
  mine: (box: 'to' | 'from', status: 'open' | 'done' | 'all') => data<LeadTag[]>(api.get('/mine', { params: { box, status } })),
  all: (params: { userId?: string; status?: string; from?: string; to?: string }) => data<LeadTag[]>(api.get('/all', { params })),
  forLead: (leadId: string) => data<LeadTag[]>(api.get(`/lead/${leadId}`)),
  reply: (id: string, text: string) => data<LeadTag>(api.post(`/${id}/reply`, { text })),
  done: (id: string, note?: string) => data<LeadTag>(api.post(`/${id}/done`, { note })),
};

/** Keep only the people whose "@Name" is still in the text (they may have deleted it after picking). */
export const mentionsInText = (text: string, picked: TagPerson[]): string[] =>
  Array.from(new Set(picked.filter(p => text.includes(`@${p.name}`)).map(p => p._id)));
