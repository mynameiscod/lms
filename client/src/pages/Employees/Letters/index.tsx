import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../../hooks';
import { userCan } from '../../../utils/permissions';
import { employeesApi, EmployeeConfig } from '../../../api/employeesApi';
import { hrLettersApi, letterErr, LetterRow, STATUS_LABEL, STATUS_TONE, inr } from '../../../api/hrLettersApi';
import TemplatesTab from './TemplatesTab';
import SettingsTab from './SettingsTab';
import '../employees.css';
import './letters.css';

const fmt = (s?: string) => (s ? new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

const FILTERS: { key: string; label: string; statuses?: string[]; attn?: boolean }[] = [
  { key: 'open', label: 'In progress' },
  { key: 'pending_approval', label: 'Waiting for approval', attn: true },
  { key: 'approved', label: 'Ready to send', attn: true },
  { key: 'awaiting', label: 'Sent, awaiting reply' },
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

const NewLetterModal: React.FC<{ onClose: () => void; onCreated: (id: string) => void; presetEmployeeId?: string }> = ({ onClose, onCreated, presetEmployeeId }) => {
  const [mode, setMode] = useState<'new' | 'existing'>(presetEmployeeId ? 'existing' : 'new');
  const [people, setPeople] = useState<{ _id: string; name: string; code: string; designation: string }[]>([]);
  const [config, setConfig] = useState<EmployeeConfig | null>(null);
  const [employeeId, setEmployeeId] = useState(presetEmployeeId || '');
  const [cand, setCand] = useState({ firstName: '', lastName: '', phone: '', email: '', address: '' });
  const [f, setF] = useState({ designation: '', department: '', employmentType: 'Full-time', workLocation: '', joiningDate: '', ctc: '', probationMonths: '6', noticeDays: '30', reportingManagerId: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    hrLettersApi.people().then(setPeople).catch(() => undefined);
    employeesApi.config().then(setConfig).catch(() => undefined);
  }, []);

  const create = async () => {
    setBusy(true); setErr('');
    try {
      const fields: any = { ...f, ctc: f.ctc === '' ? undefined : Number(f.ctc), probationMonths: Number(f.probationMonths), noticeDays: Number(f.noticeDays), joiningDate: f.joiningDate || undefined, reportingManagerId: f.reportingManagerId || undefined };
      if (mode === 'existing') for (const k of ['designation', 'department', 'workLocation']) if (!fields[k]) delete fields[k];
      const body: any = { type: 'offer', fields };
      if (mode === 'existing') { if (!employeeId) throw new Error('Choose an employee.'); body.employeeId = employeeId; } else body.candidate = cand;
      const l = await hrLettersApi.create(body);
      onCreated(l._id);
    } catch (e) { setErr(letterErr(e)); } finally { setBusy(false); }
  };

  const list = (id: string, items: string[] = []) => <datalist id={id}>{items.map((x) => <option key={x} value={x} />)}</datalist>;

  return (
    <div className="ltr-modal-back" role="dialog" aria-modal="true" aria-label="New offer letter">
      <div className="ltr-modal">
        <h2>New offer letter</h2>
        <div className="ltr-seg">
          <button type="button" className={mode === 'new' ? 'on' : ''} onClick={() => setMode('new')}>New candidate</button>
          <button type="button" className={mode === 'existing' ? 'on' : ''} onClick={() => setMode('existing')}>Existing employee</button>
        </div>
        {err && <div className="emp-msg err">{err}</div>}

        {mode === 'new' ? (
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
            <p className="emp-hint">Their designation, department, CTC and manager are filled in from their profile. Change anything below to override it.</p>
          </div>
        )}

        <div className="emp-grid c2">
          <div className="emp-field"><label htmlFor="nl-des">Designation{mode === 'new' ? ' *' : ''}</label><input id="nl-des" className="emp-input" list="nl-des-l" value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value })} />{list('nl-des-l', config?.designations)}</div>
          <div className="emp-field"><label htmlFor="nl-dep">Department</label><input id="nl-dep" className="emp-input" list="nl-dep-l" value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} />{list('nl-dep-l', config?.departments)}</div>
          <div className="emp-field"><label htmlFor="nl-type">Employment type</label>
            <select id="nl-type" className="emp-select" value={f.employmentType} onChange={(e) => setF({ ...f, employmentType: e.target.value })}>
              {(config?.employmentTypes || ['Full-time', 'Part-time', 'Intern', 'Contract']).map((x) => <option key={x}>{x}</option>)}
            </select>
          </div>
          <div className="emp-field"><label htmlFor="nl-loc">Work location</label><input id="nl-loc" className="emp-input" list="nl-loc-l" value={f.workLocation} onChange={(e) => setF({ ...f, workLocation: e.target.value })} />{list('nl-loc-l', config?.workLocations)}</div>
          <div className="emp-field"><label htmlFor="nl-jd">Date of joining *</label><input id="nl-jd" className="emp-input" type="date" value={f.joiningDate} onChange={(e) => setF({ ...f, joiningDate: e.target.value })} /></div>
          <div className="emp-field"><label htmlFor="nl-ctc">Annual CTC (₹){mode === 'new' ? ' *' : ''}</label><input id="nl-ctc" className="emp-input" type="number" min={0} step={1000} placeholder={mode === 'existing' ? 'From profile' : 'e.g. 480000'} value={f.ctc} onChange={(e) => setF({ ...f, ctc: e.target.value })} /></div>
          <div className="emp-field"><label htmlFor="nl-mgr">Reporting manager</label>
            <select id="nl-mgr" className="emp-select" value={f.reportingManagerId} onChange={(e) => setF({ ...f, reportingManagerId: e.target.value })}>
              <option value="">{mode === 'existing' ? 'As on profile' : 'Not stated'}</option>
              {people.filter((p) => p._id !== employeeId).map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
            </select>
          </div>
          <div className="emp-grid c2" style={{ gap: 8 }}>
            <div className="emp-field"><label htmlFor="nl-prob">Probation (months)</label><input id="nl-prob" className="emp-input" type="number" min={0} max={24} value={f.probationMonths} onChange={(e) => setF({ ...f, probationMonths: e.target.value })} /></div>
            <div className="emp-field"><label htmlFor="nl-not">Notice (days)</label><input id="nl-not" className="emp-input" type="number" min={0} max={180} value={f.noticeDays} onChange={(e) => setF({ ...f, noticeDays: e.target.value })} /></div>
          </div>
        </div>
        <p className="emp-hint">Next you will see the full letter, filled in from your template, with the salary breakup worked out from the CTC. You can edit everything before sending it for approval.</p>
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
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<LetterRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try { const r = await hrLettersApi.list({ status: status || undefined, search: search.trim() || undefined }); setRows(r.letters); setCounts(r.counts); } catch (e) { setErr(letterErr(e)); } finally { setLoading(false); }
  }, [status, search]);
  useEffect(() => { const t = setTimeout(load, search ? 300 : 0); return () => clearTimeout(t); }, [load, search]);

  const countOf = (key: string) => key === 'open' ? ['draft', 'pending_approval', 'approved', 'sent', 'viewed'].reduce((n, k) => n + (counts[k] || 0), 0)
    : key === 'awaiting' ? (counts.sent || 0) + (counts.viewed || 0)
    : key === '' ? Object.values(counts).reduce((n, v) => n + v, 0) : counts[key] || 0;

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
          <input className="emp-input" style={{ maxWidth: 340 }} placeholder="Search name, mobile, role or ref no." value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search letters" />
          {canManage && <button type="button" className="emp-btn" onClick={onNew}>+ New offer letter</button>}
        </div>
        {err && <div className="emp-msg err">{err}</div>}
        {loading ? <div className="emp-empty">Loading…</div> : !rows.length ? (
          <div className="emp-empty">
            {status === 'open' && !search ? <>No letters in progress.{canManage && <> <button type="button" className="emp-btn sm" style={{ marginLeft: 8 }} onClick={onNew}>Prepare the first offer letter</button></>}</> : 'Nothing matches.'}
          </div>
        ) : (
          <div className="emp-table-wrap">
            <table className="emp-table">
              <thead><tr><th>Person</th><th>Role</th><th className="num">CTC</th><th>Joining</th><th>Status</th><th>Ref</th><th>Updated</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r._id} className="click" onClick={() => navigate(`/employees/letters/${r._id}`)}>
                    <td><div className="ltr-person"><b>{r.name || '—'}</b><small>{r.newHire ? 'New candidate' : `Employee ${r.employeeCode}`}</small></div></td>
                    <td>{r.fields?.designation || '—'}<div className="emp-muted" style={{ fontSize: 12 }}>{r.fields?.department}</div></td>
                    <td className="num">{r.fields?.ctc ? inr(r.fields.ctc) : '—'}</td>
                    <td>{fmt(r.fields?.joiningDate)}</td>
                    <td>
                      <span className={`emp-badge ${STATUS_TONE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                      {r.status === 'accepted' && r.newHire && <div className="emp-muted" style={{ fontSize: 11.5, marginTop: 3 }}>{r.docsCompletedAt ? 'Documents in' : 'Documents pending'}</div>}
                    </td>
                    <td style={{ fontSize: 12.5 }}>{r.refNo || '—'}</td>
                    <td style={{ fontSize: 12.5 }}>{fmt(r.acceptedAt || r.declinedAt || r.viewedAt || r.sentAt || r.createdAt)}</td>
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
  const tabs = useMemo(() => [['letters', 'Letters'], ...(canManage ? [['templates', 'Templates'], ['settings', 'Letter settings']] : [])], [canManage]);

  return (
    <div className="emp-page">
      <div className="emp-head">
        <div>
          <h1>Offer letters</h1>
          <p className="emp-sub">Prepare → approve → send → the person signs online. New hires become employees when they accept.</p>
        </div>
        <div className="emp-actions"><button type="button" className="emp-btn ghost" onClick={() => navigate('/employees')}>← Employees</button></div>
      </div>
      <div className="emp-tabs" role="tablist">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`emp-tab ${tab === k ? 'on' : ''}`} onClick={() => setParams(k === 'letters' ? {} : { tab: k })}>{label}</button>
        ))}
      </div>
      {tab === 'templates' && canManage ? <TemplatesTab /> : tab === 'settings' && canManage ? <SettingsTab /> : <LettersList onNew={() => setShowNew(true)} />}
      {showNew && <NewLetterModal presetEmployeeId={presetEmployee} onClose={() => { setShowNew(false); setParams({}); }} onCreated={(id) => navigate(`/employees/letters/${id}`)} />}
    </div>
  );
};

export default LettersHome;
