/**
 * Links students type for their own profiles (LinkedIn, GitHub, portfolio). Typed as
 * "linkedin.com/in/ravi" they were saved as is, and a link without https:// opens as a page of the
 * LMS itself — so LinkedIn and GitHub "did not open" from the student profile (reported 2026-12-09).
 */

/** "linkedin.com/in/ravi" → "https://linkedin.com/in/ravi". Empty stays empty; http(s) links are kept. */
export function normalizeExternalUrl(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s.replace(/^\/+/, '').replace(/^(https?:)\/*/i, '')}`;
}

/** True when the link's address is the site or one of its subdomains (in.linkedin.com, www.github.com). */
export function urlIsOn(v: string, domain: string): boolean {
  try {
    const host = new URL(normalizeExternalUrl(v)).hostname.toLowerCase();
    return host === domain || host.endsWith(`.${domain}`);
  } catch { return false; }
}
