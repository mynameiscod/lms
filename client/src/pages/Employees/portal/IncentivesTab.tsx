import React, { useCallback, useEffect, useState } from 'react';
import { incentivesApi, incErr, inr, num, monthLabel, istMonthNow, shiftMonth, fmtDay, STATUS, MyProgram, CreditStatus } from '../../../api/incentivesApi';
import '../Incentives/incentives.css';

const TermsCard: React.FC<{ p: MyProgram; onAccepted: () => void }> = ({ p, onAccepted }) => {
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const accept = async () => {
    setBusy(true); setErr('');
    try { await incentivesApi.accept(p.programId, p.terms.version); onAccepted(); } catch (e) { setErr(incErr(e)); } finally { setBusy(false); }
  };
  return (
    <div className="emp-card">
      <h3 className="inc-h3">🏆 {p.programName}</h3>
      <p>{p.acceptedAt ? 'The terms of this program have changed. Please read the new version and accept it to see your earnings again.' : 'You are part of this incentive program. Read the terms and accept them to see your level, earnings and next target.'}</p>
      <div className="inc-terms-read" tabIndex={0} aria-label="Terms and conditions">{p.terms.text}</div>
      {err && <div className="emp-msg err">{err}</div>}
      <label className="inc-check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> I have read and accept these terms (version {p.terms.version}).</label>
      <button type="button" className="emp-btn" disabled={!ok || busy} onClick={accept}>{busy ? 'Saving…' : 'Accept and continue'}</button>
    </div>
  );
};

const ProgramView: React.FC<{ p: MyProgram; month: string; setMonth: (m: string) => void }> = ({ p, month, setMonth }) => {
  const [showTerms, setShowTerms] = useState(false);
  const pr = p.progress!;
  const levels = p.levels || [];
  const prevMin = pr.level?.min || 0;
  const pct = pr.next ? Math.max(0, Math.min(100, ((pr.count - prevMin) / (pr.next.min - prevMin)) * 100)) : 100;
  const isNow = month === istMonthNow();
  const waitingFee = (p.credits || []).filter((c) => c.status === 'waiting_fee').length;
  const unit = p.basis === 'team' ? 'team admission' : 'admission';

  return (
    <>
      <div className="inc-hero">
        <div className="inc-hero-top">
          <div>
            <div className="inc-hero-prog">{p.programName} · {p.planName}{p.participantStatus === 'paused' ? ' · paused' : ''}</div>
            <div className="inc-hero-level">{pr.level ? <>{pr.level.icon} {pr.level.name}</> : 'No level yet'}</div>
            <div className="inc-hero-count"><b>{num(pr.count)}</b> {unit}{pr.count === 1 ? '' : 's'} in {monthLabel(month)}{pr.pending ? ` · ${num(pr.pending)} waiting for approval` : ''}</div>
          </div>
          <div className="inc-month inc-month-light">
            <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">‹</button>
            <span>{monthLabel(month)}</span>
            <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} disabled={isNow} aria-label="Next month">›</button>
          </div>
        </div>
        <div className="inc-bar" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
        <div className="inc-hero-next">
          {pr.next
            ? <><b>{num(pr.next.need)} more {unit}{pr.next.need === 1 ? '' : 's'}</b> → {pr.next.icon} {pr.next.name} · earn {inr(pr.next.amount)}{pr.amount ? ` (+${inr(pr.next.gain)})` : ''}</>
            : <>🎉 You are at the top level!{p.perExtra ? ` Each extra ${unit} adds ${inr(p.perExtra)}.` : ''}</>}
          {isNow && p.daysLeft !== undefined && <span className="inc-days">{p.daysLeft} day{p.daysLeft === 1 ? '' : 's'} left</span>}
        </div>
      </div>

      <div className="emp-stats">
        <div className="emp-stat"><b>{inr(pr.amount)}</b><span>Earned in {monthLabel(month).split(' ')[0]}</span></div>
        <div className="emp-stat"><b className="inc-green">{inr(pr.confirmedAmount)}</b><span>Confirmed</span></div>
        <div className="emp-stat"><b>{inr(pr.onHoldAmount)}</b><span>On hold ({p.settings.holdDays} days after approval)</span></div>
        <div className="emp-stat"><b className="inc-amber">{pr.pendingGain ? `+${inr(pr.pendingGain)}` : '—'}</b><span>If waiting approvals go through</span></div>
      </div>
      {p.statement && (
        <div className="emp-card inc-statement">
          <div className="emp-row" style={{ justifyContent: 'space-between' }}>
            <h3 className="inc-h3" style={{ margin: 0 }}>📄 {monthLabel(month)} statement</h3>
            {p.statement.due > 0 ? <span className="emp-badge amber">{inr(p.statement.due)} due</span> : p.statement.paid > 0 && !p.statement.onHoldAmount ? <span className="emp-badge green">Paid</span> : <span className="emp-badge grey">Closed</span>}
          </div>
          <div className="inc-kv">
            <span>Level</span><b>{p.statement.levelName || 'No level'} · {num(p.statement.count)} admissions</b>
            <span>Earned</span><b>{inr(p.statement.earned)}{p.statement.onHoldAmount ? ` (${inr(p.statement.onHoldAmount)} still on hold)` : ''}</b>
            {p.statement.adjustments.map((a, i) => <React.Fragment key={i}><span>{a.amount > 0 ? 'Bonus' : 'Deduction'}</span><b>{a.amount > 0 ? '+' : '−'}{inr(Math.abs(a.amount))} · {a.reason}</b></React.Fragment>)}
            {p.statement.payments.map((x, i) => <React.Fragment key={`p${i}`}><span>Paid</span><b className="inc-green">{inr(x.amount)} on {x.paidOn}{x.ref ? ` · ${x.ref}` : ''}</b></React.Fragment>)}
          </div>
          {p.statement.note && <p className="inc-bad" style={{ fontSize: 13 }}>{p.statement.note}</p>}
        </div>
      )}
      {waitingFee > 0 && <div className="emp-msg info">{waitingFee} enrolled student{waitingFee === 1 ? ' is' : 's are'} waiting for the minimum fee. Once it's paid, the admission goes for approval.</div>}

      <div className="emp-card">
        <h3 className="inc-h3">Levels</h3>
        <ol className="inc-ladder">
          {levels.map((l) => {
            const reached = pr.count + 1e-9 >= l.min;
            const isNext = pr.next?.name === l.name;
            return (
              <li key={l.name} className={`${reached ? 'done' : ''} ${pr.level?.name === l.name ? 'cur' : ''} ${isNext ? 'next' : ''}`}>
                <span className="inc-ladder-mark">{reached ? '✓' : l.icon || '•'}</span>
                <span className="inc-ladder-name">{l.icon} {l.name}</span>
                <span className="inc-ladder-min">{l.min} {p.basis === 'team' ? 'team ' : ''}admissions</span>
                <span className="inc-ladder-amt">{inr(l.amount)}</span>
              </li>
            );
          })}
        </ol>
        <p className="emp-hint">You earn the amount of the highest level you reach in the month. Levels are not added together.{p.basis === 'team' ? ` Your level counts your team's approved admissions${p.includeLeaderOwn ? ' plus your own' : ''}.` : ''}</p>
      </div>

      {p.team && (
        <div className="emp-card">
          <h3 className="inc-h3">Team {p.team.name}</h3>
          {p.team.isLeader ? (
            !p.team.members.length ? <p className="emp-muted">No members yet.</p> : (
              <table className="emp-table">
                <thead><tr><th>Member</th><th className="num">Admissions</th><th className="num">Waiting approval</th></tr></thead>
                <tbody>{p.team.members.map((m) => <tr key={m.name}><td>{m.name}</td><td className="num"><b>{num(m.count)}</b></td><td className="num">{m.pending ? num(m.pending) : '—'}</td></tr>)}</tbody>
              </table>
            )
          ) : <p>Your team leader is <b>{p.team.leaderName || '—'}</b>.</p>}
        </div>
      )}

      {p.leaderboard && p.leaderboard.length > 0 && (
        <div className="emp-card">
          <h3 className="inc-h3">Leaderboard · {monthLabel(month)}</h3>
          <ol className="inc-board">
            {p.leaderboard.map((r, i) => <li key={`${r.name}-${i}`} className={r.me ? 'me' : ''}><span>{i + 1}</span><span>{r.name}{r.me ? ' (you)' : ''}</span><b>{num(r.count)}</b></li>)}
          </ol>
        </div>
      )}

      <div className="emp-card">
        <h3 className="inc-h3">My admissions</h3>
        {!(p.credits || []).length ? <p className="emp-muted">None in {monthLabel(month)} yet. When a lead you own is enrolled, it shows here.</p> : (
          <div className="inc-my-list">
            {(p.credits || []).map((c) => {
              const st = STATUS[c.status as CreditStatus];
              return (
                <div key={c._id} className="inc-my-row">
                  <div>
                    <b>{c.studentName || '—'}</b>{c.share !== 100 && <span className="emp-muted"> · {c.share}% share</span>}
                    <div className="emp-muted" style={{ fontSize: 12.5 }}>
                      {c.courseName || '—'}
                      {c.status === 'waiting_fee' && c.feeThreshold ? ` · fee ${inr(c.feeReceived)} of ${inr(c.feeThreshold)} minimum` : ''}
                      {c.status === 'on_hold' && c.holdUntil ? ` · confirms on ${fmtDay(c.holdUntil)}` : ''}
                    </div>
                    {c.reason && ['rejected', 'reversed'].includes(c.status) && <div className="inc-bad" style={{ fontSize: 12.5 }}>{c.reason}</div>}
                  </div>
                  <span className={`emp-badge ${st.tone}`}>{st.label}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {(p.history || []).length > 0 && (
        <div className="emp-card">
          <h3 className="inc-h3">Earlier months</h3>
          <table className="emp-table">
            <thead><tr><th>Month</th><th className="num">Admissions</th><th>Level</th><th className="num">Earned</th><th className="num">Paid</th><th /></tr></thead>
            <tbody>{(p.history || []).map((h) => (
              <tr key={h.month} className="click" onClick={() => setMonth(h.month)}>
                <td>{monthLabel(h.month)}</td><td className="num">{num(h.count)}</td><td>{h.levelName || '—'}</td><td className="num">{inr(h.amount)}</td><td className="num">{h.paid ? inr(h.paid) : '—'}</td>
                <td>{!h.closed ? <span className="emp-badge grey">Open</span> : h.due > 0 ? <span className="emp-badge amber">{inr(h.due)} due</span> : h.paid ? <span className="emp-badge green">Paid</span> : <span className="emp-badge grey">Closed</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}

      <p className="emp-hint">
        Accepted the terms (version {p.terms.version}) on {fmtDay(p.acceptedAt)}. <button type="button" className="inc-link" onClick={() => setShowTerms(!showTerms)}>{showTerms ? 'Hide terms' : 'Read the terms'}</button>
      </p>
      {showTerms && <div className="inc-terms-read">{p.terms.text}</div>}
    </>
  );
};

const IncentivesTab: React.FC = () => {
  const [month, setMonth] = useState(istMonthNow());
  const [data, setData] = useState<MyProgram[] | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try { setData((await incentivesApi.mine(month)).programs); setErr(''); } catch (e) { setErr(incErr(e, 'Could not load your incentives')); }
  }, [month]);
  useEffect(() => { load(); }, [load]);

  if (err && !data) return <div className="emp-msg err">{err}</div>;
  if (!data) return <p className="emp-empty">Loading…</p>;
  if (!data.length) return <div className="emp-card emp-empty">You are not part of an incentive program right now.</div>;
  return (
    <div className="inc-portal">
      {err && <div className="emp-msg err">{err}</div>}
      {data.map((p) => (p.accepted && p.progress
        ? <ProgramView key={p.programId} p={p} month={month} setMonth={setMonth} />
        : <TermsCard key={p.programId} p={p} onAccepted={load} />))}
    </div>
  );
};

export default IncentivesTab;
