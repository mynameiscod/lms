/** /topic-library — server: controllers/topicLibraryController.ts, services/topicLibraryService.ts. */
const base = () => process.env.REACT_APP_API_URL || '/api/v1';
const headers = () => {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  const t = localStorage.getItem('token'); if (t) h.Authorization = `Bearer ${t}`;
  const x = localStorage.getItem('tenantId'); if (x) h['X-Tenant-Id'] = x;
  return h;
};
export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
async function call<T = any>(method: string, path: string, body?: any): Promise<T> {
  const r = await fetch(`${base()}/topic-library${path}`, { method, headers: headers(), body: body ? JSON.stringify(body) : undefined });
  const b = await r.json().catch(() => ({}));
  if (!r.ok || b.success === false) throw new ApiError(r.status, b.message || 'Something went wrong');
  return b.data as T;
}

export type LibraryKind = 'quiz' | 'assignment';
export interface MyCopy { id: string; title: string; version: number; updateAvailable: boolean }
export interface TopicRow {
  _id: string; code: string; title: string; description: string; order: number; status: 'draft' | 'published';
  quiz: { id: string; title: string; questions: number; marks: number; minutes: number; version: number } | null;
  assignment: { id: string; title: string; type: string; difficulty: string; points: number; tech?: string; testCases: number; version: number } | null;
  myQuiz: MyCopy | null;
  myAssignment: MyCopy | null;
}
export interface ModuleRow { _id: string; code: string; title: string; description: string; order: number; topics: TopicRow[] }
export interface TrackRow {
  _id: string; code: string; title: string; description: string; icon: string; audience: 'lms' | 'careerpilot' | 'all';
  status: 'draft' | 'published'; order: number;
  counts: { modules: number; topics: number; quizzes: number; assignments: number };
  modules: ModuleRow[];
}
export interface Tree { canManage: boolean; tracks: TrackRow[] }
export interface SourceOption { id: string; title: string; detail: string; fromLibrary: boolean }

export const topicLibraryApi = {
  tree: () => call<Tree>('GET', '/tree'),
  preview: (topicId: string, kind: LibraryKind) => call<any>('GET', `/topics/${topicId}/preview?kind=${kind}`),
  use: (topicId: string, kind: LibraryKind, fresh = false) => call<{ id: string; title: string; created: boolean }>('POST', `/topics/${topicId}/use`, { kind, fresh }),
  pull: (kind: LibraryKind, copyId: string) => call<{ id: string; version: number }>('POST', `/copies/${kind}/${copyId}/pull`),
  // super admin
  createNode: (body: any) => call<any>('POST', '/nodes', body),
  updateNode: (id: string, body: any) => call<any>('PUT', `/nodes/${id}`, body),
  moveNode: (id: string, direction: 'up' | 'down') => call<any>('POST', `/nodes/${id}/move`, { direction }),
  deleteNode: (id: string) => call<any>('DELETE', `/nodes/${id}`),
  attach: (topicId: string, kind: LibraryKind, sourceId: string) => call<{ id: string; version: number }>('POST', `/topics/${topicId}/attach`, { kind, sourceId }),
  detach: (topicId: string, kind: LibraryKind) => call<any>('DELETE', `/topics/${topicId}/attach/${kind}`),
  sourceOptions: (kind: LibraryKind, q: string) => call<SourceOption[]>('GET', `/source-options?kind=${kind}&q=${encodeURIComponent(q)}`),
  getAccess: (tenantId: string) => call<any>('GET', `/access/${tenantId}`),
  saveAccess: (tenantId: string, body: { mode: string; trackIds?: string[] }) => call<any>('PUT', `/access/${tenantId}`, body),
};
