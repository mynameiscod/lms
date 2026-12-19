import React, { useEffect, useMemo, useState } from 'react';
import { weeklyReportApi } from '../../api';

/**
 * Send to batches (2026-12-19): tick one or more batches and pick a week or custom dates, then one
 * Send. Replaces "Send to this batch" / "Send to all batches". The server skips students with
 * nothing in the period and anyone who already got this same period's report.
 */

export interface BatchOpt { _id: string; name: string; students?: number }
type Channel = 'email' | 'whatsapp';
interface Estimate { students: number; withEmail: number; withPhone: number; whatsappTemplateReady: boolean; costPerMessageInr: number; whatsappCostInr: number }

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const fmt = (s: string) => new Date(`${s}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** Quick picks for custom dates; each returns [from, to]. */
const RANGES: { key: string; label: string; get: () => [string, string] }[] = [
  { key: '14d', label: 'Last 14 days', get: () => { const d = new Date(); d.setDate(d.getDate() - 13); return [iso(d), iso(new Date())]; } },
  { key: 'month', label: 'This month', get: () => { const d = new Date(); return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), iso(d)]; } },
  { key: 'lastMonth', label: 'Last month', get: () => { const d = new Date(); return [iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)), iso(new Date(d.getFullYear(), d.getMonth(), 0))]; } },
  { key: '30d', label: 'Last 30 days', get: () => { const d = new Date(); d.setDate(d.getDate() - 29); return [iso(d), iso(new Date())]; } },
];

/** Batch checkboxes with Select all / Clear and a search when the list is long. */
export const BatchChecklist: React.FC<{
  batches: BatchOpt[]; chosen: string[]; onChange: (ids: string[]) => void; disabled?: boolean; idPrefix: string;
}> = ({ batches, chosen, onChange, disabled, idPrefix }) => {
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? batches.filter((b) => b.name.toLowerCase().includes(s)) : batches;
  }, [batches, q]);
  const set = new Set(chosen);
  const toggle = (id: string) => onChange(set.has(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  const allShown = shown.length > 0 && shown.every((b) => set.has(b._id));
  return (
    <div className="sb-list">
      <div className="sb-list-tools">
        {batches.length > 8 && (
          <input className="sb-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search batches" aria-label="Search batches" disabled={disabled} />
        )}
        <button type="button" className="cr-link" disabled={disabled || !shown.length}
          onClick={() => onChange(allShown ? chosen.filter((id) => !shown.some((b) => b._id === id)) : [...new Set([...chosen, ...shown.map((b) => b._id)])])}>
          {allShown ? 'Clear' : q ? 'Select these' : 'Select all'}
        </button>
        {chosen.length > 0 && !allShown && <button type="button" className="cr-link" disabled={disabled} onClick={() => onChange([])}>Clear</button>}
      </div>
      {shown.length === 0
        ? <div className="sb-none">{batches.length ? 'No batch matches.' : 'No active batches.'}</div>
        : (
          <div className="sb-grid" role="group" aria-label="Batches">
            {shown.map((b) => (
              <label key={b._id} htmlFor={`${idPrefix}-${b._id}`} className={`sb-batch ${set.has(b._id) ? 'on' : ''}`}>
                <input id={`${idPrefix}-${b._id}`} type="checkbox" checked={set.has(b._id)} disabled={disabled} onChange={() => toggle(b._id)} />
                <span className="sb-batch-name">{b.name}</span>
                {typeof b.students === 'number' && <span className="sb-batch-n">{b.students}</span>}
              </label>
            ))}
          </div>
        )}
    </div>
  );
};

const SendToBatches: React.FC<{
  batches: BatchOpt[];
  weeks: { value: string; label: string }[];
  weekStart: string;
  channels: Channel[];
  useEmail: boolean;
  useWa: boolean;
  onMessage: (m: { type: 'ok' | 'err'; text: string }) => void;
}> = ({ batches, weeks, weekStart, channels, useEmail, useWa, onMessage }) => {
  const [mode, setMode] = useState<'week' | 'custom'>('week');
  const [week, setWeek] = useState(weekStart);
  const [range, setRange] = useState('14d');
  const [[from, to], setDates] = useState<[string, string]>(RANGES[0].get());
  const [chosen, setChosen] = useState<string[]>([]);
  const [est, setEst] = useState<Estimate | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => { setWeek(weekStart); }, [weekStart]);
  useEffect(() => {
    setEst(null);
    if (!chosen.length) return;
    const t = setTimeout(() => { weeklyReportApi.estimateBatches(chosen).then(setEst).catch(() => setEst(null)); }, 250);
    return () => clearTimeout(t);
  }, [chosen]);

  const today = iso(new Date());
  const minFrom = useMemo(() => { const d = new Date(`${to}T00:00:00`); d.setDate(d.getDate() - 365); return iso(d); }, [to]);
  const datesOk = mode === 'week' ? !!week : !!from && !!to && from <= to && to <= today && from >= minFrom;
  const periodLabel = mode === 'week' ? (weeks.find((w) => w.value === week)?.label || '') : (from && to ? `${fmt(from)} – ${fmt(to)}` : '');
  const people = chosen.reduce((n, id) => n + (batches.find((b) => b._id === id)?.students || 0), 0);
  const names = chosen.map((id) => batches.find((b) => b._id === id)?.name).filter(Boolean) as string[];

  const send = async () => {
    if (!channels.length) { onMessage({ type: 'err', text: 'Tick Email or WhatsApp first.' }); return; }
    if (!chosen.length) { onMessage({ type: 'err', text: 'Tick at least one batch.' }); return; }
    if (!datesOk) { onMessage({ type: 'err', text: 'Pick a From and a To date (up to 12 months, not in the future).' }); return; }
    const lines = [`Send the report for ${periodLabel} to ${chosen.length === 1 ? names[0] : `${chosen.length} batches`}?`, ''];
    if (chosen.length > 1) lines.push(`Batches: ${names.slice(0, 6).join(', ')}${names.length > 6 ? ` and ${names.length - 6} more` : ''}`);
    if (useEmail) lines.push(`• Email: up to ${est?.withEmail ?? people} student(s) — free`);
    if (useWa) lines.push(`• WhatsApp: up to ${est?.withPhone ?? '?'} student(s) with a phone — about ${inr(est?.whatsappCostInr ?? 0)}`);
    lines.push('', 'Students with nothing in this period, and those who already got this same report, are skipped.');
    if (!window.confirm(lines.join('\n'))) return;
    setSending(true);
    try {
      const r = await weeklyReportApi.sendToBatches(chosen, mode === 'week' ? { weekStart: week } : { from, to }, channels);
      onMessage({ type: 'ok', text: r.message || 'Sending started.' });
    } catch (e: any) { onMessage({ type: 'err', text: e.message || 'Send failed' }); }
    finally { setSending(false); }
  };

  return (
    <section className="sb" aria-labelledby="sb-title">
      <div className="sb-head">
        <h2 id="sb-title" className="sb-title">Send to batches</h2>
        <p className="sb-sub">Pick the dates and tick one or more batches. Each student gets their own report for those dates.</p>
      </div>

      <div className="sb-step">
        <div className="sb-label">Dates</div>
        <div className="cr-seg sb-seg" role="radiogroup" aria-label="Dates">
          <button type="button" role="radio" aria-checked={mode === 'week'} className={mode === 'week' ? 'on' : ''} onClick={() => setMode('week')}>A week</button>
          <button type="button" role="radio" aria-checked={mode === 'custom'} className={mode === 'custom' ? 'on' : ''} onClick={() => setMode('custom')}>Custom dates</button>
        </div>
        {mode === 'week' ? (
          <label className="wr-field sb-week">
            <span>Week</span>
            <select value={week} onChange={(e) => setWeek(e.target.value)}>
              {weeks.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
            </select>
          </label>
        ) : (
          <>
            <div className="cr-row">
              <label className="wr-field cr-date"><span>From</span>
                <input type="date" value={from} min={minFrom} max={to || today} onChange={(e) => { setDates([e.target.value, to]); setRange(''); }} />
              </label>
              <label className="wr-field cr-date"><span>To</span>
                <input type="date" value={to} min={from} max={today} onChange={(e) => { setDates([from, e.target.value]); setRange(''); }} />
              </label>
            </div>
            <div className="cr-presets sb-presets">
              {RANGES.map((p) => (
                <button type="button" key={p.key} className={`cr-chip ${range === p.key ? 'on' : ''}`} onClick={() => { setRange(p.key); setDates(p.get()); }}>{p.label}</button>
              ))}
            </div>
            <div className="sb-hint">Up to 12 months. Ranges over a month show totals instead of a day-by-day strip.</div>
          </>
        )}
      </div>

      <div className="sb-step">
        <div className="sb-label">Batches <span className="sb-count">{chosen.length ? `${chosen.length} of ${batches.length} ticked · ${people} student${people === 1 ? '' : 's'}` : `${batches.length} active`}</span></div>
        <BatchChecklist batches={batches} chosen={chosen} onChange={setChosen} disabled={sending} idPrefix="sb" />
      </div>

      <div className="sb-foot">
        <div className="sb-reach" aria-live="polite">
          {!chosen.length ? 'Tick the batches to send to.'
            : est ? <>Reaches <b>{est.students}</b> student{est.students === 1 ? '' : 's'}{useEmail ? <> · <b>{est.withEmail}</b> by email</> : null}{useWa ? <> · <b>{est.withPhone}</b> by WhatsApp ≈ <b>{inr(est.whatsappCostInr)}</b></> : null}{periodLabel ? <> · {periodLabel}</> : null}</>
              : 'Counting…'}
        </div>
        <button className="wr-btn primary" disabled={sending || !chosen.length || !channels.length || !datesOk} onClick={send}>
          {sending ? 'Starting…' : `📤 Send to ${chosen.length === 1 ? '1 batch' : `${chosen.length || ''} batches`.trim()}${people ? ` (${people})` : ''}`}
        </button>
      </div>
      {!channels.length && <div className="sb-hint warn">Tick Email or WhatsApp above.</div>}
    </section>
  );
};

export default SendToBatches;
