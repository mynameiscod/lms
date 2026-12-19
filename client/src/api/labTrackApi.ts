const API = (process.env.REACT_APP_API_URL || '/api/v1') + '/lab-tracks';

const headers = () => {
  const token = localStorage.getItem('token');
  const tenantId = localStorage.getItem('tenantId');
  return {
    'Content-Type': 'application/json',
    ...(token && { Authorization: `Bearer ${token}` }),
    ...(tenantId && { 'X-Tenant-Id': tenantId }),
  } as Record<string, string>;
};

/** Surfaces the server's message — these endpoints return real refusals
 *  ("Cannot publish: 40 of 145 days filled") that the admin needs to read. */
async function call(path: string, init: RequestInit = {}) {
  const res = await fetch(`${API}${path}`, { headers: headers(), ...init });
  let body: any = null;
  try { body = await res.json(); } catch { /* empty */ }
  if (!res.ok || body?.success === false) throw new Error(body?.message || `Request failed (${res.status})`);
  return body?.data;
}

export type Lab = 'thinking' | 'communication';

export interface Track {
  _id: string; name: string; lab: Lab; description?: string;
  totalDays: number; daysPerWeek: number; status: 'draft' | 'published';
  filledDays?: number; isComplete?: boolean;
  /** Questions across all days (a day may hold several). */
  questions?: number;
}

export interface TrackItem {
  _id?: string; dayIndex: number; week?: number;
  /** Order inside the day (0, 1, 2…). */
  position?: number;
  contentId: string; concept?: string; optional?: boolean;
  /** Thinking tracks: 'question' = the shared Thinking Lab bank, 'problem' = an LMS problem. */
  contentKind?: 'question' | 'problem';
  content?: { _id: string; title: string; category?: string; difficulty?: string; challengeType?: string; type?: string; kind?: string } | null;
  missing?: boolean;
}

export const listTracks = (lab?: Lab): Promise<Track[]> =>
  call(`${lab ? `?lab=${lab}` : ''}`);

export const createTrack = (b: Partial<Track>): Promise<Track> =>
  call('', { method: 'POST', body: JSON.stringify(b) });

export const updateTrack = (id: string, b: Partial<Track>): Promise<Track> =>
  call(`/${id}`, { method: 'PUT', body: JSON.stringify(b) });

export const deleteTrack = (id: string): Promise<void> =>
  call(`/${id}`, { method: 'DELETE' });

export const getTrack = (id: string): Promise<{ track: Track; items: TrackItem[]; filledDays: number; maxPerDay?: number }> =>
  call(`/${id}`);

export interface LibraryFilters { type?: string; difficulty?: string; year?: string }
export const library = (lab: Lab, q = '', f: LibraryFilters = {}): Promise<any[]> => {
  const p = new URLSearchParams({ lab });
  if (q) p.set('q', q);
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  return call(`/library?${p.toString()}`);
};
/** "Fill the track for me": Thinking Lab from the shared bank (year, mix, ramp); Communication Lab from the institute's live challenges (mix by challenge type). */
export const autofill = (id: string, body: { year?: string; mix: Record<string, number>; ramp?: boolean; onlyEmpty: boolean; perDay?: number }):
  Promise<{ filled: number; filledDays: number; totalDays: number; byType?: Record<string, number>; byLevel?: Record<string, number>; short?: number; repeats?: number; poolSize?: number; message?: string }> =>
  call(`/${id}/autofill`, { method: 'POST', body: JSON.stringify(body) });

export const setItems = (id: string, items: { dayIndex: number; contentId: string | null; contentKind?: 'question' | 'problem' }[]) =>
  call(`/${id}/items`, { method: 'PUT', body: JSON.stringify({ items }) });

/** Replace one day's questions with this list, in this order (an empty list clears the day). */
export const setDay = (id: string, dayIndex: number, items: { contentId: string; contentKind?: 'question' | 'problem' }[]) =>
  call(`/${id}/items`, { method: 'PUT', body: JSON.stringify({ days: [{ dayIndex, items }] }) });

export const listAssignments = (batchId?: string): Promise<any[]> =>
  call(`/assignments/list${batchId ? `?batchId=${batchId}` : ''}`);

export const upsertAssignment = (b: any) =>
  call('/assignments', { method: 'POST', body: JSON.stringify(b) });

/** The same track and settings for many batches; the result says per batch what happened. */
export const bulkAssign = (b: any): Promise<{ results: { batchId: string; batchName: string; status: 'assigned' | 'replaced' | 'updated' | 'failed'; error?: string; currentDay?: number }[]; assigned: number; replaced: number; updated: number; failed: number }> =>
  call('/assignments/bulk', { method: 'POST', body: JSON.stringify(b) });

export const deleteAssignment = (id: string) =>
  call(`/assignments/${id}`, { method: 'DELETE' });

export const previewToday = (batchId: string, lab: Lab) =>
  call(`/assignments/preview?batchId=${batchId}&lab=${lab}`);

/** What the form WOULD give today once saved: its track, start date, days and window, nothing stored. */
export const previewDraft = (d: { trackId: string; startDate: string; workingDays: number[]; cadence: string; cadenceDays: number[]; startTime: string; endTime: string }) =>
  call(`/assignments/preview?${new URLSearchParams({
    trackId: d.trackId, startDate: d.startDate, workingDays: d.workingDays.join(','), cadence: d.cadence,
    cadenceDays: d.cadenceDays.join(','), startTime: d.startTime, endTime: d.endTime,
  }).toString()}`);

// ── Student tasks (2026-12-19): a lab question for one or more chosen students, on top of the batch's day ──
export type TaskState = 'done' | 'pending' | 'missed' | 'cancelled';
export interface StudentTask {
  _id: string; lab: Lab; contentId: string; title: string; date: string;
  startTime: string | null; endTime: string | null; note: string; status: 'active' | 'cancelled';
  emailed: boolean; createdByName: string; createdAt: string;
  students: number; done: number; pending: number; missed: number;
  window: 'upcoming' | 'open' | 'closed' | null;
}
export interface TaskStudent { _id: string; name: string; email: string; batchName: string; state: TaskState }
export interface PickStudent { _id: string; name: string; email: string; batchId: string; batchName: string }
export const listStudentTasks = (lab: Lab, when: 'upcoming' | 'past'): Promise<StudentTask[]> =>
  call(`/student-tasks?lab=${lab}&when=${when}`);
export const getStudentTask = (id: string): Promise<StudentTask & { studentsList: TaskStudent[] }> =>
  call(`/student-tasks/${id}`);
/** Returns the server's sentence ("Given to 3 students · 3 emailed."). */
export async function giveStudentTask(b: { lab: Lab; contentId: string; date: string; startTime?: string; endTime?: string; studentIds: string[]; note?: string; email?: boolean }): Promise<string> {
  const res = await fetch(`${API}/student-tasks`, { method: 'POST', headers: headers(), body: JSON.stringify(b) });
  const body = await res.json().catch(() => null);
  if (!res.ok || body?.success === false) throw new Error(body?.message || `Request failed (${res.status})`);
  return body?.message || 'Task given.';
}
export const cancelStudentTask = (id: string) => call(`/student-tasks/${id}`, { method: 'DELETE' });
export const removeTaskStudent = (id: string, studentId: string) => call(`/student-tasks/${id}/students/${studentId}`, { method: 'DELETE' });
export const pickStudents = (p: { q?: string; batchId?: string }): Promise<PickStudent[]> =>
  call(`/student-picker?${new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]).toString()}`);
export const pickerBatches = (): Promise<{ _id: string; name: string }[]> => call('/student-picker/batches');
