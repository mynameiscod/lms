import React, { useCallback, useEffect, useState } from 'react';
import { incentivesApi, incErr, inr, num, monthLabel, istMonthNow, shiftMonth, Overview, Program } from '../../../api/incentivesApi';

export const MonthPicker: React.FC<{ month: string; onChange: (m: string) => void }> = ({ month, onChange }) => (
  <div className="inc-month">
    <button type="button" className="emp-btn ghost sm" onClick={() => onChange(shiftMonth(month, -1))} aria-label="Previous month">‹</button>
    <b>{monthLabel(month)}</b>
    <button type="button" className="emp-btn ghost sm" onClick={() => onChange(shiftMonth(month, 1))} disabled={month >= istMonthNow()} aria-label="Next month">›</button>
  </div>
);

const OverviewTab: React.FC<{ program: Program; onOpen: (tab: string) => void }> = ({ program, onOpen }) => {
  const [month, setMonth] = useState(istMonthNow());
  const [data, setData] = useState<Overview | null>(null);
  const [err, setErr] = useState('');
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    try { setData(await incentivesApi.overview(program._id, month)); setErr(''); } catch (e) { setErr(incErr(e)); }
  }, [program._id, month]);
  useEffect(() => { load(); }, [load]);

  const sync = async () => {
    setSyncing(true);
    try { const r = await incentivesApi.sync(program._id); await load(); window.alert(`Checked leads and fees: ${r.created} new admission(s), ${r.moved} moved on.`); } catch (e) { setErr(incErr(e)); } finally { setSyncing(false); }
  };

  if (!data) return err ? <div className="emp-msg err">{err}</div> : <div className="emp-empty">Loading…</div>;
  const t = data.totals;

  return (
    <>
      {program.status === 'draft' && <div className="emp-msg info">This program is a draft. Set the plans, add people and teams, check the terms, then click <b>Switch on</b>.</div>}
      <div className="inc-toolbar">
        <MonthPicker month={month} onChange={setMonth} />
        {program.status === 'active' && <button type="button" className="emp-btn ghost sm" onClick={sync} disabled={syncing}>{syncing ? 'Checking…' : '↻ Check leads & fees now'}</button>}
      </div>
      {err && <div className="emp-msg err">{err}</div>}

      <div className="emp-grid c4 inc-stats">
        <div className="emp-stat"><b>{num(t.admissions)}</b><span>Approved admissions in {monthLabel(month)}</span></div>
        <div className="emp-stat"><b>{inr(t.payable)}</b><span>Incentive earned ({inr(t.confirmed)} confirmed)</span></div>
        <button type="button" className={`emp-stat inc-stat-btn ${t.waitingApproval ? 'attn' : ''}`} onClick={() => onOpen('admissions')}><b>{t.waitingApproval}</b><span>Waiting for your approval (all months)</span></button>
        <div className="emp-stat"><b>{t.waitingFee}</b><span>Enrolled, waiting for the minimum fee</span></div>
      </div>
      {t.termsPending > 0 && <div className="emp-msg info">{t.termsPending} person(s) have not accepted the current terms yet. They see the terms when they open their portal.</div>}

      <div className="emp-card">
        <h3 className="inc-h3">People</h3>
        {!data.rows.length ? <div className="emp-empty">Nobody is in this program yet. <button type="button" className="emp-btn sm" onClick={() => onOpen('people')}>Add people</button></div> : (
          <div className="emp-table-wrap">
            <table className="emp-table">
              <thead><tr><th>Person</th><th>Plan</th><th>Team</th><th className="num">Admissions</th><th className="num">Waiting approval</th><th>Level</th><th>Next</th><th className="num">Earned</th><th className="num">Confirmed</th></tr></thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.employeeId} className={r.status !== 'active' ? 'inc-dim' : ''}>
                    <td><b>{r.name}</b>{!r.termsOk && <div><span className="emp-badge amber">Terms not accepted</span></div>}{r.status === 'paused' && <div><span className="emp-badge grey">Paused</span></div>}</td>
                    <td>{r.planName}{r.basis === 'team' && <div className="emp-muted" style={{ fontSize: 11.5 }}>team admissions</div>}</td>
                    <td>{r.teamName || '—'}</td>
                    <td className="num"><b>{num(r.count)}</b></td>
                    <td className="num">{r.pending ? num(r.pending) : '—'}</td>
                    <td>{r.levelName || <span className="emp-muted">Not yet</span>}</td>
                    <td className="emp-muted" style={{ fontSize: 12.5 }}>{r.next || 'Top level'}</td>
                    <td className="num">{inr(r.amount)}</td>
                    <td className="num">{inr(r.confirmedAmount)}{r.onHoldAmount > 0 && <div className="emp-muted" style={{ fontSize: 11.5 }}>{inr(r.onHoldAmount)} on hold</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {data.teams.length > 0 && (
        <div className="emp-card">
          <h3 className="inc-h3">Teams</h3>
          <div className="emp-table-wrap">
            <table className="emp-table">
              <thead><tr><th>Team</th><th>Leader</th><th className="num">Members</th><th className="num">Team admissions</th><th className="num">Waiting approval</th></tr></thead>
              <tbody>{data.teams.map((tm) => <tr key={tm.name}><td><b>{tm.name}</b></td><td>{tm.leaderName || '—'}</td><td className="num">{tm.members}</td><td className="num"><b>{num(tm.count)}</b></td><td className="num">{tm.pending ? num(tm.pending) : '—'}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      )}
      <p className="emp-hint">"Earned" counts approved admissions (on hold + confirmed). Confirmed money is the part whose hold is over. Approvals for a month should be finished by day {program.settings.cutoffDay} of the next month.</p>
    </>
  );
};

export default OverviewTab;
