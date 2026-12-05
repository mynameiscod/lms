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
  | 'update_lead' | 'assign' | 'follow_up' | 'notify' | 'handoff' | 'webhook' | 'goto' | 'stop' | 'run_workflow'
  | 'welcome_check' | 'wait_reply' | 'admission_bot';

export interface Condition { field: string; op: string; value?: any }
export interface Path { id: string; name: string; match: 'all' | 'any'; conditions: Condition[]; steps: Step[] }
export interface Step { id: string; type: StepType; config: Record<string, any>; paths?: Path[] }
export interface WfSettings {
  sendWindow: 'any' | 'office_hours'; allowReentry: boolean; cooldownMinutes: number;
  stopOnReply: boolean; runWhenHumanTakenOver: boolean; stopStageIds: string[]; stopSubStageIds?: string[];
  /** At most this many automatic WhatsApp messages per person from this workflow (0 = no limit). */
  maxMessages?: number;
}
export interface Problem { stepId?: string; message: string }
export interface Workflow {
  _id: string; name: string; description?: string; status: 'draft' | 'active' | 'paused';
  trigger: { type: TriggerType; config: Record<string, any> };
  steps: Step[]; settings: WfSettings;
  stats?: { started: number; completed: number; stopped: number; failed: number; lastRunAt?: string };
  liveRuns?: number; problems?: Problem[]; updatedAt?: string;
  /**
   * From GET /:id when the workflow was made on the retired canvas: it is shown as steps (same ids);
   * saving keeps it that way. `dropped` = boxes nothing led to, left out.
   */
  converted?: { dropped: { id: string; type: string }[]; added: { gotos: number; answerPaths: number; stops: number } };
}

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
  /** Website Content → Courses with their brochure link (for "Send file / brochure"). */
  brochures?: { key: string; name: string; published: boolean; url: string }[];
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

/** Conversation control — server/src/services/workflow/control.ts. */
export interface ControlSettings { enabled: boolean; paused: boolean; maxPerEnquiry: number; enquiryResetDays: number }
export type OwnerState = 'OPTED_OUT' | 'HUMAN_COUNSELLOR' | 'BOT_PAUSED' | 'BOT_STOPPED' | 'WORKFLOW' | 'FREE';
export interface Conversation {
  phone: string; name: string; leadId: string | null; owner: OwnerState; workflowName: string;
  sent: number; limit: number; stoppedReason: string; lastMessageAt?: string; lastPreview: string;
}

/** The rule-based admission bot — server/src/services/workflow/admissionBot*.ts. */
export interface BotSettings {
  cutoffYear: number; maxQuestions: number; maxFaq: number;
  collect: Record<string, boolean>;
  menu: Record<string, string>;
  messages: Record<string, string>;
  intents: { key: string; label: string; keywords: string[]; response: string; answers: boolean }[];
  courses: { key: string; name: string; fee?: string; duration?: string; enabled: boolean; keywords: string[]; builtIn: string[] }[];
  hrUserIds: string[];
  defaults: { messages: Record<string, string>; intents: { key: string; keywords: string[]; response: string }[] };
}
export interface BotTryTurn { text: string; messages: { kind: string; text: string; options?: string[] }[]; outcome: string; reason: string; intents: string[]; learned: Record<string, any> }
export interface HrEnquiryRow { _id: string; phone: string; name: string; message: string; status: 'new' | 'contacted' | 'closed'; note: string; createdAt: string; updatedAt: string }

/** Workflows → Costs & usage — server/src/services/workflow/costReport.ts. */
export interface CostRates { marketing: number; utility: number; authentication: number; service: number }
export interface CostReport {
  days: number; rates: CostRates;
  whatsapp: {
    total: number; messages: number; estimated: number; conversations: number; perLead: number | null; perConversation: number | null;
    byCategory: { category: keyof CostRates; rate: number; messages: number; billable: number; estimated: number; cost: number }[];
    bySender: { sender: string; messages: number; cost: number }[];
    automation: { messages: number; cost: number; perEnquiry: number | null };
  };
  infrastructure: { note: string };
  enquiries: { whatsapp: number; botConversations: number; newLeads: number; hr: number };
  handover: { total: number; reasons: { reason: string; n: number }[] };
  welcome: { started: number; completed: number; stopped: number; waiting: number; templates: number; brochures: number };
  followUps: { total: number; completed: number; open: number; overdue: number; missed: number; cancelled: number };
  courses: { bot: { course: string; n: number }[]; leads: { course: string; n: number }[] };
  conversions: { enrolled: number; rate: number | null; costPerEnrolment: number | null };
}

export const workflowApi = {
  costs: (days: number) => data<CostReport>(api.get('/costs', { params: { days } })),
  saveCostRates: (r: CostRates) => data<CostRates>(api.put('/costs/rates', r)),
  botSettings: () => data<BotSettings>(api.get('/admission-bot')),
  saveBotSettings: (s: Partial<BotSettings>) => data<BotSettings>(api.put('/admission-bot', s)),
  tryBot: (messages: string[]) => data<BotTryTurn[]>(api.post('/admission-bot/try', { messages })),
  hrEnquiries: (status?: string) => data<HrEnquiryRow[]>(api.get('/hr-enquiries', { params: { status } })),
  updateHrEnquiry: (id: string, patch: { status?: string; note?: string }) => data<void>(api.patch(`/hr-enquiries/${id}`, patch)),
  control: () => data<ControlSettings>(api.get('/control')),
  saveControl: (c: Partial<ControlSettings>) => data<ControlSettings>(api.put('/control', c)),
  conversations: () => data<Conversation[]>(api.get('/conversations')),
  handOver: (phone: string) => data<{ stopped: string[] }>(api.post(`/conversations/${encodeURIComponent(phone)}/handover`)),
  resumeChat: (phone: string) => data<void>(api.post(`/conversations/${encodeURIComponent(phone)}/resume`)),
  list: () => data<WorkflowRow[]>(api.get('/')),
  get: (id: string) => data<Workflow>(api.get(`/${id}`)),
  create: (w: Partial<Workflow>) => data<Workflow>(api.post('/', w)),
  save: (id: string, w: Partial<Workflow>) => data<Workflow>(api.put(`/${id}`, w)),
  setStatus: (id: string, status: Workflow['status']) => data<{ status: string }>(api.post(`/${id}/status`, { status })),
  duplicate: (id: string) => data<{ _id: string }>(api.post(`/${id}/duplicate`)),
  remove: (id: string) => data<void>(api.delete(`/${id}`)),
  runAgain: (id: string, leadId: string) => data<{ runId: string; status: string }>(api.post(`/${id}/run-again`, { leadId })),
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
