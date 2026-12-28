/**
 * One phone rule for leads (2026-11-30).
 *
 * Leads arrived with the number exactly as each source sent it: WhatsApp sends 919876543210, sheets and
 * imports bring 1 9876543210, 09876543210, "+91 98765-43210". A call button dials `tel:<as saved>`, so
 * 919876543210 rang a wrong number. Every lead is now saved one way: +91 and the 10-digit mobile.
 *
 * An Indian mobile is recognised however it was typed — 10 digits starting 6-9, optionally after 0, 1, 91
 * or 091, with or without +, spaces, dashes or brackets. A number written with + and another country
 * code is kept as an international number. Anything else is kept as typed and flagged for a person to
 * check, never guessed.
 */

export interface LeadPhone {
  /** What to save: +91XXXXXXXXXX, +<international>, or the trimmed text when it cannot be read. */
  phone: string;
  /** Recognised as a callable number (Indian mobile or an explicit international one). */
  ok: boolean;
  kind: 'india' | 'international' | 'unknown' | 'empty';
}

const INDIAN_MOBILE = /^[6-9]\d{9}$/;

export function normalizeLeadPhone(raw: unknown): LeadPhone {
  const text = String(raw ?? '').trim();
  if (!text) return { phone: '', ok: false, kind: 'empty' };
  // "00" is how an international call starts when dialled without "+".
  const plus = text.startsWith('+') || /^00[1-9]/.test(text.replace(/[\s()-]/g, ''));
  let d = text.replace(/\D/g, '');
  if (plus && d.startsWith('00')) d = d.slice(2);

  // Indian mobile, however it was written.
  const ten = d.slice(-10);
  if (INDIAN_MOBILE.test(ten)) {
    const prefix = d.slice(0, -10);
    const indianPrefixes = plus ? ['91'] : ['', '0', '1', '91', '091', '0091'];
    if (indianPrefixes.includes(prefix)) return { phone: `+91${ten}`, ok: true, kind: 'india' };
  }
  // Written with + and another country code: an international number (E.164 allows up to 15 digits).
  if (plus && d.length >= 8 && d.length <= 15 && !d.startsWith('91')) return { phone: `+${d}`, ok: true, kind: 'international' };
  return { phone: text.slice(0, 40), ok: false, kind: 'unknown' };
}

/**
 * Every way this number is saved on a lead or a user, for an exact `{ phone: { $in } }` lookup that
 * uses the { tenantId, phone } index. A "phone ends with these 10 digits" regex cannot use any index,
 * so it read every lead of the institute — the WhatsApp inbox did that hundreds of times per load
 * (2026-12-28: 90-second requests and database timeouts). Leads are saved as +91XXXXXXXXXX; the other
 * forms cover older leads and users, whose phone is free text.
 */
export function phoneCandidates(raw: unknown): string[] {
  const d = String(raw ?? '').replace(/\D/g, '');
  if (!d) return [];
  const out = new Set<string>([`+${d}`, d]);
  const ten = d.slice(-10);
  if (ten.length === 10) for (const v of [`+91${ten}`, ten, `91${ten}`, `0${ten}`, `+91 ${ten}`]) out.add(v);
  return Array.from(out);
}

/** The last ten digits, for "is this the same person?" lookups across old and new formats. */
export const phoneTail = (raw: unknown) => String(raw ?? '').replace(/\D/g, '').slice(-10);
