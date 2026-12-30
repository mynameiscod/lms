import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { playTvSound, unlockSound, isUnlocked, onUnlock } from './tvSound';
import { TV_QUOTES } from './tvQuotes';
import './tvMode.css';

/**
 * Live Dashboard → TV mode (2026-12-22). Slides that turn by themselves on a TV:
 *   Admissions today → Right now (what each counsellor is doing) → Scoreboard → Waiting & arriving
 *   → one slide per counsellor who is in today → back to the start.
 * When new leads are given to people, a popup covers whatever slide is showing and the slides pause:
 * every lead not called yet is on it at once (grouped by counsellor), each with its own timer; a
 * lead's card closes when its counsellor calls (or after 20 minutes, when it is red on the waiting
 * list anyway). Drawn on a 1920×1080 board scaled to the screen.
 *
 * v2 (2026-12-23): timers count from the exact moment the wait began; only the Lead Assignment team;
 * an SLA slide (first call within 5 min); a quote on every slide; a buzzer (settings: buzzer / chime /
 * off, volume, repeat every 2 min up to 3 times); pause and switch slides (mouse: the controls in the
 * bottom-right corner, or click a dot; keys: Space, ← →, 1–9, Esc).
 */
type Prio = 'hot' | 'warm' | 'cold';
type Status = 'call' | 'follow' | 'idle' | 'free' | 'off';
export interface TvPerson {
  status: Status; online: boolean; inToday: boolean; since: string | null; quietMin: number | null;
  now: { leadId: string; lead: string; course: string; priority: string; type: string; at: string } | null;
  before: { lead: string; type: string; at: string } | null;
  callsByHour: number[]; avgFirstCallMin: number | null; sla: { met: number; total: number; pct: number | null };
  missed: { total: number; lateNew: number; followUps: number; lateFirst: number };
  missedItems: { kind: string; n: number; label: string; detail: string }[];
  followUpsLeft: number; nextFollowUpAt: string | null;
}
export interface TvSettings {
  callTargetOn: boolean; callTarget: number; idleMin: number; popupOn: boolean; chimeOn: boolean;
  sound: 'buzzer' | 'chime' | 'off'; volume: number; repeatBuzz: boolean; quotesOn: boolean; quotes: string[];
  slides: { team: number; now: number; board: number; sla: number; waiting: number; person: number };
}
export interface SlaRow { id: string; lead: string; ownerId: string; owner: string | null; receivedAt: string; firstCallAt: string | null; responseMin: number; status: 'met' | 'violated' | 'waiting' }
export interface TvData {
  now: string; personal: boolean;
  window: { start: string; open: string | null; officeOpenNow: boolean; timezone: string };
  thresholds: { amber: number; red: number };
  totals: { created: number; createdPrev: number; called: number; connected: number; waitingAll: number; overdue: number; avgFirstCallMin: number | null; notCalled: number };
  waiting: { id: string; name: string; priority: Prio; course: string; source: string; ownerId: string | null; owner: string | null; createdAt: string; assignedAt?: string; waitMin: number; clockStartsAt: string | null; waitStartsAt?: string; campaign: string }[];
  feed: { id: string; name: string; priority: Prio; course: string; source: string; owner: string | null; createdAt: string; calledAt: string | null }[];
  hourly: { hour: number; today: number; previous: number }[];
  sources: { source: string; campaign: string; leads: number; hot: number }[];
  counsellors: { id: string; name: string; assigned: number; firstCalls: number; calls: number; connected: number; waiting: number; overdue: number }[];
  tv: {
    settings: TvSettings; funnel: { key: string; label: string; n: number }[]; hourlyCalled: number[]; missedFollowUps: number; people: Record<string, TvPerson>;
    sla: { minutes: number; met: number; total: number; pct: number | null; rows: SlaRow[] };
  };
}

const W = 1920; const H = 1080;
const C = { teal: '#1F8A9E', ctx: '#C3CFE6', navy: '#051D64', good: '#15803D', warn: '#B45309', bad: '#C62828', ink: '#0B1B3F', muted: '#5B6B8C', line: '#E3E8F0', bg: '#EEF2F7' };
const AV = ['#1F8A9E', '#5B4BB7', '#B5487A', '#C2620A', '#2E7D32', '#3B6FB6', '#8A5A00', '#7A3E9D', '#00796B', '#AD1457'];
const STATUS: Record<Status, { label: string; icon: string }> = {
  call: { label: 'On call', icon: 'fa-phone' }, follow: { label: 'Following up', icon: 'fa-comment-dots' },
  idle: { label: 'Idle', icon: 'fa-pause' }, free: { label: 'Free', icon: 'fa-check' }, off: { label: 'Offline', icon: 'fa-circle' },
};
const ACT: Record<string, string> = { call: 'called', note: 'note on', whatsapp: 'WhatsApp to', email: 'email to', meeting: 'meeting with', status_change: 'moved' };
const SOURCE: Record<string, string> = { facebook: 'Meta Ads', meta: 'Meta Ads', instagram: 'Instagram', website: 'Website', whatsapp: 'WhatsApp', google: 'Google', google_ads: 'Google Ads', chatgpt_ads: 'ChatGPT Ads', referral: 'Referral', walkin: 'Walk-in', apply_page: 'Apply page', phone: 'Phone', manual: 'Added by hand', other: 'Other' };
const src = (s: string) => SOURCE[s] || (s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ') : 'Other');
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || '?';
const first = (n: string | null) => (n || '').split(/\s+/)[0] || 'Someone';
/** "Ramanamma B.": a first name plus the surname's initial, so two Priyas differ and long names fit. */
const nameShort = (n: string | null) => { const w = (n || '').trim().split(/\s+/).filter(Boolean); return w.length > 1 ? `${w[0]} ${w[w.length - 1][0].toUpperCase()}.` : (w[0] || 'Someone'); };
const tm = (iso: string | number | null) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '');
const mins = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);
/** Short enough never to wrap on the scoreboard: "24 min", "1h 33m". */
const short = (m: number) => (m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`);
const hourLabel = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? 'am' : 'pm'}`;
const dur = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return s < 3600 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`; };

const Avatar: React.FC<{ name: string; color: string; size: number }> = ({ name, color, size }) => (
  <div className="tv-av" style={{ width: size, height: size, background: color, fontSize: size * 0.38 }} aria-hidden="true">{initials(name)}</div>
);

const Spark: React.FC<{ pts: number[]; color: string }> = ({ pts, color }) => {
  if (pts.length < 2) return <div style={{ height: 52 }} />;
  const w = 240; const h = 46; const max = Math.max(...pts); const min = Math.min(...pts); const sx = w / (pts.length - 1);
  const xy = pts.map((p, i) => [i * sx, h - 4 - ((p - min) / (max - min || 1)) * (h - 10)]);
  const [lx, ly] = xy[xy.length - 1];
  return (
    <svg width={w} height={h} style={{ display: 'block', marginTop: 6 }} aria-hidden="true">
      <polyline points={xy.map((p) => p.join(',')).join(' ')} fill="none" stroke={color} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx - 1} cy={ly} r={5} fill={color} />
    </svg>
  );
};

const Kpi: React.FC<{ label: string; value: React.ReactNode; sub: string; tone?: 'good' | 'warn' | 'bad'; spark?: number[] }> = ({ label, value, sub, tone, spark }) => (
  <div className={`tv-kpi ${tone || ''}`}>
    <span className="l">{label}</span><span className="v tv-tab">{value}</span><span className="s">{sub}</span>
    {spark ? <Spark pts={spark} color={tone === 'bad' ? C.bad : tone === 'warn' ? C.warn : C.teal} /> : null}
  </div>
);

/** Came in vs called, by hour: one axis (both are counts of leads), a legend for two series. */
const HourBars: React.FC<{ hours: number[]; a: number[]; b: number[]; nowHour: number }> = ({ hours, a, b, nowHour }) => {
  const w = 1040; const h = 470; const pad = { l: 56, r: 10, t: 34, b: 50 };
  const peak = Math.max(4, ...a, ...b); const step = peak <= 10 ? 2 : peak <= 25 ? 5 : 10; const max = Math.ceil(peak / step) * step;
  const iw = w - pad.l - pad.r; const ih = h - pad.t - pad.b; const gw = iw / Math.max(1, hours.length); const bw = Math.min(44, gw / 2 - 6);
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  const bar = (x: number, v: number, fill: string, k: string) => {
    const top = y(v); const hh = pad.t + ih - top;
    return (
      <g key={k}>
        {v > 0 && <path d={`M${x},${pad.t + ih} v${-Math.max(0, hh - 6)} q0,-6 6,-6 h${bw - 12} q6,0 6,6 v${Math.max(0, hh - 6)} z`} fill={fill} />}
        <text x={x + bw / 2} y={top - 10} textAnchor="middle" fontSize={22} fontWeight={800} fill={C.ink}>{v}</text>
      </g>
    );
  };
  const ticks = []; for (let t = 0; t <= max; t += step) ticks.push(t);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ flex: 1, minHeight: 0 }} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Leads that came in and leads called, by hour">
      {ticks.map((t) => (
        <g key={t}><line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke={C.line} strokeWidth={1.5} />
          <text x={pad.l - 14} y={y(t) + 7} textAnchor="end" fontSize={20} fill={C.muted}>{t}</text></g>
      ))}
      {hours.map((hr, i) => {
        const cx = pad.l + gw * i + gw / 2; const now = hr === nowHour;
        return (
          <g key={hr}>
            {now && <rect x={pad.l + gw * i + 6} y={pad.t - 26} width={gw - 12} height={ih + 26} rx={12} fill="#DDF1F4" opacity={0.55} />}
            {bar(cx - bw - 2, a[i], C.ctx, 'a')}{bar(cx + 2, b[i], C.teal, 'b')}
            <text x={cx} y={h - 14} textAnchor="middle" fontSize={hours.length > 9 ? 18 : 22} fontWeight={now ? 800 : 500} fill={now ? C.ink : C.muted}>{hourLabel(hr)}{now && hours.length <= 9 ? ' (now)' : ''}</text>
          </g>
        );
      })}
    </svg>
  );
};

const FUNNEL_SHADES = ['#0F5F6E', '#1F8A9E', '#3FA3B5', '#6DBACA', '#9CD0DB', '#C4E4EB'];
const Funnel: React.FC<{ steps: { label: string; n: number }[] }> = ({ steps }) => {
  const max = Math.max(1, steps[0]?.n || 0);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 4 }}>
      {steps.map((s, i) => (
        <React.Fragment key={s.label}>
          <div style={{ display: 'grid', gridTemplateColumns: '170px 1fr 80px', alignItems: 'center', gap: 14 }}>
            <span style={{ fontSize: 22, fontWeight: 600 }}>{s.label}</span>
            <div className="tv-track" style={{ height: 46 }}><i style={{ width: `${s.n ? Math.max(3, (s.n / max) * 100) : 0}%`, background: FUNNEL_SHADES[i] }} /></div>
            <b className="tv-tab" style={{ fontSize: 30, textAlign: 'right' }}>{s.n}</b>
          </div>
          {i < steps.length - 1 && <div style={{ margin: '-6px 0 -6px 184px', fontSize: 18, color: C.muted }}>↓ {s.n ? Math.round((steps[i + 1].n / s.n) * 100) : 0}% move on</div>}
        </React.Fragment>
      ))}
    </div>
  );
};

/** Calls by hour for one counsellor (bars) against the team average (dashed line); one axis. */
const PersonHours: React.FC<{ hours: number[]; me: number[]; avg: number[] }> = ({ hours, me, avg }) => {
  const w = 600; const h = 280; const pad = { l: 40, r: 10, t: 20, b: 40 };
  const max = Math.max(4, Math.ceil(Math.max(...me, ...avg)));
  const iw = w - pad.l - pad.r; const ih = h - pad.t - pad.b; const gw = iw / Math.max(1, hours.length); const bw = Math.min(38, gw - 10);
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  const step = max <= 6 ? 1 : max <= 12 ? 2 : 5; const ticks = []; for (let t = 0; t <= max; t += step) ticks.push(t);
  const pts = avg.map((v, i) => [pad.l + gw * i + gw / 2, y(v)]);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Calls by hour against the team average">
      {ticks.map((t) => <g key={t}><line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke={C.line} /><text x={pad.l - 10} y={y(t) + 6} textAnchor="end" fontSize={18} fill={C.muted}>{t}</text></g>)}
      {hours.map((hr, i) => {
        const cx = pad.l + gw * i + gw / 2; const top = y(me[i]);
        return <g key={hr}>{me[i] > 0 && <rect x={cx - bw / 2} y={top} width={bw} height={pad.t + ih - top} rx={5} fill={C.teal} />}
          <text x={cx} y={h - 10} textAnchor="middle" fontSize={18} fill={C.muted}>{((hr + 11) % 12) + 1}</text></g>;
      })}
      {pts.length > 1 && <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={C.navy} strokeWidth={3} strokeDasharray="8 6" />}
      {pts.map(([x, yy], i) => <circle key={i} cx={x} cy={yy} r={6} fill={C.navy} stroke="#fff" strokeWidth={2} />)}
    </svg>
  );
};

const Bullet: React.FC<{ label: string; v: number; team: number; max: number; unit?: string; worse: boolean }> = ({ label, v, team, max, unit = '', worse }) => (
  <div style={{ display: 'grid', gridTemplateColumns: '190px 1fr 130px', gap: 14, alignItems: 'center' }}>
    <span style={{ fontSize: 22, fontWeight: 600 }}>{label}</span>
    <div className="tv-track" style={{ height: 30 }}>
      <i style={{ width: `${Math.min(100, (v / Math.max(1, max)) * 100)}%`, background: worse ? C.warn : C.teal }} />
      <span className="tv-mark" style={{ left: `${Math.min(100, (team / Math.max(1, max)) * 100)}%`, background: C.navy }} />
    </div>
    <div style={{ textAlign: 'right' }}><b className="tv-tab" style={{ fontSize: 32, color: worse ? C.warn : C.ink }}>{v}{unit}</b>
      <div style={{ fontSize: 16, color: C.muted }}>team {Math.round(team * 10) / 10}{unit}</div></div>
  </div>
);

interface Popup { id: string; name: string; course: string; source: string; campaign: string; priority: Prio; ownerId: string; owner: string; shownAt: number }
const POP_MAX = 8;
const REPEAT_MS = 2 * 60_000;
const DOCK_MS = 3000;

const TvMode: React.FC<{ data: TvData; fetchedAt: number; connected: boolean; sound: boolean; onExit: () => void }> = ({ data, fetchedAt, connected, sound, onExit }) => {
  const [scale, setScale] = useState(1);
  const [clock, setClock] = useState(Date.now());
  const [slide, setSlide] = useState(0);
  const [slideStart, setSlideStart] = useState(Date.now());
  const [queue, setQueue] = useState<Popup[]>([]);
  const seen = useRef<Set<string> | null>(null);
  const settings = data.tv.settings;
  const people = data.tv.people;
  const [held, setHeld] = useState(false);
  const [dock, setDock] = useState(true);
  const [unlocked, setUnlocked] = useState(isUnlocked());
  const [turn, setTurn] = useState(0);
  const frozen = useRef<number | null>(null);
  const dockTimer = useRef<number | undefined>(undefined);
  const buzz = useRef({ at: 0, repeats: 0 });

  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit(); window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  useEffect(() => { const t = window.setInterval(() => setClock(Date.now()), 1000); return () => window.clearInterval(t); }, []);
  useEffect(() => onUnlock(() => setUnlocked(true)), []);

  // Counsellors in order of the calls they have made; a slide each for those who are in today.
  const avColor = useMemo(() => new Map(data.counsellors.map((c, i) => [c.id, AV[i % AV.length]])), [data.counsellors]);
  const inToday = useMemo(() => data.counsellors.filter((c) => people[c.id]?.inToday).sort((a, b) => b.calls - a.calls), [data.counsellors, people]);
  const slides = useMemo(() => [
    { key: 'team', title: 'Admissions today', secs: settings.slides.team },
    { key: 'now', title: 'Right now — who is doing what', secs: settings.slides.now },
    { key: 'board', title: 'Counsellor scoreboard', secs: settings.slides.board },
    { key: 'sla', title: `Called within ${data.tv.sla.minutes} min`, secs: settings.slides.sla || 15 },
    { key: 'waiting', title: 'Waiting to be called', secs: settings.slides.waiting },
    ...(data.personal ? [] : inToday.map((c) => ({ key: `p:${c.id}`, title: `${first(c.name)}’s day`, secs: settings.slides.person }))),
  ], [settings.slides, inToday, data.personal, data.tv.sla.minutes]);
  const idx = slide % slides.length;
  const cur = slides[idx];

  // New leads given to someone → the popup. The first read only learns what is already there.
  useEffect(() => {
    const keys = new Set(data.waiting.map((l) => `${l.id}|${l.assignedAt || l.createdAt}`));
    if (seen.current && settings.popupOn) {
      const fresh = data.waiting.filter((l) => l.ownerId && !seen.current!.has(`${l.id}|${l.assignedAt || l.createdAt}`) && l.waitMin < data.thresholds.red);
      if (fresh.length) {
        setQueue((q) => [...q, ...fresh.filter((l) => !q.some((p) => p.id === l.id)).map((l) => ({
          id: l.id, name: l.name, course: l.course, source: l.source, campaign: l.campaign, priority: l.priority, ownerId: l.ownerId!, owner: l.owner || 'Someone', shownAt: 0,
        }))]);
      }
    }
    seen.current = keys;
    // Called (gone from the waiting list, or the owner is on a call to it): that lead's card closes.
    setQueue((q) => q.filter((p) => {
      const still = data.waiting.some((l) => l.id === p.id && l.ownerId === p.ownerId);
      const calling = people[p.ownerId]?.status === 'call' && people[p.ownerId]?.now?.leadId === p.id;
      return still && !calling;
    }));
  }, [data, settings.popupOn, people]);

  // Every lead not called yet is on the popup at once (grouped by counsellor, longest wait first).
  const order = useMemo(() => new Map(data.counsellors.map((c, i) => [c.id, i])), [data.counsellors]);
  const pops = useMemo(() => (settings.popupOn ? queue : []), [settings.popupOn, queue]);
  const shown = useMemo(() => [...pops].sort((a, b) => (order.get(a.ownerId) ?? 99) - (order.get(b.ownerId) ?? 99) || (a.shownAt || 0) - (b.shownAt || 0)), [pops, order]);
  const newCount = pops.filter((p) => !p.shownAt).length;
  useEffect(() => {
    if (!newCount) return;
    setQueue((q) => q.map((p) => (p.shownAt ? p : { ...p, shownAt: Date.now() })));
    if (sound && settings.sound !== 'off') playTvSound(settings.sound, settings.volume);
    buzz.current = { at: Date.now(), repeats: 0 };
  }, [newCount, sound, settings.sound, settings.volume]);
  // Nobody called: sound again every 2 minutes, at most 3 times. After 20 minutes a card steps aside
  // (the lead is red on the waiting list anyway).
  useEffect(() => {
    if (!pops.length) return;
    if (settings.repeatBuzz && sound && settings.sound !== 'off' && buzz.current.repeats < 3 && clock - buzz.current.at >= REPEAT_MS) {
      buzz.current = { at: clock, repeats: buzz.current.repeats + 1 };
      playTvSound(settings.sound, settings.volume);
    }
    if (pops.some((p) => p.shownAt && clock - p.shownAt > 20 * 60_000)) setQueue((q) => q.filter((p) => !p.shownAt || clock - p.shownAt <= 20 * 60_000));
  }, [clock, pops, settings.repeatBuzz, settings.sound, settings.volume, sound]);

  // Turning slides. Stopped while the popup is up or someone pressed pause; it carries on from where it stopped.
  const stopped = held || shown.length > 0;
  useEffect(() => {
    if (stopped) {
      if (frozen.current === null) frozen.current = Math.max(0, clock - slideStart);
      setSlideStart(Date.now() - frozen.current);
    } else frozen.current = null;
  }, [stopped, clock]); // eslint-disable-line react-hooks/exhaustive-deps
  const goTo = useCallback((i: number) => {
    setSlide(((i % slides.length) + slides.length) % slides.length);
    setSlideStart(Date.now()); frozen.current = stopped ? 0 : null; setTurn((n) => n + 1);
  }, [slides.length, stopped]);
  useEffect(() => {
    if (!stopped && clock - slideStart >= cur.secs * 1000) goTo(idx + 1);
  }, [clock, slideStart, cur.secs, stopped, goTo, idx]);
  const elapsed = Math.min(cur.secs, Math.max(0, (clock - slideStart) / 1000));
  const next = slides[(idx + 1) % slides.length];

  // Keys: Space pause / play, ← → previous / next, 1–9 a slide, Esc leave.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      unlockSound();
      if (e.key === 'Escape') onExit();
      else if (e.key === ' ' || e.key === 'k') { e.preventDefault(); setHeld((h) => !h); }
      else if (e.key === 'ArrowRight') goTo(idx + 1);
      else if (e.key === 'ArrowLeft') goTo(idx - 1);
      else if (/^[1-9]$/.test(e.key) && Number(e.key) <= slides.length) goTo(Number(e.key) - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onExit, goTo, idx, slides.length]);
  // The controls show while the mouse moves, and hide after 3 s (so does the pointer).
  const wake = useCallback(() => {
    setDock(true);
    window.clearTimeout(dockTimer.current);
    dockTimer.current = window.setTimeout(() => setDock(false), DOCK_MS);
  }, []);
  useEffect(() => { wake(); return () => window.clearTimeout(dockTimer.current); }, [wake]);

  /** How long a lead has waited, to the second: from the exact start the server sends. */
  const waitMs = (l: TvData['waiting'][number]) => {
    if (l.clockStartsAt && new Date(l.clockStartsAt).getTime() > clock) return 0;
    const from = l.waitStartsAt || l.clockStartsAt || l.assignedAt || l.createdAt;
    return from ? Math.max(0, clock - new Date(from).getTime()) : (l.waitMin * 60_000) + Math.max(0, clock - fetchedAt);
  };
  const waitMinNow = (l: TvData['waiting'][number]) => Math.floor(waitMs(l) / 60_000);
  const t = data.totals;

  const quotes = settings.quotes?.length ? settings.quotes : TV_QUOTES;
  const day = Math.floor(clock / 86_400_000);
  const quote = settings.quotesOn !== false && quotes.length ? quotes[(day * 7 + turn) % quotes.length] : '';

  const header = (title: string, sub: string) => (
    <div className="tv-hdr">
      <div className="tv-brand" />
      <div style={{ minWidth: 0 }}><h1 className="tv-ellipsis">{title}</h1><div className="tv-sub tv-ellipsis">{sub}</div></div>
      <span className={`tv-live${connected ? '' : ' off'}`}><i />{connected ? 'LIVE' : 'every 30 s'}</span>
      <div className="tv-dots" role="tablist" aria-label={`Slide ${idx + 1} of ${slides.length}`}>
        {slides.map((s, i) => <button type="button" role="tab" aria-selected={i === idx} key={s.key} className={i === idx ? 'on' : ''} title={s.title} onClick={() => goTo(i)} />)}
      </div>
      <div className="tv-clock tv-tab">{tm(clock)}</div>
    </div>
  );
  const footer = (
    <div className="tv-foot-wrap">
      <div className="tv-progress"><i style={{ width: `${(elapsed / cur.secs) * 100}%` }} /></div>
      <div className="tv-foot">
        <span>{new Date(clock).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
        <span className="tv-quote tv-ellipsis">{quote ? `“${quote.replace(/^[“"]|[”"]$/g, '')}”` : ''}</span>
        <span className="tv-next">{held ? <b className="tv-held"><i className="fa-solid fa-pause" aria-hidden="true" /> Paused · press Space to go on</b>
          : shown.length ? 'Paused for the new leads' : <>Next: <b>{next.title}</b> in {Math.max(0, Math.ceil(cur.secs - elapsed))} s</>}</span>
      </div>
    </div>
  );

  // ---- hours shown: from the office opening (or the first lead) to now
  const nowHour = new Date(clock).getHours();
  const used = data.hourly.filter((r) => r.today).map((r) => r.hour);
  const openHour = data.window.open ? new Date(data.window.open).getHours() : 9;
  const fromHour = Math.min(openHour, nowHour, ...used.filter((h) => h <= nowHour));
  const span = Math.max(0, nowHour - Math.max(fromHour, nowHour - 11));
  const hours = Array.from({ length: span + 1 }, (_, i) => nowHour - span + i);
  const cum = (arr: number[]) => { let s = 0; return hours.map((h) => (s += arr[h] || 0)); };

  const sla = data.tv.sla;
  const slaTone = (pct: number | null) => (pct == null ? undefined : pct >= 80 ? 'good' : pct >= 50 ? 'warn' : 'bad') as 'good' | 'warn' | 'bad' | undefined;
  const slaCol = (pct: number | null) => (pct == null ? C.muted : pct >= 80 ? C.good : pct >= 50 ? C.warn : C.bad);

  const teamSlide = () => {
    const created = data.hourly.map((r) => r.today);
    const funnel = data.tv.funnel;
    const called = funnel.find((f) => f.key === 'called')?.n || 0;
    const conn = funnel.find((f) => f.key === 'connected')?.n || 0;
    const diff = t.created - t.createdPrev;
    return (
      <div className="tv-slide">
        {header('Admissions today', data.personal ? 'My leads · updates by itself' : 'Whole team · updates by itself')}
        <div className="tv-kpis">
          <Kpi label="New leads" value={t.created} sub={diff === 0 ? 'same as yesterday' : `${diff > 0 ? '▲' : '▼'} ${Math.abs(diff)} vs yesterday`} tone={diff >= 0 ? 'good' : undefined} spark={cum(created)} />
          <Kpi label="Called" value={called} sub={t.created ? `${Math.round((called / t.created) * 100)}% of new leads` : 'no leads yet'} tone="good" spark={cum(data.tv.hourlyCalled)} />
          <Kpi label="Connected" value={conn} sub={called ? `${Math.round((conn / called) * 100)}% of called` : '—'} />
          <Kpi label="Not called yet" value={t.waitingAll} sub={t.overdue ? `${t.overdue} waiting ${data.thresholds.red}+ min` : 'none overdue'} tone={t.overdue ? 'bad' : undefined} />
          <Kpi label={`Called within ${sla.minutes} min`} value={sla.pct == null ? '—' : `${sla.pct}%`} sub={sla.total ? `${sla.met} of ${sla.total}${t.avgFirstCallMin != null ? ` · avg ${mins(t.avgFirstCallMin)}` : ''}` : 'no first calls yet'} tone={slaTone(sla.pct)} />
          <Kpi label="Follow-ups missed" value={data.tv.missedFollowUps} sub="due today, not done" tone={data.tv.missedFollowUps ? 'bad' : 'good'} />
        </div>
        <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: 20 }}>
          <div className="tv-card">
            <div style={{ display: 'flex', alignItems: 'center' }}><h2>Leads coming in vs called, by hour</h2>
              <div className="tv-legend" style={{ marginLeft: 'auto' }}><span><i style={{ background: C.ctx }} />Came in</span><span><i style={{ background: C.teal }} />First called</span></div></div>
            <HourBars hours={hours} a={hours.map((h) => created[h] || 0)} b={hours.map((h) => data.tv.hourlyCalled[h] || 0)} nowHour={nowHour} />
          </div>
          <div className="tv-card"><h2>Today’s funnel <small>today’s new leads → joined</small></h2><Funnel steps={funnel} /></div>
        </div>
        {footer}
      </div>
    );
  };

  const nowSlide = () => {
    const list = data.counsellors;
    const counts = (Object.keys(STATUS) as Status[]).map((s) => [s, list.filter((c) => people[c.id]?.status === s).length] as const).filter(([, n]) => n);
    const cols = list.length <= 4 ? 2 : list.length <= 6 ? 3 : 4;
    const rows = Math.max(1, Math.ceil(Math.min(list.length, 12) / cols));
    const compact = rows > 2;
    return (
      <div className="tv-slide">
        {header('Right now', 'What every counsellor is doing at this moment')}
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          {counts.map(([s, n]) => (
            <span key={s} className={`tv-pill st-${s}`} style={{ color: 'var(--st)', background: '#fff', border: '2px solid var(--st-bg)', fontSize: 24, padding: '10px 22px' }}>
              <i className={`fa-solid ${STATUS[s].icon}`} aria-hidden="true" /> <span className="tv-tab" style={{ fontSize: 30 }}>{n}</span> {STATUS[s].label.toLowerCase()}
            </span>
          ))}
          <span style={{ marginLeft: 'auto', fontSize: 20, color: C.muted }}>
            {settings.callTargetOn ? `Line on the bar = daily call target (${settings.callTarget})` : `Idle = nothing done in the app for ${settings.idleMin} min`}
          </span>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`, gap: compact ? 14 : 20 }}>
          {list.slice(0, 12).map((c) => {
            const p = people[c.id]; if (!p) return null;
            const st = p.status;
            const big = st === 'call' && p.now ? `On call with ${p.now.lead}`
              : st === 'follow' && p.now ? `${p.now.type === 'email' ? 'Emailing' : 'WhatsApp to'} ${p.now.lead}`
                : st === 'idle' ? `No activity for ${mins(p.quietMin ?? 0)}`
                  : st === 'off' ? (p.inToday ? 'Offline now' : 'Not in today') : 'Free — ready for the next lead';
            const small = st === 'call' && p.now ? [p.now.course, p.now.priority && p.now.priority[0].toUpperCase() + p.now.priority.slice(1), dur(clock - new Date(p.now.at).getTime())].filter(Boolean).join(' · ')
              : st === 'idle' ? `${c.waiting ? `${c.waiting} new lead${c.waiting > 1 ? 's' : ''} waiting · ` : ''}${p.since ? `last action ${tm(p.since)}` : 'nothing done in the app yet today'}`
                : p.now ? `Last: ${ACT[p.now.type] || p.now.type} ${p.now.lead} · ${tm(p.now.at)}` : 'No calls or notes yet today';
            const pct = settings.callTargetOn ? Math.min(100, (c.calls / Math.max(1, settings.callTarget)) * 100) : 0;
            return (
              <div key={c.id} className={`tv-card st-${st}`} style={{ gap: compact ? 6 : cols > 2 ? 8 : 10, padding: compact ? '12px 18px' : cols > 2 ? '14px 22px' : '18px 24px', borderLeft: '10px solid var(--st)', opacity: st === 'off' ? 0.6 : 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <Avatar name={c.name} color={avColor.get(c.id) || C.teal} size={compact ? 44 : 58} />
                  <div className="tv-ellipsis" style={{ flex: 1, fontSize: compact ? 28 : 36, fontWeight: 800 }}>{first(c.name)}</div>
                  <span className="tv-pill" style={{ color: 'var(--st)', background: 'var(--st-bg)', fontSize: compact ? 18 : 24 }}>
                    <i className={`fa-solid ${STATUS[st].icon}`} aria-hidden="true" /> {st === 'idle' ? `IDLE ${mins(p.quietMin ?? 0).toUpperCase()}` : STATUS[st].label.toUpperCase()}
                  </span>
                </div>
                <div style={{ background: 'var(--st-bg)', borderRadius: 14, padding: compact ? '6px 14px' : '10px 18px' }}>
                  <div className="tv-ellipsis" style={{ fontSize: compact ? 22 : 30, fontWeight: 800, color: st === 'idle' ? C.bad : C.ink }}>{big}</div>
                  <div className="tv-ellipsis" style={{ fontSize: compact ? 17 : 21, color: C.muted, marginTop: 2 }}>{small}</div>
                </div>
                {!compact && <div className="tv-ellipsis" style={{ fontSize: 20, color: C.muted }}>
                  {st === 'call' || st === 'follow' ? (p.before ? `Before: ${ACT[p.before.type] || p.before.type} ${p.before.lead}, ${tm(p.before.at)}` : 'First action today')
                    : p.nextFollowUpAt ? `Next follow-up ${tm(p.nextFollowUpAt)} · ${p.followUpsLeft} still due today` : p.followUpsLeft ? `${p.followUpsLeft} follow-ups still due today` : 'No more follow-ups due today'}
                </div>}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: compact ? 17 : 20 }}>
                  <span style={{ width: compact ? 110 : 150, color: C.muted }}>Calls today</span>
                  {settings.callTargetOn ? (
                    <>
                      <div className="tv-track" style={{ height: compact ? 12 : 18 }}><i style={{ width: `${pct}%`, background: st === 'idle' ? C.warn : C.teal }} /><span className="tv-mark" style={{ left: '100%' }} /></div>
                      <b className="tv-tab" style={{ fontSize: compact ? 22 : 26, width: 80, textAlign: 'right' }}>{c.calls}/{settings.callTarget}</b>
                    </>
                  ) : <b className="tv-tab" style={{ fontSize: compact ? 24 : 30, marginLeft: 'auto' }}>{c.calls}</b>}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginTop: 'auto' }}>
                  {([['Connected', c.connected, C.ink], ['Waiting', c.waiting, c.waiting ? C.warn : C.ink], ['Missed', p.missed.total, p.missed.total ? C.bad : C.ink]] as const).map(([l, v, col]) => (
                    <div key={l} style={{ background: C.bg, borderRadius: 12, padding: compact ? '2px 12px' : '6px 14px', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: compact ? 16 : 19, color: C.muted }}>{l}</span><b className="tv-tab" style={{ fontSize: compact ? 26 : 34, color: col }}>{v}</b>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          {!list.length && <p className="tv-empty">No counsellors set up yet.</p>}
        </div>
        {footer}
      </div>
    );
  };

  const SLA_COLS = 'minmax(0, 1.5fr) minmax(0, 1fr) 130px 130px 140px 190px';
  const boardSlide = () => {
    const rows = [...inToday].slice(0, 8);
    const maxCalls = Math.max(4, ...rows.map((c) => c.calls));
    const off = data.counsellors.length - inToday.length;
    const more = inToday.length - rows.length;
    const target = data.thresholds.amber;
    const sum = (k: 'calls' | 'connected') => rows.reduce((a, c) => a + c[k], 0);
    const calls = sum('calls'); const conn = sum('connected');
    const missed = rows.reduce((a, c) => a + (people[c.id]?.missed.total || 0), 0);
    const speedTone = (m: number | null | undefined) => (m == null ? '' : m > 10 ? 'bad' : m > target ? 'warn' : 'good');
    // Rows share the card's height, so 3 or 8 counsellors always fit; the type shrinks with more rows.
    const dense = rows.length > 6;
    return (
      <div className="tv-slide">
        {header('Counsellor scoreboard', `Today so far · sorted by calls${off > 0 ? ` · ${off} not in today` : ''}`)}
        <div className="tv-sb-strip">
          <div className="tv-sb-stat"><span>Team calls</span><b className="tv-tab">{calls}</b></div>
          <div className="tv-sb-stat"><span>Connected</span><b className="tv-tab">{conn}</b><small>{calls ? `${Math.round((conn / calls) * 100)}% of calls` : '—'}</small></div>
          <div className={`tv-sb-stat ${speedTone(t.avgFirstCallMin)}`}><span>First call, team average</span><b className="tv-tab">{t.avgFirstCallMin == null ? '—' : short(t.avgFirstCallMin)}</b><small>target {target} min</small></div>
          <div className={`tv-sb-stat ${slaTone(sla.pct) || ''}`}><span>Called within {sla.minutes} min</span><b className="tv-tab">{sla.pct == null ? '—' : `${sla.pct}%`}</b><small>{sla.total ? `${sla.met} of ${sla.total} new leads` : 'no first calls yet'}</small></div>
          <div className={`tv-sb-stat ${missed ? 'bad' : 'good'}`}><span>Missed</span><b className="tv-tab">{missed}</b></div>
        </div>
        <div className={`tv-card tv-sb${dense ? ' dense' : ''}`}>
          <div className="tv-sb-row tv-sb-head">
            <span /><span>Counsellor</span><span>Calls made</span><span className="r">Connected</span><span className="r">First call</span><span>Within {sla.minutes} min</span><span className="r">Missed</span>
          </div>
          {rows.length ? (
            <div className="tv-sb-body" style={{ gridTemplateRows: `repeat(${Math.max(rows.length, 5)}, minmax(0, 1fr))` }}>
              {rows.map((c, i) => {
                const p = people[c.id]; const sp = p?.avgFirstCallMin; const s = p?.sla;
                const rate = c.calls ? Math.round((c.connected / c.calls) * 100) : null;
                return (
                  <div key={c.id} className={`tv-sb-row${i === 0 && c.calls > 0 ? ' lead' : ''}`}>
                    <span className="tv-sb-rank tv-tab">{i + 1}</span>
                    <div className="tv-sb-who"><Avatar name={c.name} color={avColor.get(c.id) || C.teal} size={dense ? 50 : 62} /><span className="tv-ellipsis" title={c.name || ''}>{nameShort(c.name)}</span></div>
                    <div className="tv-sb-calls"><div className="tv-track"><i style={{ width: `${(c.calls / maxCalls) * 100}%`, background: C.teal }} /></div><b className="tv-tab">{c.calls}</b></div>
                    <div className="r"><b className="tv-tab">{c.connected}</b><small>{rate == null ? '' : `${rate}%`}</small></div>
                    <div className="r"><span className={`tv-sb-chip ${speedTone(sp)}`}>{sp == null ? '—' : short(sp)}</span></div>
                    <div className="tv-sb-sla">
                      {s?.total ? <><b className="tv-tab" style={{ color: slaCol(s.pct ?? null) }}>{s.pct == null ? '—' : `${s.pct}%`}</b><small>{s.met} of {s.total}</small>
                        <div className="tv-sb-mini"><i style={{ width: `${s.pct || 0}%`, background: slaCol(s.pct ?? null) }} /></div></> : <small className="tv-sb-none">no new leads yet</small>}
                    </div>
                    <div className="r"><span className={`tv-sb-miss tv-tab ${p?.missed.total ? 'bad' : 'good'}`}>{p?.missed.total ? p.missed.total : <><i className="fa-solid fa-check" aria-hidden="true" /> 0</>}</span></div>
                  </div>
                );
              })}
            </div>
          ) : <p className="tv-empty">Nobody has started yet today.</p>}
          <div className="tv-sb-note">
            <span><i className="dot good" />First call within {target} min</span><span><i className="dot warn" />up to 10 min</span><span><i className="dot bad" />over 10 min</span>
            <span className="tv-sb-note-r">Connected % = connected ÷ calls made{more > 0 ? ` · ${more} more not shown` : ''}</span>
          </div>
        </div>
        {footer}
      </div>
    );
  };

  const waitingSlide = () => {
    const per = 7; const pages = Math.max(1, Math.ceil(data.waiting.length / per));
    const page = Math.min(pages - 1, Math.floor((elapsed / cur.secs) * pages));
    const rows = data.waiting.slice(page * per, page * per + per);
    const red = data.thresholds.red; const amber = data.thresholds.amber; const scaleMax = red * 2;
    const maxSrc = Math.max(1, ...data.sources.map((s) => s.leads));
    const bySource = new Map<string, number>(); data.sources.forEach((s) => bySource.set(src(s.source), (bySource.get(src(s.source)) || 0) + s.leads));
    const srcRows = Array.from(bySource.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const maxS = Math.max(maxSrc, ...srcRows.map((r) => r[1]));
    return (
      <div className="tv-slide">
        {header('Waiting to be called', `Hot first, then the longest wait · red = ${red} min or more`)}
        <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '1.45fr 1fr', gap: 20 }}>
          <div className="tv-card">
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 16 }}><h2>{data.waiting.length} lead{data.waiting.length === 1 ? '' : 's'} waiting</h2>
              {t.overdue > 0 && <span style={{ fontSize: 22, color: C.bad, fontWeight: 700 }}>{t.overdue} waiting {red}+ min</span>}
              <span style={{ marginLeft: 'auto', fontSize: 19, color: C.muted }}>Lines at {amber} and {red} min</span></div>
            {rows.map((l) => {
              const m = waitMinNow(l); const later = !!(l.clockStartsAt && new Date(l.clockStartsAt).getTime() > clock);
              const col = later ? C.muted : m >= red ? C.bad : m >= amber ? C.warn : C.teal;
              return (
                <div key={l.id} style={{ display: 'grid', gridTemplateColumns: '330px 1fr 150px 170px', gap: 20, alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${C.line}` }}>
                  <div style={{ minWidth: 0 }}><div className="tv-ellipsis" style={{ fontSize: 28, fontWeight: 800 }}>{l.name} {l.priority === 'hot' && <span className="tv-pill" style={{ fontSize: 16, padding: '3px 10px', color: C.bad, background: '#FBE7E7', verticalAlign: 4 }}>HOT</span>}</div>
                    <div className="tv-ellipsis" style={{ fontSize: 19, color: C.muted }}>{[l.course, src(l.source)].filter(Boolean).join(' · ')}</div></div>
                  <div className="tv-track" style={{ height: 30 }}><i style={{ width: `${Math.min(100, (m / scaleMax) * 100)}%`, background: col }} />
                    <span className="tv-mark" style={{ left: `${(amber / scaleMax) * 100}%`, width: 2, background: C.muted }} /><span className="tv-mark" style={{ left: '50%', width: 2, background: C.muted }} /></div>
                  <b className="tv-tab" style={{ fontSize: later ? 24 : 34, textAlign: 'right', color: col }}>{later ? `from ${tm(l.clockStartsAt)}` : mins(m)}</b>
                  <span className="tv-ellipsis" style={{ fontSize: 24, fontWeight: 700 }}>{l.owner ? `→ ${first(l.owner)}` : <span style={{ color: C.bad }}>unassigned</span>}</span>
                </div>
              );
            })}
            {!rows.length && <p className="tv-empty"><i className="fa-solid fa-circle-check" style={{ color: C.good }} aria-hidden="true" /> Everyone has been called.</p>}
            {pages > 1 && <div style={{ fontSize: 20, color: C.muted, marginTop: 'auto' }}>Page {page + 1} of {pages} · turns by itself</div>}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minHeight: 0 }}>
            <div className="tv-card" style={{ flex: 1 }}><h2>Just arrived</h2>
              {data.feed.slice(0, 5).map((f) => (
                <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '6px 0', borderBottom: `1px solid ${C.line}` }}>
                  <b className="tv-tab" style={{ fontSize: 22, color: C.muted, width: 92 }}>{tm(f.createdAt)}</b>
                  <div style={{ flex: 1, minWidth: 0 }}><div className="tv-ellipsis" style={{ fontSize: 25, fontWeight: 800 }}>{f.name}</div>
                    <div className="tv-ellipsis" style={{ fontSize: 18, color: C.muted }}>{[f.course, src(f.source), f.owner ? first(f.owner) : 'unassigned'].filter(Boolean).join(' · ')}</div></div>
                  <span className="tv-pill" style={{ fontSize: 18, color: f.calledAt ? C.good : C.warn, background: f.calledAt ? '#E5F5EA' : '#FDF1DE' }}>{f.calledAt ? '✓ called' : 'not called'}</span>
                </div>
              ))}
              {!data.feed.length && <p className="tv-empty">No leads yet today.</p>}
            </div>
            <div className="tv-card"><h2>Where today’s {t.created} came from</h2>
              {srcRows.map(([s, v]) => (
                <div key={s} style={{ display: 'grid', gridTemplateColumns: '170px 1fr 60px', gap: 12, alignItems: 'center', fontSize: 21 }}>
                  <span className="tv-ellipsis">{s}</span><div className="tv-track" style={{ height: 24 }}><i style={{ width: `${(v / maxS) * 100}%`, background: C.teal }} /></div><b className="tv-tab" style={{ textAlign: 'right', fontSize: 24 }}>{v}</b>
                </div>
              ))}
              {!srcRows.length && <p className="tv-empty" style={{ fontSize: 22 }}>No leads yet today.</p>}
            </div>
          </div>
        </div>
        {footer}
      </div>
    );
  };

  const slaSlide = () => {
    const team = data.counsellors.map((c) => ({ c, s: people[c.id]?.sla })).filter((x) => x.s && x.s.total)
      .sort((a, b) => (b.s!.pct ?? 0) - (a.s!.pct ?? 0) || b.s!.total - a.s!.total).slice(0, 8);
    const per = 9; const pages = Math.max(1, Math.ceil(sla.rows.length / per));
    const page = Math.min(pages - 1, Math.floor((elapsed / cur.secs) * pages));
    const rows = sla.rows.slice(page * per, page * per + per);
    const bad = sla.total - sla.met;
    const PILL = { met: ['Compliant', C.good, '#E5F5EA', 'fa-circle-check'], violated: ['Violated', C.bad, '#FBE7E7', 'fa-circle-xmark'], waiting: ['Waiting', C.warn, '#FDF1DE', 'fa-hourglass-half'] } as const;
    const ring = 2 * Math.PI * 120; const pct = sla.pct ?? 0;
    return (
      <div className="tv-slide">
        {header(`Called within ${sla.minutes} min`, `First call on today’s new leads · goal: every lead called within ${sla.minutes} minutes`)}
        <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '1fr 1.55fr', gap: 20 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minHeight: 0 }}>
            <div className="tv-card" style={{ flexDirection: 'row', alignItems: 'center', gap: 30 }}>
              <svg width={280} height={280} viewBox="0 0 280 280" role="img" aria-label={`SLA compliance ${sla.pct ?? 0}%`} style={{ flex: 'none' }}>
                <circle cx={140} cy={140} r={120} fill="none" stroke={C.line} strokeWidth={26} />
                {sla.total > 0 && <circle cx={140} cy={140} r={120} fill="none" stroke={slaCol(sla.pct)} strokeWidth={26} strokeLinecap="round" strokeDasharray={`${(pct / 100) * ring} ${ring}`} transform="rotate(-90 140 140)" />}
                <text x={140} y={156} textAnchor="middle" fontSize={68} fontWeight={800} fill={C.ink} className="tv-tab">{sla.pct == null ? '—' : `${sla.pct}%`}</text>
                <text x={140} y={196} textAnchor="middle" fontSize={20} fill={C.muted}>compliance</text>
              </svg>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.25 }}>{sla.total ? <>Out of {sla.total} lead{sla.total === 1 ? '' : 's'}, <span style={{ color: C.good }}>{sla.met}</span> {sla.met === 1 ? 'was' : 'were'} called within {sla.minutes} min</> : 'No first calls yet today'}</div>
                <div style={{ display: 'flex', gap: 14, marginTop: 18, flexWrap: 'wrap' }}>
                  <span className="tv-pill" style={{ fontSize: 22, color: C.good, background: '#E5F5EA' }}><i className="fa-solid fa-circle-check" aria-hidden="true" /> {sla.met} compliant</span>
                  <span className="tv-pill" style={{ fontSize: 22, color: bad ? C.bad : C.muted, background: bad ? '#FBE7E7' : C.bg }}><i className="fa-solid fa-circle-xmark" aria-hidden="true" /> {bad} violated</span>
                </div>
              </div>
            </div>
            <div className="tv-card" style={{ flex: 1 }}><h2>By counsellor <small>share of first calls within {sla.minutes} min</small></h2>
              {team.map(({ c, s }) => (
                <div key={c.id} style={{ display: 'grid', gridTemplateColumns: '200px 1fr 150px', gap: 14, alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}><Avatar name={c.name} color={avColor.get(c.id) || C.teal} size={40} /><span className="tv-ellipsis" style={{ fontSize: 24, fontWeight: 700 }}>{first(c.name)}</span></div>
                  <div className="tv-track" style={{ height: 26 }}><i style={{ width: `${Math.max(s!.pct ? 2 : 0, s!.pct ?? 0)}%`, background: slaCol(s!.pct) }} /><span className="tv-mark" style={{ left: '80%', width: 2, background: C.muted }} /></div>
                  <div style={{ textAlign: 'right' }}><b className="tv-tab" style={{ fontSize: 30, color: slaCol(s!.pct) }}>{s!.pct ?? 0}%</b><span style={{ fontSize: 18, color: C.muted, marginLeft: 8 }}>{s!.met}/{s!.total}</span></div>
                </div>
              ))}
              {!team.length && <p className="tv-empty" style={{ fontSize: 24 }}>Shows once leads are called.</p>}
              {team.length > 0 && <div style={{ fontSize: 18, color: C.muted, marginTop: 'auto' }}>Line at 80% · green 80%+, amber 50–79%, red below 50%</div>}
            </div>
          </div>
          <div className="tv-card">
            <div style={{ display: 'grid', gridTemplateColumns: SLA_COLS, gap: 18, fontSize: 21, fontWeight: 700, color: C.muted, paddingBottom: 10, borderBottom: `2px solid ${C.line}` }}>
              <span>Lead</span><span>Counsellor</span><span>Received</span><span>First call</span><span>Response</span><span>Status</span>
            </div>
            {rows.map((r) => {
              const [label, col, bg, icon] = PILL[r.status];
              return (
                <div key={r.id} style={{ display: 'grid', gridTemplateColumns: SLA_COLS, gap: 18, alignItems: 'center', padding: '9px 0', borderBottom: `1px solid ${C.line}`, fontSize: 24 }}>
                  <b className="tv-ellipsis" style={{ fontSize: 26 }}>{r.lead}</b>
                  <span className="tv-ellipsis">{first(r.owner)}</span>
                  <span className="tv-tab">{tm(r.receivedAt)}</span>
                  <span className="tv-tab" style={{ color: r.firstCallAt ? C.ink : C.muted }}>{r.firstCallAt ? tm(r.firstCallAt) : 'not yet'}</span>
                  <b className="tv-tab" style={{ color: col }}>{mins(r.responseMin)}</b>
                  <span className="tv-pill" style={{ fontSize: 19, color: col, background: bg, justifyContent: 'center' }}><i className={`fa-solid ${icon}`} aria-hidden="true" /> {label}</span>
                </div>
              );
            })}
            {!rows.length && <p className="tv-empty">No new leads called yet today.</p>}
            {pages > 1 && <div style={{ fontSize: 20, color: C.muted, marginTop: 'auto' }}>Page {page + 1} of {pages} · newest first · turns by itself</div>}
          </div>
        </div>
        {footer}
      </div>
    );
  };

  const personSlide = (id: string) => {
    const c = data.counsellors.find((x) => x.id === id); const p = people[id];
    if (!c || !p) return teamSlide();
    const st = p.status; const rank = inToday.findIndex((x) => x.id === id) + 1;
    const n = Math.max(1, inToday.length);
    const avgBy = hours.map((h) => inToday.reduce((a, x) => a + (people[x.id]?.callsByHour[h] || 0), 0) / n);
    const teamCalls = inToday.reduce((a, x) => a + x.calls, 0) / n;
    const teamConn = inToday.reduce((a, x) => a + x.connected, 0) / n;
    const speeds = inToday.map((x) => people[x.id]?.avgFirstCallMin).filter((v): v is number => v != null);
    const teamSpeed = speeds.length ? speeds.reduce((a, b) => a + b, 0) / speeds.length : 0;
    const mine = data.waiting.filter((l) => l.ownerId === id).slice(0, 3);
    const notCalled = data.waiting.filter((l) => l.ownerId === id).length;
    const statusText = st === 'call' && p.now ? `On call with ${p.now.lead} · ${dur(clock - new Date(p.now.at).getTime())}`
      : st === 'follow' && p.now ? `Following up ${p.now.lead}` : st === 'idle' ? (p.since ? `Last action ${tm(p.since)}${p.now ? ` · ${ACT[p.now.type] || p.now.type} ${p.now.lead}` : ''}` : 'Nothing done in the app yet today')
        : st === 'off' ? 'Not in the app right now' : p.now ? `Last: ${ACT[p.now.type] || p.now.type} ${p.now.lead} · ${tm(p.now.at)}` : 'Ready for the next lead';
    return (
      <div className="tv-slide">
        {header(`${first(c.name)}’s day`, `${rank ? `${rank}${['th', 'st', 'nd', 'rd'][rank % 10 > 3 || [11, 12, 13].includes(rank % 100) ? 0 : rank % 10]} of ${inToday.length} by calls · ` : ''}one slide for each counsellor in today`)}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
          <div className={`tv-card st-${st}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 22, borderLeft: '10px solid var(--st)' }}>
            <Avatar name={c.name} color={avColor.get(id) || C.teal} size={96} />
            <div style={{ flex: 1, minWidth: 0 }}><div className="tv-ellipsis" style={{ fontSize: 40, fontWeight: 800 }}>{c.name}</div>
              <div className="tv-ellipsis" style={{ fontSize: 22, color: C.muted }}>{statusText}</div></div>
            <span className="tv-pill" style={{ color: 'var(--st)', background: 'var(--st-bg)', fontSize: 26 }}><i className={`fa-solid ${STATUS[st].icon}`} aria-hidden="true" /> {st === 'idle' ? `IDLE ${mins(p.quietMin ?? 0).toUpperCase()}` : STATUS[st].label.toUpperCase()}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 14 }}>
            {([['Leads given', c.assigned, C.ink], ['Calls made', c.calls, C.ink], ['Not called', notCalled, notCalled ? C.warn : C.ink], [`In ${sla.minutes} min`, p.sla?.pct == null ? '—' : `${p.sla.pct}%`, slaCol(p.sla?.pct ?? null)], ['Missed', p.missed.total, p.missed.total ? C.bad : C.good]] as const).map(([l, v, col]) => (
              <div key={l} className="tv-card" style={{ gap: 0, justifyContent: 'center', padding: '18px 20px' }}><span className="tv-ellipsis" style={{ fontSize: 20, color: C.muted, fontWeight: 600 }}>{l}</span><b className="tv-tab" style={{ fontSize: 56, lineHeight: 1.1, color: col }}>{v}</b></div>
            ))}
          </div>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '1.05fr 1fr 1fr', gap: 20 }}>
          <div className="tv-card"><h2>Calls by hour</h2>
            <div className="tv-legend"><span><i style={{ background: C.teal }} />{first(c.name)}</span><span><i style={{ background: C.navy, height: 4, verticalAlign: 4 }} />Team average</span></div>
            <PersonHours hours={hours} me={hours.map((h) => p.callsByHour[h] || 0)} avg={avgBy} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 6 }}>
              <Bullet label="Calls made" v={c.calls} team={teamCalls} max={Math.max(c.calls, teamCalls, 1) * 1.3} worse={c.calls < teamCalls * 0.8} />
              <Bullet label="Connected" v={c.connected} team={teamConn} max={Math.max(c.connected, teamConn, 1) * 1.3} worse={c.connected < teamConn * 0.8} />
              {p.avgFirstCallMin != null && <Bullet label="First call avg" v={p.avgFirstCallMin} team={teamSpeed} max={Math.max(p.avgFirstCallMin, teamSpeed, 1) * 1.3} unit=" min" worse={p.avgFirstCallMin > Math.max(data.thresholds.amber, teamSpeed * 1.2)} />}
            </div>
          </div>
          <div className="tv-card" style={{ borderTop: `8px solid ${p.missed.total ? C.bad : C.good}` }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}><h2 style={{ color: p.missed.total ? C.bad : C.good }}>Missed today</h2><b className="tv-tab" style={{ fontSize: 56, color: p.missed.total ? C.bad : C.good, marginLeft: 'auto' }}>{p.missed.total}</b></div>
            {p.missedItems.map((m) => (
              <div key={m.kind} style={{ display: 'flex', gap: 16, alignItems: 'center', background: '#FBE7E7', borderRadius: 14, padding: '16px 18px' }}>
                <b className="tv-tab" style={{ fontSize: 44, color: C.bad, minWidth: 36 }}>{m.n}</b>
                <div style={{ minWidth: 0 }}><div style={{ fontSize: 24, fontWeight: 800 }}>{m.label}</div><div className="tv-ellipsis" style={{ fontSize: 19, color: C.muted }}>{m.detail}</div></div>
              </div>
            ))}
            {!p.missedItems.length && <p className="tv-empty" style={{ color: C.good }}><i className="fa-solid fa-circle-check" aria-hidden="true" /> Nothing missed today</p>}
          </div>
          <div className="tv-card" style={{ borderTop: `8px solid ${mine.length ? C.warn : C.good}` }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}><h2 style={{ color: mine.length ? C.warn : C.good }}>Call these now</h2><b className="tv-tab" style={{ fontSize: 56, color: mine.length ? C.warn : C.good, marginLeft: 'auto' }}>{notCalled}</b></div>
            {mine.map((l) => {
              const m = waitMinNow(l); const col = m >= data.thresholds.red ? C.bad : m >= data.thresholds.amber ? C.warn : C.teal;
              return (
                <div key={l.id} style={{ display: 'flex', gap: 16, alignItems: 'center', border: `2px solid ${col}`, borderRadius: 14, padding: '14px 18px' }}>
                  <b className="tv-tab" style={{ fontSize: 34, color: col, minWidth: 120 }}>{mins(m)}</b>
                  <div style={{ minWidth: 0 }}><div className="tv-ellipsis" style={{ fontSize: 26, fontWeight: 800 }}>{l.name}</div><div className="tv-ellipsis" style={{ fontSize: 18, color: C.muted }}>{[l.priority[0].toUpperCase() + l.priority.slice(1), l.course, src(l.source)].filter(Boolean).join(' · ')}</div></div>
                </div>
              );
            })}
            {!mine.length && <p className="tv-empty" style={{ color: C.good }}><i className="fa-solid fa-circle-check" aria-hidden="true" /> No one waiting</p>}
            <div style={{ marginTop: 'auto', background: C.bg, borderRadius: 14, padding: '14px 18px', fontSize: 21 }}>
              Follow-ups still due today <b style={{ fontSize: 28 }}>{p.followUpsLeft}</b>{p.nextFollowUpAt && <> · next at <b>{tm(p.nextFollowUpAt)}</b></>}
            </div>
          </div>
        </div>
        {footer}
      </div>
    );
  };

  const body = cur.key === 'team' ? teamSlide() : cur.key === 'now' ? nowSlide() : cur.key === 'board' ? boardSlide() : cur.key === 'sla' ? slaSlide() : cur.key === 'waiting' ? waitingSlide() : personSlide(cur.key.slice(2));
  const ox = Math.max(0, (window.innerWidth - W * scale) / 2); const oy = Math.max(0, (window.innerHeight - H * scale) / 2);

  // ---- the popup: every new lead not called yet, grouped by counsellor
  const cards = shown.slice(0, POP_MAX);
  const more = shown.length - cards.length;
  const size: 'one' | 'four' | 'eight' = cards.length <= 1 ? 'one' : cards.length <= 4 ? 'four' : 'eight';
  const byOwner = Array.from(shown.reduce((m, p) => m.set(p.ownerId, { name: p.owner, n: (m.get(p.ownerId)?.n || 0) + 1 }), new Map<string, { name: string; n: number }>()).entries());
  const popCard = (p: Popup) => {
    const l = data.waiting.find((x) => x.id === p.id);
    const ms = l ? waitMs(l) : 0; const late = ms >= data.thresholds.amber * 60_000;
    const owner = data.counsellors.find((c) => c.id === p.ownerId);
    const bar = <div className="tv-track" style={{ height: size === 'eight' ? 8 : 10, marginTop: 8, flex: 'none', width: '100%' }}><i style={{ width: `${Math.min(100, (ms / (data.thresholds.amber * 60_000)) * 100)}%`, background: late ? C.bad : C.teal }} /></div>;
    if (size === 'one') {
      return (
        <div className="tv-pop-body" key={p.id}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 20 }}>
            <div style={{ minWidth: 0, flex: 1 }}><div className="tv-pop-name tv-ellipsis">{p.name}</div>
              <div className="tv-ellipsis" style={{ fontSize: 30, color: C.muted, marginTop: 14 }}>{[p.course, src(p.source), p.campaign].filter(Boolean).join(' · ')}</div></div>
            {p.priority === 'hot' && <span className="tv-pill" style={{ color: C.bad, background: '#FBE7E7', fontSize: 26 }}><i className="fa-solid fa-fire" aria-hidden="true" /> HOT</span>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 22 }}>
            <div style={{ background: '#E5F5EA', borderRadius: 22, padding: '22px 28px', display: 'flex', alignItems: 'center', gap: 22, minWidth: 0 }}>
              <Avatar name={owner?.name || p.owner} color={avColor.get(p.ownerId) || C.teal} size={96} />
              <div style={{ minWidth: 0 }}><div style={{ fontSize: 24, fontWeight: 700, color: C.good }}>CALL NOW</div><div className="tv-ellipsis" style={{ fontSize: 64, fontWeight: 800, lineHeight: 1.15 }}>{first(p.owner)}</div></div>
            </div>
            <div style={{ background: C.bg, borderRadius: 22, padding: '22px 28px' }}>
              <div style={{ fontSize: 24, fontWeight: 700, color: C.muted }}>WAITING</div>
              <div className="tv-tab" style={{ fontSize: 80, fontWeight: 800, lineHeight: 1.05, color: late ? C.bad : C.ink }}>{dur(ms)}</div>
              {bar}
              <div style={{ fontSize: 18, color: C.muted, marginTop: 6 }}>turns red at {data.thresholds.amber}:00</div>
            </div>
          </div>
          <div style={{ fontSize: 22, color: C.muted }}>Closes by itself as soon as {first(p.owner)} calls</div>
        </div>
      );
    }
    const big = size === 'four';
    return (
      <div key={p.id} className={`tv-pop-card${late ? ' late' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <div className="tv-ellipsis" style={{ flex: 1, fontSize: big ? 48 : 34, fontWeight: 800, lineHeight: 1.15 }}>{p.name}</div>
          {p.priority === 'hot' && <span className="tv-pill" style={{ color: C.bad, background: '#FBE7E7', fontSize: big ? 22 : 17, padding: big ? undefined : '4px 10px' }}><i className="fa-solid fa-fire" aria-hidden="true" /> HOT</span>}
        </div>
        <div className="tv-ellipsis" style={{ fontSize: big ? 24 : 19, color: C.muted }}>{[p.course, src(p.source)].filter(Boolean).join(' · ') || '—'}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: big ? 16 : 12, marginTop: 'auto', minWidth: 0 }}>
          <Avatar name={owner?.name || p.owner} color={avColor.get(p.ownerId) || C.teal} size={big ? 64 : 46} />
          <div style={{ minWidth: 0, flex: 1 }}><div style={{ fontSize: big ? 18 : 15, fontWeight: 700, color: C.good }}>CALL NOW</div>
            <div className="tv-ellipsis" style={{ fontSize: big ? 38 : 28, fontWeight: 800, lineHeight: 1.15 }}>{first(p.owner)}</div></div>
          <div style={{ textAlign: 'right' }}><div style={{ fontSize: big ? 16 : 14, fontWeight: 700, color: C.muted }}>WAITING</div>
            <div className="tv-tab" style={{ fontSize: big ? 52 : 38, fontWeight: 800, lineHeight: 1.05, color: late ? C.bad : C.ink }}>{dur(ms)}</div></div>
        </div>
        {bar}
      </div>
    );
  };

  const soundHint = sound && settings.sound !== 'off' && !unlocked;
  const onBoardDouble = (e: React.MouseEvent) => { if (!(e.target as HTMLElement).closest('.tv-dock, .tv-dots')) onExit(); };

  return ReactDOM.createPortal(
    <div className={`tv-overlay${dock ? '' : ' tv-calm'}`} role="region" aria-label="Live dashboard, TV mode"
      onMouseMove={wake} onPointerDown={() => { unlockSound(); wake(); }} onDoubleClick={onBoardDouble}>
      <div className="tv-board" style={{ transform: `translate(${ox}px, ${oy}px) scale(${scale})` }}>
        {body}
        {cards.length > 0 && (
          <div className="tv-pop-dim" role="alertdialog" aria-live="assertive" aria-label={`${shown.length} new lead${shown.length === 1 ? '' : 's'} assigned`}>
            <div className={`tv-pop tv-pop-${size}`}>
              <div className="tv-pop-top"><span className="dot" />{shown.length === 1 ? 'NEW LEAD ASSIGNED' : `${shown.length} NEW LEADS ASSIGNED`}
                {shown.length > 1 && <span className="tv-pop-who">{byOwner.map(([id, o]) => `${first(o.name)} ${o.n}`).join(' · ')}</span>}
              </div>
              {size === 'one' ? popCard(cards[0]) : (
                <div className="tv-pop-grid">{cards.map(popCard)}</div>
              )}
              {size !== 'one' && (
                <div className="tv-pop-note">
                  <span>Each card closes by itself as soon as that lead is called</span>
                  {more > 0 && <b>+{more} more new lead{more === 1 ? '' : 's'}</b>}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      {soundHint && <div className="tv-sound-hint"><i className="fa-solid fa-volume-high" aria-hidden="true" /> Click once to turn on sound</div>}
      <div className={`tv-dock${dock ? ' on' : ''}`} role="toolbar" aria-label="TV controls" onDoubleClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => goTo(idx - 1)} title="Previous slide (←)" aria-label="Previous slide"><i className="fa-solid fa-chevron-left" aria-hidden="true" /></button>
        <button type="button" onClick={() => setHeld((h) => !h)} title={held ? 'Play (Space)' : 'Pause (Space)'} aria-label={held ? 'Play' : 'Pause'} aria-pressed={held}>
          <i className={`fa-solid ${held ? 'fa-play' : 'fa-pause'}`} aria-hidden="true" /></button>
        <button type="button" onClick={() => goTo(idx + 1)} title="Next slide (→)" aria-label="Next slide"><i className="fa-solid fa-chevron-right" aria-hidden="true" /></button>
        <span className="tv-dock-pos tv-tab">{idx + 1}/{slides.length}</span>
        <button type="button" className="exit" onClick={onExit} title="Exit TV mode (Esc or double-click)"><i className="fa-solid fa-compress" aria-hidden="true" /> Exit</button>
      </div>
    </div>,
    document.body,
  );
};

export default TvMode;
