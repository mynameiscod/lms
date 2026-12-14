import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import SplitWorkspace from '../../components/SplitWorkspace/SplitWorkspace';
import {
  assignmentApi,
  submissionApi,
  Assignment,
  Submission,
  SubmissionStatus,
  AssignmentType,
  ProgrammingLanguage,
  TestResult
} from '../../api/assignmentApi';
import ShareOnLinkedIn from '../../components/common/ShareOnLinkedIn';
import { submissionKindFor, projectSubmissionProblem } from './submissionKind';
import { briefHtml } from './briefHtml';
import { careerpilotReturn, withReturn, returnLabel } from '../../utils/careerpilotReturn';
import WebWorkspace from './web/WebWorkspace';
import WebDesignPanel from './web/WebDesignPanel';
import { useWorkspaceSecurity, DEFAULT_SECURITY } from './workspaceSecurity';
import AssignmentWork from '../LmsStudent/AssignmentWork';
import { useIsLmsStudent } from '../../components/studentUi';
import { appZoom } from '../LmsCodingPractice/SolveParts';
import './assignments.css';

/** The server sends a student only the count of hidden tests, never the tests; an author's full document still carries them. */
const hiddenTestCount = (a: Assignment): number =>
  a.hiddenTestCaseCount ?? a.testCases.filter(tc => tc.isHidden).length;

const AssignmentWorkspace: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const editorRef = useRef<any>(null);
  const lmsStudent = useIsLmsStudent();

  /*
   * WHERE EVERY EXIT GOES. These pages are shared with the LMS, whose exits lead to /assignments —
   * a list that leaves out CareerPilot unit assignments, inside the LMS portal. A CareerPilot member
   * opened this from their roadmap day (?returnTo=) under /careerpilot/, so every exit takes them
   * back there, and the result page is the CareerPilot one.
   */
  const cpMode = location.pathname.startsWith('/careerpilot/');
  const returnTo = careerpilotReturn(location.search);
  /*
   * ?preview=1 — an author opened this from the Content Builder's student preview. They see exactly what a
   * member sees, but nothing reaches the server: no attempt is started, nothing is saved, run on the judge,
   * hinted or submitted. It opened in its own tab, so every exit closes that tab.
   */
  const previewMode = new URLSearchParams(location.search).get('preview') === '1';
  const PREVIEW_ONLY = 'This is a preview — nothing is saved or submitted.';
  const exitTo = returnTo || (cpMode ? '/careerpilot' : '/assignments');
  const exitLabel = previewMode ? 'Close preview' : returnTo ? returnLabel(returnTo) : (cpMode ? 'Back to CareerPilot' : 'Back to Assignments');
  const exit = () => (previewMode ? window.close() : navigate(exitTo));
  const resultPath = withReturn(cpMode ? `/careerpilot/assignments/${assignmentId}/result` : `/assignments/${assignmentId}/result`, returnTo);
  const [retrying, setRetrying] = useState(false);
  const [uploading, setUploading] = useState(false);
  
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Workspace state
  const [selectedLanguage, setSelectedLanguage] = useState<ProgrammingLanguage>(ProgrammingLanguage.JAVASCRIPT);
  const [code, setCode] = useState('');
  // Stores code per language so switching tabs preserves what student typed
  const [codePerLanguage, setCodePerLanguage] = useState<Record<string, string>>({});
  const [theoryAnswer, setTheoryAnswer] = useState('');
  const [mcqAnswers, setMcqAnswers] = useState<Record<number, number>>({});
  
  // Execution state
  const [running, setRunning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [testResults, setTestResults] = useState<TestResult[]>([]);
  const [output, setOutput] = useState('');
  // Raw program output (stdout) shown in a console panel for all languages
  const [consoleOutput, setConsoleOutput] = useState<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  // Live HTML preview for `web` assignments
  const [webPreview, setWebPreview] = useState<string | null>(null);

  // AI Hint state — each hint request APPENDS (students can request up to
  // maxHints total, and every past hint stays visible / survives a reload).
  const [hintLanguage, setHintLanguage] = useState<'en' | 'te'>('en');
  const [hintLoadingIndex, setHintLoadingIndex] = useState<number | null>(null);
  const [hintsByTestCase, setHintsByTestCase] = useState<Record<number, { text: string; language: 'en' | 'te' }[]>>({});
  const [hintError, setHintError] = useState<string | null>(null);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [maxHints, setMaxHints] = useState(3);
  const [conceptHints, setConceptHints] = useState<{ text: string; language: 'en' | 'te' }[]>([]);
  const [conceptHintLoading, setConceptHintLoading] = useState(false);
  
  // UI state
  const [activeTab, setActiveTab] = useState<'instructions' | 'output'>('instructions');
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [showInstructionsPage, setShowInstructionsPage] = useState(true);
  const [starting, setStarting] = useState(false);

  // Timer for timed assignments
  const [timeRemaining, setTimeRemaining] = useState<number | null>(null);

  // Initialize workspace state from a submission object
  const initWorkspaceFromSubmission = useCallback((sub: Submission, asgn: Assignment) => {
    setSubmission(sub);
    // Default to assignment's first allowed language
    const defaultLang = asgn.allowedLanguages?.[0] || ProgrammingLanguage.JAVASCRIPT;
    if (sub.code) {
      setCode(sub.code);
      setSelectedLanguage(sub.language || defaultLang);
    } else if (asgn.starterCode.length > 0) {
      const starter = asgn.starterCode.find(s => s.language === defaultLang);
      setCode(starter?.code || '');
      setSelectedLanguage(defaultLang);
    } else {
      setSelectedLanguage(defaultLang);
    }
    if (sub.theoryAnswer) setTheoryAnswer(sub.theoryAnswer);
    if (sub.mcqAnswers) {
      const answers: Record<number, number> = {};
      sub.mcqAnswers.forEach(a => { answers[a.questionIndex] = a.selectedOption; });
      setMcqAnswers(answers);
    }
    if (sub.testResults) setTestResults(sub.testResults);
    setHintsUsed(sub.aiHintsUsed || 0);
    setMaxHints(asgn.maxAiHints || 3);
    // Restore past AI hints from the submission's hint log — a page reload
    // should never make previously-fetched hints disappear.
    const byTestCase: Record<number, { text: string; language: 'en' | 'te' }[]> = {};
    const concept: { text: string; language: 'en' | 'te' }[] = [];
    (sub.aiHintLog || []).forEach(entry => {
      const item = { text: entry.hintText, language: entry.language };
      if (entry.testCaseIndex === -1) concept.push(item);
      else (byTestCase[entry.testCaseIndex] ||= []).push(item);
    });
    setHintsByTestCase(byTestCase);
    setConceptHints(concept);
    if (asgn.settings?.timeLimitMinutes && sub.startedAt) {
      const started = new Date(sub.startedAt).getTime();
      const limit = asgn.settings.timeLimitMinutes * 60 * 1000;
      const remaining = Math.max(0, limit - (Date.now() - started));
      setTimeRemaining(remaining);
    }
  }, []);

  // Load assignment details + check for an existing in-progress submission (for resume)
  const loadAssignment = useCallback(async () => {
    if (!assignmentId) return;
    try {
      setLoading(true);
      const assignmentRes = await assignmentApi.getById(assignmentId);
      const asgn = assignmentRes.data.data;
      setAssignment(asgn);
      if (previewMode) return;

      // Check if student already has an in-progress or submitted submission
      try {
        const existingRes = await submissionApi.getMySubmission(assignmentId);
        const existing = existingRes.data.data;
        if (existing && (existing.status === SubmissionStatus.IN_PROGRESS || existing.status === SubmissionStatus.SUBMITTED || existing.status === SubmissionStatus.GRADED)) {
          initWorkspaceFromSubmission(existing, asgn);
          setShowInstructionsPage(false); // Resume directly — no need to show instructions again
        }
      } catch {
        // No existing submission → show instructions page (expected for new attempt)
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to load assignment');
    } finally {
      setLoading(false);
    }
  }, [assignmentId, initWorkspaceFromSubmission, previewMode]);

  // Called when student clicks "Start Assignment"
  const handleStartAssignment = async () => {
    if (!assignment || !assignmentId) return;
    if (previewMode) {
      // A stand-in attempt that lives only in this tab, so the editor opens as it does for a member.
      const local = { _id: 'preview', status: SubmissionStatus.IN_PROGRESS, attemptNumber: 1, startedAt: new Date().toISOString(), uploadedFiles: [] };
      initWorkspaceFromSubmission(local as unknown as Submission, assignment);
      setShowInstructionsPage(false);
      return;
    }
    try {
      setStarting(true);
      const submissionRes = await submissionApi.startSubmission(assignmentId);
      const sub = submissionRes.data.data;
      initWorkspaceFromSubmission(sub, assignment);
      setShowInstructionsPage(false);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to start assignment');
    } finally {
      setStarting(false);
    }
  };

  useEffect(() => {
    loadAssignment();
  }, [loadAssignment]);

  // The split editor view (problem left, editor right) is a fixed-viewport
  // layout where each pane has its own internal scroll region. There the app
  // shell's normal window scroll is wrong — it would drag BOTH panes together —
  // so we lock window/body scroll. But the instructions page (and the
  // loading/error/already-submitted states) are ordinary tall content pages
  // that MUST scroll normally, otherwise the "Start" button gets pushed below
  // the fold and becomes unreachable. So only lock scroll while the split
  // editor is actually on screen.
  const inSplitEditor =
    !loading &&
    !!assignment &&
    !showInstructionsPage &&
    !(submission &&
      (submission.status === SubmissionStatus.SUBMITTED ||
        submission.status === SubmissionStatus.GRADED));

  useEffect(() => {
    // The LMS look scrolls its own panes, and on a phone the page itself must scroll.
    if (!inSplitEditor || (lmsStudent && !cpMode && assignment?.type !== AssignmentType.WEB)) return;
    const { style } = document.body;
    const prevOverflow = style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      style.overflow = prevOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [inSplitEditor, lmsStudent, cpMode, assignment?.type]);

  // Timer countdown
  useEffect(() => {
    if (timeRemaining === null || timeRemaining <= 0) return;
    
    const interval = setInterval(() => {
      setTimeRemaining(prev => {
        if (prev === null || prev <= 0) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1000;
      });
    }, 1000);
    
    return () => clearInterval(interval);
  }, [timeRemaining]);

  /**
   * Auto-save for coding assignments.
   *
   * This used to list `code` and `selectedLanguage` as dependencies, which meant every
   * keystroke tore down the 30-second timer and started a fresh one — so it only ever
   * fired if the student stopped typing for a full 30 seconds, and never while they were
   * actually working. That is why it read as "auto-save not working" and as taking far
   * longer than 30 seconds.
   *
   * The timer is now created once per submission and reads the current values through a
   * ref, so typing cannot reset it. SQL is included: it had a Save button but no
   * auto-save, which is the inconsistency that made the gap easy to miss.
   */
  const autoSaveRef = useRef<(silent: boolean) => void>(() => {});
  useEffect(() => { autoSaveRef.current = handleSave; });

  useEffect(() => {
    const t = assignment?.type;
    if (!submission || (t !== AssignmentType.CODING && t !== AssignmentType.WEB && t !== AssignmentType.SQL)) return;

    const saveInterval = setInterval(() => autoSaveRef.current(true), 30000);
    return () => clearInterval(saveInterval);
    // Deliberately NOT depending on `code`: see above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submission?._id, assignment?.type]);

  const handleSave = async (silent = false) => {
    if (!submission || (assignment?.type !== AssignmentType.CODING && assignment?.type !== AssignmentType.SQL && assignment?.type !== AssignmentType.WEB)) return;
    if (previewMode) { if (!silent) setError(PREVIEW_ONLY); return; }

    try {
      if (!silent) setSaving(true);
      await submissionApi.saveCode(submission._id, {
        code,
        language: selectedLanguage
      });
      setLastSaved(new Date());
    } catch (err) {
      if (!silent) setError('Failed to save');
    } finally {
      if (!silent) setSaving(false);
    }
  };

  // For `web` assignments HTML and CSS live in separate language tabs, so the
  // raw HTML (with an external <link href="style.css">) renders unstyled in the
  // iframe. Merge them: inline the CSS and replace the external stylesheet link.
  const buildWebPreview = (): string => {
    const codeFor = (lang: ProgrammingLanguage) =>
      selectedLanguage === lang
        ? code
        : (codePerLanguage[lang] ?? assignment?.starterCode.find(s => s.language === lang)?.code ?? '');

    let html = codeFor(ProgrammingLanguage.HTML) || code || '';
    const css = codeFor(ProgrammingLanguage.CSS);

    if (css && css.trim()) {
      const styleTag = `<style>\n${css}\n</style>`;
      if (/<link\b[^>]*stylesheet[^>]*>/i.test(html)) {
        html = html.replace(/<link\b[^>]*stylesheet[^>]*>/i, styleTag);
      } else if (/<\/head>/i.test(html)) {
        html = html.replace(/<\/head>/i, `${styleTag}\n</head>`);
      } else {
        html = `${styleTag}\n${html}`;
      }
    }
    return html;
  };

  const handleRun = async () => {
    if (!submission) return;

    // Web assignments: render a live HTML/CSS preview instead of stdout
    if (assignment?.type === AssignmentType.WEB) {
      setActiveTab('output');
      setOutput('');
      setConsoleOutput(null);
      setRuntimeError(null);
      setTestResults([]);
      setWebPreview(buildWebPreview());
      return;
    }
    if (previewMode) {
      setActiveTab('output');
      setOutput('Running code against the tests is off in the preview. A member runs it here.');
      return;
    }

    try {
      setRunning(true);
      setActiveTab('output');
      setOutput('Running code...');
      setConsoleOutput(null);
      setRuntimeError(null);
      setWebPreview(null);
      setHintsByTestCase({});
      setHintError(null);

      const response = await submissionApi.runCode(submission._id, {
        code,
        language: selectedLanguage
      });

      const data = response.data.data;
      const results = data?.results || [];
      setTestResults(results);

      // Always surface the program's raw output in the console panel
      setConsoleOutput(data?.stdout ?? '');
      setRuntimeError(data?.runtimeError || null);

      // Check for compilation error
      if (data?.compilationError) {
        setOutput(`Compilation Error:\n\n${data.compilationError}`);
      } else {
        // Don't set text output - we'll render the console + test cards instead
        setOutput('');
      }
    } catch (err: any) {
      setTestResults([]);
      setConsoleOutput(null);
      setOutput(`Error: ${err.response?.data?.message || 'Failed to run code'}`);
    } finally {
      setRunning(false);
    }
  };

  const requestHint = async (index: number) => {
    if (!submission) return;
    const result = testResults[index];
    if (!result) return;
    if (previewMode) { setHintError(PREVIEW_ONLY); return; }

    try {
      setHintLoadingIndex(index);
      setHintError(null);
      const response = await submissionApi.getHint(submission._id, {
        code,
        testCaseIndex: index,
        fail: {
          input: result.input || '',
          expected: result.expectedOutput || '',
          actual: result.error ? `${result.actualOutput || ''}\n${result.error}`.trim() : (result.actualOutput || '(no output)')
        },
        hintLanguage
      });
      const data = response.data.data;
      setHintsByTestCase(prev => ({
        ...prev,
        [index]: [...(prev[index] || []), { text: data.hint, language: hintLanguage }]
      }));
      setHintsUsed(data.hintsUsed);
      setMaxHints(data.maxHints);
    } catch (err: any) {
      setHintError(err.response?.data?.message || 'Failed to get hint');
    } finally {
      setHintLoadingIndex(null);
    }
  };

  const requestConceptHint = async () => {
    if (!submission) return;
    if (previewMode) { setHintError(PREVIEW_ONLY); return; }
    try {
      setConceptHintLoading(true);
      setHintError(null);
      const response = await submissionApi.getConceptHint(submission._id, { hintLanguage });
      const data = response.data.data;
      setConceptHints(prev => [...prev, { text: data.hint, language: hintLanguage }]);
      setHintsUsed(data.hintsUsed);
      setMaxHints(data.maxHints);
    } catch (err: any) {
      setHintError(err.response?.data?.message || 'Failed to get hint');
    } finally {
      setConceptHintLoading(false);
    }
  };

  /** `auto`: the tab-switch rule hands the work in, so there is no question to answer. */
  const handleSubmit = async (auto = false) => {
    if (!submission || !assignment) return;
    if (previewMode) { setError(auto ? 'Preview: the work would now be submitted automatically (too many tab switches).' : PREVIEW_ONLY); return; }

    const kind = submissionKindFor(assignment.type);
    if (assignment.type === AssignmentType.PROJECT) {
      const problem = projectSubmissionProblem(theoryAnswer);
      if (problem) { setError(problem); return; }
    }
    if (kind === 'files' && !submission.uploadedFiles?.length) {
      setError('Add at least one file before you submit.');
      return;
    }
    
    if (!auto && !window.confirm('Are you sure you want to submit? You may not be able to modify your answer after submission.')) {
      return;
    }
    
    try {
      setSubmitting(true);
      
      if (kind === 'code') {
        await submissionApi.submitCoding(submission._id, {
          code,
          language: selectedLanguage
        });
      } else if (kind === 'mcq') {
        const answers = Object.entries(mcqAnswers).map(([qi, si]) => ({
          questionIndex: Number(qi),
          selectedOption: si
        }));
        await submissionApi.submitMCQ(submission._id, answers);
      } else if (kind === 'written' || kind === 'files') {
        // Files are already on the attempt; the note beside them is optional.
        await submissionApi.submitTheory(submission._id, theoryAnswer);
      }

      navigate(resultPath);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to submit');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpload = async (list: FileList | null) => {
    if (!submission || !list || !list.length) return;
    if (previewMode) { setError(PREVIEW_ONLY); return; }
    setUploading(true); setError(null);
    try {
      const res = await submissionApi.uploadFiles(submission._id, Array.from(list));
      setSubmission(res.data.data);
    } catch (err: any) {
      setError(err.response?.data?.message || 'That file could not be uploaded.');
    } finally { setUploading(false); }
  };

  const handleRemoveFile = async (filename: string) => {
    if (!submission || previewMode) return;
    try {
      const res = await submissionApi.removeFile(submission._id, filename);
      setSubmission(res.data.data);
    } catch (err: any) {
      setError(err.response?.data?.message || 'That file could not be removed.');
    }
  };

  /** Another attempt after handing one in, within the assignment's attempt limit. */
  const handleRetry = async () => {
    if (!assignment || !assignmentId) return;
    setRetrying(true); setError(null);
    try {
      const res = await submissionApi.retry(assignmentId);
      initWorkspaceFromSubmission(res.data.data, assignment);
      setTestResults([]); setOutput(''); setConsoleOutput(null); setRuntimeError(null);
      setShowInstructionsPage(false);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not start another attempt.');
    } finally { setRetrying(false); }
  };

  const handleLanguageChange = (lang: ProgrammingLanguage) => {
    // Save current code for the language we're leaving
    setCodePerLanguage(prev => ({ ...prev, [selectedLanguage]: code }));
    handleSave(true);
    setSelectedLanguage(lang);
    // Restore previously typed code for this language, or fall back to starter/empty
    const saved = codePerLanguage[lang];
    if (saved !== undefined) {
      setCode(saved);
    } else {
      const starter = assignment?.starterCode.find(s => s.language === lang);
      setCode(starter?.code || '');
    }
  };

  const formatTime = (ms: number) => {
    const minutes = Math.floor(ms / 60000);
    const seconds = Math.floor((ms % 60000) / 1000);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  const getLanguageForMonaco = (lang: ProgrammingLanguage) => {
    const map: Record<ProgrammingLanguage, string> = {
      [ProgrammingLanguage.JAVASCRIPT]: 'javascript',
      [ProgrammingLanguage.TYPESCRIPT]: 'typescript',
      [ProgrammingLanguage.PYTHON]: 'python',
      [ProgrammingLanguage.JAVA]: 'java',
      [ProgrammingLanguage.CPP]: 'cpp',
      [ProgrammingLanguage.C]: 'c',
      [ProgrammingLanguage.CSHARP]: 'csharp',
      [ProgrammingLanguage.GO]: 'go',
      [ProgrammingLanguage.RUST]: 'rust',
      [ProgrammingLanguage.SQL]: 'sql',
      [ProgrammingLanguage.HTML]: 'html',
      [ProgrammingLanguage.CSS]: 'css'
    };
    return map[lang] || 'plaintext';
  };

  /* Test security: the coding workspace (a web assignment's own workspace applies it there). Paste is
     blocked by the editor below, as it always was, so this hook leaves paste alone. */
  const codeWorkspace = !!assignment && (assignment.type === AssignmentType.CODING || assignment.type === AssignmentType.SQL);
  const codingSecurity = assignment?.settings?.security ?? DEFAULT_SECURITY;
  const submitRef = useRef(handleSubmit);
  submitRef.current = handleSubmit;
  const { layer: securityLayer } = useWorkspaceSecurity({
    security: codingSecurity,
    submissionId: submission?._id,
    previewMode,
    handlePaste: false,
    active: codeWorkspace && !showInstructionsPage && submission?.status === SubmissionStatus.IN_PROGRESS,
    onAutoSubmit: () => { submitRef.current(true); },
  });

  /** The code editor, the same for every look of this page. */
  const codeEditor = (fontSize: number) => (
    <Editor
      key={selectedLanguage}
      height="100%"
      language={getLanguageForMonaco(selectedLanguage)}
      value={code}
      onChange={(value) => setCode(value || '')}
      theme="vs-dark"
      onMount={(editor, monaco) => {
        editorRef.current = editor;

        // Anti-cheat: block pasting external code into the editor, unless the trainer
        // turned that off in the assignment's test security.
        if (codingSecurity.blockCopyPaste) {
        const notifyPasteBlocked = () => {
          setError('📋 Pasting is disabled — please type your code.');
          window.setTimeout(() => setError(null), 2500);
        };
        // Override the paste keybinding (Ctrl/Cmd+V)
        editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyV, () => notifyPasteBlocked());
        editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyV, () => notifyPasteBlocked());
        // Catch context-menu / drag paste at the DOM level (capture phase)
        const dom = editor.getDomNode();
        if (dom) {
          dom.addEventListener('paste', (e) => {
            e.preventDefault();
            e.stopImmediatePropagation();
            notifyPasteBlocked();
          }, true);
          dom.addEventListener('drop', (e) => {
            e.preventDefault();
            e.stopImmediatePropagation();
            notifyPasteBlocked();
          }, true);
        }
        }

        // Disable built-in JS/TS diagnostics for non-JS/TS languages to avoid false errors
        const ts = (monaco.languages as any).typescript;
        if (ts) {
          ts.javascriptDefaults?.setDiagnosticsOptions({
            noSemanticValidation: true,
            noSyntaxValidation: true,
          });
          ts.typescriptDefaults?.setDiagnosticsOptions({
            noSemanticValidation: true,
            noSyntaxValidation: true,
          });
        }
      }}
      options={{
        minimap: { enabled: false },
        fontSize,
        lineNumbers: 'on',
        scrollBeyondLastLine: false,
        automaticLayout: true,
        tabSize: 2,
        wordWrap: 'on',
        padding: { top: 16, bottom: 16 },
        fontFamily: "'Fira Code', 'Consolas', 'Monaco', monospace",
        fontLigatures: true,
        cursorBlinking: 'smooth',
        smoothScrolling: true,
        renderLineHighlight: 'all',
        suggestOnTriggerCharacters: true,
        quickSuggestions: { other: true, comments: false, strings: true },
        acceptSuggestionOnEnter: 'on',
        snippetSuggestions: 'inline',
        wordBasedSuggestions: 'currentDocument',
        parameterHints: { enabled: true },
        bracketPairColorization: { enabled: true },
        autoClosingBrackets: 'always',
        autoClosingQuotes: 'always',
        autoIndent: 'full',
        formatOnPaste: true,
        formatOnType: true,
      }}
    />
  );

  /* An LMS student gets the LMS look (pages/LmsStudent/AssignmentWork). CareerPilot, and the web workspace, keep theirs. */
  const submitted = !!submission && (submission.status === SubmissionStatus.SUBMITTED || submission.status === SubmissionStatus.GRADED || (submission.status as string) === 'late');
  const attemptLimit = assignment?.settings?.maxAttempts || assignment?.maxAttempts || 0;
  const webWorkOpen = assignment?.type === AssignmentType.WEB && !showInstructionsPage && !!submission && !submitted;
  if (!cpMode && lmsStudent && !webWorkOpen) return (
    <AssignmentWork v={{
      assignment, submission, loading, error, clearError: () => setError(null), previewMode, exitLabel, onExit: exit,
      phase: submitted ? 'submitted' : showInstructionsPage ? 'brief' : 'work', starting, onStart: handleStartAssignment,
      canRetry: attemptLimit === 0 || (submission?.attemptNumber || 1) < attemptLimit, attemptLimit, retrying, onRetry: handleRetry, onResult: () => navigate(resultPath),
      timeRemaining, timeText: timeRemaining !== null ? formatTime(timeRemaining) : '', lastSaved, saving, onSave: () => handleSave(false), running, onRun: handleRun, submitting, onSubmit: () => handleSubmit(),
      tab: activeTab, setTab: setActiveTab, hiddenTests: assignment ? hiddenTestCount(assignment) : 0, noSelect: codingSecurity.blockCopyTask,
      language: selectedLanguage, setLanguage: handleLanguageChange, editor: () => codeEditor(Math.round(13.5 / appZoom())),
      testResults, output, consoleOutput, runtimeError, hintLanguage, setHintLanguage, hintError, hintsUsed, maxHints,
      conceptHints, conceptHintLoading, onConceptHint: requestConceptHint, hintsByTestCase, hintLoadingIndex, onHint: requestHint,
      mcqAnswers, setMcqAnswers, theoryAnswer, setTheoryAnswer,
      onPasteBlocked: (e) => { e.preventDefault(); setError('Pasting is turned off. Type your answer.'); window.setTimeout(() => setError(null), 2500); },
      uploading, onUpload: handleUpload, onRemoveFile: handleRemoveFile, securityLayer,
    }} />
  );

  if (loading) {
    return (
      <div className="assignment-page">
        <div className="loading-spinner">
          <div className="spinner"></div>
        </div>
      </div>
    );
  }

  if (!assignment) {
    // The server's reason (a day not open yet, membership needed), not a generic "not found".
    return (
      <div className="assignment-page">
        <div className="empty-state">
          <div className="empty-state-icon">🔒</div>
          <h3>{error ? 'This assignment is not open' : 'Assignment not found'}</h3>
          <p>{error || 'It may have been removed, or the link is wrong.'}</p>
          <button className="btn btn-primary" onClick={exit}>← {exitLabel}</button>
        </div>
      </div>
    );
  }

  // Already submitted
  if (submission && (submission.status === SubmissionStatus.SUBMITTED || submission.status === SubmissionStatus.GRADED || (submission.status as string) === 'late')) {
    const limit = assignment.settings?.maxAttempts || assignment.maxAttempts || 0;
    const canRetry = limit === 0 || (submission.attemptNumber || 1) < limit;
    return (
      <div className="assignment-page">
        <div className="empty-state">
          <div className="empty-state-icon">✅</div>
          <h3>Submitted</h3>
          <p>
            You handed in attempt {submission.attemptNumber || 1}
            {limit > 0 ? ` of ${limit}` : ''}.{canRetry ? ' You can see your result, or try again.' : ''}
          </p>
          {error && <div className="alert alert-error" style={{ margin: '0 auto 12px', maxWidth: 520 }}>{error}</div>}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button className="btn btn-primary" onClick={() => navigate(resultPath)}>View result</button>
            {canRetry && (
              <button className="btn btn-secondary" onClick={handleRetry} disabled={retrying}>
                {retrying ? 'Starting…' : 'Try again'}
              </button>
            )}
            <button className="btn btn-secondary" onClick={exit}>← {exitLabel}</button>
          </div>
          {submission.shareToken && assignment && (
            <div style={{ marginTop: '16px' }}>
              <ShareOnLinkedIn
                shareToken={submission.shareToken}
                title={assignment.title}
                type="assignment"
                percentage={submission.percentage}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  // Show instructions page before starting
  if (showInstructionsPage) {
    const timeMinutes = assignment.settings?.timeLimitMinutes || 0;
    const estimatedTime = timeMinutes
      ? timeMinutes >= 60
        ? `${(timeMinutes / 60).toFixed(timeMinutes % 60 === 0 ? 0 : 1)} Hours`
        : `${timeMinutes} Minutes`
      : 'Self-paced';
    const dueLabel = assignment.dueDate
      ? new Date(assignment.dueDate).toLocaleString('en-IN', {
          day: 'numeric', month: 'long', year: 'numeric',
          hour: '2-digit', minute: '2-digit'
        })
      : 'No deadline';
    const categoryLabel = assignment.topics?.length
      ? assignment.topics.slice(0, 2).join(' • ')
      : (assignment.type ? assignment.type.toUpperCase() : 'General');
    const maxAttempts = assignment.settings?.maxAttempts || assignment.maxAttempts || 0;
    const submissionsLabel = maxAttempts > 0 ? `${maxAttempts} attempt${maxAttempts === 1 ? '' : 's'} allowed` : 'Unlimited attempts';
    const startKind = submissionKindFor(assignment.type);
    const startLabel = assignment.type === AssignmentType.WEB ? 'Start building →' : startKind === 'code' ? 'Start coding →' : startKind === 'written' ? 'Start writing →' : startKind === 'files' ? 'Start →' : 'Start →';
    const hasSamples = (assignment.type === AssignmentType.CODING || assignment.type === AssignmentType.SQL || assignment.type === AssignmentType.WEB)
      && (assignment.testCases || []).some(tc => !tc.isHidden);
    const typeIcon = startKind === 'code' ? '💻' : startKind === 'written' ? '📝' : startKind === 'files' ? '📎' : '🧩';
    const tips: string[] = assignment.type === AssignmentType.WEB
      ? ['Look at the design and the checklist before you start', 'Copy the image links and colour codes from the Design tab', 'Check your page at Mobile width as well as Desktop', 'Use clear class names and semantic tags (header, nav, main, footer)']
      : startKind === 'code'
      ? ['Read the problem twice before you write any code', 'Run your code on the examples first', 'Think about edge cases: empty input, zero, very large values', 'Keep names clear, so your code explains itself']
      : startKind === 'written'
        ? ['Answer every part of the brief', 'Put the link to your work first', 'Say what you built, and what you could not finish']
        : ['Check the brief for what to include', 'Name your files clearly', 'Add a short note if anything needs explaining'];
    const typeLabel = (({ mcq: 'Quiz', file_upload: 'File upload', sql: 'SQL' } as Record<string, string>)[assignment.type]
      || (assignment.type || 'task').charAt(0).toUpperCase() + (assignment.type || 'task').slice(1)) + ' task';
    const levelLabel = (assignment.difficulty || 'medium').charAt(0).toUpperCase() + (assignment.difficulty || 'medium').slice(1);

    return (
      <div className="asgn-detail">
        {previewMode && <div className="asgn-preview-strip">👁 Student preview — nothing here is saved or submitted.</div>}
        {/* Hero */}
        <div className="asgn-hero">
          <div className="asgn-hero-inner">
            <button className="asgn-back" onClick={exit}>
              ← {exitLabel}
            </button>
            <h1 className="asgn-hero-title">{assignment.title}</h1>
            {assignment.topics?.length > 0 && (
              <p className="asgn-hero-sub">{assignment.topics.join(' • ')}</p>
            )}
            <div className="asgn-hero-badges">
              <span className="asgn-hero-badge">🏆 {assignment.totalPoints} Points</span>
              <span className="asgn-hero-badge">📊 {levelLabel} level</span>
              <span className="asgn-hero-badge">{typeIcon} {typeLabel}</span>
            </div>
          </div>
        </div>

        {/* Meta cards */}
        <div className="asgn-meta-row">
          <div className="asgn-meta-card">
            <span className="asgn-meta-ico" style={{ background: '#ede9fe', color: '#7c3aed' }}>📅</span>
            <div>
              <div className="asgn-meta-label">Due Date</div>
              <div className="asgn-meta-value">{dueLabel}</div>
            </div>
          </div>
          <div className="asgn-meta-card">
            <span className="asgn-meta-ico" style={{ background: '#fef3c7', color: '#d97706' }}>⏱️</span>
            <div>
              <div className="asgn-meta-label">Estimated Time</div>
              <div className="asgn-meta-value">{estimatedTime}</div>
            </div>
          </div>
          <div className="asgn-meta-card">
            <span className="asgn-meta-ico" style={{ background: '#d1fae5', color: '#059669' }}>🏷️</span>
            <div>
              <div className="asgn-meta-label">Category</div>
              <div className="asgn-meta-value">{categoryLabel}</div>
            </div>
          </div>
          <div className="asgn-meta-card">
            <span className="asgn-meta-ico" style={{ background: '#dbeafe', color: '#2563eb' }}>📄</span>
            <div>
              <div className="asgn-meta-label">Submissions</div>
              <div className="asgn-meta-value">{submissionsLabel}</div>
            </div>
          </div>
        </div>

        {/* Body: content + sidebar */}
        <div className="asgn-body">
          <div className="asgn-main">
            <div className="asgn-card">
              <div className="asgn-title-banner">
                {typeIcon} {assignment.title}
              </div>

              <div className="asgn-section" id="asgn-description">
                <h3 className="asgn-h3">📋 Description</h3>
                <div
                  className="rich-content asgn-rich"
                  dangerouslySetInnerHTML={{ __html: briefHtml(assignment.description) || 'No description provided.' }}
                />
              </div>

              {assignment.instructions && (
                <div className="asgn-section" id="asgn-instructions">
                  <h3 className="asgn-h3">📖 Instructions</h3>
                  <div
                    className="rich-content asgn-rich"
                    dangerouslySetInnerHTML={{ __html: briefHtml(assignment.instructions) }}
                  />
                </div>
              )}

              {assignment.type === AssignmentType.WEB && assignment.web && (
                <div className="asgn-section" id="asgn-design">
                  <h3 className="asgn-h3">🎨 Design</h3>
                  <WebDesignPanel web={assignment.web} />
                </div>
              )}

              {(assignment.type === AssignmentType.CODING || assignment.type === AssignmentType.SQL || assignment.type === AssignmentType.WEB)
                && assignment.testCases.some(tc => !tc.isHidden) && (
                <div className="asgn-section" id="asgn-samples">
                  <h3 className="asgn-h3">🧪 Sample Input / Output</h3>
                  {assignment.testCases.filter(tc => !tc.isHidden).map((tc, index) => (
                    <div key={index} className="asgn-sample">
                      <div className="asgn-sample-head">Example {index + 1}{tc.description ? ` — ${tc.description}` : ''}</div>
                      <div className="asgn-sample-grid">
                        <div>
                          <div className="asgn-sample-label">Input</div>
                          <pre className="asgn-pre">{tc.input || '(no input)'}</pre>
                        </div>
                        <div>
                          <div className="asgn-sample-label">Expected Output</div>
                          <pre className="asgn-pre">{tc.expectedOutput}</pre>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="asgn-section" id="asgn-guidelines">
                <h3 className="asgn-h3">⚠️ Important Notes</h3>
                <ul className="asgn-notes">
                  <li>Make sure you understand the requirements before starting</li>
                  <li>Your progress will be auto-saved every 30 seconds</li>
                  {timeMinutes > 0 && <li>This assignment has a time limit of {timeMinutes} minutes</li>}
                  {maxAttempts > 0 && <li>You have {maxAttempts} attempt(s) for this assignment</li>}
                  <li>Click Submit when you're ready to finalize your work</li>
                </ul>
              </div>
            </div>
          </div>

          {/* Sidebar */}
          <aside className="asgn-side">
            <div className="asgn-side-card">
              <div className="asgn-side-title">🔗 Quick Links</div>
              <a className="asgn-quick" href="#asgn-description">Problem Statement <span>›</span></a>
              {assignment.instructions && <a className="asgn-quick" href="#asgn-instructions">Instructions <span>›</span></a>}
              {hasSamples && <a className="asgn-quick" href="#asgn-samples">Sample Input / Output <span>›</span></a>}
              <a className="asgn-quick" href="#asgn-guidelines">Guidelines <span>›</span></a>
            </div>

            <div className="asgn-side-card asgn-tips">
              <div className="asgn-side-title">💡 Tips</div>
              <ul className="asgn-tips-list">
                {tips.map(t => <li key={t}>{t}</li>)}
              </ul>
            </div>

            <div className="asgn-side-card asgn-help">
              <div className="asgn-side-title">❓ Need Help?</div>
              <p className="asgn-help-text">Stuck somewhere? Get help from your instructor or peers.</p>
              <button className="asgn-help-btn" onClick={() => navigate(cpMode ? '/careerpilot/support' : '/assignments')}>Ask a Question</button>
            </div>
          </aside>
        </div>

        {/* Sticky footer */}
        <div className="asgn-footer">
          <div className="asgn-footer-inner">
            <div className="asgn-progress">
              {/* A failed start used to do nothing visible: the reason is shown here. */}
              {error
                ? <span className="asgn-progress-label" style={{ color: '#B42318', fontWeight: 700 }}>{error}</span>
                : <span className="asgn-progress-label">{submissionsLabel} · {estimatedTime}</span>}
            </div>
            <div className="asgn-footer-actions">
              <button className="asgn-btn-ghost" onClick={exit}>← {exitLabel}</button>
              <button className="asgn-btn-primary" onClick={handleStartAssignment} disabled={starting}>
                {starting ? '⏳ Starting…' : startLabel}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // A web assignment has its own workspace: all its files, a live preview, the design brief.
  if (assignment.type === AssignmentType.WEB && submission) {
    return (
      <WebWorkspace
        assignment={assignment}
        submission={submission}
        previewMode={previewMode}
        exitLabel={exitLabel}
        onExit={exit}
        onSubmitted={() => navigate(resultPath)}
        timeRemaining={timeRemaining}
      />
    );
  }

  return (
    <div className="workspace-container">
      {securityLayer}
      {previewMode && <div className="asgn-preview-strip">👁 Student preview — nothing here is saved or submitted.</div>}
      {/* Header */}
      <div className="workspace-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <button
            className="btn btn-secondary btn-sm"
            onClick={exit}
            style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: '#e5e7eb' }}
          >
            ← {exitLabel}
          </button>
          <div>
            <h2 style={{ margin: 0, fontSize: '18px', color: 'white' }}>{assignment.title}</h2>
            <span style={{ color: '#9ca3af', fontSize: '14px' }}>
              🏆 {assignment.totalPoints} pts • 📊 {assignment.difficulty}
            </span>
          </div>
        </div>
        
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {timeRemaining !== null && (
            <div style={{
              padding: '8px 16px',
              background: timeRemaining < 300000 ? 'rgba(239, 68, 68, 0.2)' : 'rgba(255,255,255,0.1)',
              color: timeRemaining < 300000 ? '#fca5a5' : '#e5e7eb',
              borderRadius: '8px',
              fontWeight: 600,
              fontFamily: "'Fira Code', monospace",
              border: timeRemaining < 300000 ? '1px solid rgba(239, 68, 68, 0.3)' : '1px solid rgba(255,255,255,0.1)'
            }}>
              ⏱️ {formatTime(timeRemaining)}
            </div>
          )}
          
          {lastSaved && (
            <span style={{ color: '#9ca3af', fontSize: '13px' }}>
              ✓ Saved {lastSaved.toLocaleTimeString()}
            </span>
          )}
          
          {(assignment.type === AssignmentType.CODING || assignment.type === AssignmentType.SQL || assignment.type === AssignmentType.WEB) && (
            <button 
              className="btn"
              onClick={() => handleSave(false)}
              disabled={saving}
              style={{ 
                background: 'rgba(255,255,255,0.1)', 
                border: '1px solid rgba(255,255,255,0.2)',
                color: '#e5e7eb'
              }}
            >
              {saving ? '⏳ Saving...' : '💾 Save'}
            </button>
          )}
          
          {(assignment.type === AssignmentType.CODING || assignment.type === AssignmentType.SQL || assignment.type === AssignmentType.WEB) && (
            <button 
              className="btn"
              onClick={handleRun}
              disabled={running}
              style={{ 
                background: '#059669', 
                border: 'none',
                color: 'white'
              }}
            >
              {running ? '⏳ Running...' : '▶️ Run'}
            </button>
          )}
          
          <button 
            className="btn"
            onClick={() => handleSubmit()}
            disabled={submitting}
            style={{ 
              background: 'linear-gradient(135deg, #005897 0%, #0077cc 100%)', 
              border: 'none',
              color: 'white',
              fontWeight: 600
            }}
          >
            {submitting ? '⏳ Submitting...' : '📤 Submit'}
          </button>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="alert alert-error" style={{ margin: '0 16px' }}>
          {error}
          <button 
            style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer' }}
            onClick={() => setError(null)}
          >
            ✕
          </button>
        </div>
      )}

      {/* Workspace */}
      <SplitWorkspace storageKey="assignment-workspace" className="workspace-layout" stackBelow={900} defaultPct={38} left={<>
        {/* Left Panel - Problem/Instructions */}
        <div className="workspace-problem" data-noselect={codingSecurity.blockCopyTask ? '' : undefined}>
          <div className="tabs" style={{ borderBottom: '1px solid #e5e7eb', padding: '0 16px' }}>
            <button 
              className={`tab ${activeTab === 'instructions' ? 'active' : ''}`}
              onClick={() => setActiveTab('instructions')}
            >
              📋 Instructions
            </button>
            <button 
              className={`tab ${activeTab === 'output' ? 'active' : ''}`}
              onClick={() => setActiveTab('output')}
            >
              📤 Output {testResults && testResults.length > 0 && `(${testResults.filter(r => r.passed).length}/${testResults.length})`}
            </button>
          </div>
          
          <div style={{ padding: '16px', overflow: 'auto', flex: 1 }}>
            {activeTab === 'instructions' ? (
              <>
                {(assignment.description || '').replace(/<[^>]*>|&nbsp;/g, '').trim() && <div style={{ marginBottom: '20px' }}>
                  <h3 style={{ marginBottom: '8px' }}>📖 Problem Description</h3>
                  <div 
                    style={{ 
                      background: '#f9fafb', 
                      padding: '16px', 
                      borderRadius: '8px',
                      lineHeight: 1.6
                    }}
                    className="rich-content"
                    dangerouslySetInnerHTML={{ __html: briefHtml(assignment.description) }}
                  />
                </div>}

                {/* AI Hint — explain the problem's key concept before writing any code */}
                {assignment.enableHints && (assignment.type === AssignmentType.CODING || assignment.type === AssignmentType.SQL || assignment.type === AssignmentType.WEB) && (
                  <div style={{ marginBottom: '20px', padding: '16px', background: '#f5f3ff', borderRadius: '8px', border: '1px solid #ddd6fe' }}>
                    {hintError && (
                      <div style={{ marginBottom: '12px', padding: '10px 14px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', color: '#dc2626', fontSize: '13px' }}>
                        {hintError}
                      </div>
                    )}
                    {conceptHints.length === 0 && (
                      <div style={{ fontWeight: 500, marginBottom: '2px', color: '#4c1d95' }}>💡 Not sure what this problem is asking?</div>
                    )}
                    <div style={{ fontSize: '13px', color: '#6d28d9', marginBottom: conceptHints.length ? '12px' : '10px' }}>
                      AI will explain the key concept with a simple example — no code, no solution.
                    </div>

                    {conceptHints.map((h, i) => (
                      <div key={i} style={{ marginBottom: '12px', paddingBottom: '12px', borderBottom: i < conceptHints.length - 1 ? '1px solid #ddd6fe' : 'none' }}>
                        <div style={{ fontSize: '12px', fontWeight: 600, color: '#6d28d9', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                          💡 Hint {i + 1} {h.language === 'te' ? '(తెలుగు)' : '(English)'}
                        </div>
                        <p style={{ margin: 0, fontSize: '14px', color: '#4c1d95', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                          {h.text}
                        </p>
                      </div>
                    ))}

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => setHintLanguage('en')}
                          style={{
                            padding: '4px 10px', fontSize: '12px', borderRadius: '6px', cursor: 'pointer',
                            border: hintLanguage === 'en' ? '1px solid #7c3aed' : '1px solid #ddd6fe',
                            background: hintLanguage === 'en' ? '#7c3aed' : 'white',
                            color: hintLanguage === 'en' ? 'white' : '#7c3aed'
                          }}
                        >
                          English
                        </button>
                        <button
                          type="button"
                          onClick={() => setHintLanguage('te')}
                          style={{
                            padding: '4px 10px', fontSize: '12px', borderRadius: '6px', cursor: 'pointer',
                            border: hintLanguage === 'te' ? '1px solid #7c3aed' : '1px solid #ddd6fe',
                            background: hintLanguage === 'te' ? '#7c3aed' : 'white',
                            color: hintLanguage === 'te' ? 'white' : '#7c3aed'
                          }}
                        >
                          తెలుగు
                        </button>
                      </div>
                      {hintsUsed >= maxHints ? (
                        <span style={{ fontSize: '13px', color: '#9ca3af' }}>
                          No more hints available ({hintsUsed}/{maxHints} used)
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={requestConceptHint}
                          disabled={conceptHintLoading}
                          style={{
                            background: '#7c3aed', color: 'white', border: 'none',
                            padding: '6px 14px', fontSize: '13px', borderRadius: '6px',
                            cursor: conceptHintLoading ? 'default' : 'pointer',
                            opacity: conceptHintLoading ? 0.7 : 1
                          }}
                        >
                          {conceptHintLoading ? '⏳ Thinking...' : conceptHints.length
                            ? `💡 Get Another Hint (${hintsUsed}/${maxHints} used)`
                            : `💡 Explain This Problem (${hintsUsed}/${maxHints} used)`}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {assignment.instructions && (
                  <div style={{ marginBottom: '20px' }}>
                    <h3 style={{ marginBottom: '8px' }}>📝 Instructions</h3>
                    <div 
                      style={{ 
                        background: '#f9fafb', 
                        padding: '16px', 
                        borderRadius: '8px',
                        lineHeight: 1.6
                      }}
                      className="rich-content"
                      dangerouslySetInnerHTML={{ __html: briefHtml(assignment.instructions) }}
                    />
                  </div>
                )}
                
                {/* Test Cases (visible ones) */}
                {(assignment.type === AssignmentType.CODING || assignment.type === AssignmentType.SQL || assignment.type === AssignmentType.WEB) && (
                  <div>
                    <h3 style={{ marginBottom: '8px' }}>🧪 Test Cases</h3>
                    {assignment.testCases.filter(tc => !tc.isHidden).map((tc, index) => (
                      <div key={index} className="test-case-card" style={{ marginBottom: '12px' }}>
                        <div className="test-case-header">
                          <span>Example {index + 1}</span>
                          {tc.description && <span style={{ color: '#6b7280' }}>{tc.description}</span>}
                        </div>
                        <div className="test-case-content">
                          <div style={{ marginBottom: '8px' }}>
                            <strong>Input:</strong>
                            <pre style={{ 
                              background: '#f3f4f6', 
                              padding: '8px', 
                              borderRadius: '4px',
                              margin: '4px 0 0',
                              fontSize: '14px',
                              fontFamily: 'monospace'
                            }}>
                              {tc.input || '(no input)'}
                            </pre>
                          </div>
                          <div>
                            <strong>Expected Output:</strong>
                            <pre style={{ 
                              background: '#f3f4f6', 
                              padding: '8px', 
                              borderRadius: '4px',
                              margin: '4px 0 0',
                              fontSize: '14px',
                              fontFamily: 'monospace'
                            }}>
                              {tc.expectedOutput}
                            </pre>
                          </div>
                        </div>
                      </div>
                    ))}
                    {hiddenTestCount(assignment) > 0 && (
                      <div style={{ 
                        padding: '12px', 
                        background: '#fef3c7', 
                        borderRadius: '8px',
                        color: '#92400e',
                        fontSize: '14px'
                      }}>
                        🔒 {hiddenTestCount(assignment)} hidden test case(s) will be run on submission
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="test-results">
                {webPreview !== null ? (
                  <div style={{ padding: '16px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: '#6b7280', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      🌐 Live Preview
                    </div>
                    <iframe
                      title="Web Preview"
                      srcDoc={webPreview}
                      sandbox="allow-scripts allow-modals"
                      style={{ width: '100%', height: '440px', border: '1px solid #e5e7eb', borderRadius: '8px', background: '#fff' }}
                    />
                  </div>
                ) : running ? (
                  <div className="empty-state" style={{ padding: '40px 0' }}>
                    <div className="empty-state-icon" style={{ fontSize: '48px' }}>⏳</div>
                    <h3>Running your code...</h3>
                    <p>Please wait while we execute your solution</p>
                  </div>
                ) : (
                <>
                {/* Console Output — raw program stdout, shown for all languages */}
                {consoleOutput !== null && (
                  <div style={{ padding: '16px 16px 0' }}>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: '#6b7280', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      🖥️ Console Output
                    </div>
                    <pre style={{ background: '#0f172a', color: '#e2e8f0', padding: '14px 16px', borderRadius: '8px', margin: 0, fontSize: '13px', fontFamily: "'Fira Code', monospace", whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: '260px', overflow: 'auto' }}>
                      {consoleOutput.trim() ? consoleOutput : '(no output)'}
                    </pre>
                    {runtimeError && (
                      <pre style={{ background: '#fef2f2', color: '#dc2626', padding: '10px 12px', borderRadius: '6px', margin: '8px 0 0', fontSize: '13px', fontFamily: "'Fira Code', monospace", whiteSpace: 'pre-wrap', wordBreak: 'break-word', border: '1px solid #fecaca' }}>
                        ⚠️ {runtimeError}
                      </pre>
                    )}
                  </div>
                )}
                {output ? (
                  <div style={{ padding: '16px' }}>
                    <div style={{ 
                      padding: '16px', 
                      background: output.startsWith('Compilation Error') ? '#fef3cd' : '#fef2f2', 
                      borderRadius: '8px',
                      border: output.startsWith('Compilation Error') ? '1px solid #ffc107' : '1px solid #fecaca',
                      color: output.startsWith('Compilation Error') ? '#856404' : '#dc2626'
                    }}>
                      {output.startsWith('Compilation Error') ? (
                        <>
                          <strong>🔧 Compilation Error</strong>
                          <pre style={{ 
                            margin: '12px 0 0', 
                            padding: '12px',
                            background: 'rgba(0,0,0,0.05)',
                            borderRadius: '4px',
                            whiteSpace: 'pre-wrap',
                            fontFamily: 'monospace',
                            fontSize: '13px',
                            color: '#c53030'
                          }}>
                            {output.replace('Compilation Error:\n\n', '')}
                          </pre>
                          <p style={{ margin: '12px 0 0', fontSize: '13px', color: '#6b7280' }}>
                            💡 Tip: Check your code for syntax errors like missing semicolons, unmatched brackets, or typos.
                          </p>
                        </>
                      ) : (
                        <>
                          <strong>⚠️ Error:</strong> {output.replace('Error: ', '')}
                        </>
                      )}
                    </div>
                  </div>
                ) : testResults && testResults.length > 0 ? (
                  <div style={{ padding: '16px' }}>
                    {hintError && (
                      <div style={{ marginBottom: '16px', padding: '10px 14px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', color: '#dc2626', fontSize: '13px' }}>
                        {hintError}
                      </div>
                    )}
                    {/* Summary */}
                    <div style={{ 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'space-between',
                      marginBottom: '20px',
                      padding: '16px',
                      background: testResults.every(r => r.passed) ? '#ecfdf5' : '#fef2f2',
                      borderRadius: '10px',
                      border: `1px solid ${testResults.every(r => r.passed) ? '#a7f3d0' : '#fecaca'}`
                    }}>
                      <div>
                        <h3 style={{ 
                          margin: 0, 
                          color: testResults.every(r => r.passed) ? '#059669' : '#dc2626',
                          fontSize: '18px'
                        }}>
                          {testResults.every(r => r.passed) ? '🎉 All Tests Passed!' : '❌ Some Tests Failed'}
                        </h3>
                        <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: '14px' }}>
                          {testResults.filter(r => r.passed).length} of {testResults.length} test cases passed
                        </p>
                      </div>
                      <div style={{ 
                        fontSize: '32px', 
                        fontWeight: 700,
                        color: testResults.every(r => r.passed) ? '#059669' : '#dc2626'
                      }}>
                        {testResults.filter(r => r.passed).length}/{testResults.length}
                      </div>
                    </div>

                    {/* Individual Test Results */}
                    {testResults.map((result, index) => (
                      <div 
                        key={index}
                        className={`test-result-card ${result.passed ? 'passed' : 'failed'}`}
                        style={{ 
                          background: 'white',
                          border: `1px solid ${result.passed ? '#a7f3d0' : '#fecaca'}`,
                          borderRadius: '10px',
                          marginBottom: '12px',
                          overflow: 'hidden'
                        }}
                      >
                        {/* Header */}
                        <div style={{ 
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '12px 16px',
                          background: result.passed ? '#ecfdf5' : '#fef2f2',
                          borderBottom: `1px solid ${result.passed ? '#a7f3d0' : '#fecaca'}`
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <span style={{ fontSize: '20px' }}>{result.passed ? '✅' : '❌'}</span>
                            <span style={{ fontWeight: 600, color: result.passed ? '#059669' : '#dc2626' }}>
                              Test Case #{index + 1}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '13px', color: '#6b7280' }}>
                            <span>⏱️ {result.executionTime}ms</span>
                            {result.memoryUsed > 0 && <span>💾 {result.memoryUsed}MB</span>}
                          </div>
                        </div>

                        {/* Body */}
                        <div style={{ padding: '16px' }}>
                          {/* Input */}
                          {result.input && (
                            <div style={{ marginBottom: '12px' }}>
                              <div style={{ 
                                fontSize: '12px', 
                                fontWeight: 600, 
                                color: '#6b7280', 
                                marginBottom: '6px',
                                textTransform: 'uppercase',
                                letterSpacing: '0.5px'
                              }}>
                                📥 Input
                              </div>
                              <pre style={{ 
                                background: '#f3f4f6', 
                                padding: '10px 12px', 
                                borderRadius: '6px',
                                margin: 0,
                                fontSize: '13px',
                                fontFamily: "'Fira Code', monospace",
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-all'
                              }}>
                                {result.input || '(no input)'}
                              </pre>
                            </div>
                          )}

                          {/* Expected vs Actual - Side by side */}
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                            {/* Expected Output */}
                            <div>
                              <div style={{ 
                                fontSize: '12px', 
                                fontWeight: 600, 
                                color: '#059669', 
                                marginBottom: '6px',
                                textTransform: 'uppercase',
                                letterSpacing: '0.5px'
                              }}>
                                ✓ Expected Output
                              </div>
                              <pre style={{ 
                                background: '#ecfdf5', 
                                padding: '10px 12px', 
                                borderRadius: '6px',
                                margin: 0,
                                fontSize: '13px',
                                fontFamily: "'Fira Code', monospace",
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-all',
                                border: '1px solid #a7f3d0'
                              }}>
                                {result.expectedOutput || '(empty)'}
                              </pre>
                            </div>

                            {/* Actual Output */}
                            <div>
                              <div style={{ 
                                fontSize: '12px', 
                                fontWeight: 600, 
                                color: result.passed ? '#059669' : '#dc2626', 
                                marginBottom: '6px',
                                textTransform: 'uppercase',
                                letterSpacing: '0.5px'
                              }}>
                                {result.passed ? '✓' : '✗'} Your Output
                              </div>
                              <pre style={{ 
                                background: result.passed ? '#ecfdf5' : '#fef2f2', 
                                padding: '10px 12px', 
                                borderRadius: '6px',
                                margin: 0,
                                fontSize: '13px',
                                fontFamily: "'Fira Code', monospace",
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-all',
                                border: `1px solid ${result.passed ? '#a7f3d0' : '#fecaca'}`
                              }}>
                                {result.actualOutput || '(no output)'}
                              </pre>
                            </div>
                          </div>

                          {/* Diff hint — where expected vs actual differ */}
                          {!result.passed && !result.error && (() => {
                            if (!(result.actualOutput || '').trim()) {
                              return (
                                <div style={{ marginTop: '12px', padding: '10px 12px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', fontSize: '13px', color: '#92400e' }}>
                                  ⚠️ Your program printed nothing. Make sure you read the input and print the result to the console (e.g. <code>System.out.println(...)</code> / <code>print(...)</code>).
                                </div>
                              );
                            }
                            if (!(result.expectedOutput || '').trim()) return null;
                            const exp = (result.expectedOutput || '').replace(/\r\n?/g, '\n').split('\n');
                            const act = (result.actualOutput || '').replace(/\r\n?/g, '\n').split('\n');
                            let idx = -1;
                            const n = Math.max(exp.length, act.length);
                            for (let i = 0; i < n; i++) { if ((exp[i] ?? '').replace(/\s+$/, '') !== (act[i] ?? '').replace(/\s+$/, '')) { idx = i; break; } }
                            if (idx < 0) return null;
                            const chip = { background: '#fff', padding: '1px 6px', borderRadius: '4px', fontFamily: "'Fira Code', monospace" } as React.CSSProperties;
                            return (
                              <div style={{ marginTop: '12px', padding: '10px 12px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', fontSize: '13px', color: '#b91c1c', lineHeight: 1.7 }}>
                                🔍 First difference at <b>line {idx + 1}</b>: expected <span style={chip}>{JSON.stringify(exp[idx] ?? '')}</span> but got <span style={chip}>{JSON.stringify(act[idx] ?? '')}</span>.
                              </div>
                            );
                          })()}

                          {/* Error Message */}
                          {result.error && (
                            <div style={{ marginTop: '12px' }}>
                              <div style={{ 
                                fontSize: '12px', 
                                fontWeight: 600, 
                                color: '#dc2626', 
                                marginBottom: '6px',
                                textTransform: 'uppercase',
                                letterSpacing: '0.5px'
                              }}>
                                ⚠️ Error
                              </div>
                              <pre style={{ 
                                background: '#fef2f2', 
                                padding: '10px 12px', 
                                borderRadius: '6px',
                                margin: 0,
                                fontSize: '13px',
                                fontFamily: "'Fira Code', monospace",
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-all',
                                border: '1px solid #fecaca',
                                color: '#dc2626'
                              }}>
                                {result.error}
                              </pre>
                            </div>
                          )}

                          {/* AI Hint */}
                          {assignment.enableHints && !result.passed && (
                            <div style={{ marginTop: '12px', padding: '12px', background: '#f5f3ff', borderRadius: '8px', border: '1px solid #ddd6fe' }}>
                              {(hintsByTestCase[index] || []).map((h, hi) => (
                                <div key={hi} style={{ marginBottom: '10px', paddingBottom: '10px', borderBottom: '1px solid #ddd6fe' }}>
                                  <div style={{ fontSize: '12px', fontWeight: 600, color: '#6d28d9', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                    💡 Hint {hi + 1} {h.language === 'te' ? '(తెలుగు)' : '(English)'}
                                  </div>
                                  <p style={{ margin: 0, fontSize: '14px', color: '#4c1d95', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                                    {h.text}
                                  </p>
                                </div>
                              ))}
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                                <div style={{ display: 'flex', gap: '6px' }}>
                                  <button
                                    type="button"
                                    onClick={() => setHintLanguage('en')}
                                    style={{
                                      padding: '4px 10px', fontSize: '12px', borderRadius: '6px', cursor: 'pointer',
                                      border: hintLanguage === 'en' ? '1px solid #7c3aed' : '1px solid #ddd6fe',
                                      background: hintLanguage === 'en' ? '#7c3aed' : 'white',
                                      color: hintLanguage === 'en' ? 'white' : '#7c3aed'
                                    }}
                                  >
                                    English
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setHintLanguage('te')}
                                    style={{
                                      padding: '4px 10px', fontSize: '12px', borderRadius: '6px', cursor: 'pointer',
                                      border: hintLanguage === 'te' ? '1px solid #7c3aed' : '1px solid #ddd6fe',
                                      background: hintLanguage === 'te' ? '#7c3aed' : 'white',
                                      color: hintLanguage === 'te' ? 'white' : '#7c3aed'
                                    }}
                                  >
                                    తెలుగు
                                  </button>
                                </div>
                                {hintsUsed >= maxHints ? (
                                  <span style={{ fontSize: '13px', color: '#9ca3af' }}>
                                    No more hints available for this problem ({hintsUsed}/{maxHints} used)
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => requestHint(index)}
                                    disabled={hintLoadingIndex === index}
                                    style={{
                                      background: '#7c3aed', color: 'white', border: 'none',
                                      padding: '6px 14px', fontSize: '13px', borderRadius: '6px',
                                      cursor: hintLoadingIndex === index ? 'default' : 'pointer',
                                      opacity: hintLoadingIndex === index ? 0.7 : 1
                                    }}
                                  >
                                    {hintLoadingIndex === index ? '⏳ Thinking...' : (hintsByTestCase[index] || []).length
                                      ? `💡 Get Another Hint (${hintsUsed}/${maxHints} used)`
                                      : `💡 Get AI Hint (${hintsUsed}/${maxHints} used)`}
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : consoleOutput === null ? (
                  <div className="empty-state" style={{ padding: '40px 0' }}>
                    <div className="empty-state-icon">▶️</div>
                    <h3>No Output Yet</h3>
                    <p>Click "Run" to execute your code and see output</p>
                  </div>
                ) : null}
                </>
                )}
              </div>
            )}
          </div>
        </div>

        </>} right={<>
        {/* Right Panel - Editor/Input */}
        <div className="workspace-editor">
          {/* Coding Assignment */}
          {(assignment.type === AssignmentType.CODING || assignment.type === AssignmentType.SQL || assignment.type === AssignmentType.WEB) && (
            <>
              <div className="language-pills" style={{ display: 'flex' }}>
                {assignment.allowedLanguages.map(lang => (
                  <button
                    key={lang}
                    className={`language-pill ${selectedLanguage === lang ? 'active' : ''}`}
                    onClick={() => handleLanguageChange(lang)}
                  >
                    {lang === 'javascript' && '🟨 JavaScript'}
                    {lang === 'python' && '🐍 Python'}
                    {lang === 'java' && '☕ Java'}
                    {lang === 'cpp' && '⚡ C++'}
                    {lang === 'c' && '🔧 C'}
                    {lang === 'typescript' && '🔵 TypeScript'}
                    {lang === 'csharp' && '🔷 C#'}
                    {lang === 'go' && '🐹 Go'}
                    {lang === 'rust' && '🦀 Rust'}
                    {lang === 'sql' && '🗄️ SQL'}
                    {lang === 'html' && '🌐 HTML'}
                    {lang === 'css' && '🎨 CSS'}
                    {!['javascript', 'python', 'java', 'cpp', 'c', 'typescript', 'csharp', 'go', 'rust', 'sql', 'html', 'css'].includes(lang) && lang}
                  </button>
                ))}
              </div>
              
              <div className="code-editor-container">
                {codeEditor(14)}
              </div>
            </>
          )}

          {/* MCQ Assignment */}
          {assignment.type === AssignmentType.MCQ && (
            <div style={{ padding: '24px', overflow: 'auto', background: '#f9fafb', height: '100%' }}>
              <h3 style={{ marginBottom: '20px', color: '#1a1a2e' }}>📋 Questions</h3>
              {assignment.mcqQuestions.map((q, qIndex) => (
                <div key={qIndex} className="mcq-card">
                  <div className="mcq-header">
                    <span>Question {qIndex + 1} of {assignment.mcqQuestions.length}</span>
                    <span style={{ color: '#005897', fontWeight: 600 }}>{q.points} pts</span>
                  </div>
                  <div className="mcq-content">
                    <p style={{ fontWeight: 600, marginBottom: '20px', fontSize: '16px', lineHeight: 1.5 }}>
                      {q.question}
                    </p>
                    <div className="mcq-options">
                      {q.options.map((opt, oIndex) => (
                        <div 
                          key={oIndex}
                          className={`mcq-option ${mcqAnswers[qIndex] === oIndex ? 'selected' : ''}`}
                          onClick={() => setMcqAnswers({ ...mcqAnswers, [qIndex]: oIndex })}
                        >
                          <span className="option-marker">
                            {String.fromCharCode(65 + oIndex)}
                          </span>
                          <span style={{ flex: 1 }}>{opt.text}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
              
              <div style={{ 
                background: 'white', 
                padding: '20px', 
                borderRadius: '12px',
                border: '1px solid #e5e7eb',
                position: 'sticky',
                bottom: -24,
                boxShadow: '0 -8px 20px rgba(15, 46, 77, .08)'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <h4 style={{ margin: 0 }}>Progress</h4>
                  <span style={{ fontWeight: 600, color: '#005897' }}>
                    {Object.keys(mcqAnswers).length}/{assignment.mcqQuestions.length}
                  </span>
                </div>
                <div style={{ 
                  background: '#e5e7eb', 
                  borderRadius: '6px', 
                  height: '10px',
                  overflow: 'hidden'
                }}>
                  <div style={{
                    width: `${(Object.keys(mcqAnswers).length / assignment.mcqQuestions.length) * 100}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #005897 0%, #0077cc 100%)',
                    transition: 'width 0.3s',
                    borderRadius: '6px'
                  }} />
                </div>
              </div>
            </div>
          )}

          {/* Theory Assignment */}
          {assignment.type === AssignmentType.THEORY && (
            <div className="theory-editor">
              <h3 style={{ marginBottom: '16px', color: '#1a1a2e' }}>📝 Your Answer</h3>
              <textarea
                value={theoryAnswer}
                onChange={(e) => setTheoryAnswer(e.target.value)}
                onPaste={(e) => {
                  e.preventDefault();
                  setError('📋 Pasting is disabled — please type your answer.');
                  window.setTimeout(() => setError(null), 2500);
                }}
                onDrop={(e) => e.preventDefault()}
                placeholder="Write your detailed answer here..."
              />
              <div style={{ 
                marginTop: '12px', 
                display: 'flex',
                justifyContent: 'space-between',
                color: '#6b7280',
                fontSize: '13px'
              }}>
                <span>💡 Supports rich text formatting</span>
                <span>{theoryAnswer.length} characters</span>
              </div>
            </div>
          )}

          {/* Project: handed in as a written submission — where the work is, and what was built */}
          {assignment.type === AssignmentType.PROJECT && (
            <div className="theory-editor">
              <h3 style={{ marginBottom: '8px', color: '#1a1a2e' }}>📁 Your Project Submission</h3>
              <p style={{ color: '#6b7280', marginBottom: '16px', fontSize: '14px' }}>
                Link to your work (a repository, document or shared folder) and describe what you built against the brief's
                deliverables. A reviewer grades it using the rubric.
              </p>
              <textarea
                value={theoryAnswer}
                onChange={(e) => setTheoryAnswer(e.target.value)}
                placeholder={'Link: https://…\n\nWhat I built, how it meets each deliverable, and anything I could not finish.'}
              />
              <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'flex-end', color: '#6b7280', fontSize: '13px' }}>
                <span>{theoryAnswer.length} characters</span>
              </div>
            </div>
          )}

          {/* File Upload Assignment */}
          {assignment.type === AssignmentType.FILE_UPLOAD && (
            <div style={{ padding: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', background: '#f9fafb' }}>
              <div style={{ textAlign: 'center', maxWidth: '400px' }}>
                <div style={{ fontSize: '64px', marginBottom: '20px' }}>📁</div>
                <h3 style={{ marginBottom: '8px', color: '#1a1a2e' }}>Upload Your Files</h3>
                <p style={{ color: '#6b7280', marginBottom: '24px' }}>
                  Drag and drop your project files here, or click to browse
                </p>
                <input
                  type="file"
                  multiple
                  style={{ display: 'none' }}
                  id="file-upload"
                  disabled={uploading}
                  onChange={(e) => { const f = e.target.files; handleUpload(f); e.target.value = ''; }}
                />
                <label htmlFor="file-upload" className="btn btn-primary" style={{ padding: '14px 32px', fontSize: '15px', opacity: uploading ? .7 : 1 }}>
                  {uploading ? '⏳ Uploading…' : '📎 Choose Files'}
                </label>
                <p style={{ color: '#6b7280', fontSize: 12.5, marginTop: 10 }}>Documents, images, zip files or source code · up to 25 MB each · 10 files</p>
                {!!submission?.uploadedFiles?.length && (
                  <ul style={{ listStyle: 'none', padding: 0, margin: '18px 0 0', textAlign: 'left', display: 'grid', gap: 8 }}>
                    {submission.uploadedFiles.map(f => (
                      <li key={f.filename} style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#fff', border: '1px solid #e5e7eb', borderRadius: 10, padding: '10px 12px' }}>
                        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#1a1a2e', fontWeight: 600 }}>📄 {f.originalName}</span>
                        <span style={{ color: '#6b7280', fontSize: 12.5 }}>{(f.size / 1024 / 1024).toFixed(2)} MB</span>
                        <button type="button" onClick={() => handleRemoveFile(f.filename)} style={{ border: 0, background: 'none', color: '#b42318', cursor: 'pointer', fontWeight: 700 }} aria-label={`Remove ${f.originalName}`}>Remove</button>
                      </li>
                    ))}
                  </ul>
                )}
                <textarea
                  value={theoryAnswer}
                  onChange={(e) => setTheoryAnswer(e.target.value)}
                  placeholder="A note for your reviewer (optional)"
                  rows={3}
                  style={{ width: '100%', marginTop: 16, border: '1px solid #e5e7eb', borderRadius: 10, padding: 10, fontFamily: 'inherit', fontSize: 14 }}
                />
                {error && <div className="alert alert-error" style={{ marginTop: 12 }}>{error}</div>}
              </div>
            </div>
          )}
        </div>
      </>} />
    </div>
  );
};

export default AssignmentWorkspace;
