/**
 * Guess a lead's gender from their name, for Lead Assignment's gender preference (2026-12-08).
 * Owner decision: a built-in name list only (data/firstNames.ts) — nothing is sent outside.
 *
 * It says 'unknown' whenever it is not sure, because a wrong guess sends a lead to the wrong
 * group while 'unknown' only means "use the normal rotation":
 *   1. A marker word settles it (Kumar, Devi, Kaur, Mrs…). Markers that disagree → unknown.
 *      Not Mr / Ms: in lead names those letters are far more often initials (M S Reddy).
 *   2. Otherwise every listed first name votes. All agree → that; any disagreement → unknown.
 *   3. Otherwise compound parts (Venkata, Lakshmi…) decide, the last one winning.
 * Initials, unknown words and unisex names (Sai, Kiran…) carry no vote. A name written as one
 * word is split at a common start or end (Saikrishna, Srinivasrao, Sushmasri, Divyanaidu).
 */
import { MALE, FEMALE, UNISEX, WEAK_MALE, WEAK_FEMALE, MARKER_MALE, MARKER_FEMALE } from '../data/firstNames';

export type Gender = 'male' | 'female';
export type GuessedGender = Gender | 'unknown';

/** Folds common spellings together: Sreenivas/Srinivas, Deepika/Dipika, Lakshmi/Laxmi, Nithin/Nitin. */
export function foldName(raw: string): string {
  let s = String(raw || '').toLowerCase().replace(/[^a-z]/g, '');
  s = s.replace(/x/g, 'ks').replace(/ee/g, 'i').replace(/oo/g, 'u')
    .replace(/([bcdgkpst])h/g, '$1').replace(/w/g, 'v').replace(/y$/, 'i');
  return s.replace(/(.)\1+/g, '$1');
}

const words = (list: string) => list.split(/\s+/).map((w) => w.trim()).filter(Boolean);

type Kind = 'm' | 'f' | 'u' | 'wm' | 'wf';
let table: Map<string, Kind> | null = null;
let markers: Map<string, Gender> | null = null;

function build() {
  const t = new Map<string, Kind>();
  const put = (w: string, k: 'm' | 'f') => {
    const key = foldName(w);
    if (!key) return;
    const had = t.get(key);
    t.set(key, had && had !== k ? 'u' : k); // a spelling that lands on both lists decides nothing
  };
  words(MALE).forEach((w) => put(w, 'm'));
  words(FEMALE).forEach((w) => put(w, 'f'));
  // Later lists override: compound parts, then unisex.
  words(WEAK_MALE).forEach((w) => t.set(foldName(w), 'wm'));
  words(WEAK_FEMALE).forEach((w) => t.set(foldName(w), 'wf'));
  words(UNISEX).forEach((w) => t.set(foldName(w), 'u'));
  const m = new Map<string, Gender>();
  words(MARKER_MALE).forEach((w) => m.set(foldName(w), 'male'));
  words(MARKER_FEMALE).forEach((w) => m.set(foldName(w), 'female'));
  table = t; markers = m;
}

/** Common starts and ends of names written as one word. Folded spellings (see foldName). */
const GLUED_START = ['sai', 'sri', 'venkata', 'venkat', 'naga', 'siva', 'satya', 'lakshmi', 'laksmi', 'rama', 'sura'];
const GLUED_END = ['rao', 'babu', 'naidu', 'redi', 'sri', 'kumar', 'kumari', 'devi', 'lata'];

/** What one word says: a marker, a listed name, or (written as one word) its listed part. */
function look(t: string): { marker?: Gender; kind?: Kind } {
  const mk = markers!.get(t);
  if (mk) return { marker: mk };
  const k = table!.get(t);
  if (k) return { kind: k };
  for (const end of GLUED_END) {
    if (t.length - end.length < 3 || !t.endsWith(end)) continue;
    const rest = t.slice(0, -end.length);
    const endMarker = markers!.get(end);
    if (endMarker) return { marker: endMarker };            // Pavankumar, Ramadevi
    const kr = table!.get(rest) || table!.get(rest.replace(/a$/, '')) || table!.get(`${rest}a`);
    if (kr) return { kind: kr };                             // Srinivasrao, Sushmasri, Divyanaidu
  }
  for (const start of GLUED_START) {
    if (t.length - start.length < 3 || !t.startsWith(start)) continue;
    const kr = table!.get(t.slice(start.length));
    if (kr) return { kind: kr };                             // Saikrishna, Nagasravya, Venkateswara
  }
  return {};
}

function one(votes: Gender[]): GuessedGender {
  if (!votes.length) return 'unknown';
  return votes.every((v) => v === votes[0]) ? votes[0] : 'unknown';
}

export function guessGender(fullName: string): GuessedGender {
  if (!table || !markers) build();
  // "K. Ravi Kumar", "ravi.kumar", "RAVI-TEJA" → ravi, kumar / ravi, teja. Initials (1–2 letters) dropped.
  const tokens = String(fullName || '').split(/[^A-Za-z]+/).map(foldName).filter((t) => t.length > 2);
  const looks = tokens.map(look);
  const markerVotes = looks.map((l) => l.marker).filter(Boolean) as Gender[];
  if (markerVotes.length) return one(markerVotes);

  const strong: Gender[] = [];
  let weak: Gender | null = null;
  for (const { kind: k } of looks) {
    if (k === 'm') strong.push('male');
    else if (k === 'f') strong.push('female');
    else if (k === 'wm') weak = 'male';
    else if (k === 'wf') weak = 'female';
  }
  if (strong.length) return one(strong);
  return weak || 'unknown';
}
