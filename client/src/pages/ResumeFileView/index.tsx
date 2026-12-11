import React, { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { isOwnUpload, resumeFileName } from '../../utils/resumeLink';
import './ResumeFileView.css';

/**
 * /resume/file?src=/uploads/profiles/…pdf&name=Ravi Kumar — a student's uploaded resume, shown in an
 * LMS page so the tab reads "Ravi Kumar – Resume" with the CodeBegun logo (2026-12-09). The PDF
 * itself is shown by the browser's own viewer inside the page. Only the LMS's own uploads are shown.
 */
const ResumeFileView: React.FC = () => {
  const [params] = useSearchParams();
  const src = params.get('src') || '';
  const name = (params.get('name') || '').trim().slice(0, 80);
  const ok = useMemo(() => isOwnUpload(src), [src]);
  const title = name ? `${name} – Resume` : 'Resume';
  // Phones (Android Chrome and others) cannot show a PDF inside a page: offer Open / Download instead.
  // (iPhone Safari shows only the first page in a frame, so phones always get the buttons.)
  const inline = (navigator as any).pdfViewerEnabled !== false && !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  useEffect(() => {
    const before = document.title;
    document.title = title;
    return () => { document.title = before; };
  }, [title]);

  return (
    <div className="rfv">
      <header className="rfv-bar">
        <img src="/assets/icon-navy.png" alt="CodeBegun" className="rfv-logo" />
        <div className="rfv-title">
          <h1>{title}</h1>
          <span>CodeBegun</span>
        </div>
        {ok && (
          <div className="rfv-actions">
            <a className="rfv-btn" href={src} target="_blank" rel="noopener noreferrer"><i className="bi bi-box-arrow-up-right" aria-hidden="true" /> <span>Open PDF</span></a>
            <a className="rfv-btn primary" href={src} download={resumeFileName(name)}><i className="bi bi-download" aria-hidden="true" /> <span>Download</span></a>
          </div>
        )}
      </header>
      {!ok && <div className="rfv-empty"><i className="bi bi-file-earmark-x" aria-hidden="true" /><p>This resume link is not valid.</p></div>}
      {ok && inline && <iframe className="rfv-frame" src={src} title={title} />}
      {ok && !inline && (
        <div className="rfv-empty">
          <i className="bi bi-file-earmark-pdf" aria-hidden="true" />
          <p>{name ? `${name}'s resume` : 'The resume'} is a PDF.</p>
          <div className="rfv-actions">
            <a className="rfv-btn dark" href={src} target="_blank" rel="noopener noreferrer"><i className="bi bi-box-arrow-up-right" aria-hidden="true" /> Open PDF</a>
            <a className="rfv-btn primary" href={src} download={resumeFileName(name)}><i className="bi bi-download" aria-hidden="true" /> Download</a>
          </div>
        </div>
      )}
    </div>
  );
};

export default ResumeFileView;
