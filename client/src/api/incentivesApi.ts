import axios from 'axios';

/**
 * Sales incentives. Admin: /api/v1/incentives. The employee's own view: /api/v1/employee-portal/incentives.
 * Design: docs/design/sales-incentives.md.
 */
const API = '/api/v1';
const authHeader = () => {
  const token = localStorage.getItem('token');
  const tenantId = localStorage.getItem('tenantId');
  return { ...(token && { Authorization: `Bearer ${token}` }), ...(tenantId && { 'X-Tenant-Id': tenantId }) };
};
const h = () => ({ headers: authHeader() });
const d = (r: any) => r.data.data;
export const incErr = (e: any, fallback = 'Something went wrong') => e?.response?.data?.message || e?.message || fallback;

export const inr = (n: number) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
export const num = (n: number) => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-IN');
export const monthLabel = (m: string) => {
  if (!/^\d{4}-\d{2}$/.test(m || '')) return '';
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};
export const istMonthNow = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7);
export const shiftMonth = (m: string, by: number) => {
  const [y, mo] = m.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1 + by, 1));
  return dt.toISOString().slice(0, 7);
};
export const fmtDay = (s?: string | null) => (s ? new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export type CreditStatus = 'waiting_fee' | 'waiting_approval' | 'on_hold' | 'confirmed' | 'paid' | 'rejected' | 'reversed';
export const STATUS: Record<CreditStatus, { label: string; tone: string }> = {
  waiting_fee: { label: 'Waiting for fee', tone: 'grey' },
  waiting_approval: { label: 'Waiting for approval', tone: 'amber' },
  on_hold: { label: 'On hold', tone: 'blue' },
  confirmed: { label: 'Confirmed', tone: 'green' },
  paid: { label: 'Paid', tone: 'violet' },
  rejected: { label: 'Rejected', tone: 'red' },
  reversed: { label: 'Reversed', tone: 'red' },
};

export interface Level { name: string; icon?: string; min: number; amount: number }
export interface PlanVersion { effectiveMonth: string; levels: Level[]; perExtra?: number }
export interface ProgramSettings { minFeeMode: 'amount' | 'percent'; minFeeValue: number; holdDays: number; cutoffDay: number; autoFromLeads: boolean; leaderboard: boolean }
export interface Program {
  _id: string; name: string; status: 'draft' | 'active' | 'closed'; startDate: string; settings: ProgramSettings;
  terms: { version: number; text: string; updatedAt?: string }; lastSyncAt?: string; participants?: number;
}
export interface Plan { _id: string; name: string; basis: 'own' | 'team'; includeLeaderOwn: boolean; current: PlanVersion | null; upcoming: PlanVersion | null; participants: number }
export interface Team { _id: string; name: string; leaderEmployeeId: string | null; leaderName: string; members: { employeeId: string; name: string }[] }
export interface Person { _id: string; name: string; code: string; designation: string; department: string; status: string; hasLogin: boolean }
export interface Participant {
  _id: string; employeeId: string; name: string; code: string; designation: string; employeeStatus: string; hasLogin: boolean;
  planId: string; planName: string; basis: 'own' | 'team'; teamName: string; isLeader: boolean;
  startDate: string; status: 'active' | 'paused' | 'removed'; overrideReason?: string; termsOk: boolean; termsAcceptedAt: string | null;
}
export interface CreditTo { employeeId: string; share: number; name?: string }
export interface Credit {
  _id: string; source: 'lead' | 'manual'; leadId?: string | null; studentName: string; phone: string; courseName: string; enrolledAt?: string;
  courseFee: number; feeReceived: number; feeThreshold: number; feeReachedAt?: string; month: string;
  creditTo: CreditTo[]; status: CreditStatus; approvedAt?: string; approvedByName?: string; holdUntil?: string; confirmedAt?: string;
  reason?: string; note?: string; history: { action: string; byName?: string; at: string; note?: string }[]; updatedAt: string;
}
export interface OverviewRow {
  employeeId: string; name: string; planName: string; basis: 'own' | 'team'; teamName: string; status: string; termsOk: boolean;
  count: number; pending: number; levelName: string; next: string; amount: number; confirmedAmount: number; onHoldAmount: number;
}
export interface Overview {
  program: Program; month: string; rows: OverviewRow[];
  teams: { name: string; leaderName: string; members: number; count: number; pending: number }[];
  totals: { admissions: number; pendingThisMonth: number; payable: number; confirmed: number; waitingApproval: number; waitingFee: number; termsPending: number };
}
export interface LeadHit { _id: string; name: string; phone: string; course: string; enrolledAt?: string; counted: boolean }

export interface Progress {
  count: number; pending: number; level: Level | null; next: (Level & { need: number; gain: number }) | null;
  amount: number; confirmedAmount: number; onHoldAmount: number; pendingGain: number;
}
export interface MyProgram {
  programId: string; programName: string; programStatus: string; participantStatus: string;
  terms: { version: number; text: string }; accepted: boolean; acceptedAt: string | null;
  settings: { holdDays: number; cutoffDay: number; minFeeMode: string; minFeeValue: number };
  month?: string; daysLeft?: number; planName?: string; basis?: 'own' | 'team'; includeLeaderOwn?: boolean;
  levels?: Level[]; perExtra?: number; progress?: Progress;
  team?: { name: string; isLeader: boolean; leaderName: string; members: { name: string; count: number; pending: number }[] } | null;
  credits?: (Credit & { share: number })[];
  history?: { month: string; count: number; levelName: string; amount: number; confirmedAmount: number; paid: number; due: number; closed: boolean }[];
  statement?: MyStatement | null;
  leaderboard?: { name: string; count: number; me: boolean }[] | null;
}

export interface Adjustment { amount: number; reason: string; byName?: string; at: string }
export interface Payout { amount: number; paidOn: string; ref?: string; byName?: string; at?: string }
export interface StatementRow {
  _id: string; employeeId: string; name: string; code: string; month: string; planName: string; basis: 'own' | 'team';
  count: number; levelName: string; earned: number; confirmedAmount: number; onHoldAmount: number;
  adjustmentsTotal: number; adjustments: Adjustment[]; paid: number; payments: Payout[]; due: number; settled: boolean; note: string; termsOk: boolean;
}
export type PayoutView =
  | { month: string; closed: false; monthEnded: boolean; waitingApproval: number; canClose: boolean; preview: OverviewRow[] }
  | { month: string; closed: true; closedAt: string; closedByName: string; monthEnded: boolean; rows: StatementRow[]; canReopen: boolean;
      totals: { earned: number; confirmed: number; onHold: number; paid: number; due: number } };
export interface MyStatement {
  closed: true; count: number; levelName: string; earned: number; confirmedAmount: number; onHoldAmount: number;
  adjustments: { amount: number; reason: string; at: string }[]; payments: { amount: number; paidOn: string; ref?: string }[];
  adjustmentsTotal: number; paid: number; due: number; note: string;
}

const P = (id: string) => `${API}/incentives/programs/${id}`;

export const incentivesApi = {
  programs: (): Promise<Program[]> => axios.get(`${API}/incentives/programs`, h()).then(d),
  createProgram: (body: { name: string; startDate?: string; withExample?: boolean; settings?: Partial<ProgramSettings> }): Promise<Program> => axios.post(`${API}/incentives/programs`, body, h()).then(d),
  updateProgram: (id: string, body: any): Promise<Program> => axios.put(P(id), body, h()).then(d),
  overview: (id: string, month: string): Promise<Overview> => axios.get(`${P(id)}/overview`, { ...h(), params: { month } }).then(d),
  sync: (id: string): Promise<{ created: number; moved: number }> => axios.post(`${P(id)}/sync`, {}, h()).then(d),
  people: (): Promise<Person[]> => axios.get(`${API}/incentives/people`, h()).then(d),

  plans: (id: string): Promise<Plan[]> => axios.get(`${P(id)}/plans`, h()).then(d),
  createPlan: (id: string, body: any) => axios.post(`${P(id)}/plans`, body, h()).then(d),
  savePlan: (id: string, planId: string, body: any) => axios.put(`${P(id)}/plans/${planId}`, body, h()).then(d),
  deletePlan: (id: string, planId: string) => axios.delete(`${P(id)}/plans/${planId}`, h()).then(d),

  teams: (id: string): Promise<Team[]> => axios.get(`${P(id)}/teams`, h()).then(d),
  saveTeam: (id: string, teamId: string | null, body: any) => (teamId ? axios.put(`${P(id)}/teams/${teamId}`, body, h()) : axios.post(`${P(id)}/teams`, body, h())).then(d),
  deleteTeam: (id: string, teamId: string) => axios.delete(`${P(id)}/teams/${teamId}`, h()).then(d),

  participants: (id: string): Promise<Participant[]> => axios.get(`${P(id)}/participants`, h()).then(d),
  eligibility: (id: string, employeeId: string): Promise<{ name: string; blockers: string[]; warnings: string[] }> => axios.get(`${P(id)}/eligibility/${employeeId}`, h()).then(d),
  addParticipant: (id: string, body: any) => axios.post(`${P(id)}/participants`, body, h()).then(d),
  updateParticipant: (id: string, pid: string, body: any) => axios.put(`${P(id)}/participants/${pid}`, body, h()).then(d),

  credits: (id: string, params: any): Promise<{ credits: Credit[]; counts: Record<string, number> }> => axios.get(`${P(id)}/credits`, { ...h(), params }).then(d),
  leadSearch: (id: string, q: string): Promise<LeadHit[]> => axios.get(`${P(id)}/lead-search`, { ...h(), params: { q } }).then(d),
  addCredit: (id: string, body: any) => axios.post(`${P(id)}/credits`, body, h()).then(d),
  approve: (id: string, cid: string, body: any = {}) => axios.post(`${P(id)}/credits/${cid}/approve`, body, h()).then(d),
  approveMany: (id: string, ids: string[]): Promise<{ approved: number; failed: { id: string; message: string }[] }> => axios.post(`${P(id)}/credits/approve-many`, { ids }, h()).then(d),
  reject: (id: string, cid: string, reason: string) => axios.post(`${P(id)}/credits/${cid}/reject`, { reason }, h()).then(d),
  reopen: (id: string, cid: string) => axios.post(`${P(id)}/credits/${cid}/reopen`, {}, h()).then(d),
  setCreditTo: (id: string, cid: string, creditTo: CreditTo[], note?: string) => axios.put(`${P(id)}/credits/${cid}/credit-to`, { creditTo, note }, h()).then(d),

  payouts: (id: string, month: string): Promise<PayoutView> => axios.get(`${P(id)}/payouts`, { ...h(), params: { month } }).then(d),
  closeMonth: (id: string, month: string): Promise<{ closed: boolean; statements: number }> => axios.post(`${P(id)}/payouts/close`, { month }, h()).then(d),
  reopenMonth: (id: string, month: string) => axios.post(`${P(id)}/payouts/reopen`, { month }, h()).then(d),
  pay: (id: string, ids: string[], body: { amount?: number | ''; paidOn?: string; ref?: string }): Promise<{ paid: number; total: number; skipped: { id: string; reason: string }[] }> =>
    axios.post(`${P(id)}/payouts/pay`, { ids, ...body }, h()).then(d),
  adjust: (id: string, sid: string, amount: number, reason: string) => axios.post(`${P(id)}/statements/${sid}/adjust`, { amount, reason }, h()).then(d),
  undoPayment: (id: string, sid: string) => axios.post(`${P(id)}/statements/${sid}/undo-payment`, {}, h()).then(d),
  exportCsv: async (id: string, month: string) => {
    const r = await axios.get(`${P(id)}/payouts/export`, { ...h(), params: { month }, responseType: 'blob' });
    const url = URL.createObjectURL(r.data);
    const a = document.createElement('a');
    a.href = url; a.download = `incentives-${month}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  mine: (month?: string): Promise<{ programs: MyProgram[]; month: string }> => axios.get(`${API}/employee-portal/incentives`, { ...h(), params: { month } }).then(d),
  accept: (programId: string, version: number) => axios.post(`${API}/employee-portal/incentives/${programId}/accept`, { version }, h()).then(d),
};
