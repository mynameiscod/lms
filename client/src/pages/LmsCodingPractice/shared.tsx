import React from 'react';

export type Step = 'todo' | 'attempted' | 'solved';

const LANGUAGE: Record<string, string> = {
  python: 'Python', java: 'Java', cpp: 'C++', c: 'C', javascript: 'JavaScript', typescript: 'TypeScript', csharp: 'C#', go: 'Go', rust: 'Rust', sql: 'SQL',
};
export const languageName = (l: string) => LANGUAGE[l] || l;

/** Topics are stored in lower case ("hash table"), some of them twice on one problem. */
export const topicNames = (topics: string[] = []) => Array.from(new Set(topics)).map((t) => t.charAt(0).toUpperCase() + t.slice(1));

/** One segment per problem, in the set's order: solved, tried, or still to do. */
export const StepStrip: React.FC<{ steps: Step[] }> = ({ steps }) => {
  const solved = steps.filter((s) => s === 'solved').length;
  return <div className="cdp-strip" role="img" aria-label={`${solved} of ${steps.length} problems solved`}>{steps.map((s, i) => <i key={i} className={s} />)}</div>;
};

/** When a set is due, in words a student reads at a glance, and the exact time for the page itself. */
export function dueInfo(iso?: string, allowLate = true): { text: string; tone: '' | 'soon' | 'late'; full: string } | null {
  if (!iso) return null;
  const at = new Date(iso);
  const ms = at.getTime() - Date.now();
  const date = at.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const exact = at.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  if (ms < 0) {
    return allowLate
      ? { text: `Was due ${date}`, tone: 'late', full: `Was due ${exact}. You can still submit; it is marked late.` }
      : { text: `Ended ${date}`, tone: 'late', full: `Ended ${exact}. Late submissions are not accepted.` };
  }
  const hours = ms / 3_600_000;
  // Calendar days, so "tomorrow" means tomorrow and not "in the next 24 to 48 hours".
  const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000);
  const text = hours < 1 ? 'Due within the hour' : days === 0 ? `Due today, ${at.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`
    : days === 1 ? 'Due tomorrow' : days < 7 ? `Due in ${days} days` : `Due ${date}`;
  return { text, tone: days <= 2 ? 'soon' : '', full: `Due ${exact}${allowLate ? '. Late submissions are accepted and marked late.' : '. Late submissions are not accepted.'}` };
}
