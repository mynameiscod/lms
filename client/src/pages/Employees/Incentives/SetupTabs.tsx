import React, { useCallback, useEffect, useState } from 'react';
import {
  incentivesApi, incErr, inr, monthLabel, fmtDay, Level, Participant, Person, Plan, Program, Team,
} from '../../../api/incentivesApi';

const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

/* ── People ─────────────────────────────────────────────────────────────────── */

const AddPersonModal: React.FC<{ program: Program; plans: Plan[]; existing: string[]; onClose: () => void; onDone: () => void }> = ({ program, plans, existing, onClose, onDone }) => {
  const [people, setPeople] = useState<Person[]>([]);
  const [employeeId, setEmployeeId] = useState('');
  const [planId, setPlanId] = useState(plans.find((p) => p.basis === 'own')?._id || plans[0]?._id || '');
  const [startDate, setStartDate] = useState(today() > program.startDate ? today() : program.startDate);
  const [check, setCheck] = useState<{ blockers: string[]; warnings: string[] } | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => { incentivesApi.people().then((p) => setPeople(p.filter((x) => !existing.includes(x._id)))).catch(() => undefined); }, [existing]);
  useEffect(() => {
    setCheck(null);
    if (employeeId) incentivesApi.eligibility(program._id, employeeId).then(setCheck).catch((e) => setErr(incErr(e)));
  }, [employeeId, program._id]);

  const add = async () => {
    setBusy(true); setErr('');
    try { await incentivesApi.addParticipant(program._id, { employeeId, planId, startDate, overrideReason: reason }); onDone(); } catch (e) { setErr(incErr(e)); } finally { setBusy(false); }
  };

  return (
    <div className="emp-modal-back" role="dialog" aria-modal="true" aria-label="Add a person">
      <div className="emp-modal">
        <h2>Add a person to the program</h2>
        {err && <div className="emp-msg err">{err}</div>}
        <div className="emp-field"><label htmlFor="ap-emp">Employee</label>
          <select id="ap-emp" className="emp-select" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
            <option value="">Choose…</option>
            {people.map((p) => <option key={p._id} value={p._id}>{p.name} · {p.code}{p.designation ? ` · ${p.designation}` : ''}</option>)}
          </select>
        </div>
        {check?.blockers.map((b) => <div key={b} className="emp-msg err">{b}</div>)}
        {check?.warnings.map((w) => <div key={w} className="emp-msg info">⚠ {w}</div>)}
        {!!check?.warnings.length && !check.blockers.length && (
          <div className="emp-field"><label htmlFor="ap-why">Reason to add anyway *</label><input id="ap-why" className="emp-input" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
        )}
        <div className="emp-field"><label htmlFor="ap-plan">Plan</label>
          <select id="ap-plan" className="emp-select" value={planId} onChange={(e) => setPlanId(e.target.value)}>
            {plans.map((p) => <option key={p._id} value={p._id}>{p.name} ({p.basis === 'team' ? 'team leader: team admissions' : 'own admissions'})</option>)}
          </select>
        </div>
        <div className="emp-field"><label htmlFor="ap-start">Counts their admissions enrolled from</label><input id="ap-start" type="date" className="emp-input" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></div>
        <p className="emp-hint">They must accept the program terms in their employee portal before they see their numbers.</p>
        <div className="inc-modal-actions">
          <button type="button" className="emp-btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="emp-btn" onClick={add} disabled={busy || !employeeId || !planId || !!check?.blockers.length}>{busy ? 'Adding…' : 'Add'}</button>
        </div>
      </div>
    </div>
  );
};

export const PeopleTab: React.FC<{ program: Program; canManage: boolean }> = ({ program, canManage }) => {
  const [rows, setRows] = useState<Participant[] | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try { const [r, p] = await Promise.all([incentivesApi.participants(program._id), incentivesApi.plans(program._id)]); setRows(r); setPlans(p); setErr(''); } catch (e) { setErr(incErr(e)); }
  }, [program._id]);
  useEffect(() => { load(); }, [load]);

  const update = async (r: Participant, body: any, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    try { await incentivesApi.updateParticipant(program._id, r._id, body); load(); } catch (e) { setErr(incErr(e)); }
  };

  return (
    <div className="emp-card">
      <div className="emp-row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <h3 className="inc-h3" style={{ margin: 0 }}>People in this program</h3>
        {canManage && <button type="button" className="emp-btn" onClick={() => setAdding(true)} disabled={!plans.length}>+ Add person</button>}
      </div>
      {err && <div className="emp-msg err">{err}</div>}
      {!rows ? <div className="emp-empty">Loading…</div> : !rows.length ? <div className="emp-empty">Nobody yet. Add your sales executives and team leaders.</div> : (
        <div className="emp-table-wrap">
          <table className="emp-table">
            <thead><tr><th>Person</th><th>Plan</th><th>Team</th><th>From</th><th>Terms</th><th>Status</th>{canManage && <th />}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r._id} className={r.status !== 'active' ? 'inc-dim' : ''}>
                  <td><b>{r.name}</b><div className="emp-muted" style={{ fontSize: 12 }}>{r.code}{r.designation ? ` · ${r.designation}` : ''}{!r.hasLogin ? ' · no portal login' : ''}</div>{r.overrideReason && <div className="emp-muted" style={{ fontSize: 11.5 }}>Added anyway: {r.overrideReason}</div>}</td>
                  <td>
                    {canManage ? (
                      <select className="emp-select" value={r.planId} onChange={(e) => update(r, { planId: e.target.value })} aria-label="Plan">
                        {plans.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                      </select>
                    ) : r.planName}
                  </td>
                  <td>{r.teamName ? `${r.teamName}${r.isLeader ? ' (leader)' : ''}` : '—'}</td>
                  <td>{r.startDate}</td>
                  <td>{r.termsOk ? <span className="emp-badge green">Accepted {fmtDay(r.termsAcceptedAt)}</span> : <span className="emp-badge amber">Not yet</span>}</td>
                  <td><span className={`emp-badge ${r.status === 'active' ? 'green' : 'grey'}`}>{r.status === 'active' ? 'Active' : 'Paused'}</span></td>
                  {canManage && (
                    <td className="inc-actions">
                      {r.status === 'active'
                        ? <button type="button" className="emp-btn ghost sm" onClick={() => update(r, { status: 'paused' }, `Pause ${r.name}? New enrolled leads stop being credited to them until resumed. What they already have stays.`)}>Pause</button>
                        : <button type="button" className="emp-btn ghost sm" onClick={() => update(r, { status: 'active' })}>Resume</button>}
                      <button type="button" className="emp-btn ghost sm" onClick={() => update(r, { status: 'removed' }, `Remove ${r.name} from the program? They also leave their team. Admissions already credited to them stay.`)}>Remove</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {adding && <AddPersonModal program={program} plans={plans} existing={(rows || []).map((r) => r.employeeId)} onClose={() => setAdding(false)} onDone={() => { setAdding(false); load(); }} />}
    </div>
  );
};

/* ── Teams ──────────────────────────────────────────────────────────────────── */

const TeamModal: React.FC<{ program: Program; team: Team | null; teams: Team[]; people: Participant[]; onClose: () => void; onDone: () => void }> = ({ program, team, teams, people, onClose, onDone }) => {
  const [name, setName] = useState(team?.name || '');
  const [leader, setLeader] = useState(team?.leaderEmployeeId ? String(team.leaderEmployeeId) : '');
  const [members, setMembers] = useState<string[]>((team?.members || []).map((m) => String(m.employeeId)));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const taken = new Set(teams.filter((t) => t._id !== team?._id).flatMap((t) => [t.leaderEmployeeId, ...t.members.map((m) => m.employeeId)].filter(Boolean).map(String)));
  const leaders = people.filter((p) => p.basis === 'team' && !taken.has(String(p.employeeId)));
  const execs = people.filter((p) => p.basis !== 'team' && !taken.has(String(p.employeeId)));

  const save = async () => {
    setBusy(true); setErr('');
    try { await incentivesApi.saveTeam(program._id, team?._id || null, { name, leaderEmployeeId: leader || null, memberEmployeeIds: members }); onDone(); } catch (e) { setErr(incErr(e)); } finally { setBusy(false); }
  };

  return (
    <div className="emp-modal-back" role="dialog" aria-modal="true" aria-label="Team">
      <div className="emp-modal">
        <h2>{team ? 'Edit team' : 'New team'}</h2>
        {err && <div className="emp-msg err">{err}</div>}
        <div className="emp-field"><label htmlFor="tm-name">Team name</label><input id="tm-name" className="emp-input" placeholder="e.g. Alpha" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="emp-field"><label htmlFor="tm-lead">Team leader</label>
          <select id="tm-lead" className="emp-select" value={leader} onChange={(e) => setLeader(e.target.value)}>
            <option value="">No leader</option>
            {leaders.map((p) => <option key={p.employeeId} value={String(p.employeeId)}>{p.name}</option>)}
          </select>
          <p className="emp-hint">Only people on a team plan can lead. Add them on the People tab with the Team Leader plan.</p>
        </div>
        <div className="emp-field"><span className="inc-label">Members</span>
          {!execs.length ? <p className="emp-muted">Everyone on an own-admissions plan is already in a team.</p> : (
            <div className="inc-picklist">
              {execs.map((p) => (
                <label key={p.employeeId} className="inc-check">
                  <input type="checkbox" checked={members.includes(String(p.employeeId))} onChange={(e) => setMembers(e.target.checked ? [...members, String(p.employeeId)] : members.filter((m) => m !== String(p.employeeId)))} /> {p.name}
                </label>
              ))}
            </div>
          )}
        </div>
        <div className="inc-modal-actions">
          <button type="button" className="emp-btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="emp-btn" onClick={save} disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save team'}</button>
        </div>
      </div>
    </div>
  );
};

export const TeamsTab: React.FC<{ program: Program; canManage: boolean }> = ({ program, canManage }) => {
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [people, setPeople] = useState<Participant[]>([]);
  const [edit, setEdit] = useState<Team | null | 'new'>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try { const [t, p] = await Promise.all([incentivesApi.teams(program._id), incentivesApi.participants(program._id)]); setTeams(t); setPeople(p); setErr(''); } catch (e) { setErr(incErr(e)); }
  }, [program._id]);
  useEffect(() => { load(); }, [load]);

  const remove = async (t: Team) => {
    if (!window.confirm(`Delete team ${t.name}? The people stay in the program. The leader's team admissions start from zero until they get a new team.`)) return;
    try { await incentivesApi.deleteTeam(program._id, t._id); load(); } catch (e) { setErr(incErr(e)); }
  };

  return (
    <>
      <div className="emp-row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <p className="emp-sub" style={{ margin: 0 }}>A team leader on a team plan earns on the combined admissions of their members. Teams here are separate from HR reporting managers.</p>
        {canManage && <button type="button" className="emp-btn" onClick={() => setEdit('new')}>+ New team</button>}
      </div>
      {err && <div className="emp-msg err">{err}</div>}
      {!teams ? <div className="emp-empty">Loading…</div> : !teams.length ? <div className="emp-card emp-empty">No teams yet.</div> : (
        <div className="inc-team-grid">
          {teams.map((t) => (
            <div key={t._id} className="emp-card inc-team">
              <div className="emp-row" style={{ justifyContent: 'space-between' }}>
                <h3 className="inc-h3" style={{ margin: 0 }}>{t.name}</h3>
                {canManage && <div className="emp-row"><button type="button" className="emp-btn ghost sm" onClick={() => setEdit(t)}>Edit</button><button type="button" className="emp-btn ghost sm" onClick={() => remove(t)}>Delete</button></div>}
              </div>
              <p><span className="emp-muted">Leader:</span> <b>{t.leaderName || '—'}</b></p>
              <p className="emp-muted" style={{ marginBottom: 4 }}>{t.members.length} member(s)</p>
              <ul className="inc-members">{t.members.map((m) => <li key={String(m.employeeId)}>{m.name}</li>)}</ul>
            </div>
          ))}
        </div>
      )}
      {edit && <TeamModal program={program} team={edit === 'new' ? null : edit} teams={teams || []} people={people} onClose={() => setEdit(null)} onDone={() => { setEdit(null); load(); }} />}
    </>
  );
};

/* ── Plans & levels ─────────────────────────────────────────────────────────── */

const PlanEditor: React.FC<{ program: Program; plan: Plan | null; onClose: () => void; onDone: () => void }> = ({ program, plan, onClose, onDone }) => {
  const base = plan?.upcoming || plan?.current;
  const [name, setName] = useState(plan?.name || '');
  const [basis, setBasis] = useState<'own' | 'team'>(plan?.basis || 'own');
  const [includeLeaderOwn, setIncludeLeaderOwn] = useState(!!plan?.includeLeaderOwn);
  const [levels, setLevels] = useState<Level[]>(base?.levels?.length ? base.levels.map((l) => ({ ...l })) : [{ icon: '🥉', name: 'Bronze', min: 3, amount: 1000 }]);
  const [perExtra, setPerExtra] = useState(String(base?.perExtra || 0));
  const [applyFrom, setApplyFrom] = useState<'next' | 'this'>('next');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (i: number, patch: Partial<Level>) => setLevels(levels.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const save = async () => {
    setBusy(true); setErr('');
    const body = { name, basis, includeLeaderOwn, levels: levels.map((l) => ({ ...l, min: Number(l.min), amount: Number(l.amount) })), perExtra: Number(perExtra) || 0, applyFrom };
    try {
      if (plan) await incentivesApi.savePlan(program._id, plan._id, body); else await incentivesApi.createPlan(program._id, body);
      onDone();
    } catch (e) { setErr(incErr(e)); } finally { setBusy(false); }
  };

  return (
    <div className="emp-modal-back" role="dialog" aria-modal="true" aria-label="Plan">
      <div className="emp-modal inc-modal-wide">
        <h2>{plan ? `Edit ${plan.name}` : 'New plan'}</h2>
        {err && <div className="emp-msg err">{err}</div>}
        <div className="emp-grid c2">
          <div className="emp-field"><label htmlFor="pl-name">Plan name</label><input id="pl-name" className="emp-input" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="emp-field"><label htmlFor="pl-basis">Counts</label>
            <select id="pl-basis" className="emp-select" value={basis} onChange={(e) => setBasis(e.target.value as any)} disabled={!!plan?.participants}>
              <option value="own">The person's own admissions</option>
              <option value="team">Their team's admissions (team leaders)</option>
            </select>
          </div>
        </div>
        {basis === 'team' && <label className="inc-check"><input type="checkbox" checked={includeLeaderOwn} onChange={(e) => setIncludeLeaderOwn(e.target.checked)} /> Add the leader's own admissions to the team total</label>}

        <table className="emp-table inc-level-table">
          <thead><tr><th>Icon</th><th>Level name</th><th className="num">{basis === 'team' ? 'Team admissions' : 'Admissions'}</th><th className="num">Incentive (₹)</th><th /></tr></thead>
          <tbody>
            {levels.map((l, i) => (
              <tr key={i}>
                <td><input className="emp-input xs" value={l.icon || ''} onChange={(e) => set(i, { icon: e.target.value })} aria-label="Icon" /></td>
                <td><input className="emp-input" value={l.name} onChange={(e) => set(i, { name: e.target.value })} aria-label="Level name" /></td>
                <td className="num"><input className="emp-input" type="number" min={1} value={l.min} onChange={(e) => set(i, { min: Number(e.target.value) })} aria-label="Admissions needed" /></td>
                <td className="num"><input className="emp-input" type="number" min={0} step={500} value={l.amount} onChange={(e) => set(i, { amount: Number(e.target.value) })} aria-label="Incentive" /></td>
                <td>{levels.length > 1 && <button type="button" className="emp-btn ghost sm" onClick={() => setLevels(levels.filter((_, j) => j !== i))} aria-label="Remove level">✕</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" className="emp-btn ghost sm" onClick={() => { const last = levels[levels.length - 1]; setLevels([...levels, { icon: '', name: '', min: (Number(last?.min) || 0) + 5, amount: Number(last?.amount) || 0 }]); }}>+ Add level</button>
        <div className="emp-field" style={{ marginTop: 12 }}><label htmlFor="pl-extra">Above the top level: ₹ per extra admission (0 = none)</label><input id="pl-extra" type="number" min={0} className="emp-input" style={{ maxWidth: 200 }} value={perExtra} onChange={(e) => setPerExtra(e.target.value)} /></div>
        <p className="emp-hint">Each person is paid the amount of the highest level they reach in the month. Levels are not added together.</p>
        {plan && program.status !== 'draft' && (
          <div className="inc-radio">
            <label><input type="radio" checked={applyFrom === 'next'} onChange={() => setApplyFrom('next')} /> Start from next month (recommended: nobody's target changes mid-month)</label>
            <label><input type="radio" checked={applyFrom === 'this'} onChange={() => setApplyFrom('this')} /> Also change this month</label>
          </div>
        )}
        <div className="inc-modal-actions">
          <button type="button" className="emp-btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="emp-btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save plan'}</button>
        </div>
      </div>
    </div>
  );
};

const LevelTable: React.FC<{ levels: Level[]; basis: 'own' | 'team'; perExtra?: number }> = ({ levels, basis, perExtra }) => (
  <table className="emp-table">
    <thead><tr><th>Level</th><th className="num">{basis === 'team' ? 'Team admissions' : 'Admissions'}</th><th className="num">Incentive</th></tr></thead>
    <tbody>
      {levels.map((l) => <tr key={l.name}><td>{l.icon} {l.name}</td><td className="num">{l.min}</td><td className="num">{inr(l.amount)}</td></tr>)}
      {!!perExtra && <tr><td colSpan={2} className="emp-muted">Each admission above the top level</td><td className="num">+{inr(perExtra)}</td></tr>}
    </tbody>
  </table>
);

export const PlansTab: React.FC<{ program: Program; canManage: boolean }> = ({ program, canManage }) => {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [edit, setEdit] = useState<Plan | null | 'new'>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => { try { setPlans(await incentivesApi.plans(program._id)); setErr(''); } catch (e) { setErr(incErr(e)); } }, [program._id]);
  useEffect(() => { load(); }, [load]);

  const remove = async (p: Plan) => {
    if (!window.confirm(`Delete the plan ${p.name}?`)) return;
    try { await incentivesApi.deletePlan(program._id, p._id); load(); } catch (e) { setErr(incErr(e)); }
  };

  return (
    <>
      <div className="emp-row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <p className="emp-sub" style={{ margin: 0 }}>A plan is one level table. Executives usually count their own admissions; team leaders count their team's.</p>
        {canManage && <button type="button" className="emp-btn" onClick={() => setEdit('new')}>+ New plan</button>}
      </div>
      {err && <div className="emp-msg err">{err}</div>}
      {!plans ? <div className="emp-empty">Loading…</div> : !plans.length ? <div className="emp-card emp-empty">No plans yet.</div> : (
        <div className="inc-plan-grid">
          {plans.map((p) => (
            <div key={p._id} className="emp-card">
              <div className="emp-row" style={{ justifyContent: 'space-between' }}>
                <div>
                  <h3 className="inc-h3" style={{ margin: 0 }}>{p.name}</h3>
                  <p className="emp-muted" style={{ margin: '2px 0 8px', fontSize: 12.5 }}>{p.basis === 'team' ? `Team admissions${p.includeLeaderOwn ? ' + leader\'s own' : ''}` : 'Own admissions'} · {p.participants} person(s)</p>
                </div>
                {canManage && <div className="emp-row"><button type="button" className="emp-btn ghost sm" onClick={() => setEdit(p)}>Edit levels</button>{!p.participants && <button type="button" className="emp-btn ghost sm" onClick={() => remove(p)}>Delete</button>}</div>}
              </div>
              {p.current ? <LevelTable levels={p.current.levels} basis={p.basis} perExtra={p.current.perExtra} /> : <p className="emp-muted">No levels.</p>}
              {p.upcoming && <div className="emp-msg info" style={{ marginTop: 10 }}>A new table starts in {monthLabel(p.upcoming.effectiveMonth)}: {p.upcoming.levels.map((l) => `${l.name} ${l.min} → ${inr(l.amount)}`).join(' · ')}</div>}
            </div>
          ))}
        </div>
      )}
      {edit && <PlanEditor program={program} plan={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); load(); }} />}
    </>
  );
};

/* ── Settings & terms ───────────────────────────────────────────────────────── */

export const SettingsTab: React.FC<{ program: Program; onSaved: (p: Program) => void }> = ({ program, onSaved }) => {
  const [f, setF] = useState({ name: program.name, startDate: program.startDate, ...program.settings, minFeeValue: String(program.settings.minFeeValue), holdDays: String(program.settings.holdDays), cutoffDay: String(program.settings.cutoffDay) });
  const [terms, setTerms] = useState(program.terms.text);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const termsChanged = terms.trim() !== program.terms.text.trim();

  const save = async (extra: any = {}) => {
    if (termsChanged && !extra.status && !window.confirm('The terms changed. Everyone in the program must accept the new version before they see their numbers again. Save?')) return;
    setBusy(true); setErr(''); setMsg('');
    try {
      const p = await incentivesApi.updateProgram(program._id, {
        name: f.name, startDate: f.startDate,
        settings: { minFeeMode: f.minFeeMode, minFeeValue: Number(f.minFeeValue), holdDays: Number(f.holdDays), cutoffDay: Number(f.cutoffDay), autoFromLeads: f.autoFromLeads, leaderboard: f.leaderboard },
        terms: { text: terms }, ...extra,
      });
      onSaved(p); setMsg('Saved.');
    } catch (e) { setErr(incErr(e)); } finally { setBusy(false); }
  };

  return (
    <>
      {msg && <div className="emp-msg ok">{msg}</div>}
      {err && <div className="emp-msg err">{err}</div>}
      <div className="emp-card">
        <h3 className="inc-h3">Rules</h3>
        <div className="emp-grid c2">
          <div className="emp-field"><label htmlFor="st-name">Program name</label><input id="st-name" className="emp-input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div className="emp-field"><label htmlFor="st-start">Counts admissions enrolled from</label><input id="st-start" type="date" className="emp-input" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></div>
          <div className="emp-field"><label htmlFor="st-fee">Minimum fee before an admission counts</label>
            <div className="emp-row">
              <select className="emp-select" style={{ width: 'auto' }} value={f.minFeeMode} onChange={(e) => setF({ ...f, minFeeMode: e.target.value as any })} aria-label="Minimum fee type">
                <option value="amount">Amount (₹)</option><option value="percent">% of course fee</option>
              </select>
              <input id="st-fee" type="number" min={1} className="emp-input" style={{ maxWidth: 140 }} value={f.minFeeValue} onChange={(e) => setF({ ...f, minFeeValue: e.target.value })} />
            </div>
          </div>
          <div className="emp-field"><label htmlFor="st-hold">Hold days after approval</label><input id="st-hold" type="number" min={0} max={365} className="emp-input" value={f.holdDays} onChange={(e) => setF({ ...f, holdDays: e.target.value })} /><p className="emp-hint">A refund in this time reverses the admission. After it, the admission is locked.</p></div>
          <div className="emp-field"><label htmlFor="st-cut">Approval cut-off (day of next month)</label><input id="st-cut" type="number" min={1} max={28} className="emp-input" value={f.cutoffDay} onChange={(e) => setF({ ...f, cutoffDay: e.target.value })} /></div>
        </div>
        <label className="inc-check"><input type="checkbox" checked={f.autoFromLeads} onChange={(e) => setF({ ...f, autoFromLeads: e.target.checked })} /> Pick up admissions on their own when a participant's lead is enrolled</label>
        <label className="inc-check"><input type="checkbox" checked={f.leaderboard} onChange={(e) => setF({ ...f, leaderboard: e.target.checked })} /> Show participants a leaderboard (admission counts only, never money)</label>
      </div>

      <div className="emp-card">
        <h3 className="inc-h3">Terms and conditions <span className="emp-muted" style={{ fontWeight: 400, fontSize: 13 }}>· version {program.terms.version}{program.terms.updatedAt ? `, ${fmtDay(program.terms.updatedAt)}` : ''}</span></h3>
        <p className="emp-hint">Each person reads and accepts these in their portal before they see their numbers. Changing the wording makes a new version that everyone must accept again. Changing a rule above does not change this text, so update both.</p>
        <textarea className="emp-textarea inc-terms" value={terms} onChange={(e) => setTerms(e.target.value)} aria-label="Terms and conditions" />
        {termsChanged && <div className="emp-msg info">Saving will create terms version {program.terms.version + 1}.</div>}
      </div>

      <div className="emp-row" style={{ justifyContent: 'space-between' }}>
        <div className="emp-row">
          {program.status === 'active' && <button type="button" className="emp-btn ghost" disabled={busy} onClick={() => window.confirm('Close this program? Nothing new is counted. People can still see their history.') && save({ status: 'closed' })}>Close program</button>}
          {program.status === 'closed' && <button type="button" className="emp-btn ghost" disabled={busy} onClick={() => save({ status: 'active' })}>Re-open program</button>}
        </div>
        <button type="button" className="emp-btn" disabled={busy} onClick={() => save()}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </>
  );
};
