# Sales Incentive Program ("Sales Champions")

Status: **P1 DEPLOYED 2026-12-07 (4fcec32d). P2 BUILT 2026-12-07** (month close, statements, adjustments, payments, CSV, notifications). Lives inside the Employees module: admin page `/employees/incentives` (Sidebar → Sales Incentives) and the portal tab "My incentives" (`/employee#incentives`, shown only to people in a running program).

Code: `server/src/models/Incentive.ts`, `server/src/utils/incentiveCalc.ts` (the arithmetic), `server/src/services/incentiveService.ts`, `server/src/routes/incentiveRoutes.ts` + `employeePortalRoutes.ts` (`/incentives`), `client/src/pages/Employees/Incentives/`, `client/src/pages/Employees/portal/IncentivesTab.tsx`. Permissions: `manage_incentives` (setup), `approve_incentives` (admissions). Tests: `incentiveCalc.test.ts`, `integration/incentives.int.test.ts`, two client smoke tests.

## Decisions already made (owner, 2026-12-07)

| Question | Decision |
|---|---|
| When does an admission count? | The lead is Enrolled, **the minimum fee is received**, and **the admin approves it** |
| Who gets credit? | **The lead owner** when it enrolls. The admin can move the credit, split it, or add an admission by hand (walk-in, referral, no lead) |
| Refund or dropout? | **Hold period** (admin sets it, e.g. 30 days). A refund inside the hold removes it. After the hold it is locked and payable |
| Teams | **Teams are set up inside the program** (Alpha, Beta…), with one leader and members. They do not touch HR reporting managers |

## 1. Building blocks

### 1.1 Program
One program, e.g. "Sales Champions 2027". It has a name, a start date, a status (draft / active / closed), monthly periods, the **terms and conditions** (with a version number), and the settings below.

| Setting | Default | Meaning |
|---|---|---|
| Minimum fee to count | ₹10,000 or 25 % of course fee | The admission does not count until this much has been received |
| Hold days | 30 | Days after approval before the incentive is locked |
| Month cut-off | 5th of next month | Approvals for month M must be done by this date; then month M closes |
| Eligible courses | all | Admissions to excluded courses earn nothing |
| Course weight (optional, P3) | 1 per admission | E.g. a short course counts 0.5 |
| Leaderboard visible to staff | off | Shows names and admission counts only, never money |

### 1.2 Plans (the level tables)
A plan is one table like the ones in the proposal. A program can have several plans. Typically there are two: **Executive** and **Team Leader**.

- **Basis**: *own admissions* (executive) or *team admissions* (leader). For leader plans the admin also decides whether the leader's own admissions are added to the team total (default: **no**, matching the proposal: "combined performance of their two sales executives").
- **Levels**: icon, name, minimum admissions, incentive amount. Example: Rising Star 3 → ₹500 … Super Champion 40 → ₹85,000.
- **How the money is calculated**: **highest level reached** (as written in the proposal: "cumulative milestone, not stacked"). Optional: "₹X per admission above the top level".
- **Fixed salary** is only shown, never edited here. It comes from the employee's CTC, and only to people allowed to see pay.
- A plan is **copied onto each month when that month starts**, so if the admin edits a plan mid-month, the change applies from the next month. Nobody's target moves under them.

### 1.3 Teams
Team name, a leader (an employee), and members (employees). Changes take effect from a date the admin picks, with the current month as the default. An employee belongs to at most one team at a time.

### 1.4 Participants (who is eligible)
The admin adds an employee to the program and picks:
- plan (Executive / Team Leader)
- team
- start date
- optionally a custom table, so one person can have different levels
- status: **active / paused / removed**

**Eligibility checks** run before adding, and the admin can override them with a reason:
- the employee is active or on probation, and not on notice or exited
- the employee has a portal login, which is needed to see earnings
- the employee **has accepted the current terms**. Until they accept, admissions are still recorded but show as "Terms not accepted", and payout is blocked

Mid-month joiner: the default is full targets. Option: pro-rata (targets × days remaining ÷ days in month, rounded up).

### 1.5 Admission credits (the ledger)
This is the core record, one row per admission.

| Field | Notes |
|---|---|
| Source | `lead` (automatic) or `manual` (walk-in, referral, old record) |
| Lead, student, course | linked |
| Course fee, fee received so far | read from the Fee module |
| Credit to | one or more employees with a share (100 %, or 50/50) |
| Counts in month | **the month the minimum fee was received**, not the month it was approved. This stops people holding admissions back to jump a level next month |
| Status | see below |
| History | every change: who, when, why |

**Status flow**

```
Enrolled ──► Waiting for fee ──► Waiting for approval ──► On hold (N days) ──► Confirmed ──► Paid
                                     │                        │
                                     └──► Rejected (reason)    └──► Reversed (refund / dropout in hold)
```

- **Automatic creation**: when a lead reaches Enrolled (`milestones.enrolledAt`), a credit is created for the lead owner as *Waiting for fee*. When the student's Fee record reaches the minimum, it moves to *Waiting for approval*. This hooks into the Fee save, the same way Refer & Earn does.
- **Approval**: the admin sees a queue with student, course, fee received, credited to, and lead history. They can approve, reject with a reason, or change or split the credit before approving.
- **Hold**: a refund recorded on the Fee, or a student marked dropped, during the hold moves the credit to *Reversed* and recalculates that month.
- **After the hold**: confirmed and locked. A refund after this does not take money back (owner decision).

### 1.6 Monthly statement and payout
For each participant and month: admissions counted, level reached, incentive amount, plus or minus manual adjustments with a reason, and the final payable amount.

1. Month runs. Numbers are live.
2. Cut-off day: the admin finishes approvals, then clicks **Close month**. Statements are locked.
3. As each admission's hold ends, the statement shows "₹X confirmed / ₹Y still on hold".
4. The admin marks it **Paid** (date and reference), usually with salary, and can **export a CSV** for payroll.

Because the level is decided by the count, a reversed admission during the hold can drop someone a level. The statement then recalculates and shows why ("Level dropped Silver → Bronze: 1 admission reversed (refund)").

## 2. What each person sees

### 2.1 Employee portal: "My Incentives"
Built to motivate, so progress comes first.

- **Big card**: current level badge, *"7 admissions this month"*, and a progress bar to the next level. Example: *"1 more admission → Gold, earn ₹8,000 (+₹3,000)"*. Days left in the month.
- **Earnings this month**: Confirmed ₹ · On hold ₹ (with the date each unlocks) · Waiting for approval ₹ · Waiting for fee (count).
- **Level ladder**: every level, with the reached ones ticked and the next one highlighted.
- **My admissions**: each one with status and the reason if rejected or reversed.
- **History**: last 12 months with level, amount and paid status.
- **Team leader extra**: the team total, the leader's own level, and each member's count and progress. Members' money is not shown, only counts.
- **Leaderboard** (if the admin turns it on): ranks by admissions, with no money shown.
- **Terms**: read and accept (with a timestamp and the version). They are shown again whenever the version changes.

### 2.2 Admin: Employees → Incentives
Tabs: **Overview** (this month: total admissions, total payable, per team) · **Approvals** (queue) · **Participants** · **Teams** · **Plans** · **Statements & payouts** · **Settings & terms**.

### 2.3 Notifications (P2)
Bell, and optionally WhatsApp:
- admission approved / rejected
- **level up** ("You reached Silver: ₹5,000 unlocked")
- "2 days left, 1 admission away from Gold"
- month closed and statement ready
- payout done

## 3. Draft terms and conditions (admin edits this text)

1. **Eligibility.** Only employees added to the program by management are eligible. Joining is at management's discretion and can be paused or ended at any time.
2. **What counts.** An admission counts only when the student is enrolled in an eligible course, the minimum fee of ₹____ has been received by the institute, and management has approved it. Management's decision on whether an admission counts is final.
3. **Credit.** Credit normally goes to the counsellor who owns the lead in the CRM at the time of enrollment. Where more than one person worked on an admission, management may split or reassign the credit. Disputes must be raised within 7 days of the month closing.
4. **Month.** An admission belongs to the month in which the minimum fee was received. Approvals close on the ___ of the following month.
5. **Hold and refunds.** Each incentive is held for ___ days after approval. If the student receives a refund, cancels or drops out during this time, the admission is removed and that month's incentive is recalculated, which may lower the level reached.
6. **Calculation.** Incentive is paid on the highest level reached in the month as per the plan in force on the first day of that month. Levels are not added together.
7. **Payment.** Confirmed incentives are paid with the following month's salary, subject to applicable taxes (TDS). Incentive is not part of fixed salary or CTC.
8. **Leaving.** An employee who resigns or is terminated receives incentives that were confirmed before the last working day. Admissions still on hold on that date are forfeited / settled in full and final *(management chooses one)*.
9. **Misconduct.** Fake admissions, fee manipulation, misrepresentation to students, or poaching another counsellor's leads will result in forfeiture of incentives and disciplinary action.
10. **Changes.** Management may change these terms or the plan with notice. Changes apply from the next month and need re-acceptance.

## 4. Data model (new collections)

- `incentiveprograms`: tenant, name, status, settings, terms `{ version, text }`
- `incentiveplans`: program, name, basis (`own` | `team`), includeLeaderOwn, levels[], perExtraAdmission
- `incentiveteams`: program, name, leaderEmployeeId, members[] (with effective from/to)
- `incentiveparticipants`: program, employeeId, planId, teamId, startDate, status, overrideReason, termsAccepted `{ version, at, ip }`
- `incentivecredits`: the ledger (section 1.5), with `history[]`
- `incentivestatements`: program, employeeId, month, planSnapshot, counts, level, amount, adjustments[], status (`open` | `closed` | `paid`), paidAt, paidRef

New permissions: `manage_incentives`, `approve_incentives`. Seeing your own statement needs only a portal login.

## 5. Phases

| Phase | Contents |
|---|---|
| **P1** ✅ | Program + settings + terms, plans & levels, teams, participants + terms acceptance, credit ledger (auto from lead + Fee, manual entry), approval queue, hold & reversal, **My Incentives** page with live progress |
| **P2** ✅ | Month close, statements, adjustments, mark paid, CSV export, notifications (team leader view and leaderboard shipped in P1) |
| **P3** | Course weights, pro-rata joiners, attendance-based eligibility, full and final handling on exit |

## 6. How P1 behaves (details worth knowing)

- Admissions are picked up only for leads whose **owner** (`assignedTo`) is an **active** participant whose start date is on or before the enrollment day. Paused people get nothing new; leads of people outside the program are added by hand.
- The student behind a lead: `convertedStudentId`, else a STUDENT user with the same last 10 phone digits. Fee = all of that student's Fee records (payments net of refunds; `paidAmount` is the cap).
- Admissions added by hand without a lead skip the fee check (the admin vouches) and go straight to approval; only the hold runs.
- Credit split: 2–4 people, shares add up to 100 %; a 50 % share counts as 0.5 admission.
- Confirmed and on-hold money: earned = level amount for approved (on hold + confirmed); confirmed = level amount for confirmed only; on hold = the difference.
- Team leaders see members' admission counts, never their money. Leaderboard (off by default) shows counts only.
- Not built yet (P3): course weights, pro-rata joiners, per-person custom tables, attendance-based eligibility, full-and-final on exit.

## 6b. How P2 behaves

- **Payouts tab** (`server/src/services/incentivePayoutService.ts`). A month can be closed only after it ends, and only when none of its admissions wait for approval. Closing writes one `incentivestatements` row per person (removed people only if they earned something) holding the level table and, for leaders, the team members **as they were**; and an `incentivemonthcloses` row.
- A closed month takes nothing new: a fee that lands in it later (or a reopened admission) counts in the **next open month** (`openMonthFor`). Credit cannot be moved inside a closed month.
- **Due = confirmed money + adjustments − paid.** Money still on hold becomes due as holds end. A refund in the hold after the close lowers the level; the statement says so ("Level dropped …"). Confirmed money never goes down, so nobody can be paid more than earned.
- **Adjustments**: bonus (+) or deduction (−) with a reason the person sees; a deduction may not take the month below what is already paid.
- **Payments**: record per person (any amount up to due) or for everyone selected (each their due), with date + reference. Refused for people who never accepted the terms. "Undo last payment" for mistakes (logged). A month with payments cannot be reopened.
- **CSV for payroll**: code, name, plan, admissions, level, earned, confirmed, on hold, adjustments, paid, due, terms accepted, note (formula-safe).
- **Notifications** (bell, link `/employee#incentives`): new admission picked up, fee received → waiting approval, approved (with hold date), level up, rejected / reversed (with reason), statement ready, bonus / deduction, paid; and in the last 3 days of a month (after 11 am IST, once a day per program) "N admission(s) from <level>" for people 1–2 away.
- **Portal**: a closed month shows its statement (level, earned, bonuses/deductions, payments, due); earlier months show paid / due / open.

## 7. Still open (defaults used until the owner says otherwise)

- Leader's own admissions count in the team total → **no** (switch per plan)
- Exit with admissions on hold → **forfeit**
- Leaderboard → **off**
- Minimum fee → **₹10,000** (admin changes it in settings)
