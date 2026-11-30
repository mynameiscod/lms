import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Spinner } from '../../components/common';
import { base, headers, get, istDay } from './progressHttp';
import type { SharedFilters } from './ProgressPanel';

/**
 * One lab day by name: who finished it and who did not.
 *
 * Built for the morning-after and the same-evening check: open it, see the names, copy the "not
 * completed" list into the batch's WhatsApp group, or send everyone still pending a reminder (in-app
 * notification + email). Reminders are only for today while the lab is open — a past day cannot be
 * done any more. The server re-checks who is still pending at the moment of sending.
 */

const LAB_NAME = { thinking: 'Thinking Lab', communication: 'Communication Lab' } as const;
const fmtDay = (ymd: string) => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtTime = (d?: string | null) => (d ? new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '');
const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Never');
const clock12 = (hhmm: string) => {
  const [h, m] = String(hhmm || '').split(':').map(n => parseInt(n, 10));
  if (!Number.isFinite(h)) return hhmm;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m || 0).padStart(2, '0')} ${h >= 12 ? 'pm' : 'am'}`;
};

async function copyToClipboard(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back below */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

const DayReport: React.FC<SharedFilters> = ({ lab, setLab, batchId, setBatchId, batches }) => {
  const [date, setDate] = useState(istDay(0));
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState('');
  const [compose, setCompose] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const say = (t: string) => { setToast(t); window.setTimeout(() => setToast(c => (c === t ? '' : c)), 3500); };

  const load = useCallback(() => {
    setLoading(true); setErr('');
    get(`/lab-tracks/progress/day?${new URLSearchParams({ lab, batchId, date })}`)
      .then(d => { setData(d); setPicked(new Set((d?.notCompleted || []).map((s: any) => s._id))); })
      .catch(e => { setErr(e.message); setData(null); })
      .finally(() => setLoading(false));
  }, [lab, batchId, date]);
  useEffect(() => { load(); }, [load]);

  // While emails are still going out, refresh the reminder line now and then.
  const sending = (data?.reminders || []).some((r: any) => !r.emailDone);
  useEffect(() => {
    if (!sending) return;
    const t = window.setInterval(() => {
      get(`/lab-tracks/progress/day?${new URLSearchParams({ lab, batchId, date })}`).then(d => setData((cur: any) => (cur ? { ...cur, reminders: d.reminders } : d))).catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(t);
  }, [sending, lab, batchId, date]);

  const term = search.trim().toLowerCase();
  const match = (s: any) => !term || s.name.toLowerCase().includes(term) || String(s.email || '').toLowerCase().includes(term) || String(s.batchName || '').toLowerCase().includes(term);
  const completed = useMemo(() => (data?.completed || []).filter(match), [data, term]); // eslint-disable-line react-hooks/exhaustive-deps
  const pending = useMemo(() => (data?.notCompleted || []).filter(match), [data, term]); // eslint-disable-line react-hooks/exhaustive-deps
  const notStarted = (data?.notCompleted || []).filter((s: any) => s.done === 0).length;
  const total = (data?.completed?.length || 0) + (data?.notCompleted?.length || 0);
  const manyBatches = new Set([...(data?.completed || []), ...(data?.notCompleted || [])].map((s: any) => s.batchId)).size > 1;
  const labDays = (data?.batches || []).filter((b: any) => b.labDay);
  const offDays = (data?.batches || []).filter((b: any) => !b.labDay);
  const openBatches = new Set(labDays.filter((b: any) => b.phase === 'open').map((b: any) => b.batchId));
  const chosen = pending.filter((s: any) => picked.has(s._id));
  const remindable = chosen.filter((s: any) => openBatches.has(s.batchId));

  const copyNames = async (list: any[], heading: string) => {
    if (!list.length) return;
    const lines = list.map((s: any, i: number) => `${i + 1}. ${s.name}${manyBatches ? ` (${s.batchName})` : ''}`);
    const text = `${LAB_NAME[lab]} – ${fmtDay(data.date)} – ${heading} (${list.length})\n${lines.join('\n')}`;
    say((await copyToClipboard(text)) ? `Copied ${list.length} name${list.length === 1 ? '' : 's'} — paste into WhatsApp` : 'Could not copy. Select the names and copy them by hand.');
  };

  const download = async () => {
    setDownloading(true);
    try {
      const r = await fetch(`${base()}/lab-tracks/progress/day?${new URLSearchParams({ lab, batchId, date, format: 'xlsx' })}`, { headers: headers() });
      if (!r.ok) throw new Error('Could not build the Excel file');
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a');
      a.href = url; a.download = `${lab}-lab-${date}.xlsx`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e: any) { setErr(e.message); } finally { setDownloading(false); }
  };

  const togglePick = (id: string) => setPicked(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allPicked = pending.length > 0 && pending.every((s: any) => picked.has(s._id));
  const pickAll = () => setPicked(prev => {
    const n = new Set(prev);
    if (allPicked) pending.forEach((s: any) => n.delete(s._id)); else pending.forEach((s: any) => n.add(s._id));
    return n;
  });

  /** Why the reminder button is off, in words. */
  const remindBlock = !data?.isToday ? 'Reminders are only for today: a past day cannot be done any more.'
    : !labDays.length ? 'There is no lab today.'
      : !openBatches.size ? (labDays.some((b: any) => b.phase === 'before') ? "Today's lab has not opened yet." : "Today's lab has closed for the day.")
        : !chosen.length ? 'Tick the students to remind.'
          : !remindable.length ? "The chosen students' lab is not open now." : '';

  return (
    <div className="lt-assign">
      <div className="lt-form">
        <div className="lt-prog-head">
          <h4>Today's report</h4>
          <button className="lt-btn" onClick={download} disabled={downloading || !data?.assigned}>
            <i className="bi bi-download" aria-hidden /> {downloading ? 'Preparing…' : 'Download Excel'}
          </button>
        </div>
        <div className="lt-form-grid lt-prog-filters">
          <label>Lab
            <select value={lab} onChange={e => setLab(e.target.value as any)}>
              <option value="thinking">Thinking Lab</option>
              <option value="communication">Communication Lab</option>
            </select>
          </label>
          <label>Batch
            <select value={batchId} onChange={e => setBatchId(e.target.value)}>
              <option value="all">All batches</option>
              {batches.map((b: any) => <option key={b._id} value={b._id}>{b.name}</option>)}
            </select>
          </label>
          <label>Day
            <input type="date" value={date} max={istDay(0)} onChange={e => e.target.value && setDate(e.target.value)} />
          </label>
        </div>
        <div className="lt-quick" role="group" aria-label="Quick days">
          <button className={date === istDay(0) ? 'on' : ''} onClick={() => setDate(istDay(0))}>Today</button>
          <button className={date === istDay(1) ? 'on' : ''} onClick={() => setDate(istDay(1))}>Yesterday</button>
        </div>
      </div>

      {err && <div className="lt-err">{err}</div>}
      {loading && !data && <div className="lt-loading"><Spinner /></div>}

      {data && !data.assigned && (
        <p className="lt-hint">{batchId === 'all' ? `No batch has a ${LAB_NAME[lab]} track attached yet.` : `No ${LAB_NAME[lab]} track is attached to this batch.`}</p>
      )}

      {data?.assigned && (
        <>
          <div className="lt-day-windows">
            {labDays.map((b: any) => (
              <span key={b.batchId} className={`lt-win ${b.phase}`}>
                <i className={`bi ${b.phase === 'open' ? 'bi-unlock' : b.phase === 'past' ? 'bi-calendar3' : 'bi-lock'}`} aria-hidden />
                <b>{b.batchName}</b>
                {b.phase === 'open' ? ` · open until ${clock12(b.window.end)}`
                  : b.phase === 'before' ? ` · opens at ${clock12(b.window.start)}`
                    : b.phase === 'closed' ? ` · closed at ${clock12(b.window.end)}`
                      : ` · day ${b.dayIndex}`}
                {` · ${b.questions} question${b.questions === 1 ? '' : 's'}`}
              </span>
            ))}
            {offDays.map((b: any) => (
              <span key={b.batchId} className="lt-win off"><i className="bi bi-moon" aria-hidden /><b>{b.batchName}</b> · no lab on this day</span>
            ))}
          </div>

          {!labDays.length ? (
            <p className="lt-hint">No batch had a {LAB_NAME[lab]} on {fmtDay(data.date)} (holiday, weekend or before the track started).</p>
          ) : (
            <>
              <div className="lt-prog-cards">
                <div className="lt-pc"><span>Students</span><b>{total}</b></div>
                <div className="lt-pc good"><span>Completed</span><b>{data.completed.length}</b></div>
                <div className="lt-pc bad"><span>Not completed</span><b>{data.notCompleted.length}</b></div>
                <div className="lt-pc"><span>Not started</span><b>{notStarted}</b></div>
                <div className="lt-pc"><span>Completion</span><b>{total ? Math.round((data.completed.length / total) * 100) : 0}%</b></div>
              </div>

              <div className="lt-day-search">
                <i className="bi bi-search" aria-hidden />
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name, email or batch" aria-label="Search students" />
              </div>

              <div className="lt-day-cols">
                <section className="lt-day-col pending">
                  <header>
                    <h5><i className="bi bi-hourglass-split" aria-hidden /> Not completed <span>{pending.length}</span></h5>
                    <div className="lt-day-actions">
                      <button className="lt-btn" onClick={() => copyNames(chosen.length ? chosen : pending, 'not completed')} disabled={!pending.length}
                        title={chosen.length ? 'Copy the ticked names' : 'Copy all names'}>
                        <i className="bi bi-clipboard" aria-hidden /> Copy names{chosen.length && chosen.length < pending.length ? ` (${chosen.length})` : ''}
                      </button>
                      <button className="lt-btn primary" onClick={() => setCompose(true)} disabled={!!remindBlock} title={remindBlock || 'In-app notification + email'}>
                        <i className="bi bi-bell" aria-hidden /> Send reminder{remindable.length ? ` (${remindable.length})` : ''}
                      </button>
                    </div>
                  </header>
                  {remindBlock && pending.length > 0 && <p className="lt-day-note">{remindBlock}</p>}
                  {pending.length === 0 ? (
                    <p className="lt-day-empty">{term ? 'No one matches the search.' : 'Everyone has finished. 🎉'}</p>
                  ) : (
                    <>
                      <label className="lt-day-all">
                        <input type="checkbox" checked={allPicked} onChange={pickAll} /> Select all ({pending.length})
                      </label>
                      <ul className="lt-day-list">
                        {pending.map((s: any) => (
                          <li key={s._id}>
                            <label className="lt-day-who">
                              <input type="checkbox" checked={picked.has(s._id)} onChange={() => togglePick(s._id)} aria-label={`Choose ${s.name}`} />
                              <span className="lt-day-name">
                                <b>{s.name}</b>
                                <small>{manyBatches ? `${s.batchName} · ` : ''}last active {fmtDate(s.lastActivity)}</small>
                              </span>
                            </label>
                            <span className="lt-day-tags">
                              {s.done > 0 ? <span className="lt-pill part">{s.done}/{s.total} done</span> : <span className="lt-pill wait">Not started</span>}
                              {s.remindedAt && <span className="lt-pill rem" title="Reminder sent"><i className="bi bi-bell-fill" aria-hidden /> {fmtTime(s.remindedAt)}</span>}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </section>

                <section className="lt-day-col done">
                  <header>
                    <h5><i className="bi bi-check-circle" aria-hidden /> Completed <span>{completed.length}</span></h5>
                    <div className="lt-day-actions">
                      <button className="lt-btn" onClick={() => copyNames(completed, 'completed')} disabled={!completed.length}>
                        <i className="bi bi-clipboard" aria-hidden /> Copy names
                      </button>
                    </div>
                  </header>
                  {completed.length === 0 ? (
                    <p className="lt-day-empty">{term ? 'No one matches the search.' : 'No one has finished yet.'}</p>
                  ) : (
                    <ul className="lt-day-list">
                      {completed.map((s: any) => (
                        <li key={s._id}>
                          <span className="lt-day-name">
                            <b>{s.name}</b>
                            <small>{manyBatches ? s.batchName : s.email}</small>
                          </span>
                          <span className="lt-day-tags">
                            <span className="lt-pill done"><i className="bi bi-check2" aria-hidden /> {s.finishedAt ? fmtTime(s.finishedAt) : 'Done'}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              {(data.reminders || []).length > 0 && (
                <div className="lt-day-history">
                  <h5><i className="bi bi-bell" aria-hidden /> Reminders sent on {fmtDay(data.date)}</h5>
                  <ul>
                    {data.reminders.map((r: any) => (
                      <li key={r._id}>
                        <b>{fmtTime(r.at)}</b> by {r.by || 'staff'} · {r.count} student{r.count === 1 ? '' : 's'} · in-app ✓ ·
                        {' '}{r.emailDone ? `emails ${r.emailSent}/${r.emailTotal} sent${r.emailFailed ? `, ${r.emailFailed} not sent (unsubscribed or failed)` : ''}` : `emails sending… ${r.emailSent}/${r.emailTotal}`}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </>
      )}

      {compose && data && (
        <ReminderDialog
          lab={lab} batchId={batchId} students={remindable} defaultMessage={data.defaultMessage}
          closes={(id: string) => clock12((data.batches.find((b: any) => b.batchId === id) || {}).window?.end || '')}
          onClose={() => setCompose(false)}
          onSent={(msg) => { setCompose(false); say(msg); load(); }}
        />
      )}

      {toast && <div className="lt-day-toast" role="status"><i className="bi bi-check2-circle" aria-hidden /> {toast}</div>}
    </div>
  );
};

const ReminderDialog: React.FC<{
  lab: 'thinking' | 'communication'; batchId: string; students: any[]; defaultMessage: string;
  closes: (batchId: string) => string; onClose: () => void; onSent: (msg: string) => void;
}> = ({ lab, batchId, students, defaultMessage, closes, onClose, onSent }) => {
  const [message, setMessage] = useState(defaultMessage);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [again, setAgain] = useState<number | null>(null);
  const first = students[0];
  const sample = first ? message
    .replace(/\{name\}/gi, String(first.name).split(/\s+/)[0])
    .replace(/\{lab\}/gi, LAB_NAME[lab])
    .replace(/\{closes\}/gi, closes(first.batchId)) : message;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const send = async (force = false) => {
    setBusy(true); setErr('');
    try {
      const r = await fetch(`${base()}/lab-tracks/progress/remind`, {
        method: 'POST', headers: headers(),
        body: JSON.stringify({ lab, batchId, studentIds: students.map(s => s._id), message, force }),
      });
      const b = await r.json().catch(() => ({}));
      if (r.status === 409) { setAgain(b.recent || 0); return; }
      if (!r.ok || b.success === false) throw new Error(b.message || 'The reminder could not be sent.');
      const d = b.data;
      onSent(`Reminder sent to ${d.reminded} student${d.reminded === 1 ? '' : 's'} (in-app). ${d.emailing} email${d.emailing === 1 ? '' : 's'} going out.`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="lt-modal-back" role="dialog" aria-modal="true" aria-labelledby="lt-rem-title" onClick={() => !busy && onClose()}>
      <div className="lt-modal lt-rem" onClick={e => e.stopPropagation()}>
        <div className="lt-rem-head">
          <h4 id="lt-rem-title"><i className="bi bi-bell" aria-hidden /> Remind {students.length} student{students.length === 1 ? '' : 's'}</h4>
          <button className="lt-x" onClick={onClose} aria-label="Close" disabled={busy}><i className="bi bi-x-lg" /></button>
        </div>
        <p className="lt-rem-sub">Sent as an <b>in-app notification</b> and an <b>email</b>, to the ones still not complete when you send.</p>
        <label className="lt-rem-label" htmlFor="lt-rem-msg">Message</label>
        <textarea id="lt-rem-msg" className="lt-rem-text" value={message} maxLength={600} onChange={e => setMessage(e.target.value)} rows={4} />
        <p className="lt-rem-help"><code>{'{name}'}</code> becomes the student's first name, <code>{'{closes}'}</code> the closing time, <code>{'{lab}'}</code> the lab.</p>
        {first && (
          <div className="lt-rem-preview">
            <span>{first.name} will see</span>
            <p>{sample}</p>
          </div>
        )}
        <div className="lt-rem-names">
          {students.slice(0, 12).map(s => <span key={s._id}>{s.name}</span>)}
          {students.length > 12 && <span className="more">+{students.length - 12} more</span>}
        </div>
        {err && <div className="lt-err">{err}</div>}
        {again !== null ? (
          <div className="lt-rem-again">
            <p><b>{again}</b> of them were reminded less than an hour ago. Send again anyway?</p>
            <div className="lt-form-actions">
              <button className="lt-btn" onClick={() => setAgain(null)} disabled={busy}>Cancel</button>
              <button className="lt-btn primary" onClick={() => send(true)} disabled={busy}>{busy ? 'Sending…' : 'Send again'}</button>
            </div>
          </div>
        ) : (
          <div className="lt-form-actions">
            <button className="lt-btn" onClick={onClose} disabled={busy}>Cancel</button>
            <button className="lt-btn primary" onClick={() => send(false)} disabled={busy || !message.trim()}>
              <i className="bi bi-send" aria-hidden /> {busy ? 'Sending…' : `Send to ${students.length}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default DayReport;
