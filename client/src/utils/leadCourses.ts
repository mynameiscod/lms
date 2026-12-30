// Lead course helpers: newest-asked course first, and the hover text that says when each was asked.

type Ask = { name?: string; at?: string | Date };

const key = (s: string) => String(s || '').trim().toLowerCase();

const lastAskTimes = (lead: any): Map<string, number> => {
  const m = new Map<string, number>();
  for (const a of (lead?.courseAsks || []) as Ask[]) {
    if (!a?.name) continue;
    const t = a.at ? new Date(a.at).getTime() : 0;
    const k = key(a.name);
    if (!Number.isNaN(t) && t >= (m.get(k) ?? -1)) m.set(k, t);
  }
  return m;
};

/** The lead's courses, the one they asked about most recently first. Courses with no date keep their order, last. */
export function coursesLatestFirst(lead: any): string[] {
  const list: string[] = [...(lead?.courseInterest || [])];
  if (list.length < 2) return list;
  const times = lastAskTimes(lead);
  return list
    .map((c, i) => ({ c, i, t: times.get(key(c)) }))
    .sort((a, b) => {
      if (a.t != null && b.t != null) return b.t - a.t || a.i - b.i;
      if (a.t != null) return -1;
      if (b.t != null) return 1;
      return a.i - b.i;
    })
    .map((x) => x.c);
}

const fmt = (t: number) => {
  const d = new Date(t);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return sameDay ? time : `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${time}`;
};

/** "Asked: Java Full Stack with AI, 10:33 am · Data Analyst, 8:52 am" — empty when there is nothing dated. */
export function courseAskTitle(lead: any): string {
  const times = lastAskTimes(lead);
  const parts = coursesLatestFirst(lead).map((c) => {
    const t = times.get(key(c));
    return t ? `${c}, ${fmt(t)}` : c;
  });
  return parts.length > 1 && times.size ? `Asked about: ${parts.join(' · ')}` : '';
}

export const OTHER_COURSE = '__other__';

/** Main courses that are not already in `taken` (case-insensitive). */
export const mainCoursesLeft = (main: string[] = [], taken: string[] = []) =>
  main.filter((c) => !taken.some((t) => key(t) === key(c)));

/** The courses that are not main courses, for the "Other courses" group of a filter. */
export const otherCourses = (all: string[] = [], main: string[] = []) =>
  all.filter((c) => !main.some((m) => key(m) === key(c)));
