import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { googleApi, sheetSyncApi, syncError, GoogleStatus, Sync, Options } from '../../api/sheetSyncApi';
import SheetSyncEditor, { criteriaSummary } from './SheetSyncEditor';
import './SheetSync.css';

/**
 * Drives & Interviews → Google Sheets Sync (2026-12-09). A placement officer picks students and the
 * details a company asked for, and the LMS keeps a Google Sheet of them up to date.
 * The institute's Google account is connected once at the top of this page.
 */
const when = (d?: string | null) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');

const SheetSyncPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const [google, setGoogle] = useState<GoogleStatus | null>(null);
  const [syncs, setSyncs] = useState<Sync[] | null>(null);
  const [options, setOptions] = useState<Options | null>(null);
  const [editing, setEditing] = useState<Sync | 'new' | null>(null);
  const [busy, setBusy] = useState<string>('');
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string; link?: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [gs, list, opts] = await Promise.all([googleApi.status(), sheetSyncApi.list(), sheetSyncApi.options()]);
      setGoogle(gs); setSyncs(list); setOptions(opts);
    } catch (e) { setMsg({ tone: 'bad', text: syncError(e) }); setSyncs([]); }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Back from Google's sign-in.
  useEffect(() => {
    const g = params.get('google');
    if (!g) return;
    setMsg(g === 'connected' ? { tone: 'ok', text: `Google connected${params.get('email') ? ` as ${params.get('email')}` : ''}. You can now create syncs.` } : { tone: 'bad', text: params.get('message') || 'Could not connect Google.' });
    setParams({}, { replace: true });
  }, [params, setParams]);

  const act = async (key: string, fn: () => Promise<any>, ok?: string) => {
    setBusy(key); setMsg(null);
    try { const r = await fn(); if (ok) setMsg({ tone: 'ok', text: ok }); await load(); return r; } catch (e) { setMsg({ tone: 'bad', text: syncError(e) }); return null; } finally { setBusy(''); }
  };

  const connect = async () => {
    setBusy('connect');
    try { window.location.href = await googleApi.connectUrl(); } catch (e) { setMsg({ tone: 'bad', text: syncError(e) }); setBusy(''); }
  };

  if (editing && options) {
    return (
      <SheetSyncEditor
        options={options} google={google} sync={editing === 'new' ? null : editing}
        onCancel={() => setEditing(null)}
        onSaved={async (s, created) => { setEditing(null); await load(); setMsg({ tone: s.lastResult?.ok === false ? 'bad' : 'ok', text: s.lastResult?.ok === false ? `Saved, but the sheet could not be written: ${s.lastResult.error}` : `${created ? 'Sync created' : 'Saved'}. ${s.lastResult?.rows ?? 0} students are in the sheet.`, link: s.sheet.url }); }}
      />
    );
  }

  return (
    <div className="ss-page">
      <header className="ss-head">
        <div>
          <h1><i className="bi bi-file-earmark-spreadsheet" aria-hidden="true" /> Google Sheets Sync</h1>
          <p>Send students' details for a drive to a Google Sheet: the fields the company asked for, kept up to date.</p>
        </div>
        {/* Opens without Google too: the same choices can be downloaded as Excel. */}
        <button type="button" className="ss-btn primary" disabled={!options} onClick={() => setEditing('new')}>
          <i className="bi bi-plus-lg" aria-hidden="true" /> {google?.connected ? 'New sync' : 'New student sheet'}
        </button>
      </header>

      {msg && (
        <div className={`ss-note ${msg.tone}`} role={msg.tone === 'bad' ? 'alert' : 'status'}>
          <i className={`bi ${msg.tone === 'ok' ? 'bi-check-circle' : 'bi-exclamation-triangle'}`} aria-hidden="true" />
          <span>{msg.text} {msg.link && <a href={msg.link} target="_blank" rel="noopener noreferrer">Open the sheet <i className="bi bi-box-arrow-up-right" aria-hidden="true" /></a>}</span>
        </div>
      )}

      <section className="ss-card ss-google">
        <span className="ss-gicon" aria-hidden="true"><i className="bi bi-google" /></span>
        <div className="ss-google-text">
          <h2>Google account</h2>
          {!google ? <p>Loading…</p>
            : !google.configured ? <p>Google is not set up on this server yet. Ask the platform team to add the Google settings.</p>
            : google.connected ? <p>Connected as <b>{google.email || 'your Google account'}</b>. Sheets are created in this account's Drive and shared from it.{google.problem && <span className="ss-warn"> {google.problem}</span>}</p>
            : <p>Connect the institute's Google account once (for example the placements account). The LMS can only see the sheets it creates or that you pick, never the rest of your Drive.</p>}
        </div>
        <div className="ss-google-actions">
          {google?.configured && (!google.connected || google.problem) && (
            <button type="button" className="ss-btn primary" disabled={busy === 'connect'} onClick={connect}><i className="bi bi-google" aria-hidden="true" /> {google.connected ? 'Connect again' : 'Connect Google'}</button>
          )}
          {google?.connected && !google.problem && (
            <>
              <button type="button" className="ss-btn" disabled={!!busy} onClick={async () => { const r = await act('test', () => googleApi.test()); if (r) setMsg({ tone: 'ok', text: 'The connection works: a test sheet was created.', link: r.url }); }}>{busy === 'test' ? 'Testing…' : 'Test'}</button>
              <button type="button" className="ss-btn ghost" disabled={!!busy} onClick={() => { if (window.confirm('Disconnect Google? Syncs stop updating until it is connected again. The sheets themselves stay in Google Drive.')) act('disc', () => googleApi.disconnect(), 'Google disconnected.'); }}>Disconnect</button>
            </>
          )}
        </div>
      </section>

      <section className="ss-card">
        <h2 className="ss-card-title">Syncs</h2>
        {syncs === null && <p className="ss-muted">Loading…</p>}
        {syncs && !syncs.length && (
          <div className="ss-empty">
            <i className="bi bi-table" aria-hidden="true" />
            <p>No syncs yet. {google?.connected ? 'Create one for your next drive.' : 'Click “New student sheet” to choose students and fields and download them as Excel. Connect Google to keep a Google Sheet updated instead.'}</p>
          </div>
        )}
        {!!syncs?.length && (
          <ul className="ss-list">
            {syncs.map((s) => (
              <li key={s._id} className={s.active ? '' : 'paused'}>
                <div className="ss-item-main">
                  <div className="ss-item-title">
                    <b>{s.name}</b>
                    {!s.active ? <span className="ss-pill">Paused</span> : s.autoSync ? <span className="ss-pill ok">Auto sync · every {s.intervalMinutes} min</span> : <span className="ss-pill">Manual</span>}
                  </div>
                  <div className="ss-item-meta">
                    <span><i className="bi bi-people" aria-hidden="true" /> {criteriaSummary(s.criteria, options)}</span>
                    <span><i className="bi bi-layout-three-columns" aria-hidden="true" /> {s.columns.length} columns</span>
                    <span><i className="bi bi-person-check" aria-hidden="true" /> Shared with {s.share.length || 'nobody'}{s.share.some((x) => x.error) ? ' (some failed)' : ''}</span>
                  </div>
                  <div className={`ss-item-last ${s.lastResult?.ok === false ? 'bad' : ''}`}>
                    {!s.lastResult ? 'Not synced yet'
                      : s.lastResult.ok ? <>Last synced {when(s.lastResult.at)} · {s.lastResult.rows} students{s.lastResult.resumesOnDrive ? <> · <i className="bi bi-google" aria-hidden="true" /> {s.lastResult.resumesOnDrive} resumes on Drive</> : null}</>
                      : <>Failed {when(s.lastResult.at)}: {s.lastResult.error}</>}
                  </div>
                  {s.lastResult?.ok && s.lastResult.warning && <div className="ss-item-warn"><i className="bi bi-exclamation-triangle" aria-hidden="true" /> {s.lastResult.warning}</div>}
                </div>
                <div className="ss-item-actions">
                  {s.sheet.url && <a className="ss-btn" href={s.sheet.url} target="_blank" rel="noopener noreferrer"><i className="bi bi-box-arrow-up-right" aria-hidden="true" /> Open sheet</a>}
                  <button type="button" className="ss-btn" disabled={!!busy || !s.active} onClick={() => act(`sync-${s._id}`, () => sheetSyncApi.syncNow(s._id), 'Synced.')}>
                    {busy === `sync-${s._id}` ? <><span className="spinner-border spinner-border-sm" aria-hidden="true" /> Syncing…</> : <><i className="bi bi-arrow-repeat" aria-hidden="true" /> Sync now</>}
                  </button>
                  <button type="button" className="ss-btn" disabled={!!busy} onClick={() => setEditing(s)}><i className="bi bi-pencil" aria-hidden="true" /> Edit</button>
                  <button type="button" className="ss-btn ghost" disabled={!!busy} onClick={() => act(`pause-${s._id}`, () => sheetSyncApi.update(s._id, { active: !s.active }), s.active ? 'Paused.' : 'Resumed.')}>{s.active ? 'Pause' : 'Resume'}</button>
                  <button type="button" className="ss-btn ghost danger" disabled={!!busy} aria-label={`Delete ${s.name}`} onClick={() => { if (window.confirm(`Stop syncing "${s.name}"? The Google Sheet stays in Drive, but it will no longer be updated.`)) act(`del-${s._id}`, () => sheetSyncApi.remove(s._id), 'Sync deleted. The sheet stays in Google Drive.'); }}><i className="bi bi-trash" aria-hidden="true" /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

export default SheetSyncPage;
