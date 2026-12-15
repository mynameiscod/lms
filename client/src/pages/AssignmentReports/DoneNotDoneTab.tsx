import React, { useEffect, useMemo, useState } from 'react';
import { assignmentApi } from '../../api/assignmentApi';
import { batchApi } from '../../api';
import DoneNotDonePanel from '../../components/reports/DoneNotDonePanel';

/**
 * Assignment Reports → "Done / Not done": pick a batch and an assignment (newest due date first),
 * see who submitted and who did not, and copy the names for the batch's WhatsApp group.
 * The assignment list is the Completion tab's (published, given to that batch).
 */

interface Row { _id: string; title: string; dueDate?: string; createdAt?: string; total: number; completed: number }

const fmtDay = (d?: string) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'no due date');
const when = (r: Row) => new Date(r.dueDate || r.createdAt || 0).getTime();

const DoneNotDoneTab: React.FC<{ typeFilter: string }> = ({ typeFilter }) => {
  const [batches, setBatches] = useState<{ _id: string; name: string }[]>([]);
  const [batch, setBatch] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [itemId, setItemId] = useState('');

  useEffect(() => {
    batchApi.getBatches().then((res: any) => setBatches(res.batches || res.data || res || [])).catch(() => {});
  }, []);

  useEffect(() => {
    let live = true;
    setLoading(true);
    const params = new URLSearchParams();
    if (batch) params.set('batch', batch);
    if (typeFilter && typeFilter !== 'all') params.set('type', typeFilter);
    assignmentApi.getCompletionReport(params.toString())
      .then((res: any) => { if (live) setRows(res.data?.data || []); })
      .catch(() => { if (live) setRows([]); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [batch, typeFilter]);

  const sorted = useMemo(() => [...rows].filter(r => r.total > 0).sort((a, b) => when(b) - when(a)), [rows]);
  // Keep the picked assignment if it is still in the list; otherwise start with the newest.
  useEffect(() => {
    if (!sorted.some(r => r._id === itemId)) setItemId(sorted[0]?._id || '');
  }, [sorted, itemId]);

  return (
    <div>
      <div className="dnd-pickers">
        <label>
          Batch
          <select value={batch} onChange={e => setBatch(e.target.value)}>
            <option value="">All batches</option>
            {batches.map(b => <option key={b._id} value={b._id}>{b.name}</option>)}
          </select>
        </label>
        <label className="grow">
          Assignment
          <select value={itemId} onChange={e => setItemId(e.target.value)} disabled={loading || !sorted.length}>
            {loading && <option value="">Loading…</option>}
            {!loading && !sorted.length && <option value="">No assignments given{batch ? ' to this batch' : ''} yet</option>}
            {!loading && sorted.map(r => <option key={r._id} value={r._id}>{r.title} · due {fmtDay(r.dueDate)} · {r.completed} of {r.total} done</option>)}
          </select>
        </label>
      </div>
      {itemId && <DoneNotDonePanel kind="assignment" itemId={itemId} preferBatch={batch} />}
    </div>
  );
};

export default DoneNotDoneTab;
