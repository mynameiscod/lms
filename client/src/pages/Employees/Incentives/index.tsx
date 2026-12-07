import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../../hooks';
import { userCan } from '../../../utils/permissions';
import { incentivesApi, incErr, Program } from '../../../api/incentivesApi';
import OverviewTab from './OverviewTab';
import AdmissionsTab from './AdmissionsTab';
import PayoutsTab from './PayoutsTab';
import { PeopleTab, TeamsTab, PlansTab, SettingsTab } from './SetupTabs';
import '../employees.css';
import './incentives.css';

export const useIncentivePerms = () => {
  const { user } = useAuth();
  return {
    canManage: userCan(user, ['manage_incentives'], ['TENANT_ADMIN']),
    canApprove: userCan(user, ['approve_incentives'], ['TENANT_ADMIN']),
  };
};

const STATUS_TONE: Record<string, string> = { draft: 'grey', active: 'green', closed: 'violet' };
const STATUS_LABEL: Record<string, string> = { draft: 'Draft', active: 'Running', closed: 'Closed' };

const NewProgramModal: React.FC<{ onClose: () => void; onCreated: (p: Program) => void }> = ({ onClose, onCreated }) => {
  const [name, setName] = useState('Sales Champions');
  const [startDate, setStartDate] = useState(new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10));
  const [withExample, setWithExample] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const create = async () => {
    setBusy(true); setErr('');
    try { onCreated(await incentivesApi.createProgram({ name, startDate, withExample })); } catch (e) { setErr(incErr(e)); } finally { setBusy(false); }
  };
  return (
    <div className="emp-modal-back" role="dialog" aria-modal="true" aria-label="New incentive program">
      <div className="emp-modal">
        <h2>New incentive program</h2>
        {err && <div className="emp-msg err">{err}</div>}
        <div className="emp-field"><label htmlFor="np-name">Name</label><input id="np-name" className="emp-input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="emp-field"><label htmlFor="np-start">Counts admissions enrolled from</label><input id="np-start" type="date" className="emp-input" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></div>
        <label className="inc-check"><input type="checkbox" checked={withExample} onChange={(e) => setWithExample(e.target.checked)} /> Start with the example plans (Sales Executive: Rising Star 3 → ₹500 … Super Champion 40 → ₹85,000, and Team Leader). You can change every level.</label>
        <p className="emp-hint">The program starts as a draft. Nothing is counted and nobody sees it until you switch it on.</p>
        <div className="inc-modal-actions">
          <button type="button" className="emp-btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="emp-btn" onClick={create} disabled={busy || !name.trim()}>{busy ? 'Creating…' : 'Create program'}</button>
        </div>
      </div>
    </div>
  );
};

type TabKey = 'overview' | 'admissions' | 'payouts' | 'people' | 'teams' | 'plans' | 'settings';

const IncentivesHome: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { canManage, canApprove } = useIncentivePerms();
  const [programs, setPrograms] = useState<Program[] | null>(null);
  const [err, setErr] = useState('');
  const [showNew, setShowNew] = useState(false);
  const programId = params.get('program') || '';
  const tab = (params.get('tab') as TabKey) || 'overview';

  const load = useCallback(async () => {
    try { setPrograms(await incentivesApi.programs()); setErr(''); } catch (e) { setErr(incErr(e, 'Could not load incentive programs')); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const program = useMemo(() => {
    if (!programs?.length) return null;
    return programs.find((p) => p._id === programId) || programs.find((p) => p.status === 'active') || programs[0];
  }, [programs, programId]);

  const go = (next: { program?: string; tab?: TabKey }) => {
    const p = next.program ?? program?._id ?? '';
    const tb = next.tab ?? tab;
    setParams({ ...(p ? { program: p } : {}), ...(tb !== 'overview' ? { tab: tb } : {}) });
  };

  const tabs: [TabKey, string][] = [
    ['overview', 'Overview'], ['admissions', 'Admissions'], ['payouts', 'Payouts'], ['people', 'People'], ['teams', 'Teams'], ['plans', 'Plans & levels'],
    ...(canManage ? [['settings', 'Settings & terms'] as [TabKey, string]] : []),
  ];

  const onChanged = (p?: Program) => { if (p) setPrograms((list) => (list || []).map((x) => (x._id === p._id ? { ...x, ...p } : x))); else load(); };

  return (
    <div className="emp-page inc-page">
      <div className="emp-head">
        <div>
          <h1>Sales incentives</h1>
          <p className="emp-sub">Levels, teams and admissions for the sales team. An admission counts once the student is enrolled, the minimum fee is in and it's approved.</p>
        </div>
        <div className="emp-actions">
          <button type="button" className="emp-btn ghost" onClick={() => navigate('/employees')}>← Employees</button>
          {canManage && <button type="button" className="emp-btn" onClick={() => setShowNew(true)}>+ New program</button>}
        </div>
      </div>
      {err && <div className="emp-msg err">{err}</div>}

      {programs === null ? <div className="emp-empty">Loading…</div> : !program ? (
        <div className="emp-card inc-empty">
          <h2>No incentive program yet</h2>
          <p>Create one, set the levels, add your sales people and switch it on. Each person then sees their level, earnings and the next target in their employee portal.</p>
          {canManage && <button type="button" className="emp-btn" onClick={() => setShowNew(true)}>Create the first program</button>}
        </div>
      ) : (
        <>
          <div className="inc-program-bar">
            <select className="emp-select" value={program._id} onChange={(e) => go({ program: e.target.value })} aria-label="Program">
              {programs.map((p) => <option key={p._id} value={p._id}>{p.name} · {STATUS_LABEL[p.status]}</option>)}
            </select>
            <span className={`emp-badge ${STATUS_TONE[program.status]}`}>{STATUS_LABEL[program.status]}</span>
            <span className="emp-muted">From {program.startDate} · min fee {program.settings.minFeeMode === 'percent' ? `${program.settings.minFeeValue}%` : `₹${program.settings.minFeeValue.toLocaleString('en-IN')}`} · hold {program.settings.holdDays} days · terms v{program.terms.version}</span>
            {canManage && program.status === 'draft' && (
              <button type="button" className="emp-btn good sm" onClick={async () => {
                if (!window.confirm('Switch this program on? Enrolled leads of the people in it start counting, and they see it in their portal.')) return;
                try { onChanged(await incentivesApi.updateProgram(program._id, { status: 'active' })); } catch (e) { window.alert(incErr(e)); }
              }}>Switch on</button>
            )}
          </div>

          <div className="emp-tabs" role="tablist">
            {tabs.map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={`emp-tab ${tab === k ? 'on' : ''}`} onClick={() => go({ tab: k })}>{label}</button>
            ))}
          </div>

          {tab === 'overview' && <OverviewTab key={program._id} program={program} onOpen={(t) => go({ tab: t as TabKey })} />}
          {tab === 'admissions' && <AdmissionsTab key={program._id} program={program} canApprove={canApprove} />}
          {tab === 'payouts' && <PayoutsTab key={program._id} program={program} canManage={canManage} onOpen={(t) => go({ tab: t as TabKey })} />}
          {tab === 'people' && <PeopleTab key={program._id} program={program} canManage={canManage} />}
          {tab === 'teams' && <TeamsTab key={program._id} program={program} canManage={canManage} />}
          {tab === 'plans' && <PlansTab key={program._id} program={program} canManage={canManage} />}
          {tab === 'settings' && canManage && <SettingsTab key={`${program._id}-${program.terms.version}`} program={program} onSaved={onChanged} />}
        </>
      )}
      {showNew && <NewProgramModal onClose={() => setShowNew(false)} onCreated={(p) => { setShowNew(false); setPrograms((l) => [p, ...(l || [])]); setParams({ program: p._id, tab: 'plans' }); }} />}
    </div>
  );
};

export default IncentivesHome;
