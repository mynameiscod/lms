import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import SplitWorkspace from '../../components/SplitWorkspace/SplitWorkspace';
import { confirmDialog } from '../../components/feedback/appFeedback';
import { codingPracticeApi, LearnerProblem, LearnerSetDetail, LearnerSubmission } from '../../api/problemSetApi';
import { pbError, PbCustomResult, PbJudgeResult } from '../../api/problemBankApi';
import { Markdown, Menu, VERDICT_LABEL, relTime } from '../ProblemBank/shared';
import { MONACO_LANG } from '../ProblemBank/templates';
import { dueInfo, languageName, topicNames } from './shared';
import { appZoom, Block, clamp, CustomResult, JudgeResult, readStore, Submitted, useFillHeight, verdictTone, writeStore } from './SolveParts';
import '../ProblemBank/ProblemBank.css';
import './codingPractice.css';

/**
 * The solve workspace for a problem in a set: the problem on the left, the editor on the right,
 * results under the editor. Run checks the examples; Submit is judged on every hidden test and
 * recorded. Code is kept per problem and language in the browser, so a refresh never loses work.
 */
const draftKey = (pid: string, lang: string) => `pb-code:${pid}:${lang}`;
/** At or below this width the problem and the code stack (codingPractice.css uses the same number). */
const STACK = 1024;
const DEFAULT_OUT = 48;

type LeftTab = 'desc' | 'hints' | 'subs' | 'editorial';
type OutTab = 'examples' | 'custom' | 'result';

const Solve: React.FC<{ base: string }> = ({ base }) => {
  const { setId, problemId } = useParams();
  const home = `${base}/${setId}`;
  const nav = useNavigate();
  const go = (id: string | null) => { if (id) nav(`${home}/${id}`); };

  const [p, setP] = useState<LearnerProblem | null>(null);
  const [list, setList] = useState<LearnerSetDetail | null>(null);
  const [err, setErr] = useState('');
  const [lang, setLang] = useState('');
  const [code, setCode] = useState('');
  const [left, setLeft] = useState<LeftTab>('desc');
  const [out, setOut] = useState<OutTab>('examples');
  const [stdin, setStdin] = useState<string | null>(null);
  const [busy, setBusy] = useState<'' | 'run' | 'custom' | 'submit'>('');
  const [runRes, setRunRes] = useState<PbJudgeResult | null>(null);
  const [customRes, setCustomRes] = useState<PbCustomResult | null>(null);
  const [subRes, setSubRes] = useState<Submitted | null>(null);
  /** The request itself failed (nothing written yet, runner offline): a message, not a verdict on the code. */
  const [notice, setNotice] = useState('');
  const [hints, setHints] = useState(0);
  const [ex, setEx] = useState(0);
  const [openSub, setOpenSub] = useState('');
  const [dark, setDark] = useState(() => readStore('cdp-editor-theme') !== 'light');
  // #root is drawn at 75% on laptops, so 18 there is the usual 13.5px on screen.
  const [font, setFont] = useState(() => Number(readStore('cdp-editor-font')) || Math.round(13.5 / appZoom()));
  const [outPct, setOutPct] = useState(() => clamp(Number(readStore('cdp-output-pct')) || DEFAULT_OUT, 15, 75));
  const saveTimer = useRef<any>();
  const rightRef = useRef<HTMLElement>(null);
  const outRef = useRef<HTMLDivElement>(null);
  const { ref: rootRef, height } = useFillHeight(!!p);

  const load = useCallback(() => {
    setErr('');
    codingPracticeApi.problem(setId!, problemId!).then((r) => {
      setP(r);
      const last = r.submissions[0]?.language;
      const pick = r.languages.find((l) => l.language === last) ? last : (r.languages[0]?.language || '');
      setLang((cur) => (cur && r.languages.some((l) => l.language === cur) ? cur : pick));
      setStdin((cur) => cur ?? r.samples[0]?.input ?? '');
    }).catch((e) => setErr(pbError(e, 'Could not open this problem.')));
  }, [setId, problemId]);
  useEffect(() => {
    setP(null); setRunRes(null); setSubRes(null); setCustomRes(null); setNotice(''); setHints(0); setEx(0); setOpenSub('');
    setStdin(null); setLeft('desc'); setOut('examples'); load();
  }, [load]);

  // The set's own list, for the problem picker, refreshed after each submission. The page works without it.
  const submissions = p?.submissions.length;
  useEffect(() => { if (setId) codingPracticeApi.set(setId).then(setList).catch(() => undefined); }, [setId, submissions]);

  // Restore this language's code: saved draft → last submission in it → starter.
  useEffect(() => {
    if (!p || !lang) return;
    const saved = readStore(draftKey(p._id, lang));
    const lastSub = p.submissions.find((s) => s.language === lang)?.code;
    setCode(saved ?? lastSub ?? p.languages.find((l) => l.language === lang)?.starterCode ?? '');
  }, [p, lang]);

  const keep = (v: string) => { clearTimeout(saveTimer.current); if (p) writeStore(draftKey(p._id, lang), v); };
  const onCode = (v: string) => { setCode(v); clearTimeout(saveTimer.current); saveTimer.current = setTimeout(() => keep(v), 400); };
  const replaceCode = async (next: string, title: string, confirmLabel: string) => {
    if (code.trim() && code !== next
      && !(await confirmDialog({ title, message: 'The code now in the editor will be replaced.', confirmLabel, danger: true }))) return;
    setCode(next); keep(next);
  };
  const reuse = (s: LearnerSubmission) => {
    if (s.language === lang) return replaceCode(s.code, 'Use this code in the editor?', 'Replace my code');
    keep(code); writeStore(draftKey(p!._id, s.language), s.code); setLang(s.language);
  };

  const begin = (kind: 'run' | 'custom' | 'submit') => {
    setBusy(kind); setOut(kind === 'custom' ? 'custom' : 'result');
    setRunRes(null); setCustomRes(null); setSubRes(null); setNotice(''); keep(code);
  };
  const run = async (mode: 'samples' | 'custom') => {
    if (!p || busy || !lang) return;
    begin(mode === 'custom' ? 'custom' : 'run');
    try {
      const body = { language: lang, code, mode, stdin: stdin || '' };
      const r = await codingPracticeApi.run(setId!, problemId!, body);
      setRunRes(r.result || null); setCustomRes(r.custom || null);
    } catch (e) { setNotice(pbError(e, 'Your code could not be run. Try again.')); }
    setBusy('');
  };

  const overdue = !!(p?.set.dueAt && new Date(p.set.dueAt).getTime() < Date.now());
  // Staff preview a set whatever its dates; the server allows the same.
  const locked = !p || list?.isStaff ? ''
    : p.set.status === 'closed' ? 'This set is closed, so new submissions are not accepted.'
      : overdue && !p.set.allowLate ? 'The due date has passed, so new submissions are not accepted.' : '';
  const submit = async () => {
    if (!p || busy || !lang || locked) return;
    begin('submit');
    try {
      const r = await codingPracticeApi.submit(setId!, problemId!, { language: lang, code });
      setSubRes(r);
      if (r.recorded) load();
    } catch (e) { setNotice(pbError(e, 'Your code could not be submitted. Try again.')); }
    setBusy('');
  };

  // On a phone the result is below the editor: bring it into view once there is one.
  useEffect(() => {
    if (!busy && (runRes || subRes || notice) && window.matchMedia(`(max-width: ${STACK}px)`).matches) outRef.current?.scrollIntoView({ block: 'start' });
  }, [busy, runRes, subRes, notice]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key !== 'Enter') return;
      // Captured before the editor sees it: there Ctrl+Enter would also insert a line.
      e.preventDefault(); e.stopPropagation();
      if (e.shiftKey) submit(); else run(out === 'custom' ? 'custom' : 'samples');
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  });

  const setOutput = (v: number) => { const n = clamp(Math.round(v), 15, 75); setOutPct(n); writeStore('cdp-output-pct', String(n)); };
  const dragOutput = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!(e.buttons & 1) || !rightRef.current) return;
    const r = rightRef.current.getBoundingClientRect();
    setOutput(((r.bottom - e.clientY) / r.height) * 100);
  };
  const changeFont = (by: number) => { const n = clamp(font + by, 11, 28); setFont(n); writeStore('cdp-editor-font', String(n)); };

  if (err) {
    return (
      <div className="pb-root cdp"><div className="cdp-page">
        <button type="button" className="cdp-back" onClick={() => nav(home)}><i className="fa-solid fa-arrow-left" aria-hidden /> Back to the set</button>
        <div className="cdp-note bad" role="alert">{err}</div>
      </div></div>
    );
  }
  if (!p) return <div className="pb-root cdp"><div className="cdp-page"><div className="cdp-skeleton tall" aria-label="Loading problem" /></div></div>;

  const solved = p.submissions.some((s) => s.verdict === 'AC');
  const res = subRes?.result || runRes;
  const due = solved ? null : dueInfo(p.set.dueAt, p.set.allowLate);
  const sample = p.samples[ex];
  const starter = p.languages.find((l) => l.language === lang)?.starterCode || '';

  const leftTabs: { key: LeftTab; label: string; extra?: React.ReactNode }[] = [
    { key: 'desc', label: 'Problem' },
    ...(p.hints.length ? [{ key: 'hints' as const, label: 'Hints', extra: <em>{p.hints.length}</em> }] : []),
    { key: 'subs', label: 'Submissions', extra: p.submissions.length ? <em>{p.submissions.length}</em> : null },
    { key: 'editorial', label: 'Solution', extra: !solved && !p.editorial ? <i className="fa-solid fa-lock" role="img" aria-label="Locked" /> : null },
  ];
  const outTabs: { key: OutTab; label: string }[] = [{ key: 'examples', label: 'Examples' }, { key: 'custom', label: 'My own input' }, { key: 'result', label: 'Result' }];

  const afterPass = !subRes
    ? !locked && <button type="button" className="cdp-btn small" onClick={submit}>Submit it</button>
    : p.set.nextId
      ? <button type="button" className="cdp-btn small" onClick={() => go(p.set.nextId)}>Next problem <i className="fa-solid fa-arrow-right" aria-hidden /></button>
      : <button type="button" className="cdp-btn small" onClick={() => nav(home)}>Back to the set</button>;

  const problemPane = (
    <section className="cdp-panel" aria-label="Problem">
      <div className="cdp-tabs" role="tablist" aria-label="Problem">
        {leftTabs.map((t) => <button key={t.key} type="button" role="tab" aria-selected={left === t.key} className={left === t.key ? 'on' : ''} onClick={() => setLeft(t.key)}>{t.label} {t.extra}</button>)}
      </div>
      <div className="cdp-pane">
        {left === 'desc' && (
          <>
            <h1>{p.title}</h1>
            <div className="cdp-facts">
              <span className={`cdp-diff ${p.difficulty}`}>{p.difficulty}</span>
              <span>{p.marks} marks</span>
              {solved && <span className="ok"><i className="fa-solid fa-circle-check" aria-hidden /> Solved</span>}
              {topicNames(p.topics).map((t) => <span key={t}>{t}</span>)}
            </div>
            {!!p.companies.length && <p className="cdp-fine">Asked at {p.companies.join(', ')}</p>}
            <Markdown text={p.statement} />
            {p.inputFormat && <><h2>Input</h2><Markdown text={p.inputFormat} /></>}
            {p.outputFormat && <><h2>Output</h2><Markdown text={p.outputFormat} /></>}
            {p.samples.map((t, i) => (
              <div key={i} className="cdp-example">
                <h2>{p.samples.length > 1 ? `Example ${i + 1}` : 'Example'}</h2>
                <div className="cdp-pair"><Block label="Input" text={t.input} copy /><Block label="Output" text={t.expectedOutput} copy /></div>
                {t.explanation && <p><b>Why:</b> {t.explanation}</p>}
              </div>
            ))}
            {p.constraints && <><h2>Constraints</h2><Markdown text={p.constraints} /></>}
            <p className="cdp-fine">Each test allows {((p.limits?.timeMs || 2000) / 1000).toLocaleString('en-IN')} seconds and {p.limits?.memoryMb || 256} MB of memory.</p>
          </>
        )}
        {left === 'hints' && (
          <>
            <p>Try it yourself for a few minutes first, then open one hint at a time.</p>
            {p.hints.slice(0, hints).map((h, i) => <div key={i} className="cdp-hint"><b>Hint {i + 1}</b><Markdown text={h} /></div>)}
            {hints < p.hints.length && <button type="button" className="cdp-btn quiet small" onClick={() => setHints(hints + 1)}><i className="fa-regular fa-lightbulb" aria-hidden /> Show hint {hints + 1} of {p.hints.length}</button>}
          </>
        )}
        {left === 'subs' && !p.submissions.length && <div className="cdp-empty slim"><h2>No submissions yet</h2><p>Every submission is listed here. Your best score is the one that counts.</p></div>}
        {left === 'subs' && !!p.submissions.length && (
          <ul className="cdp-subs">
            {p.submissions.map((s) => (
              <li key={s._id}>
                <button type="button" aria-expanded={openSub === s._id} onClick={() => setOpenSub(openSub === s._id ? '' : s._id)}>
                  <b className={verdictTone(s.verdict)}>{VERDICT_LABEL[s.verdict] || s.verdict}</b>
                  <span>{s.passed}/{s.total} tests</span><span>{s.score}/{s.maxScore} marks</span><span>{languageName(s.language)}</span>
                  <span className="when">{relTime(s.createdAt)}{s.late ? ' · late' : ''}</span>
                  <i className={`fa-solid fa-chevron-${openSub === s._id ? 'up' : 'down'}`} aria-hidden />
                </button>
                {openSub === s._id && <div className="cdp-sub-code"><pre>{s.code}</pre><button type="button" className="cdp-btn quiet small" onClick={() => reuse(s)}>Use this code in the editor</button></div>}
              </li>
            ))}
          </ul>
        )}
        {left === 'editorial' && (p.editorial ? <Markdown text={p.editorial} /> : (
          <div className="cdp-empty slim">
            <h2>{solved ? 'No written solution for this problem' : 'Opens after you solve it'}</h2>
            <p>{solved ? 'Try it again in another language, or make your code shorter.' : 'Pass every test once and the explained solution appears here.'}</p>
          </div>
        ))}
      </div>
    </section>
  );

  const codePane = (
    <section className={`cdp-panel cdp-code${dark ? ' dark' : ''}`} ref={rightRef} aria-label="Code">
      <div className="cdp-tools">
        <select value={lang} onChange={(e) => { keep(code); setLang(e.target.value); }} aria-label="Language">
          {p.languages.map((l) => <option key={l.language} value={l.language}>{languageName(l.language)}</option>)}
        </select>
        <button type="button" className="cdp-icon" onClick={() => changeFont(-1)} aria-label="Smaller code text" title="Smaller text"><span className="a small">A</span></button>
        <button type="button" className="cdp-icon" onClick={() => changeFont(1)} aria-label="Larger code text" title="Larger text"><span className="a">A</span></button>
        <button type="button" className="cdp-icon" onClick={() => { writeStore('cdp-editor-theme', dark ? 'light' : 'dark'); setDark(!dark); }} aria-label={dark ? 'Use the light editor' : 'Use the dark editor'} title={dark ? 'Light editor' : 'Dark editor'}><i className={`fa-solid ${dark ? 'fa-sun' : 'fa-moon'}`} aria-hidden /></button>
        <button type="button" className="cdp-icon" onClick={() => replaceCode(starter, 'Reset to the starter code?', 'Reset code')} aria-label="Reset to the starter code" title="Reset to the starter code"><i className="fa-solid fa-rotate-left" aria-hidden /></button>
        <div className="cdp-run">
          <button type="button" className="cdp-btn quiet small" disabled={!!busy || !lang} onClick={() => run('samples')} title="Run the examples (Ctrl+Enter)">
            {busy === 'run' ? <span className="pb-spinner" /> : <i className="fa-solid fa-play" aria-hidden />} Run</button>
          <button type="button" className="cdp-btn small" disabled={!!busy || !lang || !!locked} onClick={submit} title={locked || 'Check every test and record your score (Ctrl+Shift+Enter)'}>
            {busy === 'submit' && <span className="pb-spinner" />} Submit</button>
        </div>
      </div>
      {locked && <div className="cdp-note warn flat">{locked} You can still run your code.</div>}
      <div className="cdp-editor">
        <Editor height="100%" language={MONACO_LANG[lang] || 'plaintext'} value={code} onChange={(v) => onCode(v || '')} theme={dark ? 'vs-dark' : 'light'}
          options={{ minimap: { enabled: false }, fontSize: font, lineHeight: 1.55, scrollBeyondLastLine: false, automaticLayout: true, tabSize: lang === 'python' ? 4 : 2, padding: { top: 14 }, overviewRulerLanes: 0, hideCursorInOverviewRuler: true }} />
      </div>
      <div className="cdp-grip" role="separator" aria-orientation="horizontal" tabIndex={0} aria-label="Resize the results. Use the up and down arrow keys."
        aria-valuemin={15} aria-valuemax={75} aria-valuenow={outPct}
        onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={dragOutput} onDoubleClick={() => setOutput(DEFAULT_OUT)}
        onKeyDown={(e) => { const by = e.key === 'ArrowUp' ? 5 : e.key === 'ArrowDown' ? -5 : 0; if (by) { e.preventDefault(); setOutput(outPct + by); } }} />
      <div className="cdp-out" ref={outRef} style={{ '--cdp-out': `${outPct}%` } as React.CSSProperties}>
        <div className="cdp-tabs" role="tablist" aria-label="Results">
          {outTabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={out === t.key} className={out === t.key ? 'on' : ''} onClick={() => setOut(t.key)}>
              {t.label}{t.key === 'result' && res && !busy && <i className={`cdp-dot ${verdictTone(res.verdict)}`} aria-hidden />}
            </button>
          ))}
        </div>
        <div className="cdp-pane" aria-live="polite">
          {out === 'examples' && !sample && <p>This problem has no examples.</p>}
          {out === 'examples' && sample && (
            <>
              {p.samples.length > 1 && <div className="cdp-cases">{p.samples.map((_, i) => <button type="button" key={i} className={ex === i ? 'on' : ''} aria-pressed={ex === i} onClick={() => setEx(i)}>Example {i + 1}</button>)}</div>}
              <div className="cdp-pair"><Block label="Input" text={sample.input} /><Block label="Expected output" text={sample.expectedOutput} /></div>
            </>
          )}
          {out === 'custom' && (
            <>
              <label className="cdp-label" htmlFor="cdp-stdin">Type any input and run your code on it. Nothing is recorded.</label>
              <textarea id="cdp-stdin" rows={3} value={stdin || ''} onChange={(e) => setStdin(e.target.value)} spellCheck={false} />
              <button type="button" className="cdp-btn quiet small" disabled={!!busy || !lang} onClick={() => run('custom')}>
                {busy === 'custom' ? <span className="pb-spinner" /> : <i className="fa-solid fa-play" aria-hidden />} Run with this input</button>
              {notice && <div className="cdp-note warn" role="alert">{notice}</div>}
              {customRes && <CustomResult r={customRes} />}
            </>
          )}
          {out === 'result' && (
            busy ? <p className="cdp-wait"><span className="pb-spinner" /> {busy === 'submit' ? 'Checking every test…' : 'Running…'}</p>
              : notice ? <div className="cdp-note warn" role="alert">{notice}</div>
                : res ? <JudgeResult res={res} sub={subRes} action={afterPass} />
                  : <div className="cdp-empty slim"><h2>Nothing run yet</h2><p><b>Run</b> tries the examples. <b>Submit</b> checks every test and records your score.</p></div>
          )}
        </div>
      </div>
    </section>
  );

  return (
    <div className="pb-root cdp cdp-solve" ref={rootRef} style={height ? ({ '--cdp-h': `${height}px` } as React.CSSProperties) : undefined}>
      <nav className="cdp-bar" aria-label="Problems">
        <button type="button" className="cdp-back" onClick={() => nav(home)}><i className="fa-solid fa-arrow-left" aria-hidden /> <span>{p.set.title}</span></button>
        <div className="cdp-nav">
          <button type="button" className="cdp-icon" disabled={!p.set.prevId} onClick={() => go(p.set.prevId)} aria-label="Previous problem" title="Previous problem"><i className="fa-solid fa-chevron-left" aria-hidden /></button>
          {list && (
            <Menu trigger={<button type="button" className="cdp-picker">Problem {p.set.position} of {p.set.count} <i className="fa-solid fa-chevron-down" aria-hidden /></button>}>
              {(close) => (
                <div className="cdp-menu">
                  {list.problems.filter((x) => !x.missing).map((x) => (
                    <button type="button" key={x._id} className={x._id === p._id ? 'on' : ''} onClick={() => { close(); go(x._id); }}>
                      <i className={x.status === 'solved' ? 'fa-solid fa-circle-check ok' : x.status === 'attempted' ? 'fa-solid fa-circle-half-stroke warn' : 'fa-regular fa-circle'} aria-hidden />
                      <span>{x.order}. {x.title}</span><em className={`cdp-diff ${x.difficulty}`}>{x.difficulty}</em>
                    </button>
                  ))}
                </div>
              )}
            </Menu>
          )}
          <button type="button" className="cdp-icon" disabled={!p.set.nextId} onClick={() => go(p.set.nextId)} aria-label="Next problem" title="Next problem"><i className="fa-solid fa-chevron-right" aria-hidden /></button>
        </div>
        {due && <span className={`cdp-due ${due.tone}`} title={due.full}><i className="fa-regular fa-clock" aria-hidden /> {due.text}</span>}
      </nav>
      <SplitWorkspace storageKey="cdp-solve" className="cdp-work" stackBelow={STACK} defaultPct={44} leftLabel="Problem" rightLabel="Code" left={problemPane} right={codePane} />
    </div>
  );
};

export default Solve;
