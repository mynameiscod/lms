import axios from 'axios';

/** Workflow Builder — server routes at /api/v1/workflows (server/src/routes/workflowRoutes.ts). */
const base = process.env.REACT_APP_API_URL || '/api/v1';
const api = axios.create({ baseURL: `${base}/workflows` });
api.interceptors.request.use(cfg => {
  const token = localStorage.getItem('token');
  const tenantId = localStorage.getItem('tenantId');
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  if (tenantId) cfg.headers['X-Tenant-Id'] = tenantId;
  return cfg;
});
const data = <T,>(p: Promise<any>): Promise<T> => p.then(r => r.data.data).catch(e => {
  const err: any = new Error(e?.response?.data?.message || e.message);
  err.problems = e?.response?.data?.problems;
  throw err;
});

export type TriggerType = 'lead_created' | 'stage_changed' | 'message_received' | 'demo_booked' | 'demo_outcome' | 'call_result' | 'manual';
export type StepType =
  | 'send_message' | 'send_template' | 'send_media' | 'ask_question' | 'ai_reply'
  | 'wait' | 'wait_until' | 'wait_office' | 'paths'
  | 'update_lead' | 'assign' | 'follow_up' | 'notify' | 'handoff' | 'webhook' | 'goto' | 'stop' | 'run_workflow';

export interface Condition { field: string; op: string; value?: any }
export interface Path { id: string; name: string; match: 'all' | 'any'; conditions: Condition[]; steps: Step[] }
export interface Step { id: string; type: StepType; config: Record<string, any>; paths?: Path[] }
export interface WfSettings {
  sendWindow: 'any' | 'office_hours'; allowReentry: boolean; cooldownMinutes: number;
  stopOnReply: boolean; runWhenHumanTakenOver: boolean; stopStageIds: string[]; stopSubStageIds?: string[];
}
export interface Problem { stepId?: string; message: string }
export interface Workflow {
  _id: string; name: string; description?: string; status: 'draft' | 'active' | 'paused';
  trigger: { type: TriggerType; config: Record<string, any> };
  steps: Step[]; settings: WfSettings;
  stats?: { started: number; completed: number; stopped: number; failed: number; lastRunAt?: string };
  liveRuns?: number; problems?: Problem[]; updatedAt?: string;
  /** Boxes and arrows (canvas). When it has nodes it is what runs and `steps` is empty. */
  graph?: WfGraph | null;
  /** From GET /:id: 'tree' = an older workflow, shown on the canvas via `canvas` (same step ids). */
  format?: 'graph' | 'tree';
  canvas?: WfGraph;
  /** Step number by id, as the server logs them (2A.1 for trees, 1, 2, 3… for graphs). */
  numbers?: Record<string, string>;
}

/* Boxes and arrows — server/src/services/workflow/graph.ts */
export interface GPath { id: string; name: string; match: 'all' | 'any'; conditions: Condition[]; next?: string | null }
export interface GNode {
  id: string; type: StepType; config: Record<string, any>;
  x?: number; y?: number;
  /** The normal output; for Paths = Else (no path matched); for a question = any other answer / no answer. */
  next?: string | null;
  paths?: GPath[];
  /** A question with buttons / a list: where each option goes. */
  optionNext?: Record<string, string | null>;
}
export interface WfGraph { start: string | null; nodes: GNode[] }

export interface WorkflowRow {
  _id: string; name: string; description?: string; status: Workflow['status']; trigger: Workflow['trigger'];
  stepCount: number; stats: NonNullable<Workflow['stats']>; liveRuns: number; updatedAt: string; activatedAt?: string;
}
export interface Options {
  stages: { _id: string; name: string; isActive: boolean }[];
  subStages?: { _id: string; name: string; stageId: string; isActive: boolean }[];
  sources: string[];
  templates: { _id: string; name: string; language: string; category: string; status: string; body: string; variables: number; hasUrlButton: boolean; headerFormat?: string; fileName?: string; hasDocument?: boolean }[];
  users: { _id: string; name: string; role: string }[];
  courses: string[];
}
export interface RunLog { at: string; stepId?: string; type?: string; ok: boolean; note: string }
export interface Run {
  _id: string; workflowId: string; workflowName: string;
  lead: { _id: string; name: string; phone: string } | null; phone?: string;
  status: 'running' | 'waiting' | 'completed' | 'stopped' | 'failed'; waitingFor?: 'time' | 'reply' | 'child' | null; resumeAt?: string | null;
  currentStep: { id: string; number: string; type: StepType } | null;
  answers: Record<string, string>; test: boolean; log: RunLog[]; endReason?: string; createdAt: string; endedAt?: string;
}
/** One run as the test panel follows it. */
export interface RunDetail {
  _id: string; status: Run['status']; waitingFor?: 'time' | 'reply' | 'child' | null; phase?: string | null; resumeAt?: string | null;
  currentStep: Run['currentStep']; answers: Record<string, string>; log: RunLog[]; endReason?: string;
}
/** A lead for the test-run picker. windowOpen = they messaged in the last 24 hours (free text can reach them). */
export interface TestLead { _id: string; name: string; phone: string; email?: string; windowOpen?: boolean }
export interface RunSummary { live: number; completed: number; stopped: number; failed: number; total: number }

export interface OfficeHours {
  timezone: string;
  days: Record<string, { open: boolean; start: string; end: string }>;
  holidays: { date: string; name?: string }[];
  /** Off = office hours not used: always open, no out-of-office replies. */
  enabled?: boolean;
  openNow?: boolean; nextOpening?: string;
}

/** The automatic messages from before the Workflow Builder. Switching off only flips their switch. */
export interface OldBots {
  qualification: boolean; welcomeSources: string[]; drip: boolean; dripStages: string[];
  sourceLabels: Record<string, string>;
}

export const workflowApi = {
  list: () => data<WorkflowRow[]>(api.get('/')),
  get: (id: string) => data<Workflow>(api.get(`/${id}`)),
  create: (w: Partial<Workflow>) => data<Workflow>(api.post('/', w)),
  save: (id: string, w: Partial<Workflow>) => data<Workflow>(api.put(`/${id}`, w)),
  setStatus: (id: string, status: Workflow['status']) => data<{ status: string }>(api.post(`/${id}/status`, { status })),
  duplicate: (id: string) => data<{ _id: string }>(api.post(`/${id}/duplicate`)),
  remove: (id: string) => data<void>(api.delete(`/${id}`)),
  test: (id: string, leadId: string, message?: string, fastWaits = true) => data<{ runId: string; status: string; log: RunLog[] }>(api.post(`/${id}/test`, { leadId, message, fastWaits })),
  run: (runId: string) => data<RunDetail>(api.get(`/runs/${runId}`)),
  options: () => data<Options>(api.get('/options')),
  runs: (q: { workflowId?: string; status?: string; limit?: number; days?: number } = {}) => data<Run[]>(api.get('/runs', { params: q })),
  runsSummary: (q: { workflowId?: string; days?: number } = {}) => data<RunSummary>(api.get('/runs/summary', { params: q })),
  stopRun: (runId: string) => data<void>(api.post(`/runs/${runId}/stop`)),
  continueRun: (runId: string) => data<void>(api.post(`/runs/${runId}/continue`)),
  settings: () => data<OfficeHours>(api.get('/settings')),
  saveSettings: (s: OfficeHours) => data<OfficeHours>(api.put('/settings', s)),
  oldBots: () => data<OldBots>(api.get('/old-bots')),
  setOldBots: (b: { qualification?: boolean; welcome?: false; drip?: boolean }) => data<OldBots>(api.put('/old-bots', b)),
  findLeads: (q: string) => data<TestLead[]>(api.get('/lookup/leads', { params: { q } })),
};
