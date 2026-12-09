import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AssignmentSecurity, submissionApi } from '../../api/assignmentApi';
import './workspaceSecurity.css';

/**
 * Test security for the coding and web workspaces, as the trainer set it on the assignment:
 *
 *  - TAB SWITCHES. Leaving the tab is counted on the submission and the student sees a warning. With
 *    auto-submit on, leaving again after the last warning hands the work in.
 *  - PASTE. Nothing can be pasted in from outside. What the student copied INSIDE the workspace (their
 *    own code, or a link / colour / font line from the Design tab's copy buttons) can still be pasted,
 *    so blocking paste does not break the brief's "Copy link" buttons.
 *  - THE TASK TEXT. Selection, copy and right-click are blocked inside anything marked data-noselect.
 *  - FULL SCREEN. The workspace asks for full screen and asks again when the student leaves it. Phones
 *    that cannot go full screen (iPhone Safari) are not blocked.
 *
 * Listeners sit on the document in the capture phase: the code editor handles paste on its own hidden
 * textarea and stops it propagating, so a listener lower down never runs. This is a deterrent, not a
 * security boundary.
 */

const copied = new Set<string>();
const norm = (t: string) => t.replace(/\r\n/g, '\n').trim();

/** Text copied inside the workspace; pasting it back is allowed even when paste is blocked. */
export function rememberCopied(text: string) {
  const t = norm(text);
  if (!t) return;
  copied.add(t);
  if (copied.size > 200) copied.delete(copied.values().next().value as string);
}
const isOwnCopy = (text: string) => { const t = norm(text); return !t || copied.has(t); };

export const DEFAULT_SECURITY: AssignmentSecurity = {
  tabSwitch: { enabled: false, maxWarnings: 3, autoSubmit: false },
  blockCopyPaste: true, blockCopyTask: false, requireFullScreen: false,
};

const canFullScreen = () => typeof document !== 'undefined' && !!document.fullscreenEnabled && !!document.documentElement.requestFullscreen;

export function useWorkspaceSecurity(opts: {
  security?: AssignmentSecurity | null;
  submissionId?: string;
  /** A trainer's preview: everything behaves the same, but nothing is recorded. */
  previewMode: boolean;
  /** The workspace already blocks paste its own way (the coding editor); skip this one. */
  handlePaste?: boolean;
  /** No longer working (submitted): stop enforcing. */
  active?: boolean;
  onAutoSubmit: () => void;
}): { layer: React.ReactNode } {
  const { security, submissionId, previewMode, handlePaste = true, active = true } = opts;
  const rules = security || null;
  const [warning, setWarning] = useState<{ count: number; max: number; autoSubmit: boolean } | null>(null);
  const [toast, setToast] = useState('');
  const [needFull, setNeedFull] = useState(false);
  const localCount = useRef(0);
  const autoRef = useRef(opts.onAutoSubmit);
  autoRef.current = opts.onAutoSubmit;
  const toastTimer = useRef<number>();

  const say = useCallback((t: string) => {
    setToast(t);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2800);
  }, []);

  // Tab switches
  const tabOn = !!(active && rules?.tabSwitch?.enabled);
  useEffect(() => {
    if (!tabOn || !rules) return;
    const onHide = () => {
      if (!document.hidden) return;
      const { maxWarnings, autoSubmit } = rules.tabSwitch;
      if (previewMode || !submissionId) {
        localCount.current += 1;
        setWarning({ count: localCount.current, max: maxWarnings, autoSubmit });
        return;
      }
      submissionApi.tabSwitch(submissionId).then(r => {
        const d = r.data.data;
        if (!d?.counted) return;
        if (d.autoSubmit) { setWarning(null); autoRef.current(); return; }
        setWarning({ count: d.tabSwitches, max: d.maxWarnings, autoSubmit });
      }).catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [tabOn, rules, previewMode, submissionId]);

  // Paste from outside the workspace
  const pasteOn = !!(active && handlePaste && rules?.blockCopyPaste);
  useEffect(() => {
    if (!pasteOn) return;
    const onPaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text/plain') ?? '';
      const hasFiles = !!e.clipboardData?.files?.length;
      if (!hasFiles && isOwnCopy(text)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      say('Pasting from outside this assignment is turned off. Text you copy inside it (the task, its links, your own code) still pastes.');
    };
    /**
     * Anything copied INSIDE the workspace may be pasted back: the task text and its links, the
     * instructions, any field. Only the editor's own copy and the Design tab buttons counted before, so a
     * link copied from the task was refused — "paste stops working after a couple of times" (2026-12-09).
     */
    const onCopy = () => {
      const t = document.activeElement;
      if ((t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) && !t.closest('.monaco-editor')) {
        const { selectionStart: a, selectionEnd: b } = t;
        if (a !== null && b !== null && b > a) rememberCopied(t.value.slice(a, b));
        return;
      }
      const sel = window.getSelection()?.toString() || '';
      if (sel) rememberCopied(sel);
    };
    const onDrop = (e: DragEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('.monaco-editor, textarea, input')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    document.addEventListener('paste', onPaste, true);
    document.addEventListener('drop', onDrop, true);
    document.addEventListener('copy', onCopy, true);
    document.addEventListener('cut', onCopy, true);
    return () => {
      document.removeEventListener('paste', onPaste, true); document.removeEventListener('drop', onDrop, true);
      document.removeEventListener('copy', onCopy, true); document.removeEventListener('cut', onCopy, true);
    };
  }, [pasteOn, say]);

  // The task text cannot be copied out
  const taskOn = !!(active && rules?.blockCopyTask);
  useEffect(() => {
    if (!taskOn) return;
    const inProtected = (t: EventTarget | null) => !!(t instanceof Element && t.closest('[data-noselect]'));
    const blockIfProtected = (e: Event) => { if (inProtected(e.target)) e.preventDefault(); };
    const blockCopy = (e: ClipboardEvent) => {
      const sel = window.getSelection();
      const node = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).commonAncestorContainer : null;
      const el = node instanceof Element ? node : node?.parentElement ?? null;
      if (inProtected(e.target) || (el && el.closest('[data-noselect]'))) { e.preventDefault(); say('The task text cannot be copied.'); }
    };
    document.addEventListener('copy', blockCopy, true);
    document.addEventListener('cut', blockCopy, true);
    document.addEventListener('contextmenu', blockIfProtected, true);
    document.addEventListener('dragstart', blockIfProtected, true);
    document.addEventListener('selectstart', blockIfProtected, true);
    document.body.classList.add('wsec-noselect');
    return () => {
      document.removeEventListener('copy', blockCopy, true);
      document.removeEventListener('cut', blockCopy, true);
      document.removeEventListener('contextmenu', blockIfProtected, true);
      document.removeEventListener('dragstart', blockIfProtected, true);
      document.removeEventListener('selectstart', blockIfProtected, true);
      document.body.classList.remove('wsec-noselect');
    };
  }, [taskOn, say]);

  // Full screen
  const fullOn = !!(active && rules?.requireFullScreen && canFullScreen());
  useEffect(() => {
    if (!fullOn) { setNeedFull(false); return; }
    const check = () => setNeedFull(!document.fullscreenElement);
    check();
    document.addEventListener('fullscreenchange', check);
    return () => document.removeEventListener('fullscreenchange', check);
  }, [fullOn]);
  useEffect(() => () => {
    // Leaving the workspace (or handing in) drops full screen it asked for.
    if (fullOn && document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
  }, [fullOn]);

  const enterFull = () => { document.documentElement.requestFullscreen?.().catch(() => setNeedFull(false)); };

  const layer = (
    <>
      {needFull && !warning && (
        <div className="wsec-back" role="dialog" aria-modal="true" aria-labelledby="wsec-full-title">
          <div className="wsec-modal">
            <span className="wsec-icon"><i className="bi bi-arrows-fullscreen" aria-hidden /></span>
            <h2 id="wsec-full-title">This assignment runs in full screen</h2>
            <p>Your trainer asked for full screen while you work. Your code is kept.</p>
            <button type="button" className="wsec-btn" onClick={enterFull}>Enter full screen</button>
          </div>
        </div>
      )}
      {warning && (
        <div className="wsec-back" role="alertdialog" aria-modal="true" aria-labelledby="wsec-warn-title">
          <div className="wsec-modal warn">
            <span className="wsec-icon warn"><i className="bi bi-exclamation-triangle-fill" aria-hidden /></span>
            <h2 id="wsec-warn-title">You left the assignment</h2>
            <p>
              Leaving this tab is recorded and your trainer sees it. This is warning <b>{Math.min(warning.count, warning.max)} of {warning.max}</b>.
              {warning.autoSubmit && (warning.count >= warning.max
                ? ' If you leave again, your work is submitted automatically.'
                : ` After ${warning.max} warnings, leaving again submits your work automatically.`)}
            </p>
            {previewMode && <p className="wsec-note">Preview: nothing was recorded.</p>}
            <button type="button" className="wsec-btn" onClick={() => setWarning(null)}>Back to the assignment</button>
          </div>
        </div>
      )}
      {toast && <div className="wsec-toast" role="status"><i className="bi bi-clipboard-x" aria-hidden /> {toast}</div>}
    </>
  );

  return { layer };
}
