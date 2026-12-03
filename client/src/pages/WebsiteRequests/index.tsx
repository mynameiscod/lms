import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { Modal } from '../../components/common';
import { websiteRequestApi, WrDetail, WrFilters, WrKind, WrMeta, WrRow } from '../../api/websiteRequestApi';
import './WebsiteRequests.css';

/**
 * Website Requests (2026-12-03): "Join our team" and "Hire from us" from www.codebegun.com.
 * Two tabs, each behind its own permission (the server checks it on every call). Kept apart from
 * leads. The open tab lives in the URL (?tab=join-team | hire-from-us), and an alert link adds
 * &open=<id> to open that entry straight away.
 */

const TAB: Record<WrKind, { slug: string; label: string; icon: string }> = {
  join_team: { slug: 'join-team', label: 'Join Our Team', icon: 'fa-solid fa-user-plus' },
  hire: { slug: 'hire-from-us', label: 'Hire From Us', icon: 'fa-solid fa-building' },
};
const kindOfSlug = (s: string | null): WrKind | null => (s === 'join-team' ? 'join_team' : s === 'hire-from-us' ? 'hire' : null);

const fmtDate = (d: string) => new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtDay = (d: string) => new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' });
const digits = (p: string) => p.replace(/\D/g, '');
const waNumber = (p: string) => { const d = digits(p); return d.length === 10 ? `91${d}` : d; };

const StatusChip: React.FC<{ status: string; label: string }> = ({ status, label }) => (
  <span className={`wr-status wr-s-${status}`}>{label}</span>
);

const Contact: React.FC<{ r: WrRow; compact?: boolean }> = ({ r, compact }) => (
  <div className={`wr-contact ${compact ? 'compact' : ''}`}>
    <a href={`tel:${r.phone.replace(/[^\d+]/g, '')}`} className="wr-cbtn" title={`Call ${r.phone}`} onClick={e => e.stopPropagation()}><i className="fa-solid fa-phone" aria-hidden="true" />{!compact && ' Call'}</a>
    <a href={`mailto:${r.email}`} className="wr-cbtn" title={`Email ${r.email}`} onClick={e => e.stopPropagation()}><i className="fa-solid fa-envelope" aria-hidden="true" />{!compact && ' Email'}</a>
    <a href={`https://wa.me/${waNumber(r.phone)}`} target="_blank" rel="noopener noreferrer" className="wr-cbtn wa" title="WhatsApp" onClick={e => e.stopPropagation()}><i className="fa-brands fa-whatsapp" aria-hidden="true" />{!compact && ' WhatsApp'}</a>
    {r.kind === 'join_team' && r.profileUrl && /^https?:\/\//i.test(r.profileUrl) && (
      <a href={r.profileUrl} target="_blank" rel="noopener noreferrer nofollow" className="wr-cbtn" title="Open profile link" onClick={e => e.stopPropagation()}><i className="fa-solid fa-id-badge" aria-hidden="true" />{!compact && ' Profile'}</a>
    )}
  </div>
);

const WebsiteRequests: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const [meta, setMeta] = useState<WrMeta | null>(null);
  const [metaError, setMetaError] = useState('');
  const kind: WrKind | null = useMemo(() => {
    if (!meta) return null;
    const want = kindOfSlug(params.get('tab'));
    return want && meta.kinds.includes(want) ? want : meta.kinds[0];
  }, [meta, params]);

  const [filters, setFilters] = useState<WrFilters>({ page: 1 });
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<WrRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [people, setPeople] = useState<{ _id: string; name: string }[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState('');
  const openId = params.get('open');

  const loadMeta = useCallback(() => websiteRequestApi.meta().then(setMeta).catch(e => setMetaError(e.message)), []);
  useEffect(() => { loadMeta(); }, [loadMeta]);

  // A new tab starts with clear filters.
  const lastKind = useRef<WrKind | null>(null);
  useEffect(() => {
    if (!kind || lastKind.current === kind) return;
    lastKind.current = kind;
    setFilters({ page: 1 }); setSearch('');
    websiteRequestApi.people(kind).then(setPeople).catch(() => setPeople([]));
  }, [kind]);

  // Search waits for a pause in typing.
  useEffect(() => {
    const t = window.setTimeout(() => setFilters(f => (f.q === (search.trim() || undefined) ? f : { ...f, q: search.trim() || undefined, page: 1 })), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    if (!kind) return;
    setLoading(true); setError('');
    try {
      const r = await websiteRequestApi.list(kind, filters);
      setRows(r.rows); setTotal(r.total);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }, [kind, filters]);
  useEffect(() => { if (lastKind.current === kind) load(); }, [load, kind]);

  const flash = (m: string) => { setToast(m); window.setTimeout(() => setToast(''), 2600); };
  const setTab = (k: WrKind) => setParams({ tab: TAB[k].slug }, { replace: false });
  const openRow = (id: string) => { const p = new URLSearchParams(params); p.set('open', id); if (kind) p.set('tab', TAB[kind].slug); setParams(p); };
  const closeRow = () => { const p = new URLSearchParams(params); p.delete('open'); setParams(p); };
  const set = (p: Partial<WrFilters>) => setFilters(f => ({ ...f, ...p, page: p.page ?? 1 }));
  const anyFilter = !!(filters.q || filters.status || filters.role || filters.experience || filters.assignedTo || filters.from || filters.to);

  if (metaError) return <div className="wr-page"><div className="wr-empty">{metaError}</div></div>;
  if (!meta || !kind) return <div className="wr-page"><div className="wr-loading">Loading…</div></div>;

  const statuses = meta.statuses[kind] || [];
  const statusLabel = (s: string) => statuses.find(x => x.value === s)?.label || s;
  const pages = Math.max(1, Math.ceil(total / 25));
  const page = filters.page || 1;

  return (
    <div className="wr-page">
      <header className="wr-head">
        <div>
          <h1><i className="fa-solid fa-inbox" aria-hidden="true" /> Website Requests</h1>
          <p>Forms filled on the website. They are kept apart from student leads.</p>
        </div>
        <div className="wr-head-actions">
          <button type="button" className="wr-btn ghost" onClick={() => setSettingsOpen(true)}><i className="fa-solid fa-bell" aria-hidden="true" /> Alert emails</button>
          <button type="button" className="wr-btn" onClick={() => websiteRequestApi.downloadCsv(kind, filters).catch(e => flash(e.message))}><i className="fa-solid fa-download" aria-hidden="true" /> Download CSV</button>
        </div>
      </header>

      <div className="wr-tabs" role="tablist">
        {meta.kinds.map(k => (
          <button key={k} type="button" role="tab" aria-selected={k === kind} className={k === kind ? 'active' : ''} onClick={() => setTab(k)}>
            <i className={TAB[k].icon} aria-hidden="true" /> {TAB[k].label}
            {(meta.counts[k] || 0) > 0 && <span className="wr-new" title="New, not yet worked">{meta.counts[k]} new</span>}
          </button>
        ))}
      </div>

      <div className="wr-filters">
        <label className="wr-search">
          <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder={kind === 'join_team' ? 'Search name, email or phone' : 'Search company, HR name, email or phone'} aria-label="Search" />
        </label>
        <select value={filters.status || ''} onChange={e => set({ status: e.target.value || undefined })} aria-label="Status">
          <option value="">All statuses</option>
          {statuses.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        {kind === 'join_team' && (
          <>
            <select value={filters.role || ''} onChange={e => set({ role: e.target.value || undefined })} aria-label="Role">
              <option value="">All roles</option>
              {meta.roles.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
            <select value={filters.experience || ''} onChange={e => set({ experience: e.target.value || undefined })} aria-label="Experience">
              <option value="">All experience</option>
              {meta.experience.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </>
        )}
        {kind === 'hire' && (
          <select value={filters.assignedTo || ''} onChange={e => set({ assignedTo: e.target.value || undefined })} aria-label="Assigned to">
            <option value="">Anyone assigned</option>
            <option value="none">Not assigned</option>
            {people.map(p => <option key={p._id} value={p._id}>{p.name}</option>)}
          </select>
        )}
        <label className="wr-date"><span>From</span><input type="date" value={filters.from || ''} max={filters.to || undefined} onChange={e => set({ from: e.target.value || undefined })} /></label>
        <label className="wr-date"><span>To</span><input type="date" value={filters.to || ''} min={filters.from || undefined} onChange={e => set({ to: e.target.value || undefined })} /></label>
        {anyFilter && <button type="button" className="wr-clear" onClick={() => { setSearch(''); setFilters({ page: 1 }); }}>Clear</button>}
      </div>

      {error && <div className="wr-error" role="alert">{error}</div>}

      <div className="wr-count">{loading ? 'Loading…' : `${total} ${total === 1 ? 'entry' : 'entries'}`}</div>

      {!loading && !rows.length ? (
        <div className="wr-empty">
          <i className="fa-regular fa-folder-open" aria-hidden="true" />
          <p>{anyFilter ? 'Nothing matches these filters.' : `No ${TAB[kind].label} forms yet. New ones from the website appear here.`}</p>
        </div>
      ) : (
        <>
          <div className="wr-table-wrap">
            <table className="wr-table">
              <thead>
                {kind === 'join_team' ? (
                  <tr><th>Date</th><th>Name</th><th>Phone</th><th>Email</th><th>Role</th><th>Experience</th><th>Status</th><th>Assigned to</th></tr>
                ) : (
                  <tr><th>Date</th><th>Company</th><th>HR name</th><th>Phone</th><th>Email</th><th className="num">Positions</th><th>Location</th><th>Status</th><th>Assigned to</th></tr>
                )}
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id} className={r.status === 'new' ? 'is-new' : ''} onClick={() => openRow(r.id)} tabIndex={0}
                    onKeyDown={e => { if (e.key === 'Enter') openRow(r.id); }} aria-label={`Open ${r.name || r.company}`}>
                    <td className="nowrap">{fmtDate(r.createdAt)}</td>
                    {kind === 'join_team' ? (
                      <>
                        <td className="strong">{r.name}</td><td className="nowrap">{r.phone}</td><td className="wr-ellipsis">{r.email}</td>
                        <td>{r.role}</td><td className="nowrap">{r.experience}</td>
                      </>
                    ) : (
                      <>
                        <td className="strong">{r.company}</td><td>{r.hrName}</td><td className="nowrap">{r.phone}</td><td className="wr-ellipsis">{r.email}</td>
                        <td className="num">{r.positions}</td><td>{r.address}</td>
                      </>
                    )}
                    <td><StatusChip status={r.status} label={statusLabel(r.status)} /></td>
                    <td className={r.assignedTo ? '' : 'muted'}>{r.assignedTo?.name || 'Not assigned'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="wr-cards">
            {rows.map(r => (
              <li key={r.id} className={r.status === 'new' ? 'is-new' : ''}>
                <button type="button" className="wr-card-main" onClick={() => openRow(r.id)}>
                  <div className="wr-card-top">
                    <strong>{r.kind === 'join_team' ? r.name : r.company}</strong>
                    <StatusChip status={r.status} label={statusLabel(r.status)} />
                  </div>
                  <div className="wr-card-sub">
                    {r.kind === 'join_team' ? `${r.role} · ${r.experience}` : `${r.hrName} · ${r.positions} position${r.positions === 1 ? '' : 's'} · ${r.address}`}
                  </div>
                  <div className="wr-card-meta">{fmtDay(r.createdAt)} · {r.assignedTo?.name || 'Not assigned'}</div>
                </button>
                <Contact r={r} compact />
              </li>
            ))}
          </ul>

          {pages > 1 && (
            <nav className="wr-pager" aria-label="Pages">
              <button type="button" disabled={page <= 1} onClick={() => set({ page: page - 1 })}><i className="fa-solid fa-chevron-left" aria-hidden="true" /> Previous</button>
              <span>Page {page} of {pages}</span>
              <button type="button" disabled={page >= pages} onClick={() => set({ page: page + 1 })}>Next <i className="fa-solid fa-chevron-right" aria-hidden="true" /></button>
            </nav>
          )}
        </>
      )}

      {openId && (
        <DetailDrawer id={openId} statuses={statuses} people={people} onClose={closeRow}
          onChanged={() => { load(); loadMeta(); }} flash={flash} />
      )}

      {settingsOpen && (
        <AlertEmails meta={meta} onClose={() => setSettingsOpen(false)} onSaved={s => { setMeta({ ...meta, settings: s }); setSettingsOpen(false); flash('Alert emails saved.'); }} />
      )}

      {toast && <div className="wr-toast" role="status">{toast}</div>}
    </div>
  );
};

/* ── One entry ─────────────────────────────────────────────────────────────────────────────── */

const DetailDrawer: React.FC<{
  id: string; statuses: { value: string; label: string }[]; people: { _id: string; name: string }[];
  onClose: () => void; onChanged: () => void; flash: (m: string) => void;
}> = ({ id, statuses, people, onClose, onChanged, flash }) => {
  const [d, setD] = useState<WrDetail | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let on = true;
    setD(null); setError('');
    websiteRequestApi.get(id).then(x => { if (on) setD(x); }).catch(e => { if (on) setError(e.message); });
    return () => { on = false; };
  }, [id]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const run = async (p: Promise<WrDetail>, done: string) => {
    setBusy(true);
    try { setD(await p); onChanged(); flash(done); return true; }
    catch (e: any) { flash(e.message); return false; }
    finally { setBusy(false); }
  };

  const isJoin = d?.kind === 'join_team';
  // On the page body, so no parent layout (zoom, transforms) can narrow or shift the panel.
  return createPortal(
    <div className="wr-drawer-backdrop" onClick={onClose}>
      <aside className="wr-drawer" role="dialog" aria-modal="true" aria-label="Website request" onClick={e => e.stopPropagation()}>
        <div className="wr-drawer-head">
          <div>
            <div className="wr-drawer-kicker">{d ? (isJoin ? 'Join Our Team' : 'Hire From Us') : ''}</div>
            <h2>{d ? (isJoin ? d.name : d.company) : error ? 'Not available' : 'Loading…'}</h2>
            {d && <div className="wr-drawer-sub">{isJoin ? `${d.role} · ${d.experience}` : `${d.hrName} · ${d.positions} position${d.positions === 1 ? '' : 's'}`} · {fmtDate(d.createdAt)}</div>}
          </div>
          <button type="button" className="wr-x" onClick={onClose} aria-label="Close"><i className="fa-solid fa-xmark" aria-hidden="true" /></button>
        </div>

        {error && <div className="wr-error" role="alert">{error}</div>}
        {d && (
          <div className="wr-drawer-body">
            <Contact r={d} />

            <div className="wr-controls">
              <label>
                <span>Status</span>
                <select value={d.status} disabled={busy} onChange={e => run(websiteRequestApi.update(d.id, { status: e.target.value }), 'Status changed.')}>
                  {statuses.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </label>
              <label>
                <span>Assigned to</span>
                <select value={d.assignedTo?._id || ''} disabled={busy} onChange={e => run(websiteRequestApi.update(d.id, { assignedTo: e.target.value || null }), e.target.value ? 'Assigned. They have been told.' : 'Unassigned.')}>
                  <option value="">Not assigned</option>
                  {d.assignedTo && !people.some(p => p._id === d.assignedTo!._id) && <option value={d.assignedTo._id}>{d.assignedTo.name}</option>}
                  {people.map(p => <option key={p._id} value={p._id}>{p.name}</option>)}
                </select>
              </label>
            </div>

            <dl className="wr-details">
              {isJoin ? (
                <>
                  <dt>Phone</dt><dd>{d.phone}</dd>
                  <dt>Email</dt><dd className="break">{d.email}</dd>
                  <dt>Role</dt><dd>{d.role}</dd>
                  <dt>Experience</dt><dd>{d.experience}</dd>
                  <dt>Profile</dt><dd className="break">{d.profileUrl ? <a href={d.profileUrl} target="_blank" rel="noopener noreferrer nofollow">{d.profileUrl}</a> : <span className="muted">Not given</span>}</dd>
                </>
              ) : (
                <>
                  <dt>HR name</dt><dd>{d.hrName}</dd>
                  <dt>Phone</dt><dd>{d.phone}</dd>
                  <dt>Email</dt><dd className="break">{d.email}</dd>
                  <dt>Positions</dt><dd>{d.positions}</dd>
                  <dt>Location</dt><dd>{d.address}</dd>
                </>
              )}
              {d.pageUrl && <><dt>Sent from</dt><dd className="break muted">{d.pageUrl}</dd></>}
            </dl>

            <section className="wr-block">
              <h3>{isJoin ? 'Message' : 'Job description'}</h3>
              {(isJoin ? d.message : d.jobDescription)
                ? <p className="wr-longtext">{isJoin ? d.message : d.jobDescription}</p>
                : <p className="muted">No message.</p>}
            </section>

            <section className="wr-block">
              <h3>Notes</h3>
              <form className="wr-note-add" onSubmit={async e => { e.preventDefault(); if (note.trim() && await run(websiteRequestApi.addNote(d.id, note.trim()), 'Note added.')) setNote(''); }}>
                <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={2000} placeholder="What happened? e.g. Called, interview on Monday 11 am" aria-label="Add a note" />
                <button type="submit" className="wr-btn" disabled={busy || !note.trim()}>Add note</button>
              </form>
              {d.notes.length ? (
                <ul className="wr-notes">
                  {d.notes.map(n => <li key={n.id}><div className="wr-note-meta"><strong>{n.byName}</strong> · {fmtDate(n.at)}</div><p>{n.text}</p></li>)}
                </ul>
              ) : <p className="muted">No notes yet.</p>}
            </section>

            <section className="wr-block">
              <h3>History</h3>
              <ul className="wr-history">
                {d.history.map((h, i) => <li key={i}><span className="when">{fmtDate(h.at)}</span><span><strong>{h.byName}</strong>: {h.change}</span></li>)}
              </ul>
              {(d.alerts.email || d.alerts.bell) && (
                <p className="wr-alerts muted">Alert email: {d.alerts.email || 'pending'} · LMS alert: {d.alerts.bell || 'pending'}</p>
              )}
            </section>
          </div>
        )}
      </aside>
    </div>,
    document.body,
  );
};

/* ── Who is emailed ────────────────────────────────────────────────────────────────────────── */

const AlertEmails: React.FC<{ meta: WrMeta; onClose: () => void; onSaved: (s: WrMeta['settings']) => void }> = ({ meta, onClose, onSaved }) => {
  const [join, setJoin] = useState((meta.settings.joinTeamEmails || []).join('\n'));
  const [hire, setHire] = useState((meta.settings.hireEmails || []).join('\n'));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const split = (s: string) => s.split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
  const save = async () => {
    setBusy(true); setError('');
    try {
      onSaved(await websiteRequestApi.saveSettings({
        ...(meta.kinds.includes('join_team') ? { joinTeamEmails: split(join) } : {}),
        ...(meta.kinds.includes('hire') ? { hireEmails: split(hire) } : {}),
      }));
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  };
  return (
    <Modal isOpen onClose={onClose} title="Alert emails" size="medium">
      <div className="wr-settings">
        <p className="muted">Every new form sends an email and an LMS alert. Put one email per line. Leave a box empty to email the people who can open that tab.</p>
        {meta.kinds.includes('join_team') && (
          <label><span>Join Our Team (HR)</span><textarea rows={3} value={join} onChange={e => setJoin(e.target.value)} placeholder="hr@codebegun.com" /></label>
        )}
        {meta.kinds.includes('hire') && (
          <label><span>Hire From Us (placement team, sent right away)</span><textarea rows={3} value={hire} onChange={e => setHire(e.target.value)} placeholder="placements@codebegun.com" /></label>
        )}
        {error && <div className="wr-error" role="alert">{error}</div>}
        <div className="wr-settings-actions">
          <button type="button" className="wr-btn ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="wr-btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </Modal>
  );
};

export default WebsiteRequests;
