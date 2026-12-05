import React, { useLayoutEffect, useRef, useState } from 'react';
import { websiteAnalyticsApi } from '../../api';
import { num, shortDay, cap, useApi } from './shared';

/**
 * Website performance: how fast pages load for real visitors (Core Web Vitals, 75th percentile —
 * Google's standard), JavaScript errors, and the alerts raised from them.
 */
type Metric = 'lcp' | 'inp' | 'cls' | 'fcp' | 'ttfb' | 'load';
interface Summary { samples: number; lcpP75: number | null; inpP75: number | null; clsP75: number | null; fcpP75: number | null; ttfbP75: number | null; loadP75: number | null; goodPct: number }
interface Perf {
  range: { from: string; to: string; clipped: boolean };
  thresholds: Record<string, [number, number]>;
  overall: Summary;
  series: ({ day: string; mobileGood?: number; desktopGood?: number } & Partial<Summary> & { jsErrors?: number })[];
  pages: ({ path: string } & Summary)[];
  devices: ({ device: string } & Summary)[];
  networks: ({ connection: string } & Summary)[];
  errors: { message: string; path: string; count: number; firstSeen: string; lastSeen: string; source: string; line: number | null }[];
  alerts: { id: string; day: string; kind: string; path: string; test: boolean; value: number; message: string; at: string }[];
}
const METRICS: { key: Metric; label: string; long: string }[] = [
  { key: 'lcp', label: 'LCP', long: 'Main content shown' }, { key: 'inp', label: 'INP', long: 'Reaction to clicks' },
  { key: 'cls', label: 'CLS', long: 'Layout jumping' }, { key: 'fcp', label: 'FCP', long: 'First thing shown' },
  { key: 'ttfb', label: 'TTFB', long: 'Server reply' }, { key: 'load', label: 'Load', long: 'Full page load' },
];
const valueOf = (s: Partial<Summary>, m: Metric) => (s as any)[`${m}P75`] as number | null | undefined;
const fmt = (m: Metric, v: number | null | undefined) => (v == null ? '—' : m === 'cls' ? v.toFixed(2) : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
function rate(th: Perf['thresholds'], m: Metric, v: number | null | undefined): 'good' | 'warn' | 'poor' | '' {
  if (v == null || !th[m]) return '';
  return v <= th[m][0] ? 'good' : v <= th[m][1] ? 'warn' : 'poor';
}
const RATE_TEXT = { good: 'Good', warn: 'Needs work', poor: 'Poor' } as const;
const RATE_ICON = { good: 'bi-check-circle-fill', warn: 'bi-exclamation-circle-fill', poor: 'bi-x-circle-fill' } as const;
const Chip: React.FC<{ th: Perf['thresholds']; m: Metric; v: number | null | undefined }> = ({ th, m, v }) => {
  const r = rate(th, m, v);
  return <span className={`wa-vital ${r}`}>{r && <i className={`bi ${RATE_ICON[r]}`} aria-label={RATE_TEXT[r]} />} {fmt(m, v)}</span>;
};
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/* A line chart: one y-axis, a legend whenever there are two series, a crosshair tooltip. */
interface Series { key: string; label: string; cls: string; values: (number | null | undefined)[] }
const LineChart: React.FC<{ days: string[]; series: Series[]; max: number; fmtY: (v: number) => string; refs?: { v: number; label: string }[]; label: string }> = ({ days, series, max, fmtY, refs = [], label }) => {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, e.contentRect.width)));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const H = 190; const padL = 46; const padR = 10; const padT = 10; const padB = 24;
  const plotW = width - padL - padR; const plotH = H - padT - padB;
  const x = (i: number) => padL + (days.length <= 1 ? plotW / 2 : (i / (days.length - 1)) * plotW);
  const y = (v: number) => padT + plotH - (Math.min(v, max) / max) * plotH;
  const every = Math.max(1, Math.ceil(days.length / Math.max(2, Math.floor(plotW / 70))));
  const pathOf = (vals: Series['values']) => vals.reduce<string>((d, v, i) => (v == null ? d : `${d}${d && vals[i - 1] != null ? 'L' : 'M'}${x(i)},${y(v)}`), '');
  return (
    <div>
      {series.length > 1 && <div className="wa-legend">{series.map(s => <span key={s.key}><i className={`wa-key ${s.cls}`} />{s.label}</span>)}</div>}
      <div className="wa-chart" ref={box} onMouseLeave={() => setHover(null)}
        onMouseMove={e => { const r = box.current!.getBoundingClientRect(); const i = days.length <= 1 ? 0 : Math.round(((e.clientX - r.left - padL) / plotW) * (days.length - 1)); setHover(Math.max(0, Math.min(days.length - 1, i))); }}>
        <svg width={width} height={H} role="img" aria-label={label}>
          {[0, max / 2, max].map(t => (
            <g key={t}><line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} className="wa-grid" /><text x={padL - 6} y={y(t) + 4} textAnchor="end" className="wa-axis">{fmtY(t)}</text></g>
          ))}
          {refs.filter(r => r.v < max).map(r => (
            <g key={r.label}><line x1={padL} x2={width - padR} y1={y(r.v)} y2={y(r.v)} className="wa-ref" /><text x={width - padR} y={y(r.v) - 4} textAnchor="end" className="wa-axis">{r.label}</text></g>
          ))}
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + plotH} className="wa-cross" />}
          {series.map(s => <path key={s.key} d={pathOf(s.values)} className={`wa-line ${s.cls}`} />)}
          {series.map(s => s.values.map((v, i) => (v == null || (days.length > 14 && hover !== i) ? null : <circle key={`${s.key}${i}`} cx={x(i)} cy={y(v)} r={4} className={`wa-dot ${s.cls}`} />)))}
          {days.map((d, i) => (i % every === 0 ? <text key={d} x={x(i)} y={H - 6} textAnchor="middle" className="wa-axis">{shortDay(d)}</text> : null))}
        </svg>
        {hover != null && (
          <div className="wa-tip" style={{ left: Math.min(width - 170, Math.max(0, x(hover) - 85)) }}>
            <strong>{shortDay(days[hover])}</strong>
            {series.map(s => <span key={s.key}><i className={`wa-key ${s.cls}`} /> {s.label}: {s.values[hover] == null ? 'no data' : fmtY(s.values[hover] as number)}</span>)}
          </div>
        )}
      </div>
    </div>
  );
};

const SummaryTable: React.FC<{ th: Perf['thresholds']; rows: ({ name: string } & Summary)[]; first: string }> = ({ th, rows, first }) => (
  <div className="wa-table-wrap"><table className="wa-table">
    <thead><tr><th>{first}</th><th className="n">Page views</th>{METRICS.map(m => <th key={m.key} className="n" title={m.long}>{m.label}</th>)}<th className="n">Good</th></tr></thead>
    <tbody>
      {rows.length ? rows.map(r => (
        <tr key={r.name}><td><span className="wa-path wa-path-strong" title={r.name}>{r.name}</span></td><td className="n">{num(r.samples)}</td>
          {METRICS.map(m => <td key={m.key} className="n"><Chip th={th} m={m.key} v={valueOf(r, m.key)} /></td>)}<td className="n">{r.goodPct}%</td></tr>
      )) : <tr><td colSpan={9} className="wa-empty">No measurements in this range.</td></tr>}
    </tbody>
  </table></div>
);

const Performance: React.FC<{ from: string; to: string }> = ({ from, to }) => {
  const [device, setDevice] = useState('');
  const [connection, setConnection] = useState('');
  const [metric, setMetric] = useState<Metric>('lcp');
  const { data, error, loading } = useApi<Perf>(() => websiteAnalyticsApi.performance({ from, to, device, connection }), [from, to, device, connection]);
  if (error) return <p className="wa-error">{error}</p>;
  if (!data) return <p className="wa-empty">{loading ? 'Loading…' : 'No data.'}</p>;
  const th = data.thresholds; const o = data.overall;
  const days = data.series.map(s => s.day);
  const trend = data.series.map(s => valueOf(s, metric));
  // A round top, with an even number of steps so the middle tick is round too (6 s / 3 s / 0).
  const peak = Math.max(th[metric]?.[1] || 0, ...trend.filter((v): v is number => v != null)) || 1;
  const step = metric === 'cls' ? 0.1 : peak > 4000 ? 2000 : peak > 1000 ? 1000 : 200;
  let steps = Math.ceil((peak * 1.05) / step); if (steps % 2) steps += 1;
  const trendMax = Math.round(steps * step * 100) / 100;
  return (
    <div className={loading ? 'wa-loading' : ''}>
      <div className="wa-filters wa-filters-inner">
        <select className="wa-select" value={device} onChange={e => setDevice(e.target.value)} aria-label="Device">
          <option value="">All devices</option>{data.devices.map(d => <option key={d.device} value={d.device}>{cap(d.device)}</option>)}
          {device && !data.devices.some(d => d.device === device) && <option value={device}>{cap(device)}</option>}
        </select>
        <select className="wa-select" value={connection} onChange={e => setConnection(e.target.value)} aria-label="Network">
          <option value="">All networks</option>{data.networks.map(n => <option key={n.connection} value={n.connection}>{n.connection}</option>)}
          {connection && !data.networks.some(n => n.connection === connection) && <option value={connection}>{connection}</option>}
        </select>
        <span className="wa-muted">75th percentile — 3 in 4 visits were this fast or faster. {num(o.samples)} page views measured.</span>
      </div>

      {data.alerts.length > 0 && (
        <section className="wa-card wa-alerts">
          <div className="wa-card-head"><h3><i className="bi bi-bell" aria-hidden="true" /> Alerts</h3><span className="wa-muted">last 30 days</span></div>
          <ul>
            {data.alerts.slice(0, 6).map(a => (
              <li key={a.id}><i className={`bi ${a.kind === 'slow_lcp' ? 'bi-hourglass-split' : 'bi-bug'}`} aria-hidden="true" /><span><strong>{a.kind === 'slow_lcp' ? 'Slow page' : 'JavaScript errors jumped'}</strong>{a.test && <span className="wa-test">Test</span>} {a.message}</span><span className="wa-muted wa-small">{when(a.at)}</span></li>
            ))}
          </ul>
        </section>
      )}

      <div className="wa-tiles wa-tiles-6">
        {METRICS.map(m => {
          const v = valueOf(o, m.key); const r = rate(th, m.key, v);
          return (
            <button key={m.key} className={`wa-tile wa-vital-tile ${r} ${metric === m.key ? 'picked' : ''}`} onClick={() => setMetric(m.key)} aria-pressed={metric === m.key}>
              <span className="wa-tile-label">{m.label} · {m.long}</span>
              <strong>{fmt(m.key, v)}</strong>
              <span className="wa-tile-note">{r ? <><i className={`bi ${RATE_ICON[r]}`} aria-hidden="true" /> {RATE_TEXT[r]}</> : m.key === 'load' ? 'no Google threshold' : 'not measured'}</span>
            </button>
          );
        })}
      </div>

      <div className="wa-grid-2 wa-grid-even">
        <section className="wa-card">
          <div className="wa-card-head"><h3>Site score</h3><span className="wa-muted">% of page views rated good, per day</span></div>
          <LineChart days={days} max={100} fmtY={v => `${Math.round(v)}%`} label="Site score per day, mobile and desktop"
            series={[{ key: 'm', label: 'Mobile', cls: 's1', values: data.series.map(s => s.mobileGood) }, { key: 'd', label: 'Desktop', cls: 's2', values: data.series.map(s => s.desktopGood) }]} />
        </section>
        <section className="wa-card">
          <div className="wa-card-head"><h3>{METRICS.find(m => m.key === metric)!.label} per day</h3><span className="wa-muted">{device ? cap(device) : 'all devices'} · pick a metric above</span></div>
          <LineChart days={days} max={trendMax} fmtY={v => fmt(metric, v)} label={`${metric} 75th percentile per day`}
            refs={th[metric] ? [{ v: th[metric][0], label: 'good' }, { v: th[metric][1], label: 'poor above' }] : []}
            series={[{ key: 't', label: METRICS.find(m => m.key === metric)!.label, cls: 's1', values: trend }]} />
        </section>
      </div>

      <section className="wa-card">
        <div className="wa-card-head"><h3>Slowest pages</h3><span className="wa-muted">by LCP — fix these first</span></div>
        <SummaryTable th={th} first="Page" rows={data.pages.map(p => ({ ...p, name: p.path }))} />
      </section>
      <div className="wa-grid-2 wa-grid-tables">
        <section className="wa-card"><div className="wa-card-head"><h3>By device</h3></div><SummaryTable th={th} first="Device" rows={data.devices.map(d => ({ ...d, name: cap(d.device) }))} /></section>
        <section className="wa-card"><div className="wa-card-head"><h3>By network</h3></div><SummaryTable th={th} first="Network" rows={data.networks.map(n => ({ ...n, name: n.connection }))} /></section>
      </div>

      <section className="wa-card">
        <div className="wa-card-head"><h3>JavaScript errors</h3></div>
        <div className="wa-table-wrap"><table className="wa-table">
          <thead><tr><th>Error</th><th>Page</th><th className="n">Count</th><th>First seen</th><th>Last seen</th></tr></thead>
          <tbody>
            {data.errors.length ? data.errors.map(e => (
              <tr key={e.message + e.path}><td><strong className="wa-err">{e.message}</strong>{e.source && <span className="wa-path">{e.source}{e.line != null ? `:${e.line}` : ''}</span>}</td><td><span className="wa-path">{e.path}</span></td><td className="n">{num(e.count)}</td><td className="wa-nowrap">{when(e.firstSeen)}</td><td className="wa-nowrap">{when(e.lastSeen)}</td></tr>
            )) : <tr><td colSpan={5} className="wa-empty">No JavaScript errors in this range.</td></tr>}
          </tbody>
        </table></div>
      </section>
      <p className="wa-muted wa-small">Google's thresholds: LCP good ≤ 2.5 s, poor &gt; 4 s · INP ≤ 200 ms / &gt; 500 ms · CLS ≤ 0.1 / &gt; 0.25 · FCP ≤ 1.8 s / &gt; 3 s · TTFB ≤ 0.8 s / &gt; 1.8 s. Alerts: a page's LCP over 4 s today (3+ page views), or JavaScript errors 3× yesterday's (10+). Per-day numbers update every hour.</p>
    </div>
  );
};

export default Performance;
