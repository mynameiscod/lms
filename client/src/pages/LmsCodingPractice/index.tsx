import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { codingPracticeApi, LearnerSetDetail, LearnerSetSummary } from '../../api/problemSetApi';
import { pbError } from '../../api/problemBankApi';
import { dueInfo, languageName, Step, StepStrip, topicNames } from './shared';
import '../ProblemBank/ProblemBank.css';
import './codingPractice.css';

/**
 * Coding practice for LMS students (/coding-practice): the problem sets their mentors gave them, and
 * one set. CareerPilot members have their own pages in ../CodingPractice, on the same API.
 */

type Group = 'todo' | 'done' | 'closed';
/** Closed by the mentor, or past a due date that takes no late work: nothing more can be submitted. */
const isClosed = (s: { status: string; dueAt?: string; allowLate: boolean }) => s.status === 'closed' || (!!s.dueAt && !s.allowLate && new Date(s.dueAt).getTime() < Date.now());
const groupOf = (s: LearnerSetSummary): Group => (s.problemCount > 0 && s.solved >= s.problemCount ? 'done' : isClosed(s) ? 'closed' : 'todo');
/** The strip needs one step per problem; an older server only sends the solved count. */
const stepsOf = (s: LearnerSetSummary): Step[] => s.steps || Array.from({ length: s.problemCount }, (_, i) => (i < s.solved ? 'solved' : 'todo'));
/** Nearest due date first, then sets without one, then the ones already past their date. */
const urgency = (s: LearnerSetSummary) => {
  if (!s.dueAt) return Number.MAX_SAFE_INTEGER / 2;
  const t = new Date(s.dueAt).getTime();
  return t < Date.now() ? Number.MAX_SAFE_INTEGER / 2 + (Date.now() - t) : t;
};

const Loading: React.FC<{ rows: number }> = ({ rows }) => (
  <div className="cdp-list" aria-busy="true" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <div key={i} className="cdp-skeleton" />)}</div>
);

const SetCard: React.FC<{ s: LearnerSetSummary; onOpen: () => void; onNext?: () => void }> = ({ s, onOpen, onNext }) => {
  const group = groupOf(s);
  const due = group === 'todo' ? dueInfo(s.dueAt, s.allowLate) : null;
  return (
    <article className={`cdp-card g-${group}`} onClick={onOpen}>
      <div className="cdp-card-main">
        <div className="cdp-card-meta">
          <span>{s.kind === 'practice' ? 'Practice' : 'Assignment'}</span>
          {due && <span className={`cdp-due ${due.tone}`}><i className="fa-regular fa-clock" aria-hidden /> {due.text}</span>}
          {group === 'done' && <span className="cdp-due ok"><i className="fa-solid fa-check" aria-hidden /> Completed</span>}
          {group === 'closed' && <span className="cdp-due"><i className="fa-solid fa-lock" aria-hidden /> Closed</span>}
        </div>
        <h2><button type="button" onClick={(e) => { e.stopPropagation(); onOpen(); }}>{s.title}</button></h2>
        {s.description && <p>{s.description}</p>}
      </div>
      <div className="cdp-card-progress">
        <div className="cdp-progress-text"><span><b>{s.solved} of {s.problemCount}</b> solved</span><span>{s.score} / {s.totalMarks} marks</span></div>
        <StepStrip steps={stepsOf(s)} />
      </div>
      <div className="cdp-card-act">
        {group === 'todo'
          ? <button type="button" className="cdp-btn quiet" onClick={(e) => { e.stopPropagation(); (onNext || onOpen)(); }}>{stepsOf(s).some((x) => x !== 'todo') ? 'Continue' : 'Start'} <i className="fa-solid fa-arrow-right" aria-hidden /></button>
          : <button type="button" className="cdp-btn quiet" onClick={(e) => { e.stopPropagation(); onOpen(); }}>Review</button>}
      </div>
    </article>
  );
};

export const MySets: React.FC<{ base: string }> = ({ base }) => {
  const nav = useNavigate();
  const [sets, setSets] = useState<LearnerSetSummary[] | null>(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<'all' | Group>('all');
  useEffect(() => { codingPracticeApi.sets().then(setSets).catch((e) => setErr(pbError(e))); }, []);

  const ordered = useMemo(() => {
    const rank: Record<Group, number> = { todo: 0, done: 1, closed: 2 };
    return [...(sets || [])].sort((a, b) => rank[groupOf(a)] - rank[groupOf(b)] || urgency(a) - urgency(b));
  }, [sets]);
  const count = (g: Group) => ordered.filter((s) => groupOf(s) === g).length;
  const tabs: ['all' | Group, string, number][] = [['all', 'All', ordered.length], ['todo', 'To do', count('todo')], ['done', 'Completed', count('done')], ['closed', 'Closed', count('closed')]];
  const shown = tab === 'all' ? ordered : ordered.filter((s) => groupOf(s) === tab);
  const lead = ordered.find((s) => groupOf(s) === 'todo');
  const leadDue = lead ? dueInfo(lead.dueAt, lead.allowLate) : null;
  const totals = ordered.reduce((a, s) => ({ solved: a.solved + s.solved, all: a.all + s.problemCount }), { solved: 0, all: 0 });
  const open = (s: LearnerSetSummary) => nav(`${base}/${s._id}`);
  const next = (s: LearnerSetSummary) => nav(s.next ? `${base}/${s._id}/${s.next._id}` : `${base}/${s._id}`);

  return (
    <div className="pb-root cdp">
      <div className="cdp-page">
        <header className="cdp-head">
          <div>
            <h1>Coding Practice</h1>
            <p>Problem sets from your mentors. Write real code and check it against real tests.</p>
          </div>
          {!!totals.all && <div className="cdp-total"><b>{totals.solved}</b><span>of {totals.all} problems solved</span></div>}
        </header>

        {err && <div className="cdp-note bad" role="alert">{err}</div>}
        {!sets && !err && <Loading rows={3} />}
        {sets && !sets.length && (
          <div className="cdp-empty"><i className="fa-solid fa-laptop-code" aria-hidden /><h2>No problem sets yet</h2><p>When your mentor gives you a set, it appears here with its due date.</p></div>
        )}

        {lead && (
          <section className="cdp-lead" aria-label="Next up">
            <div>
              <span className="cdp-lead-kicker">Next up{leadDue ? ` · ${leadDue.text}` : ''}</span>
              <h2>{lead.next ? lead.next.title : lead.title}</h2>
              <p>{lead.next ? `Problem ${lead.next.order} of ${lead.problemCount} in ${lead.title}` : `${lead.solved} of ${lead.problemCount} solved`}</p>
            </div>
            <button type="button" className="cdp-btn on-navy" onClick={() => next(lead)}>Solve now <i className="fa-solid fa-arrow-right" aria-hidden /></button>
          </section>
        )}

        {!!ordered.length && (
          <>
            <div className="cdp-filter" role="group" aria-label="Show">
              {tabs.filter(([k, , n]) => k === 'all' || n > 0).map(([k, label, n]) => (
                <button key={k} type="button" className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{label} <span>{n}</span></button>
              ))}
            </div>
            <div className="cdp-list">{shown.map((s) => <SetCard key={s._id} s={s} onOpen={() => open(s)} onNext={() => next(s)} />)}</div>
          </>
        )}
      </div>
    </div>
  );
};

const STATUS_ICON: Record<Step, [string, string]> = {
  solved: ['fa-solid fa-circle-check', 'Solved'], attempted: ['fa-solid fa-circle-half-stroke', 'Tried, not solved yet'], todo: ['fa-regular fa-circle', 'Not started'],
};

export const SetView: React.FC<{ base: string }> = ({ base }) => {
  const { setId } = useParams();
  const nav = useNavigate();
  const [s, setS] = useState<LearnerSetDetail | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { codingPracticeApi.set(setId!).then(setS).catch((e) => setErr(pbError(e))); }, [setId]);

  const back = <button type="button" className="cdp-back" onClick={() => nav(base)}><i className="fa-solid fa-arrow-left" aria-hidden /> All problem sets</button>;
  if (err) return <div className="pb-root cdp"><div className="cdp-page">{back}<div className="cdp-note bad" role="alert">{err}</div></div></div>;
  if (!s) return <div className="pb-root cdp"><div className="cdp-page">{back}<Loading rows={4} /></div></div>;

  const live = s.problems.filter((p) => !p.missing);
  const solved = live.filter((p) => p.status === 'solved').length;
  const score = Math.round(live.reduce((n, p) => n + (p.bestScore || 0), 0) * 100) / 100;
  const marks = live.reduce((n, p) => n + (p.marks || 0), 0);
  const nextUp = live.find((p) => p.status !== 'solved');
  const closed = isClosed(s);
  const due = closed || !nextUp ? null : dueInfo(s.dueAt, s.allowLate);
  const go = (id: string) => nav(`${base}/${s._id}/${id}`);

  return (
    <div className="pb-root cdp">
      <div className="cdp-page">
        {back}
        <section className="cdp-hero">
          <div className="cdp-hero-copy">
            <div className="cdp-card-meta">
              <span>{s.kind === 'practice' ? 'Practice' : 'Assignment'}</span>
              {due && <span className={`cdp-due ${due.tone}`}><i className="fa-regular fa-clock" aria-hidden /> {due.text}</span>}
              {closed && <span className="cdp-due"><i className="fa-solid fa-lock" aria-hidden /> Closed</span>}
            </div>
            <h1>{s.title}</h1>
            {s.description && <p>{s.description}</p>}
            {due?.full && <p className="cdp-fine">{due.full}</p>}
          </div>
          <div className="cdp-hero-side">
            <div className="cdp-progress-text"><span><b>{solved} of {live.length}</b> solved</span><span>{score} / {marks} marks</span></div>
            <StepStrip steps={live.map((p) => p.status)} />
            {nextUp && !closed
              ? <button type="button" className="cdp-btn" onClick={() => go(nextUp._id)}>{solved || live.some((p) => p.status === 'attempted') ? 'Continue' : 'Start'} with problem {nextUp.order} <i className="fa-solid fa-arrow-right" aria-hidden /></button>
              : <p className="cdp-finish"><i className={`fa-solid ${closed && nextUp ? 'fa-lock' : 'fa-circle-check'}`} aria-hidden /> {closed && nextUp ? 'This set is closed. You can still read the problems.' : 'You solved every problem here.'}</p>}
          </div>
        </section>
        {s.isStaff && <div className="cdp-note">You are previewing as staff. Your submissions are recorded as practice and do not appear in the report.</div>}

        <ol className="cdp-probs">
          {s.problems.map((p) => {
            const [icon, label] = STATUS_ICON[p.status] || STATUS_ICON.todo;
            if (p.missing) return <li key={p.order} className="cdp-prob missing"><span className="st"><i className="fa-solid fa-ban" aria-hidden /></span><span className="ttl"><b>{p.order}. {p.title}</b></span></li>;
            return (
              <li key={p._id} className={`cdp-prob s-${p.status}`} onClick={() => go(p._id)}>
                <span className="st" title={label}><i className={icon} role="img" aria-label={label} /></span>
                <span className="ttl">
                  <button type="button" onClick={(e) => { e.stopPropagation(); go(p._id); }}>{p.order}. {p.title}</button>
                  <small>{[...topicNames(p.topics).slice(0, 2), (p.languages || []).map(languageName).join(', ')].filter(Boolean).join(' · ')}</small>
                </span>
                <span className={`cdp-diff ${p.difficulty}`}>{p.difficulty}</span>
                <span className="marks"><b>{p.bestScore}</b> / {p.marks} marks</span>
                <span className="go" aria-hidden>{p.status === 'solved' ? 'Review' : p.status === 'attempted' ? 'Try again' : 'Solve'} <i className="fa-solid fa-chevron-right" /></span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
};
