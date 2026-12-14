import React, { useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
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

/** Headline figures in one box; each one with `to` opens its page. */
export interface Figure { label: string; value: React.ReactNode; note?: React.ReactNode; pct?: number; tone?: Tone; onClick?: () => void }
export const Figures: React.FC<{ label: string; items: Figure[] }> = ({ label, items }) => (
  <section className="su-box su-figs" aria-label={label}>
    {items.map((f) => {
      const inner = <><span>{f.label}</span><b>{f.value}</b>{f.pct !== undefined && <Bar pct={f.pct} tone={f.tone} label={f.label} />}{f.note && <small>{f.note}</small>}</>;
      return f.onClick ? <button type="button" key={f.label} onClick={f.onClick}>{inner}</button> : <div key={f.label}>{inner}</div>;
    })}
  </section>
);

export const Field: React.FC<{ label: string; hint?: React.ReactNode; wide?: boolean; children: React.ReactNode }> = ({ label, hint, wide, children }) => (
  <label className={`su-field ${wide ? 'wide' : ''}`}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
);

export const Tabs: React.FC<{ label: string; value: string; onChange: (v: string) => void; items: { key: string; label: string; count?: React.ReactNode }[] }> = ({ label, value, onChange, items }) => (
  <div className="su-tabs" role="tablist" aria-label={label}>
    {items.map((t) => <button key={t.key} type="button" role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)}>{t.label}{t.count !== undefined && <b>{t.count}</b>}</button>)}
  </div>
);

/** A dialog over the page. `onClose` is ignored by the caller when it must not close (a save or recording under way). */
export const Sheet: React.FC<{ title: string; sub?: React.ReactNode; onClose: () => void; wide?: boolean; footer?: React.ReactNode; children: React.ReactNode }> = ({ title, sub, onClose, wide, footer, children }) => {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className="su-veil" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`su-sheet ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div><button type="button" className="su-x" onClick={onClose} aria-label="Close"><Icon name="xmark" /></button></header>
        <div className="su-sheet-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
};

/** True for a student of the LMS; false for staff and for CareerPilot members, whose pages are their own. */
export const useIsLmsStudent = () => { const { user } = useAuth(); return user?.role === 'STUDENT' && !(user as any)?.isCareerPilot; };
/** A route shared with staff or CareerPilot: LMS students get `lms`, everyone else keeps the page as it is. */
export const ForLmsStudent: React.FC<{ lms: React.ReactElement; children: React.ReactElement }> = ({ lms, children }) => (useIsLmsStudent() ? lms : children);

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
