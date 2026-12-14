import React, { useEffect, useRef, useState } from 'react';
import { PbCustomResult, PbJudgeResult } from '../../api/problemBankApi';
import { VERDICT_LABEL } from '../ProblemBank/shared';

/** Pieces of the solve workspace (Solve.tsx) that hold no page state. */

export const readStore = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
export const writeStore = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage full or blocked */ } };
export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export const appZoom = () => Number(getComputedStyle(document.getElementById('root') || document.documentElement).getPropertyValue('--app-zoom')) || 1;
export const verdictTone = (v: string) => (v === 'AC' || v === 'OK' ? 'ok' : v === 'BUSY' ? 'warn' : 'bad');

export type Submitted = { result: PbJudgeResult; recorded: boolean; late?: boolean; firstAccept?: boolean; reward?: { xp: number } | null };

/**
 * The workspace fills the window from wherever it starts. The LMS layout, the CareerPilot shell and
 * the demo shell have headers of different heights, so this is measured, not written in CSS.
 */
export function useFillHeight(on: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useEffect(() => {
    if (!on) return;
    const fit = () => {
      const top = ref.current?.getBoundingClientRect().top;
      if (top === undefined || top < 0) return; // scrolled: the last measurement still holds
      setHeight(Math.max(560, Math.floor((window.innerHeight - top) / appZoom())));
    };
    fit();
    window.addEventListener('resize', fit);
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    ro?.observe(document.body);
    return () => { window.removeEventListener('resize', fit); ro?.disconnect(); };
  }, [on]);
  return { ref, height };
}

/** A labelled piece of input or output, exactly as the program reads or prints it. */
export const Block: React.FC<{ label: string; text?: string; tone?: 'bad' | 'diff'; copy?: boolean }> = ({ label, text, tone, copy }) => {
  const [done, setDone] = useState(false);
  const onCopy = () => {
    navigator.clipboard?.writeText(text || '').then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }).catch(() => undefined);
  };
  return (
    <div className={`cdp-block ${tone || ''}`}>
      <div className="k"><span>{label}</span>
        {copy && <button type="button" onClick={onCopy}><i className={`fa-${done ? 'solid fa-check' : 'regular fa-copy'}`} aria-hidden /> {done ? 'Copied' : 'Copy'}</button>}
      </div>
      <pre>{text || '(empty)'}</pre>
    </div>
  );
};

export const CustomResult: React.FC<{ r: PbCustomResult }> = ({ r }) => (
  <div className="cdp-after">
    {r.verdict !== 'OK' && <div className={`cdp-verdict ${verdictTone(r.verdict)}`}><b>{VERDICT_LABEL[r.verdict] || r.verdict}</b></div>}
    {(r.output || !r.error) && <Block label={`Your output${r.timeMs ? ` · ${r.timeMs} ms` : ''}`} text={r.output || '(no output)'} />}
    {r.error && <Block label="Error" text={r.error} tone="bad" />}
  </div>
);

/** The verdict on a run of the examples, or on a submission checked against every test. */
export const JudgeResult: React.FC<{
  res: PbJudgeResult; sub: Submitted | null;
  /** What to offer once the code passes: submit it, or go to the next problem. */
  action?: React.ReactNode;
}> = ({ res, sub, action }) => {
  const [sel, setSel] = useState(0);
  // Open on the first case that failed: that is the one worth reading.
  useEffect(() => { setSel(Math.max(0, res.cases.findIndex((c) => !c.passed))); }, [res]);
  const c = res.cases[sel];
  const hidden = res.cases.filter((x) => !x.isSample);
  const label = res.verdict === 'AC' ? (sub ? 'Solved' : 'Examples passed') : VERDICT_LABEL[res.verdict] || res.verdict;
  return (
    <>
      <div className={`cdp-verdict ${verdictTone(res.verdict)}`}>
        <div>
          <b>{label}</b>
          <span>{res.passed} of {res.total} {sub ? 'tests' : 'examples'} passed{sub ? ` · ${res.score} / ${res.maxScore} marks` : ''}{sub?.firstAccept && sub.reward ? ` · +${sub.reward.xp} XP` : ''}</span>
        </div>
        {res.verdict === 'AC' && action}
      </div>
      {sub?.late && <div className="cdp-note warn">Submitted after the due date, so it is marked late.</div>}
      {sub && !sub.recorded && <div className="cdp-note warn">The code runner was busy, so this was not counted. Please submit again.</div>}
      {res.compileError ? <Block label="Your code did not compile" text={res.compileError} tone="bad" /> : (
        <>
          <div className="cdp-cases">
            {res.cases.map((x, i) => (
              <button type="button" key={i} className={`${x.passed ? 'pass' : 'fail'} ${sel === i ? 'on' : ''}`} aria-pressed={sel === i} onClick={() => setSel(i)}>
                <i className={`fa-solid ${x.passed ? 'fa-check' : 'fa-xmark'}`} role="img" aria-label={x.passed ? 'Passed' : 'Failed'} /> {x.isSample ? 'Example' : 'Test'} {i + 1}
              </button>
            ))}
          </div>
          {c && c.input !== undefined && (
            <>
              <div className="cdp-pair">
                <Block label="Expected output" text={c.expectedOutput} />
                <Block label="Your output" text={c.output || '(no output)'} tone={c.passed ? undefined : 'diff'} />
              </div>
              <Block label="Input" text={c.input} />
            </>
          )}
          {c && c.input === undefined && (
            <p className="cdp-fine">
              {c.passed ? `Test ${sel + 1} is hidden, and your code passed it.`
                : `Test ${sel + 1} is hidden. Your code passes ${hidden.filter((x) => x.passed).length} of ${hidden.length} hidden tests. Check very small, very large and repeated values.`}
            </p>
          )}
          {c?.error && <Block label="Error" text={c.error} tone="bad" />}
        </>
      )}
    </>
  );
};
