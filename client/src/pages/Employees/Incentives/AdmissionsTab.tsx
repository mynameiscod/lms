import React, { useCallback, useEffect, useState } from 'react';
import {
  incentivesApi, incErr, inr, monthLabel, fmtDay, STATUS, Credit, CreditTo, CreditStatus, LeadHit, Participant, Program,
} from '../../../api/incentivesApi';

const FILTERS: { key: string; label: string; attn?: boolean }[] = [
  { key: 'waiting_approval', label: 'Waiting for approval', attn: true },
  { key: 'waiting_fee', label: 'Waiting for fee' },
  { key: 'on_hold', label: 'On hold' },
  { key: 'confirmed,paid', label: 'Confirmed' },
  { key: 'rejected,reversed', label: 'Rejected / reversed' },
  { key: '', label: 'All' },
];

/** Who gets the credit: one person at 100 %, or a split. Only people in the program can be picked. */
const CreditEditor: React.FC<{ people: Participant[]; value: CreditTo[]; onChange: (v: CreditTo[]) => void }> = ({ people, value, onChange }) => {
  const total = value.reduce((s, c) => s + (Number(c.share) || 0), 0);
  const set = (i: number, patch: Partial<CreditTo>) => onChange(value.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const split = () => {
    const next = [...value, { employeeId: '', share: 0 }];
    const each = Math.floor(100 / next.length);
    onChange(next.map((c, i) => ({ ...c, share: i === 0 ? 100 - each * (next.length - 1) : each })));
  };
  return (
    <div className="inc-credit-ed">
      {value.map((c, i) => (
        <div key={i} className="inc-credit-row">
          <select className="emp-select" value={c.employeeId} onChange={(e) => set(i, { employeeId: e.target.value })} aria-label="Person">
            <option value="">Choose…</option>
            {people.filter((p) => p.status !== 'removed').map((p) => <option key={p.employeeId} value={p.employeeId}>{p.name}{p.status === 'paused' ? ' (paused)' : ''}</option>)}
          </select>
          <input className="emp-input" type="number" min={1} max={100} value={c.share} onChange={(e) => set(i, { share: Number(e.target.value) })} aria-label="Share %" />
          <span>%</span>
          {value.length > 1 && <button type="button" className="emp-btn ghost sm" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove">✕</button>}
        </div>
      ))}
      <div className="emp-row" style={{ justifyContent: 'space-between' }}>
        {value.length < 4 ? <button type="button" className="emp-btn ghost sm" onClick={split}>+ Split with someone</button> : <span />}
        <span className={total === 100 ? 'emp-muted' : 'inc-bad'}>Total {total}%{total !== 100 ? ' (must be 100%)' : ''}</span>
      </div>
    </div>
  );
};

const CreditModal: React.FC<{ program: Program; credit: Credit; people: Participant[]; canApprove: boolean; onClose: () => void; onDone: () => void }> = ({ program, credit, people, canApprove, onClose, onDone }) => {
  const [creditTo, setCreditTo] = useState<CreditTo[]>(credit.creditTo.map((c) => ({ employeeId: String(c.employeeId), share: c.share })));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const open = ['waiting_fee', 'waiting_approval', 'on_hold'].includes(credit.status);
  const changed = JSON.stringify(creditTo) !== JSON.stringify(credit.creditTo.map((c) => ({ employeeId: String(c.employeeId), share: c.share })));
  const st = STATUS[credit.status];

  const act = async (fn: () => Promise<any>) => {
    setBusy(true); setErr('');
    try { await fn(); onDone(); } catch (e) { setErr(incErr(e)); } finally { setBusy(false); }
  };

  return (
    <div className="emp-modal-back" role="dialog" aria-modal="true" aria-label="Admission">
      <div className="emp-modal inc-modal-wide">
        <div className="emp-row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>{credit.studentName || 'Admission'}</h2>
          <span className={`emp-badge ${st.tone}`}>{st.label}</span>
        </div>
        <div className="inc-kv">
          <span>Course</span><b>{credit.courseName || '—'}</b>
          <span>Phone</span><b>{credit.phone || '—'}</b>
          <span>Source</span><b>{credit.source === 'lead' ? 'CRM lead' : 'Added by hand'}</b>
          <span>Enrolled</span><b>{fmtDay(credit.enrolledAt) || '—'}</b>
          <span>Fee received</span><b>{inr(credit.feeReceived)}{credit.feeThreshold ? ` of ${inr(credit.feeThreshold)} minimum` : ''}{credit.courseFee ? ` · course fee ${inr(credit.courseFee)}` : ''}</b>
          <span>Counts in</span><b>{credit.month ? monthLabel(credit.month) : 'Not yet (no minimum fee)'}</b>
          {credit.holdUntil && credit.status === 'on_hold' && <><span>Hold ends</span><b>{fmtDay(credit.holdUntil)}</b></>}
          {credit.reason && <><span>Reason</span><b className="inc-bad">{credit.reason}</b></>}
          {credit.note && <><span>Note</span><b>{credit.note}</b></>}
        </div>
        {err && <div className="emp-msg err">{err}</div>}

        <h3 className="inc-h3">Credit</h3>
        {open && canApprove ? <CreditEditor people={people} value={creditTo} onChange={setCreditTo} /> : (
          <p>{credit.creditTo.map((c) => `${c.name} ${c.share}%`).join(', ') || '—'}</p>
        )}
        {open && canApprove && changed && credit.status !== 'waiting_approval' && (
          <button type="button" className="emp-btn sm" disabled={busy} onClick={() => act(() => incentivesApi.setCreditTo(program._id, credit._id, creditTo))}>Save credit</button>
        )}

        {canApprove && open && (
          <div className="emp-field" style={{ marginTop: 12 }}>
            <label htmlFor="cr-reason">{credit.status === 'on_hold' ? 'Reason to reverse (refund, dropout…)' : 'Reason to reject'}</label>
            <input id="cr-reason" className="emp-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="The person sees this" />
          </div>
        )}

        <h3 className="inc-h3">History</h3>
        <ul className="inc-history">
          {[...credit.history].reverse().map((h, i) => <li key={i}><b>{h.action}</b> · {h.byName} · {fmtDay(h.at)}{h.note ? <div className="emp-muted">{h.note}</div> : null}</li>)}
        </ul>

        <div className="inc-modal-actions">
          <button type="button" className="emp-btn ghost" onClick={onClose} disabled={busy}>Close</button>
          {canApprove && open && <button type="button" className="emp-btn danger" disabled={busy || !reason.trim()} onClick={() => act(() => incentivesApi.reject(program._id, credit._id, reason))}>{credit.status === 'on_hold' ? 'Reverse' : 'Reject'}</button>}
          {canApprove && ['rejected', 'reversed'].includes(credit.status) && <button type="button" className="emp-btn ghost" disabled={busy} onClick={() => act(() => incentivesApi.reopen(program._id, credit._id))}>Reopen</button>}
          {canApprove && credit.status === 'waiting_approval' && (
            <button type="button" className="emp-btn good" disabled={busy} onClick={() => act(() => incentivesApi.approve(program._id, credit._id, changed ? { creditTo } : {}))}>
              Approve{program.settings.holdDays ? ` (hold ${program.settings.holdDays} days)` : ''}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

const AddModal: React.FC<{ program: Program; people: Participant[]; onClose: () => void; onDone: () => void }> = ({ program, people, onClose, onDone }) => {
  const [mode, setMode] = useState<'lead' | 'manual'>('lead');
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<LeadHit[]>([]);
  const [lead, setLead] = useState<LeadHit | null>(null);
  const [f, setF] = useState({ studentName: '', phone: '', courseName: '', courseFee: '', feeReceived: '', feeDate: '' });
  const [creditTo, setCreditTo] = useState<CreditTo[]>([{ employeeId: '', share: 100 }]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (mode !== 'lead' || q.trim().length < 2) { setHits([]); return undefined; }
    const tm = setTimeout(() => { incentivesApi.leadSearch(program._id, q).then(setHits).catch(() => setHits([])); }, 300);
    return () => clearTimeout(tm);
  }, [q, mode, program._id]);

  const save = async () => {
    setBusy(true); setErr('');
    try {
      if (mode === 'lead') {
        if (!lead) throw new Error('Pick the enrolled lead.');
        await incentivesApi.addCredit(program._id, { leadId: lead._id, creditTo, note });
      } else {
        await incentivesApi.addCredit(program._id, { ...f, courseFee: Number(f.courseFee) || 0, feeReceived: Number(f.feeReceived), creditTo, note });
      }
      onDone();
    } catch (e) { setErr(incErr(e)); } finally { setBusy(false); }
  };

  return (
    <div className="emp-modal-back" role="dialog" aria-modal="true" aria-label="Add admission">
      <div className="emp-modal inc-modal-wide">
        <h2>Add an admission</h2>
        <div className="inc-seg">
          <button type="button" className={mode === 'lead' ? 'on' : ''} onClick={() => setMode('lead')}>From a CRM lead</button>
          <button type="button" className={mode === 'manual' ? 'on' : ''} onClick={() => setMode('manual')}>No lead (walk-in, referral)</button>
        </div>
        {err && <div className="emp-msg err">{err}</div>}
        {mode === 'lead' ? (
          <>
            <div className="emp-field"><label htmlFor="ad-q">Find an enrolled lead (name or mobile)</label><input id="ad-q" className="emp-input" value={q} onChange={(e) => { setQ(e.target.value); setLead(null); }} /></div>
            {!lead && hits.length > 0 && (
              <div className="inc-hits">
                {hits.map((h) => (
                  <button type="button" key={h._id} disabled={h.counted} onClick={() => setLead(h)}>
                    <b>{h.name}</b> · {h.phone} · {h.course || '—'} · enrolled {fmtDay(h.enrolledAt)}{h.counted ? ' · already counted' : ''}
                  </button>
                ))}
              </div>
            )}
            {lead && <div className="emp-msg ok">Selected: <b>{lead.name}</b> · {lead.phone}. It then waits for the minimum fee like any other admission.</div>}
          </>
        ) : (
          <div className="emp-grid c2">
            <div className="emp-field"><label htmlFor="ad-n">Student name *</label><input id="ad-n" className="emp-input" value={f.studentName} onChange={(e) => setF({ ...f, studentName: e.target.value })} /></div>
            <div className="emp-field"><label htmlFor="ad-p">Mobile</label><input id="ad-p" className="emp-input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
            <div className="emp-field"><label htmlFor="ad-c">Course</label><input id="ad-c" className="emp-input" value={f.courseName} onChange={(e) => setF({ ...f, courseName: e.target.value })} /></div>
            <div className="emp-field"><label htmlFor="ad-cf">Course fee (₹)</label><input id="ad-cf" type="number" min={0} className="emp-input" value={f.courseFee} onChange={(e) => setF({ ...f, courseFee: e.target.value })} /></div>
            <div className="emp-field"><label htmlFor="ad-fr">Fee received (₹) *</label><input id="ad-fr" type="number" min={0} className="emp-input" value={f.feeReceived} onChange={(e) => setF({ ...f, feeReceived: e.target.value })} /></div>
            <div className="emp-field"><label htmlFor="ad-fd">Date fee received *</label><input id="ad-fd" type="date" className="emp-input" value={f.feeDate} onChange={(e) => setF({ ...f, feeDate: e.target.value })} /><p className="emp-hint">Decides the month it counts in.</p></div>
          </div>
        )}
        <h3 className="inc-h3">Who gets the credit</h3>
        <CreditEditor people={people} value={creditTo} onChange={setCreditTo} />
        <div className="emp-field" style={{ marginTop: 10 }}><label htmlFor="ad-note">Note (optional)</label><input id="ad-note" className="emp-input" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <div className="inc-modal-actions">
          <button type="button" className="emp-btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="emp-btn" onClick={save} disabled={busy}>{busy ? 'Adding…' : 'Add admission'}</button>
        </div>
      </div>
    </div>
  );
};

const AdmissionsTab: React.FC<{ program: Program; canApprove: boolean }> = ({ program, canApprove }) => {
  const [status, setStatus] = useState('waiting_approval');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<Credit[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [people, setPeople] = useState<Participant[]>([]);
  const [open, setOpen] = useState<Credit | null>(null);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await incentivesApi.credits(program._id, { status: status || undefined, search: search.trim() || undefined });
      setRows(r.credits); setCounts(r.counts); setErr(''); setPicked(new Set());
    } catch (e) { setErr(incErr(e)); } finally { setLoading(false); }
  }, [program._id, status, search]);
  useEffect(() => { const tm = setTimeout(load, search ? 300 : 0); return () => clearTimeout(tm); }, [load, search]);
  useEffect(() => { incentivesApi.participants(program._id).then(setPeople).catch(() => undefined); }, [program._id]);

  const countOf = (key: string) => (key ? key.split(',').reduce((n, k) => n + (counts[k] || 0), 0) : Object.values(counts).reduce((n, v) => n + v, 0));
  const approvable = rows.filter((r) => r.status === 'waiting_approval');

  const approveSelected = async () => {
    if (!window.confirm(`Approve ${picked.size} admission(s)? Each goes on hold for ${program.settings.holdDays} days.`)) return;
    try {
      const r = await incentivesApi.approveMany(program._id, [...picked]);
      setMsg(`${r.approved} approved.${r.failed.length ? ` ${r.failed.length} could not be: ${r.failed[0].message}` : ''}`);
      load();
    } catch (e) { setErr(incErr(e)); }
  };

  return (
    <>
      <div className="inc-counts">
        {FILTERS.map((x) => (
          <button key={x.key || 'all'} type="button" className={`inc-count ${status === x.key ? 'on' : ''} ${x.attn && countOf(x.key) ? 'attn' : ''}`} onClick={() => setStatus(x.key)}>
            <b>{countOf(x.key)}</b><span>{x.label}</span>
          </button>
        ))}
      </div>
      <div className="emp-card">
        <div className="emp-row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <input className="emp-input" style={{ maxWidth: 280 }} placeholder="Search student or mobile" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search admissions" />
          <div className="emp-row">
            {canApprove && picked.size > 0 && <button type="button" className="emp-btn good" onClick={approveSelected}>Approve {picked.size} selected</button>}
            {canApprove && <button type="button" className="emp-btn" onClick={() => setAdding(true)}>+ Add admission</button>}
          </div>
        </div>
        {msg && <div className="emp-msg ok">{msg}</div>}
        {err && <div className="emp-msg err">{err}</div>}
        {loading ? <div className="emp-empty">Loading…</div> : !rows.length ? (
          <div className="emp-empty">{status === 'waiting_approval' ? 'Nothing waiting for approval.' : 'Nothing here.'}</div>
        ) : (
          <div className="emp-table-wrap">
            <table className="emp-table">
              <thead>
                <tr>
                  {canApprove && <th style={{ width: 30 }}>{approvable.length > 0 && <input type="checkbox" aria-label="Select all" checked={picked.size === approvable.length} onChange={(e) => setPicked(e.target.checked ? new Set(approvable.map((r) => r._id)) : new Set())} />}</th>}
                  <th>Student</th><th>Course</th><th>Credit to</th><th className="num">Fee received</th><th>Month</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r._id} className="click" onClick={() => setOpen(r)}>
                    {canApprove && (
                      <td onClick={(e) => e.stopPropagation()}>
                        {r.status === 'waiting_approval' && <input type="checkbox" aria-label={`Select ${r.studentName}`} checked={picked.has(r._id)} onChange={(e) => { const n = new Set(picked); if (e.target.checked) n.add(r._id); else n.delete(r._id); setPicked(n); }} />}
                      </td>
                    )}
                    <td><b>{r.studentName || '—'}</b><div className="emp-muted" style={{ fontSize: 12 }}>{r.phone}{r.source === 'manual' ? ' · by hand' : ''}</div></td>
                    <td>{r.courseName || '—'}</td>
                    <td>{r.creditTo.map((c) => <div key={String(c.employeeId)}>{c.name}{c.share !== 100 ? ` · ${c.share}%` : ''}</div>)}</td>
                    <td className="num">{inr(r.feeReceived)}{r.feeThreshold ? <div className="emp-muted" style={{ fontSize: 11.5 }}>min {inr(r.feeThreshold)}</div> : null}</td>
                    <td>{r.month ? monthLabel(r.month) : '—'}</td>
                    <td>
                      <span className={`emp-badge ${STATUS[r.status as CreditStatus].tone}`}>{STATUS[r.status as CreditStatus].label}</span>
                      {r.status === 'on_hold' && r.holdUntil && <div className="emp-muted" style={{ fontSize: 11.5 }}>until {fmtDay(r.holdUntil)}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="emp-hint">Admissions of people in this program appear on their own when their lead is enrolled. They move to approval once the minimum fee is received. Use "Add admission" for walk-ins, referrals, or a lead owned by someone outside the program.</p>
      </div>
      {open && <CreditModal program={program} credit={open} people={people} canApprove={canApprove} onClose={() => setOpen(null)} onDone={() => { setOpen(null); load(); }} />}
      {adding && <AddModal program={program} people={people} onClose={() => setAdding(false)} onDone={() => { setAdding(false); setStatus('waiting_approval'); load(); }} />}
    </>
  );
};

export default AdmissionsTab;
