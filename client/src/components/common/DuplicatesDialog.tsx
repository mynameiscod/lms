import React, { useEffect, useState } from 'react';
import './DuplicatesDialog.css';

/**
 * "Remove duplicates": a preview of every group of identical questions (which one is kept, what
 * happens to each extra copy), then one click to apply it. Shared by the Thinking Lab bank and the
 * Communication Lab.
 */

export interface DupItem { _id: string; title: string; status: string; served: number; number?: number; action?: 'delete' | 'retire' }
export interface DupGroup { key: string; keep: DupItem; extras: DupItem[] }
export interface DupPreview { groups: DupGroup[]; summary: { groups: number; remove: number; retire: number } }
export interface DupResult { groups: number; deleted: number; retired: number; repointed: number }

const DuplicatesDialog: React.FC<{
  /** "question" / "challenge" — used in the sentences. */
  noun: string;
  /** What a retired copy becomes, in words ("retired" / "switched off"). */
  retiredWord: string;
  load: () => Promise<DupPreview>;
  remove: () => Promise<DupResult>;
  onClose: () => void;
  onDone: (r: DupResult) => void;
}> = ({ noun, retiredWord, load, remove, onClose, onDone }) => {
  const [data, setData] = useState<DupPreview | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DupResult | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => { load().then(setData).catch((e: any) => setErr(e?.response?.data?.message || e?.message || 'Could not look for duplicates.')); }, [load]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [busy, onClose]);

  const apply = async () => {
    setBusy(true); setErr('');
    try { const r = await remove(); setResult(r); onDone(r); }
    catch (e: any) { setErr(e?.response?.data?.message || e?.message || 'Could not remove the duplicates.'); }
    finally { setBusy(false); }
  };

  const s = data?.summary;
  const plural = (n: number, w = noun) => `${n} ${w}${n === 1 ? '' : 's'}`;

  return (
    <div className="dup-back" onMouseDown={() => !busy && onClose()}>
      <div className="dup-modal" role="dialog" aria-modal="true" aria-labelledby="dup-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="dup-head">
          <h2 id="dup-title"><i className="fa-solid fa-clone" aria-hidden /> Remove duplicates</h2>
          <button className="dup-x" onClick={onClose} disabled={busy} aria-label="Close"><i className="fa-solid fa-xmark" /></button>
        </div>
        <div className="dup-body">
          {err && <div className="dup-err">{err}</div>}
          {!data && !err && <div className="dup-loading"><span className="dup-spin" aria-hidden /> Looking for duplicates…</div>}

          {result ? (
            <div className="dup-done">
              <i className="fa-solid fa-circle-check" aria-hidden />
              <div>
                <b>Done.</b> {plural(result.groups, 'group')} cleaned: {result.deleted} deleted
                {result.retired ? `, ${result.retired} ${retiredWord} (students had already been given them, so their history stays)` : ''}
                {result.repointed ? `. ${result.repointed} lab-track day${result.repointed === 1 ? '' : 's'} or demo plan${result.repointed === 1 ? '' : 's'} now use the kept copy` : ''}.
              </div>
            </div>
          ) : data && s && s.groups === 0 ? (
            <div className="dup-done"><i className="fa-solid fa-circle-check" aria-hidden /><div><b>No duplicates found.</b> Every {noun} is different.</div></div>
          ) : data && s ? (
            <>
              <p className="dup-sum">
                Found <b>{plural(s.groups, 'group')}</b> of the same {noun}. One of each is kept (the published one, then the one used most);
                {' '}<b>{plural(s.remove)}</b> will be removed{s.retire ? <> — <b>{s.retire}</b> of them are {retiredWord} instead of deleted, because students were already given them</> : null}.
                Lab-track days that used a removed copy are moved to the kept one.
              </p>
              <ul className="dup-list">
                {data.groups.map((g) => (
                  <li key={g.key} className={open === g.key ? 'open' : ''}>
                    <button className="dup-group" onClick={() => setOpen(open === g.key ? null : g.key)} aria-expanded={open === g.key}>
                      <span className="dup-title">{g.keep.title}</span>
                      <span className="dup-count">{g.extras.length + 1} copies</span>
                      <i className="fa-solid fa-chevron-down" aria-hidden />
                    </button>
                    {open === g.key && (
                      <div className="dup-rows">
                        <div className="dup-row keep"><span className="dup-tag keep">Keep</span><span className="dup-t">{g.keep.number ? `#${g.keep.number} · ` : ''}{g.keep.title}</span><small>{g.keep.status.toLowerCase()} · used {g.keep.served}×</small></div>
                        {g.extras.map((x) => (
                          <div key={x._id} className="dup-row"><span className={`dup-tag ${x.action}`}>{x.action === 'retire' ? (retiredWord === 'retired' ? 'Retire' : 'Switch off') : 'Delete'}</span><span className="dup-t">{x.number ? `#${x.number} · ` : ''}{x.title}</span><small>{x.status.toLowerCase()} · used {x.served}×</small></div>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
        <div className="dup-foot">
          <button className="dup-btn" onClick={onClose} disabled={busy}>{result || (s && s.groups === 0) ? 'Close' : 'Cancel'}</button>
          {!result && s && s.groups > 0 && (
            <button className="dup-btn primary" onClick={apply} disabled={busy}>
              {busy ? 'Removing…' : `Remove ${plural(s.remove)}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default DuplicatesDialog;
