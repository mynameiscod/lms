import Employee from '../models/Employee';
import {
  IncentivePlan, IncentiveTeam, IncentiveParticipant, IncentiveCredit, IncentiveMonthClose, IncentiveStatement,
} from '../models/Incentive';
import { EmployeeError, oid, validId, istDate, istMonth, validDay } from './employeeService';
import { getProgram, countsFor, countsOf, monthOk, Actor, overview } from './incentiveService';
import { versionFor, progressFor, Counts } from '../utils/incentiveCalc';
import { notifyEmployees, rupees, monthName } from './incentiveNotify';

/**
 * Sales incentives P2: closing a month, statements, adjustments, payments and the payroll CSV.
 *
 * Closing a month makes one statement per person with the level table and team exactly as they
 * were. The month then takes no new admissions (late fees count in the next open month). Money due
 * = confirmed money + adjustments − paid. A refund during the hold can still lower the level after
 * the close; confirmed money never goes down, so nobody is ever paid more than they earned.
 */

const err = (m: string, s = 400) => new EmployeeError(m, s);
const fullName = (e: any) => [e?.firstName, e?.lastName].filter(Boolean).join(' ');
const r2 = (n: number) => Math.round(n * 100) / 100;
const sum = (rows: any[] | undefined) => (rows || []).reduce((s, r) => s + Number(r.amount || 0), 0);

/** Counts for a closed month, judged on the team as it was at close. */
function statementCounts(st: any, m: Map<string, Counts>): Counts {
  const plan = { basis: st.basis, includeLeaderOwn: st.includeLeaderOwn };
  const teams = st.basis === 'team' ? [{ leaderEmployeeId: st.employeeId, memberEmployeeIds: st.teamMemberIds || [] }] : [];
  return countsOf(String(st.employeeId), plan, teams, m);
}

/** Where a statement stands now: live counts against the snapshot table, adjustments, payments, due. */
export function shapeStatement(st: any, m: Map<string, Counts>) {
  const c = statementCounts(st, m);
  const pr = progressFor({ effectiveMonth: st.month, levels: st.levels || [], perExtra: st.perExtra || 0 }, c);
  const adjustments = sum(st.adjustments);
  const paid = sum(st.payments);
  const due = Math.max(0, pr.confirmedAmount + adjustments - paid);
  const levelName = pr.level ? `${pr.level.icon || ''} ${pr.level.name}`.trim() : '';
  const dropped = st.atClose && pr.amount < Number(st.atClose.amount || 0);
  return {
    _id: st._id, employeeId: String(st.employeeId), month: st.month, planName: st.planName, basis: st.basis,
    count: pr.count, confirmed: r2(c.confirmed), levelName, earned: pr.amount, confirmedAmount: pr.confirmedAmount, onHoldAmount: pr.onHoldAmount,
    adjustmentsTotal: adjustments, adjustments: st.adjustments || [], paid, payments: st.payments || [], due,
    settled: due === 0 && pr.onHoldAmount === 0,
    note: dropped ? `Level dropped from ${st.atClose.levelName || 'none'} to ${levelName || 'none'} after the close (admission reversed in the hold).` : '',
    atClose: st.atClose,
  };
}

// ── The Payouts screen ───────────────────────────────────────────────────────

export async function payoutView(tenantId: string, programId: string, monthIn?: string) {
  const program = await getProgram(tenantId, programId);
  const month = monthOk(monthIn);
  const close: any = await IncentiveMonthClose.findOne({ programId: program._id, month }).lean();
  const monthEnded = month < istMonth();
  if (!close) {
    const ov = await overview(tenantId, programId, month);
    const waitingApproval = await IncentiveCredit.countDocuments({ programId: program._id, month, status: 'waiting_approval' });
    return {
      month, closed: false, monthEnded, waitingApproval,
      canClose: monthEnded && !waitingApproval && program.status !== 'draft',
      preview: ov.rows.filter((r: any) => r.count || r.pending || r.amount),
    };
  }
  const [stmts, m] = await Promise.all([
    IncentiveStatement.find({ programId: program._id, month }).lean(),
    countsFor(program._id, month),
  ]);
  const emps: any[] = await Employee.find({ _id: { $in: (stmts as any[]).map((s) => s.employeeId) } }).select('firstName lastName employeeCode').lean();
  const eBy = new Map(emps.map((e) => [String(e._id), e]));
  const terms = new Map((await IncentiveParticipant.find({ programId: program._id }).select('employeeId termsAccepted').lean() as any[]).map((p) => [String(p.employeeId), !!p.termsAccepted?.version]));
  const rows = (stmts as any[]).map((st) => ({
    ...shapeStatement(st, m), name: fullName(eBy.get(String(st.employeeId))), code: eBy.get(String(st.employeeId))?.employeeCode || '',
    termsOk: terms.get(String(st.employeeId)) || false,
  })).sort((a, b) => b.due - a.due || b.earned - a.earned || a.name.localeCompare(b.name));
  const totals = {
    earned: rows.reduce((s, r) => s + r.earned, 0), confirmed: rows.reduce((s, r) => s + r.confirmedAmount, 0),
    onHold: rows.reduce((s, r) => s + r.onHoldAmount, 0), paid: rows.reduce((s, r) => s + r.paid, 0), due: rows.reduce((s, r) => s + r.due, 0),
  };
  const hasPayments = rows.some((r) => r.payments.length);
  return { month, closed: true, closedAt: close.closedAt, closedByName: close.closedByName, monthEnded, rows, totals, canReopen: !hasPayments };
}

/**
 * Close a finished month. Everyone in the program (and anyone else credited in it) gets a statement
 * with the table and team as they are now. Refused while admissions of that month wait for approval.
 */
export async function closeMonth(tenantId: string, actor: Actor, programId: string, month: string) {
  const program = await getProgram(tenantId, programId);
  if (!/^\d{4}-\d{2}$/.test(month || '')) throw err('Choose a month.');
  if (program.status === 'draft') throw err('Switch the program on first.');
  if (month >= istMonth()) throw err(`${monthName(month)} has not ended yet.`);
  if (await IncentiveMonthClose.exists({ programId: program._id, month })) throw err(`${monthName(month)} is already closed.`);
  const waiting = await IncentiveCredit.countDocuments({ programId: program._id, month, status: 'waiting_approval' });
  if (waiting) throw err(`${waiting} admission(s) of ${monthName(month)} still wait for approval. Approve or reject them first.`);

  const [parts, plans, teams, m] = await Promise.all([
    IncentiveParticipant.find({ programId: program._id }).lean(),
    IncentivePlan.find({ programId: program._id }).lean(),
    IncentiveTeam.find({ programId: program._id }).lean(),
    countsFor(program._id, month),
  ]);
  const pBy = new Map((plans as any[]).map((p) => [String(p._id), p]));
  const now = new Date();
  const docs: any[] = [];
  for (const p of parts as any[]) {
    const id = String(p.employeeId);
    const plan = pBy.get(String(p.planId));
    const c = countsOf(id, plan, teams as any[], m);
    // Removed people only get a statement if they have something in this month.
    if (p.status === 'removed' && !c.approved) continue;
    const v = plan ? versionFor(plan.versions, month) : null;
    const pr = progressFor(v, c);
    const team = (teams as any[]).find((t) => String(t.leaderEmployeeId) === id);
    docs.push({
      tenantId: program.tenantId, programId: program._id, employeeId: p.employeeId, month,
      planName: plan?.name || '', basis: plan?.basis || 'own', includeLeaderOwn: !!plan?.includeLeaderOwn,
      levels: v?.levels || [], perExtra: v?.perExtra || 0,
      teamMemberIds: plan?.basis === 'team' ? team?.memberEmployeeIds || [] : [],
      atClose: { count: pr.count, confirmed: r2(c.confirmed), levelName: pr.level ? `${pr.level.icon || ''} ${pr.level.name}`.trim() : '', amount: pr.amount, confirmedAmount: pr.confirmedAmount },
      closedAt: now,
    });
  }
  // The close record first: from this moment no admission can land in the month.
  await IncentiveMonthClose.create({ tenantId: program.tenantId, programId: program._id, month, closedAt: now, closedByName: actor.name });
  try {
    if (docs.length) await IncentiveStatement.insertMany(docs, { ordered: false });
  } catch (e: any) {
    if (e?.code !== 11000) { await IncentiveMonthClose.deleteOne({ programId: program._id, month }); throw e; }
  }
  for (const d of docs) {
    if (!d.atClose.amount) continue;
    const held = d.atClose.amount - d.atClose.confirmedAmount;
    notifyEmployees(program.tenantId, [d.employeeId], `📄 ${monthName(month)} statement ready`,
      `${d.atClose.levelName || 'Your level'}: ${rupees(d.atClose.amount)} earned${held > 0 ? ` (${rupees(held)} still on hold)` : ''}. See it under My incentives.`);
  }
  return { closed: true, statements: docs.length };
}

/** Undo a close made by mistake — only while nothing has been paid for that month. */
export async function reopenMonth(tenantId: string, programId: string, month: string) {
  const program = await getProgram(tenantId, programId);
  if (await IncentiveStatement.exists({ programId: program._id, month, 'payments.0': { $exists: true } })) {
    throw err(`Payments are recorded for ${monthName(month)}, so it cannot be reopened. Use an adjustment instead.`);
  }
  await IncentiveStatement.deleteMany({ programId: program._id, month });
  await IncentiveMonthClose.deleteOne({ programId: program._id, month });
  return { reopened: true };
}

async function statementDoc(tenantId: string, programId: string, statementId: string) {
  if (!validId(statementId)) throw err('Statement not found.', 404);
  const st: any = await IncentiveStatement.findOne({ _id: oid(statementId), programId: oid(programId), tenantId: oid(tenantId) });
  if (!st) throw err('Statement not found.', 404);
  return st;
}

/** A bonus (+) or deduction (−) on one person's month, always with a reason they will see. */
export async function addAdjustment(tenantId: string, actor: Actor, programId: string, statementId: string, body: any) {
  await getProgram(tenantId, programId);
  const st = await statementDoc(tenantId, programId, statementId);
  const amount = Math.round(Number(body?.amount));
  const reason = String(body?.reason || '').trim().slice(0, 300);
  if (!Number.isFinite(amount) || amount === 0) throw err('Enter the amount: positive for a bonus, negative for a deduction.');
  if (Math.abs(amount) > 10_000_000) throw err('That amount looks too large. Check it.');
  if (!reason) throw err('Give a reason. The person sees it on their statement.');
  const m = await countsFor(st.programId, st.month);
  const now = shapeStatement(st.toObject(), m);
  if (now.confirmedAmount + now.adjustmentsTotal + amount < now.paid) throw err(`That deduction takes the month below what is already paid (${rupees(now.paid)}).`);
  st.adjustments.push({ amount, reason, byName: actor.name, at: new Date() });
  await st.save();
  notifyEmployees(st.tenantId, [st.employeeId], amount > 0 ? `➕ Bonus on ${monthName(st.month)}` : `➖ Deduction on ${monthName(st.month)}`, `${rupees(Math.abs(amount))}: ${reason}`);
  return shapeStatement(st.toObject(), m);
}

/**
 * Record money paid. Without an amount it pays what is due. Never more than is due, and never to
 * someone who has not accepted the program terms.
 */
export async function markPaid(tenantId: string, actor: Actor, programId: string, statementIds: string[], body: any) {
  const program = await getProgram(tenantId, programId);
  const paidOn = validDay(body?.paidOn) ? body.paidOn : istDate();
  if (paidOn > istDate()) throw err('The payment date cannot be in the future.');
  const ref = String(body?.ref || '').trim().slice(0, 120);
  const ids = (statementIds || []).filter(validId).slice(0, 500);
  if (!ids.length) throw err('Choose who was paid.');
  if (body?.amount !== undefined && body.amount !== '' && ids.length > 1) throw err('An amount can only be given when paying one person.');
  const stmts: any[] = await IncentiveStatement.find({ _id: { $in: ids.map(oid) }, programId: program._id, tenantId: oid(tenantId) });
  const months = [...new Set(stmts.map((s) => s.month))];
  const counts = new Map<string, Map<string, Counts>>();
  for (const mo of months) counts.set(mo, await countsFor(program._id, mo));
  const accepted = new Set((await IncentiveParticipant.find({ programId: program._id, 'termsAccepted.version': { $exists: true } }).select('employeeId').lean() as any[]).map((p) => String(p.employeeId)));
  const paid: string[] = []; const skipped: { id: string; reason: string }[] = [];
  let total = 0;
  for (const st of stmts) {
    const now = shapeStatement(st.toObject(), counts.get(st.month)!);
    if (!accepted.has(String(st.employeeId))) { skipped.push({ id: String(st._id), reason: 'Has not accepted the program terms' }); continue; }
    const amount = body?.amount !== undefined && body.amount !== '' ? Math.round(Number(body.amount)) : now.due;
    if (!(amount > 0)) { skipped.push({ id: String(st._id), reason: 'Nothing due' }); continue; }
    if (amount > now.due) { skipped.push({ id: String(st._id), reason: `Only ${rupees(now.due)} is due` }); continue; }
    st.payments.push({ amount, paidOn, ref, byName: actor.name, at: new Date() });
    await st.save();
    total += amount;
    paid.push(String(st._id));
    notifyEmployees(st.tenantId, [st.employeeId], `💰 Incentive paid: ${rupees(amount)}`, `For ${monthName(st.month)}, paid on ${paidOn}${ref ? ` (ref ${ref})` : ''}.`);
  }
  if (ids.length === 1 && !paid.length && skipped.length) throw err(skipped[0].reason);
  return { paid: paid.length, total, skipped };
}

/** Remove a payment recorded by mistake (the latest one). */
export async function undoLastPayment(tenantId: string, actor: Actor, programId: string, statementId: string) {
  await getProgram(tenantId, programId);
  const st = await statementDoc(tenantId, programId, statementId);
  if (!st.payments.length) throw err('No payment to undo.');
  const last = st.payments.pop();
  st.adjustments.push({ amount: 0, reason: `Payment of ${rupees(last.amount)} on ${last.paidOn} removed (recorded by mistake)`, byName: actor.name, at: new Date() });
  await st.save();
  return shapeStatement(st.toObject(), await countsFor(st.programId, st.month));
}

const csvCell = (v: any) => {
  const s = String(v ?? '');
  // A leading = + - @ would run as a formula in Excel.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function exportCsv(tenantId: string, programId: string, month: string) {
  const view: any = await payoutView(tenantId, programId, month);
  if (!view.closed) throw err(`Close ${monthName(month)} first.`);
  const head = ['Employee code', 'Name', 'Plan', 'Admissions', 'Level', 'Earned', 'Confirmed', 'On hold', 'Adjustments', 'Paid', 'Due now', 'Terms accepted', 'Note'];
  const lines = [head.join(',')];
  for (const r of view.rows) {
    lines.push([r.code, r.name, r.planName, r.count, r.levelName, r.earned, r.confirmedAmount, r.onHoldAmount, r.adjustmentsTotal, r.paid, r.due, r.termsOk ? 'Yes' : 'No', r.note].map(csvCell).join(','));
  }
  return lines.join('\n');
}

/** The employee's own statements, by month, for the portal. */
export async function myStatements(programId: any, employeeId: any, months: string[]) {
  const stmts: any[] = await IncentiveStatement.find({ programId, employeeId, month: { $in: months } }).lean();
  const out = new Map<string, any>();
  for (const st of stmts) {
    const s = shapeStatement(st, await countsFor(programId, st.month));
    out.set(st.month, { closed: true, count: s.count, levelName: s.levelName, earned: s.earned, confirmedAmount: s.confirmedAmount, onHoldAmount: s.onHoldAmount, adjustments: s.adjustments.filter((a: any) => a.amount !== 0).map((a: any) => ({ amount: a.amount, reason: a.reason, at: a.at })), payments: s.payments.map((p: any) => ({ amount: p.amount, paidOn: p.paidOn, ref: p.ref })), adjustmentsTotal: s.adjustmentsTotal, paid: s.paid, due: s.due, note: s.note });
  }
  return out;
}
