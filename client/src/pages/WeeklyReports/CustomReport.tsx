import React, { useEffect, useMemo, useRef, useState } from 'react';
import { weeklyReportApi } from '../../api';
import PeriodReportView, { GlanceState, MARK, WORD, scoreColor } from './PeriodReportView';

/**
 * Custom report (2026-11-26): one student's full report — or a whole batch's "who did what" — for
 * any From–To dates up to 12 months, with PDF and Excel downloads. The weekly tabs are untouched.
 */

type Copy = 'staff' | 'student';
interface BatchOpt { _id: string; name: string }
interface StudentHit { id: string; name: string; email: string; batchName: string }

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const monthsAgo = (n: number) => { const d = new Date(); d.setMonth(d.getMonth() - n); d.setDate(d.getDate() + 1); return iso(d); };
const PRESETS: { key: string; label: string; from: () => string }[] = [
  { key: '30d', label: 'Last 30 days', from: () => daysAgo(29) },
  { key: '2m', label: 'Last 2 months', from: () => monthsAgo(2) },
  { key: '3m', label: 'Last 3 months', from: () => monthsAgo(3) },
  { key: '6m', label: 'Last 6 months', from: () => monthsAgo(6) },
];
const AREAS: { key: string; label: string; short: string }[] = [
  { key: 'classes', label: 'Classes', short: 'Classes' }, { key: 'quizzes', label: 'Quizzes', short: 'Quizzes' },
  { key: 'assignments', label: 'Assignments', short: 'Assign.' }, { key: 'interview', label: 'Mock interview', short: 'Interview' },
  { key: 'communication', label: 'Communication Lab', short: 'Speaking' }, { key: 'thinking', label: 'Thinking Lab', short: 'Thinking' },
];

const Pill: React.FC<{ state: GlanceState; detail?: string; compact?: boolean }> = ({ state, detail, compact }) => (
  <span className={`wr-pill ${state}`} title={`${WORD[state]}${detail ? ` — ${detail}` : ''}`}><b>{MARK[state]}</b>{!compact && <span>{detail || WORD[state]}</span>}</span>
);

const CustomReport: React.FC<{ batches: BatchOpt[]; defaultBatchId: string }> = ({ batches, defaultBatchId }) => {
  const [mode, setMode] = useState<'student' | 'batch'>('student');
  const [preset, setPreset] = useState('2m');
  const [from, setFrom] = useState(monthsAgo(2));
  const [to, setTo] = useState(iso(new Date()));
  const [copy, setCopy] = useState<Copy>('staff');
  const [err, setErr] = useState('');

  const [q, setQ] = useState('');
  const [hits, setHits] = useState<StudentHit[]>([]);
  const [picked, setPicked] = useState<StudentHit | null>(null);
  const [open, setOpen] = useState(false);
  const searchTimer = useRef<any>(null);

  const [batchId, setBatchId] = useState(defaultBatchId);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<any | null>(null);
  const [batchRows, setBatchRows] = useState<{ label: string; students: any[] } | null>(null);
  const [downloading, setDownloading] = useState<'' | 'pdf' | 'xlsx'>('');
  const [mailing, setMailing] = useState(false);
  const [mailMsg, setMailMsg] = useState('');
  // Excel for everyone: built in the background, polled, then downloaded.
  const [exp, setExp] = useState<{ id: string; status: 'running' | 'done' | 'failed'; done: number; total: number; label: string; fileName?: string; error?: string } | null>(null);
  const pollRef = useRef<any>(null);
  useEffect(() => () => clearTimeout(pollRef.current), []);

  useEffect(() => { if (!batchId && defaultBatchId) setBatchId(defaultBatchId); }, [defaultBatchId, batchId]);

  useEffect(() => {
    if (picked && q === picked.name) return;
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      weeklyReportApi.searchStudents(q).then((r) => { setHits(r); }).catch(() => setHits([]));
    }, 250);
    return () => clearTimeout(searchTimer.current);
  }, [q, picked]);

  const choosePreset = (k: string) => {
    const p = PRESETS.find((x) => x.key === k);
    setPreset(k);
    if (p) { setFrom(p.from()); setTo(iso(new Date())); }
  };
  /** Email the shown student their report for the shown dates (2026-12-19). */
  const mailStudent = async () => {
    if (!report) return;
    const sFrom = report.period.startISO ? iso(new Date(report.period.startISO)) : from;
    const sTo = report.period.endISO ? iso(new Date(report.period.endISO)) : to;
    if (!window.confirm(`Email ${report.student.name} their report for ${report.period.label}?`)) return;
    setMailing(true); setMailMsg('');
    try { const res = await weeklyReportApi.sendPeriodToStudent(report.student.id, sFrom, sTo, ['email']); setMailMsg(res.message || 'Sent.'); }
    catch (e: any) { setMailMsg(e.message || 'Could not send.'); }
    finally { setMailing(false); }
  };
  const minFrom = useMemo(() => { const d = new Date(`${to}T00:00:00`); d.setDate(d.getDate() - 365); return iso(d); }, [to]);

  const run = async (student: StudentHit | null = picked, m = mode) => {
    setErr('');
    if (m === 'student' && !student) { setErr('Pick a student first.'); return; }
    if (m === 'batch' && !batchId) { setErr('Pick a batch first.'); return; }
    setLoading(true);
    try {
      if (m === 'student') { setReport(await weeklyReportApi.periodStudent(student!.id, from, to, copy)); }
      else { setBatchRows(await weeklyReportApi.periodBatch(batchId, from, to)); }
    } catch (e: any) { setErr(e.message || 'Could not build the report'); }
    finally { setLoading(false); }
  };

  const download = async (format: 'pdf' | 'xlsx') => {
    if (!report) return;
    setDownloading(format); setErr('');
    try { await weeklyReportApi.downloadPeriod(report.student.id, from, to, copy, format); }
    catch (e: any) { setErr(e.message || 'Download failed'); }
    finally { setDownloading(''); }
  };

  const startExport = async (scope: 'all' | 'batch') => {
    setErr('');
    clearTimeout(pollRef.current);
    const label = scope === 'all' ? 'All batches' : (batches.find((b) => b._id === batchId)?.name || 'This batch');
    try {
      const j = await weeklyReportApi.startExport(scope === 'all' ? 'all' : batchId, from, to);
      setExp({ id: j.id, status: 'running', done: j.done, total: j.total, label });
      const poll = async () => {
        try {
          const st = await weeklyReportApi.exportStatus(j.id);
          setExp((e) => (e && e.id === j.id ? { ...e, ...st } : e));
          if (st.status === 'running') { pollRef.current = setTimeout(poll, 2000); return; }
          if (st.status === 'done') {
            const name = await weeklyReportApi.downloadExport(j.id);
            setExp((e) => (e && e.id === j.id ? { ...e, fileName: name } : e));
          }
        } catch (e: any) {
          setExp((x) => (x && x.id === j.id ? { ...x, status: 'failed', error: e.message || 'Something went wrong' } : x));
        }
      };
      pollRef.current = setTimeout(poll, 1200);
    } catch (e: any) { setErr(e.message || 'Could not start the export'); }
  };

  const openStudent = (s: any) => {
    const hit = { id: s.id, name: s.name, email: s.email, batchName: batches.find((b) => b._id === batchId)?.name || '' };
    setPicked(hit); setQ(hit.name); setMode('student'); setReport(null);
    run(hit, 'student');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const batchCsv = () => {
    if (!batchRows) return;
    const qv = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Student', 'Email', 'Score', 'Grade', ...AREAS.flatMap((a) => [a.label, `${a.label} detail`]), 'Drives attended'];
    const lines = batchRows.students.map((s) => [s.name, s.email, s.hasData ? s.score : '', s.hasData ? s.grade : '',
      ...AREAS.flatMap((a) => { const g = (s.glance || []).find((x: any) => x.key === a.key); return [g ? WORD[g.state as GlanceState] : '', g?.detail || '']; }),
      s.drivesAttended || 0].map(qv).join(','));
    const blob = new Blob([`﻿${[head.map(qv).join(','), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `batch-report_${from}_to_${to}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const r = report;
  return (
    <div className="cr">
      <div className="cr-controls">
        <div className="cr-seg" role="radiogroup" aria-label="Report for">
          <button role="radio" aria-checked={mode === 'student'} className={mode === 'student' ? 'on' : ''} onClick={() => setMode('student')}>One student</button>
          <button role="radio" aria-checked={mode === 'batch'} className={mode === 'batch' ? 'on' : ''} onClick={() => setMode('batch')}>Whole batch</button>
        </div>

        <div className="cr-row">
          {mode === 'student' ? (
            <div className="wr-field cr-search">
              <span>Student</span>
              <input
                value={q} placeholder="Search by name or email"
                onChange={(e) => { setQ(e.target.value); setPicked(null); setOpen(true); }}
                onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
                aria-autocomplete="list"
              />
              {open && hits.length > 0 && (
                <ul className="cr-hits" role="listbox">
                  {hits.map((h) => (
                    <li key={h.id} role="option" aria-selected={picked?.id === h.id}
                      onMouseDown={(e) => { e.preventDefault(); setPicked(h); setQ(h.name); setOpen(false); }}>
                      <b>{h.name}</b><span>{h.email}{h.batchName ? ` · ${h.batchName}` : ''}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <label className="wr-field">
              <span>Batch</span>
              <select value={batchId} onChange={(e) => setBatchId(e.target.value)}>
                {batches.length === 0 && <option value="">No batches</option>}
                {batches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
              </select>
            </label>
          )}
          <label className="wr-field cr-date"><span>From</span>
            <input type="date" value={from} min={minFrom} max={to} onChange={(e) => { setFrom(e.target.value); setPreset(''); }} />
          </label>
          <label className="wr-field cr-date"><span>To</span>
            <input type="date" value={to} max={iso(new Date())} onChange={(e) => { setTo(e.target.value); setPreset(''); }} />
          </label>
        </div>

        <div className="cr-row cr-row-b">
          <div className="cr-presets">
            {PRESETS.map((p) => <button key={p.key} className={`cr-chip ${preset === p.key ? 'on' : ''}`} onClick={() => choosePreset(p.key)}>{p.label}</button>)}
          </div>
          {mode === 'student' && (
            <label className="cr-copy">
              <span>Copy</span>
              <select value={copy} onChange={(e) => setCopy(e.target.value as Copy)}>
                <option value="staff">Staff — with drive results</option>
                <option value="student">Student copy — no drive results</option>
              </select>
            </label>
          )}
          <button className="wr-btn primary cr-go" disabled={loading} onClick={() => run()}>{loading ? 'Building…' : 'Show report'}</button>
        </div>
        {mode === 'batch' && (
          <div className="cr-export">
            <span className="cr-export-label">Excel for everyone, with filters and coloured scores:</span>
            <button className="wr-btn outline sm" disabled={exp?.status === 'running' || !batchId} onClick={() => startExport('batch')}>⬇ Excel — this batch</button>
            <button className="wr-btn outline sm" disabled={exp?.status === 'running'} onClick={() => startExport('all')}>⬇ Excel — all batches</button>
          </div>
        )}
        {mode === 'batch' && exp && (
          <div className={`cr-progress ${exp.status}`} role="status" aria-live="polite">
            {exp.status === 'running' && <>
              <div className="cr-progress-text">Building the Excel file for <b>{exp.label}</b>… {exp.done} of {exp.total} students</div>
              <div className="cr-progress-bar"><span style={{ width: `${exp.total ? Math.round((exp.done / exp.total) * 100) : 0}%` }} /></div>
              <div className="cr-muted">You can keep working; it downloads by itself when ready.</div>
            </>}
            {exp.status === 'done' && <div className="cr-progress-text">✓ {exp.fileName ? <>Downloaded <b>{exp.fileName}</b></> : 'Ready'} — {exp.total} students. <button className="cr-link" onClick={() => weeklyReportApi.downloadExport(exp.id).catch((e) => setErr(e.message))}>Download again</button></div>}
            {exp.status === 'failed' && <div className="cr-progress-text">✕ {exp.error || 'The export failed.'}</div>}
          </div>
        )}
        <div className="cr-hint">Up to 12 months. Long ranges take a few seconds{mode === 'batch' ? ' per student' : ''}.</div>
      </div>

      {err && <div className="wr-alert err"><span>{err}</span><button onClick={() => setErr('')} aria-label="Close">✕</button></div>}

      {mode === 'student' && r && !loading && (
        <div className="cr-mail">
          <span>Send {r.student.firstName || r.student.name} their copy of this report (no drive results):</span>
          <button className="wr-btn outline sm" disabled={mailing || !r.student.email} onClick={mailStudent}>{mailing ? 'Sending…' : '✉️ Email this report'}</button>
          {mailMsg && <span className="cr-muted" role="status">{mailMsg}</span>}
        </div>
      )}
      {mode === 'student' && r && !loading && (
        <PeriodReportView r={r} downloading={downloading} onDownload={download} />
      )}

      {mode === 'student' && !r && !loading && !err && (
        <div className="wr-card"><div className="wr-empty">Pick a student and dates, then <b>Show report</b>.</div></div>
      )}
      {loading && <div className="wr-card"><div className="wr-empty">Building the report…</div></div>}

      {mode === 'batch' && batchRows && !loading && (
        <div className="cr-batch">
          <div className="wr-progress-bar">
            <div className="cr-muted">{batchRows.label} · {batchRows.students.length} students</div>
            <button className="wr-btn ghost" disabled={!batchRows.students.length} onClick={batchCsv}>⬇ Download CSV</button>
          </div>
          <div className="wr-card">
            {batchRows.students.length === 0 ? <div className="wr-empty">No active students in this batch.</div> : (
              <>
                <table className="wr-table wr-matrix">
                  <thead><tr><th>Student</th><th>Score</th>{AREAS.map((a) => <th key={a.key} title={a.label}>{a.short}</th>)}<th>Drives</th><th></th></tr></thead>
                  <tbody>{batchRows.students.map((s) => (
                    <tr key={s.id}>
                      <td><div className="wr-name">{s.name}</div><div className="wr-email">{s.email}</div></td>
                      <td>{s.hasData ? <span className="wr-score sm" style={{ color: scoreColor(s.score) }}>{s.score}</span> : <span className="wr-nodata">—</span>}</td>
                      {AREAS.map((a) => { const g = (s.glance || []).find((x: any) => x.key === a.key); return <td key={a.key}><Pill state={(g?.state || 'none') as GlanceState} detail={g?.detail} /></td>; })}
                      <td>{s.drivesAttended || '–'}</td>
                      <td style={{ textAlign: 'right' }}><button className="wr-btn ghost sm" onClick={() => openStudent(s)}>Open report</button></td>
                    </tr>
                  ))}</tbody>
                </table>
                <div className="wr-cards">
                  {batchRows.students.map((s) => (
                    <div key={s.id} className="wr-scard">
                      <div className="wr-scard-head">
                        <div><div className="wr-name">{s.name}</div><div className="wr-email">{s.email}</div></div>
                        {s.hasData && <span className="wr-score sm" style={{ color: scoreColor(s.score) }}>{s.score}<span className="wr-score-max">/100</span></span>}
                      </div>
                      <div className="wr-scard-grid">
                        {AREAS.map((a) => { const g = (s.glance || []).find((x: any) => x.key === a.key); return (
                          <div key={a.key} className="wr-scard-item"><div className="wr-scard-label">{a.label}</div><Pill state={(g?.state || 'none') as GlanceState} detail={g?.detail} /></div>
                        ); })}
                      </div>
                      <button className="wr-btn ghost sm wr-scard-btn" onClick={() => openStudent(s)}>Open report</button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {mode === 'batch' && !batchRows && !loading && !err && (
        <div className="wr-card"><div className="wr-empty">Pick a batch and dates, then <b>Show report</b>.</div></div>
      )}
    </div>
  );
};

export default CustomReport;
