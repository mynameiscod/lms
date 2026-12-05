/** Where a visit came from — the raw source (reports) and the label a person reads ("Instagram ad"). */
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
/** Where a visit came from: utm_source, else the referring site, else direct. */
export function sourceOf(p: Record<string, any>): string {
  const utm = str(p.utm_source ?? p.utmSource, 80);
  if (utm) return utm.toLowerCase();
  if (p.gclid) return 'google ads';
  if (p.fbclid) return 'facebook';
  const ref = hostOf(str(p.referrer, 300));
  return ref && !/codebegun\.com$/.test(ref) ? ref : 'direct';
}


const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const NAMED: [RegExp, string][] = [
  [/(^|\.)google\./, 'Google'], [/(^|\.)bing\./, 'Bing'], [/instagram/, 'Instagram'], [/(^|\.)(facebook|fb)\./, 'Facebook'],
  [/youtube|youtu\.be/, 'YouTube'], [/linkedin|lnkd\.in/, 'LinkedIn'], [/(^|\.)t\.co$|twitter|x\.com/, 'X (Twitter)'],
  [/whatsapp|wa\.me/, 'WhatsApp'], [/chatgpt|openai/, 'ChatGPT'], [/duckduckgo/, 'DuckDuckGo'],
];
const PAID = /^(cpc|ppc|paid|paid[_-]?social|ads?|display|cpm|sponsored)$/i;

/** "Instagram ad", "Google", "Direct" — what a counsellor reads in the timeline. */
export function sourceLabel(s: { utmSource?: string; utmMedium?: string; gclid?: string; fbclid?: string; referrer?: string }): string {
  const utm = String(s.utmSource || '').trim().toLowerCase();
  if (utm) {
    const named = NAMED.find(([re]) => re.test(`${utm}.`) || re.test(utm));
    const base = named ? named[1] : cap(utm.replace(/[_-]+/g, ' '));
    const short = { ig: 'Instagram', fb: 'Facebook', yt: 'YouTube' }[utm];
    return `${short || base}${PAID.test(String(s.utmMedium || '')) ? ' ad' : ''}`;
  }
  if (s.gclid) return 'Google ad';
  if (s.fbclid) return 'Facebook';
  const src = sourceOf({ referrer: s.referrer || '' });
  if (src === 'direct') return 'Direct';
  const named = NAMED.find(([re]) => re.test(src));
  return named ? named[1] : src;
}

