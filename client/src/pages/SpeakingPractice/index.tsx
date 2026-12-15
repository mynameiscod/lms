import React, { useCallback, useEffect, useRef, useState } from 'react';
import { speakingApi, PendingTask, SpeakingSubmission, LeaderRow, MyStats } from '../../api/speakingApi';
import { Bar, Box, Empty, Figures, Head, Icon, Loading, Note, Page, Sheet, Tone, daysTo, longDay, whenWord } from '../../components/studentUi';
import '../LmsStudent/lmsStudent.css';
import { VIDEO, REC_BITRATE } from '../../utils/answerRecording';

const toneOf = (n: number): Tone => (n >= 75 ? 'ok' : n >= 50 ? 'warn' : 'bad');
const pickMime = () => ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((m) => (window as any).MediaRecorder?.isTypeSupported?.(m)) || '';
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const PARTS = [['Fluency', 'fluency'], ['Clarity', 'clarity'], ['Structure', 'structure'], ['Confidence', 'confidence'], ['Vocabulary', 'vocabulary']] as const;

/** The scores and the coach's notes for one recording. */
const Review: React.FC<{ s: SpeakingSubmission }> = ({ s }) => (
  <div className="sp-review">
    {s.score && <div className="sp-bars">{PARTS.map(([l, k]) => <div key={k}><span>{l}</span><b>{s.score![k]}</b><Bar pct={s.score![k]} tone={toneOf(s.score![k])} label={`${l} ${s.score![k]}`} /></div>)}</div>}
    {s.feedback?.summary && <p>{s.feedback.summary}</p>}
    <div className="sp-two">
      {!!s.feedback?.strengths?.length && <div><h3>What went well</h3><ul>{s.feedback.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      {!!s.feedback?.improvements?.length && <div><h3>Work on next</h3><ul>{s.feedback.improvements.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
    </div>
  </div>
);

const HistoryRow: React.FC<{ s: SpeakingSubmission }> = ({ s }) => {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [bad, setBad] = useState(false);
  const n = s.score?.overall;
  const play = async () => { setBad(false); try { setUrl(await speakingApi.playUrl(s._id)); } catch { setBad(true); } };
  return (
    <li>
      <button type="button" className="su-row" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className={`sp-score ${n === undefined ? '' : toneOf(n)}`}>{n ?? '—'}</span>
        <span className="su-row-main"><span className="su-row-t">{s.taskTitle || 'Speaking task'}</span><span className="su-row-s">{longDay(s.createdAt)}, {mmss(s.durationSec)} long</span></span>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} />
      </button>
      {open && <div className="sp-open"><Review s={s} />{url ? <video src={url} controls autoPlay /> : <button type="button" className="su-btn small quiet" onClick={play}><Icon name="play" /> Watch the recording</button>}{bad && <Note tone="bad">Could not load this recording.</Note>}</div>}
    </li>
  );
};

const Recorder: React.FC<{ task: PendingTask; onClose: () => void; onDone: (s: SpeakingSubmission) => void }> = ({ task, onClose, onDone }) => {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const [phase, setPhase] = useState<'ready' | 'recording' | 'recorded' | 'sending'>('ready');
  const [secs, setSecs] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => () => { stream.current?.getTracks().forEach((t) => t.stop()); }, []);
  useEffect(() => {
    if (phase !== 'recording') return undefined;
    const id = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [phase]);
  // The longest allowed answer ends by itself.
  useEffect(() => { if (phase === 'recording' && secs >= task.maxSeconds) rec.current?.stop(); }, [phase, secs, task.maxSeconds]);

  const start = async () => {
    setErr('');
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: VIDEO, audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      stream.current = st;
      if (video.current) { video.current.srcObject = st; video.current.muted = true; await video.current.play().catch(() => undefined); }
      chunks.current = [];
      const r = new MediaRecorder(st, { mimeType: pickMime() || undefined, ...REC_BITRATE });
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
      r.onstop = () => {
        const b = new Blob(chunks.current, { type: chunks.current[0]?.type || 'video/webm' });
        setBlob(b);
        st.getTracks().forEach((t) => t.stop());
        if (video.current) { video.current.srcObject = null; video.current.muted = false; video.current.src = URL.createObjectURL(b); }
        setPhase('recorded');
      };
      rec.current = r; setSecs(0); r.start(); setPhase('recording');
    } catch { setErr('Your browser did not allow the camera and microphone. Allow them for this site, then start again.'); }
  };
  const again = () => { setBlob(null); setSecs(0); setErr(''); setPhase('ready'); if (video.current) video.current.removeAttribute('src'); };
  const send = async () => {
    if (!blob) return;
    if (secs < task.minSeconds) { setErr(`Speak for at least ${task.minSeconds} seconds. This one was ${secs}.`); return; }
    setPhase('sending'); setErr('');
    try { onDone(await speakingApi.submit(task.taskId, task.dueDate, blob)); } catch (e: any) { setErr(e?.response?.data?.message || 'Could not send your recording. Try again; it is still here.'); setPhase('recorded'); }
  };
  const close = () => { if (phase !== 'recording' && phase !== 'sending') onClose(); };

  return (
    <Sheet title={task.title} sub={task.prompt} onClose={close} footer={<>
      {phase === 'ready' && <><button type="button" className="su-btn quiet" onClick={close}>Cancel</button><button type="button" className="su-btn" onClick={start}><Icon name="video" /> Start recording</button></>}
      {phase === 'recording' && <button type="button" className="su-btn" disabled={secs < 1} onClick={() => rec.current?.stop()}><Icon name="stop" /> Stop recording</button>}
      {phase === 'recorded' && <><button type="button" className="su-btn quiet" onClick={again}>Record again</button><button type="button" className="su-btn" onClick={send}>Send for review</button></>}
      {phase === 'sending' && <button type="button" className="su-btn" disabled>Scoring your answer. About 20 seconds.</button>}
    </>}>
      {task.instructions && <Note icon="lightbulb">{task.instructions}</Note>}
      <div className="sp-video">
        <video ref={video} playsInline controls={phase === 'recorded'} />
        {phase === 'ready' && <span>Your camera shows here when you start</span>}
        {phase === 'recording' && <b><i /> {mmss(secs)}</b>}
      </div>
      {phase === 'recording' && <Bar pct={(secs / task.maxSeconds) * 100} mark={(task.minSeconds / task.maxSeconds) * 100} tone={secs >= task.minSeconds ? 'ok' : ''} label={`${secs} seconds`} />}
      {err && <Note tone="bad">{err}</Note>}
      <p className="su-soft su-small">Speak for {task.minSeconds} to {task.maxSeconds} seconds.</p>
    </Sheet>
  );
};

const SpeakingPractice: React.FC = () => {
  const [todo, setTodo] = useState<PendingTask[] | null>(null);
  const [past, setPast] = useState<SpeakingSubmission[]>([]);
  const [top, setTop] = useState<LeaderRow[]>([]);
  const [me, setMe] = useState<MyStats | null>(null);
  const [active, setActive] = useState<PendingTask | null>(null);
  const [result, setResult] = useState<SpeakingSubmission | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const [p, h, l] = await Promise.all([speakingApi.myTasks(), speakingApi.mySubmissions(), speakingApi.leaderboard().catch(() => null)]);
      setTodo(p.pending); setPast(h); if (l) { setTop(l.top); setMe(l.me); }
    } catch { setTodo((t) => t || []); setErr('Could not load your speaking tasks. Refresh the page to try again.'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <Page>
      <Head title="Speaking practice" sub="Record a short answer to each task. An AI coach scores it and tells you what to work on." />
      {err && <Note tone="bad">{err}</Note>}
      {!todo ? <Loading rows={3} height={130} /> : <>
        {me && me.count > 0 && <Figures label="Your speaking so far" items={[
          { label: 'Average score', value: me.avg, pct: me.avg, tone: toneOf(me.avg) }, { label: 'Recordings', value: me.count }, { label: 'Streak', value: `${me.streak} ${me.streak === 1 ? 'week' : 'weeks'}` }, { label: 'Rank', value: me.rank || '—' }]} />}
        <div className={past.length || top.length ? 'su-split' : 'su-col'}>
        <Box title="To record" side={todo.length ? <span>{todo.length}</span> : undefined}>
          {!todo.length ? <Empty slim icon="circle-check" title="Nothing to record right now"><p>Your next speaking task shows here on its day.</p></Empty> : (
            <ul className="su-rows">
              {todo.map((t) => (
                <li key={t.taskId + t.dueDate} className="su-row sp-task">
                  <span className="su-row-main"><span className="su-row-t">{t.title}</span><span className="sp-prompt">{t.prompt}</span><span className="su-row-s"><span className={`su-due ${t.overdue || daysTo(t.dueDate) < 0 ? 'bad' : daysTo(t.dueDate) === 0 ? 'warn' : ''}`}>{t.overdue ? 'Overdue, was due' : 'Due'} {whenWord(t.dueDate).replace(/^(Today|Tomorrow|Yesterday)$/, (w) => w.toLowerCase())}</span>. {t.minSeconds} to {t.maxSeconds} seconds</span></span>
                  <button type="button" className="su-btn small" onClick={() => { setResult(null); setActive(t); }}><Icon name="video" /> Record</button>
                </li>
              ))}
            </ul>
          )}
        </Box>
        {(past.length > 0 || top.length > 0) && <div className="su-col">
        {past.length > 0 && <Box title="Your recordings"><ul className="su-rows">{past.map((s) => <HistoryRow key={s._id} s={s} />)}</ul></Box>}
        {top.length > 0 && (
          <Box title="Top speakers">
            <table className="su-table"><thead><tr><th>Rank</th><th>Name</th><th className="num">Recordings</th><th className="num">Average</th></tr></thead>
              <tbody>{top.slice(0, 5).map((r) => <tr key={r.rank}><td data-l="Rank">{r.rank}</td><td data-l="Name"><b>{r.name}</b></td><td data-l="Recordings" className="num">{r.count}</td><td data-l="Average" className="num">{r.avg}</td></tr>)}</tbody></table>
          </Box>
        )}
        </div>}
        </div>
      </>}
      {active && <Recorder task={active} onClose={() => setActive(null)} onDone={(s) => { setActive(null); setResult(s); load(); }} />}
      {result && <Sheet title={`You scored ${result.score?.overall ?? '—'} out of 100`} sub={result.taskTitle} onClose={() => setResult(null)} footer={<button type="button" className="su-btn" onClick={() => setResult(null)}>Done</button>}><Review s={result} /></Sheet>}
    </Page>
  );
};

export default SpeakingPractice;
