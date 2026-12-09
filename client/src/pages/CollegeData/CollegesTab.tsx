import React, { useCallback, useEffect, useState } from 'react';
import { collegeDataApi, cdErr, College, ReportRow, fmtDay } from '../../api/collegeDataApi';
import { Modal, Perms } from './shared';

const FIELDS: [keyof College, string][] = [
  ['name', 'College name'], ['city', 'City'], ['state', 'State'], ['university', 'University'], ['type', 'Type (Engineering, Degree…)'],
  ['tpoName', 'Placement officer'], ['tpoPhone', 'Placement officer phone'], ['tpoEmail', 'Placement officer email'],
];

const CollegeModal: React.FC<{ college: College | null; all: College[]; onClose: () => void; onSaved: () => void }> = ({ college, all, onClose, onSaved }) => {
  const [f, setF] = useState<any>(college ? { ...college } : { name: '' });
  const [into, setInto] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async (fn: () => Promise<any>) => {
    setBusy(true); setErr('');
    try { await fn(); onSaved(); } catch (e) { setErr(cdErr(e)); } finally { setBusy(false); }
  };
  return (
    <Modal title={college ? college.name : 'Add a college'} onClose={onClose} wide>
      <div className="emp-grid c2">
        {FIELDS.map(([k, label]) => (
          <div className="emp-field" key={k}><label>{label}</label><input className="emp-input" value={f[k] || ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>
        ))}
      </div>
      <div className="emp-field cd-mt"><label>Notes</label><textarea className="emp-textarea" rows={3} value={f.notes || ''} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
      {err && <p className="inc-bad">{err}</p>}
      <div className="inc-modal-actions">
        <button type="button" className="emp-btn ghost" onClick={onClose}>Cancel</button>
        <button type="button" className="emp-btn" disabled={busy || !String(f.name || '').trim()} onClick={() => run(() => collegeDataApi.saveCollege(college?._id || null, {
          name: f.name, city: f.city, state: f.state, university: f.university, type: f.type, tpoName: f.tpoName, tpoPhone: f.tpoPhone, tpoEmail: f.tpoEmail, notes: f.notes,
        }))}>Save</button>
      </div>
      {college && (
        <div className="emp-card cd-sub cd-mt">
          <h3>Same college entered twice?</h3>
          <p className="emp-muted cd-small">Move all {college.total} contact(s) into another college and remove this one.</p>
          <div className="emp-row">
            <select className="emp-select cd-auto" value={into} onChange={(e) => setInto(e.target.value)}>
              <option value="">Pick the college to keep…</option>
              {all.filter((x) => x._id !== college._id).map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}
            </select>
            <button type="button" className="emp-btn ghost sm" disabled={!into || busy} onClick={() => window.confirm('Merge? This cannot be undone.') && run(() => collegeDataApi.mergeCollege(college._id, into))}>Merge</button>
          </div>
          <div className="emp-row cd-mt">
            <button type="button" className="emp-btn ghost sm" disabled={busy} onClick={() => run(() => collegeDataApi.saveCollege(college._id, { archived: !college.archived }))}>{college.archived ? 'Bring back from archive' : 'Archive (hide from lists)'}</button>
            {college.total === 0 && <button type="button" className="emp-btn danger sm" disabled={busy} onClick={() => window.confirm('Delete this college?') && run(() => collegeDataApi.deleteCollege(college._id))}>Delete</button>}
          </div>
        </div>
      )}
    </Modal>
  );
};

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

const CollegesTab: React.FC<{ perms: Perms; onOpen: (id: string) => void; onChanged: () => void }> = ({ perms, onOpen, onChanged }) => {
  const [archived, setArchived] = useState(false);
  const [rows, setRows] = useState<College[] | null>(null);
  const [report, setReport] = useState<ReportRow[] | null>(null);
  const [view, setView] = useState<'cards' | 'report'>('cards');
  const [edit, setEdit] = useState<College | null | 'new'>(null);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try { setRows(await collegeDataApi.colleges(archived)); setErr(''); } catch (e) { setErr(cdErr(e)); }
  }, [archived]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (view === 'report' && !report) collegeDataApi.report().then(setReport).catch((e) => setErr(cdErr(e))); }, [view, report]);
  const shown = (rows || []).filter((c) => !q.trim() || `${c.name} ${c.city || ''}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <div>
      <div className="inc-toolbar">
        <div className="emp-row">
          <div className="inc-seg">
            <button type="button" className={view === 'cards' ? 'on' : ''} onClick={() => setView('cards')}>Colleges</button>
            <button type="button" className={view === 'report' ? 'on' : ''} onClick={() => setView('report')}>Report</button>
          </div>
          {view === 'cards' && <input className="emp-input cd-search" placeholder="Search colleges" value={q} onChange={(e) => setQ(e.target.value)} />}
          {view === 'cards' && <label className="inc-check"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Archived</label>}
        </div>
        {perms.canManage && <button type="button" className="emp-btn sm" onClick={() => setEdit('new')}>+ Add college</button>}
      </div>
      {err && <p className="inc-bad">{err}</p>}
      {view === 'cards' && (!rows ? <p className="emp-muted">Loading…</p> : !shown.length ? <p className="emp-empty">{archived ? 'No archived colleges.' : 'No colleges yet. They are created when you add a college here or upload data that names one.'}</p> : (
        <div className="cd-college-grid">
          {shown.map((c) => (
            <div key={c._id} className="emp-card cd-college">
              <div className="cd-college-head">
                <div><h3>{c.name}</h3><div className="emp-muted cd-small">{[c.city, c.state, c.university].filter(Boolean).join(' · ') || '—'}</div></div>
                {perms.canManage && <button type="button" className="emp-btn ghost sm" onClick={() => setEdit(c)}>Edit</button>}
              </div>
              <div className="cd-college-nums">
                <div><b>{c.total}</b><span>contacts</span></div>
                <div><b>{c.contacted30}</b><span>contacted 30d</span></div>
                <div><b>{c.replied}</b><span>replied</span></div>
                <div><b>{c.converted}</b><span>leads</span></div>
              </div>
              <div className="emp-muted cd-small">
                {c.years.length ? `Passout ${c.years.join(', ')}` : 'No passout years'}{c.optedOut ? ` · ${c.optedOut} opted out` : ''}{c.lastAdded ? ` · last added ${fmtDay(c.lastAdded)}` : ''}
              </div>
              {c.tpoName && <div className="cd-small">TPO: {c.tpoName}{c.tpoPhone ? ` · ${c.tpoPhone}` : ''}</div>}
              <button type="button" className="inc-link cd-mt" onClick={() => onOpen(c._id)}>See contacts →</button>
            </div>
          ))}
        </div>
      ))}
      {view === 'report' && (!report ? <p className="emp-muted">Loading…</p> : (
        <div className="emp-card emp-table-wrap">
          <table className="emp-table">
            <thead><tr><th>College</th><th className="num">Contacts</th><th className="num">Messaged</th><th className="num">Replied</th><th className="num">Leads</th><th className="num">Joined</th><th className="num">Opted out</th><th>Passout years</th></tr></thead>
            <tbody>
              {report.map((r) => (
                <tr key={r._id} className="click" onClick={() => onOpen(r._id)}>
                  <td><b>{r.name}</b>{r.city ? <div className="emp-muted cd-small">{r.city}</div> : null}</td>
                  <td className="num">{r.total}</td>
                  <td className="num">{r.messaged} <span className="emp-muted cd-small">{pct(r.messaged, r.total)}</span></td>
                  <td className="num">{r.replied} <span className="emp-muted cd-small">{pct(r.replied, r.messaged)}</span></td>
                  <td className="num">{r.converted}</td>
                  <td className="num">{r.joined}</td>
                  <td className="num">{r.optedOut}</td>
                  <td>{r.years.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="emp-muted cd-small">Replied % is of those messaged. Joined = a student in the LMS with the same phone number.</p>
        </div>
      ))}
      {edit && <CollegeModal college={edit === 'new' ? null : edit} all={rows || []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); setReport(null); load(); onChanged(); }} />}
    </div>
  );
};

export default CollegesTab;
