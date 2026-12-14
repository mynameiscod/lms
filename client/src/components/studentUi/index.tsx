import React from 'react';
import './studentUi.css';

/** The LMS student's design kit. One look for every learner page; CareerPilot pages do not use it. */

export type Tone = '' | 'ok' | 'warn' | 'bad' | 'info';

export const Page: React.FC<{ children: React.ReactNode; narrow?: boolean; className?: string }> = ({ children, narrow, className = '' }) => (
  <div className={`su ${className}`}><div className={`su-page ${narrow ? 'narrow' : ''}`}>{children}</div></div>
);

export const Head: React.FC<{ title: string; sub?: React.ReactNode; children?: React.ReactNode }> = ({ title, sub, children }) => (
  <header className="su-head"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children && <div className="su-acts">{children}</div>}</header>
);

export const Box: React.FC<{ title?: string; side?: React.ReactNode; className?: string; children: React.ReactNode }> = ({ title, side, className = '', children }) => (
  <section className={`su-box ${className}`}>{title && <div className="su-box-head"><h2>{title}</h2>{side}</div>}{children}</section>
);

export const Icon: React.FC<{ name: string }> = ({ name }) => <i className={`fa-solid fa-${name}`} aria-hidden />;

export const Empty: React.FC<{ icon?: string; title: string; slim?: boolean; children?: React.ReactNode }> = ({ icon = 'inbox', title, slim, children }) => (
  <div className={`su-empty ${slim ? 'slim' : ''}`}><Icon name={icon} /><h2>{title}</h2>{children}</div>
);

export const Note: React.FC<{ tone?: Tone; icon?: string; children: React.ReactNode }> = ({ tone = '', icon, children }) => (
  <div className={`su-note ${tone}`} role={tone === 'bad' ? 'alert' : 'status'}>{icon && <Icon name={icon} />}<div>{children}</div></div>
);

/** One segment per step, in order. */
export const Strip: React.FC<{ steps: ('done' | 'part' | 'now' | '')[]; label: string }> = ({ steps, label }) => (
  <div className={`su-strip ${steps.length > 40 ? 'tight' : ''}`} role="img" aria-label={label}>{steps.map((s, i) => <i key={i} className={s} />)}</div>
);

export const Bar: React.FC<{ pct: number; tone?: Tone; mark?: number; label: string }> = ({ pct, tone = '', mark, label }) => (
  <div className={`su-bar ${tone}`} role="img" aria-label={label}><span style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />{mark !== undefined && <i style={{ left: `${mark}%` }} />}</div>
);

export const Loading: React.FC<{ rows?: number; height?: number }> = ({ rows = 3, height = 110 }) => (
  <div style={{ display: 'grid', gap: 16 }} aria-busy="true" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <div key={i} className="su-skel" style={{ height }} />)}</div>
);

export const day = (d: string | Date, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => new Date(d).toLocaleDateString('en-IN', opts);
export const longDay = (d: string | Date) => day(d, { day: 'numeric', month: 'short', year: 'numeric' });
export const clock = (d: string | Date) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
/** Whole calendar days from today: 0 today, 1 tomorrow, -1 yesterday. */
export const daysTo = (d: string | Date) => Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000);
export const whenWord = (d: string | Date) => {
  const n = daysTo(d);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : day(d, { weekday: 'short', day: 'numeric', month: 'short' });
};
export const rupees = (n?: number) => `₹${(n || 0).toLocaleString('en-IN')}`;
