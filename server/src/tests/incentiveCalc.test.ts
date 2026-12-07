import { versionFor, levelFor, amountFor, progressFor, feeReached, thresholdFor, cleanLevels, nextMonth, PlanVersion } from '../utils/incentiveCalc';

const levels = [
  { name: 'Rising Star', min: 3, amount: 500 }, { name: 'Bronze', min: 5, amount: 2000 },
  { name: 'Silver', min: 8, amount: 5000 }, { name: 'Gold', min: 10, amount: 8000 },
];
const v: PlanVersion = { effectiveMonth: '2027-01', levels, perExtra: 0 };

describe('incentive levels', () => {
  it('pays the highest level reached, never the levels added together', () => {
    expect(amountFor(v, 2)).toBe(0);
    expect(amountFor(v, 3)).toBe(500);
    expect(amountFor(v, 9)).toBe(5000);
    expect(amountFor(v, 10)).toBe(8000);
    expect(amountFor(v, 25)).toBe(8000);
  });

  it('adds per-admission extra only above the top level', () => {
    const x = { ...v, perExtra: 1000 };
    expect(amountFor(x, 10)).toBe(8000);
    expect(amountFor(x, 12)).toBe(10000);
    expect(amountFor(x, 12.5)).toBe(10000);
  });

  it('counts a half share as half an admission', () => {
    expect(levelFor(levels, 4.5)?.name).toBe('Rising Star');
    expect(levelFor(levels, 5)?.name).toBe('Bronze');
  });

  it('picks the table in force for the month', () => {
    const versions = [
      { effectiveMonth: '2027-01', levels },
      { effectiveMonth: '2027-03', levels: [{ name: 'New', min: 1, amount: 1 }] },
    ];
    expect(versionFor(versions, '2027-02')!.levels[0].name).toBe('Rising Star');
    expect(versionFor(versions, '2027-03')!.levels[0].name).toBe('New');
    expect(versionFor(versions, '2026-12')!.levels[0].name).toBe('Rising Star');
  });

  it('splits money into confirmed and on hold that add up, and shows the next step', () => {
    const p = progressFor(v, { approved: 8, confirmed: 5, pending: 2 });
    expect(p.level?.name).toBe('Silver');
    expect(p.amount).toBe(5000);
    expect(p.confirmedAmount).toBe(2000);
    expect(p.onHoldAmount).toBe(3000);
    expect(p.next).toMatchObject({ name: 'Gold', need: 2, gain: 3000 });
    expect(p.pendingGain).toBe(3000);
  });

  it('has no next level at the top', () => {
    expect(progressFor(v, { approved: 11, confirmed: 11, pending: 0 }).next).toBeNull();
  });
});

describe('minimum fee', () => {
  it('finds the payment that crossed the minimum', () => {
    const r = feeReached([
      { amount: 5000, paymentDate: '2027-01-30T10:00:00Z' },
      { amount: 6000, paymentDate: '2027-02-02T10:00:00Z' },
    ], 10000);
    expect(r.received).toBe(11000);
    expect(r.reachedAt?.toISOString()).toBe('2027-02-02T10:00:00.000Z');
  });

  it('a refund that takes it below the minimum means not reached', () => {
    expect(feeReached([{ amount: 12000, refundedAmount: 5000, paymentDate: '2027-01-02' }], 10000).reachedAt).toBeNull();
  });

  it('works out amount and percent thresholds', () => {
    expect(thresholdFor('amount', 10000, 50000)).toBe(10000);
    expect(thresholdFor('percent', 25, 50000)).toBe(12500);
    expect(thresholdFor('percent', 25, 0)).toBe(Infinity);
  });
});

describe('level tables typed by an admin', () => {
  it('sorts levels and rejects a higher level that pays less', () => {
    expect(cleanLevels([{ name: 'B', min: 5, amount: 2000 }, { name: 'A', min: 3, amount: 500 }]).map((l) => l.name)).toEqual(['A', 'B']);
    expect(() => cleanLevels([{ name: 'A', min: 3, amount: 900 }, { name: 'B', min: 5, amount: 500 }])).toThrow(/pays less/);
    expect(() => cleanLevels([{ name: 'A', min: 3, amount: 1 }, { name: 'B', min: 3, amount: 2 }])).toThrow(/same number/);
    expect(() => cleanLevels([])).toThrow();
  });

  it('rolls the month over the year end', () => {
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(nextMonth('2027-03')).toBe('2027-04');
  });
});
