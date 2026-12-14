import React, { useEffect } from 'react';
import SplitWorkspace from '../../components/SplitWorkspace/SplitWorkspace';
import ShareOnLinkedIn from '../../components/common/ShareOnLinkedIn';
import { Assignment, AssignmentType, ProgrammingLanguage, Submission, TestResult } from '../../api/assignmentApi';
import { Bar, Box, Empty, Figures, Head, Icon, Loading, Note, Page, Tabs, clock, daysTo, longDay, whenWord } from '../../components/studentUi';
import { languageName } from '../LmsCodingPractice/shared';
import { briefHtml } from '../assignments/briefHtml';
import WebDesignPanel from '../assignments/web/WebDesignPanel';
import './assignmentWork.css';

/**
 * How an LMS student sees an assignment: the brief before they start, the workspace, and the page
 * after they submit. All the state and every request live in pages/assignments/AssignmentWorkspace,
 * which CareerPilot shares; this only draws them.
 */

type Hint = { text: string; language: 'en' | 'te' };
export interface WorkView {
  assignment: Assignment | null; submission: Submission | null; loading: boolean; error: string | null; clearError: () => void;
  previewMode: boolean; exitLabel: string; onExit: () => void; phase: 'brief' | 'work' | 'submitted';
  starting: boolean; onStart: () => void; canRetry: boolean; attemptLimit: number; retrying: boolean; onRetry: () => void; onResult: () => void;
  timeRemaining: number | null; timeText: string; lastSaved: Date | null; saving: boolean; onSave: () => void; running: boolean; onRun: () => void; submitting: boolean; onSubmit: () => void;
  tab: 'instructions' | 'output'; setTab: (t: 'instructions' | 'output') => void; hiddenTests: number; noSelect: boolean;
  language: ProgrammingLanguage; setLanguage: (l: ProgrammingLanguage) => void; editor: () => React.ReactNode;
  testResults: TestResult[]; output: string; consoleOutput: string | null; runtimeError: string | null;
  hintLanguage: 'en' | 'te'; setHintLanguage: (l: 'en' | 'te') => void; hintError: string | null; hintsUsed: number; maxHints: number;
  conceptHints: Hint[]; conceptHintLoading: boolean; onConceptHint: () => void; hintsByTestCase: Record<number, Hint[]>; hintLoadingIndex: number | null; onHint: (i: number) => void;
  mcqAnswers: Record<number, number>; setMcqAnswers: (a: Record<number, number>) => void; theoryAnswer: string; setTheoryAnswer: (s: string) => void; onPasteBlocked: (e: React.ClipboardEvent) => void;
  uploading: boolean; onUpload: (f: FileList | null) => void; onRemoveFile: (name: string) => void; securityLayer: React.ReactNode;
}

/** The server marks unanswered questions with an empty choice, so count only real ones. */
const answered = (a: Record<number, number>) => Object.values(a).filter((x) => typeof x === 'number' && x >= 0).length;

/**
 * The server saves code as it is written, but a written or multiple choice answer reaches it only on
 * submit. Those are kept in the browser until then, so a refresh does not lose them.
 */
const useDraft = (v: WorkView) => {
  const { assignment: a, submission: s, phase, previewMode, theoryAnswer, mcqAnswers, setTheoryAnswer, setMcqAnswers } = v;
  const key = a && s && !previewMode && !isCode(a) && a.type !== AssignmentType.WEB ? `aw-draft:${s._id}` : '';
  useEffect(() => {
    if (!key) return;
    try {
      if (phase === 'submitted') { localStorage.removeItem(key); return; }
      const d = JSON.parse(localStorage.getItem(key) || 'null');
      if (d?.text && !theoryAnswer) setTheoryAnswer(d.text);
      if (d?.mcq && Object.keys(d.mcq).length && !answered(mcqAnswers)) setMcqAnswers(d.mcq);
    } catch { /* storage unavailable */ }
    // Restores once, when the attempt opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, phase]);
  useEffect(() => {
    if (!key || phase !== 'work' || (!theoryAnswer && !answered(mcqAnswers))) return;
    try { localStorage.setItem(key, JSON.stringify({ text: theoryAnswer, mcq: mcqAnswers })); } catch { /* storage unavailable */ }
  }, [key, phase, theoryAnswer, mcqAnswers]);
};

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const isCode = (a: Assignment) => a.type === AssignmentType.CODING || a.type === AssignmentType.SQL;
const hasText = (html?: string) => !!(html || '').replace(/<[^>]*>|&nbsp;/g, '').trim();
const Rich: React.FC<{ html?: string }> = ({ html }) => <div className="rich-content aw-rich" dangerouslySetInnerHTML={{ __html: briefHtml(html || '') }} />;
const Out: React.FC<{ label: string; text: string; tone?: string }> = ({ label, text, tone = '' }) => <div className={`aw-out ${tone}`}><span>{label}</span><pre>{text}</pre></div>;

const Examples: React.FC<{ a: Assignment }> = ({ a }) => (
  <>{(a.testCases || []).filter((t) => !t.isHidden).map((t, i) => (
    <div key={i} className="aw-example"><h4>Example {i + 1}{t.description && <span>{t.description}</span>}</h4><div className="aw-io"><Out label="Input" text={t.input || 'No input'} /><Out label="Expected output" text={t.expectedOutput} /></div></div>
  ))}</>
);

/* Where expected and actual output part ways. */
const firstDifference = (r: TestResult) => {
  const lines = (s?: string) => (s || '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, ''));
  const e = lines(r.expectedOutput), a = lines(r.actualOutput);
  for (let i = 0; i < Math.max(e.length, a.length); i++) if ((e[i] ?? '') !== (a[i] ?? '')) return { line: i + 1, want: e[i] ?? '', got: a[i] ?? '' };
  return null;
};

const Hints: React.FC<{ v: WorkView; items: Hint[]; busy: boolean; ask: () => void; first: string; intro?: string }> = ({ v, items, busy, ask, first, intro }) => (
  <div className="aw-hint">
    {!items.length && intro && <p>{intro}</p>}
    {items.map((h, i) => <div key={i}><b>Hint {i + 1}</b><p>{h.text}</p></div>)}
    <footer>
      <div role="group" aria-label="Hint language">{([['en', 'English'], ['te', 'తెలుగు']] as ['en' | 'te', string][]).map(([k, t]) => <button key={k} type="button" aria-pressed={v.hintLanguage === k} onClick={() => v.setHintLanguage(k)}>{t}</button>)}</div>
      {v.hintsUsed >= v.maxHints ? <span>You used all {v.maxHints} hints</span> : <><button type="button" className="su-btn small quiet" disabled={busy} onClick={ask}><Icon name="lightbulb" /> {busy ? 'Thinking…' : items.length ? 'Another hint' : first}</button><span>{v.maxHints - v.hintsUsed} left</span></>}
    </footer>
  </div>
);

const Results: React.FC<{ v: WorkView }> = ({ v }) => {
  if (v.running) return <Empty slim icon="hourglass-half" title="Running your code"><p>This takes a few seconds.</p></Empty>;
  const compile = v.output.startsWith('Compilation Error');
  const passed = v.testResults.filter((r) => r.passed).length;
  if (v.consoleOutput === null && !v.output && !v.testResults.length) return <Empty slim icon="play" title="Nothing has run yet"><p>Press Run to try your code on the examples.</p></Empty>;
  return (
    <div className="aw-results">
      {v.output ? <section><Note tone="bad" icon="triangle-exclamation"><b>{compile ? 'Your code did not compile.' : 'Your code did not run.'}</b>{compile && ' Look at the line number below first.'}</Note><Out label="Message" text={v.output.replace('Compilation Error:\n\n', '').replace('Error: ', '')} tone="bad" /></section>
        : v.testResults.length > 0 && <div className={`aw-verdict ${passed === v.testResults.length ? 'ok' : 'bad'}`}><b>{passed} of {v.testResults.length}</b><span>{passed === v.testResults.length ? 'Every test passed.' : `${plural(v.testResults.length - passed, 'test')} gave a different answer.`}</span></div>}
      {v.hintError && <Note tone="bad">{v.hintError}</Note>}
      {!v.output && v.testResults.map((r, i) => {
        const diff = !r.passed && !r.error ? firstDifference(r) : null;
        return (
          <details key={i} className="aw-test" open={!r.passed}>
            <summary><Icon name={r.passed ? 'circle-check' : 'circle-xmark'} /><b>Test {i + 1}</b><span className={`su-tag ${r.passed ? 'ok' : 'bad'}`}>{r.passed ? 'Passed' : 'Failed'}</span><small>{r.executionTime} ms</small></summary>
            <div className="aw-io">{r.input && <Out label="Input" text={r.input} />}<Out label="Expected" text={r.expectedOutput || 'Nothing'} /><Out label="Yours" text={r.actualOutput || 'Nothing printed'} tone={r.passed ? '' : 'bad'} /></div>
            {!r.passed && !r.error && !(r.actualOutput || '').trim() ? <Note tone="warn">Your program printed nothing. Read the input, then print the answer.</Note>
              : diff && (r.expectedOutput || '').trim() ? <Note tone="warn">First difference on line {diff.line}. Expected <code>{JSON.stringify(diff.want)}</code>, got <code>{JSON.stringify(diff.got)}</code>.</Note> : null}
            {r.error && <Out label="Error" text={r.error} tone="bad" />}
            {v.assignment?.enableHints && !r.passed && <Hints v={v} items={v.hintsByTestCase[i] || []} busy={v.hintLoadingIndex === i} ask={() => v.onHint(i)} first="Get a hint" />}
          </details>
        );
      })}
      {v.consoleOutput !== null && <section><Out label="What your program printed" text={v.consoleOutput.trim() ? v.consoleOutput : 'Nothing printed'} />{v.runtimeError && <Out label="Error" text={v.runtimeError} tone="bad" />}</section>}
    </div>
  );
};

const Task: React.FC<{ v: WorkView }> = ({ v }) => {
  const a = v.assignment!;
  return (
    <div className="aw-task">
      {hasText(a.description) && <Rich html={a.description} />}
      {hasText(a.instructions) && <section><h3>Instructions</h3><Rich html={a.instructions} /></section>}
      {isCode(a) && a.testCases.length + v.hiddenTests > 0 && <section><h3>{a.testCases.some((t) => !t.isHidden) ? 'Examples' : 'Tests'}</h3><Examples a={a} />{v.hiddenTests > 0 && <Note icon="lock">{plural(v.hiddenTests, 'more test')} you cannot see {v.hiddenTests === 1 ? 'runs' : 'run'} when you submit.</Note>}</section>}
      {a.enableHints && isCode(a) && <section><h3>Not sure what it asks?</h3>{v.hintError && <Note tone="bad">{v.hintError}</Note>}<Hints v={v} items={v.conceptHints} busy={v.conceptHintLoading} ask={v.onConceptHint} first="Explain this problem" intro="AI explains the main idea with a small example. It does not write code for you." /></section>}
      {!isCode(a) && !hasText(a.description) && !hasText(a.instructions) && <p className="su-soft">There is no extra text for this one. Your work goes on the other side.</p>}
    </div>
  );
};

const Answer: React.FC<{ v: WorkView }> = ({ v }) => {
  const a = v.assignment!;
  if (isCode(a)) return (
    <div className="aw-pane aw-code">
      {a.allowedLanguages.length > 0 && <div className="aw-langs" role="group" aria-label="Language">{a.allowedLanguages.map((l) => <button key={l} type="button" aria-pressed={v.language === l} onClick={() => v.setLanguage(l)}>{languageName(l)}</button>)}</div>}
      <div className="aw-editor">{v.editor()}</div>
    </div>
  );
  if (a.type === AssignmentType.MCQ) {
    const done = answered(v.mcqAnswers), all = a.mcqQuestions.length;
    return (
      <div className="aw-pane"><div className="aw-scroll">
        {a.mcqQuestions.map((q, i) => (
          <fieldset key={i} className="aw-q"><legend><span>Question {i + 1} of {all}, {plural(q.points, 'point')}</span>{q.question}</legend>
            {q.options.map((o, k) => <label key={k} className={v.mcqAnswers[i] === k ? 'on' : ''}><input type="radio" name={`q${i}`} checked={v.mcqAnswers[i] === k} onChange={() => v.setMcqAnswers({ ...v.mcqAnswers, [i]: k })} /><span>{o.text}</span></label>)}
          </fieldset>
        ))}
      </div><footer className="aw-count"><b>{done} of {all} answered</b><Bar pct={(done / Math.max(1, all)) * 100} tone={done === all ? 'ok' : ''} label={`${done} of ${all} answered`} /></footer></div>
    );
  }
  if (a.type === AssignmentType.FILE_UPLOAD) return (
    <div className="aw-pane"><div className="aw-scroll aw-write">
      <h3>Your files</h3>
      <label className={`aw-drop ${v.uploading ? 'busy' : ''}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!v.uploading) v.onUpload(e.dataTransfer.files); }}>
        <input type="file" multiple disabled={v.uploading} onChange={(e) => { v.onUpload(e.target.files); e.target.value = ''; }} />
        <Icon name="file-arrow-up" /><b>{v.uploading ? 'Uploading…' : 'Choose files, or drop them here'}</b><span>Documents, images, zip files or code. Up to 10 files, 25 MB each.</span>
      </label>
      {!!v.submission?.uploadedFiles?.length && <ul className="su-rows">{v.submission.uploadedFiles.map((f) => <li key={f.filename} className="su-row"><span className="su-ic"><Icon name="file" /></span><span className="su-row-main"><span className="su-row-t">{f.originalName}</span><span className="su-row-s">{(f.size / 1048576).toFixed(2)} MB</span></span><button type="button" className="su-link" onClick={() => v.onRemoveFile(f.filename)} aria-label={`Remove ${f.originalName}`}>Remove</button></li>)}</ul>}
      <label className="su-field"><span>Note for your reviewer (optional)</span><textarea className="su-input" value={v.theoryAnswer} onChange={(e) => v.setTheoryAnswer(e.target.value)} /></label>
    </div></div>
  );
  const project = a.type === AssignmentType.PROJECT;
  return (
    <div className="aw-pane"><div className="aw-scroll aw-write">
      <h3>{project ? 'Your project' : 'Your answer'}</h3>
      {project && <p className="su-soft">Start with the link to your work, such as a repository or a shared folder. Then say what you built and what you could not finish.</p>}
      <textarea className="su-input aw-long" aria-label={project ? 'Your project' : 'Your answer'} value={v.theoryAnswer} onChange={(e) => v.setTheoryAnswer(e.target.value)}
        onPaste={project ? undefined : v.onPasteBlocked} onDrop={project ? undefined : (e) => e.preventDefault()} placeholder={project ? 'https://…' : 'Write your answer here'} />
      <small className="su-soft">{plural((v.theoryAnswer.match(/\S+/g) || []).length, 'word')}{project ? '' : '. Pasting is turned off, so write it yourself.'}</small>
    </div></div>
  );
};

const Brief: React.FC<{ v: WorkView }> = ({ v }) => {
  const a = v.assignment!;
  const mins = a.settings?.timeLimitMinutes || 0;
  const web = a.type === AssignmentType.WEB, files = a.type === AssignmentType.FILE_UPLOAD, mcq = a.type === AssignmentType.MCQ;
  const what = web ? 'Web page' : a.type === AssignmentType.SQL ? 'SQL' : mcq ? 'Questions' : files ? 'File upload' : a.type === AssignmentType.PROJECT ? 'Project' : a.type === AssignmentType.CODING ? 'Coding' : 'Written answer';
  const late = a.dueDate ? +new Date(a.dueDate) < Date.now() : false;
  const notes = ([
    mins > 0 && ['clock', plural(mins, 'minute'), 'The clock starts when you press Start and does not stop if you leave.'],
    mcq && ['list-check', 'Choose one answer each', 'You can change any answer until you submit.'],
    files && ['file-arrow-up', 'Up to 10 files', 'Documents, images, zip files or code, 25 MB each.'],
    isCode(a) && ['play', 'Run it as often as you like', 'Run tries your code on the examples. Only Submit is marked.'],
    isCode(a) || web ? ['floppy-disk', 'Saved for you', 'Your work saves by itself while you are on the page.']
      : files ? ['comment', 'Add a note', 'Tell your reviewer anything they should know.'] : ['floppy-disk', 'Kept on this device', 'Your answers stay here if the page closes before you submit.'],
    ['rotate', v.attemptLimit > 0 ? plural(v.attemptLimit, 'attempt') : 'No limit on attempts', v.attemptLimit === 1 ? 'Check everything before you submit.' : 'You can try again for a better score.'],
  ].filter(Boolean) as string[][]);
  // More than one box of reading: the Start box stays in view beside it instead of growing as tall.
  const long = (hasText(a.description) && hasText(a.instructions)) || web || (isCode(a) && (a.testCases || []).some((t) => !t.isHidden));
  const start = <button type="button" className="su-btn" disabled={v.starting} onClick={v.onStart}>{v.starting ? 'Opening…' : v.submission ? 'Continue' : 'Start'} <Icon name="arrow-right" /></button>;
  return (
    <div className="aw-brief"><Page>
      <button type="button" className="su-link aw-back" onClick={v.onExit}><Icon name="arrow-left" /> {v.exitLabel}</button>
      {v.previewMode && <Note icon="eye">This is what a student sees. Nothing here is saved or submitted.</Note>}
      <Head title={a.title} sub={[what, a.topics?.slice(0, 3).join(', ')].filter(Boolean).join('. ')} />
      {v.error && <Note tone="bad">{v.error}</Note>}
      <Figures label="About this assignment" items={[
        { label: 'Due', value: a.dueDate ? whenWord(a.dueDate) : 'No due date', note: a.dueDate ? <span className={late ? 'su-due bad' : ''}>{late && daysTo(a.dueDate) < 0 ? 'This date has passed' : clock(a.dueDate)}</span> : undefined },
        ...(mcq ? [{ label: 'Questions', value: a.mcqQuestions.length }] : []),
        { label: 'Points', value: a.totalPoints, note: a.difficulty ? `${a.difficulty[0].toUpperCase()}${a.difficulty.slice(1)} level` : undefined },
        { label: 'Time', value: mins ? (mins >= 60 && mins % 30 === 0 ? `${mins / 60} ${mins === 60 ? 'hour' : 'hours'}` : `${mins} min`) : 'No limit' },
        { label: 'Attempts', value: v.attemptLimit || 'No limit' },
      ]} />
      <div className={`su-split ${long ? '' : 'even'}`} style={{ ['--side' as any]: '36%' }}>
      <div className="su-col aw-main">
      {!hasText(a.description) && !hasText(a.instructions) && <Box title="What to do"><p>{mcq ? 'Read each question and choose one answer.' : files ? 'Upload your finished work.' : 'Open the assignment to see the task.'}</p></Box>}
      {hasText(a.description) && <Box title="What to do"><Rich html={a.description} /></Box>}
      {hasText(a.instructions) && <Box title="Instructions"><Rich html={a.instructions} /></Box>}
      {web && a.web && <Box title="Design"><WebDesignPanel web={a.web} /></Box>}
      {(isCode(a) || web) && (a.testCases || []).some((t) => !t.isHidden) && <Box title="Examples"><Examples a={a} /></Box>}
      </div>
      <Box title={v.submission ? 'Carry on' : 'Ready?'} className="aw-ready">
        <p>{v.submission ? 'Your work is as you left it.' : mins ? `You have ${plural(mins, 'minute')} once you start.` : 'There is no timer. Take the time you need.'}</p>{start}
      </Box>
      </div>
      <ul className="aw-notes" aria-label="Before you start">{notes.map(([icon, t, d]) => <li key={t} className="su-box"><span className="su-ic teal"><Icon name={icon} /></span><span><b>{t}</b>{d}</span></li>)}</ul>
    </Page></div>
  );
};

const AssignmentWork: React.FC<{ v: WorkView }> = ({ v }) => {
  useDraft(v);
  const a = v.assignment;
  const back = <button type="button" className="su-btn quiet" onClick={v.onExit}><Icon name="arrow-left" /> {v.exitLabel}</button>;
  if (v.loading) return <div className="aw-brief"><Page><Loading rows={3} height={150} /></Page></div>;
  if (!a) return <div className="aw-brief"><Page><Empty icon="lock" title={v.error ? 'This assignment is not open' : 'Assignment not found'}><p>{v.error || 'It may have been removed, or the link is wrong.'}</p><div className="aw-after">{back}</div></Empty></Page></div>;

  if (v.phase === 'submitted') {
    const s = v.submission!;
    const n = s.attemptNumber || 1;
    return (
      <div className="aw-brief"><Page>
        <Empty icon="circle-check" title={`You submitted ${a.title}`}>
          <p>{v.attemptLimit > 0 ? `That was attempt ${n} of ${v.attemptLimit}` : `That was attempt ${n}`}{s.submittedAt ? `, on ${longDay(s.submittedAt)} at ${clock(s.submittedAt)}` : ''}.{v.canRetry ? ' You can try again for a better score.' : ''}</p>
          {v.error && <div className="aw-after"><Note tone="bad">{v.error}</Note></div>}
          <div className="aw-after"><button type="button" className="su-btn" onClick={v.onResult}>See your result</button>{v.canRetry && <button type="button" className="su-btn quiet" disabled={v.retrying} onClick={v.onRetry}>{v.retrying ? 'Opening…' : 'Try again'}</button>}{back}</div>
          {s.shareToken && <div className="aw-after"><ShareOnLinkedIn shareToken={s.shareToken} title={a.title} type="assignment" percentage={s.percentage} /></div>}
        </Empty>
      </Page></div>
    );
  }
  if (v.phase === 'brief') return <Brief v={v} />;

  const code = isCode(a);
  const passed = v.testResults.filter((r) => r.passed).length;
  return (
    <div className="su aw">
      {v.securityLayer}
      <header className="aw-top">
        <button type="button" className="aw-exit" onClick={v.onExit} aria-label={v.exitLabel} title={v.exitLabel}><Icon name="arrow-left" /></button>
        <div className="aw-name"><h1>{a.title}</h1><span>{plural(a.totalPoints, 'point')}{v.lastSaved ? `, saved ${clock(v.lastSaved)}` : ''}</span></div>
        {v.timeRemaining !== null && <span className={`aw-clock ${v.timeRemaining < 300000 ? 'low' : ''}`} role="timer"><Icon name="clock" /> {v.timeText}</span>}
        <div className="aw-acts">
          {code && <button type="button" className="aw-ghost" onClick={v.onSave} disabled={v.saving}>{v.saving ? 'Saving…' : 'Save'}</button>}
          {code && <button type="button" className="aw-ghost" onClick={v.onRun} disabled={v.running}><Icon name="play" /> {v.running ? 'Running…' : 'Run'}</button>}
          <button type="button" className="su-btn small on-navy" onClick={v.onSubmit} disabled={v.submitting}>{v.submitting ? 'Submitting…' : 'Submit'}</button>
        </div>
      </header>
      {(v.previewMode || v.error) && <div className="aw-say">{v.previewMode && <Note icon="eye">This is what a student sees. Nothing here is saved or submitted.</Note>}{v.error && <Note tone="bad"><span className="aw-err">{v.error}<button type="button" onClick={v.clearError} aria-label="Dismiss"><Icon name="xmark" /></button></span></Note>}</div>}
      <SplitWorkspace storageKey={code ? 'lms-assignment' : 'lms-assignment-read'} className="aw-split" stackBelow={900} defaultPct={code ? 42 : 28} leftLabel="Task" rightLabel={code ? 'Code' : 'Answer'} rightIcon={code ? undefined : 'fa-solid fa-pen'}
        left={<div className="aw-pane" data-noselect={v.noSelect ? '' : undefined}>
          {code && <div className="aw-tabs"><Tabs label="Task and result" value={v.tab} onChange={(t) => v.setTab(t as any)} items={[{ key: 'instructions', label: 'Task' }, { key: 'output', label: 'Result', count: v.testResults.length ? `${passed}/${v.testResults.length}` : undefined }]} /></div>}
          <div className="aw-scroll">{code && v.tab === 'output' ? <Results v={v} /> : <Task v={v} />}</div>
        </div>}
        right={<Answer v={v} />} />
    </div>
  );
};

export default AssignmentWork;
