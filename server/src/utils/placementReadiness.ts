/**
 * Placement-ready profile (Student Rules → Profile gate, 2026-12-11). Placement officers each ask
 * for different details, so the LMS holds a student until every field the institute ticks is filled.
 * Owner decision: resume, LinkedIn and GitHub are required; portfolio is optional.
 *
 * LinkedIn and GitHub must be real profile links ("na", "linkedin.com" alone do not count).
 */
export type PlacementFieldKey =
  | 'profilePhoto' | 'fullName' | 'email' | 'mobileNumber' | 'gender' | 'dateOfBirth' | 'city' | 'parentMobile'
  | 'resume' | 'linkedIn' | 'github' | 'portfolio'
  | 'tenthPercent' | 'twelfthPercent' | 'degree' | 'branch' | 'college' | 'graduationYear' | 'graduationPercent';

export interface PlacementField { key: PlacementFieldKey; label: string; section: 'Personal Info' | 'Professional' | 'Education'; hint?: string }

export const PLACEMENT_FIELDS: PlacementField[] = [
  { key: 'profilePhoto', label: 'Profile photo', section: 'Personal Info' },
  { key: 'fullName', label: 'First name and surname', section: 'Personal Info' },
  { key: 'email', label: 'Email', section: 'Personal Info' },
  { key: 'mobileNumber', label: 'Mobile number', section: 'Personal Info' },
  { key: 'gender', label: 'Gender', section: 'Personal Info' },
  { key: 'dateOfBirth', label: 'Date of birth', section: 'Personal Info' },
  { key: 'city', label: 'City', section: 'Personal Info' },
  { key: 'parentMobile', label: 'Parent / guardian mobile', section: 'Personal Info', hint: 'Needed if inactivity alerts should reach parents.' },
  { key: 'resume', label: 'Resume', section: 'Professional', hint: 'An uploaded resume file or a link to it.' },
  { key: 'linkedIn', label: 'LinkedIn profile link', section: 'Professional', hint: 'Must be a linkedin.com/in/… link.' },
  { key: 'github', label: 'GitHub profile link', section: 'Professional', hint: 'Must be a github.com/username link.' },
  { key: 'portfolio', label: 'Portfolio link', section: 'Professional' },
  { key: 'tenthPercent', label: '10th %', section: 'Education' },
  { key: 'twelfthPercent', label: '12th / Diploma %', section: 'Education' },
  { key: 'degree', label: 'Highest qualification', section: 'Education' },
  { key: 'branch', label: 'Branch', section: 'Education' },
  { key: 'college', label: 'College', section: 'Education' },
  { key: 'graduationYear', label: 'Degree year of passing', section: 'Education' },
  { key: 'graduationPercent', label: 'Degree %', section: 'Education' },
];

const KEYS = new Set(PLACEMENT_FIELDS.map((f) => f.key));
/** Everything but portfolio and parent mobile. */
export const DEFAULT_REQUIRED_FIELDS: PlacementFieldKey[] = PLACEMENT_FIELDS.map((f) => f.key).filter((k) => k !== 'portfolio' && k !== 'parentMobile');

export const cleanFieldKeys = (a: any): PlacementFieldKey[] =>
  [...new Set((Array.isArray(a) ? a : []).map(String))].filter((k): k is PlacementFieldKey => KEYS.has(k as PlacementFieldKey));

const has = (v: any) => v !== undefined && v !== null && String(v).trim() !== '';
const num = (v: any) => has(v) && Number.isFinite(Number(v));
const url = (v: any) => { const s = String(v || '').trim(); return /^https?:\/\//i.test(s) ? s : s ? `https://${s}` : ''; };

/** A LinkedIn profile: linkedin.com/in/<name> (any country subdomain). */
export const isLinkedInProfile = (v: any) => /^https?:\/\/([a-z]{2,3}\.)?(www\.)?linkedin\.com\/in\/[^/?#\s]{2,}/i.test(url(v));
/** A GitHub profile: github.com/<username>. Not github.com alone, not a GitHub page like /features. */
const GITHUB_RESERVED = new Set(['features', 'pricing', 'login', 'signup', 'join', 'explore', 'topics', 'about', 'settings', 'orgs', 'marketplace']);
export const isGitHubProfile = (v: any) => {
  const m = /^https?:\/\/(www\.)?github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/?(?:[?#].*)?(?:\/.*)?$/i.exec(url(v));
  return !!m && !GITHUB_RESERVED.has(m[2].toLowerCase());
};
const isLink = (v: any) => /^https?:\/\/[^\s.]+\.[^\s]{2,}/i.test(url(v)) || String(v || '').startsWith('/uploads/');

/** Qualifications with no degree after school, and those the profile form offers a branch list for. */
export const SCHOOL_ONLY = ['10th Standard', '12th Standard'];
export const HAS_BRANCH = ['B.Tech/B.E.', 'M.Tech/M.E.', 'B.Sc', 'M.Sc', 'BCA', 'MCA', 'Diploma', 'Polytechnic'];
const DIPLOMA = ['Diploma', 'Polytechnic'];

/**
 * A field that does not apply to this student counts as done — the profile form does not even show
 * it (no degree details for a 12th-pass student, no branch list for B.Com), so it could never be filled.
 */
export function placementCheck(profile: any, key: PlacementFieldKey): boolean {
  const p = profile?.personalInfo || {};
  const pr = profile?.professionalProfiles || {};
  const e = profile?.education || {};
  const qual = String(e.highestQualification || '');
  const noDegree = SCHOOL_ONLY.includes(qual);
  switch (key) {
    case 'profilePhoto': return has(p.profilePhoto);
    case 'fullName': return has(p.firstName) && has(p.surname);
    case 'email': return has(p.email);
    case 'mobileNumber': return has(p.mobileNumber);
    case 'gender': return has(p.gender);
    case 'dateOfBirth': return has(p.dateOfBirth);
    case 'city': return has(p.city);
    case 'parentMobile': return has(p.parentMobile);
    case 'resume': return has(pr.resumeUrl) && isLink(pr.resumeUrl);
    case 'linkedIn': return isLinkedInProfile(pr.linkedInUrl);
    case 'github': return isGitHubProfile(pr.githubUrl);
    case 'portfolio': return has(pr.portfolioUrl) && isLink(pr.portfolioUrl);
    case 'tenthPercent': return num(e.tenthClass?.percentage);
    // A diploma after 10th instead of 12th: the diploma's % counts.
    case 'twelfthPercent': return qual === '10th Standard' || num(e.intermediate?.percentage) || (DIPLOMA.includes(qual) && num(e.degree?.percentage));
    case 'degree': return has(qual) || has(e.degree?.name);
    case 'branch': return noDegree || (!!qual && !HAS_BRANCH.includes(qual)) || has(e.degree?.branch);
    case 'college': return noDegree || has(e.degree?.college);
    case 'graduationYear': return noDegree || num(e.degree?.graduationYear);
    case 'graduationPercent': return noDegree || num(e.degree?.percentage);
    default: return true;
  }
}

/** What is still needed, grouped by section (the profile page and the reminder email show this). */
export function placementMissing(profile: any, required: PlacementFieldKey[]): { section: string; fields: string[] }[] {
  const bySection = new Map<string, string[]>();
  for (const f of PLACEMENT_FIELDS) {
    if (!required.includes(f.key) || placementCheck(profile, f.key)) continue;
    // A link that is there but is not a profile link: say so, so the student knows what to fix.
    const pr = profile?.professionalProfiles || {};
    const label = f.key === 'linkedIn' && has(pr.linkedInUrl) ? 'LinkedIn profile link (must be linkedin.com/in/…)'
      : f.key === 'github' && has(pr.githubUrl) ? 'GitHub profile link (must be github.com/your-username)'
      : f.label;
    bySection.set(f.section, [...(bySection.get(f.section) || []), label]);
  }
  return [...bySection.entries()].map(([section, fields]) => ({ section, fields }));
}

export function placementPercent(profile: any, required: PlacementFieldKey[]): number {
  if (!required.length) return 100;
  return Math.round((required.filter((k) => placementCheck(profile, k)).length / required.length) * 100);
}
