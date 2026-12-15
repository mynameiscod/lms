import React, { useEffect, useMemo, useRef, useState } from 'react';
import './ReportPicker.css';

/**
 * Pick a quiz or an assignment in the reports (2026-12-15): newest given first, with a search box.
 * Replaces the long native <select> in Quiz Reports and Assignment Reports → Done / Not done.
 * The caller passes the items already in order; the picker only filters them.
 */
export interface PickerItem {
  id: string;
  title: string;
  /** "10 of 31 done", "21 completed, 21 total" */
  meta?: string;
  /** When it was last given to a batch (else when it was created). */
  givenAt?: string | null;
  createdAt?: string | null;
  /** Nobody to report on yet: shown greyed. */
  muted?: boolean;
}

const shortDay = (iso: string) => {
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
};
export const whenLabel = (i: PickerItem) => (i.givenAt ? `Given ${shortDay(i.givenAt)}` : i.createdAt ? `Created ${shortDay(i.createdAt)}` : '');

/** Most recently given (or, never given, created) first; items with nothing to report go last. */
export function newestFirst<T extends PickerItem>(items: T[]): T[] {
  const at = (i: PickerItem) => Math.max(i.givenAt ? new Date(i.givenAt).getTime() : 0, i.createdAt ? new Date(i.createdAt).getTime() : 0);
  return [...items].sort((a, b) => Number(!!a.muted) - Number(!!b.muted) || at(b) - at(a));
}

const ReportPicker: React.FC<{
  items: PickerItem[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  label?: string;
  disabled?: boolean;
  emptyText?: string;
}> = ({ items, value, onChange, placeholder = 'Choose…', label = 'Choose', disabled, emptyText = 'Nothing here yet' }) => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const picked = items.find((i) => i.id === value);

  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return items;
    return items.filter((i) => { const t = `${i.title} ${i.meta || ''}`.toLowerCase(); return words.every((w) => t.includes(w)); });
  }, [items, q]);

  useEffect(() => { setHi(0); }, [q, open]);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e: MouseEvent | TouchEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('touchstart', away);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('touchstart', away); };
  }, [open]);
  useEffect(() => {
    const el = listRef.current?.children[hi] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [hi]);

  const choose = (id: string) => { onChange(id); setOpen(false); setQ(''); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, shown.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (shown[hi]) choose(shown[hi].id); }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
  };

  return (
    <div className={`rp${open ? ' open' : ''}`} ref={wrap}>
      <button type="button" className="rp-trigger" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-label={label}
        onClick={() => setOpen((o) => !o)}>
        <span className="rp-trigger-text">
          {picked ? <><b>{picked.title}</b><small>{[whenLabel(picked), picked.meta].filter(Boolean).join(' · ')}</small></> : <span className="rp-placeholder">{items.length ? placeholder : emptyText}</span>}
        </span>
        <i className="bi bi-chevron-down" aria-hidden="true" />
      </button>
      {open && <div className="rp-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />}
      {open && (
        <div className="rp-pop" role="dialog" aria-label={label}>
          <div className="rp-search">
            <i className="bi bi-search" aria-hidden="true" />
            <input className="rp-q" type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Search by name…" aria-label={`Search ${label.toLowerCase()}`} />
            {q && <button type="button" className="rp-clear" onClick={() => setQ('')} aria-label="Clear search"><i className="bi bi-x-lg" /></button>}
          </div>
          <div className="rp-count">{q ? `${shown.length} of ${items.length} match` : `${items.length} · most recently given first`}</div>
          {shown.length ? (
            <ul className="rp-list" role="listbox" ref={listRef}>
              {shown.map((i, n) => (
                <li key={i.id} role="option" aria-selected={i.id === value}
                  className={`${n === hi ? 'hi' : ''}${i.id === value ? ' sel' : ''}${i.muted ? ' muted' : ''}`}
                  onMouseEnter={() => setHi(n)} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(i.id)}>
                  <span className="rp-title">{i.title}</span>
                  <span className="rp-meta">{[whenLabel(i), i.meta].filter(Boolean).join(' · ')}</span>
                  {i.id === value && <i className="bi bi-check2 rp-tick" aria-hidden="true" />}
                </li>
              ))}
            </ul>
          ) : <p className="rp-none">Nothing matches “{q}”.</p>}
        </div>
      )}
    </div>
  );
};

export default ReportPicker;
