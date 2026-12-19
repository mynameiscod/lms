import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as api from '../../api/labTrackApi';
import { Lab, StudentTask, TaskStudent, PickStudent } from '../../api/labTrackApi';
import { Spinner } from '../../components/common';

/**
 * Student tasks (2026-12-19): give a lab question to one student or many, for one day. It comes on
 * top of the batch's question that day. LMS students only. Lists who did it, who is still to, who
 * missed it; a task can be taken back until its day is over.
 */

const LABS: { key: Lab; label: string }[] = [
  { key: 'communication', label: 'Communication Lab' },
  { key: 'thinking', label: 'Thinking Lab' },
];
const TYPE_LABEL: Record<string, string> = { math: 'Math', logical: 'Logical', critical: 'Critical thinking', coding: 'Coding' };
const COMM_TYPE_LABEL: Record<string, string> = {
  self_introduction: 'Self introduction', hr_questions: 'HR questions', technical_explanation: 'Technical explanation',
  project_explanation: 'Project explanation', group_discussion: 'Group discussion', presentation: 'Presentation',
};
const MAX_STUDENTS = 500;
const MAX_DAYS_AHEAD = 60;

/** Today in IST, as the labs count days. */
const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const fmtDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayLabel = (ymd: string) => (ymd === istToday() ? 'Today' : ymd === addDays(istToday(), 1) ? 'Tomorrow' : fmtDay(ymd));
const windowText = (t: { startTime: string | null; endTime: string | null }) =>
  t.startTime && t.endTime ? `${t.startTime}–${t.endTime}` : t.startTime ? `from ${t.startTime}` : t.endTime ? `until ${t.endTime}` : 'All day';
const STATE_LABEL: Record<string, string> = { done: 'Done', pending: 'Not yet', missed: 'Missed', cancelled: 'Taken back' };

const StudentTasksPanel: React.FC = () => {
  const [lab, setLab] = useState<Lab>('communication');
  const [when, setWhen] = useState<'upcoming' | 'past'>('upcoming');
  const [rows, setRows] = useState<StudentTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [giving, setGiving] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    api.listStudentTasks(lab, when).then((r) => { setRows(r); setErr(''); }).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  }, [lab, when]);
  useEffect(load, [load]);

  const takeBack = async (t: StudentTask) => {
    if (!window.confirm(`Take back "${t.title}" (${dayLabel(t.date)})? Students who have not done it will no longer see it.`)) return;
    try { await api.cancelStudentTask(t._id); setMsg('Task taken back.'); load(); } catch (e: any) { setErr(e.message); }
  };

  return (
    <div className="stp">
      <div className="stp-top">
        <div className="lt-tabs stp-labs" role="tablist" aria-label="Lab">
          {LABS.map((l) => (
            <button key={l.key} role="tab" aria-selected={lab === l.key} className={`lt-tab ${lab === l.key ? 'on' : ''}`} onClick={() => setLab(l.key)}>{l.label}</button>
          ))}
        </div>
        <button className="lt-btn primary" onClick={() => { setGiving(true); setMsg(''); }}>+ Give a task</button>
      </div>
      <p className="stp-intro">A question for one student or a few, on one day. Students get it <b>on top of</b> their batch's question: the batch's first, then this one.</p>

      {msg && <div className="stp-ok" role="status">{msg}<button onClick={() => setMsg('')} aria-label="Close">×</button></div>}
      {err && <div className="lt-err">{err}</div>}

      <div className="stp-seg" role="radiogroup" aria-label="Show">
        <button role="radio" aria-checked={when === 'upcoming'} className={when === 'upcoming' ? 'on' : ''} onClick={() => setWhen('upcoming')}>Today and later</button>
        <button role="radio" aria-checked={when === 'past'} className={when === 'past' ? 'on' : ''} onClick={() => setWhen('past')}>Past</button>
      </div>

      {loading ? <div className="lt-loading"><Spinner /></div> : rows.length === 0 ? (
        <div className="lt-empty">
          <h4>{when === 'upcoming' ? 'No tasks given yet' : 'No past tasks'}</h4>
          <p>{when === 'upcoming' ? 'Give a question to a student who needs extra practice, or to a few at once.' : 'Tasks from earlier days show here with who did them.'}</p>
        </div>
      ) : (
        <div className="stp-list">
          {rows.map((t) => {
            const pct = t.students ? Math.round((t.done / t.students) * 100) : 0;
            return (
              <div key={t._id} className={`stp-row ${t.status}`}>
                <div className="stp-when">
                  <b>{dayLabel(t.date)}</b>
                  <span>{windowText(t)}</span>
                </div>
                <div className="stp-what">
                  <div className="stp-title">{t.title}</div>
                  <div className="stp-meta">
                    {t.status === 'cancelled' ? <span className="stp-tag off">Taken back</span> : t.window === 'open' || (t.window === null && t.date === istToday()) ? <span className="stp-tag live">Open now</span> : null}
                    <span>{t.students} student{t.students === 1 ? '' : 's'}</span>
                    {t.createdByName && <span>by {t.createdByName}</span>}
                    {t.note && <span className="stp-note-mark" title={t.note}>Note</span>}
                  </div>
                </div>
                {t.status === 'active' && (
                  <div className="stp-progress" aria-label={`${t.done} done, ${t.pending} not yet, ${t.missed} missed`}>
                    <div className="stp-bar"><span style={{ width: `${pct}%` }} /></div>
                    <div className="stp-counts">
                      <span className="ok">{t.done} done</span>
                      {t.pending > 0 && <span>{t.pending} not yet</span>}
                      {t.missed > 0 && <span className="bad">{t.missed} missed</span>}
                    </div>
                  </div>
                )}
                <div className="stp-actions">
                  <button className="lt-btn" onClick={() => setOpenId(t._id)}>Students</button>
                  {t.status === 'active' && t.date >= istToday() && <button className="lt-btn ghost" onClick={() => takeBack(t)}>Take back</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {giving && <GiveTask lab={lab} onClose={() => setGiving(false)} onDone={(m) => { setGiving(false); setMsg(m); setWhen('upcoming'); load(); }} />}
      {openId && <TaskStudents id={openId} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  );
};

/** The give-a-task dialog: question, students, day. */
const GiveTask: React.FC<{ lab: Lab; onClose: () => void; onDone: (msg: string) => void }> = ({ lab, onClose, onDone }) => {
  const thinking = lab === 'thinking';
  const today = istToday();
  // Question
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [bank, setBank] = useState<any[]>([]);
  const [question, setQuestion] = useState<{ _id: string; title: string } | null>(null);
  // Students
  const [how, setHow] = useState<'search' | 'batch'>('search');
  const [sq, setSq] = useState('');
  const [hits, setHits] = useState<PickStudent[]>([]);
  const [batches, setBatches] = useState<{ _id: string; name: string }[]>([]);
  const [batchId, setBatchId] = useState('');
  const [batchKids, setBatchKids] = useState<PickStudent[]>([]);
  const [chosen, setChosen] = useState<PickStudent[]>([]);
  // Day
  const [date, setDate] = useState(today);
  const [startTime, setStart] = useState('');
  const [endTime, setEnd] = useState('');
  const [note, setNote] = useState('');
  const [email, setEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const t = setTimeout(() => { api.library(lab, q, type ? { type } : {}).then((r) => setBank(r.slice(0, 60))).catch(() => setBank([])); }, 250);
    return () => clearTimeout(t);
  }, [lab, q, type]);
  useEffect(() => { api.pickerBatches().then(setBatches).catch(() => setBatches([])); }, []);
  useEffect(() => {
    if (how !== 'search' || sq.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(() => { api.pickStudents({ q: sq.trim() }).then(setHits).catch(() => setHits([])); }, 250);
    return () => clearTimeout(t);
  }, [sq, how]);
  useEffect(() => {
    if (how !== 'batch' || !batchId) { setBatchKids([]); return; }
    api.pickStudents({ batchId }).then(setBatchKids).catch(() => setBatchKids([]));
  }, [batchId, how]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [busy, onClose]);

  const chosenIds = useMemo(() => new Set(chosen.map((s) => s._id)), [chosen]);
  const add = (s: PickStudent) => { if (!chosenIds.has(s._id) && chosen.length < MAX_STUDENTS) setChosen((c) => [...c, s]); };
  const drop = (id: string) => setChosen((c) => c.filter((s) => s._id !== id));
  const allBatchIn = batchKids.length > 0 && batchKids.every((s) => chosenIds.has(s._id));
  const toggleBatch = () => {
    if (allBatchIn) setChosen((c) => c.filter((s) => !batchKids.some((k) => k._id === s._id)));
    else setChosen((c) => [...c, ...batchKids.filter((s) => !chosenIds.has(s._id))].slice(0, MAX_STUDENTS));
  };

  const nowHM = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(11, 16);
  const problem = !question ? 'Pick a question.'
    : !chosen.length ? 'Pick at least one student.'
      : !date || date < today ? 'Pick today or a later day.'
        : date > addDays(today, MAX_DAYS_AHEAD) ? `Pick a day within the next ${MAX_DAYS_AHEAD} days.`
          : startTime && endTime && endTime <= startTime ? 'The end time must be after the start time.'
            : date === today && endTime && endTime <= nowHM ? 'That end time has already passed today.'
              : '';

  const give = async () => {
    if (problem || !question) { setErr(problem); return; }
    setBusy(true); setErr('');
    try {
      const m = await api.giveStudentTask({
        lab, contentId: question._id, date, startTime: startTime || undefined, endTime: endTime || undefined,
        studentIds: chosen.map((s) => s._id), note: note.trim() || undefined, email,
      });
      onDone(m);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };

  return (
    <div className="lt-modal-back" onClick={() => !busy && onClose()} role="presentation">
      <div className="lt-modal stp-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="stp-give-title">
        <div className="lt-modal-head">
          <h4 id="stp-give-title">Give a {thinking ? 'Thinking Lab' : 'Communication Lab'} task</h4>
          <button onClick={onClose} disabled={busy} aria-label="Close">×</button>
        </div>
        <div className="stp-body">
          <section className="stp-step">
            <div className="stp-step-h"><span className="stp-n">1</span> Question</div>
            {question ? (
              <div className="stp-picked">
                <span>{question.title}</span>
                <button className="lt-btn ghost" onClick={() => setQuestion(null)}>Change</button>
              </div>
            ) : (
              <>
                <div className="stp-qbar">
                  <input className="lt-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={thinking ? 'Search the Thinking Lab bank…' : 'Search your challenges…'} aria-label="Search questions" />
                  <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
                    <option value="">All types</option>
                    {Object.entries(thinking ? TYPE_LABEL : COMM_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div className="lt-bank stp-bank">
                  {bank.length === 0 ? <p className="lt-bank-empty">{q || type ? 'Nothing matches.' : 'Nothing in this lab yet.'}</p> : bank.map((b) => (
                    <button key={b._id} className="lt-bank-row" onClick={() => setQuestion({ _id: b._id, title: b.title })}>
                      <span>{thinking && b.type && <em className={`lt-type t-${b.type}`}>{TYPE_LABEL[b.type] || b.type}</em>}{b.title}</span>
                      <small>{b.category || COMM_TYPE_LABEL[b.challengeType] || b.challengeType || ''}{b.difficulty ? ` · ${b.difficulty}` : ''}</small>
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>

          <section className="stp-step">
            <div className="stp-step-h"><span className="stp-n">2</span> Students <span className="stp-count">{chosen.length ? `${chosen.length} chosen` : ''}</span></div>
            <div className="stp-seg sm" role="radiogroup" aria-label="Find students">
              <button role="radio" aria-checked={how === 'search'} className={how === 'search' ? 'on' : ''} onClick={() => setHow('search')}>Search by name</button>
              <button role="radio" aria-checked={how === 'batch'} className={how === 'batch' ? 'on' : ''} onClick={() => setHow('batch')}>From a batch</button>
            </div>
            {how === 'search' ? (
              <>
                <input className="lt-search" value={sq} onChange={(e) => setSq(e.target.value)} placeholder="Type a name or email (2+ letters)" aria-label="Search students" />
                {hits.length > 0 && (
                  <div className="stp-hits">
                    {hits.map((s) => (
                      <button key={s._id} className={`stp-hit ${chosenIds.has(s._id) ? 'in' : ''}`} onClick={() => (chosenIds.has(s._id) ? drop(s._id) : add(s))}>
                        <span className="stp-hit-name">{s.name}</span>
                        <small>{s.email}{s.batchName ? ` · ${s.batchName}` : ''}</small>
                        <em>{chosenIds.has(s._id) ? '✓ Added' : '+ Add'}</em>
                      </button>
                    ))}
                  </div>
                )}
                {sq.trim().length >= 2 && hits.length === 0 && <p className="stp-muted">No active batch student matches.</p>}
              </>
            ) : (
              <>
                <select className="stp-batch" value={batchId} onChange={(e) => setBatchId(e.target.value)} aria-label="Batch">
                  <option value="">Choose a batch…</option>
                  {batches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
                </select>
                {batchId && (
                  <div className="stp-kids">
                    <div className="stp-kids-head">
                      <span>{batchKids.length} student{batchKids.length === 1 ? '' : 's'}</span>
                      {batchKids.length > 0 && <button className="stp-link" onClick={toggleBatch}>{allBatchIn ? 'Untick all' : 'Tick all'}</button>}
                    </div>
                    <div className="stp-kids-list">
                      {batchKids.map((s) => (
                        <label key={s._id} className={`stp-kid ${chosenIds.has(s._id) ? 'in' : ''}`}>
                          <input type="checkbox" checked={chosenIds.has(s._id)} onChange={() => (chosenIds.has(s._id) ? drop(s._id) : add(s))} />
                          <span className="stp-hit-name">{s.name}</span>
                          <small>{s.email}</small>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
            {chosen.length > 0 && (
              <div className="stp-chips" aria-label="Chosen students">
                {chosen.slice(0, 40).map((s) => (
                  <span key={s._id} className="stp-chip">{s.name}<button onClick={() => drop(s._id)} aria-label={`Remove ${s.name}`}>×</button></span>
                ))}
                {chosen.length > 40 && <span className="stp-chip more">+{chosen.length - 40} more</span>}
                <button className="stp-link" onClick={() => setChosen([])}>Clear all</button>
              </div>
            )}
          </section>

          <section className="stp-step">
            <div className="stp-step-h"><span className="stp-n">3</span> When</div>
            <div className="stp-when-row">
              <label className="stp-field"><span>Day</span>
                <input type="date" value={date} min={today} max={addDays(today, MAX_DAYS_AHEAD)} onChange={(e) => setDate(e.target.value)} />
              </label>
              <label className="stp-field"><span>Opens <em>(optional)</em></span>
                <input type="time" value={startTime} onChange={(e) => setStart(e.target.value)} />
              </label>
              <label className="stp-field"><span>Closes <em>(optional)</em></span>
                <input type="time" value={endTime} onChange={(e) => setEnd(e.target.value)} />
              </label>
            </div>
            <p className="stp-muted">IST. Without times it is open all day.</p>
            <label className="stp-field full"><span>Note to the student <em>(optional)</em></span>
              <textarea value={note} maxLength={300} rows={2} onChange={(e) => setNote(e.target.value)} placeholder="For example: Practise this again and slow down at the start." />
            </label>
            <label className="stp-check"><input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} /> Also email them (they always get a notification in the app)</label>
          </section>
        </div>
        {err && <div className="lt-err stp-err">{err}</div>}
        <div className="stp-foot">
          <span className="stp-muted">{problem || `${question?.title} · ${dayLabel(date)}${startTime || endTime ? `, ${windowText({ startTime: startTime || null, endTime: endTime || null })}` : ''}`}</span>
          <button className="lt-btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="lt-btn primary" onClick={give} disabled={busy || !!problem}>
            {busy ? 'Giving…' : chosen.length ? `Give to ${chosen.length} student${chosen.length === 1 ? '' : 's'}` : 'Give task'}
          </button>
        </div>
      </div>
    </div>
  );
};

/** Who was given a task and where each one stands. */
const TaskStudents: React.FC<{ id: string; onClose: () => void; onChanged: () => void }> = ({ id, onClose, onChanged }) => {
  const [t, setT] = useState<(StudentTask & { studentsList: TaskStudent[] }) | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => { api.getStudentTask(id).then(setT).catch((e) => setErr(e.message)); }, [id]);
  useEffect(load, [load]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const canEdit = !!t && t.status === 'active' && t.date >= istToday();
  const remove = async (s: TaskStudent) => {
    if (!window.confirm(`Take ${s.name} off this task?`)) return;
    try { await api.removeTaskStudent(id, s._id); load(); onChanged(); } catch (e: any) { setErr(e.message); }
  };
  return (
    <div className="lt-modal-back" onClick={onClose} role="presentation">
      <div className="lt-modal stp-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="stp-who-title">
        <div className="lt-modal-head">
          <h4 id="stp-who-title">{t ? t.title : 'Task'}</h4>
          <button onClick={onClose} aria-label="Close">×</button>
        </div>
        {err && <div className="lt-err">{err}</div>}
        {!t ? <div className="lt-loading"><Spinner /></div> : (
          <>
            <p className="stp-muted">{dayLabel(t.date)} · {windowText(t)}{t.createdByName ? ` · given by ${t.createdByName}` : ''}{t.emailed ? ' · emailed' : ''}</p>
            {t.note && <p className="stp-note"><b>Note:</b> {t.note}</p>}
            <div className="stp-who">
              {t.studentsList.map((s) => (
                <div key={s._id} className="stp-who-row">
                  <div className="stp-who-name"><b>{s.name}</b><small>{s.email}{s.batchName ? ` · ${s.batchName}` : ''}</small></div>
                  <span className={`stp-state ${s.state}`}>{STATE_LABEL[s.state] || s.state}</span>
                  {canEdit && s.state !== 'done' && <button className="stp-link" onClick={() => remove(s)} aria-label={`Take ${s.name} off`}>Remove</button>}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default StudentTasksPanel;
