import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { collegeDataApi, cdErr, College, Contact, ContactDetail, ContactQuery, Filter, HOW, fmtDay, fmtWhen } from '../../api/collegeDataApi';
import { FilterPanel, LastLine, Modal, Perms, hasFilter } from './shared';

const STATUS_LABEL: Record<string, string> = { active: 'Active', opted_out: 'Opted out', converted: 'Converted to lead', all: 'Everyone' };

const ContactPanel: React.FC<{ id: string; colleges: College[]; perms: Perms; onClose: () => void; onChanged: () => void }> = ({ id, colleges, perms, onClose, onChanged }) => {
  const [c, setC] = useState<ContactDetail | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<any>(null);
  const [touch, setTouch] = useState({ kind: 'call', text: '' });
  const [convert, setConvert] = useState<{ course: string; note: string } | null>(null);
  const [msg, setMsg] = useState('');

  useEffect(() => { collegeDataApi.contact(id).then(setC).catch((e) => setErr(cdErr(e))); }, [id]);
  const act = async (fn: () => Promise<any>, after?: (r: any) => void) => {
    setBusy(true); setErr('');
    try { const r = await fn(); after?.(r); onChanged(); } catch (e) { setErr(cdErr(e)); } finally { setBusy(false); }
  };
  if (!c) return <Modal title="Contact" onClose={onClose}>{err ? <p className="inc-bad">{err}</p> : <p className="emp-muted">Loading…</p>}</Modal>;

  return (
    <Modal title={c.name || c.phone} onClose={onClose} wide>
      {err && <p className="inc-bad">{err}</p>}
      {msg && <p className="inc-green">{msg}</p>}
      {c.optedOut && <p className="cd-banner red">Opted out {fmtDay(c.optedOut.at)} — {c.optedOut.reason}. College sends never reach this person.</p>}
      {c.lead && <p className="cd-banner blue">Already a lead: <Link to={`/leads/${c.lead._id}`}>{c.lead.name}</Link>{c.lead.stage ? ` · ${c.lead.stage}` : ''}{c.lead.owner ? ` · ${c.lead.owner}` : ''}</p>}
      {c.student && <p className="cd-banner green">Joined: a student with this number ({c.student.name}).</p>}

      {!edit ? (
        <div className="inc-kv">
          <span>Phone</span><b>+{c.phone}</b>
          <span>College</span><b>{c.collegeName}</b>
          <span>Passout year</span><b>{c.passoutYear || '—'}</b>
          <span>Branch</span><b>{c.branch || '—'}</b>
          <span>Email</span><b>{c.email || '—'}</b>
          <span>Tags</span><b>{c.tags.length ? c.tags.join(', ') : '—'}</b>
          <span>Got data from</span><b>{c.sources.map((s) => `${s.source} (${fmtDay(s.at)})`).join('; ') || '—'}</b>
          <span>Added on</span><b>{fmtDay(c.createdAt)}</b>
          <span>Last connected</span><b><LastLine last={c.last} /></b>
          {c.extra && Object.entries(c.extra).map(([k, v]) => <React.Fragment key={k}><span>{k}</span><b>{v}</b></React.Fragment>)}
        </div>
      ) : (
        <div className="emp-grid c2 cd-edit">
          {[['name', 'Name'], ['phone', 'Phone'], ['email', 'Email'], ['branch', 'Branch'], ['passoutYear', 'Passout year'], ['tags', 'Tags (comma separated)']].map(([k, label]) => (
            <div className="emp-field" key={k}><label>{label}</label><input className="emp-input" value={edit[k] ?? ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></div>
          ))}
          <div className="emp-field"><label>College</label>
            <select className="emp-select" value={edit.collegeId} onChange={(e) => setEdit({ ...edit, collegeId: e.target.value })}>
              {colleges.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}
            </select>
          </div>
        </div>
      )}

      {perms.canManage && (
        <div className="emp-row cd-actions">
          {!edit && <button type="button" className="emp-btn ghost sm" onClick={() => setEdit({ name: c.name, phone: c.phone, email: c.email || '', branch: c.branch || '', passoutYear: c.passoutYear || '', tags: c.tags.join(', '), collegeId: c.collegeId })}>✏️ Edit</button>}
          {edit && <>
            <button type="button" className="emp-btn sm" disabled={busy} onClick={() => act(() => collegeDataApi.updateContact(c._id, edit), (r) => { setC(r); setEdit(null); })}>Save</button>
            <button type="button" className="emp-btn ghost sm" onClick={() => setEdit(null)}>Cancel</button>
          </>}
          {!c.lead && !c.leadId && <button type="button" className="emp-btn good sm" onClick={() => setConvert({ course: '', note: '' })}>➜ Convert to lead</button>}
          {c.optedOut
            ? <button type="button" className="emp-btn ghost sm" disabled={busy} onClick={() => window.confirm('Remove the opt-out? Only do this if the person asked to receive messages again.') && act(() => collegeDataApi.optOut([c._id], false), () => collegeDataApi.contact(id).then(setC))}>Remove opt-out</button>
            : <button type="button" className="emp-btn ghost sm" disabled={busy} onClick={() => { const r = window.prompt('Why? (for example "Asked not to be messaged")', 'Asked not to be messaged'); if (r !== null) act(() => collegeDataApi.optOut([c._id], true, r), () => collegeDataApi.contact(id).then(setC)); }}>🚫 Opt out</button>}
        </div>
      )}

      {convert && (
        <div className="emp-card cd-sub">
          <h3>Convert to lead</h3>
          <p className="emp-muted cd-small">Creates a CRM lead (source "College Data") and assigns it the normal way. If a lead with this number already exists, the contact is linked to it instead.</p>
          <div className="emp-grid c2">
            <div className="emp-field"><label>Course interest (optional)</label><input className="emp-input" value={convert.course} onChange={(e) => setConvert({ ...convert, course: e.target.value })} /></div>
            <div className="emp-field"><label>Note (optional)</label><input className="emp-input" value={convert.note} onChange={(e) => setConvert({ ...convert, note: e.target.value })} /></div>
          </div>
          <div className="inc-modal-actions">
            <button type="button" className="emp-btn ghost" onClick={() => setConvert(null)}>Cancel</button>
            <button type="button" className="emp-btn good" disabled={busy} onClick={() => act(() => collegeDataApi.convert(c._id, convert), (r) => { setConvert(null); setMsg(r.linked ? 'Linked to the existing lead with this number.' : 'Lead created.'); collegeDataApi.contact(id).then(setC); })}>Convert</button>
          </div>
        </div>
      )}

      <h3 className="inc-h3 cd-mt">Contact history</h3>
      {perms.canManage && (
        <div className="cd-touch">
          <select className="emp-select" value={touch.kind} onChange={(e) => setTouch({ ...touch, kind: e.target.value })}>
            <option value="call">📞 Call</option><option value="visit">🏫 Visit</option><option value="note">📝 Note</option>
          </select>
          <input className="emp-input" placeholder="What happened? (for example: Called, interested in Java batch)" value={touch.text} onChange={(e) => setTouch({ ...touch, text: e.target.value })} />
          <button type="button" className="emp-btn sm" disabled={busy || !touch.text.trim()} onClick={() => act(() => collegeDataApi.logTouch(c._id, touch), (r) => { setC(r); setTouch({ kind: touch.kind, text: '' }); })}>Log</button>
        </div>
      )}
      {!c.history.length ? <p className="emp-empty">No contact yet.</p> : (
        <ul className="inc-history cd-history">
          {c.history.map((h, i) => (
            <li key={i}>
              <b>{HOW[h.kind] || h.kind}</b> · {h.text}
              {h.status && <span className={`cd-dot ${h.status}`}> {h.status}</span>}
              {h.error && <span className="inc-bad"> — {h.error}</span>}
              <div className="emp-muted cd-small">{fmtWhen(h.at)}{h.byName ? ` · ${h.byName}` : ''}{h.outside ? ' · sent from another WhatsApp send' : ''}</div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
};

const ContactsTab: React.FC<{ perms: Perms; initialCollege?: string; initialUpload?: string; onChanged: () => void }> = ({ perms, initialCollege, initialUpload, onChanged }) => {
  const [colleges, setColleges] = useState<College[]>([]);
  const [uploads, setUploads] = useState<{ _id: string; label: string; count: number }[]>([]);
  const [filter, setFilter] = useState<Filter>({ collegeIds: initialCollege ? [initialCollege] : [], importIds: initialUpload ? [initialUpload] : [] });
  const [status, setStatus] = useState<ContactQuery['status']>('active');
  const [sort, setSort] = useState('recent');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ rows: Contact[]; total: number; limit: number } | null>(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(!!(initialCollege || initialUpload));

  useEffect(() => {
    collegeDataApi.colleges().then(setColleges).catch(() => undefined);
    collegeDataApi.uploadChoices().then(setUploads).catch(() => undefined);
  }, []);
  useEffect(() => { const tm = setTimeout(() => { setFilter((f) => ({ ...f, search: search.trim() || undefined })); setPage(1); }, 300); return () => clearTimeout(tm); }, [search]);
  const load = useCallback(async () => {
    try { setData(await collegeDataApi.contacts({ ...filter, status, sort, page, limit: 50 })); setErr(''); } catch (e) { setErr(cdErr(e)); }
  }, [filter, status, sort, page]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPicked(new Set()); }, [filter, status]);

  const ids = [...picked];
  const bulk = async (fn: () => Promise<any>, done: string) => {
    try { await fn(); setPicked(new Set()); await load(); onChanged(); window.alert(done); } catch (e) { window.alert(cdErr(e)); }
  };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <div>
      <div className="inc-toolbar">
        <div className="emp-row">
          <input className="emp-input cd-search" placeholder="Search name, phone or email" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button type="button" className={`emp-btn ghost sm ${hasFilter({ ...filter, search: undefined }) ? 'cd-on' : ''}`} onClick={() => setShowFilters(!showFilters)}>⚲ Filters{hasFilter({ ...filter, search: undefined }) ? ' •' : ''}</button>
          <select className="emp-select cd-auto" value={status} onChange={(e) => { setStatus(e.target.value as any); setPage(1); }}>
            {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className="emp-select cd-auto" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="recent">Newest added</option><option value="name">Name</option><option value="year">Passout year</option>
            <option value="contacted">Recently contacted</option><option value="stale">Longest not contacted</option>
          </select>
        </div>
        {perms.canExport && <button type="button" className="emp-btn ghost sm" onClick={() => collegeDataApi.exportCsv({ ...filter, status }).catch((e) => setErr(cdErr(e)))}>⬇ Download CSV</button>}
      </div>
      {showFilters && (
        <div className="emp-card">
          <FilterPanel value={filter} onChange={(f) => { setFilter(f); setPage(1); }} colleges={colleges} uploads={uploads} />
          {hasFilter({ ...filter, search: undefined }) && <button type="button" className="inc-link" onClick={() => setFilter({ search: filter.search })}>Clear filters</button>}
        </div>
      )}
      {err && <p className="inc-bad">{err}</p>}
      {perms.canManage && picked.size > 0 && (
        <div className="cd-bulk">
          <b>{picked.size} selected</b>
          <button type="button" className="emp-btn ghost sm" onClick={() => { const tag = window.prompt('Tag to add (comma separate several)'); if (tag) bulk(() => collegeDataApi.tags(ids, tag), 'Tags added.'); }}>🏷 Add tag</button>
          <button type="button" className="emp-btn ghost sm" onClick={() => { const r = window.prompt('Why are they opting out?', 'Asked not to be messaged'); if (r !== null) bulk(() => collegeDataApi.optOut(ids, true, r), 'Marked as opted out.'); }}>🚫 Opt out</button>
          <button type="button" className="emp-btn danger sm" onClick={() => window.confirm(`Delete ${picked.size} contact(s)? Their history goes too. This cannot be undone.`) && bulk(() => collegeDataApi.deleteContacts(ids), 'Deleted.')}>Delete</button>
        </div>
      )}
      <div className="emp-card">
        {!data ? <p className="emp-muted">Loading…</p> : !data.rows.length ? (
          <p className="emp-empty">{hasFilter(filter) || status !== 'active' ? 'No contacts match.' : 'No contacts yet. Use “Add data” to upload an Excel sheet, paste rows, or send them by API.'}</p>
        ) : (
          <div className="emp-table-wrap">
            <table className="emp-table">
              <thead><tr>
                {perms.canManage && <th><input type="checkbox" aria-label="Select all" checked={data.rows.every((r) => picked.has(r._id))} onChange={(e) => setPicked(e.target.checked ? new Set(data.rows.map((r) => r._id)) : new Set())} /></th>}
                <th>Name</th><th>College</th><th>Passout</th><th>Branch</th><th>Last connected</th><th />
              </tr></thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r._id} className="click" onClick={() => setOpen(r._id)}>
                    {perms.canManage && <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${r.name}`} checked={picked.has(r._id)} onChange={(e) => { const s = new Set(picked); if (e.target.checked) s.add(r._id); else s.delete(r._id); setPicked(s); }} /></td>}
                    <td><b>{r.name || '—'}</b><div className="emp-muted cd-small">+{r.phone}</div></td>
                    <td>{r.collegeName}</td>
                    <td>{r.passoutYear || '—'}</td>
                    <td>{r.branch || '—'}</td>
                    <td><LastLine last={r.last} /></td>
                    <td className="cd-flags">
                      {r.optedOut && <span className="emp-badge red">Opted out</span>}
                      {r.lead && <span className="emp-badge blue">Lead</span>}
                      {r.student && <span className="emp-badge green">Joined</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total > data.limit && (
          <div className="cd-pager">
            <button type="button" className="emp-btn ghost sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Prev</button>
            <span>Page {page} of {pages} · {data.total.toLocaleString('en-IN')} contacts</span>
            <button type="button" className="emp-btn ghost sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next ›</button>
          </div>
        )}
        {data && data.total <= data.limit && data.total > 0 && <p className="emp-muted cd-small">{data.total} contact{data.total === 1 ? '' : 's'}</p>}
      </div>
      {open && <ContactPanel id={open} colleges={colleges} perms={perms} onClose={() => { setOpen(''); load(); }} onChanged={onChanged} />}
    </div>
  );
};

export default ContactsTab;
