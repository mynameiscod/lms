import React, { useMemo, useState } from 'react';
import { fmtDay, scoreColor } from '../WeeklyReports/PeriodReportView';
import './StudentFullReport.css';

/**
 * The student profile's full report (2026-12-17): one date range for the whole profile, and per lab
 * a day-by-day calendar (done / missed / not set) with every attempt in the range.
 * All counts come from the weekly report's calculation (the `fullReport` prop), so the profile,
 * Weekly Reports and the custom report always agree.
 */

const pad = (n: number) => String(n).padStart(2, '0');
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const monday = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };
const monthStart = () => { const d = new Date(); d.setDate(1); return iso(d); };
const monthsAgo = (n: number) => { const d = new Date(); d.setMonth(d.getMonth() - n); d.setDate(d.getDate() + 1); return iso(d); };

export interface Range { from: string; to: string }

/* ─────────────────────────── Date range bar ─────────────────────────── */

export const RangeBar: React.FC<{ range: Range; defaultFrom: string; onChange: (r: Range) => void; busy?: boolean }> = ({ range, defaultFrom, onChange, busy }) => {
  const presets = [
    { key: 'join', label: 'Since joining', from: defaultFrom },
    { key: 'week', label: 'This week', from: monday() },
    { key: 'month', label: 'This month', from: monthStart() },
    { key: '30d', label: 'Last 30 days', from: daysAgo(29) },
    { key: '3m', label: 'Last 3 months', from: monthsAgo(3) },
  ];
  const t = today();
  const active = range.to === t ? presets.find((p) => p.from === range.from)?.key : undefined;
  const minFrom = useMemo(() => { const d = new Date(`${range.to}T00:00:00`); d.setDate(d.getDate() - 365); return iso(d); }, [range.to]);
  return (
    <div className="sfr-range" role="group" aria-label="Dates for this report">
      <div className="sfr-range-chips">
        {presets.map((p) => (
          <button key={p.key} type="button" className={`sfr-chip ${active === p.key ? 'on' : ''}`} aria-pressed={active === p.key}
            onClick={() => onChange({ from: p.from, to: t })}>{p.label}</button>
        ))}
      </div>
      <div className="sfr-range-dates">
        <label><span>From</span><input type="date" value={range.from} min={minFrom} max={range.to}
          onChange={(e) => e.target.value && onChange({ ...range, from: e.target.value })} /></label>
        <label><span>To</span><input type="date" value={range.to} min={range.from} max={t}
          onChange={(e) => e.target.value && onChange({ ...range, to: e.target.value })} /></label>
        {busy && <span className="sfr-busy" role="status">Updating…</span>}
      </div>
    </div>
  );
};

/* ─────────────────────────── Small pieces ─────────────────────────── */

export const Stat: React.FC<{ value: React.ReactNode; label: string; tone?: 'good' | 'bad' | 'warn' | '' }> = ({ value, label, tone = '' }) => (
  <div className={`sfr-stat ${tone}`}><b>{value}</b><span>{label}</span></div>
);

const pctOf = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

/* ─────────────────────────── Day calendar ─────────────────────────── */

interface Day { date: string; expected: boolean; done: boolean }
type DayState = 'done' | 'missed' | 'extra' | 'none';
const dayState = (d: Day): DayState => (d.expected ? (d.done ? 'done' : 'missed') : d.done ? 'extra' : 'none');
const LAB_WORDS: Record<DayState, string> = { done: 'Done', missed: 'Missed', extra: 'Done on a day not set', none: 'Not set' };
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const DayCalendar: React.FC<{
  days: Day[]; scores?: { date: string; score: number }[];
  selected: string; onSelect: (date: string) => void; noun: string;
  words?: Partial<Record<DayState, string>>;
}> = ({ days, scores = [], selected, onSelect, noun, words }) => {
  const W = { ...LAB_WORDS, ...words };
  const scoreOn = useMemo(() => {
    const m = new Map<string, number[]>();
    for (const s of scores) m.set(s.date, [...(m.get(s.date) || []), s.score]);
    return (d: string) => { const xs = m.get(d); return xs ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null; };
  }, [scores]);
  const months = useMemo(() => {
    const out: { key: string; label: string; cells: (Day | null)[] }[] = [];
    for (const d of days) {
      const key = d.date.slice(0, 7);
      let m = out[out.length - 1];
      if (!m || m.key !== key) {
        const first = new Date(`${d.date}T00:00:00`);
        m = { key, label: first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }), cells: [] };
        const lead = (first.getDay() + 6) % 7;
        for (let i = 0; i < lead; i++) m.cells.push(null);
        out.push(m);
      }
      m.cells.push(d);
    }
    return out.reverse(); // newest month first
  }, [days]);
  if (!days.length) return null;
  return (
    <div className="sfr-cal">
      <div className="sfr-cal-legend" aria-hidden>
        {(['done', 'missed', 'extra', 'none'] as DayState[]).filter((k) => W[k]).map((k) => <span key={k}><i className={k} />{W[k]}</span>)}
      </div>
      <div className="sfr-cal-months">
        {months.map((m) => (
          <div key={m.key} className="sfr-cal-month">
            <div className="sfr-cal-title">{m.label}</div>
            <div className="sfr-cal-grid">
              {WEEK.map((w) => <div key={w} className="sfr-cal-wd" aria-hidden>{w[0]}</div>)}
              {m.cells.map((c, i) => {
                if (!c) return <div key={`b${i}`} className="sfr-cal-blank" />;
                const st = dayState(c);
                const sc = scoreOn(c.date);
                const label = `${fmtDay(c.date)}: ${W[st] || LAB_WORDS[st]}${sc !== null ? `, score ${sc}` : ''}`;
                return (
                  <button key={c.date} type="button" className={`sfr-cal-day ${st} ${selected === c.date ? 'sel' : ''}`}
                    title={label} aria-label={label} aria-pressed={selected === c.date}
                    onClick={() => onSelect(selected === c.date ? '' : c.date)}>
                    <span className="n">{Number(c.date.slice(8))}</span>
                    {sc !== null && <span className="s">{sc}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="sfr-muted">Click a day to see that day's {noun}.</div>
    </div>
  );
};

const PAGE = 20;
const MoreButton: React.FC<{ shown: number; total: number; onMore: () => void }> = ({ shown, total, onMore }) => (
  shown < total ? <button type="button" className="spd-link-btn sfr-all-toggle" onClick={onMore}>Show {Math.min(PAGE, total - shown)} more ({total - shown} left)</button> : null
);
const cap = (x: string) => (x ? x[0].toUpperCase() + x.slice(1) : x);

/* ─────────────────────────── Lab summary ─────────────────────────── */

const SourceNote: React.FC<{ w: any }> = ({ w }) => (
  <div className="sfr-muted">{w.expectedDays
    ? (w.source === 'scheduled' ? 'Days set = days the batch had a challenge scheduled.' : 'Days set = Daily Practice Pass working days.')
    : w.activeDays ? 'Nothing was set in these dates; these are days practised on their own.' : 'Nothing was set and nothing was done in these dates.'}</div>
);

const LabStats: React.FC<{ w: any; extra?: React.ReactNode }> = ({ w, extra }) => {
  const comp = pctOf(w.doneDays, w.expectedDays);
  return (
    <div className="sfr-stats">
      <Stat value={w.expectedDays} label="Days set" />
      <Stat value={w.doneDays} label="Days done" tone={w.expectedDays ? 'good' : ''} />
      <Stat value={w.missedDays} label="Days missed" tone={w.missedDays ? 'bad' : ''} />
      <Stat value={w.expectedDays ? `${comp}%` : '–'} label="Completion" tone={!w.expectedDays ? '' : comp >= 80 ? 'good' : comp >= 50 ? 'warn' : 'bad'} />
      <Stat value={Math.max(0, w.activeDays - w.doneDays)} label="Extra days practised" />
      <Stat value={w.avgScore ?? '–'} label="Average score" />
      {extra}
    </div>
  );
};

/* ─────────────────────────── Thinking Lab ─────────────────────────── */

const fmtSecs = (s: number) => (!s ? '—' : s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`);

export const ThinkingPanel: React.FC<{ w: any | null; activity: any | null; loading: boolean }> = ({ w, activity, loading }) => {
  const [day, setDay] = useState('');
  const [open, setOpen] = useState('');
  const [limit, setLimit] = useState(PAGE);
  if (loading && !w) return <div className="sfr-loading">Loading…</div>;
  if (!w) return <p className="spd-empty">No Thinking Lab data for these dates.</p>;
  const all: any[] = activity?.recent || [];
  const rows = day ? all.filter((c) => c.date === day) : all;
  const life = activity?.summary;
  return (
    <div className="sfr-panel">
      <SourceNote w={w} />
      <LabStats w={w} extra={<Stat value={`${w.solved}/${w.attempted}`} label="Solved / done" />} />
      {w.attempted > 0 && <div className="sfr-muted">Easy {w.difficulty.easy} · Medium {w.difficulty.medium} · Hard {w.difficulty.hard} · hints used {w.hintsUsed}</div>}
      {(w.strength || w.weakness) && (
        <ul className="sfr-notes">
          {w.strength && <li><b>💪 Strength:</b> {w.strength}</li>}
          {w.weakness && <li><b>🎯 Work on:</b> {w.weakness}</li>}
        </ul>
      )}
      <DayCalendar days={w.days} scores={w.scores} selected={day} onSelect={setDay} noun="challenges" />

      <div className="sfr-list-head">
        <h4>{day ? `Challenges on ${fmtDay(day)}` : 'Every challenge in these dates'} <small>{rows.length}</small></h4>
        {day && <button type="button" className="sfr-link" onClick={() => setDay('')}>Show all days</button>}
      </div>
      {rows.length === 0 ? <p className="spd-empty">{day ? 'Nothing attempted that day.' : 'No challenges in these dates.'}</p> : (
        <div className="sfr-items">
          {rows.slice(0, limit).map((c) => (
            <div key={c.id} className={`sfr-item ${open === c.id ? 'open' : ''}`}>
              <button type="button" className="sfr-item-row" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? '' : c.id)}>
                <span className="sfr-item-date">{fmtDay(c.date)}</span>
                <span className="sfr-item-title">{c.title || 'Challenge'}{c.difficulty && <em>{cap(c.difficulty)}</em>}</span>
                <span className={`sfr-badge ${c.done ? (c.passed ? 'good' : 'ok') : 'muted'}`}>{c.passed ? 'Solved' : c.done ? 'Submitted' : c.status === 'assigned' ? 'Not started' : 'In progress'}</span>
                <span className="sfr-item-score" style={{ color: c.score !== null ? scoreColor(c.score) : undefined }}>{c.score !== null ? c.score : '–'}</span>
                <span className="sfr-chev" aria-hidden>{open === c.id ? '▴' : '▾'}</span>
              </button>
              {open === c.id && (
                <div className="sfr-item-body">
                  <div className="sfr-kv">
                    <span>Time spent <b>{fmtSecs(c.timeSpentSec)}</b></span>
                    <span>Hints <b>{c.hintsUsed}</b></span>
                    {c.language && c.code && <span>Language <b>{c.language}</b></span>}
                    {c.logicVerdict && <span>Logic check <b>{c.logicVerdict}</b></span>}
                  </div>
                  {c.approach && <><h5>Their approach</h5><p className="sfr-pre">{c.approach}</p></>}
                  {c.logicFeedback && <><h5>Logic feedback</h5><p>{c.logicFeedback}</p></>}
                  {c.code && <><h5>Their code</h5><pre className="sfr-code">{c.code}</pre></>}
                  {c.feedback && (
                    <>
                      <h5>AI feedback</h5>
                      {c.feedback.summary && <p>{c.feedback.summary}</p>}
                      {c.feedback.strengths?.length > 0 && <ul className="sfr-bul good">{c.feedback.strengths.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>}
                      {c.feedback.weaknesses?.length > 0 && <ul className="sfr-bul bad">{c.feedback.weaknesses.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>}
                    </>
                  )}
                  {!c.approach && !c.code && !c.feedback && <p className="sfr-muted">Nothing was written for this one.</p>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <MoreButton shown={Math.min(limit, rows.length)} total={rows.length} onMore={() => setLimit((n) => n + PAGE)} />
      {life && (
        <div className="sfr-life">All time: <b>{life.solvedTotal}</b> solved · <b>{life.xp}</b> XP · level <b>{life.level}</b> · streak <b>{life.currentStreak}</b> (best {life.longestStreak}) · <b>{life.badges}</b> badges</div>
      )}
    </div>
  );
};

/* ─────────────────────────── Communication Lab ─────────────────────────── */

export const CommunicationPanel: React.FC<{ w: any | null; activity: any | null; loading: boolean }> = ({ w, activity, loading }) => {
  const [day, setDay] = useState('');
  const [open, setOpen] = useState('');
  const [limit, setLimit] = useState(PAGE);
  if (loading && !w) return <div className="sfr-loading">Loading…</div>;
  if (!w) return <p className="spd-empty">No Communication Lab data for these dates.</p>;
  const all: any[] = activity?.recent || [];
  const rows = day ? all.filter((a) => String(a.date).slice(0, 10) === day) : all;
  const life = activity?.summary;
  return (
    <div className="sfr-panel">
      <SourceNote w={w} />
      <LabStats w={w} extra={<>
        <Stat value={w.recordings} label="Recordings" />
        {w.wordsPerMinute !== null && <Stat value={w.wordsPerMinute} label="Words / min" />}
        {w.fillersPerRecording !== null && <Stat value={w.fillersPerRecording} label="Fillers / recording" />}
      </>} />
      {w.skills?.length > 0 && (
        <div className="sfr-skills">
          {w.skills.map((s: any) => (
            <div key={s.label} className="sfr-skill">
              <span>{s.label}</span>
              <div className="sfr-bar" role="img" aria-label={`${s.label} ${s.score} out of 100`}><i style={{ width: `${Math.max(0, Math.min(100, s.score))}%`, background: scoreColor(s.score) }} /></div>
              <b>{s.score}</b>
            </div>
          ))}
        </div>
      )}
      {w.skillsChange?.length > 0 && (
        <div className="sfr-muted">First vs last recordings: {w.skillsChange.map((s: any) => `${s.label} ${s.from}→${s.to}`).join(' · ')}</div>
      )}
      {(w.strength || w.improve || w.focus) && (
        <ul className="sfr-notes">
          {w.strength && <li><b>💪 Strength:</b> {w.strength}</li>}
          {w.improve && <li><b>🎯 Work on:</b> {w.improve}</li>}
          {w.focus && <li><b>➡️ Latest focus:</b> {w.focus}</li>}
        </ul>
      )}
      <DayCalendar days={w.days} scores={w.scores} selected={day} onSelect={setDay} noun="recordings" />

      <div className="sfr-list-head">
        <h4>{day ? `Recordings on ${fmtDay(day)}` : 'Every recording in these dates'} <small>{rows.length}</small></h4>
        {day && <button type="button" className="sfr-link" onClick={() => setDay('')}>Show all days</button>}
      </div>
      {rows.length === 0 ? <p className="spd-empty">{day ? 'No recording that day.' : 'No recordings in these dates.'}</p> : (
        <div className="sfr-items">
          {rows.slice(0, limit).map((a) => (
            <div key={a.id} className={`sfr-item ${open === a.id ? 'open' : ''}`}>
              <button type="button" className="sfr-item-row" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? '' : a.id)}>
                <span className="sfr-item-date">{fmtDay(String(a.date).slice(0, 10))}</span>
                <span className="sfr-item-title">{a.title || 'Practice'}{a.attemptNumber > 1 && <em>Try {a.attemptNumber}</em>}</span>
                <span className={`sfr-badge ${a.status === 'completed' ? 'good' : a.status === 'failed' ? 'bad' : 'muted'}`}>{a.status === 'completed' ? 'Evaluated' : a.status === 'failed' ? 'Failed' : 'Processing'}</span>
                <span className="sfr-item-score" style={{ color: a.overall !== null ? scoreColor(a.overall) : undefined }}>{a.overall ?? '–'}</span>
                <span className="sfr-chev" aria-hidden>{open === a.id ? '▴' : '▾'}</span>
              </button>
              {open === a.id && (
                <div className="sfr-item-body">
                  <div className="sfr-kv">
                    <span>Fluency <b>{a.fluency ?? '–'}</b></span>
                    <span>Confidence <b>{a.confidence ?? '–'}</b></span>
                    <span>Grammar <b>{a.grammar ?? '–'}</b></span>
                    <span>Clarity <b>{a.clarity ?? '–'}</b></span>
                    <span>Length <b>{fmtSecs(a.durationSec)}</b></span>
                    {a.wordsPerMinute ? <span>Words/min <b>{a.wordsPerMinute}</b></span> : null}
                    {a.fillers !== null && <span>Fillers <b>{a.fillers}</b></span>}
                    {a.overridden && <span>AI score <b>{a.aiOverall ?? '–'}</b> (changed by staff)</span>}
                  </div>
                  {a.failureReason && <p className="sfr-bad">{a.failureReason}</p>}
                  {a.transcript && <><h5>What they said</h5><p className="sfr-pre">{a.transcript}</p></>}
                  {a.strengths?.length > 0 && <><h5>Strengths</h5><ul className="sfr-bul good">{a.strengths.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></>}
                  {a.improve?.length > 0 && <><h5>To improve</h5><ul className="sfr-bul bad">{a.improve.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></>}
                  {a.focus && <><h5>Next focus</h5><p>{a.focus}</p></>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <MoreButton shown={Math.min(limit, rows.length)} total={rows.length} onMore={() => setLimit((n) => n + PAGE)} />
      {life && (
        <div className="sfr-life">All time: streak <b>{life.currentStreak}</b> (best {life.longestStreak}) · <b>{life.completedDays}</b> days completed · <b>{life.missedDays}</b> days missed</div>
      )}
    </div>
  );
};

/* ─────────────────────────── Quizzes / Assignments in the range ─────────────────────────── */

const WORK_WORD: Record<string, string> = { done: 'Done', missed: 'Missed', pending: 'Open' };

export const WorkPeriod: React.FC<{ kind: 'quizzes' | 'assignments'; w: any | null; loading: boolean }> = ({ kind, w, loading }) => {
  if (loading && !w) return <div className="sfr-loading">Loading…</div>;
  if (!w) return null;
  const given = w.assigned || 0;
  const done = kind === 'quizzes' ? w.attempted : w.submitted;
  const items: any[] = w.items || [];
  const scored = items.filter((i) => i.status === 'done' && typeof i.score === 'number');
  // The report's own average (same as Weekly Reports); the items' mean only when it has none.
  const avg = done > 0 && typeof w.avgScore === 'number' && (kind === 'quizzes' || w.scoredCount)
    ? w.avgScore
    : scored.length ? Math.round(scored.reduce((s, i) => s + i.score, 0) / scored.length) : null;
  const comp = pctOf(done, given);
  return (
    <div className="sfr-panel sfr-work">
      <div className="sfr-stats">
        <Stat value={given} label="Given" />
        <Stat value={done} label={kind === 'quizzes' ? 'Done' : 'Submitted'} tone={given ? 'good' : ''} />
        <Stat value={w.missed} label="Missed" tone={w.missed ? 'bad' : ''} />
        <Stat value={w.pending ?? Math.max(0, given - done - w.missed)} label="Open" />
        <Stat value={given ? `${comp}%` : '–'} label="Completion" tone={!given ? '' : comp >= 80 ? 'good' : comp >= 50 ? 'warn' : 'bad'} />
        <Stat value={avg !== null ? `${avg}%` : '–'} label="Average score" />
      </div>
      {items.length === 0 ? <p className="spd-empty">No {kind} in these dates.</p> : (
        <div className="spd-table-wrap">
          <table className="spd-table sfr-table">
            <thead><tr><th>{kind === 'quizzes' ? 'Quiz' : 'Assignment'}</th><th>Date</th><th>Due</th><th>Status</th><th>Score</th><th>Done on</th></tr></thead>
            <tbody>
              {items.map((i, k) => (
                <tr key={k}>
                  <td>{i.title}</td>
                  <td className="nowrap">{fmtDay(i.date)}</td>
                  <td className="nowrap">{i.dueAt ? fmtDay(i.dueAt.slice(0, 10)) : '—'}</td>
                  <td><span className={`sfr-badge ${i.status === 'done' ? 'good' : i.status === 'missed' ? 'bad' : 'muted'}`}>{WORK_WORD[i.status] || i.status}</span></td>
                  <td>{typeof i.score === 'number' ? <b style={{ color: scoreColor(i.score) }}>{i.score}%</b> : '–'}</td>
                  <td className="nowrap">{i.doneAt ? fmtDay(i.doneAt.slice(0, 10)) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

/* ─────────────────────────── Attendance in the range ─────────────────────────── */

export const AttendancePeriod: React.FC<{ a: any | null; from: string; to: string; loading: boolean }> = ({ a, from, to, loading }) => {
  const [day, setDay] = useState('');
  const days = useMemo(() => {
    if (!a) return [] as Day[];
    const byDate = new Map<string, string>();
    for (const l of a.log || []) byDate.set(String(l.date).slice(0, 10), l.status);
    const out: Day[] = [];
    const d = new Date(`${from}T00:00:00`), end = new Date(`${to}T00:00:00`);
    while (d <= end) {
      const k = iso(d); const st = byDate.get(k);
      // Calendar states: present → done, absent → missed, leave/late handled via title only.
      out.push({ date: k, expected: !!st && st !== 'leave', done: st === 'present' || st === 'late' });
      d.setDate(d.getDate() + 1);
    }
    return out;
  }, [a, from, to]);
  if (loading && !a) return <div className="sfr-loading">Loading…</div>;
  if (!a) return null;
  return (
    <div className="sfr-panel">
      <div className="sfr-stats">
        <Stat value={a.totalClasses} label="Classes marked" />
        <Stat value={a.present} label="Present" tone="good" />
        <Stat value={a.absent} label="Absent" tone={a.absent ? 'bad' : ''} />
        <Stat value={a.late} label="Late" />
        <Stat value={a.leave} label="Leave" />
        <Stat value={a.totalClasses ? `${a.percentage}%` : '–'} label="Attendance" tone={!a.totalClasses ? '' : a.percentage >= 75 ? 'good' : a.percentage >= 50 ? 'warn' : 'bad'} />
      </div>
      {a.totalClasses > 0 && <DayCalendar days={days} selected={day} onSelect={setDay} noun="class" words={{ done: 'Present', missed: 'Absent', extra: '', none: 'No class / leave' }} />}
      {day && <div className="sfr-muted">{fmtDay(day)}: {(a.log || []).find((l: any) => String(l.date).slice(0, 10) === day)?.status || 'no class marked'}</div>}
    </div>
  );
};
