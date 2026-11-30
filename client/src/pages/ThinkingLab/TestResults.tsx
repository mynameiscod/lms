import React, { useEffect, useState } from 'react';
import './testResults.css';

/**
 * Every test case of a Thinking Lab coding question — hidden ones included, marked "hidden" — with
 * its input and expected output, and after a run what the student's code printed, whether it passed,
 * and the error it raised (compile error, traceback, time limit). Failed tests open by default.
 */

export interface TestCaseView { input: string; expectedOutput: string; hidden?: boolean }
export interface TestResultView { index: number; hidden?: boolean; passed: boolean; input?: string; expected?: string; actual?: string; error?: string }

const show = (s?: string) => (s === undefined || s === null || s === '' ? '(empty)' : s);

const TestResults: React.FC<{
  /** The question's test cases (shown before the first run). */
  cases?: TestCaseView[];
  /** A run's results, in test order. */
  results?: TestResultView[] | null;
  /** The first error the code raised (compile or run time). */
  error?: string | null;
  compileError?: string | null;
  title?: string;
}> = ({ cases = [], results, error, compileError, title = 'Test cases' }) => {
  const ran = !!results && results.length > 0;
  const rows: TestResultView[] = ran
    ? results!
    : cases.map((c, i) => ({ index: i, hidden: c.hidden, passed: false, input: c.input, expected: c.expectedOutput }));
  const [open, setOpen] = useState<Set<number>>(new Set());
  useEffect(() => {
    // After a run, open the failed tests; before one, open the first.
    setOpen(new Set(ran ? rows.filter((r) => !r.passed).slice(0, 3).map((r) => r.index) : rows.length ? [rows[0].index] : []));
  }, [results]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!rows.length && !compileError && !error) return null;
  const passed = rows.filter((r) => r.passed).length;
  const hiddenCount = rows.filter((r) => r.hidden).length;
  const toggle = (i: number) => setOpen((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; });
  const crashed = compileError || error;

  return (
    <div className="tr">
      <div className="tr-head">
        <b><i className="bi bi-list-check" aria-hidden /> {title}</b>
        {ran
          ? <span className={`tr-score ${passed === rows.length ? 'ok' : 'bad'}`}>{passed}/{rows.length} passed</span>
          : <span className="tr-note">{rows.length} test{rows.length === 1 ? '' : 's'}{hiddenCount ? ` · ${hiddenCount} hidden (shown so you know what is checked)` : ''}</span>}
      </div>

      {crashed && (
        <div className="tr-error" role="alert">
          <div className="tr-error-t"><i className="bi bi-bug-fill" aria-hidden /> {compileError ? 'Your code did not run (compile / syntax error)' : 'Your code raised an error'}</div>
          <pre>{compileError || error}</pre>
        </div>
      )}

      <ul className="tr-list">
        {rows.map((r) => {
          const isOpen = open.has(r.index);
          const state = !ran ? 'idle' : r.passed ? 'ok' : 'bad';
          return (
            <li key={r.index} className={`tr-case ${state}${isOpen ? ' open' : ''}`}>
              <button type="button" className="tr-case-head" onClick={() => toggle(r.index)} aria-expanded={isOpen}>
                <i className={`bi ${state === 'ok' ? 'bi-check-circle-fill' : state === 'bad' ? 'bi-x-circle-fill' : 'bi-circle'}`} aria-hidden />
                <span className="tr-case-name">Test {r.index + 1}</span>
                {r.hidden && <span className="tr-hidden"><i className="bi bi-eye-slash" aria-hidden /> hidden</span>}
                {ran && !r.passed && r.error && <span className="tr-err-tag">error</span>}
                <i className="bi bi-chevron-down tr-chev" aria-hidden />
              </button>
              {isOpen && (
                <div className="tr-case-body">
                  <div className="tr-io"><small>Input</small><pre>{show(r.input)}</pre></div>
                  <div className="tr-io"><small>Expected output</small><pre>{show(r.expected)}</pre></div>
                  {ran && <div className={`tr-io ${r.passed ? 'ok' : 'bad'}`}><small>Your output</small><pre>{show(r.actual)}</pre></div>}
                  {ran && r.error && <div className="tr-io err"><small>Error</small><pre>{r.error}</pre></div>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default TestResults;
