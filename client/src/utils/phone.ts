/**
 * Calling and messaging a lead's number (2026-11-30).
 *
 * The call buttons used `tel:<number as saved>`, so a number saved as 919876543210 (WhatsApp) or
 * 1 9876543210 (a sheet) dialled a wrong number. These read an Indian mobile however it was saved —
 * the same rule as the server (server/src/utils/leadPhone.ts) — and dial +91 and the 10 digits.
 */

const INDIAN_MOBILE = /^[6-9]\d{9}$/;

/** +91XXXXXXXXXX for an Indian mobile, +<digits> for an explicit international number, else null. */
export function e164(raw?: string | null): string | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const plus = text.startsWith('+') || /^00[1-9]/.test(text.replace(/[\s()-]/g, ''));
  let d = text.replace(/\D/g, '');
  if (plus && d.startsWith('00')) d = d.slice(2);
  const ten = d.slice(-10);
  if (INDIAN_MOBILE.test(ten)) {
    const prefix = d.slice(0, -10);
    if ((plus ? ['91'] : ['', '0', '1', '91', '091', '0091']).includes(prefix)) return `+91${ten}`;
  }
  if (plus && d.length >= 8 && d.length <= 15 && !d.startsWith('91')) return `+${d}`;
  return null;
}

/** A tel: link that dials the right number (falls back to the digits as saved). */
export const telHref = (raw?: string | null): string => {
  const n = e164(raw);
  return `tel:${n || String(raw ?? '').replace(/[^\d+]/g, '')}`;
};

/** The number wa.me expects: country code and number, digits only. */
export const waNumber = (raw?: string | null): string => {
  const n = e164(raw);
  return (n || String(raw ?? '')).replace(/\D/g, '');
};

/** "+91 98765 43210" for an Indian mobile; anything else as saved. */
export const displayPhone = (raw?: string | null): string => {
  const n = e164(raw);
  if (n && n.startsWith('+91')) return `+91 ${n.slice(3, 8)} ${n.slice(8)}`;
  return n || String(raw ?? '');
};

/** The saved number cannot be read as a callable phone number. */
export const phoneNeedsCheck = (raw?: string | null): boolean => !!String(raw ?? '').trim() && !e164(raw);
