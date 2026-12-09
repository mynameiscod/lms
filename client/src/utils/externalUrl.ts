/**
 * A link a person typed (LinkedIn, GitHub, portfolio), made safe to open: "linkedin.com/in/ravi"
 * becomes "https://linkedin.com/in/ravi". Without the https:// the browser opens it as a page of the
 * LMS itself, which is why these links "did not open" (reported 2026-12-09).
 */
export function externalUrl(u?: string | null): string {
  const s = String(u ?? '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (/^(mailto:|tel:)/i.test(s)) return s;
  return `https://${s.replace(/^\/+/, '')}`;
}
