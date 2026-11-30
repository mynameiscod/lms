import React, { useEffect, useState } from 'react';
import * as api from '../../api/labTrackApi';
import { Track, Lab } from '../../api/labTrackApi';
import { Spinner } from '../../components/common';

/**
 * Attach a track to a batch.
 *
 * This is the step that makes a plan real — until a batch points at a track, the
 * derivation has nothing to derive and students still see "no challenge scheduled".
 *
 * Every field here was previously only reachable by hand-assembling JSON, which is
 * exactly the kind of config that goes subtly wrong and is not noticed until a batch
 * gets nothing on a Monday. Preview is shown inline for that reason: you see what the
 * batch would get today, before you save.
 */

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const GATE_MODES: { key: string; label: string; help: string }[] = [
  { key: 'off', label: 'Off', help: 'Nothing is blocked. Start here and watch completion rates.' },
  { key: 'banner', label: 'Banner', help: 'A reminder only — nothing is blocked.' },
  { key: 'interstitial', label: 'Interstitial', help: 'A full-screen prompt they must dismiss. Still nothing blocked.' },
  { key: 'block', label: 'Block', help: 'Holds learning content until today is done. Exams, live classes, submissions, fees and support are never blocked.' },
];

const AssignPanel: React.FC = () => {
  const [batches, setBatches] = useState<any[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<any>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  /** New assignments: every batch ticked gets the same track and settings. */
  const [picked, setPicked] = useState<string[]>([]);
  const [batchQ, setBatchQ] = useState('');
  const [bulkResult, setBulkResult] = useState<any>(null);

  const [f, setF] = useState<any>({
    batchId: '', trackId: '', lab: 'thinking' as Lab,
    startDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),  // tomorrow
    workingDays: [1, 2, 3, 4, 5],
    cadence: 'daily', cadenceDays: [],
    startTime: '07:00', endTime: '23:59',
    gateMode: 'off',
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const base = (process.env.REACT_APP_API_URL || '/api/v1');
      const h: Record<string, string> = { 'Content-Type': 'application/json' };
      const tok = localStorage.getItem('token'); if (tok) h.Authorization = `Bearer ${tok}`;
      const ten = localStorage.getItem('tenantId'); if (ten) h['X-Tenant-Id'] = ten;

      const [bRes, t, a] = await Promise.all([
        fetch(`${base}/batches`, { headers: h }).then(r => r.json()).catch(() => null),
        api.listTracks(),
        api.listAssignments(),
      ]);
      const list = bRes?.data?.batches || bRes?.batches || bRes?.data || [];
      setBatches(Array.isArray(list) ? list : []);
      setTracks(t.filter(x => x.status === 'published'));
      setRows(a);
      setErr('');
    } catch (e: any) { setErr(e.message); } finally { setLoading(false); }
  };
  useEffect(() => { loadAll(); }, []);

  const set = (k: string, v: any) => setF((p: any) => ({ ...p, [k]: v }));

  /** Load a saved assignment into the form. Editing is an upsert on (batch, lab), so
   *  saving replaces the row rather than creating a second active plan. */
  const edit = (r: any) => {
    setF({
      batchId: String(r.batchId), trackId: String(r.trackId?._id || r.trackId), lab: r.lab,
      startDate: new Date(r.startDate).toISOString().slice(0, 10),
      workingDays: r.workingDays || [1, 2, 3, 4, 5],
      cadence: r.cadence || 'daily', cadenceDays: r.cadenceDays || [],
      startTime: r.window?.startTime || '07:00', endTime: r.window?.endTime || '23:59',
      gateMode: r.gate?.mode || 'off',
    });
    setEditingId(r._id); setPreview(null); setMsg(''); setErr('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    setEditingId(null); setPreview(null); setMsg(''); setPicked([]);
    setF((p: any) => ({ ...p, batchId: '', trackId: '' }));
  };
  const toggleDay = (key: 'workingDays' | 'cadenceDays', d: number) =>
    set(key, f[key].includes(d) ? f[key].filter((x: number) => x !== d) : [...f[key], d].sort());

  /** The batch already has a track for this lab: saving REPLACES it (one track per batch per lab). */
  const existingRow = !editingId && f.batchId
    ? rows.find((r: any) => String(r.batchId?._id || r.batchId) === String(f.batchId) && r.lab === f.lab && (r.status || 'active') === 'active')
    : null;
  const existingName = existingRow ? (existingRow.trackId?.name || 'a track') : '';
  const batchName = batches.find((b: any) => String(b._id) === String(f.batchId))?.name || 'This batch';

  /** Ticked batches that already have a track for this lab: saving replaces it (one per batch per lab). */
  const activeFor = (batchId: string) => rows.find((r: any) => String(r.batchId?._id || r.batchId) === String(batchId) && r.lab === f.lab && (r.status || 'active') === 'active');
  const nameOf = (batchId: string) => batches.find((b: any) => String(b._id) === String(batchId))?.name || 'Batch';
  const replacing = picked.map((id) => ({ id, row: activeFor(id) })).filter((x) => x.row && String(x.row.trackId?._id || x.row.trackId) !== String(f.trackId));
  const shownBatches = batches.filter((b: any) => !batchQ.trim() || String(b.name || '').toLowerCase().includes(batchQ.trim().toLowerCase()));
  const allShownPicked = shownBatches.length > 0 && shownBatches.every((b: any) => picked.includes(String(b._id)));
  const togglePick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const pickAllShown = () => setPicked((p) => (allShownPicked
    ? p.filter((x) => !shownBatches.some((b: any) => String(b._id) === x))
    : Array.from(new Set([...p, ...shownBatches.map((b: any) => String(b._id))]))));

  const settings = () => ({
    trackId: f.trackId, lab: f.lab, startDate: f.startDate,
    workingDays: f.workingDays,
    cadence: f.cadence, cadenceDays: f.cadence === 'custom' ? f.cadenceDays : [],
    window: { startTime: f.startTime, endTime: f.endTime, tz: 'Asia/Kolkata' },
    gate: { mode: f.gateMode },
  });

  const saveMany = async () => {
    if (replacing.length && !window.confirm(`${replacing.length} of the ${picked.length} batches already ${replacing.length === 1 ? 'has' : 'have'} a ${f.lab} track:\n\n${replacing.map((x) => `• ${nameOf(x.id)} — "${x.row.trackId?.name || 'a track'}"`).join('\n')}\n\nSaving replaces it with the new track: their students start again from day 1 on the new start date (what they already answered stays in their history). Continue?`)) return;
    setBusy(true); setErr(''); setMsg(''); setBulkResult(null);
    try {
      const r = await api.bulkAssign({ ...settings(), batchIds: picked });
      setBulkResult(r);
      const parts = [r.assigned && `${r.assigned} assigned`, r.replaced && `${r.replaced} replaced`, r.updated && `${r.updated} updated`, r.failed && `${r.failed} failed`].filter(Boolean);
      setMsg(`Done for ${picked.length} batch${picked.length === 1 ? '' : 'es'}: ${parts.join(', ')}. Each batch resolves its day automatically from now on.`);
      if (!r.failed) setPicked([]);
      await loadAll();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const save = async () => {
    if (!editingId) return saveMany();
    if (existingRow && String(existingRow.trackId?._id || existingRow.trackId) !== String(f.trackId)
      && !window.confirm(`${batchName} already has the ${f.lab} track "${existingName}". Saving replaces it with the new track: students start again from day 1 on the new start date (what they already answered stays in their history). Replace it?`)) return;
    setBusy(true); setErr(''); setMsg('');
    try {
      await api.upsertAssignment({
        batchId: f.batchId, trackId: f.trackId, lab: f.lab, startDate: f.startDate,
        workingDays: f.workingDays,
        cadence: f.cadence, cadenceDays: f.cadence === 'custom' ? f.cadenceDays : [],
        window: { startTime: f.startTime, endTime: f.endTime, tz: 'Asia/Kolkata' },
        gate: { mode: f.gateMode },
      });
      setMsg(editingId ? 'Updated. The batch picks up the new settings immediately.' : 'Saved. The batch will resolve its day automatically from now on.');
      setEditingId(null);
      await loadAll();
      doPreview();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  /* Preview reads the FORM, not what was saved before: a changed track, start date or working days
     shows its effect before Save. Without a track chosen it falls back to the batch's saved plan. */
  const doPreview = async () => {
    if (!f.trackId && !f.batchId) return;
    try {
      setPreview(f.trackId
        ? await api.previewDraft({ trackId: f.trackId, startDate: f.startDate, workingDays: f.workingDays, cadence: f.cadence, cadenceDays: f.cadence === 'custom' ? f.cadenceDays : [], startTime: f.startTime, endTime: f.endTime })
        : await api.previewToday(f.batchId, f.lab));
    }
    catch (e: any) { setPreview({ error: e.message }); }
  };

  const trackChoices = tracks.filter(t => t.lab === f.lab);
  const ready = (editingId ? f.batchId : picked.length > 0) && f.trackId && f.startDate;

  if (loading) return <div className="lt-loading"><Spinner /></div>;

  return (
    <div className="lt-assign">
      {err && <div className="lt-err">{err}</div>}
      {msg && <div className="lt-ok">{msg}</div>}

      <div className="lt-form">
        <h4>{editingId ? 'Edit assignment' : 'Attach a track to batches'}</h4>
        {editingId && (
          <p className="lt-hint">
            Editing an existing plan. Changing the start date re-derives which day the batch is on,
            so a batch mid-way through can jump forward or back — check Preview before saving.
          </p>
        )}

        <div className="lt-form-grid">
          <label>Lab
            <select value={f.lab} onChange={e => { set('lab', e.target.value); set('trackId', ''); }}>
              <option value="thinking">Thinking Lab</option>
              <option value="communication">Communication Lab</option>
            </select>
          </label>

          {editingId && (
            <label>Batch
              <select value={f.batchId} disabled>
                {batches.map((b: any) => <option key={b._id} value={b._id}>{b.name}</option>)}
              </select>
            </label>
          )}

          <label>Track
            <select value={f.trackId} onChange={e => set('trackId', e.target.value)}>
              <option value="">Select a track…</option>
              {trackChoices.map(t => <option key={t._id} value={t._id}>{t.name} ({t.totalDays} days)</option>)}
            </select>
          </label>

          <label>Start date
            <input type="date" value={f.startDate} onChange={e => set('startDate', e.target.value)} />
          </label>

          <label>Window opens
            <input type="time" value={f.startTime} onChange={e => set('startTime', e.target.value)} />
          </label>
          <label>Window closes
            <input type="time" value={f.endTime} onChange={e => set('endTime', e.target.value)} />
          </label>
        </div>

        {!editingId && (
          <div className="lt-field lt-batchpick">
            <span className="lt-field-label">Batches <small>{picked.length ? `${picked.length} selected` : 'tick every batch that gets this track'}</small></span>
            <div className="lt-bp-bar">
              <input className="lt-bp-search" value={batchQ} onChange={(e) => setBatchQ(e.target.value)} placeholder="Search batches" aria-label="Search batches" />
              <label className="lt-bp-all"><input type="checkbox" checked={allShownPicked} onChange={pickAllShown} disabled={!shownBatches.length} /> Select all{batchQ.trim() ? ' shown' : ''} ({shownBatches.length})</label>
              {picked.length > 0 && <button type="button" className="lt-btn ghost" onClick={() => setPicked([])}>Clear</button>}
            </div>
            <div className="lt-bp-list" role="group" aria-label="Batches">
              {shownBatches.length === 0 && <p className="lt-hint">No batch matches.</p>}
              {shownBatches.map((b: any) => {
                const id = String(b._id);
                const row = activeFor(id);
                const same = row && String(row.trackId?._id || row.trackId) === String(f.trackId);
                return (
                  <label key={id} className={`lt-bp-item${picked.includes(id) ? ' on' : ''}`}>
                    <input type="checkbox" checked={picked.includes(id)} onChange={() => togglePick(id)} />
                    <span className="lt-bp-name">{b.name}</span>
                    {row && <em className={`lt-bp-has${same ? ' same' : ''}`} title={same ? 'Already on this track: saving updates its settings' : 'Has another track: saving replaces it'}>
                      {same ? 'on this track' : `has "${row.trackId?.name || 'a track'}"`}
                    </em>}
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {trackChoices.length === 0 && (
          <p className="lt-hint">
            No published {f.lab === 'thinking' ? 'Thinking' : 'Communication'} track yet. A track must have
            every day filled and be published before a batch can use it.
          </p>
        )}

        <div className="lt-field">
          <span className="lt-field-label">Working days</span>
          <div className="lt-daypick">
            {DAY_LABELS.map((d, i) => (
              <button key={d} type="button"
                className={`lt-daybtn ${f.workingDays.includes(i) ? 'on' : ''}`}
                onClick={() => toggleDay('workingDays', i)} aria-pressed={f.workingDays.includes(i)}>
                {d}
              </button>
            ))}
          </div>
          <small>A skipped day does not consume a plan day — a 41-day track spans about 8 working weeks.</small>
        </div>

        <div className="lt-field">
          <span className="lt-field-label">Cadence</span>
          <div className="lt-radio">
            <label><input type="radio" checked={f.cadence === 'daily'} onChange={() => set('cadence', 'daily')} /> Every working day</label>
            <label><input type="radio" checked={f.cadence === 'custom'} onChange={() => set('cadence', 'custom')} /> Only on chosen days</label>
          </div>
          {f.cadence === 'custom' && (
            <>
              <div className="lt-daypick">
                {DAY_LABELS.map((d, i) => (
                  <button key={d} type="button"
                    className={`lt-daybtn ${f.cadenceDays.includes(i) ? 'on' : ''}`}
                    onClick={() => toggleDay('cadenceDays', i)} aria-pressed={f.cadenceDays.includes(i)}>
                    {d}
                  </button>
                ))}
              </div>
              <small>Use this to alternate the two labs — thinking Mon/Wed/Fri, communication Tue/Thu.</small>
            </>
          )}
        </div>

        <div className="lt-field">
          <span className="lt-field-label">Gating</span>
          <select value={f.gateMode} onChange={e => set('gateMode', e.target.value)}>
            {GATE_MODES.map(g => <option key={g.key} value={g.key}>{g.label}</option>)}
          </select>
          <small>{GATE_MODES.find(g => g.key === f.gateMode)?.help}</small>
        </div>

        {!editingId && replacing.length > 0 && (
          <div className="lt-replace-warn" role="alert">
            <b>{replacing.length === 1 ? '1 of the selected batches already has' : `${replacing.length} of the selected batches already have`} a {f.lab} track</b>: {replacing.map((x) => `${nameOf(x.id)} ("${x.row.trackId?.name || 'a track'}")`).join(', ')}.
            {' '}A batch has one {f.lab} track at a time, so saving <b>replaces</b> it.
          </div>
        )}

        {editingId && existingRow && (
          <div className="lt-replace-warn" role="alert">
            <b>{batchName} already has a {f.lab} track: "{existingName}"</b>, started {new Date(existingRow.startDate).toLocaleDateString()}.
            {String(existingRow.trackId?._id || existingRow.trackId) === String(f.trackId)
              ? <>{' '}Saving updates its settings (start date, days, window, gating).</>
              : <>{' '}A batch has one {f.lab} track at a time, so saving <b>replaces</b> it.
                {' '}To give more questions a day, add them to the days of one track instead.</>}
          </div>
        )}

        <div className="lt-form-actions">
          <button className="lt-btn" onClick={doPreview} disabled={!f.trackId && !f.batchId}>Preview today</button>
          <button className="lt-btn primary" onClick={save} disabled={!ready || busy}>
            {busy ? 'Saving…' : editingId ? 'Update assignment' : picked.length > 1 ? `Assign to ${picked.length} batches` : 'Save assignment'}
          </button>
          {editingId && <button className="lt-btn ghost" onClick={cancelEdit} disabled={busy}>Cancel edit</button>}
        </div>

        {bulkResult && bulkResult.results?.length > 0 && (
          <ul className="lt-bulk-res">
            {bulkResult.results.map((r: any) => (
              <li key={r.batchId} className={r.status}>
                <i className={`bi ${r.status === 'failed' ? 'bi-x-circle-fill' : 'bi-check-circle-fill'}`} aria-hidden />
                <b>{r.batchName || 'Batch'}</b>
                <span>{r.status === 'failed' ? `failed — ${r.error}` : r.status === 'replaced' ? 'track replaced' : r.status === 'updated' ? 'settings updated' : 'assigned'}{r.currentDay ? ` · day ${r.currentDay}` : ''}</span>
              </li>
            ))}
          </ul>
        )}

        {preview && (
          <div className="lt-preview">
            <b>Preview — what this batch gets today</b>
            {preview.error ? <p className="lt-preview-bad">{preview.error}</p>
              : preview.contentId ? (
                <p>Day <b>{preview.dayIndex}</b>{(preview.items?.length || 0) > 1 ? <> · <b>{preview.items.length}</b> questions</> : null} · window <b>{preview.windowState}</b>
                  {preview.item?.concept ? ` · ${preview.item.concept}` : ''}</p>
              ) : (
                <p className="lt-preview-bad">
                  Nothing today — {preview.reason === 'non_learning_day' ? 'not a working day for this batch'
                    : preview.reason === 'not_started' ? 'the plan has not started yet'
                    : preview.reason === 'track_unpublished' ? 'the track is still a draft'
                    : preview.reason === 'no_item'
                      ? (preview.trackDays !== undefined && preview.dayIndex > preview.trackDays
                        ? `today is day ${preview.dayIndex}, but the track has only ${preview.trackDays} day${preview.trackDays === 1 ? '' : 's'} of questions`
                        : `today is day ${preview.dayIndex ?? '?'} of the track, and that day has no questions yet. Add them on the Tracks tab`)
                    : 'no track is attached to this batch'}
                </p>
              )}
          </div>
        )}
      </div>

      <h4 className="lt-sub">Current assignments</h4>
      {rows.length === 0 ? (
        <p className="lt-hint">No batch has a track attached yet — so no student is receiving a daily challenge.</p>
      ) : (
        <div className="lt-table-wrap">
          <table className="lt-table">
            <thead><tr><th>Batch</th><th>Lab</th><th>Track</th><th>Start</th><th>Day now</th><th>Gate</th><th></th></tr></thead>
            <tbody>
              {rows.map((r: any) => (
                <tr key={r._id}>
                  <td>{batches.find((b: any) => String(b._id) === String(r.batchId))?.name || '—'}</td>
                  <td>{r.lab}</td>
                  <td>{r.trackId?.name || '—'}</td>
                  <td>{new Date(r.startDate).toLocaleDateString()}</td>
                  <td>{r.currentDay ?? <span className="lt-muted">—</span>}</td>
                  <td><span className={`lt-gate ${r.gate?.mode}`}>{r.gate?.mode || 'off'}</span></td>
                  <td className="lt-row-actions">
                    <button className="lt-btn" onClick={() => edit(r)}>Edit</button>
                    <button className="lt-btn ghost" onClick={async () => {
                      if (!window.confirm('Remove this assignment? The batch stops receiving daily challenges.')) return;
                      try { await api.deleteAssignment(r._id); loadAll(); } catch (e: any) { setErr(e.message); }
                    }}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default AssignPanel;
