import { useEffect, useRef } from 'react';

/** A text field with something typed in it has focus: a reload now could move things under the cursor. */
const typingNow = () => {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') return !!(el as HTMLTextAreaElement).value;
  if (el.tagName === 'INPUT') {
    const input = el as HTMLInputElement;
    return !['checkbox', 'radio', 'button', 'submit'].includes(input.type) && !!input.value;
  }
  return false;
};

/**
 * Calls `refresh` when the person comes back to this page after being away (another browser tab
 * or window) for at least `minAwayMs`. Nothing runs while the page is hidden: no polling, one
 * reload per return at most. While `paused` (a dialog open, rows ticked…) or while they have
 * text typed in a focused field, the return is skipped; the next return refreshes instead.
 */
export function useRefreshOnReturn(refresh: () => void, opts: { paused?: boolean; minAwayMs?: number } = {}) {
  const { paused = false, minAwayMs = 30000 } = opts;
  const refreshRef = useRef(refresh);
  const pausedRef = useRef(paused);
  refreshRef.current = refresh;
  pausedRef.current = paused;

  useEffect(() => {
    let awaySince: number | null = document.hidden ? Date.now() : null;
    const leave = () => { if (awaySince === null) awaySince = Date.now(); };
    const back = () => {
      if (document.hidden) return;
      const since = awaySince;
      awaySince = null;
      if (since === null || Date.now() - since < minAwayMs) return;
      if (pausedRef.current || typingNow()) return;
      refreshRef.current();
    };
    const onVisibility = () => (document.hidden ? leave() : back());
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', leave);
    window.addEventListener('focus', back);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', leave);
      window.removeEventListener('focus', back);
    };
  }, [minAwayMs]);
}

export default useRefreshOnReturn;
