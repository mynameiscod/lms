import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { leadMentionApi, mentionsInText, TagPerson } from '../../api/leadMentionApi';
import './MentionText.css';

/**
 * A note box where "@" tags a teammate: type @ka → pick Kavitha Reddy → "@Kavitha Reddy " goes into
 * the text, and the parent gets the ids of everyone still tagged (onMentionsChange). The server
 * tells those people and logs it on the lead (services/leadMentionService.ts).
 */

let peopleCache: Promise<TagPerson[]> | null = null;
const loadPeople = () => {
  if (!peopleCache) peopleCache = leadMentionApi.people().catch(() => { peopleCache = null; return []; });
  return peopleCache;
};

interface Props {
  value: string;
  onChange: (text: string) => void;
  onMentionsChange: (ids: string[]) => void;
  rows?: number;
  maxLength?: number;
  placeholder?: string;
  autoFocus?: boolean;
  ariaLabel?: string;
  /** Hide the "Type @ to tag" hint (e.g. where space is tight). */
  noHint?: boolean;
  disabled?: boolean;
}

const MentionText: React.FC<Props> = ({ value, onChange, onMentionsChange, rows = 2, maxLength = 2000, placeholder, autoFocus, ariaLabel, noHint, disabled }) => {
  const [people, setPeople] = useState<TagPerson[]>([]);
  const [picked, setPicked] = useState<TagPerson[]>([]);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  // Where the caret goes after a pick: set as soon as React has put the new text in (before the next key).
  const caretAfter = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (caretAfter.current === null || !ref.current) return;
    ref.current.focus();
    ref.current.setSelectionRange(caretAfter.current, caretAfter.current);
    caretAfter.current = null;
  }, [value]);
  const listId = useMemo(() => `mt-list-${Math.random().toString(36).slice(2, 8)}`, []);

  useEffect(() => { let on = true; loadPeople().then(p => { if (on) setPeople(p); }); return () => { on = false; }; }, []);
  // A cleared box (after saving) forgets who was picked.
  useEffect(() => { if (!value) setPicked([]); }, [value]);
  const ids = useMemo(() => mentionsInText(value, picked), [value, picked]);
  const idsKey = ids.join(',');
  // Tell the parent only when the set of tagged people really changes (not on every keystroke).
  const report = useRef(onMentionsChange);
  report.current = onMentionsChange;
  useEffect(() => { report.current(idsKey ? idsKey.split(',') : []); }, [idsKey]);

  const matches = useMemo(() => {
    if (query === null) return [];
    const q = query.toLowerCase();
    return people.filter(p => !q || p.name.toLowerCase().split(/\s+/).some(w => w.startsWith(q)) || p.name.toLowerCase().startsWith(q)).slice(0, 6);
  }, [people, query]);

  const readQuery = (text: string, caret: number) => {
    const m = /(^|\s)@([^\s@]{0,30})$/.exec(text.slice(0, caret));
    setQuery(m ? m[2] : null);
    setActive(0);
  };

  const pick = (p: TagPerson) => {
    const el = ref.current;
    const caret = el ? el.selectionStart : value.length;
    const before = value.slice(0, caret).replace(/@([^\s@]{0,30})$/, `@${p.name} `);
    const next = (before + value.slice(caret)).slice(0, maxLength);
    onChange(next);
    setPicked(cur => (cur.some(x => x._id === p._id) ? cur : [...cur, p]));
    setQuery(null);
    caretAfter.current = Math.min(before.length, next.length);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (query === null || !matches.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => (a + 1) % matches.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => (a - 1 + matches.length) % matches.length); }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(matches[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setQuery(null); }
  };

  const tagged = picked.filter(p => ids.includes(p._id));
  return (
    <div className="mt-wrap">
      <textarea ref={ref} className="form-control" rows={rows} value={value} maxLength={maxLength} placeholder={placeholder} autoFocus={autoFocus} disabled={disabled}
        aria-label={ariaLabel} role="combobox" aria-expanded={query !== null && matches.length > 0} aria-controls={listId} aria-autocomplete="list"
        onChange={e => { onChange(e.target.value); readQuery(e.target.value, e.target.selectionStart); }}
        onKeyDown={onKeyDown}
        onClick={e => readQuery(value, (e.target as HTMLTextAreaElement).selectionStart)}
        onBlur={() => window.setTimeout(() => setQuery(null), 150)} />
      {query !== null && matches.length > 0 && (
        <ul className="mt-list" id={listId} role="listbox">
          {matches.map((p, i) => (
            <li key={p._id} role="option" aria-selected={i === active} className={i === active ? 'active' : ''}
              onMouseDown={e => { e.preventDefault(); pick(p); }} onMouseEnter={() => setActive(i)}>
              <span className="mt-avatar" aria-hidden="true">{p.name.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()}</span>
              <span className="mt-name">{p.name}</span>
              {p.roleName && <span className="mt-role">{p.roleName}</span>}
            </li>
          ))}
        </ul>
      )}
      {tagged.length > 0
        ? <div className="mt-hint mt-tagged"><i className="bi bi-bell" aria-hidden="true" /> {tagged.map(p => p.name).join(', ')} will be told and can reply on this lead.</div>
        : !noHint && <div className="mt-hint">Type <b>@</b> to tag a teammate.</div>}
    </div>
  );
};

export default MentionText;
