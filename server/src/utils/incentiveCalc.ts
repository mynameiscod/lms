/**
 * Sales incentives: the arithmetic, with no database. Used by services/incentiveService.ts and tested
 * on its own (tests/incentiveCalc.test.ts).
 */

export interface Level { name: string; icon?: string; min: number; amount: number }
export interface PlanVersion { effectiveMonth: string; levels: Level[]; perExtra?: number }

/** The table a month uses: the latest version not after the month (the earliest one if all are later). */
export function versionFor(versions: PlanVersion[], month: string): PlanVersion | null {
  if (!versions?.length) return null;
  const sorted = [...versions].sort((a, b) => a.effectiveMonth.localeCompare(b.effectiveMonth));
  let pick = sorted[0];
  for (const v of sorted) if (v.effectiveMonth <= month) pick = v;
  return { ...pick, levels: [...(pick.levels || [])].sort((a, b) => a.min - b.min) };
}

/** Highest level reached with this many admissions, or null below the first level. */
export function levelFor(levels: Level[], count: number): Level | null {
  let hit: Level | null = null;
  for (const l of [...levels].sort((a, b) => a.min - b.min)) if (count + 1e-9 >= l.min) hit = l;
  return hit;
}

/**
 * The month's incentive for a count: the amount of the highest level reached (not added together),
 * plus perExtra for each whole admission above the top level.
 */
export function amountFor(v: PlanVersion | null, count: number): number {
  if (!v?.levels?.length) return 0;
  const lvl = levelFor(v.levels, count);
  if (!lvl) return 0;
  const top = v.levels[v.levels.length - 1];
  const extra = v.perExtra && lvl === top ? Math.floor(count - top.min + 1e-9) * v.perExtra : 0;
  return lvl.amount + Math.max(0, extra);
}

export interface Counts { approved: number; confirmed: number; pending: number }

export interface Progress {
  count: number; pending: number;
  level: Level | null;
  next: (Level & { need: number; gain: number }) | null;
  amount: number; confirmedAmount: number; onHoldAmount: number;
  /** Extra the month would pay if every admission waiting for approval were approved. */
  pendingGain: number;
}

/**
 * Where someone stands in a month. Money is split so the parts always add up:
 * confirmed = amount for confirmed admissions only, on hold = the rest of what is approved.
 */
export function progressFor(v: PlanVersion | null, c: Counts): Progress {
  const amount = amountFor(v, c.approved);
  const confirmedAmount = Math.min(amount, amountFor(v, c.confirmed));
  const level = v ? levelFor(v.levels, c.approved) : null;
  const nextLvl = v?.levels.find((l) => l.min > c.approved + 1e-9) || null;
  return {
    count: round(c.approved), pending: round(c.pending), level,
    next: nextLvl ? { ...nextLvl, need: round(nextLvl.min - c.approved), gain: amountFor(v, nextLvl.min) - amount } : null,
    amount, confirmedAmount, onHoldAmount: amount - confirmedAmount,
    pendingGain: Math.max(0, amountFor(v, c.approved + c.pending) - amount),
  };
}

const round = (n: number) => Math.round(n * 100) / 100;

export interface Payment { amount: number; refundedAmount?: number; paymentDate?: Date | string }

/**
 * When the money received first reached the threshold (net of refunds), or null if it has not —
 * or no longer has, after a refund.
 */
export function feeReached(payments: Payment[], threshold: number): { received: number; reachedAt: Date | null } {
  const rows = payments
    .map((p) => ({ net: Math.max(0, Number(p.amount || 0) - Number(p.refundedAmount || 0)), at: p.paymentDate ? new Date(p.paymentDate) : new Date(0) }))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const received = rows.reduce((s, r) => s + r.net, 0);
  if (!(threshold > 0) || received + 1e-9 < threshold) return { received, reachedAt: null };
  let sum = 0;
  for (const r of rows) { sum += r.net; if (sum + 1e-9 >= threshold) return { received, reachedAt: r.at }; }
  return { received, reachedAt: null };
}

/** The minimum fee for a course: a fixed amount, or a percentage of the net fee (never below ₹1). */
export function thresholdFor(mode: 'amount' | 'percent', value: number, netFee: number): number {
  if (mode === 'percent') return netFee > 0 ? Math.max(1, Math.ceil((netFee * Number(value || 0)) / 100)) : Infinity;
  return Math.max(1, Number(value || 0));
}

/** Validates and tidies a level table typed by an admin. Throws a readable message. */
export function cleanLevels(input: any): Level[] {
  if (!Array.isArray(input) || !input.length) throw new Error('Add at least one level.');
  if (input.length > 30) throw new Error('A plan can have at most 30 levels.');
  const levels = input.map((l: any, i: number) => {
    const name = String(l?.name || '').trim().slice(0, 60);
    const min = Number(l?.min);
    const amount = Number(l?.amount);
    if (!name) throw new Error(`Level ${i + 1} needs a name.`);
    if (!Number.isFinite(min) || min <= 0) throw new Error(`${name}: admissions needed must be more than 0.`);
    if (!Number.isFinite(amount) || amount < 0) throw new Error(`${name}: enter the incentive in rupees.`);
    return { name, icon: String(l?.icon || '').trim().slice(0, 8), min, amount: Math.round(amount) };
  }).sort((a: Level, b: Level) => a.min - b.min);
  for (let i = 1; i < levels.length; i++) {
    if (levels[i].min === levels[i - 1].min) throw new Error(`${levels[i - 1].name} and ${levels[i].name} need the same number of admissions.`);
    if (levels[i].amount < levels[i - 1].amount) throw new Error(`${levels[i].name} pays less than ${levels[i - 1].name}. A higher level must pay at least as much.`);
  }
  return levels;
}

/** The IST month after 'YYYY-MM'. */
export function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}
