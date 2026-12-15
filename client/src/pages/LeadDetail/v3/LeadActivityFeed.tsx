import React, { useEffect, useMemo, useState } from 'react';
import { TimelineRow } from './LeadTimeline';

/**
 * The lead page's activity list (2026-12-12 redesign): filters (period, type, outcome, person),
 * Export, rows grouped by day ("Today – 12 Dec 2026 (Sat)"), and "Load more" for older ones.
 * Works on the rows the page already has (LeadTimeline.toRows), so every tab can reuse it.
 */
const PAGE = 25;
const RANGES = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['all', 'All time']] as const;
export const TYPE_LABEL: Record<string, string> = {
  call: 'Call', whatsapp: 'WhatsApp', email: 'Email', note: 'Note', status_change: 'Stage change', assignment: 'Assignment',
  meeting: 'Meeting / Demo', created: 'Lead created', content_shared: 'Content shared', mention: 'Tag',
};
const TONE: Record<string, string> = {
  call: 'blue', whatsapp: 'green', email: 'indigo', note: 'violet', status_change: 'amber', assignment: 'teal',
  meeting: 'pink', created: 'slate', content_shared: 'green', mention: 'violet',
};

const istDay = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const dayHeading = (day: string) => {
  const today = istDay(new Date());
  const yesterday = istDay(new Date(Date.now() - 86_400_000));
  const d = new Date(`${day}T12:00:00+05:30`);
  const label = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  const wd = d.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' });
  if (day === today) return `Today – ${label} (${wd})`;
  if (day === yesterday) return `Yesterday – ${label} (${wd})`;
  return `${label} (${wd})`;
};
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toUpperCase();
export const fmtDuration = (sec?: number) => {
  if (!sec) return '';
  const m = Math.floor(sec / 60); const s = Math.round(sec % 60);
  return m ? `${m} min${s ? ` ${s} sec` : ''}` : `${s} sec`;
};
const chipTone = (text: string) => {
  const t = text.toLowerCase();
  if (/lost|wrong|invalid|declin|not interested|no.?show|cancel/.test(t)) return 'bad';
  if (/no answer|not answered|busy|switched|not connected|callback|pending|need time/.test(t)) return 'warn';
  if (/answer|connect|qualif|attend|enrol|convert|paid|reserved|done/.test(t)) return 'good';
  return 'info';
};
const csvCell = (v: any) => `"${String(v ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;

interface Props {
  rows: TimelineRow[];
  empty?: string;
  /** File name for Export, without extension. */
  exportName: string;
  /** Show the filter bar (off for short lists like Notes). */
  filters?: boolean;
}

const LeadActivityFeed: React.FC<Props> = ({ rows, empty = 'Nothing here yet.', exportName, filters = true }) => {
  const [range, setRange] = useState<string>('all');
  const [type, setType] = useState('');
  const [outcome, setOutcome] = useState('');
  const [person, setPerson] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const types = useMemo(() => Array.from(new Set(rows.map((r) => r.type || 'note'))), [rows]);
  const outcomes = useMemo(() => Array.from(new Set(rows.map((r) => r.chip).filter(Boolean) as string[])).sort(), [rows]);
  const people = useMemo(() => Array.from(new Set(rows.map((r) => r.by).filter(Boolean) as string[])).sort(), [rows]);

  const shown = useMemo(() => {
    const since = range === 'all' ? 0 : Date.now() - Number(range) * 86_400_000;
    return rows.filter((r) => (!since || new Date(r.at).getTime() >= since)
      && (!type || (r.type || 'note') === type)
      && (!outcome || r.chip === outcome)
      && (!person || r.by === person));
  }, [rows, range, type, outcome, person]);
  useEffect(() => { setLimit(PAGE); }, [range, type, outcome, person, rows.length]);

  const groups = useMemo(() => {
    const out: { day: string; items: TimelineRow[] }[] = [];
    for (const r of shown.slice(0, limit)) {
      const day = istDay(new Date(r.at));
      const last = out[out.length - 1];
      if (last && last.day === day) last.items.push(r); else out.push({ day, items: [r] });
    }
    return out;
  }, [shown, limit]);

  const exportCsv = () => {
    const head = ['Date', 'Time', 'Type', 'Title', 'Details', 'Outcome', 'Duration', 'By'];
    const lines = shown.map((r) => [
      new Date(r.at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }), timeOf(r.at), TYPE_LABEL[r.type || 'note'] || r.type,
      r.title, r.text, r.chip, fmtDuration(r.durationSec), r.by,
    ].map(csvCell).join(','));
    const blob = new Blob([`﻿${[head.map(csvCell).join(','), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${exportName.replace(/[^\w-]+/g, '_')}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const filtered = !!(type || outcome || person || range !== 'all');

  return (
    <div className="ldx-feed">
      {filters && rows.length > 0 && (
        <div className="ldx-filters">
          <label className="ldx-filter"><i className="bi bi-calendar3" aria-hidden="true" />
            <select value={range} onChange={(e) => setRange(e.target.value)} aria-label="Period">
              {RANGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          {types.length > 1 && (
            <label className="ldx-filter">
              <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Activity type">
                <option value="">All types</option>
                {types.map((t) => <option key={t} value={t}>{TYPE_LABEL[t] || t}</option>)}
              </select>
            </label>
          )}
          {outcomes.length > 0 && (
            <label className="ldx-filter">
              <select value={outcome} onChange={(e) => setOutcome(e.target.value)} aria-label="Outcome">
                <option value="">All outcomes</option>
                {outcomes.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </label>
          )}
          {people.length > 0 && (
            <label className="ldx-filter">
              <select value={person} onChange={(e) => setPerson(e.target.value)} aria-label="Done by">
                <option value="">All users</option>
                {people.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
          )}
          {filtered && <button type="button" className="ldx-clear" onClick={() => { setRange('all'); setType(''); setOutcome(''); setPerson(''); }}>Clear</button>}
          <button type="button" className="ldx-export" onClick={exportCsv} disabled={!shown.length}><i className="bi bi-download" aria-hidden="true" /> Export</button>
        </div>
      )}

      {!shown.length ? (
        <p className="ldv-empty">{rows.length ? 'Nothing matches these filters.' : empty}</p>
      ) : (
        <>
          {groups.map((g) => (
            <section key={g.day} className="ldx-day">
              <h4 className="ldx-day-head"><i className="bi bi-calendar-event" aria-hidden="true" /> {dayHeading(g.day)}</h4>
              <ul className="ldx-rows">
                {g.items.map((r) => {
                  const t = r.type || 'note';
                  return (
                    <li key={r.key} className="ldx-row">
                      <span className="ldx-time">{timeOf(r.at)}</span>
                      <span className={`ldx-icon tone-${TONE[t] || 'slate'}`} aria-hidden="true"><i className={`bi ${r.icon}`} /></span>
                      <div className="ldx-what">
                        <strong>{r.title}</strong>
                        {r.firstCall && <span className="ldx-firstcall"><i className="bi bi-lightning-charge-fill" aria-hidden="true" /> {r.firstCall}</span>}
                        {r.text && <span className="ldx-text">{r.text}</span>}
                        {r.recordingUrl && <audio className="ldx-audio" controls preload="none" src={r.recordingUrl}>Recording</audio>}
                      </div>
                      <div className="ldx-meta">
                        {r.chip && <span className={`ldx-chip ${chipTone(r.chip)}`}><i className="bi bi-check2" aria-hidden="true" /> {r.chip}</span>}
                        {r.durationSec ? <span className="ldx-dur"><i className="bi bi-clock" aria-hidden="true" /> {fmtDuration(r.durationSec)}</span> : null}
                      </div>
                      <span className="ldx-by">{r.by ? `By ${r.by}` : 'Automatic'}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {shown.length > limit && (
            <div className="ldx-more">
              <button type="button" onClick={() => setLimit((n) => n + PAGE)}><i className="bi bi-arrow-down" aria-hidden="true" /> Load more (earlier activities)</button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default LeadActivityFeed;
