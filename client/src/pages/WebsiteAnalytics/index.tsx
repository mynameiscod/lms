import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { websiteAnalyticsApi } from '../../api';
import './websiteAnalytics.css';

/**
 * Website Analytics (visitor tracking, phase 3): the website dashboard and the most popular clicks.
 * Numbers come from the website's tracker through POST /public/:slug/website-events; test-key data
 * never shows here. Clicks come from a roll-up refreshed every 15 minutes.
 */

/* ── shared bits ───────────────────────────────────────────────────────────── */
const DAY = 86_400_000;
const istDay = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const today = () => istDay(new Date());
const daysAgo = (n: number) => istDay(new Date(Date.now() - n * DAY));
const PRESETS: { key: string; label: string; range: () => [string, string] }[] = [
  { key: 'today', label: 'Today', range: () => [today(), today()] },
  { key: 'yesterday', label: 'Yesterday', range: () => [daysAgo(1), daysAgo(1)] },
  { key: '7', label: '7 days', range: () => [daysAgo(6), today()] },
  { key: '30', label: '30 days', range: () => [daysAgo(29), today()] },
  { key: '90', label: '90 days', range: () => [daysAgo(89), today()] },
];
const num = (n: number) => (n >= 100_000 ? `${(n / 1000).toFixed(0)}K` : n >= 10_000 ? `${(n / 1000).toFixed(1)}K` : n.toLocaleString('en-IN'));
const secs = (s: number) => (!s ? '—' : s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`);
const shortDay = (d: string) => new Date(`${d}T12:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const ago = (iso: string) => { const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000)); return s < 60 ? `${s}s ago` : `${Math.floor(s / 60)} min ago`; };
const DEVICE_ICON: Record<string, string> = { mobile: 'bi-phone', desktop: 'bi-laptop', tablet: 'bi-tablet' };
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function useApi<T>(load: () => Promise<any>, deps: any[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const reload = useCallback(() => {
    setLoading(true);
    load().then((r: any) => { if (r?.success === false) throw new Error(r.message); setData(r?.data ?? null); setError(''); })
      .catch((e: any) => setError(e?.message || 'Could not load'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, loading, reload };
}

/* ── the daily chart: one measure at a time (no second axis) ─────────────── */
interface DayRow { day: string; visitors: number; sessions: number; pageViews: number; enquiries: number; conversion: number }
const MEASURES: { key: keyof DayRow; label: string; unit?: string }[] = [
  { key: 'visitors', label: 'Visitors' }, { key: 'sessions', label: 'Sessions' }, { key: 'pageViews', label: 'Page views' },
  { key: 'enquiries', label: 'Enquiries' }, { key: 'conversion', label: 'Conversion', unit: '%' },
];
function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v)); const m = v / p;
  // Whole halves, so the middle tick is a whole number too.
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 3 ? 3 : m <= 4 ? 4 : m <= 6 ? 6 : m <= 8 ? 8 : 10) * p;
}
const DailyChart: React.FC<{ rows: DayRow[] }> = ({ rows }) => {
  const [measure, setMeasure] = useState<keyof DayRow>('visitors');
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, e.contentRect.width)));
    ro.observe(el); return () => ro.disconnect();
  }, [asTable]);
  const m = MEASURES.find(x => x.key === measure)!;
  const vals = rows.map(r => Number(r[measure]) || 0);
  const top = niceMax(Math.max(0, ...vals));
  const H = 200; const padL = 40; const padB = 24; const padT = 10; const plotW = width - padL - 8; const plotH = H - padB - padT;
  const band = plotW / Math.max(1, rows.length);
  const barW = Math.max(2, Math.min(24, band - 4));
  const y = (v: number) => padT + plotH - (v / top) * plotH;
  const ticks = Number.isInteger(top / 2) || m.unit ? [0, top / 2, top] : [0, top];
  const labelEvery = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor(plotW / 64))));
  return (
    <section className="wa-card wa-chart-card">
      <div className="wa-card-head">
        <h3>Per day</h3>
        <div className="wa-seg" role="tablist" aria-label="Measure">
          {MEASURES.map(x => <button key={x.key} role="tab" aria-selected={measure === x.key} className={measure === x.key ? 'on' : ''} onClick={() => setMeasure(x.key)}>{x.label}</button>)}
        </div>
      </div>
      {asTable ? (
        <div className="wa-table-wrap"><table className="wa-table">
          <thead><tr><th>Day</th>{MEASURES.map(x => <th key={x.key} className="n">{x.label}</th>)}</tr></thead>
          <tbody>{rows.map(r => <tr key={r.day}><td>{shortDay(r.day)}</td>{MEASURES.map(x => <td key={x.key} className="n">{num(Number(r[x.key]))}{x.unit || ''}</td>)}</tr>)}</tbody>
        </table></div>
      ) : (
        <div className="wa-chart" ref={box} onMouseLeave={() => setHover(null)}>
          <svg width={width} height={H} role="img" aria-label={`${m.label} per day`}>
            {ticks.map(t => (
              <g key={t}>
                <line x1={padL} x2={width - 8} y1={y(t)} y2={y(t)} className="wa-grid" />
                <text x={padL - 6} y={y(t) + 4} textAnchor="end" className="wa-axis">{num(Math.round(t * 10) / 10)}{m.unit || ''}</text>
              </g>
            ))}
            {rows.map((r, i) => {
              const v = vals[i]; const x = padL + i * band + (band - barW) / 2; const top_ = y(v); const h = Math.max(0, padT + plotH - top_);
              const rad = Math.min(4, barW / 2, h);
              const d = h > 0 ? `M${x},${padT + plotH} V${top_ + rad} Q${x},${top_} ${x + rad},${top_} H${x + barW - rad} Q${x + barW},${top_} ${x + barW},${top_ + rad} V${padT + plotH} Z` : '';
              return (
                <g key={r.day}>
                  {d && <path d={d} className={`wa-bar${hover === i ? ' on' : ''}`} />}
                  <rect x={padL + i * band} y={padT} width={band} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${shortDay(r.day)}: ${v}${m.unit || ''}`} />
                  {i % labelEvery === 0 && <text x={padL + i * band + band / 2} y={H - 6} textAnchor="middle" className="wa-axis">{shortDay(r.day)}</text>}
                </g>
              );
            })}
          </svg>
          {hover != null && rows[hover] && (
            <div className="wa-tip" style={{ left: Math.min(width - 170, Math.max(0, padL + hover * band + band / 2 - 80)) }}>
              <strong>{shortDay(rows[hover].day)}</strong>
              <span>{rows[hover].visitors} visitors · {rows[hover].sessions} sessions</span>
              <span>{rows[hover].pageViews} page views</span>
              <span>{rows[hover].enquiries} enquiries · {rows[hover].conversion}%</span>
            </div>
          )}
        </div>
      )}
      <button className="wa-link" onClick={() => setAsTable(v => !v)}>{asTable ? 'Show the chart' : 'Show as a table'}</button>
    </section>
  );
};

/* ── dashboard ─────────────────────────────────────────────────────────────── */
interface Dash {
  range: { from: string; to: string; clipped: boolean };
  totals: { visitors: number; sessions: number; pageViews: number; enquiries: number; conversion: number; avgSessionSeconds: number };
  series: DayRow[];
  topPages: { path: string; title: string; views: number; avgActiveSeconds: number; exits: number; formStarts: number }[];
  sources: { source: string; medium: string; campaign: string; visitors: number; sessions: number; enquiries: number; conversion: number }[];
  funnel: { step: string; sessions: number; ofLanded: number; dropOff: number }[];
  cities: { city: string; visitors: number; enquiries: number; conversion: number }[];
  devices: { device: string; visitors: number; sessions: number; enquiries: number; share: number; conversion: number }[];
  topClicksToday: { path: string; label: string; clicks: number; uniqueVisitors: number }[];
}
interface Live { count: number; visitors: { visitor: string; page: string; source: string; device: string; city: string; lastSeenAt: string; pageViews: number; leadId: string | null }[]; pages: { path: string; visitors: number }[] }

const Tile: React.FC<{ label: string; value: string; note?: string }> = ({ label, value, note }) => (
  <div className="wa-tile"><span className="wa-tile-label">{label}</span><strong>{value}</strong>{note && <span className="wa-tile-note">{note}</span>}</div>
);

const LiveNow: React.FC = () => {
  const { data, reload } = useApi<Live>(() => websiteAnalyticsApi.live(), []);
  useEffect(() => { const t = window.setInterval(reload, 30_000); return () => window.clearInterval(t); }, [reload]);
  return (
    <section className="wa-card wa-live">
      <div className="wa-card-head">
        <h3><span className={`wa-pulse${data?.count ? ' on' : ''}`} aria-hidden="true" /> Live now</h3>
        <span className="wa-muted">last 5 minutes · refreshes every 30 s</span>
      </div>
      <div className="wa-live-count"><strong>{data?.count ?? '—'}</strong> <span>visitor{data?.count === 1 ? '' : 's'} on the site</span></div>
      {data && data.visitors.length > 0 ? (
        <ul className="wa-live-list">
          {data.visitors.slice(0, 8).map(v => (
            <li key={v.visitor + v.lastSeenAt}>
              <span className="wa-path" title={v.page}>{v.page}</span>
              <span className="wa-muted">{v.source}{v.city ? ` · ${v.city}` : ''} · {ago(v.lastSeenAt)}</span>
              {v.leadId && <Link to={`/leads/${v.leadId}`} className="wa-lead-link">Lead</Link>}
            </li>
          ))}
        </ul>
      ) : <p className="wa-empty">Nobody on the website right now.</p>}
    </section>
  );
};

const Dashboard: React.FC<{ from: string; to: string; filters: { source: string; device: string; city: string }; onAllClicks: () => void }> = ({ from, to, filters, onAllClicks }) => {
  const { data, error, loading } = useApi<Dash>(() => websiteAnalyticsApi.dashboard({ from, to, ...filters }), [from, to, filters.source, filters.device, filters.city]);
  if (error) return <p className="wa-error">{error}</p>;
  if (!data) return <p className="wa-empty">{loading ? 'Loading…' : 'No data.'}</p>;
  const t = data.totals;
  return (
    <div className={loading ? 'wa-loading' : ''}>
      {data.range.clipped && <p className="wa-note">Reports cover at most 92 days: showing {shortDay(data.range.from)} – {shortDay(data.range.to)}.</p>}
      <div className="wa-tiles">
        <Tile label="Visitors" value={num(t.visitors)} />
        <Tile label="Sessions" value={num(t.sessions)} note={`avg ${secs(t.avgSessionSeconds)} active`} />
        <Tile label="Page views" value={num(t.pageViews)} />
        <Tile label="Enquiries" value={num(t.enquiries)} note="visitors who sent the form" />
        <Tile label="Conversion" value={`${t.conversion}%`} note="enquiries ÷ visitors" />
      </div>

      <div className="wa-grid-2">
        <DailyChart rows={data.series} />
        <LiveNow />
      </div>

      <div className="wa-grid-2">
        <section className="wa-card">
          <div className="wa-card-head"><h3>Funnel</h3><span className="wa-muted">sessions</span></div>
          <ol className="wa-funnel">
            {data.funnel.map((s, i) => (
              <li key={s.step}>
                <div className="wa-funnel-row"><span>{s.step}</span><strong>{num(s.sessions)}</strong></div>
                <div className="wa-meter"><span style={{ width: `${Math.max(s.ofLanded, s.sessions ? 1.5 : 0)}%` }} /></div>
                <div className="wa-muted wa-small">{i === 0 ? '100% of sessions' : `${s.ofLanded}% of landed · ${s.dropOff}% dropped off`}</div>
              </li>
            ))}
          </ol>
        </section>
        <section className="wa-card">
          <div className="wa-card-head"><h3>Top clicks today</h3><button className="wa-link wa-link-inline" onClick={onAllClicks}>All clicks</button></div>
          {data.topClicksToday.length ? (
            <ol className="wa-rank">
              {data.topClicksToday.map((c, i) => (
                <li key={c.path + c.label}><span className="wa-rank-n">{i + 1}</span><span className="wa-rank-main"><strong>{c.label}</strong><span className="wa-path" title={c.path}>{c.path}</span></span><span className="wa-rank-v">{num(c.clicks)}</span></li>
              ))}
            </ol>
          ) : <p className="wa-empty">No clicks today yet. Updated every 15 minutes.</p>}
        </section>
      </div>

      <section className="wa-card">
        <div className="wa-card-head"><h3>Top pages</h3></div>
        <div className="wa-table-wrap"><table className="wa-table">
          <thead><tr><th>Page</th><th className="n">Views</th><th className="n">Avg active time</th><th className="n">Exits</th><th className="n">Forms started</th></tr></thead>
          <tbody>
            {data.topPages.length ? data.topPages.map(p => (
              <tr key={p.path}><td><span className="wa-page-title">{p.title || p.path}</span>{p.title && <span className="wa-path" title={p.path}>{p.path}</span>}</td><td className="n">{num(p.views)}</td><td className="n">{secs(p.avgActiveSeconds)}</td><td className="n">{num(p.exits)}</td><td className="n">{num(p.formStarts)}</td></tr>
            )) : <tr><td colSpan={5} className="wa-empty">No page views in this range.</td></tr>}
          </tbody>
        </table></div>
      </section>

      <section className="wa-card">
        <div className="wa-card-head"><h3>Sources</h3></div>
        <div className="wa-table-wrap"><table className="wa-table">
          <thead><tr><th>Source</th><th>Medium</th><th>Campaign</th><th className="n">Visitors</th><th className="n">Enquiries</th><th className="n">Conversion</th></tr></thead>
          <tbody>
            {data.sources.length ? data.sources.map(s => (
              <tr key={`${s.source}|${s.medium}|${s.campaign}`}><td><strong>{s.source}</strong></td><td>{s.medium || '—'}</td><td>{s.campaign || '—'}</td><td className="n">{num(s.visitors)}</td><td className="n">{num(s.enquiries)}</td><td className="n">{s.conversion}%</td></tr>
            )) : <tr><td colSpan={6} className="wa-empty">No visits in this range.</td></tr>}
          </tbody>
        </table></div>
      </section>

      <div className="wa-grid-2">
        <section className="wa-card">
          <div className="wa-card-head"><h3>Cities</h3></div>
          <div className="wa-table-wrap"><table className="wa-table">
            <thead><tr><th>City</th><th className="n">Visitors</th><th className="n">Enquiries</th><th className="n">Conversion</th></tr></thead>
            <tbody>
              {data.cities.length ? data.cities.map(c => <tr key={c.city}><td>{c.city}</td><td className="n">{num(c.visitors)}</td><td className="n">{num(c.enquiries)}</td><td className="n">{c.conversion}%</td></tr>)
                : <tr><td colSpan={4} className="wa-empty">No visits in this range.</td></tr>}
            </tbody>
          </table></div>
        </section>
        <section className="wa-card">
          <div className="wa-card-head"><h3>Devices</h3></div>
          {data.devices.length ? (
            <ul className="wa-devices">
              {data.devices.map(d => (
                <li key={d.device}>
                  <div className="wa-funnel-row"><span><i className={`bi ${DEVICE_ICON[d.device] || 'bi-display'}`} aria-hidden="true" /> {cap(d.device)}</span><strong>{d.share}%</strong></div>
                  <div className="wa-meter"><span style={{ width: `${d.share}%` }} /></div>
                  <div className="wa-muted wa-small">share of sessions · {num(d.visitors)} visitors · {num(d.enquiries)} enquiries · {d.conversion}% conversion</div>
                </li>
              ))}
            </ul>
          ) : <p className="wa-empty">No visits in this range.</p>}
        </section>
      </div>
    </div>
  );
};

/* ── popular clicks ────────────────────────────────────────────────────────── */
interface ClickRow { path: string; element: string; kind: string; label: string; clicks: number; uniqueVisitors: number; leadsAfter: number; enquiryRate: number; previousClicks?: number; change?: number | null }
interface Clicks {
  range: { from: string; to: string; clipped: boolean; previous: { from: string; to: string } };
  totalClicks: number; top: ClickRow[]; pages: { path: string; clicks: number }[]; page: string; pageButtons: ClickRow[];
  leadingToEnquiries: ClickRow[]; dead: { path: string; label: string; kind: string; clicksBefore: number }[];
}
const Change: React.FC<{ v?: number | null }> = ({ v }) => (v == null ? <span className="wa-muted" title="No clicks in the previous period">new</span>
  : <span className={v > 0 ? 'wa-up' : v < 0 ? 'wa-down' : 'wa-muted'}>{v > 0 ? '▲' : v < 0 ? '▼' : ''} {Math.abs(v)}%</span>);
const KIND: Record<string, string> = { whatsapp_click: 'bi-whatsapp', call_click: 'bi-telephone', download: 'bi-download', click: 'bi-hand-index' };

const ClickTable: React.FC<{ rows: ClickRow[]; showPage?: boolean; empty: string; rate?: boolean }> = ({ rows, showPage = true, empty, rate }) => (
  <div className="wa-table-wrap"><table className="wa-table">
    <thead><tr><th className="n">#</th><th>Button</th>{showPage && <th>Page</th>}<th className="n">Clicks</th><th className="n" title="Counted per day">Visitors</th><th className="n">Enquiries after</th>{rate ? <th className="n">Enquiry rate</th> : <th className="n">vs before</th>}</tr></thead>
    <tbody>
      {rows.length ? rows.map((r, i) => (
        <tr key={r.path + r.element}>
          <td className="n wa-muted">{i + 1}</td>
          <td><i className={`bi ${KIND[r.kind] || KIND.click} wa-kind`} aria-hidden="true" /> <strong>{r.label}</strong></td>
          {showPage && <td><span className="wa-path" title={r.path}>{r.path}</span></td>}
          <td className="n">{num(r.clicks)}</td><td className="n">{num(r.uniqueVisitors)}</td><td className="n">{num(r.leadsAfter)}</td>
          <td className="n">{rate ? `${r.enquiryRate}%` : <Change v={r.change} />}</td>
        </tr>
      )) : <tr><td colSpan={showPage ? 7 : 6} className="wa-empty">{empty}</td></tr>}
    </tbody>
  </table></div>
);

const PopularClicks: React.FC<{ from: string; to: string }> = ({ from, to }) => {
  const [path, setPath] = useState('');
  const { data, error, loading } = useApi<Clicks>(() => websiteAnalyticsApi.clicks({ from, to, path }), [from, to, path]);
  if (error) return <p className="wa-error">{error}</p>;
  if (!data) return <p className="wa-empty">{loading ? 'Loading…' : 'No data.'}</p>;
  return (
    <div className={loading ? 'wa-loading' : ''}>
      <p className="wa-note">{num(data.totalClicks)} clicks from {shortDay(data.range.from)} to {shortDay(data.range.to)}, compared with {shortDay(data.range.previous.from)}{data.range.previous.from !== data.range.previous.to ? ` – ${shortDay(data.range.previous.to)}` : ''}. Updated every 15 minutes. “Enquiries after” = visitors who sent the enquiry form later in the same visit.</p>
      <section className="wa-card">
        <div className="wa-card-head"><h3>Top 20 clicks, whole site</h3></div>
        <ClickTable rows={data.top} empty="No clicks in this range." />
      </section>
      <section className="wa-card">
        <div className="wa-card-head">
          <h3>Clicks on one page</h3>
          <select className="wa-select" value={data.page} onChange={e => setPath(e.target.value)} aria-label="Page">
            {data.pages.length ? data.pages.map(p => <option key={p.path} value={p.path}>{p.path} ({num(p.clicks)})</option>) : <option value="">No pages</option>}
          </select>
        </div>
        <ClickTable rows={data.pageButtons} showPage={false} empty="No clicks on this page in this range." />
      </section>
      <div className="wa-grid-2">
        <section className="wa-card">
          <div className="wa-card-head"><h3>Clicks that lead to enquiries</h3><span className="wa-muted">5+ clicks</span></div>
          <ClickTable rows={data.leadingToEnquiries} rate empty="No button with 5 or more clicks led to an enquiry in this range." />
        </section>
        <section className="wa-card">
          <div className="wa-card-head"><h3>Dead buttons</h3><span className="wa-muted">no clicks in 30 days</span></div>
          {data.dead.length ? (
            <ul className="wa-dead">
              {data.dead.map(d => <li key={d.path + d.label}><span><i className={`bi ${KIND[d.kind] || KIND.click} wa-kind`} aria-hidden="true" /> <strong>{d.label}</strong> <span className="wa-path">{d.path}</span></span><span className="wa-muted wa-small">{num(d.clicksBefore)} clicks before</span></li>)}
            </ul>
          ) : <p className="wa-empty">Every button clicked before was clicked in the last 30 days.</p>}
          <p className="wa-muted wa-small">Buttons clicked in the 6 months before, but not once in the last 30 days. A button that was never clicked at all cannot be seen by the tracker.</p>
        </section>
      </div>
    </div>
  );
};

/* ── the page ──────────────────────────────────────────────────────────────── */
const WebsiteAnalytics: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const [tab, setTab] = useState<'dashboard' | 'clicks'>(params.get('tab') === 'clicks' ? 'clicks' : 'dashboard');
  const [preset, setPreset] = useState('7');
  const [range, setRange] = useState<[string, string]>(PRESETS[2].range());
  const [filters, setFilters] = useState({ source: '', device: '', city: '' });
  const opts = useApi<{ sources: string[]; cities: string[]; devices: string[] }>(() => websiteAnalyticsApi.filters(), []);
  const pick = (key: string) => { const p = PRESETS.find(x => x.key === key); setPreset(key); if (p) setRange(p.range()); };
  const go = (t: 'dashboard' | 'clicks') => { setTab(t); window.history.replaceState(null, '', t === 'clicks' ? '?tab=clicks' : window.location.pathname); };
  useEffect(() => {
    const onPop = () => setTab(new URLSearchParams(window.location.search).get('tab') === 'clicks' ? 'clicks' : 'dashboard');
    window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop);
  }, []);
  const anyFilter = useMemo(() => !!(filters.source || filters.device || filters.city), [filters]);

  return (
    <div className="wa-page">
      <header className="wa-head">
        <div>
          <h1>Website Analytics</h1>
          <p className="wa-muted">Visitors, sources and clicks on your website, from the website's tracker. Test data is never counted.</p>
        </div>
        <div className="wa-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'dashboard'} className={tab === 'dashboard' ? 'on' : ''} onClick={() => go('dashboard')}><i className="bi bi-speedometer2" aria-hidden="true" /> Dashboard</button>
          <button role="tab" aria-selected={tab === 'clicks'} className={tab === 'clicks' ? 'on' : ''} onClick={() => go('clicks')}><i className="bi bi-hand-index" aria-hidden="true" /> Popular clicks</button>
        </div>
      </header>

      <div className="wa-filters">
        <div className="wa-seg" role="group" aria-label="Date range">
          {PRESETS.map(p => <button key={p.key} className={preset === p.key ? 'on' : ''} onClick={() => pick(p.key)}>{p.label}</button>)}
        </div>
        <label className="wa-date">From <input type="date" value={range[0]} max={range[1]} onChange={e => { setPreset(''); setRange([e.target.value || range[0], range[1]]); }} /></label>
        <label className="wa-date">To <input type="date" value={range[1]} min={range[0]} max={today()} onChange={e => { setPreset(''); setRange([range[0], e.target.value || range[1]]); }} /></label>
        {tab === 'dashboard' && (
          <>
            <select className="wa-select" value={filters.source} onChange={e => setFilters(f => ({ ...f, source: e.target.value }))} aria-label="Source">
              <option value="">All sources</option>{(opts.data?.sources || []).map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <select className="wa-select" value={filters.device} onChange={e => setFilters(f => ({ ...f, device: e.target.value }))} aria-label="Device">
              <option value="">All devices</option>{(opts.data?.devices || []).map(s => <option key={s} value={s}>{cap(s)}</option>)}
            </select>
            <select className="wa-select" value={filters.city} onChange={e => setFilters(f => ({ ...f, city: e.target.value }))} aria-label="City">
              <option value="">All cities</option>{(opts.data?.cities || []).map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            {anyFilter && <button className="wa-link" onClick={() => setFilters({ source: '', device: '', city: '' })}>Clear filters</button>}
          </>
        )}
      </div>

      {tab === 'dashboard' ? <Dashboard from={range[0]} to={range[1]} filters={filters} onAllClicks={() => go('clicks')} /> : <PopularClicks from={range[0]} to={range[1]} />}
    </div>
  );
};

export default WebsiteAnalytics;
