import { WebStack, WebFile, buildPreviewDoc } from './webStack';

/** Served from the client's public folder; loaded inside the sandboxed frame, never into the LMS page. */
const LIB_PATH = '/vendor/html-to-image-1.11.11.js';

/**
 * A picture of a page, for the author's "design to match": the page is run in a hidden sandboxed frame
 * (scripts allowed, no access to the LMS), laid out at desktop width, and drawn to a JPEG inside the
 * frame once its fonts and images have loaded. Used on the AI's reference page, so the design students
 * match uses exactly the brief's colours, fonts and photos.
 */
export function captureDesign(stack: WebStack, files: WebFile[], opts: { width?: number; maxHeight?: number; timeoutMs?: number } = {}): Promise<Blob> {
  const width = opts.width ?? 1280;
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    // In the viewport (browsers pause frames scrolled out of view) but invisible and untouchable.
    Object.assign(frame.style, { position: 'fixed', left: '0', top: '0', width: `${width}px`, height: '900px', border: '0', opacity: '0', pointerEvents: 'none', zIndex: '-1' });
    const id = Math.random().toString(36).slice(2);
    let finished = false;
    const done = (fn: () => void) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      window.removeEventListener('message', onMsg);
      frame.remove();
      fn();
    };
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.contentWindow) return;
      const d: any = e.data;
      if (!d || d.__cbPreview !== 1 || d.type !== 'capture' || d.id !== id) return;
      if (d.error || !d.dataUrl) return done(() => reject(new Error(d.error || 'The picture could not be made.')));
      fetch(d.dataUrl).then(r => r.blob()).then(b => done(() => resolve(b)), () => done(() => reject(new Error('The picture could not be read.'))));
    };
    const timer = window.setTimeout(() => done(() => reject(new Error('Making the picture took too long. Try again.'))), opts.timeoutMs ?? 30000);
    window.addEventListener('message', onMsg);
    frame.onload = () => {
      // Give scripts (React) and web fonts / photos a moment to arrive before drawing.
      window.setTimeout(() => {
        frame.contentWindow?.postMessage({ __cbPreview: 'capture', id, lib: `${window.location.origin}${LIB_PATH}`, maxHeight: opts.maxHeight ?? 2000 }, '*');
      }, stack === 'react' ? 2200 : 1500);
    };
    frame.srcdoc = buildPreviewDoc(stack, files);
    document.body.appendChild(frame);
  });
}
