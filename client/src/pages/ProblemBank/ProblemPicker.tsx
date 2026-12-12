import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audiencesOf, problemBankApi, pbError, PbListItem, PbMeta, PbProduct } from '../../api/problemBankApi';
import { AudienceEntry } from '../../api/problemSetApi';
import { DifficultyPill, LANG_SHORT, Modal } from './shared';

/**
 * Pick published problems from the bank to add to a set.
 *
 * Every matching problem can be reached: 50 load at a time, more as the list is scrolled (it used to
 * stop at the first 50, so a bank of hundreds looked like a handful). Ticks are kept across searches.
 *
 * A set for a batch or all LMS students only takes problems "Available to" LMS, and one for all
 * CareerPilot members only CareerPilot's: the server refuses the rest on save, so they are marked
 * and cannot be ticked here.
 */
const PAGE = 50;
const NAME: Record<PbProduct, string> = { lms: 'LMS', careerpilot: 'CareerPilot' };

/** The products a set's audience needs its problems to be available to (same rule as the server). */
export const productsNeeded = (audience: AudienceEntry[]): PbProduct[] => [
  ...(audience.some((a) => a.type === 'all_lms' || a.type === 'batch') ? ['lms' as const] : []),
  ...(audience.some((a) => a.type === 'all_careerpilot') ? ['careerpilot' as const] : []),
];

const ProblemPicker: React.FC<{ exclude: Set<string>; needs: PbProduct[]; onAdd: (items: PbListItem[]) => void; onClose: () => void }> = ({ exclude, needs, onAdd, onClose }) => {
  const [q, setQ] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [topic, setTopic] = useState('');
  const [product, setProduct] = useState<PbProduct | ''>('');
  const [meta, setMeta] = useState<PbMeta | null>(null);
  const [rows, setRows] = useState<PbListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [picked, setPicked] = useState<Map<string, PbListItem>>(new Map());
  const boxRef = useRef<HTMLDivElement>(null);
  /** Only the newest request may fill the list: a slow answer to an old search is dropped. */
  const reqRef = useRef(0);
  const busyRef = useRef(false);

  useEffect(() => { problemBankApi.meta().then(setMeta).catch(() => undefined); }, []);
  const topicGroups = useMemo(() => {
    const g: Record<string, { key: string; label: string }[]> = {};
    (meta?.topics || []).forEach((t) => { (g[t.group] = g[t.group] || []).push(t); });
    return g;
  }, [meta]);

  const fetchPage = useCallback(async (n: number) => {
    const req = ++reqRef.current;
    busyRef.current = true; setLoading(true); setErr('');
    try {
      const r = await problemBankApi.list({
        q: q.trim() || undefined, difficulty: difficulty || undefined, topic: topic || undefined, product: product || undefined,
        status: 'published', sort: 'number', limit: PAGE, page: n,
      });
      if (req !== reqRef.current) return;
      setRows((old) => {
        if (n === 1) return r.items;
        const have = new Set(old.map((x) => x._id));
        return [...old, ...r.items.filter((x) => !have.has(x._id))];
      });
      setTotal(r.total); setPages(r.pages); setPage(n);
      if (n === 1 && boxRef.current) boxRef.current.scrollTop = 0;
    } catch (e) {
      if (req === reqRef.current) setErr(pbError(e, 'Could not load problems.'));
    } finally {
      if (req === reqRef.current) { busyRef.current = false; setLoading(false); }
    }
  }, [q, difficulty, topic, product]);

  useEffect(() => {
    reqRef.current += 1; busyRef.current = true; setLoading(true); setErr(''); setPage(0); // a new search starts at page 1, also when retried
    const t = setTimeout(() => fetchPage(1), 250);
    return () => clearTimeout(t);
  }, [fetchPage]);
  useEffect(() => () => { reqRef.current += 1; }, []);

  const hasMore = page > 0 && page < pages;
  const more = () => { if (hasMore && !busyRef.current) fetchPage(page + 1); };
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (!err && el.scrollHeight - el.scrollTop - el.clientHeight < 160) more();
  };

  const missing = (p: PbListItem) => needs.filter((n) => !audiencesOf(p).includes(n));
  const canPick = (p: PbListItem) => !exclude.has(p._id) && !missing(p).length;
  const toggle = (p: PbListItem) => setPicked((old) => { const m = new Map(old); if (m.has(p._id)) m.delete(p._id); else m.set(p._id, p); return m; });
  const pickable = rows.filter(canPick);
  const allShown = pickable.length > 0 && pickable.every((p) => picked.has(p._id));
  const toggleShown = () => setPicked((old) => {
    const m = new Map(old);
    pickable.forEach((p) => { if (allShown) m.delete(p._id); else m.set(p._id, p); });
    return m;
  });
  const blocked = rows.some((p) => !exclude.has(p._id) && missing(p).length > 0);

  return (
    <Modal title="Add problems from the bank" onClose={onClose} wide footer={<>
      <span className="pb-muted pb-grow">{picked.size} selected{picked.size > 0 && <> · <button type="button" className="pb-linkbtn" onClick={() => setPicked(new Map())}>Clear</button></>}</span>
      <button className="pb-btn" onClick={onClose}>Cancel</button>
      <button className="pb-btn pb-btn-primary" disabled={!picked.size} onClick={() => onAdd(Array.from(picked.values()))}><i className="fa-solid fa-plus" /> Add {picked.size || ''}</button>
    </>}>
      <div className="pb-pick-filters">
        <div className="pb-search"><i className="fa-solid fa-magnifying-glass" /><input className="pb-input" autoFocus placeholder="Search title, tag or #number" aria-label="Search problems" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="pb-select" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Topic">
          <option value="">All topics</option>
          {Object.entries(topicGroups).map(([g, ts]) => <optgroup key={g} label={g}>{ts.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</optgroup>)}
        </select>
        <select className="pb-select" value={difficulty} onChange={(e) => setDifficulty(e.target.value)} aria-label="Difficulty">
          <option value="">Any difficulty</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
        </select>
        <select className="pb-select" value={product} onChange={(e) => setProduct(e.target.value as PbProduct | '')} aria-label="Available to">
          <option value="">Any product</option><option value="lms">Available to LMS</option><option value="careerpilot">Available to CareerPilot</option>
        </select>
      </div>
      <div className="pb-pick-bar">
        <span className="pb-muted" role="status">{page > 0 ? (total ? `Showing ${rows.length} of ${total} published problems` : 'No matches') : err ? '' : 'Loading…'}</span>
        {pickable.length > 0 && <button type="button" className="pb-linkbtn" onClick={toggleShown}>{allShown ? `Unselect the ${pickable.length} shown` : `Select all ${pickable.length} shown`}</button>}
      </div>
      {blocked && <p className="pb-pick-note"><i className="fa-solid fa-circle-info" /> Greyed-out problems are not available to {needs.map((n) => NAME[n]).join(' and ')}, so this set cannot use them. Change “Available to” in the Problem Bank.</p>}
      <div className="pb-card pb-table-wrap pb-pick-list" ref={boxRef} onScroll={onScroll}>
        <table className="pb-table">
          <thead><tr><th style={{ width: 36 }} /><th>#</th><th>Title</th><th>Difficulty</th><th className="pb-pick-wide">Languages</th><th className="pb-pick-wide">Tests</th></tr></thead>
          <tbody>
            {loading && !rows.length && <tr><td colSpan={6} className="pb-muted pb-pick-msg"><span className="pb-spinner" /></td></tr>}
            {!loading && !err && !rows.length && <tr><td colSpan={6} className="pb-muted pb-pick-msg">No published problems match.</td></tr>}
            {rows.map((p) => {
              const already = exclude.has(p._id);
              const off = missing(p);
              const ok = canPick(p);
              return (
                <tr key={p._id} onClick={() => ok && toggle(p)} className={picked.has(p._id) ? 'pb-row-selected' : ''} style={ok ? undefined : { opacity: 0.55, cursor: 'default' }}>
                  <td><input type="checkbox" aria-label={`Select ${p.title}`} disabled={!ok} checked={already || picked.has(p._id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(p)} /></td>
                  <td className="pb-muted pb-mono">{p.number}</td>
                  <td style={{ fontWeight: 650 }}>{p.title}{already && <span className="pb-faint"> · already in set</span>}
                    {!already && off.length > 0 && <> <span className="pb-tag pb-tag-none">Not available to {off.map((n) => NAME[n]).join(' or ')}</span></>}</td>
                  <td><DifficultyPill d={p.difficulty} /></td>
                  <td className="pb-pick-wide"><div className="pb-langs">{p.languages.map((l) => <span key={l} className="pb-lang">{LANG_SHORT[l] || l}</span>)}</div></td>
                  <td className="pb-muted pb-pick-wide">{p.testCount}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {err && <div className="pb-pick-msg" role="alert">{err} <button type="button" className="pb-linkbtn" onClick={() => fetchPage(page + 1)}>Try again</button></div>}
        {!err && hasMore && rows.length > 0 && (
          <div className="pb-pick-msg"><button type="button" className="pb-btn pb-btn-sm" disabled={loading} onClick={more}>{loading ? <><span className="pb-spinner" /> Loading…</> : `Load more (${total - rows.length} left)`}</button></div>
        )}
      </div>
    </Modal>
  );
};

export default ProblemPicker;
