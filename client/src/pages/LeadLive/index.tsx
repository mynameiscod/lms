import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { leadApi } from '../../api';
import { useSocket } from '../../contexts/SocketContext';
import { useAuth } from '../../contexts/AuthContext';
import TvMode, { TvData } from './TvMode';
import TvSettingsDialog from './TvSettingsDialog';
import './leadLive.css';

/**
 * Live Leads Dashboard (2026-12-07): today, right now. "Today" follows the office hours set in
 * Workflows → Office Hours (from the previous working day's close, so overnight leads count).
 * Updates by itself: a new lead arrives through the socket ("lead:live"), and the numbers are
 * re-read every 30 s anyway. Admins see everyone; a counsellor sees their own leads.
 * TV mode (2026-12-22): full-screen slides that turn by themselves, with a popup for each new lead
 * given to someone (TvMode.tsx); it asks the server for a little more (?tv=1).
 */
type Prio = 'hot' | 'warm' | 'cold';
interface Waiting { id: string; name: string; phone: string; priority: Prio; course: string; source: string; campaign: string; owner: string | null; createdAt: string; assignedAt?: string; reassigned?: boolean; waitMin: number; clockStartsAt: string | null; level: 'ok' | 'amber' | 'red' }
interface FeedItem { id: string; name: string; priority: Prio; course: string; source: string; campaign: string; owner: string | null; createdAt: string; calledAt: string | null; year: number | null; degree: string | null;
  /** An old lead that enquired again today (createdAt is then when it came back). */
  reEnquired?: { firstAt: string; channel: string | null; wasLost: boolean; lostDays: number | null; reopened: boolean } }
interface Counsellor { id: string; name: string; online: boolean; lastSeenAt: string | null; activeMinutes: number; assigned: number; firstCalls: number; calls: number; actions: number; connected: number; waiting: number; overdue: number; last: { at: string; type: string; lead: string } | null }
interface Live {
  now: string; personal: boolean;
  window: { start: string; open: string | null; close: string | null; officeOpenNow: boolean; usesOfficeHours: boolean; timezone: string };
  thresholds: { amber: number; red: number };
  totals: { created: number; createdPrev: number; reEnquired?: number; called: number; calledPrev: number; connected: number; connectedPrev: number; demos: number; enrolled: number; priority: Record<Prio, number>; notCalled: number; waitingAll: number; overdue: number; avgFirstCallMin: number | null; medianFirstCallMin: number | null; afterHours: number };
  waiting: Waiting[]; feed: FeedItem[]; hourly: { hour: number; today: number; previous: number }[];
  sources: { source: string; campaign: string; leads: number; hot: number }[]; counsellors: Counsellor[];
  /** Only when asked with ?tv=1 (TV mode). */
  tv?: TvData['tv'];
}

const PRIO: Record<Prio, { label: string; icon: string }> = { hot: { label: 'Hot', icon: 'fa-fire' }, warm: { label: 'Warm', icon: 'fa-temperature-half' }, cold: { label: 'Cold', icon: 'fa-snowflake' } };
const PrioChip: React.FC<{ p: Prio }> = ({ p }) => <span className={`ll-prio ${p}`}><i className={`fa-solid ${PRIO[p]?.icon}`} aria-hidden="true" /> {PRIO[p]?.label || p}</span>;
const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '');
const dayTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '');
const ago = (iso: string, now: number) => {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min ago` : `${Math.floor(m / 1440)} d ago`;
};
const waitText = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);
const ACTION: Record<string, string> = { call: 'called', note: 'added a note on', whatsapp: 'messaged', email: 'emailed', meeting: 'met', status_change: 'moved' };
const SOURCE: Record<string, string> = { facebook: 'Meta', meta: 'Meta', instagram: 'Instagram', website: 'Website', whatsapp: 'WhatsApp', google: 'Google', google_ads: 'Google Ads', chatgpt_ads: 'ChatGPT Ads', referral: 'Referral', walkin: 'Walk-in', apply_page: 'Apply page', phone: 'Phone', manual: 'Added by hand', other: 'Other' };
const src = (s: string) => SOURCE[s] || (s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ') : 'Other');

/** A short two-tone beep (no audio file). Browsers play it only after the person has clicked the page once. */
function beep() {
  try {
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    const ctx = new Ctx();
    [0, 0.18].forEach((t, i) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = i ? 1046 : 784; g.gain.value = 0.08;
      o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.14);
    });
    setTimeout(() => ctx.close(), 600);
  } catch { /* no sound available */ }
}

const Delta: React.FC<{ now: number; before: number }> = ({ now, before }) => {
  const d = now - before;
  return <span className={`ll-delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}`} title="Compared with the previous working day by this time">{d === 0 ? 'same as yesterday' : `${d > 0 ? '▲' : '▼'} ${Math.abs(d)} vs yesterday`}</span>;
};

/** Leads per hour: today against the previous working day (one axis, a legend for two series). */
const Hours: React.FC<{ rows: Live['hourly'] }> = ({ rows }) => {
  const used = rows.filter((r) => r.today || r.previous).map((r) => r.hour);
  const from = Math.min(9, ...used); const to = Math.max(19, ...used);
  const shown = rows.filter((r) => r.hour >= from && r.hour <= to);
  const max = Math.max(2, ...shown.map((r) => Math.max(r.today, r.previous)));
  const [hover, setHover] = useState<number | null>(null);
  const label = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? 'am' : 'pm'}`;
  return (
    <div className="ll-hours">
      <div className="ll-legend"><span><i className="ll-key today" /> Today</span><span><i className="ll-key prev" /> Previous working day</span></div>
      <div className="ll-hours-plot" onMouseLeave={() => setHover(null)}>
        {shown.map((r) => (
          <div key={r.hour} className={`ll-hour${hover === r.hour ? ' on' : ''}`} onMouseEnter={() => setHover(r.hour)} tabIndex={0} onFocus={() => setHover(r.hour)}
            aria-label={`${label(r.hour)}: ${r.today} today, ${r.previous} previous day`}>
            <div className="ll-hour-bars">
              <span className="ll-bar prev" style={{ height: `${(r.previous / max) * 100}%` }} />
              <span className="ll-bar today" style={{ height: `${(r.today / max) * 100}%` }} />
            </div>
            <span className="ll-hour-x">{r.hour % 2 === 0 ? label(r.hour) : ''}</span>
            {hover === r.hour && <span className="ll-tip"><b>{label(r.hour)}</b> {r.today} today · {r.previous} before</span>}
          </div>
        ))}
      </div>
    </div>
  );
};

const LeadLive: React.FC = () => {
  const [data, setData] = useState<Live | null>(null);
  const [error, setError] = useState('');
  const [fetchedAt, setFetchedAt] = useState(Date.now());
  const [clock, setClock] = useState(Date.now());
  const [sound, setSound] = useState(() => localStorage.getItem('cb:live-sound') !== 'off');
  const [tv, setTv] = useState(false);
  const tvRef = useRef(false);
  const [tvSettingsOpen, setTvSettingsOpen] = useState(false);
  const { user } = useAuth();
  const canSetTv = !!user && (['TENANT_ADMIN', 'SUPER_ADMIN'].includes(String((user as any).role)) || ((user as any).permissions || []).includes('manage_leads'));
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const seen = useRef<Set<string> | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const { socket, isConnected } = useSocket();

  const load = useCallback(async () => {
    try {
      const r: any = await leadApi.getLive(tvRef.current);
      if (r?.success === false) throw new Error(r.message);
      const d: Live = r.data;
      // New leads since the last look: highlight them, and beep for a Hot one.
      const ids = new Set(d.feed.map((f) => f.id));
      if (seen.current) {
        const arrived = d.feed.filter((f) => !seen.current!.has(f.id));
        if (arrived.length) {
          setFresh(new Set(arrived.map((f) => f.id)));
          setTimeout(() => setFresh(new Set()), 6000);
          if (arrived.some((f) => f.priority === 'hot') && localStorage.getItem('cb:live-sound') !== 'off') beep();
        }
      }
      seen.current = ids;
      setData(d); setError(''); setFetchedAt(Date.now());
    } catch (e: any) { setError(e?.message || 'Could not load'); }
  }, []);

  useEffect(() => { load(); const t = window.setInterval(load, 30_000); return () => window.clearInterval(t); }, [load]);
  useEffect(() => { const t = window.setInterval(() => setClock(Date.now()), 15_000); return () => window.clearInterval(t); }, []);
  // Live: a lead change re-reads the numbers (bunched, so a burst is one read).
  useEffect(() => {
    if (!socket) return undefined;
    let timer: number | undefined;
    const on = () => { window.clearTimeout(timer); timer = window.setTimeout(load, 700); };
    // Join the staff room of the institute this page shows (a super admin may be viewing another one);
    // the server checks the person may. Again after a reconnect: rooms do not survive it.
    const join = () => { const t = localStorage.getItem('tenantId'); if (t) socket.emit('join_staff', t); };
    if (socket.connected) join();
    socket.on('connect', join);
    socket.on('lead:live', on);
    return () => { socket.off('connect', join); socket.off('lead:live', on); window.clearTimeout(timer); };
  }, [socket, load]);
  // Leaving full screen (Esc, F11) leaves TV mode too.
  useEffect(() => {
    const onFs = () => { if (!document.fullscreenElement && tvRef.current) { tvRef.current = false; setTv(false); } };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleSound = () => { const next = !sound; setSound(next); localStorage.setItem('cb:live-sound', next ? 'on' : 'off'); if (next) beep(); };
  const exitTv = useCallback(() => {
    tvRef.current = false; setTv(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
  }, []);
  const enterTv = () => {
    tvRef.current = true; setTv(true); load();
    // Full screen where the browser allows it; otherwise the slides still cover the window.
    document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  // Waits tick between reads (the server's minutes + time since the read).
  const since = Math.max(0, Math.floor((clock - fetchedAt) / 60000));
  const waiting = useMemo(() => (data?.waiting || []).map((w) => {
    const startsLater = w.clockStartsAt && new Date(w.clockStartsAt).getTime() > clock;
    const m = startsLater ? 0 : w.waitMin + since;
    const level = startsLater ? 'ok' : m >= (data?.thresholds.red || 15) ? 'red' : m >= (data?.thresholds.amber || 5) ? 'amber' : 'ok';
    return { ...w, waitMin: m, level, startsLater };
  }), [data, since, clock]);

  if (error && !data) return <div className="ll-page"><p className="ll-error">{error}</p></div>;
  if (!data) return <div className="ll-page"><p className="ll-empty">Loading…</p></div>;
  const t = data.totals; const w = data.window;

  return (
    <div className="ll-page" ref={root}>
      {tv && data.tv && <TvMode data={data as unknown as TvData} fetchedAt={fetchedAt} connected={isConnected} sound={sound} onExit={exitTv} />}
      <TvSettingsDialog open={tvSettingsOpen} onClose={() => setTvSettingsOpen(false)} onSaved={load} />
      <header className="ll-head">
        <div>
          <h1>Live Leads {data.personal && <span className="ll-mine">My leads</span>}</h1>
          <p className="ll-sub">
            <span className={`ll-dot ${isConnected ? 'on' : ''}`} aria-hidden="true" /> {isConnected ? 'Live' : 'Updating every 30 s'}
            {' · '}Today since {dayTime(w.start)}
            {w.usesOfficeHours && w.open && <> · Office {time(w.open)}–{time(w.close)} {w.officeOpenNow ? <b className="ll-open">open</b> : <b className="ll-closed">closed</b>}</>}
          </p>
        </div>
        <div className="ll-actions">
          <button type="button" className={`ll-btn${sound ? ' on' : ''}`} onClick={toggleSound} aria-pressed={sound} title="A short sound when a Hot lead arrives">
            <i className={`fa-solid ${sound ? 'fa-volume-high' : 'fa-volume-xmark'}`} aria-hidden="true" /> {sound ? 'Sound on' : 'Sound off'}
          </button>
          {canSetTv && <button type="button" className="ll-btn" onClick={() => setTvSettingsOpen(true)} title="Slides, popup, idle time, call target"><i className="fa-solid fa-gear" aria-hidden="true" /> TV settings</button>}
          <button type="button" className="ll-btn" onClick={enterTv} title="Full-screen slides for a TV in the office"><i className="fa-solid fa-tv" aria-hidden="true" /> TV mode</button>
        </div>
      </header>

      <section className="ll-tiles" aria-label="Today so far">
        <div className="ll-tile"><span className="ll-tile-k">New leads</span><b>{t.created}</b><Delta now={t.created} before={t.createdPrev} />{t.afterHours > 0 && <span className="ll-tile-n">{t.afterHours} came in after hours</span>}{(t.reEnquired || 0) > 0 && <span className="ll-tile-n ll-reenq-n">🔁 + {t.reEnquired} re-enquired</span>}</div>
        <div className="ll-tile ll-tile-prio"><span className="ll-tile-k">Priority</span>
          <div className="ll-prio-row">{(['hot', 'warm', 'cold'] as Prio[]).map((p) => <span key={p} className={`ll-prio-n ${p}`}><b>{t.priority[p]}</b> {PRIO[p].label}</span>)}</div>
        </div>
        <div className="ll-tile"><span className="ll-tile-k">Called</span><b>{t.called}</b><Delta now={t.called} before={t.calledPrev} /></div>
        <div className="ll-tile"><span className="ll-tile-k">Connected</span><b>{t.connected}</b><Delta now={t.connected} before={t.connectedPrev} /></div>
        <div className={`ll-tile${t.overdue ? ' ll-alert' : ''}`}><span className="ll-tile-k">Not called yet</span><b>{t.waitingAll}</b>
          <span className="ll-tile-n">{t.overdue ? <><i className="fa-solid fa-circle-exclamation" aria-hidden="true" /> {t.overdue} waiting {data.thresholds.red}+ min</> : 'none overdue'}</span></div>
        <div className="ll-tile"><span className="ll-tile-k">Time to first call</span><b>{t.avgFirstCallMin == null ? '—' : waitText(t.avgFirstCallMin)}</b><span className="ll-tile-n">{t.medianFirstCallMin == null ? 'no calls yet' : `average · half within ${waitText(t.medianFirstCallMin)}`}</span></div>
        <div className="ll-tile"><span className="ll-tile-k">Demos booked</span><b>{t.demos}</b></div>
        <div className="ll-tile"><span className="ll-tile-k">Enrolled</span><b>{t.enrolled}</b></div>
      </section>

      <div className="ll-grid">
        <section className="ll-card ll-waiting">
          <div className="ll-card-head"><h2>Waiting to be called</h2><span className="ll-muted">Hot first, then the longest wait · amber {data.thresholds.amber} min · red {data.thresholds.red} min</span></div>
          {waiting.length ? (
            <ul className="ll-wait-list">
              {waiting.map((l) => (
                <li key={l.id} className={`ll-wait ${l.level}`}>
                  <span className={`ll-timer ${l.level}`} title={l.startsLater ? 'Arrived after hours: the wait starts when the office opens' : l.reassigned ? 'Waiting since it was reassigned (or since the office opened)' : 'Waiting since it arrived (or since the office opened)'}>
                    {l.startsLater ? `from ${time(l.clockStartsAt)}` : waitText(l.waitMin)}
                  </span>
                  <div className="ll-wait-main">
                    <div className="ll-wait-name"><PrioChip p={l.priority} /> <Link to={`/leads/${l.id}`}>{l.name}</Link></div>
                    <div className="ll-muted ll-small">{[l.course, src(l.source), l.campaign].filter(Boolean).join(' · ')}{' · '}{l.owner ? l.owner : <b className="ll-unassigned">unassigned</b>}{l.reassigned && <span className="ll-reassigned"> · reassigned {time(l.assignedAt || null)}</span>}</div>
                  </div>
                  <div className="ll-wait-act">
                    {l.phone && <a className="ll-call" href={`tel:${l.phone}`} aria-label={`Call ${l.name}`}><i className="fa-solid fa-phone" aria-hidden="true" /> Call</a>}
                    <Link className="ll-open-lead" to={`/leads/${l.id}`}>Open</Link>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="ll-empty"><i className="fa-solid fa-circle-check" aria-hidden="true" /> Everyone has been called.</p>}
        </section>

        <section className="ll-card ll-feed">
          <div className="ll-card-head"><h2>Arriving now</h2><span className="ll-muted">newest first</span></div>
          {data.feed.length ? (
            <ul className="ll-feed-list">
              {data.feed.map((f) => (
                <li key={f.id} className={`${fresh.has(f.id) ? 'fresh' : ''}${f.priority === 'hot' ? ' hot' : ''}`}>
                  <div className="ll-feed-top"><PrioChip p={f.priority} /><Link to={`/leads/${f.id}`} className="ll-feed-name">{f.name}</Link>{f.reEnquired && <span className="ll-reenq" title={`First enquired ${new Date(f.reEnquired.firstAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`}>🔁 Re-enquired{f.reEnquired.wasLost ? ` · was Lost${f.reEnquired.lostDays !== null ? ` ${f.reEnquired.lostDays}d` : ''}` : ''}</span>}<span className="ll-muted ll-small ll-feed-ago">{ago(f.createdAt, clock)}</span></div>
                  <div className="ll-muted ll-small">{[f.course, f.year, f.degree, src(f.source)].filter(Boolean).join(' · ')}</div>
                  <div className="ll-small">{f.owner ? <>→ {f.owner}</> : <span className="ll-unassigned">unassigned</span>}{f.calledAt ? <span className="ll-called"> · called {time(f.calledAt)}</span> : <span className="ll-notcalled"> · not called yet</span>}</div>
                </li>
              ))}
            </ul>
          ) : <p className="ll-empty">No leads yet today.</p>}
        </section>
      </div>

      <section className="ll-card">
        <div className="ll-card-head"><h2>{data.personal ? 'My day' : 'Counsellors'}</h2><span className="ll-muted">online = active in the last 3 minutes</span></div>
        <div className="ll-people">
          {data.counsellors.map((c) => (
            <div key={c.id} className={`ll-person${c.overdue ? ' ll-alert' : ''}`}>
              <div className="ll-person-head">
                <span className={`ll-dot ${c.online ? 'on' : ''}`} aria-label={c.online ? 'Online' : 'Offline'} />
                <b>{c.name}</b>
                <span className="ll-muted ll-small">{c.online ? 'online' : c.lastSeenAt ? `seen ${time(c.lastSeenAt)}` : c.last ? 'offline' : 'not in today'}</span>
              </div>
              <dl className="ll-person-stats">
                <div><dt>Given</dt><dd>{c.assigned}</dd></div>
                <div><dt>Calls</dt><dd>{c.calls}</dd></div>
                <div><dt>Connected</dt><dd>{c.connected}</dd></div>
                <div className={c.overdue ? 'bad' : ''}><dt>Waiting</dt><dd>{c.waiting}{c.overdue ? <small> ({c.overdue} late)</small> : null}</dd></div>
              </dl>
              <p className="ll-muted ll-small ll-person-last">{c.last ? <>Last: {ACTION[c.last.type] || c.last.type} {c.last.lead} · {ago(c.last.at, clock)}</> : 'No calls or notes yet today'}{c.activeMinutes ? ` · ${waitText(c.activeMinutes)} active` : ''}</p>
            </div>
          ))}
          {!data.counsellors.length && <p className="ll-empty">No counsellors set up yet.</p>}
        </div>
      </section>

      <div className="ll-grid ll-grid-2">
        <section className="ll-card"><div className="ll-card-head"><h2>Leads by hour</h2></div><Hours rows={data.hourly} /></section>
        <section className="ll-card">
          <div className="ll-card-head"><h2>Where today's leads came from</h2></div>
          {data.sources.length ? (
            <table className="ll-table">
              <thead><tr><th>Source</th><th>Campaign</th><th className="n">Leads</th><th className="n">Hot</th></tr></thead>
              <tbody>{data.sources.map((s) => <tr key={s.source + s.campaign}><td>{src(s.source)}</td><td className="ll-muted">{s.campaign || '—'}</td><td className="n">{s.leads}</td><td className="n">{s.hot}</td></tr>)}</tbody>
            </table>
          ) : <p className="ll-empty">No leads yet today.</p>}
        </section>
      </div>
      {error && <p className="ll-error ll-small">Last update failed ({error}); showing the numbers from {time(new Date(fetchedAt).toISOString())}.</p>}
    </div>
  );
};

export default LeadLive;
