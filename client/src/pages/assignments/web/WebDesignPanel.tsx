import React, { useEffect, useState } from 'react';
import { WebAssignmentConfig, WebCheckResult, googleFontsLink, copyText, absoluteAssetUrl, isSystemFont } from './webStack';

/**
 * The design brief as a student (or a trainer marking) sees it: the design to match shown large (click
 * for full size), the brief, the images to use with a copy button for each link, the palette as
 * swatches, the fonts with their <link> line, and the checklist — ticked or crossed when there are
 * results. Each section opens by default and folds away with a click on its heading.
 */
const WebDesignPanel: React.FC<{
  web: WebAssignmentConfig;
  results?: WebCheckResult[];
  /** Hide the checklist (it is shown elsewhere on that screen). */
  hideChecklist?: boolean;
  /** The workspace can show a design in its preview, beside the code. */
  onShowBeside?: (index: number) => void;
}> = ({ web, results, hideChecklist, onShowBeside }) => {
  const [copied, setCopied] = useState('');
  const [zoom, setZoom] = useState<string | null>(null);
  const [actual, setActual] = useState(false);
  useEffect(() => {
    if (!zoom) { setActual(false); return; }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setZoom(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoom]);
  const copy = async (key: string, text: string) => {
    if (await copyText(text)) { setCopied(key); window.setTimeout(() => setCopied(c => (c === key ? '' : c)), 1400); }
  };
  const fontLink = googleFontsLink(web.fonts || []);
  const resultOf = (id: string) => results?.find(r => r.id === id);
  const copyBtn = (k: string, text: string, label = 'Copy') => (
    <button type="button" className={`wd-copy${copied === k ? ' done' : ''}`} onClick={() => copy(k, text)}>
      <i className={`bi ${copied === k ? 'bi-check2' : 'bi-clipboard'}`} aria-hidden /> {copied === k ? 'Copied' : label}
    </button>
  );

  const sec = (key: string, icon: string, title: string, children: React.ReactNode, extra?: React.ReactNode) => (
    <details className="wd-sec" open key={key}>
      <summary>
        <h4><i className={`bi ${icon}`} aria-hidden /> {title}</h4>
        {extra}
        <i className="bi bi-chevron-down wd-chev" aria-hidden />
      </summary>
      <div className="wd-sec-body">{children}</div>
    </details>
  );

  return (
    <div className="wd">
      {(web.referenceImages || []).length > 0 && sec('refs', 'bi-image', web.referenceImages.length > 1 ? 'Match these designs' : 'Match this design', (
        <div className="wd-refs">
          {web.referenceImages.map((r, i) => (
            <figure key={i} className="wd-ref">
              <button type="button" onClick={() => setZoom(absoluteAssetUrl(r.url))} title="Open full size">
                <img src={absoluteAssetUrl(r.url)} alt={r.name || `Design ${i + 1}`} loading="lazy" />
                <span className="wd-ref-zoom"><i className="bi bi-arrows-fullscreen" aria-hidden /> Full size</span>
              </button>
              <figcaption>
                <span>{r.name || `Design ${i + 1}`}{r.note ? ` — ${r.note}` : ''}</span>
                {onShowBeside && (
                  <button type="button" className="wd-copy" onClick={() => onShowBeside(i)} title="Show this design in the preview, beside your code">
                    <i className="bi bi-layout-split" aria-hidden /> Show beside my code
                  </button>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      ))}

      {web.brief?.trim() && sec('brief', 'bi-card-text', 'Design brief', <div className="wd-brief">{web.brief}</div>)}

      {(web.assets || []).length > 0 && sec('assets', 'bi-images', 'Images to use', (
        <>
          <p className="wd-hint">Copy a link into <code>&lt;img src="…"&gt;</code> or a CSS <code>url(…)</code>.</p>
          <ul className="wd-assets">
            {web.assets.map((a, i) => {
              const url = absoluteAssetUrl(a.url);
              return (
                <li key={i}>
                  <img src={url} alt="" loading="lazy" />
                  <div className="wd-asset-main">
                    <strong>{a.name || `Image ${i + 1}`}</strong>
                    {a.note && <span>{a.note}</span>}
                    <code title={url}>{url}</code>
                  </div>
                  {copyBtn(`a${i}`, url, 'Copy link')}
                </li>
              );
            })}
          </ul>
        </>
      ))}

      {(web.colors || []).length > 0 && sec('colors', 'bi-palette', 'Colours', (
          <div className="wd-colors">
            {web.colors.map((c, i) => (
              <button key={i} type="button" className="wd-color" onClick={() => copy(`c${i}`, c.hex)} title="Copy the colour code">
                <span className="wd-swatch" style={{ background: c.hex }} />
                <span className="wd-color-text"><strong>{c.name || 'Colour'}</strong><code>{copied === `c${i}` ? 'Copied' : c.hex}</code></span>
              </button>
            ))}
          </div>
      ))}

      {(web.fonts || []).length > 0 && sec('fonts', 'bi-fonts', 'Fonts', (
        <>
          <div className="wd-fonts">
            {web.fonts.map((f, i) => (
              <div key={i} className="wd-font">
                <strong>{f.family}</strong>
                <span>{isSystemFont(f.family) ? 'already on every computer, no link needed' : `weights ${f.weights.replace(/;/g, ', ')}`}</span>
                {copyBtn(`f${i}`, `font-family: '${f.family}', sans-serif;`, 'Copy CSS')}
              </div>
            ))}
          </div>
          {fontLink && (
            <div className="wd-snippet">
              <code>{fontLink}</code>
              {copyBtn('fl', fontLink, 'Copy <link>')}
            </div>
          )}
        </>
      ))}

      {!hideChecklist && (web.requirements || []).length > 0 && sec('checks', 'bi-list-check', 'Your page must have', (
          <ul className="wd-checks">
            {web.requirements.map(r => {
              const res = resultOf(r.id);
              return (
                <li key={r.id} className={res ? (res.passed ? 'ok' : 'no') : ''}>
                  <i className={`bi ${res ? (res.passed ? 'bi-check-circle-fill' : 'bi-x-circle-fill') : 'bi-circle'}`} aria-hidden />
                  <span>{r.text}{res && !res.passed && res.detail ? <em> — {res.detail}</em> : null}</span>
                  <b>{r.points} pt{r.points === 1 ? '' : 's'}</b>
                </li>
              );
            })}
          </ul>
      ))}

      {zoom && (
        <div className={`wd-zoom${actual ? ' actual' : ''}`} role="dialog" aria-label="The design, full size" onClick={() => setZoom(null)}>
          <img src={zoom} alt="The design, full size" title={actual ? 'Fit to screen' : 'Actual size'} onClick={e => { e.stopPropagation(); setActual(a => !a); }} />
          <span className="wd-zoom-tip">{actual ? 'Click the picture to fit it to the screen' : 'Click the picture for actual size'} · Esc closes</span>
          <button type="button" aria-label="Close" onClick={() => setZoom(null)}><i className="bi bi-x-lg" /></button>
        </div>
      )}
    </div>
  );
};

export default WebDesignPanel;
