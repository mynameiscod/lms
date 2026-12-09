import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import SplitWorkspace, { SplitMode } from '../../../components/SplitWorkspace/SplitWorkspace';
import { Assignment, Submission, submissionApi, ProgrammingLanguage } from '../../../api/assignmentApi';
import { briefHtml } from '../briefHtml';
import WebDesignPanel from './WebDesignPanel';
import WebPreview, { ConsoleLine, Device, WebPreviewHandle } from './WebPreview';
import { WebFile, WebAssignmentConfig, filesForStack, monacoLanguage, stackOf, absoluteAssetUrl, buildPreviewDoc } from './webStack';
import { useWorkspaceSecurity, rememberCopied, DEFAULT_SECURITY } from '../workspaceSecurity';
import './web.css';

/** An assignment saved before web briefs existed: HTML/CSS, its old starter code, no checklist. */
export function webConfigOf(a: Assignment): WebAssignmentConfig {
  if (a.web) return a.web;
  const fromStarter: WebFile[] = [];
  const html = a.starterCode?.find(s => s.language === ProgrammingLanguage.HTML)?.code;
  const css = a.starterCode?.find(s => s.language === ProgrammingLanguage.CSS)?.code;
  if (html) fromStarter.push({ name: 'index.html', code: html });
  if (css) fromStarter.push({ name: 'style.css', code: css });
  return { stack: 'html_css', files: fromStarter, brief: '', referenceImages: [], assets: [], colors: [], fonts: [], requirements: [], autoWeight: 0, aiFeedback: false };
}

/**
 * The workspace for a web (frontend) assignment, in three columns: the task (and its design), the code
 * (the stack's files in tabs) and the preview. The preview shows the page only when the student clicks
 * Run (or presses Ctrl+Enter), so it does not reload while they type. Each divider drags; the Preview
 * button hides the preview to give the code the full width. The preview switches between the student's
 * page, the design to match, and the design laid see-through over the page. Every file is saved and
 * handed in together. The assignment's test-security rules apply (tab switches, paste, copying the
 * task, full screen).
 */
const WebWorkspace: React.FC<{
  assignment: Assignment;
  submission: Submission;
  previewMode: boolean;
  exitLabel: string;
  onExit: () => void;
  onSubmitted: () => void;
  timeRemaining: number | null;
}> = ({ assignment, submission, previewMode, exitLabel, onExit, onSubmitted, timeRemaining }) => {
  const web = useMemo(() => webConfigOf(assignment), [assignment]);
  const stack = web.stack;
  const legacy = !assignment.web;
  const [files, setFiles] = useState<WebFile[]>(() => filesForStack(stack, (submission.webFiles?.length ? submission.webFiles : web.files), web.fonts, assignment.title));
  const [active, setActive] = useState(0);
  const [runKey, setRunKey] = useState(0);
  /** What the preview shows: the files as they were at the last Run. Null until the first Run. */
  const [previewFiles, setPreviewFiles] = useState<WebFile[] | null>(null);
  const [device, setDevice] = useState<Device>(() => (typeof window !== 'undefined' && window.innerWidth < 600 ? 'mobile' : 'desktop'));
  const [consoleLines, setConsoleLines] = useState<ConsoleLine[]>([]);
  const [showConsole, setShowConsole] = useState(false);
  const refs = web.referenceImages || [];
  const [view, setView] = useState<'page' | 'design' | 'overlay'>('page');
  const [refIndex, setRefIndex] = useState(0);
  const [opacity, setOpacity] = useState(0.5);
  const [cpMode, setCpMode] = useState<SplitMode>(() => {
    try { const m = localStorage.getItem('ww:cp-mode'); return m === 'left' || m === 'right' ? m : 'split'; } catch { return 'split'; }
  });
  const [tab, setTab] = useState<'task' | 'design'>('task');
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = useRef<WebPreviewHandle>(null);
  const filesRef = useRef(files);
  filesRef.current = files;
  const dirty = useRef(false);

  const security = assignment.settings?.security ?? { ...DEFAULT_SECURITY, blockCopyPaste: false };

  const changeCp = (m: SplitMode) => {
    setCpMode(m);
    try { localStorage.setItem('ww:cp-mode', m); } catch { /* storage unavailable */ }
  };

  const run = useCallback(() => {
    setPreviewFiles(filesRef.current);
    setConsoleLines([]);
    setRunKey(k => k + 1);
    setView(v => (v === 'design' ? 'page' : v));
    // Running from "code only" brings the preview back so the student sees the result.
    setCpMode(m => {
      if (m !== 'left') return m;
      try { localStorage.setItem('ww:cp-mode', 'split'); } catch { /* storage unavailable */ }
      return 'split';
    });
  }, []);
  const runRef = useRef(run);
  runRef.current = run;

  const save = useCallback(async (silent: boolean) => {
    if (previewMode) { if (!silent) setError('This is a preview — nothing is saved or submitted.'); return; }
    if (silent && !dirty.current) return;
    try {
      if (!silent) setSaving(true);
      await submissionApi.saveWeb(submission._id, filesRef.current);
      dirty.current = false;
      setLastSaved(new Date());
    } catch {
      if (!silent) setError('Failed to save');
    } finally { if (!silent) setSaving(false); }
  }, [previewMode, submission._id]);

  useEffect(() => {
    const t = window.setInterval(() => save(true), 30000);
    return () => window.clearInterval(t);
  }, [save]);

  const edit = (code: string) => {
    dirty.current = true;
    setFiles(prev => prev.map((f, i) => (i === active ? { ...f, code } : f)));
  };

  /** Hand the page in. `auto`: the tab-switch rule did it, so there is no question to answer. */
  const submit = async (auto = false) => {
    if (previewMode) {
      setError(auto ? 'Preview: the work would now be submitted automatically (too many tab switches).' : 'This is a preview — nothing is saved or submitted.');
      return;
    }
    const current = filesRef.current;
    if (!auto && !current.some(f => f.code.trim())) { setError('Write your page before you submit it.'); return; }
    if (!auto && !window.confirm('Submit your page? You may not be able to change it after submitting.')) return;
    try {
      setSubmitting(true); setError(null);
      if (legacy) {
        // An older web assignment is still marked by its test cases, on the whole page with the CSS inlined.
        await submissionApi.saveWeb(submission._id, current);
        await submissionApi.submitCoding(submission._id, { code: buildPreviewDoc('html_css', current, { bridge: false }), language: ProgrammingLanguage.HTML });
      } else {
        let renderedHtml: string | undefined;
        if (stack !== 'html_css') {
          // The JavaScript / React stacks are checked on the page as it runs, so run it once now.
          setPreviewFiles(current);
          setRunKey(k => k + 1);
          await new Promise(r => window.setTimeout(r, 900));
          renderedHtml = (await preview.current?.snapshot()) || undefined;
        }
        await submissionApi.submitWeb(submission._id, { files: current, renderedHtml });
      }
      setDone(true);
      onSubmitted();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to submit');
    } finally { setSubmitting(false); }
  };
  const submitRef = useRef(submit);
  submitRef.current = submit;

  const { layer } = useWorkspaceSecurity({
    security, submissionId: submission._id, previewMode, active: !done,
    onAutoSubmit: () => { submitRef.current(true); },
  });

  const errors = consoleLines.filter(l => l.level === 'error').length;
  const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
  const hasDesign = !!(web.brief?.trim() || refs.length || web.assets?.length || web.colors?.length || web.fonts?.length);
  const stale = previewFiles !== null && previewFiles !== files;
  const ref = refs.length ? refs[Math.min(refIndex, refs.length - 1)] : undefined;
  const refUrl = ref ? absoluteAssetUrl(ref.url) : null;
  const showPreview = cpMode !== 'left';

  const left = (
    <div className="ww-task">
      <div className="ww-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'task'} className={tab === 'task' ? 'on' : ''} onClick={() => setTab('task')}>
          <i className="bi bi-journal-text" aria-hidden /> Task
        </button>
        {hasDesign && (
          <button type="button" role="tab" aria-selected={tab === 'design'} className={tab === 'design' ? 'on' : ''} onClick={() => setTab('design')}>
            <i className="bi bi-palette" aria-hidden /> Design
          </button>
        )}
      </div>
      <div className="ww-task-body" data-noselect={security.blockCopyTask ? '' : undefined}>
        {tab === 'task' ? (
          <>
            <div className="rich-content ww-rich" dangerouslySetInnerHTML={{ __html: assignment.description || '' }} />
            {refUrl && (
              <button type="button" className="ww-refcard" onClick={() => setTab('design')} title="See the design">
                <img src={refUrl} alt={ref?.name || 'The design to match'} loading="lazy" />
                <span><i className="bi bi-image" aria-hidden /> Match this design · open the Design tab</span>
              </button>
            )}
            {assignment.instructions && (
              <>
                <h4 className="ww-h">Steps</h4>
                <div className="rich-content ww-rich" dangerouslySetInnerHTML={{ __html: briefHtml(assignment.instructions) }} />
              </>
            )}
            {(web.requirements || []).length > 0 && (
              <>
                <h4 className="ww-h">Your page must have</h4>
                <ul className="wd-checks">
                  {web.requirements.map(r => (
                    <li key={r.id}><i className="bi bi-circle" aria-hidden /><span>{r.text}</span><b>{r.points} pt{r.points === 1 ? '' : 's'}</b></li>
                  ))}
                </ul>
                <p className="ww-note">These are checked automatically when you submit. Your trainer marks the rest (layout, design and code quality).</p>
              </>
            )}
            {hasDesign && (
              <button type="button" className="ww-link" onClick={() => setTab('design')}>
                <i className="bi bi-palette" aria-hidden /> See the design: images, colours and fonts →
              </button>
            )}
          </>
        ) : (
          <WebDesignPanel
            web={web}
            hideChecklist
            onShowBeside={refs.length ? (i => { setRefIndex(i); setView('design'); if (cpMode === 'left') changeCp('split'); }) : undefined}
          />
        )}
      </div>
    </div>
  );

  const code = (
    <div className="ww-code">
      <div className="ww-files">
        <div className="ww-filetabs" role="tablist" aria-label="Files">
          {files.map((f, i) => (
            <button key={f.name} type="button" role="tab" aria-selected={i === active} className={i === active ? 'on' : ''} onClick={() => setActive(i)}>
              <i className={`bi ${f.name.endsWith('.html') ? 'bi-filetype-html' : f.name.endsWith('.css') ? 'bi-filetype-css' : f.name.endsWith('.jsx') ? 'bi-filetype-jsx' : 'bi-filetype-js'}`} aria-hidden />
              {f.name}
            </button>
          ))}
        </div>
        <span className="ww-stack">{stackOf(stack).short}</span>
        <button type="button" className={`ww-toggle${showPreview ? ' on' : ''}`} onClick={() => changeCp(showPreview ? 'left' : 'split')} aria-pressed={showPreview}
          title={showPreview ? 'Hide the preview (code full width)' : 'Show the preview'}>
          <i className={`bi ${showPreview ? 'bi-eye' : 'bi-eye-slash'}`} aria-hidden /> <span>Preview</span>
        </button>
        <button type="button" className={`ww-run${stale ? ' stale' : ''}`} onClick={run} title="Run the page (Ctrl+Enter)">
          <i className="bi bi-play-fill" aria-hidden /> <span>Run</span>
          {stale && <span className="ww-dot" title="Changes not run yet" />}
        </button>
      </div>
      <div className="ww-editor">
        <Editor
          height="100%"
          language={monacoLanguage(files[active]?.name || 'index.html')}
          path={files[active]?.name}
          value={files[active]?.code || ''}
          onChange={v => edit(v || '')}
          theme="vs-dark"
          onMount={(editor, monaco) => {
            editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => runRef.current());
            // What the student copies from their own code may be pasted back even when paste is blocked.
            editor.onKeyDown(e => {
              if ((e.ctrlKey || e.metaKey) && (e.keyCode === monaco.KeyCode.KeyC || e.keyCode === monaco.KeyCode.KeyX)) {
                const model = editor.getModel();
                const sels = editor.getSelections() || [];
                const text = sels.map(sel => model?.getValueInRange(sel) || '').join('\n');
                // Ctrl+C with nothing selected copies the whole line(s) the cursor is on.
                const lines = sels.map(sel => model?.getLineContent(sel.positionLineNumber) || '').join('\n');
                rememberCopied(text || lines);
              }
            });
          }}
          options={{
            minimap: { enabled: false }, fontSize: 14, wordWrap: 'on', tabSize: 2, automaticLayout: true, scrollBeyondLastLine: false,
            // The editor's own right-click Paste reads the clipboard directly, past the paste block.
            contextmenu: !security.blockCopyPaste,
          }}
        />
      </div>
    </div>
  );

  const previewPane = (
    <div className="ww-preview">
      <div className="ww-pbar">
        <div className="ww-seg" role="group" aria-label="Preview width">
          {([['desktop', 'bi-display', 'Desktop'], ['tablet', 'bi-tablet', 'Tablet'], ['mobile', 'bi-phone', 'Mobile']] as const).map(([d, ic, label]) => (
            <button key={d} type="button" className={device === d ? 'on' : ''} onClick={() => setDevice(d)} title={`${label} width`} aria-pressed={device === d}>
              <i className={`bi ${ic}`} aria-hidden /><span>{label}</span>
            </button>
          ))}
        </div>
        {refs.length > 0 && (
          <div className="ww-seg" role="group" aria-label="Compare with the design">
            {([['page', 'bi-window', 'My page'], ['design', 'bi-image', 'Design'], ['overlay', 'bi-layers', 'Overlay']] as const).map(([v, ic, label]) => (
              <button key={v} type="button" className={view === v ? 'on' : ''} onClick={() => setView(v)} aria-pressed={view === v}
                title={v === 'page' ? 'Your page' : v === 'design' ? 'The design to match' : 'The design laid see-through over your page'}>
                <i className={`bi ${ic}`} aria-hidden /><span>{label}</span>
              </button>
            ))}
          </div>
        )}
        {refs.length > 1 && view !== 'page' && (
          <select className="ww-refpick" value={refIndex} onChange={e => setRefIndex(Number(e.target.value))} aria-label="Which design">
            {refs.map((r, i) => <option key={i} value={i}>{r.name || `Design ${i + 1}`}</option>)}
          </select>
        )}
        {view === 'overlay' && (
          <input className="ww-opacity" type="range" min={0.1} max={0.9} step={0.05} value={opacity} onChange={e => setOpacity(Number(e.target.value))} aria-label="How see-through the design is" />
        )}
        <span className="ww-grow" />
        <button type="button" className={`ww-pbtn${errors ? ' err' : ''}`} onClick={() => setShowConsole(s => !s)} aria-pressed={showConsole} title="Console">
          <i className="bi bi-terminal" aria-hidden /> <span>Console{consoleLines.length ? ` (${consoleLines.length})` : ''}</span>
        </button>
      </div>
      <div className="ww-pstage">
        <WebPreview
          ref={preview}
          stack={stack}
          files={previewFiles || files}
          runKey={runKey}
          device={device}
          overlayUrl={view === 'overlay' ? refUrl : null}
          overlayOpacity={opacity}
          onConsole={line => setConsoleLines(prev => [...prev.slice(-199), line])}
          placeholder={previewFiles === null ? (
            <div className="ww-runhint">
              <i className="bi bi-play-circle" aria-hidden />
              <strong>Click Run to see your page</strong>
              <span>The preview updates each time you click Run (or press Ctrl+Enter).</span>
              <button type="button" className="ww-run" onClick={run}><i className="bi bi-play-fill" aria-hidden /> Run</button>
            </div>
          ) : undefined}
        />
        {view === 'design' && refUrl && (
          <div className="ww-design-view">
            <img src={refUrl} alt={ref?.name || 'The design to match'} />
          </div>
        )}
      </div>
      {showConsole && (
        <div className="ww-console" role="log" aria-label="Console">
          {consoleLines.length === 0 ? <div className="ww-cempty">No console output. console.log() lines and errors show here.</div>
            : consoleLines.map((l, i) => <div key={i} className={`ww-cline ${l.level}`}>{l.text}</div>)}
        </div>
      )}
    </div>
  );

  const right = (
    <SplitWorkspace storageKey="web-assignment-code-preview" className="ww-cp" stackBelow={900} defaultPct={55}
      leftLabel="Code" rightLabel="Preview" leftIcon="fa-solid fa-code" rightIcon="fa-solid fa-eye"
      mode={cpMode} onModeChange={changeCp} left={code} right={previewPane} />
  );

  return (
    <div className="workspace-container ww">
      {previewMode && <div className="asgn-preview-strip">👁 Student preview — nothing here is saved or submitted.</div>}
      <div className="ww-head">
        <button type="button" className="ww-back" onClick={onExit}><i className="bi bi-arrow-left" aria-hidden /> <span>{exitLabel}</span></button>
        <h2 title={assignment.title}>{assignment.title}</h2>
        <div className="ww-actions">
          {timeRemaining !== null && <span className={`ww-timer${timeRemaining < 300000 ? ' low' : ''}`}>⏱ {fmt(timeRemaining)}</span>}
          {lastSaved && <span className="ww-saved">Saved {lastSaved.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>}
          <button type="button" className="ww-btn ghost" onClick={() => save(false)} disabled={saving}>
            <i className="bi bi-floppy" aria-hidden /> <span>{saving ? 'Saving…' : 'Save'}</span>
          </button>
          <button type="button" className="ww-btn primary" onClick={() => submit(false)} disabled={submitting}>
            <i className="bi bi-send" aria-hidden /> <span>{submitting ? 'Submitting…' : 'Submit'}</span>
          </button>
        </div>
      </div>
      {error && (
        <div className="ww-error" role="alert">{error}<button type="button" onClick={() => setError(null)} aria-label="Dismiss">✕</button></div>
      )}
      <SplitWorkspace storageKey="web-assignment-workspace" className="workspace-layout" stackBelow={900} defaultPct={28} leftLabel="Task" rightLabel="Code" left={left} right={right} />
      {layer}
    </div>
  );
};

export default WebWorkspace;
