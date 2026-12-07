import Employee from '../models/Employee';
import Lead from '../models/Lead';
import Fee from '../models/Fee';
import Batch from '../models/Batch';
import User from '../models/User';
import { IncentiveProgram, IncentivePlan, IncentiveTeam, IncentiveParticipant, IncentiveCredit, IncentiveMonthClose } from '../models/Incentive';
import { notifyEmployees, rupees, monthName } from './incentiveNotify';
import { EmployeeError, oid, validId, istDate, istMonth, validDay } from './employeeService';
import {
  versionFor, progressFor, feeReached, thresholdFor, cleanLevels, nextMonth, Counts, PlanVersion, Payment,
} from '../utils/incentiveCalc';

/**
 * Sales incentive programs. Design and decisions: docs/design/sales-incentives.md.
 *
 * An admission counts when the lead is Enrolled, the minimum fee is received and an approver approves
 * it. It then waits out the hold (a refund in that time reverses it) and is confirmed. Credit goes to
 * the lead's owner; approvers can move or split it, and add admissions that never had a lead.
 * The money for a month is the amount of the highest level reached — levels are never added together.
 */

export interface Actor { userId: string; name: string }

const OPEN = ['waiting_fee', 'waiting_approval', 'on_hold'];
const COUNTED = ['on_hold', 'confirmed', 'paid'];
const DONE = ['confirmed', 'paid'];
const fullName = (e: any) => [e?.firstName, e?.lastName].filter(Boolean).join(' ');
const err = (m: string, s = 400) => new EmployeeError(m, s);
const DAY = 86_400_000;

function need<T>(doc: T | null, what: string): T {
  if (!doc) throw err(`${what} not found.`, 404);
  return doc;
}
const idOk = (id: any, what: string) => { if (!validId(id)) throw err(`${what} not found.`, 404); return oid(id); };

// ── Programs ─────────────────────────────────────────────────────────────────

export const EXAMPLE_PLANS = [
  {
    name: 'Sales Executive', basis: 'own' as const, includeLeaderOwn: false,
    levels: [
      { icon: '⏳', name: 'Rising Star', min: 3, amount: 500 }, { icon: '🥉', name: 'Bronze', min: 5, amount: 2000 },
      { icon: '🥈', name: 'Silver', min: 8, amount: 5000 }, { icon: '🥇', name: 'Gold', min: 10, amount: 8000 },
      { icon: '💎', name: 'Diamond', min: 15, amount: 15000 }, { icon: '🏆', name: 'Platinum', min: 20, amount: 25000 },
      { icon: '👑', name: 'Elite Champion', min: 25, amount: 37500 }, { icon: '🔥', name: 'Sales Legend', min: 30, amount: 50000 },
      { icon: '🚀', name: 'Super Champion', min: 40, amount: 85000 },
    ],
  },
  {
    name: 'Team Leader', basis: 'team' as const, includeLeaderOwn: false,
    levels: [
      { icon: '⏳', name: 'Rising Leader', min: 6, amount: 500 }, { icon: '🥉', name: 'Bronze Leader', min: 10, amount: 1500 },
      { icon: '🥈', name: 'Silver Leader', min: 16, amount: 3000 }, { icon: '🥇', name: 'Gold Leader', min: 20, amount: 5000 },
      { icon: '💎', name: 'Diamond Leader', min: 30, amount: 10000 }, { icon: '🏆', name: 'Platinum Leader', min: 40, amount: 18000 },
      { icon: '👑', name: 'Elite Leader', min: 50, amount: 28000 }, { icon: '🔥', name: 'Master Leader', min: 60, amount: 43000 },
      { icon: '🚀', name: 'Super Leader', min: 80, amount: 68000 },
    ],
  },
];

export function defaultTerms(s: { minFeeMode: string; minFeeValue: number; holdDays: number; cutoffDay: number }): string {
  const fee = s.minFeeMode === 'percent' ? `${s.minFeeValue}% of the course fee` : `₹${Number(s.minFeeValue).toLocaleString('en-IN')}`;
  return [
    '1. Eligibility. Only employees added to the program by management are eligible. Taking part is at management\'s discretion and can be paused or ended at any time.',
    `2. What counts. An admission counts only when the student is enrolled in an eligible course, at least ${fee} has been received by the institute, and management has approved it. Management's decision on whether an admission counts is final.`,
    '3. Credit. Credit normally goes to the counsellor who owns the lead in the CRM when the student enrolls. Where more than one person worked on an admission, management may split or move the credit. Disputes must be raised within 7 days of the month closing.',
    `4. Month. An admission belongs to the month in which the minimum fee was received. Approvals for a month close on day ${s.cutoffDay} of the following month.`,
    `5. Hold and refunds. Each incentive is held for ${s.holdDays} days after approval. If the student receives a refund, cancels or drops out in that time, the admission is removed and the month is recalculated, which may lower the level reached.`,
    '6. Calculation. Incentive is paid on the highest level reached in the month, as per the plan in force for that month. Levels are not added together.',
    '7. Payment. Confirmed incentives are paid with the following month\'s salary, after applicable taxes (TDS). Incentive is not part of fixed salary or CTC.',
    '8. Leaving. An employee who resigns or is terminated receives incentives confirmed before the last working day. Admissions still on hold on that day are forfeited.',
    '9. Misconduct. Fake admissions, fee manipulation, misleading students, or taking another counsellor\'s leads will result in loss of incentives and disciplinary action.',
    '10. Changes. Management may change these terms or the plan with notice. Changes apply from the next month and must be accepted again.',
  ].join('\n\n');
}

function cleanSettings(input: any, base: any = {}) {
  const s = { ...base };
  if (input?.minFeeMode !== undefined) s.minFeeMode = input.minFeeMode === 'percent' ? 'percent' : 'amount';
  if (input?.minFeeValue !== undefined) {
    const v = Number(input.minFeeValue);
    if (!Number.isFinite(v) || v <= 0) throw err('Enter the minimum fee.');
    if ((s.minFeeMode || 'amount') === 'percent' && v > 100) throw err('A percentage cannot be more than 100.');
    s.minFeeValue = v;
  }
  if (input?.holdDays !== undefined) {
    const v = Math.round(Number(input.holdDays));
    if (!Number.isFinite(v) || v < 0 || v > 365) throw err('Hold days must be between 0 and 365.');
    s.holdDays = v;
  }
  if (input?.cutoffDay !== undefined) {
    const v = Math.round(Number(input.cutoffDay));
    if (!Number.isFinite(v) || v < 1 || v > 28) throw err('The cut-off day must be between 1 and 28.');
    s.cutoffDay = v;
  }
  if (input?.autoFromLeads !== undefined) s.autoFromLeads = !!input.autoFromLeads;
  if (input?.leaderboard !== undefined) s.leaderboard = !!input.leaderboard;
  return s;
}

export async function listPrograms(tenantId: string) {
  const rows: any[] = await IncentiveProgram.find({ tenantId: oid(tenantId) }).sort({ createdAt: -1 }).lean();
  const counts: any[] = await IncentiveParticipant.aggregate([
    { $match: { tenantId: oid(tenantId), status: { $ne: 'removed' } } }, { $group: { _id: '$programId', n: { $sum: 1 } } },
  ]);
  const by = new Map(counts.map((c) => [String(c._id), c.n]));
  return rows.map((p) => ({ ...p, participants: by.get(String(p._id)) || 0 }));
}

export async function getProgram(tenantId: string, id: string) {
  return need(await IncentiveProgram.findOne({ _id: idOk(id, 'Program'), tenantId: oid(tenantId) }).lean(), 'Program') as any;
}

export async function createProgram(tenantId: string, actor: Actor, body: any) {
  const name = String(body?.name || '').trim();
  if (!name) throw err('Give the program a name.');
  const startDate = validDay(body?.startDate) ? body.startDate : istDate();
  const settings = cleanSettings(body?.settings || {}, { minFeeMode: 'amount', minFeeValue: 10000, holdDays: 30, cutoffDay: 5, autoFromLeads: true, leaderboard: false });
  const p = await IncentiveProgram.create({
    tenantId: oid(tenantId), name: name.slice(0, 120), status: 'draft', startDate, settings,
    terms: { version: 1, text: defaultTerms(settings as any), updatedAt: new Date() },
    createdBy: validId(actor.userId) ? oid(actor.userId) : undefined,
  });
  if (body?.withExample !== false) {
    const month = startDate.slice(0, 7);
    for (const ex of EXAMPLE_PLANS) {
      await IncentivePlan.create({
        tenantId: oid(tenantId), programId: p._id, name: ex.name, basis: ex.basis, includeLeaderOwn: ex.includeLeaderOwn,
        versions: [{ effectiveMonth: month, levels: ex.levels, perExtra: 0, savedBy: actor.name }],
      });
    }
  }
  return p.toObject();
}

export async function updateProgram(tenantId: string, id: string, body: any) {
  const p: any = await IncentiveProgram.findOne({ _id: idOk(id, 'Program'), tenantId: oid(tenantId) });
  need(p, 'Program');
  if (body?.name !== undefined) { const n = String(body.name).trim(); if (!n) throw err('Give the program a name.'); p.name = n.slice(0, 120); }
  if (body?.startDate !== undefined) { if (!validDay(body.startDate)) throw err('Choose a start date.'); p.startDate = body.startDate; }
  if (body?.settings) p.settings = cleanSettings(body.settings, p.settings?.toObject?.() || p.settings || {});
  if (body?.terms?.text !== undefined) {
    const text = String(body.terms.text).trim().slice(0, 20000);
    if (!text) throw err('The terms cannot be empty.');
    if (text !== (p.terms?.text || '')) {
      // A real change to the wording: everyone accepts it again.
      p.terms = { version: Number(p.terms?.version || 0) + 1, text, updatedAt: new Date() };
    }
  }
  if (body?.status !== undefined) {
    if (!['draft', 'active', 'closed'].includes(body.status)) throw err('Unknown status.');
    if (body.status === 'active') {
      const plans = await IncentivePlan.countDocuments({ programId: p._id, 'versions.0': { $exists: true } });
      if (!plans) throw err('Add at least one plan with levels before switching the program on.');
    }
    p.status = body.status;
  }
  await p.save();
  if (p.status === 'active') syncProgram(String(p._id)).catch((e) => console.error('[incentives] sync after save', e?.message));
  return p.toObject();
}

// ── Plans ────────────────────────────────────────────────────────────────────

export async function listPlans(tenantId: string, programId: string) {
  const month = istMonth();
  const rows: any[] = await IncentivePlan.find({ tenantId: oid(tenantId), programId: idOk(programId, 'Program') }).sort({ createdAt: 1 }).lean();
  const used: any[] = await IncentiveParticipant.aggregate([
    { $match: { programId: oid(programId), status: { $ne: 'removed' } } }, { $group: { _id: '$planId', n: { $sum: 1 } } },
  ]);
  const by = new Map(used.map((u) => [String(u._id), u.n]));
  return rows.map((p) => {
    const current = versionFor(p.versions, month);
    const upcoming = (p.versions || []).filter((v: any) => v.effectiveMonth > month).sort((a: any, b: any) => a.effectiveMonth.localeCompare(b.effectiveMonth)).pop() || null;
    return { _id: p._id, name: p.name, basis: p.basis, includeLeaderOwn: p.includeLeaderOwn, current, upcoming, participants: by.get(String(p._id)) || 0 };
  });
}

/**
 * Creates a plan, or saves a new table for one. applyFrom 'next' (the default once the program is
 * running) starts the table next month; 'this' replaces this month's table too.
 */
export async function savePlan(tenantId: string, actor: Actor, programId: string, planId: string | null, body: any) {
  const program = await getProgram(tenantId, programId);
  let levels;
  try { levels = cleanLevels(body?.levels); } catch (e: any) { throw err(e.message); }
  const perExtra = Math.max(0, Math.round(Number(body?.perExtra || 0)) || 0);
  const name = String(body?.name || '').trim().slice(0, 80);
  const basis = body?.basis === 'team' ? 'team' : 'own';
  const now = istMonth();
  const startMonth = String(program.startDate).slice(0, 7);
  if (!planId) {
    if (!name) throw err('Give the plan a name.');
    const p = await IncentivePlan.create({
      tenantId: oid(tenantId), programId: oid(programId), name, basis, includeLeaderOwn: !!body?.includeLeaderOwn,
      versions: [{ effectiveMonth: startMonth < now ? now : startMonth, levels, perExtra, savedBy: actor.name }],
    });
    return p.toObject();
  }
  const p: any = need(await IncentivePlan.findOne({ _id: idOk(planId, 'Plan'), programId: oid(programId), tenantId: oid(tenantId) }), 'Plan');
  if (name) p.name = name;
  if (body?.includeLeaderOwn !== undefined) p.includeLeaderOwn = !!body.includeLeaderOwn;
  // The basis decides how everyone on the plan is counted; it is fixed once people are on it.
  if (body?.basis && body.basis !== p.basis) {
    const users = await IncentiveParticipant.countDocuments({ planId: p._id, status: { $ne: 'removed' } });
    if (users) throw err('People are on this plan, so it cannot switch between own and team admissions. Make a new plan instead.');
    p.basis = basis;
  }
  const applyFrom = program.status === 'draft' ? 'this' : body?.applyFrom === 'this' ? 'this' : 'next';
  const eff = applyFrom === 'this' ? (startMonth > now ? startMonth : now) : nextMonth(now);
  p.versions = [...(p.versions || []).filter((v: any) => v.effectiveMonth < eff), { effectiveMonth: eff, levels, perExtra, savedAt: new Date(), savedBy: actor.name }];
  await p.save();
  return p.toObject();
}

export async function deletePlan(tenantId: string, programId: string, planId: string) {
  const users = await IncentiveParticipant.countDocuments({ planId: idOk(planId, 'Plan'), status: { $ne: 'removed' } });
  if (users) throw err('Move the people on this plan to another plan first.');
  await IncentivePlan.deleteOne({ _id: oid(planId), programId: idOk(programId, 'Program'), tenantId: oid(tenantId) });
  return { deleted: true };
}

// ── People, eligibility and participants ─────────────────────────────────────

export async function people(tenantId: string) {
  const rows: any[] = await Employee.find({ tenantId: oid(tenantId), status: { $ne: 'exited' } })
    .select('firstName lastName employeeCode designation department status userId').sort({ firstName: 1 }).lean();
  return rows.map((e) => ({ _id: e._id, name: fullName(e), code: e.employeeCode, designation: e.designation || '', department: e.department || '', status: e.status, hasLogin: !!e.userId }));
}

/** What stands in the way of adding someone. Blockers cannot be overridden; warnings can, with a reason. */
export async function eligibility(tenantId: string, programId: string, employeeId: string) {
  const e: any = need(await Employee.findOne({ _id: idOk(employeeId, 'Employee'), tenantId: oid(tenantId) }).lean(), 'Employee');
  const blockers: string[] = [];
  const warnings: string[] = [];
  if (e.status === 'exited') blockers.push('This person has left the company.');
  if (e.status === 'on_notice') warnings.push('This person is serving notice.');
  if (e.status === 'on_leave') warnings.push('This person is on long leave.');
  if (!e.userId) warnings.push('This person has no portal login, so they cannot see their earnings or accept the terms. Create a login from their employee profile.');
  const other: any[] = await IncentiveParticipant.find({ tenantId: oid(tenantId), employeeId: e._id, status: 'active', programId: { $ne: oid(programId) } }).select('programId').lean();
  if (other.length) {
    const progs: any[] = await IncentiveProgram.find({ _id: { $in: other.map((o) => o.programId) }, status: 'active' }).select('name').lean();
    if (progs.length) warnings.push(`Already in another running program: ${progs.map((p) => p.name).join(', ')}. One admission could be credited in both.`);
  }
  return { name: fullName(e), blockers, warnings };
}

export async function listParticipants(tenantId: string, programId: string) {
  const program = await getProgram(tenantId, programId);
  const rows: any[] = await IncentiveParticipant.find({ tenantId: oid(tenantId), programId: oid(programId), status: { $ne: 'removed' } }).lean();
  const emps: any[] = await Employee.find({ _id: { $in: rows.map((r) => r.employeeId) } }).select('firstName lastName employeeCode designation status userId').lean();
  const plans: any[] = await IncentivePlan.find({ programId: oid(programId) }).select('name basis').lean();
  const teams: any[] = await IncentiveTeam.find({ programId: oid(programId) }).lean();
  const eBy = new Map(emps.map((e) => [String(e._id), e]));
  const pBy = new Map(plans.map((p) => [String(p._id), p]));
  return rows.map((r) => {
    const e = eBy.get(String(r.employeeId)) || {};
    const id = String(r.employeeId);
    const team = teams.find((t) => String(t.leaderEmployeeId) === id || (t.memberEmployeeIds || []).some((m: any) => String(m) === id));
    const plan = pBy.get(String(r.planId));
    return {
      _id: r._id, employeeId: r.employeeId, name: fullName(e), code: e.employeeCode, designation: e.designation || '', employeeStatus: e.status, hasLogin: !!e.userId,
      planId: r.planId, planName: plan?.name || '—', basis: plan?.basis || 'own',
      teamName: team?.name || '', isLeader: !!team && String(team.leaderEmployeeId) === id,
      startDate: r.startDate, status: r.status, overrideReason: r.overrideReason,
      termsOk: r.termsAccepted?.version === program.terms?.version, termsAcceptedAt: r.termsAccepted?.at || null,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export async function addParticipant(tenantId: string, actor: Actor, programId: string, body: any) {
  const program = await getProgram(tenantId, programId);
  const plan: any = need(await IncentivePlan.findOne({ _id: idOk(body?.planId, 'Plan'), programId: oid(programId) }).lean(), 'Plan');
  const check = await eligibility(tenantId, programId, body?.employeeId);
  if (check.blockers.length) throw err(check.blockers.join(' '));
  const reason = String(body?.overrideReason || '').trim().slice(0, 300);
  if (check.warnings.length && !reason) throw err(`Give a reason to add this person anyway: ${check.warnings.join(' ')}`);
  const startDate = validDay(body?.startDate) ? body.startDate : (istDate() > program.startDate ? istDate() : program.startDate);
  const existing: any = await IncentiveParticipant.findOne({ programId: oid(programId), employeeId: oid(body.employeeId) });
  if (existing && existing.status !== 'removed') throw err(`${check.name} is already in this program.`);
  if (existing) {
    Object.assign(existing, { planId: plan._id, startDate, status: 'active', overrideReason: reason });
    await existing.save();
    return existing.toObject();
  }
  const p = await IncentiveParticipant.create({
    tenantId: oid(tenantId), programId: oid(programId), employeeId: oid(body.employeeId), planId: plan._id, startDate,
    status: 'active', overrideReason: reason, addedBy: validId(actor.userId) ? oid(actor.userId) : undefined,
  });
  return p.toObject();
}

export async function updateParticipant(tenantId: string, programId: string, participantId: string, body: any) {
  const p: any = need(await IncentiveParticipant.findOne({ _id: idOk(participantId, 'Person'), programId: idOk(programId, 'Program'), tenantId: oid(tenantId) }), 'Person');
  if (body?.planId !== undefined) {
    need(await IncentivePlan.findOne({ _id: idOk(body.planId, 'Plan'), programId: oid(programId) }).select('_id').lean(), 'Plan');
    p.planId = oid(body.planId);
  }
  if (body?.status !== undefined) {
    if (!['active', 'paused', 'removed'].includes(body.status)) throw err('Unknown status.');
    p.status = body.status;
    if (body.status === 'removed') {
      // Someone leaving the program leaves its teams too.
      await IncentiveTeam.updateMany({ programId: oid(programId) }, { $pull: { memberEmployeeIds: p.employeeId } });
      await IncentiveTeam.updateMany({ programId: oid(programId), leaderEmployeeId: p.employeeId }, { $set: { leaderEmployeeId: null } });
    }
  }
  if (body?.startDate !== undefined) { if (!validDay(body.startDate)) throw err('Choose a start date.'); p.startDate = body.startDate; }
  await p.save();
  return p.toObject();
}

// ── Teams ────────────────────────────────────────────────────────────────────

export async function listTeams(tenantId: string, programId: string) {
  const teams: any[] = await IncentiveTeam.find({ tenantId: oid(tenantId), programId: idOk(programId, 'Program') }).sort({ name: 1 }).lean();
  const ids = teams.flatMap((t) => [t.leaderEmployeeId, ...(t.memberEmployeeIds || [])]).filter(Boolean);
  const emps: any[] = await Employee.find({ _id: { $in: ids } }).select('firstName lastName').lean();
  const n = new Map(emps.map((e) => [String(e._id), fullName(e)]));
  return teams.map((t) => ({
    _id: t._id, name: t.name, leaderEmployeeId: t.leaderEmployeeId, leaderName: t.leaderEmployeeId ? n.get(String(t.leaderEmployeeId)) || '' : '',
    members: (t.memberEmployeeIds || []).map((m: any) => ({ employeeId: m, name: n.get(String(m)) || '' })),
  }));
}

export async function saveTeam(tenantId: string, programId: string, teamId: string | null, body: any) {
  await getProgram(tenantId, programId);
  const name = String(body?.name || '').trim().slice(0, 60);
  if (!name) throw err('Give the team a name.');
  const leader = body?.leaderEmployeeId ? String(body.leaderEmployeeId) : '';
  const members = [...new Set((Array.isArray(body?.memberEmployeeIds) ? body.memberEmployeeIds : []).map(String))].filter((m) => m !== leader) as string[];
  if (members.length > 50) throw err('A team can have at most 50 members.');
  const inProgram: any[] = await IncentiveParticipant.find({ programId: oid(programId), status: { $ne: 'removed' } }).populate('planId', 'basis').lean();
  const pBy = new Map(inProgram.map((p) => [String(p.employeeId), p]));
  for (const m of [...members, ...(leader ? [leader] : [])]) {
    if (!validId(m) || !pBy.has(m)) throw err('Add everyone to the program (People tab) before putting them in a team.');
  }
  if (leader && pBy.get(leader)?.planId?.basis !== 'team') throw err('The leader must be on a team plan (one that counts the team\'s admissions).');
  for (const m of members) if (pBy.get(m)?.planId?.basis === 'team') throw err('A member on a team plan should be a leader, not a member. Put them on an own-admissions plan first.');
  const others: any[] = await IncentiveTeam.find({ programId: oid(programId), ...(teamId ? { _id: { $ne: idOk(teamId, 'Team') } } : {}) }).lean();
  for (const o of others) {
    if (leader && String(o.leaderEmployeeId) === leader) throw err(`That person already leads ${o.name}.`);
    const clash = (o.memberEmployeeIds || []).map(String).find((m: string) => members.includes(m) || m === leader);
    if (clash) throw err(`Someone you picked is already in ${o.name}. A person can be in one team only.`);
    if (o.leaderEmployeeId && members.includes(String(o.leaderEmployeeId))) throw err(`Someone you picked leads ${o.name}.`);
  }
  const doc = { name, leaderEmployeeId: leader ? oid(leader) : null, memberEmployeeIds: members.map(oid) };
  if (!teamId) return (await IncentiveTeam.create({ tenantId: oid(tenantId), programId: oid(programId), ...doc })).toObject();
  return need(await IncentiveTeam.findOneAndUpdate({ _id: oid(teamId), programId: oid(programId), tenantId: oid(tenantId) }, { $set: doc }, { new: true }).lean(), 'Team');
}

export async function deleteTeam(tenantId: string, programId: string, teamId: string) {
  await IncentiveTeam.deleteOne({ _id: idOk(teamId, 'Team'), programId: idOk(programId, 'Program'), tenantId: oid(tenantId) });
  return { deleted: true };
}

// ── Keeping admissions up to date (leads + fees) ─────────────────────────────

const last10 = (p: any) => String(p || '').replace(/\D/g, '').slice(-10);

async function studentFor(tenantId: any, credit: any, lead: any): Promise<any> {
  if (credit.studentId) return credit.studentId;
  if (lead?.convertedStudentId) return lead.convertedStudentId;
  const ten = last10(lead?.phone || credit.phone);
  if (ten.length !== 10) return null;
  const u: any = await User.findOne({ tenantId, role: 'STUDENT', phone: { $regex: `${ten}$` } }).select('_id').lean();
  return u?._id || null;
}

/** Money received for a student across their fee records, net of refunds, and the course fee. */
async function feeOf(tenantId: any, studentId: any) {
  const fees: any[] = await Fee.find({ tenantId, studentId }).lean();
  const payments: Payment[] = [];
  let paid = 0;
  let net = 0;
  for (const f of fees) {
    net += Math.max(0, Number(f.totalAmount || 0) - Number(f.discount || 0));
    paid += Number(f.paidAmount || 0);
    const rows = (f.payments || []).map((p: any) => ({ amount: p.amount, refundedAmount: p.refundedAmount, paymentDate: p.paymentDate }));
    const listed = rows.reduce((s: number, r: any) => s + Math.max(0, Number(r.amount || 0) - Number(r.refundedAmount || 0)), 0);
    payments.push(...rows);
    // Money recorded on the fee without a payment line (an older or hand-edited record).
    if (Number(f.paidAmount || 0) > listed + 0.5) payments.push({ amount: Number(f.paidAmount) - listed, paymentDate: f.updatedAt });
  }
  const batchIds = fees.map((f) => f.batchId).filter(Boolean);
  const batches: any[] = batchIds.length ? await Batch.find({ _id: { $in: batchIds } }).select('name').lean() : [];
  return { payments, paid, net, courseName: batches.map((b) => b.name).join(', '), hasFee: fees.length > 0 };
}

const push = (c: any, action: string, byName: string, note = '') => { c.history.push({ action, byName, at: new Date(), note }); };

/**
 * The month an admission lands in. A closed month takes nothing new: an admission whose fee arrived
 * in it after the close counts in the next open month instead (never beyond the current month).
 */
export async function openMonthFor(programId: any, month: string): Promise<string> {
  const closed = new Set((await IncentiveMonthClose.find({ programId, month: { $gte: month } }).select('month').lean()).map((c: any) => c.month));
  let m = month;
  const now = istMonth();
  while (closed.has(m) && m < now) m = nextMonth(m);
  return closed.has(m) ? nextMonth(m) : m;
}

export async function isMonthClosed(programId: any, month: string): Promise<boolean> {
  return !!month && !!(await IncentiveMonthClose.exists({ programId, month }));
}

const creditees = (c: any) => (c.creditTo || []).map((x: any) => x.employeeId);

/** Moves one credit on as far as its fee and hold allow. Locked credits are never touched. */
export async function syncCredit(credit: any, program: any, now = new Date()): Promise<boolean> {
  if (!OPEN.includes(credit.status)) return false;
  const before = JSON.stringify([credit.status, credit.month, credit.feeReceived, String(credit.studentId || '')]);

  if (credit.status === 'on_hold' && credit.source === 'manual') {
    // Admin-entered admissions vouch for their own fee; only the hold runs.
  } else if (credit.source === 'lead') {
    const lead: any = credit.leadId ? await Lead.findById(credit.leadId).select('name phone convertedStudentId courseInterest milestones').lean() : null;
    if (lead) {
      if (!credit.studentName) credit.studentName = lead.name || '';
      if (!credit.phone) credit.phone = lead.phone || '';
      if (!credit.enrolledAt && lead.milestones?.enrolledAt) credit.enrolledAt = lead.milestones.enrolledAt;
    }
    const studentId = await studentFor(credit.tenantId, credit, lead);
    if (studentId) credit.studentId = studentId;
    let reachedAt: Date | null = null;
    if (studentId) {
      const fee = await feeOf(credit.tenantId, studentId);
      const threshold = thresholdFor(program.settings?.minFeeMode || 'amount', program.settings?.minFeeValue ?? 10000, fee.net);
      const r = feeReached(fee.payments, threshold);
      reachedAt = fee.paid + 0.5 >= threshold ? r.reachedAt : null; // a refund recorded only on the total still counts
      credit.courseFee = fee.net;
      credit.feeReceived = Math.min(r.received, fee.paid || r.received);
      credit.feeThreshold = Number.isFinite(threshold) ? threshold : 0;
      credit.courseName = fee.courseName || credit.courseName || (lead?.courseInterest || []).join(', ');
    } else if (!credit.courseName && lead?.courseInterest?.length) {
      credit.courseName = lead.courseInterest.join(', ');
    }

    if (credit.status === 'waiting_fee' && reachedAt) {
      credit.status = 'waiting_approval';
      credit.feeReachedAt = reachedAt;
      credit.month = await openMonthFor(credit.programId, istMonth(reachedAt));
      push(credit, 'Minimum fee received', 'System', `₹${Math.round(credit.feeReceived).toLocaleString('en-IN')} received${credit.month !== istMonth(reachedAt) ? ` · ${monthName(istMonth(reachedAt))} was already closed, so it counts in ${monthName(credit.month)}` : ''}`);
      notifyEmployees(credit.tenantId, creditees(credit), 'Fee received: waiting for approval', `${credit.studentName || 'Your admission'} has paid the minimum fee. It now waits for approval and counts in ${monthName(credit.month)}.`);
    } else if (credit.status === 'waiting_approval' && !reachedAt) {
      credit.status = 'waiting_fee';
      credit.month = '';
      credit.feeReachedAt = undefined;
      push(credit, 'Back to waiting for fee', 'System', 'The fee received fell below the minimum (refund?)');
    } else if (credit.status === 'waiting_approval' && reachedAt) {
      credit.feeReachedAt = reachedAt;
      credit.month = await openMonthFor(credit.programId, istMonth(reachedAt));
    } else if (credit.status === 'on_hold' && studentId && !reachedAt) {
      credit.status = 'reversed';
      credit.reason = 'Refund during the hold: the fee received fell below the minimum.';
      push(credit, 'Reversed', 'System', credit.reason);
      notifyEmployees(credit.tenantId, creditees(credit), 'Admission reversed', `${credit.studentName || 'An admission'} was reversed: ${credit.reason}`);
    }
  }

  if (credit.status === 'on_hold' && credit.holdUntil && now >= new Date(credit.holdUntil)) {
    credit.status = 'confirmed';
    credit.confirmedAt = now;
    push(credit, 'Confirmed', 'System', 'Hold period over');
  }

  const after = JSON.stringify([credit.status, credit.month, credit.feeReceived, String(credit.studentId || '')]);
  if (before !== after) { await credit.save(); return true; }
  return false;
}

/** The participant (employee id) behind a login, for a program, when they were in it on that day. */
async function participantForUser(programId: any, tenantId: any, userId: any, day: string): Promise<string | null> {
  if (!userId) return null;
  const e: any = await Employee.findOne({ tenantId, userId }).select('_id').lean();
  if (!e) return null;
  const p: any = await IncentiveParticipant.findOne({ programId, employeeId: e._id, status: 'active' }).select('startDate').lean();
  if (!p || p.startDate > day) return null;
  return String(e._id);
}

/** Enrolled leads owned by a participant become credits. Leads already seen (even rejected) are skipped. */
export async function createFromLeads(program: any): Promise<number> {
  if (program.status !== 'active' || program.settings?.autoFromLeads === false) return 0;
  const since = new Date(`${program.startDate}T00:00:00+05:30`);
  const leads: any[] = await Lead.find({ tenantId: program.tenantId, 'milestones.enrolledAt': { $gte: since } })
    .select('_id name phone assignedTo assignment.assignedTo milestones.enrolledAt courseInterest convertedStudentId').lean();
  if (!leads.length) return 0;
  const seen = new Set((await IncentiveCredit.find({ programId: program._id, leadId: { $in: leads.map((l) => l._id) } }).select('leadId').lean()).map((c: any) => String(c.leadId)));
  let made = 0;
  for (const l of leads) {
    if (seen.has(String(l._id))) continue;
    const owner = l.assignedTo || l.assignment?.assignedTo;
    const empId = await participantForUser(program._id, program.tenantId, owner, istDate(new Date(l.milestones.enrolledAt)));
    if (!empId) continue;
    try {
      const c: any = new IncentiveCredit({
        tenantId: program.tenantId, programId: program._id, source: 'lead', leadId: l._id, studentId: l.convertedStudentId || null,
        studentName: l.name || '', phone: l.phone || '', courseName: (l.courseInterest || []).join(', '), enrolledAt: l.milestones.enrolledAt,
        creditTo: [{ employeeId: oid(empId), share: 100 }], status: 'waiting_fee',
        history: [{ action: 'Enrolled', byName: 'System', at: new Date(), note: 'Credited to the lead owner' }],
      });
      await c.save();
      await syncCredit(c, program);
      made++;
      if (c.status === 'waiting_fee') notifyEmployees(program.tenantId, [empId], '🎉 New admission', `${c.studentName || 'Your lead'} is enrolled. It counts once the minimum fee is received and it's approved.`);
    } catch (e: any) {
      if (e?.code !== 11000) console.error('[incentives] could not create credit', String(l._id), e?.message);
    }
  }
  return made;
}

export async function syncProgram(programId: string, now = new Date()) {
  const program: any = await IncentiveProgram.findById(programId).lean();
  // A closed program picks up nothing new, but its admissions still finish their hold (or reverse on a refund).
  if (!program || program.status === 'draft') return { created: 0, moved: 0 };
  const created = await createFromLeads(program);
  let moved = 0;
  const cursor = IncentiveCredit.find({ programId: program._id, status: { $in: OPEN } }).cursor();
  for await (const c of cursor) {
    try { if (await syncCredit(c, program, now)) moved++; } catch (e: any) { console.error('[incentives] sync credit', String(c._id), e?.message); }
  }
  await IncentiveProgram.updateOne({ _id: program._id }, { $set: { lastSyncAt: now } });
  return { created, moved };
}

/** A fee was saved: move that student's admissions on now rather than at the next sweep. */
export async function syncForStudent(studentId: string) {
  if (!validId(studentId)) return;
  const credits = await IncentiveCredit.find({ studentId: oid(studentId), status: { $in: OPEN } });
  for (const c of credits) {
    const program: any = await IncentiveProgram.findById(c.programId).lean();
    if (program && program.status !== 'draft') await syncCredit(c, program);
  }
}

export async function sweepAll() {
  const programs: any[] = await IncentiveProgram.find({ status: { $in: ['active', 'closed'] } }).select('_id').lean();
  let created = 0; let moved = 0;
  for (const p of programs) {
    try { const r = await syncProgram(String(p._id)); created += r.created; moved += r.moved; } catch (e: any) { console.error('[incentives] sweep', String(p._id), e?.message); }
  }
  if (created || moved) console.log(`🏆 Incentives: ${created} new admission(s), ${moved} moved on`);
  try { await nudgeNearLevel(); } catch (e: any) { console.error('[incentives] nudge', e?.message); }
}

export function startIncentiveScheduler() {
  const run = () => { sweepAll().catch((e) => console.error('[incentives] sweep failed', e?.message)); };
  setTimeout(run, 2 * 60 * 1000).unref?.();
  setInterval(run, 15 * 60 * 1000).unref?.();
}

// ── Admissions: list, add, approve ───────────────────────────────────────────

export async function namesFor(ids: any[]) {
  const emps: any[] = await Employee.find({ _id: { $in: ids } }).select('firstName lastName').lean();
  return new Map(emps.map((e) => [String(e._id), fullName(e)]));
}

export async function listCredits(tenantId: string, programId: string, q: any) {
  await getProgram(tenantId, programId);
  const filter: any = { tenantId: oid(tenantId), programId: oid(programId) };
  if (q?.status) filter.status = { $in: String(q.status).split(',') };
  if (q?.month) filter.month = String(q.month);
  if (q?.employeeId && validId(q.employeeId)) filter['creditTo.employeeId'] = oid(q.employeeId);
  if (q?.search) {
    const s = String(q.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (s) filter.$or = [{ studentName: { $regex: s, $options: 'i' } }, { phone: { $regex: s } }];
  }
  const rows: any[] = await IncentiveCredit.find(filter).sort({ updatedAt: -1 }).limit(500).lean();
  const names = await namesFor(rows.flatMap((r) => (r.creditTo || []).map((c: any) => c.employeeId)));
  const countsRaw: any[] = await IncentiveCredit.aggregate([{ $match: { tenantId: oid(tenantId), programId: oid(programId) } }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  return {
    credits: rows.map((r) => ({ ...r, creditTo: (r.creditTo || []).map((c: any) => ({ ...c, name: names.get(String(c.employeeId)) || '—' })) })),
    counts: Object.fromEntries(countsRaw.map((c) => [c._id, c.n])),
  };
}

async function cleanCreditTo(programId: string, input: any) {
  if (!Array.isArray(input) || !input.length) throw err('Choose who gets the credit.');
  if (input.length > 4) throw err('Credit can be split between at most 4 people.');
  const rows = input.map((c: any) => ({ employeeId: String(c?.employeeId || ''), share: Math.round(Number(c?.share)) }));
  if (new Set(rows.map((r: any) => r.employeeId)).size !== rows.length) throw err('The same person is listed twice.');
  for (const r of rows) if (!(r.share >= 1 && r.share <= 100)) throw err('Each share must be between 1 and 100 %.');
  if (rows.reduce((s: number, r: any) => s + r.share, 0) !== 100) throw err('The shares must add up to 100 %.');
  const ok = await IncentiveParticipant.countDocuments({ programId: oid(programId), employeeId: { $in: rows.filter((r: any) => validId(r.employeeId)).map((r: any) => oid(r.employeeId)) }, status: { $ne: 'removed' } });
  if (ok !== rows.length) throw err('Everyone who gets credit must be in this program.');
  return rows.map((r: any) => ({ employeeId: oid(r.employeeId), share: r.share }));
}

/** Enrolled leads not yet counted in this program, for "Add from a lead". */
export async function searchLeads(tenantId: string, programId: string, q: string) {
  await getProgram(tenantId, programId);
  const s = String(q || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (s.length < 2) return [];
  const leads: any[] = await Lead.find({ tenantId: oid(tenantId), 'milestones.enrolledAt': { $exists: true }, $or: [{ name: { $regex: s, $options: 'i' } }, { phone: { $regex: s.replace(/\D/g, '') || s } }] })
    .select('name phone courseInterest milestones.enrolledAt assignedTo').sort({ 'milestones.enrolledAt': -1 }).limit(20).lean();
  const used = new Set((await IncentiveCredit.find({ programId: oid(programId), leadId: { $in: leads.map((l) => l._id) } }).select('leadId').lean()).map((c: any) => String(c.leadId)));
  return leads.map((l) => ({ _id: l._id, name: l.name, phone: l.phone, course: (l.courseInterest || []).join(', '), enrolledAt: l.milestones?.enrolledAt, counted: used.has(String(l._id)) }));
}

/**
 * An admission added by hand. From a lead: it then follows the fee like any other. Without a lead
 * (walk-in, referral, an old record): the admin states the fee and its date, and it goes straight to approval.
 */
export async function addCredit(tenantId: string, actor: Actor, programId: string, body: any) {
  const program = await getProgram(tenantId, programId);
  const creditTo = await cleanCreditTo(programId, body?.creditTo);
  const note = String(body?.note || '').trim().slice(0, 500);
  if (body?.leadId) {
    const lead: any = need(await Lead.findOne({ _id: idOk(body.leadId, 'Lead'), tenantId: oid(tenantId) }).select('name phone courseInterest milestones convertedStudentId').lean(), 'Lead');
    if (await IncentiveCredit.exists({ programId: oid(programId), leadId: lead._id })) throw err('This lead is already counted in this program. Find it in the Admissions list.');
    const c: any = new IncentiveCredit({
      tenantId: oid(tenantId), programId: oid(programId), source: 'lead', leadId: lead._id, studentId: lead.convertedStudentId || null,
      studentName: lead.name || '', phone: lead.phone || '', courseName: (lead.courseInterest || []).join(', '), enrolledAt: lead.milestones?.enrolledAt,
      creditTo, status: 'waiting_fee', note, createdBy: validId(actor.userId) ? oid(actor.userId) : null,
      history: [{ action: 'Added from a lead', byName: actor.name, at: new Date(), note }],
    });
    await c.save();
    await syncCredit(c, program);
    return c.toObject();
  }
  const studentName = String(body?.studentName || '').trim().slice(0, 120);
  if (!studentName) throw err('Enter the student\'s name.');
  const feeReceived = Number(body?.feeReceived);
  if (!Number.isFinite(feeReceived) || feeReceived <= 0) throw err('Enter the fee received.');
  if (!validDay(body?.feeDate)) throw err('Enter the date the fee was received.');
  if (body.feeDate > istDate()) throw err('The fee date cannot be in the future.');
  const c = await IncentiveCredit.create({
    tenantId: oid(tenantId), programId: oid(programId), source: 'manual', studentName, phone: String(body?.phone || '').trim().slice(0, 20),
    courseName: String(body?.courseName || '').trim().slice(0, 120), courseFee: Math.max(0, Number(body?.courseFee) || 0), feeReceived,
    feeReachedAt: new Date(`${body.feeDate}T12:00:00+05:30`), month: await openMonthFor(oid(programId), String(body.feeDate).slice(0, 7)), enrolledAt: new Date(`${body.feeDate}T12:00:00+05:30`),
    creditTo, status: 'waiting_approval', note, createdBy: validId(actor.userId) ? oid(actor.userId) : null,
    history: [{ action: 'Added by hand', byName: actor.name, at: new Date(), note }],
  });
  return c.toObject();
}

async function creditDoc(tenantId: string, programId: string, creditId: string) {
  return need(await IncentiveCredit.findOne({ _id: idOk(creditId, 'Admission'), programId: idOk(programId, 'Program'), tenantId: oid(tenantId) }), 'Admission') as any;
}

export async function approveCredit(tenantId: string, actor: Actor, programId: string, creditId: string, body: any = {}) {
  const program = await getProgram(tenantId, programId);
  const c = await creditDoc(tenantId, programId, creditId);
  if (await isMonthClosed(c.programId, c.month)) c.month = await openMonthFor(c.programId, c.month);
  if (c.status !== 'waiting_approval') throw err(c.status === 'waiting_fee' ? 'The minimum fee has not been received yet.' : 'This admission is not waiting for approval.');
  if (body?.creditTo) c.creditTo = await cleanCreditTo(programId, body.creditTo);
  if (!c.creditTo?.length) throw err('Choose who gets the credit first.');
  const holdDays = Number(program.settings?.holdDays ?? 30);
  const now = new Date();
  c.approvedAt = now;
  c.approvedByName = actor.name;
  if (holdDays > 0) {
    c.status = 'on_hold';
    c.holdUntil = new Date(now.getTime() + holdDays * DAY);
    push(c, 'Approved', actor.name, `On hold until ${istDate(c.holdUntil)}${body?.note ? ` · ${String(body.note).slice(0, 300)}` : ''}`);
  } else {
    c.status = 'confirmed';
    c.confirmedAt = now;
    push(c, 'Approved and confirmed', actor.name, String(body?.note || '').slice(0, 300));
  }
  const before = await standings(program, c.month);
  await c.save();
  afterApproval(program, c, before).catch((e: any) => console.error('[incentives] approval notify', e?.message));
  return c.toObject();
}

export async function approveMany(tenantId: string, actor: Actor, programId: string, ids: string[]) {
  const done: string[] = []; const failed: { id: string; message: string }[] = [];
  for (const id of (ids || []).slice(0, 200)) {
    try { await approveCredit(tenantId, actor, programId, id); done.push(id); } catch (e: any) { failed.push({ id, message: e?.message || 'Failed' }); }
  }
  return { approved: done.length, failed };
}

export async function rejectCredit(tenantId: string, actor: Actor, programId: string, creditId: string, reason: string) {
  const c = await creditDoc(tenantId, programId, creditId);
  const why = String(reason || '').trim().slice(0, 500);
  if (!why) throw err('Say why, so the person understands.');
  if (c.status === 'on_hold') { c.status = 'reversed'; push(c, 'Reversed', actor.name, why); }
  else if (['waiting_fee', 'waiting_approval'].includes(c.status)) { c.status = 'rejected'; push(c, 'Rejected', actor.name, why); }
  else throw err(DONE.includes(c.status) ? 'Confirmed admissions are locked and cannot be taken back.' : 'This admission is already closed.');
  c.reason = why;
  await c.save();
  notifyEmployees(c.tenantId, creditees(c), c.status === 'reversed' ? 'Admission reversed' : 'Admission not counted', `${c.studentName || 'An admission'}: ${why}`);
  return c.toObject();
}

/** Undo a rejection or reversal made by mistake: it starts again from the fee check. */
export async function reopenCredit(tenantId: string, actor: Actor, programId: string, creditId: string) {
  const program = await getProgram(tenantId, programId);
  const c = await creditDoc(tenantId, programId, creditId);
  if (!['rejected', 'reversed'].includes(c.status)) throw err('Only a rejected or reversed admission can be reopened.');
  c.status = c.source === 'manual' ? 'waiting_approval' : 'waiting_fee';
  c.reason = '';
  c.approvedAt = undefined; c.holdUntil = undefined;
  if (c.month && await isMonthClosed(c.programId, c.month)) c.month = await openMonthFor(c.programId, c.month);
  push(c, 'Reopened', actor.name);
  await c.save();
  if (c.source === 'lead') await syncCredit(c, program);
  return c.toObject();
}

export async function setCreditTo(tenantId: string, actor: Actor, programId: string, creditId: string, body: any) {
  const c = await creditDoc(tenantId, programId, creditId);
  if (!OPEN.includes(c.status)) throw err('Credit can only be changed before the admission is confirmed.');
  if (await isMonthClosed(c.programId, c.month)) throw err(`${monthName(c.month)} is closed, so its credit cannot change. Reverse it and add it again if it was wrong.`);
  const next = await cleanCreditTo(programId, body?.creditTo);
  const names = await namesFor(next.map((n: any) => n.employeeId));
  c.creditTo = next;
  push(c, 'Credit changed', actor.name, `${next.map((n: any) => `${names.get(String(n.employeeId)) || '—'} ${n.share}%`).join(', ')}${body?.note ? ` · ${String(body.note).slice(0, 300)}` : ''}`);
  await c.save();
  return c.toObject();
}

// ── Where everyone stands ────────────────────────────────────────────────────

export type CountMap = Map<string, Counts>;

export async function countsFor(programId: any, month: string): Promise<CountMap> {
  const rows: any[] = await IncentiveCredit.find({ programId, month, status: { $in: ['waiting_approval', ...COUNTED] } }).select('status creditTo').lean();
  const m: CountMap = new Map();
  for (const r of rows) {
    for (const c of r.creditTo || []) {
      const k = String(c.employeeId);
      const v = m.get(k) || { approved: 0, confirmed: 0, pending: 0 };
      const share = Number(c.share || 0) / 100;
      if (r.status === 'waiting_approval') v.pending += share;
      else { v.approved += share; if (DONE.includes(r.status)) v.confirmed += share; }
      m.set(k, v);
    }
  }
  return m;
}

const ZERO: Counts = { approved: 0, confirmed: 0, pending: 0 };
const addC = (a: Counts, b?: Counts): Counts => ({ approved: a.approved + (b?.approved || 0), confirmed: a.confirmed + (b?.confirmed || 0), pending: a.pending + (b?.pending || 0) });

/** The counts a participant is judged on: their own, or their team's for a team plan. */
export function countsOf(employeeId: string, plan: any, teams: any[], m: CountMap): Counts {
  if (plan?.basis !== 'team') return m.get(employeeId) || ZERO;
  const team = teams.find((t) => String(t.leaderEmployeeId) === employeeId);
  let c = plan.includeLeaderOwn ? (m.get(employeeId) || ZERO) : ZERO;
  for (const mem of team?.memberEmployeeIds || []) c = addC(c, m.get(String(mem)));
  return c;
}

export const monthOk = (m: any) => (typeof m === 'string' && /^\d{4}-\d{2}$/.test(m) ? m : istMonth());

export async function overview(tenantId: string, programId: string, monthIn?: string) {
  const program = await getProgram(tenantId, programId);
  const month = monthOk(monthIn);
  const [parts, plans, teams, m] = await Promise.all([
    IncentiveParticipant.find({ programId: program._id, status: { $ne: 'removed' } }).lean(),
    IncentivePlan.find({ programId: program._id }).lean(),
    IncentiveTeam.find({ programId: program._id }).lean(),
    countsFor(program._id, month),
  ]);
  const names = await namesFor(parts.map((p: any) => p.employeeId));
  const pBy = new Map((plans as any[]).map((p) => [String(p._id), p]));
  const rows = (parts as any[]).map((p) => {
    const id = String(p.employeeId);
    const plan = pBy.get(String(p.planId));
    const v = plan ? versionFor(plan.versions, month) : null;
    const c = countsOf(id, plan, teams as any[], m);
    const pr = progressFor(v, c);
    const team = (teams as any[]).find((t) => String(t.leaderEmployeeId) === id || (t.memberEmployeeIds || []).some((x: any) => String(x) === id));
    return {
      employeeId: id, name: names.get(id) || '—', planName: plan?.name || '—', basis: plan?.basis || 'own', teamName: team?.name || '', status: p.status,
      termsOk: p.termsAccepted?.version === program.terms?.version,
      count: pr.count, pending: pr.pending, levelName: pr.level ? `${pr.level.icon || ''} ${pr.level.name}`.trim() : '',
      next: pr.next ? `${pr.next.need} more → ${pr.next.name}` : '', amount: pr.amount, confirmedAmount: pr.confirmedAmount, onHoldAmount: pr.onHoldAmount,
    };
  }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const teamRows = (teams as any[]).map((t) => {
    let c = ZERO;
    for (const id of [t.leaderEmployeeId, ...(t.memberEmployeeIds || [])].filter(Boolean)) c = addC(c, m.get(String(id)));
    return { name: t.name, leaderName: t.leaderEmployeeId ? names.get(String(t.leaderEmployeeId)) || '' : '', members: (t.memberEmployeeIds || []).length, count: Math.round(c.approved * 100) / 100, pending: Math.round(c.pending * 100) / 100 };
  });
  const totals = {
    admissions: Math.round([...m.values()].reduce((s, c) => s + c.approved, 0) * 100) / 100,
    pendingThisMonth: Math.round([...m.values()].reduce((s, c) => s + c.pending, 0) * 100) / 100,
    payable: rows.reduce((s, r) => s + r.amount, 0),
    confirmed: rows.reduce((s, r) => s + r.confirmedAmount, 0),
    waitingApproval: await IncentiveCredit.countDocuments({ programId: program._id, status: 'waiting_approval' }),
    waitingFee: await IncentiveCredit.countDocuments({ programId: program._id, status: 'waiting_fee' }),
    termsPending: rows.filter((r) => !r.termsOk && r.status === 'active').length,
  };
  return { program, month, rows, teams: teamRows, totals };
}

// ── Notifications that need the standings ────────────────────────────────────

/** Level name per participant for a month (team leaders on their team). */
async function standings(program: any, month: string): Promise<Map<string, { level: string; amount: number }>> {
  const out = new Map<string, { level: string; amount: number }>();
  if (!month) return out;
  const [parts, plans, teams, m] = await Promise.all([
    IncentiveParticipant.find({ programId: program._id, status: { $ne: 'removed' } }).select('employeeId planId').lean(),
    IncentivePlan.find({ programId: program._id }).lean(),
    IncentiveTeam.find({ programId: program._id }).lean(),
    countsFor(program._id, month),
  ]);
  const pBy = new Map((plans as any[]).map((p) => [String(p._id), p]));
  for (const p of parts as any[]) {
    const plan = pBy.get(String(p.planId));
    const pr = progressFor(plan ? versionFor(plan.versions, month) : null, countsOf(String(p.employeeId), plan, teams as any[], m));
    out.set(String(p.employeeId), { level: pr.level ? `${pr.level.icon || ''} ${pr.level.name}`.trim() : '', amount: pr.amount });
  }
  return out;
}

async function afterApproval(program: any, c: any, before: Map<string, { level: string; amount: number }>) {
  const hold = c.status === 'on_hold' && c.holdUntil ? ` It is on hold until ${istDate(c.holdUntil)}.` : '';
  await notifyEmployees(program.tenantId, creditees(c), '✅ Admission approved', `${c.studentName || 'Your admission'} is approved and counts in ${monthName(c.month)}.${hold}`);
  const after = await standings(program, c.month);
  for (const [emp, now] of after) {
    const was = before.get(emp);
    if (now.level && now.amount > (was?.amount || 0) && now.level !== was?.level) {
      await notifyEmployees(program.tenantId, [emp], `🏆 Level up: ${now.level}`, `You reached ${now.level} for ${monthName(c.month)}. Incentive now ${rupees(now.amount)}.`);
    }
  }
}

/**
 * Once a day (around 11 am IST) in the last 3 days of a month: tell people who are 1–2 admissions
 * from their next level. Approved admissions only, like everything else.
 */
export async function nudgeNearLevel(now = new Date()) {
  const day = istDate(now);
  const hour = Number(new Date(now.getTime() + 330 * 60_000).toISOString().slice(11, 13));
  if (hour < 11) return 0;
  const month = istMonth(now);
  const [y, mo] = month.split('-').map(Number);
  const daysLeft = new Date(Date.UTC(y, mo, 0)).getUTCDate() - Number(day.slice(8, 10));
  if (daysLeft > 3 || daysLeft < 1) return 0;
  let sent = 0;
  const programs: any[] = await IncentiveProgram.find({ status: 'active', lastNudgeDay: { $ne: day } }).lean();
  for (const program of programs) {
    const claimed = await IncentiveProgram.updateOne({ _id: program._id, lastNudgeDay: { $ne: day } }, { $set: { lastNudgeDay: day } });
    if (!claimed.modifiedCount) continue; // another server took it
    const [parts, plans, teams, m] = await Promise.all([
      IncentiveParticipant.find({ programId: program._id, status: 'active' }).select('employeeId planId').lean(),
      IncentivePlan.find({ programId: program._id }).lean(),
      IncentiveTeam.find({ programId: program._id }).lean(),
      countsFor(program._id, month),
    ]);
    const pBy = new Map((plans as any[]).map((p) => [String(p._id), p]));
    for (const p of parts as any[]) {
      const plan = pBy.get(String(p.planId));
      const pr = progressFor(plan ? versionFor(plan.versions, month) : null, countsOf(String(p.employeeId), plan, teams as any[], m));
      if (!pr.next || pr.next.need > 2) continue;
      const unit = plan?.basis === 'team' ? 'team admission' : 'admission';
      await notifyEmployees(program.tenantId, [p.employeeId], `${pr.next.need} ${unit}${pr.next.need === 1 ? '' : 's'} from ${pr.next.name}`,
        `${daysLeft} day${daysLeft === 1 ? '' : 's'} left in ${monthName(month)}. Reach ${pr.next.icon || ''} ${pr.next.name} and earn ${rupees(pr.next.amount)}.`);
      sent++;
    }
  }
  return sent;
}

// ── The employee's own view ──────────────────────────────────────────────────

function monthsBack(month: string, n: number): string[] {
  const out: string[] = [];
  let [y, mo] = month.split('-').map(Number);
  for (let i = 0; i < n; i++) { out.push(`${y}-${String(mo).padStart(2, '0')}`); mo -= 1; if (!mo) { mo = 12; y -= 1; } }
  return out;
}

function daysLeftIn(month: string): number {
  if (month !== istMonth()) return 0;
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return last - Number(istDate().slice(8, 10));
}

export async function myIncentives(tenantId: string, employee: any, monthIn?: string) {
  const month = monthOk(monthIn);
  const me = String(employee._id);
  const parts: any[] = await IncentiveParticipant.find({ tenantId: oid(tenantId), employeeId: employee._id, status: { $ne: 'removed' } }).lean();
  const programs: any[] = await IncentiveProgram.find({ _id: { $in: parts.map((p) => p.programId) }, status: { $in: ['active', 'closed'] } }).lean();
  const out: any[] = [];
  for (const program of programs.sort((a, b) => (a.status === 'active' ? -1 : 1) - (b.status === 'active' ? -1 : 1))) {
    const part = parts.find((p) => String(p.programId) === String(program._id));
    const base = {
      programId: program._id, programName: program.name, programStatus: program.status, participantStatus: part.status,
      terms: { version: program.terms?.version || 1, text: program.terms?.text || '' },
      accepted: part.termsAccepted?.version === program.terms?.version,
      acceptedAt: part.termsAccepted?.at || null,
      settings: { holdDays: program.settings?.holdDays, cutoffDay: program.settings?.cutoffDay, minFeeMode: program.settings?.minFeeMode, minFeeValue: program.settings?.minFeeValue },
    };
    if (!base.accepted) { out.push(base); continue; }

    const [plan, teams] = await Promise.all([IncentivePlan.findById(part.planId).lean(), IncentiveTeam.find({ programId: program._id }).lean()]) as [any, any[]];
    const v: PlanVersion | null = plan ? versionFor(plan.versions, month) : null;
    const m = await countsFor(program._id, month);
    const progress = progressFor(v, countsOf(me, plan, teams, m));

    const myTeam = teams.find((t) => String(t.leaderEmployeeId) === me || (t.memberEmployeeIds || []).some((x: any) => String(x) === me));
    let team: any = null;
    if (myTeam) {
      const ids = [myTeam.leaderEmployeeId, ...(myTeam.memberEmployeeIds || [])].filter(Boolean);
      const names = await namesFor(ids);
      const isLeader = String(myTeam.leaderEmployeeId) === me;
      team = {
        name: myTeam.name, isLeader, leaderName: myTeam.leaderEmployeeId ? names.get(String(myTeam.leaderEmployeeId)) || '' : '',
        // Leaders see each member's admissions (never their money).
        members: isLeader ? (myTeam.memberEmployeeIds || []).map((x: any) => {
          const c = m.get(String(x)) || ZERO;
          return { name: names.get(String(x)) || '', count: Math.round(c.approved * 100) / 100, pending: Math.round(c.pending * 100) / 100 };
        }).sort((a: any, b: any) => b.count - a.count) : [],
      };
    }

    // My admissions: everything in this month, plus anything still waiting for its fee.
    const credits: any[] = await IncentiveCredit.find({ programId: program._id, 'creditTo.employeeId': employee._id, $or: [{ month }, { status: 'waiting_fee' }] })
      .select('studentName courseName status month feeReceived feeThreshold holdUntil reason creditTo enrolledAt source updatedAt').sort({ updatedAt: -1 }).limit(200).lean();

    // Closed months come from their statement (table and team as at close); open months are live.
    const { myStatements } = await import('./incentivePayoutService');
    const stmts = await myStatements(program._id, employee._id, monthsBack(month, 12));
    const history: any[] = [];
    for (const mo of monthsBack(month, 12).slice(1)) {
      const st = stmts.get(mo);
      if (st) { history.push({ month: mo, count: st.count, levelName: st.levelName, amount: st.earned + st.adjustmentsTotal, confirmedAmount: st.confirmedAmount, paid: st.paid, due: st.due, closed: true }); continue; }
      const hm = await countsFor(program._id, mo);
      const hv = plan ? versionFor(plan.versions, mo) : null;
      const hp = progressFor(hv, countsOf(me, plan, teams, hm));
      if (hp.count || hp.pending) history.push({ month: mo, count: hp.count, levelName: hp.level ? `${hp.level.icon || ''} ${hp.level.name}`.trim() : '', amount: hp.amount, confirmedAmount: hp.confirmedAmount, paid: 0, due: 0, closed: false });
    }
    const statement = stmts.get(month) || null;

    let leaderboard: any[] | null = null;
    if (program.settings?.leaderboard) {
      const own = await IncentiveParticipant.find({ programId: program._id, status: 'active' }).populate('planId', 'basis').lean();
      const ownIds = (own as any[]).filter((p) => p.planId?.basis !== 'team').map((p) => String(p.employeeId));
      const names = await namesFor(ownIds);
      leaderboard = ownIds.map((id) => ({ name: names.get(id) || '', count: Math.round((m.get(id)?.approved || 0) * 100) / 100, me: id === me }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 20);
    }

    out.push({
      ...base, month, daysLeft: daysLeftIn(month), planName: plan?.name || '', basis: plan?.basis || 'own', includeLeaderOwn: !!plan?.includeLeaderOwn,
      levels: v?.levels || [], perExtra: v?.perExtra || 0, progress, team,
      credits: credits.map((c) => ({ ...c, share: (c.creditTo || []).find((x: any) => String(x.employeeId) === me)?.share || 100, creditTo: undefined })),
      history, leaderboard, statement,
    });
  }
  return { programs: out, month };
}

export async function acceptTerms(tenantId: string, employee: any, programId: string, version: number, ip: string) {
  const program = await getProgram(tenantId, programId);
  if (Number(version) !== Number(program.terms?.version)) throw err('The terms changed while you were reading. Read the new version and accept again.', 409);
  const res = await IncentiveParticipant.updateOne(
    { programId: program._id, employeeId: employee._id, status: { $ne: 'removed' } },
    { $set: { termsAccepted: { version: program.terms.version, at: new Date(), ip: String(ip || '').slice(0, 60), name: fullName(employee) } } },
  );
  if (!res.matchedCount) throw err('You are not part of this program.', 403);
  return { accepted: true };
}

/** For the portal menu: is this employee in any program they can see? */
export async function isParticipant(tenantId: string, employeeId: any): Promise<boolean> {
  const parts: any[] = await IncentiveParticipant.find({ tenantId: oid(tenantId), employeeId, status: { $ne: 'removed' } }).select('programId').lean();
  if (!parts.length) return false;
  return !!(await IncentiveProgram.exists({ _id: { $in: parts.map((p) => p.programId) }, status: { $in: ['active', 'closed'] } }));
}
