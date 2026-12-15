import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { quizApi } from '../../api';
import { assignmentApi } from '../../api/assignmentApi';
import './DoneNotDonePanel.css';

/**
 * "Done / Not done" for one assignment or quiz (Assignment Reports and Quiz Reports tabs).
 * Like the lab day report: two lists by batch, Copy names for the batch's WhatsApp group, and
 * (assignments) the existing Remind for the ones who have not submitted.
 * Server: doneReportService. Read only, apart from Remind.
 */

interface Row { _id: string; name: string; email: string; batchId: string | null; batchName: string; submittedAt?: string | null; late?: boolean; started?: boolean }
interface Report {
  item: { _id: string; title: string; kind: 'assignment' | 'quiz'; dueDate: string | null };
  batches: { _id: string; name: string; total: number; done: number }[];
  done: Row[];
  notDone: Row[];
}

async function copyToClipboard(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back below */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

const fmtDay = (d?: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
const fmtWhen = (d?: string | null) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');

const DoneNotDonePanel: React.FC<{ kind: 'assignment' | 'quiz'; itemId: string; preferBatch?: string }> = ({ kind, itemId, preferBatch }) => {
  const [data, setData] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [batch, setBatch] = useState('');
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState('');
  const [reminding, setReminding] = useState(false);

  const load = useCallback(async () => {
    if (!itemId) return;
    setLoading(true); setError(''); setMsg(''); setChosen(new Set());
    try {
      const res: any = kind === 'assignment' ? (await assignmentApi.getDoneReport(itemId)).data : await quizApi.getDoneReport(itemId);
      const d: Report = res.data;
      setData(d);
      // The batch already picked on the page, else one batch straight away, else all of them.
      setBatch(preferBatch && d.batches.some(b => b._id === preferBatch) ? preferBatch : d.batches.length === 1 ? d.batches[0]._id : '');
    } catch (e: any) { setError(e?.response?.data?.message || e.message || 'Could not load the report'); setData(null); }
    finally { setLoading(false); }
  }, [kind, itemId, preferBatch]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setChosen(new Set()); }, [batch]);

  const inBatch = useCallback((r: Row) => !batch || (r.batchId || '') === batch, [batch]);
  const done = useMemo(() => (data?.done || []).filter(inBatch), [data, inBatch]);
  const notDone = useMemo(() => (data?.notDone || []).filter(inBatch), [data, inBatch]);
  const batchLabel = batch ? data?.batches.find(b => b._id === batch)?.name || '' : '';
  const several = !batch && (data?.batches.length || 0) > 1;

  const say = (t: string) => { setMsg(t); window.setTimeout(() => setMsg(''), 4000); };
  const copy = async (list: Row[], heading: string, withLate: boolean) => {
    if (!data) return;
    const due = data.item.dueDate ? ` (due ${fmtDay(data.item.dueDate)})` : '';
    const lines = list.map((r, i) => {
      const extra = [several ? r.batchName : '', withLate && r.late ? 'late' : ''].filter(Boolean).join(', ');
      return `${i + 1}. ${r.name}${extra ? ` (${extra})` : ''}`;
    });
    const text = [`${batchLabel ? `${batchLabel}: ` : ''}${data.item.title}${due}`, `${heading} (${list.length}):`, ...lines].join('\n');
    say((await copyToClipboard(text)) ? `Copied ${list.length} name${list.length === 1 ? '' : 's'}. Paste it into the WhatsApp group.` : 'Could not copy. Select the names and copy them by hand.');
  };
  const toggle = (id: string) => setChosen(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const picked = notDone.filter(r => chosen.has(r._id));
  const remind = async () => {
    const ids = (picked.length ? picked : notDone).map(r => r._id);
    if (!ids.length) return;
    setReminding(true);
    try { const res = await assignmentApi.remindPending(itemId, { studentIds: ids }); say(res.data.message || 'Reminders sent.'); setChosen(new Set()); }
    catch (e: any) { say(e?.response?.data?.message || 'Could not send reminders.'); }
    finally { setReminding(false); }
  };

  if (!itemId) return null;
  if (loading) return <div className="dnd-empty">Loading…</div>;
  if (error) return <div className="dnd-error">{error}</div>;
  if (!data) return null;
  if (!data.batches.length) return <div className="dnd-empty">This {kind} has not been given to any students yet.</div>;

  return (
    <div className="dnd">
      <div className="dnd-top">
        <div className="dnd-title">
          <strong>{data.item.title}</strong>
          {data.item.dueDate && <span>Due {fmtDay(data.item.dueDate)}</span>}
        </div>
        {!(preferBatch && data.batches.some(b => b._id === preferBatch)) && <label className="dnd-batch">
          Batch
          <select value={batch} onChange={e => setBatch(e.target.value)}>
            {data.batches.length > 1 && <option value="">All batches ({data.batches.reduce((n, b) => n + b.total, 0)})</option>}
            {data.batches.map(b => <option key={b._id || 'none'} value={b._id}>{b.name}: {b.done} of {b.total} done</option>)}
          </select>
        </label>}
      </div>

      {msg && <div className="dnd-msg" role="status">{msg}</div>}

      <div className="dnd-cols">
        <section className="dnd-col pending">
          <header>
            <h4><i className="bi bi-hourglass-split" aria-hidden /> Not done <span>{notDone.length}</span></h4>
            <div className="dnd-actions">
              <button onClick={() => copy(picked.length ? picked : notDone, 'Not submitted', false)} disabled={!notDone.length}
                title={picked.length ? 'Copy the ticked names' : 'Copy all names'}>
                <i className="bi bi-clipboard" aria-hidden /> Copy names{picked.length && picked.length < notDone.length ? ` (${picked.length})` : ''}
              </button>
              {kind === 'assignment' && (
                <button onClick={remind} disabled={!notDone.length || reminding}>
                  <i className="bi bi-bell" aria-hidden /> {reminding ? 'Sending…' : `Remind${picked.length ? ` (${picked.length})` : ' all'}`}
                </button>
              )}
            </div>
          </header>
          {!notDone.length ? <p className="dnd-none">Everyone has submitted. 🎉</p> : (
            <ul>
              {notDone.map(r => (
                <li key={r._id}>
                  <label>
                    <input type="checkbox" checked={chosen.has(r._id)} onChange={() => toggle(r._id)} />
                    <span className="dnd-name">{r.name}{several && <small>{r.batchName}</small>}</span>
                  </label>
                  {r.started && <span className="dnd-tag started" title="Opened it but has not submitted">Started</span>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="dnd-col done">
          <header>
            <h4><i className="bi bi-check-circle" aria-hidden /> Done <span>{done.length}</span></h4>
            <div className="dnd-actions">
              <button onClick={() => copy(done, 'Submitted', true)} disabled={!done.length}><i className="bi bi-clipboard" aria-hidden /> Copy names</button>
            </div>
          </header>
          {!done.length ? <p className="dnd-none">Nobody has submitted yet.</p> : (
            <ul>
              {done.map(r => (
                <li key={r._id}>
                  <span className="dnd-name">{r.name}{several && <small>{r.batchName}</small>}</span>
                  <span className="dnd-when">
                    {r.late && <span className="dnd-tag late" title="Submitted after the due date">Late</span>}
                    {fmtWhen(r.submittedAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};

export default DoneNotDonePanel;
