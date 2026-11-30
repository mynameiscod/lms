import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../../hooks';
import { userCan } from '../../../utils/permissions';
import { employeesApi, EmployeeConfig } from '../../../api/employeesApi';
import { hrLettersApi, letterErr, LetterRow, LetterType, LETTER_TYPES, statusLabel, statusTone, inr } from '../../../api/hrLettersApi';
import TemplatesTab from './TemplatesTab';
import SettingsTab from './SettingsTab';
import '../employees.css';
import './letters.css';

const fmt = (s?: string) => (s ? new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

const FILTERS: { key: string; label: string; attn?: boolean }[] = [
  { key: 'open', label: 'In progress' },
  { key: 'pending_approval', label: 'Waiting for approval', attn: true },
  { key: 'approved', label: 'Ready to send', attn: true },
  { key: 'awaiting', label: 'Sent / issued' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'declined', label: 'Declined' },
  { key: '', label: 'All' },
];

export const useLetterPerms = () => {
  const { user } = useAuth();
  return {
    canManage: userCan(user, ['manage_hr_letters'], ['TENANT_ADMIN']),
    canApprove: userCan(user, ['approve_hr_letters'], ['TENANT_ADMIN']),
  };
};

/* ── New letter ─────────────────────────────────────────────────────────────── */

const NewLetterModal: React.FC<{ onClose: () => void; onCreated: (id: string) => void; presetEmployeeId?: string; presetType?: LetterType }> = ({ onClose, onCreated, presetEmployeeId, presetType }) => {
  const [type, setType] = useState<LetterType>(presetType || 'offer');
  const [mode, setMode] = useState<'new' | 'existing'>(presetEmployeeId ? 'existing' : 'new');
  const [people, setPeople] = useState<{ _id: string; name: string; code: string; designation: string }[]>([]);
  const [config, setConfig] = useState<EmployeeConfig | null>(null);
  const [employeeId, setEmployeeId] = useState(presetEmployeeId || '');
  const [cand, setCand] = useState({ firstName: '', lastName: '', phone: '', email: '', address: '' });
  const [f, setF] = useState({ designation: '', department: '', employmentType: 'Full-time', workLocation: '', joiningDate: '', ctc: '', probationMonths: '6', noticeDays: '30', reportingManagerId: '', effectiveDate: '', exitDate: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const isOffer = type === 'offer';
  const newHire = isOffer && mode === 'new';

  useEffect(() => {
    hrLettersApi.people().then(setPeople).catch(() => undefined);
    employeesApi.config().then(setConfig).catch(() => undefined);
  }, []);

  const create = async () => {
    setBusy(true); setErr('');
    try {
      // Only what was typed is sent: for an employee, empty boxes mean "use the profile".
      const fields: any = {};
      const put = (k: string, v: any) => { if (v !== '' && v !== undefined) fields[k] = v; };
      put('designation', f.designation); put('department', f.department); put('workLocation', f.workLocation); put('joiningDate', f.joiningDate);
      put('ctc', f.ctc === '' ? '' : Number(f.ctc)); put('reportingManagerId', f.reportingManagerId);
      put('effectiveDate', f.effectiveDate); put('exitDate', f.exitDate);
      if (isOffer || type === 'appointment') { fields.employmentType = f.employmentType; fields.probationMonths = Number(f.probationMonths); fields.noticeDays = Number(f.noticeDays); }
      const body: any = { type, fields };
      if (newHire) body.candidate = cand;
      else { if (!employeeId) throw new Error('Choose an employee.'); body.employeeId = employeeId; }
      const l = await hrLettersApi.create(body);
      onCreated(l._id);
    } catch (e) { setErr(letterErr(e)); } finally { setBusy(false); }
  };

  const list = (id: string, items: string[] = []) => <datalist id={id}>{items.map((x) => <option key={x} value={x} />)}</datalist>;
  const hint = LETTER_TYPES.find((x) => x.key === type)?.hint;

  return (
    <div className="ltr-modal-back" role="dialog" aria-modal="true" aria-label="New letter">
      <div className="ltr-modal">
        <h2>New letter</h2>
        <div className="emp-field" style={{ marginBottom: 10 }}>
          <label htmlFor="nl-kind">Letter</label>
          <select id="nl-kind" className="emp-select" value={type} onChange={(e) => { const v = e.target.value as LetterType; setType(v); if (v !== 'offer') setMode('existing'); }}>
            {LETTER_TYPES.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
          </select>
          <p className="emp-hint">{hint}</p>
        </div>
        {isOffer && (
          <div className="ltr-seg">
            <button type="button" className={mode === 'new' ? 'on' : ''} onClick={() => setMode('new')}>New candidate</button>
            <button type="button" className={mode === 'existing' ? 'on' : ''} onClick={() => setMode('existing')}>Existing employee</button>
          </div>
        )}
        {err && <div className="emp-msg err">{err}</div>}

        {newHire ? (
          <div className="emp-grid c2" style={{ marginBottom: 12 }}>
            <div className="emp-field"><label htmlFor="nl-fn">First name *</label><input id="nl-fn" className="emp-input" value={cand.firstName} onChange={(e) => setCand({ ...cand, firstName: e.target.value })} /></div>
            <div className="emp-field"><label htmlFor="nl-ln">Last name</label><input id="nl-ln" className="emp-input" value={cand.lastName} onChange={(e) => setCand({ ...cand, lastName: e.target.value })} /></div>
            <div className="emp-field"><label htmlFor="nl-ph">Mobile (for WhatsApp and the acceptance code)</label><input id="nl-ph" className="emp-input" inputMode="tel" value={cand.phone} onChange={(e) => setCand({ ...cand, phone: e.target.value })} /></div>
            <div className="emp-field"><label htmlFor="nl-em">Email (gets the PDF)</label><input id="nl-em" className="emp-input" type="email" value={cand.email} onChange={(e) => setCand({ ...cand, email: e.target.value })} /></div>
            <div className="emp-field" style={{ gridColumn: '1 / -1' }}><label htmlFor="nl-ad">Address (printed under "To")</label><input id="nl-ad" className="emp-input" value={cand.address} onChange={(e) => setCand({ ...cand, address: e.target.value })} /></div>
          </div>
        ) : (
          <div className="emp-field" style={{ marginBottom: 12 }}>
            <label htmlFor="nl-emp">Employee *</label>
            <select id="nl-emp" className="emp-select" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
              <option value="">Choose…</option>
              {people.map((p) => <option key={p._id} value={p._id}>{p.name} · {p.code}{p.designation ? ` · ${p.designation}` : ''}</option>)}
            </select>
            <p className="emp-hint">Everything is filled in from their profile. Type below only what should be different.</p>
          </div>
        )}

        {(isOffer || type === 'appointment') && (
          <div className="emp-grid c2">
            <div className="emp-field"><label htmlFor="nl-des">Designation{newHire ? ' *' : ''}</label><input id="nl-des" className="emp-input" list="nl-des-l" placeholder={newHire ? '' : 'From profile'} value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value })} />{list('nl-des-l', config?.designations)}</div>
            <div className="emp-field"><label htmlFor="nl-dep">Department</label><input id="nl-dep" className="emp-input" list="nl-dep-l" placeholder={newHire ? '' : 'From profile'} value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} />{list('nl-dep-l', config?.departments)}</div>
            <div className="emp-field"><label htmlFor="nl-type">Employment type</label>
              <select id="nl-type" className="emp-select" value={f.employmentType} onChange={(e) => setF({ ...f, employmentType: e.target.value })}>
                {(config?.employmentTypes || ['Full-time', 'Part-time', 'Intern', 'Contract']).map((x) => <option key={x}>{x}</option>)}
              </select>
            </div>
            <div className="emp-field"><label htmlFor="nl-loc">Work location</label><input id="nl-loc" className="emp-input" list="nl-loc-l" placeholder={newHire ? '' : 'From profile'} value={f.workLocation} onChange={(e) => setF({ ...f, workLocation: e.target.value })} />{list('nl-loc-l', config?.workLocations)}</div>
            <div className="emp-field"><label htmlFor="nl-jd">Date of joining{newHire ? ' *' : ''}</label><input id="nl-jd" className="emp-input" type="date" value={f.joiningDate} onChange={(e) => setF({ ...f, joiningDate: e.target.value })} /></div>
            <div className="emp-field"><label htmlFor="nl-ctc">Annual CTC (₹){newHire ? ' *' : ''}</label><input id="nl-ctc" className="emp-input" type="number" min={0} step={1000} placeholder={newHire ? 'e.g. 480000' : 'From profile'} value={f.ctc} onChange={(e) => setF({ ...f, ctc: e.target.value })} /></div>
            <div className="emp-field"><label htmlFor="nl-mgr">Reporting manager</label>
              <select id="nl-mgr" className="emp-select" value={f.reportingManagerId} onChange={(e) => setF({ ...f, reportingManagerId: e.target.value })}>
                <option value="">{newHire ? 'Not stated' : 'As on profile'}</option>
                {people.filter((p) => p._id !== employeeId).map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
              </select>
            </div>
            <div className="emp-grid c2" style={{ gap: 8 }}>
              <div className="emp-field"><label htmlFor="nl-prob">Probation (months)</label><input id="nl-prob" className="emp-input" type="number" min={0} max={24} value={f.probationMonths} onChange={(e) => setF({ ...f, probationMonths: e.target.value })} /></div>
              <div className="emp-field"><label htmlFor="nl-not">Notice (days)</label><input id="nl-not" className="emp-input" type="number" min={0} max={180} value={f.noticeDays} onChange={(e) => setF({ ...f, noticeDays: e.target.value })} /></div>
            </div>
          </div>
        )}
        {type === 'hike' && (
          <div className="emp-grid c3">
            <div className="emp-field"><label htmlFor="nl-nctc">New annual CTC (₹)</label><input id="nl-nctc" className="emp-input" type="number" min={0} placeholder="From latest pay change" value={f.ctc} onChange={(e) => setF({ ...f, ctc: e.target.value })} /></div>
            <div className="emp-field"><label htmlFor="nl-eff">Effective from</label><input id="nl-eff" className="emp-input" type="date" value={f.effectiveDate} onChange={(e) => setF({ ...f, effectiveDate: e.target.value })} /></div>
            <div className="emp-field"><label htmlFor="nl-ndes">Designation (after promotion)</label><input id="nl-ndes" className="emp-input" placeholder="From profile" value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value })} /></div>
            <p className="emp-hint" style={{ gridColumn: '1 / -1', margin: 0 }}>Record the hike on the profile first (Pay & hikes) — the letter then picks up the old and new CTC on its own. The letter never changes the profile.</p>
          </div>
        )}
        {(type === 'experience' || type === 'relieving') && (
          <div className="emp-grid c2">
            <div className="emp-field"><label htmlFor="nl-exit">Last working day</label><input id="nl-exit" className="emp-input" type="date" value={f.exitDate} onChange={(e) => setF({ ...f, exitDate: e.target.value })} /><p className="emp-hint">Leave empty to use the exit date on the profile.</p></div>
            <div className="emp-field"><label htmlFor="nl-jd2">Date of joining</label><input id="nl-jd2" className="emp-input" type="date" value={f.joiningDate} onChange={(e) => setF({ ...f, joiningDate: e.target.value })} /><p className="emp-hint">Leave empty to use the profile.</p></div>
          </div>
        )}
        <p className="emp-hint">Next you will see the full letter, filled in from your template. You can edit everything before sending it for approval.</p>
        <div className="ltr-modal-actions">
          <button type="button" className="emp-btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="emp-btn" onClick={create} disabled={busy}>{busy ? 'Preparing…' : 'Prepare letter'}</button>
        </div>
      </div>
    </div>
  );
};

/* ── Letters list ───────────────────────────────────────────────────────────── */

const LettersList: React.FC<{ onNew: () => void }> = ({ onNew }) => {
  const navigate = useNavigate();
  const { canManage } = useLetterPerms();
  const [status, setStatus] = useState('open');
  const [type, setType] = useState('');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<LetterRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try { const r = await hrLettersApi.list({ status: status || undefined, type: type || undefined, search: search.trim() || undefined }); setRows(r.letters); setCounts(r.counts); } catch (e) { setErr(letterErr(e)); } finally { setLoading(false); }
  }, [status, type, search]);
  useEffect(() => { const t = setTimeout(load, search ? 300 : 0); return () => clearTimeout(t); }, [load, search]);

  const countOf = (key: string) => key === 'open' ? ['draft', 'pending_approval', 'approved', 'sent', 'viewed'].reduce((n, k) => n + (counts[k] || 0), 0)
    : key === 'awaiting' ? (counts.sent || 0) + (counts.viewed || 0)
    : key === '' ? Object.values(counts).reduce((n, v) => n + v, 0) : counts[key] || 0;

  const dateOf = (r: LetterRow) => r.type === 'hike' ? r.fields?.effectiveDate : (r.type === 'experience' || r.type === 'relieving') ? r.fields?.exitDate : r.fields?.joiningDate;

  return (
    <>
      <div className="ltr-counts">
        {FILTERS.map((x) => (
          <button key={x.key || 'all'} type="button" className={`ltr-count ${status === x.key ? 'on' : ''} ${x.attn && countOf(x.key) ? 'attn' : ''}`} onClick={() => setStatus(x.key)}>
            <b>{countOf(x.key)}</b><span>{x.label}</span>
          </button>
        ))}
      </div>
      <div className="emp-card">
        <div className="emp-row" style={{ marginBottom: 12, justifyContent: 'space-between' }}>
          <div className="emp-row">
            <input className="emp-input" style={{ maxWidth: 300 }} placeholder="Search name, mobile, role or ref no." value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search letters" />
            <select className="emp-select" style={{ width: 'auto' }} value={type} onChange={(e) => setType(e.target.value)} aria-label="Letter type">
              <option value="">All letters</option>
              {LETTER_TYPES.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
            </select>
          </div>
          {canManage && <button type="button" className="emp-btn" onClick={onNew}>+ New letter</button>}
        </div>
        {err && <div className="emp-msg err">{err}</div>}
        {loading ? <div className="emp-empty">Loading…</div> : !rows.length ? (
          <div className="emp-empty">
            {status === 'open' && !search && !type ? <>No letters in progress.{canManage && <> <button type="button" className="emp-btn sm" style={{ marginLeft: 8 }} onClick={onNew}>Prepare a letter</button></>}</> : 'Nothing matches.'}
          </div>
        ) : (
          <div className="emp-table-wrap">
            <table className="emp-table">
              <thead><tr><th>Person</th><th>Letter</th><th>Role</th><th className="num">CTC</th><th>Date</th><th>Status</th><th>Ref</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r._id} className="click" onClick={() => navigate(`/employees/letters/${r._id}`)}>
                    <td><div className="ltr-person"><b>{r.name || '—'}</b><small>{r.newHire ? 'New candidate' : `Employee ${r.employeeCode}`}</small></div></td>
                    <td>{r.typeLabel}{r.source === 'joining_day' && <div className="emp-muted" style={{ fontSize: 11.5 }}>Prepared on joining day</div>}</td>
                    <td>{r.fields?.designation || '—'}<div className="emp-muted" style={{ fontSize: 12 }}>{r.fields?.department}</div></td>
                    <td className="num">{r.fields?.ctc ? inr(r.fields.ctc) : '—'}</td>
                    <td>{fmt(dateOf(r))}</td>
                    <td>
                      <span className={`emp-badge ${statusTone(r.status, r.requiresAcceptance !== false)}`}>{statusLabel(r.status, r.requiresAcceptance !== false)}</span>
                      {r.status === 'accepted' && r.newHire && <div className="emp-muted" style={{ fontSize: 11.5, marginTop: 3 }}>{r.docsCompletedAt ? 'Documents in' : 'Documents pending'}</div>}
                    </td>
                    <td style={{ fontSize: 12.5 }}>{r.refNo || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
};

/* ── Page ───────────────────────────────────────────────────────────────────── */

const LettersHome: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'letters';
  const { canManage } = useLetterPerms();
  const [showNew, setShowNew] = useState(params.get('new') === '1');
  const presetEmployee = params.get('employee') || undefined;
  const presetType = (params.get('type') as LetterType) || undefined;
  const tabs = useMemo(() => [['letters', 'Letters'], ...(canManage ? [['templates', 'Templates'], ['settings', 'Letter settings']] : [])], [canManage]);

  return (
    <div className="emp-page">
      <div className="emp-head">
        <div>
          <h1>HR letters</h1>
          <p className="emp-sub">Offer, appointment, hike, experience and relieving letters. Prepare → approve → send; offers and appointments are signed online.</p>
        </div>
        <div className="emp-actions"><button type="button" className="emp-btn ghost" onClick={() => navigate('/employees')}>← Employees</button></div>
      </div>
      <div className="emp-tabs" role="tablist">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`emp-tab ${tab === k ? 'on' : ''}`} onClick={() => setParams(k === 'letters' ? {} : { tab: k })}>{label}</button>
        ))}
      </div>
      {tab === 'templates' && canManage ? <TemplatesTab /> : tab === 'settings' && canManage ? <SettingsTab /> : <LettersList onNew={() => setShowNew(true)} />}
      {showNew && <NewLetterModal presetEmployeeId={presetEmployee} presetType={presetType} onClose={() => { setShowNew(false); setParams({}); }} onCreated={(id) => navigate(`/employees/letters/${id}`)} />}
    </div>
  );
};

export default LettersHome;
