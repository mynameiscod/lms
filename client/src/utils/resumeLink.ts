/**
 * Where a "View resume" link goes: the LMS resume viewer, so the tab says "Ravi Kumar – Resume" with
 * the CodeBegun logo. Opened directly, an uploaded PDF showed the React logo and whatever title was
 * inside the file ("anonymous") (reported 2026-12-09).
 */
export function resumeViewerLink(src?: string | null, name?: string | null): string {
  const s = String(src || '').trim();
  if (!s) return '';
  const q = new URLSearchParams({ src: s, ...(name && name.trim() ? { name: name.trim() } : {}) });
  return `/resume/file?${q.toString()}`;
}

/** Only the LMS's own uploaded files are shown in the viewer: never another site in our frame. */
export function isOwnUpload(src: string): boolean {
  try {
    const u = new URL(src, window.location.origin);
    return u.origin === window.location.origin && u.pathname.startsWith('/uploads/') && !u.pathname.includes('..');
  } catch { return false; }
}

/** "Ravi Kumar" → "Ravi-Kumar-Resume.pdf" */
export function resumeFileName(name?: string | null): string {
  const base = String(name || '').trim().replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${base || 'Resume'}${base ? '-Resume' : ''}.pdf`;
}
