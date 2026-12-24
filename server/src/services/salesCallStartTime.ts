/**
 * When a recorded call started, read from the phone's file name.
 *
 * Counsellors upload recordings from their phones, often hours after the call, so the upload time
 * is not the call time. The phone's call recorder writes the time into the file name; the shapes
 * seen in December 2026 (with the number or contact name in front):
 *
 *   record-1796898812394.wav               epoch milliseconds
 *   +919876543210 2026-12-11 11-04-12.m4a  local date and time (IST)
 *   +919876543210-2612111048.mp3           yyMMddHHmm, IST
 *   Name(00919876543210)_20261207131331.mp3  yyyyMMddHHmmss, IST
 *
 * A time that cannot be right (after the upload, or more than 60 days before it) is ignored, and
 * the caller falls back to the upload time.
 */
const IST_OFFSET = '+05:30';
const MAX_BEFORE_UPLOAD_MS = 60 * 864e5;
const MAX_AFTER_UPLOAD_MS = 10 * 60 * 1000;   // phone clocks drift a little

function ist(y: string, mo: string, d: string, h: string, mi: string, s = '00'): Date | null {
  const yy = y.length === 2 ? `20${y}` : y;
  if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31 || +h > 23 || +mi > 59 || +s > 59) return null;
  const t = new Date(`${yy}-${mo}-${d}T${h}:${mi}:${s}${IST_OFFSET}`);
  return Number.isNaN(t.getTime()) ? null : t;
}

function candidates(name: string): (Date | null)[] {
  const out: (Date | null)[] = [];
  let m = name.match(/record-(\d{13})(?!\d)/i);
  if (m) out.push(new Date(Number(m[1])));
  m = name.match(/(\d{4})-(\d{2})-(\d{2})[ _T](\d{2})[-:.](\d{2})[-:.](\d{2})/);
  if (m) out.push(ist(m[1], m[2], m[3], m[4], m[5], m[6]));
  m = name.match(/_(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?!\d)/);
  if (m) out.push(ist(m[1], m[2], m[3], m[4], m[5], m[6]));
  m = name.match(/\d-(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?!\d)/);
  if (m) out.push(ist(m[1], m[2], m[3], m[4], m[5]));
  return out;
}

/** The call's start time from the file name, or `uploadedAt` when the name does not say. */
export function callStartFromFileName(fileName: string, uploadedAt: Date): Date {
  const up = new Date(uploadedAt).getTime();
  for (const t of candidates(String(fileName || ''))) {
    if (!t) continue;
    const ms = t.getTime();
    if (ms <= up + MAX_AFTER_UPLOAD_MS && ms >= up - MAX_BEFORE_UPLOAD_MS) return t;
  }
  return new Date(up);
}
