/**
 * The same checks as the server's utils/placementReadiness.ts (Student Rules → Profile gate): the
 * profile form uses them so a student hears "this is not a LinkedIn profile link" while typing,
 * not only after the LMS stays locked.
 */
const url = (v: any) => { const s = String(v || '').trim(); return /^https?:\/\//i.test(s) ? s : s ? `https://${s}` : ''; };

export const isLinkedInProfile = (v: any) => /^https?:\/\/([a-z]{2,3}\.)?(www\.)?linkedin\.com\/in\/[^/?#\s]{2,}/i.test(url(v));

const GITHUB_RESERVED = new Set(['features', 'pricing', 'login', 'signup', 'join', 'explore', 'topics', 'about', 'settings', 'orgs', 'marketplace']);
export const isGitHubProfile = (v: any) => {
  const m = /^https?:\/\/(www\.)?github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/?(?:[?#].*)?(?:\/.*)?$/i.exec(url(v));
  return !!m && !GITHUB_RESERVED.has(m[2].toLowerCase());
};

export const SCHOOL_ONLY = ['10th Standard', '12th Standard'];
export const HAS_BRANCH = ['B.Tech/B.E.', 'M.Tech/M.E.', 'B.Sc', 'M.Sc', 'BCA', 'MCA', 'Diploma', 'Polytechnic'];
export const DIPLOMA = ['Diploma', 'Polytechnic'];
