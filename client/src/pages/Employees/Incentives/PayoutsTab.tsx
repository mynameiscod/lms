import React, { useCallback, useEffect, useState } from 'react';
import { incentivesApi, incErr, inr, num, monthLabel, istMonthNow, shiftMonth, fmtDay, PayoutView, Program, StatementRow } from '../../../api/incentivesApi';
import { MonthPicker } from './OverviewTab';

type OpenView = Extract<PayoutView, { closed: false }>;
type ClosedView = Extract<PayoutView, { closed: true }>;

const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

/** Pay one person (amount optional, defaults to what is due) or everyone selected (what each is due). */
const PayModal: React.FC<{ program: Program; rows: StatementRow[]; onClose: () => void; onDone: (msg: string) => void }> = ({ program, rows, onClose, onDone }) => {
  const one = rows.length === 1 ? rows[0] : null;
  const [amount, setAmount] = useState(one ? String(one.due) : '');
  const [paidOn, setPaidOn] = useState(today());
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const total = one ? Number(amount) || 0 : rows.reduce((s, r) => s + r.due, 0);
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const r = await incentivesApi.pay(program._id, rows.map((x) => x._id), { amount: one ? Number(amount) : '', paidOn, ref });
      onDone(`${r.paid} payment(s) recorded, ${inr(r.total)} in all.${r.skipped.length ? ` ${r.skipped.length} skipped: ${r.skipped[0].reason}.` : ''}`);
    } catch (e) { setErr(incErr(e)); } finally { setBusy(false); }
  };
  return (
    <div className="emp-modal-back" role="dialog" aria-modal="true" aria-label="Record payment">
      <div className="emp-modal">
        <h2>{one ? `Pay ${one.name}` : `Pay ${rows.length} people`}</h2>
        {err && <div className="emp-msg err">{err}</div>}
        {one ? (
          <div className="emp-field"><label htmlFor="py-amt">Amount (₹) · {inr(one.due)} due</label><input id="py-amt" type="number" min={1} max={one.due} className="emp-input" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
        ) : <p>Each person is paid what they are due: <b>{inr(total)}</b> in all. People who have not accepted the terms are skipped.</p>}
        <div className="emp-grid c2">
          <div className="emp-field"><label htmlFor="py-on">Paid on</label><input id="py-on" type="date" className="emp-input" value={paidOn} max={today()} onChange={(e) => setPaidOn(e.target.value)} /></div>
          <div className="emp-field"><label htmlFor="py-ref">Reference (salary run, UTR…)</label><input id="py-ref" className="emp-input" value={ref} onChange={(e) => setRef(e.target.value)} /></div>
        </div>
        <p className="emp-hint">This only records the payment. It doesn't move money. Each person gets a notification.</p>
        <div className="inc-modal-actions">
          <button type="button" className="emp-btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="emp-btn good" onClick={save} disabled={busy || !(total > 0)}>{busy ? 'Saving…' : `Record ${inr(total)} paid`}</button>
        </div>
      </div>
    </div>
  );
};

const AdjustModal: React.FC<{ program: Program; row: StatementRow; onClose: () => void; onDone: () => void }> = ({ program, row, onClose, onDone }) => {
  const [kind, setKind] = useState<'bonus' | 'deduct'>('bonus');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    setBusy(true); setErr('');
    try { await incentivesApi.adjust(program._id, row._id, (kind === 'bonus' ? 1 : -1) * Math.abs(Number(amount)), reason); onDone(); } catch (e) { setErr(incErr(e)); } finally { setBusy(false); }
  };
  return (
    <div className="emp-modal-back" role="dialog" aria-modal="true" aria-label="Adjustment">
      <div className="emp-modal">
        <h2>Adjust {row.name}'s {monthLabel(row.month)}</h2>
        {err && <div className="emp-msg err">{err}</div>}
        <div className="inc-seg">
          <button type="button" className={kind === 'bonus' ? 'on' : ''} onClick={() => setKind('bonus')}>Bonus (+)</button>
          <button type="button" className={kind === 'deduct' ? 'on' : ''} onClick={() => setKind('deduct')}>Deduction (−)</button>
        </div>
        <div className="emp-field"><label htmlFor="aj-amt">Amount (₹)</label><input id="aj-amt" type="number" min={1} className="emp-input" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
        <div className="emp-field"><label htmlFor="aj-why">Reason (the person sees it)</label><input id="aj-why" className="emp-input" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
        <div className="inc-modal-actions">
          <button type="button" className="emp-btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="emp-btn" onClick={save} disabled={busy || !(Number(amount) > 0) || !reason.trim()}>{busy ? 'Saving…' : 'Add adjustment'}</button>
        </div>
      </div>
    </div>
  );
};

const PayoutsTab: React.FC<{ program: Program; canManage: boolean; onOpen: (tab: string) => void }> = ({ program, canManage, onOpen }) => {
  const [month, setMonth] = useState(shiftMonth(istMonthNow(), -1));
  const [v, setV] = useState<PayoutView | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [paying, setPaying] = useState<StatementRow[] | null>(null);
  const [adjusting, setAdjusting] = useState<StatementRow | null>(null);
  const [openRow, setOpenRow] = useState('');

  const load = useCallback(async () => {
    try { setV(await incentivesApi.payouts(program._id, month)); setErr(''); setPicked(new Set()); } catch (e) { setErr(incErr(e)); }
  }, [program._id, month]);
  useEffect(() => { setV(null); load(); }, [load]);

  const close = async () => {
    if (!window.confirm(`Close ${monthLabel(month)}? Each person gets a locked statement and a notification. Admissions whose fee arrives later count in the next month.`)) return;
    setBusy(true);
    try { const r = await incentivesApi.closeMonth(program._id, month); setMsg(`${monthLabel(month)} closed: ${r.statements} statement(s).`); load(); } catch (e) { setErr(incErr(e)); } finally { setBusy(false); }
  };
  const reopen = async () => {
    if (!window.confirm(`Reopen ${monthLabel(month)}? The statements are deleted and the month counts live again.`)) return;
    try { await incentivesApi.reopenMonth(program._id, month); setMsg(`${monthLabel(month)} reopened.`); load(); } catch (e) { setErr(incErr(e)); }
  };
  const undo = async (r: StatementRow) => {
    if (!window.confirm(`Remove the last payment (${inr(r.payments[r.payments.length - 1].amount)}) for ${r.name}? Use this only for a payment recorded by mistake.`)) return;
    try { await incentivesApi.undoPayment(program._id, r._id); load(); } catch (e) { setErr(incErr(e)); }
  };

  const ov = v && !v.closed ? (v as OpenView) : null;
  const cv = v && v.closed ? (v as ClosedView) : null;

  return (
    <>
      <div className="inc-toolbar">
        <MonthPicker month={month} onChange={setMonth} />
        {cv && (
          <div className="emp-row">
            <button type="button" className="emp-btn ghost sm" onClick={() => incentivesApi.exportCsv(program._id, month).catch((e) => setErr(incErr(e)))}>⬇ CSV for payroll</button>
            {canManage && cv.canReopen && <button type="button" className="emp-btn ghost sm" onClick={reopen}>Reopen month</button>}
          </div>
        )}
      </div>
      {msg && <div className="emp-msg ok">{msg}</div>}
      {err && <div className="emp-msg err">{err}</div>}
      {!v ? <div className="emp-empty">Loading…</div> : ov ? (
        <div className="emp-card">
          <h3 className="inc-h3">{monthLabel(month)} is open</h3>
          {!ov.monthEnded ? <p>This month has not ended yet. Close it after the month ends, once its admissions are approved (by day {program.settings.cutoffDay} of next month).</p>
            : ov.waitingApproval ? <div className="emp-msg info">{ov.waitingApproval} admission(s) of this month still wait for approval. <button type="button" className="emp-btn sm" onClick={() => onOpen('admissions')}>Review them</button></div>
            : <p>Ready to close. Closing gives everyone a locked statement for {monthLabel(month)}.</p>}
          {ov.preview.length > 0 && (
            <div className="emp-table-wrap">
              <table className="emp-table">
                <thead><tr><th>Person</th><th className="num">Admissions</th><th>Level</th><th className="num">Earned</th><th className="num">Confirmed</th></tr></thead>
                <tbody>{ov.preview.map((r) => <tr key={r.employeeId}><td>{r.name}</td><td className="num">{num(r.count)}</td><td>{r.levelName || '—'}</td><td className="num">{inr(r.amount)}</td><td className="num">{inr(r.confirmedAmount)}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          {canManage && <button type="button" className="emp-btn" style={{ marginTop: 12 }} disabled={!ov.canClose || busy} onClick={close}>{busy ? 'Closing…' : `Close ${monthLabel(month)}`}</button>}
        </div>
      ) : (
        <>
          <div className="emp-grid c4 inc-stats">
            <div className="emp-stat"><b>{inr(cv!.totals.earned)}</b><span>Earned in {monthLabel(month)}</span></div>
            <div className="emp-stat"><b>{inr(cv!.totals.onHold)}</b><span>Still on hold</span></div>
            <div className="emp-stat"><b className="inc-green">{inr(cv!.totals.paid)}</b><span>Paid</span></div>
            <div className="emp-stat"><b className="inc-amber">{inr(cv!.totals.due)}</b><span>Due now</span></div>
          </div>
          <div className="emp-card">
            <div className="emp-row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <span className="emp-muted" style={{ fontSize: 12.5 }}>Closed {fmtDay(cv!.closedAt)} by {cv!.closedByName}. Due = confirmed money + adjustments − paid. Money on hold becomes due when its hold ends.</span>
              {canManage && picked.size > 0 && <button type="button" className="emp-btn good" onClick={() => setPaying(cv!.rows.filter((r) => picked.has(r._id)))}>Pay {picked.size} selected</button>}
            </div>
            {!cv!.rows.length ? <div className="emp-empty">No statements.</div> : (
              <div className="emp-table-wrap">
                <table className="emp-table">
                  <thead>
                    <tr>
                      {canManage && <th style={{ width: 30 }}><input type="checkbox" aria-label="Select everyone with money due" checked={picked.size > 0 && picked.size === cv!.rows.filter((r) => r.due > 0).length} onChange={(e) => setPicked(e.target.checked ? new Set(cv!.rows.filter((r) => r.due > 0).map((r) => r._id)) : new Set())} /></th>}
                      <th>Person</th><th className="num">Admissions</th><th>Level</th><th className="num">Earned</th><th className="num">On hold</th><th className="num">Adjust.</th><th className="num">Paid</th><th className="num">Due</th>{canManage && <th />}
                    </tr>
                  </thead>
                  <tbody>
                    {cv!.rows.map((r) => (
                      <React.Fragment key={r._id}>
                        <tr className="click" onClick={() => setOpenRow(openRow === r._id ? '' : r._id)}>
                          {canManage && <td onClick={(e) => e.stopPropagation()}>{r.due > 0 && <input type="checkbox" aria-label={`Select ${r.name}`} checked={picked.has(r._id)} onChange={(e) => { const n = new Set(picked); if (e.target.checked) n.add(r._id); else n.delete(r._id); setPicked(n); }} />}</td>}
                          <td><b>{r.name}</b><div className="emp-muted" style={{ fontSize: 12 }}>{r.code} · {r.planName}</div>{!r.termsOk && <span className="emp-badge amber">Terms not accepted</span>}{r.note && <div className="inc-bad" style={{ fontSize: 11.5 }}>{r.note}</div>}</td>
                          <td className="num">{num(r.count)}</td>
                          <td>{r.levelName || '—'}</td>
                          <td className="num">{inr(r.earned)}</td>
                          <td className="num">{r.onHoldAmount ? inr(r.onHoldAmount) : '—'}</td>
                          <td className="num">{r.adjustmentsTotal ? `${r.adjustmentsTotal > 0 ? '+' : '−'}${inr(Math.abs(r.adjustmentsTotal))}` : '—'}</td>
                          <td className="num">{r.paid ? inr(r.paid) : '—'}</td>
                          <td className="num"><b>{r.due ? inr(r.due) : r.settled ? <span className="emp-badge green">Settled</span> : '—'}</b></td>
                          {canManage && (
                            <td className="inc-actions" onClick={(e) => e.stopPropagation()}>
                              {r.due > 0 && <button type="button" className="emp-btn good sm" onClick={() => setPaying([r])}>Pay</button>}
                              <button type="button" className="emp-btn ghost sm" onClick={() => setAdjusting(r)}>Adjust</button>
                            </td>
                          )}
                        </tr>
                        {openRow === r._id && (
                          <tr className="inc-detail-row">
                            <td colSpan={canManage ? 10 : 8}>
                              <div className="emp-grid c2">
                                <div>
                                  <b>Adjustments</b>
                                  {!r.adjustments.length ? <p className="emp-muted">None.</p> : <ul className="inc-history">{r.adjustments.map((a, i) => <li key={i}>{a.amount ? `${a.amount > 0 ? '+' : '−'}${inr(Math.abs(a.amount))} · ` : ''}{a.reason} <span className="emp-muted">· {a.byName} · {fmtDay(a.at)}</span></li>)}</ul>}
                                </div>
                                <div>
                                  <b>Payments</b>
                                  {!r.payments.length ? <p className="emp-muted">None yet.</p> : <ul className="inc-history">{r.payments.map((p, i) => <li key={i}>{inr(p.amount)} on {p.paidOn}{p.ref ? ` · ${p.ref}` : ''} <span className="emp-muted">· {p.byName}</span></li>)}</ul>}
                                  {canManage && r.payments.length > 0 && <button type="button" className="emp-btn ghost sm" onClick={() => undo(r)}>Undo last payment</button>}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
      {paying && <PayModal program={program} rows={paying} onClose={() => setPaying(null)} onDone={(m) => { setPaying(null); setMsg(m); load(); }} />}
      {adjusting && <AdjustModal program={program} row={adjusting} onClose={() => setAdjusting(null)} onDone={() => { setAdjusting(null); load(); }} />}
    </>
  );
};

export default PayoutsTab;
