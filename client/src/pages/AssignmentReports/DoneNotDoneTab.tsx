import React, { useEffect, useMemo, useState } from 'react';
import { assignmentApi } from '../../api/assignmentApi';
import { batchApi } from '../../api';
import DoneNotDonePanel from '../../components/reports/DoneNotDonePanel';
import ReportPicker, { newestFirst } from '../../components/reports/ReportPicker';

/**
 * Assignment Reports → "Done / Not done": pick a batch and an assignment (most recently given first, with search),
 * see who submitted and who did not, and copy the names for the batch's WhatsApp group.
 * The assignment list is the Completion tab's (published, given to that batch).
 */

interface Row { _id: string; title: string; dueDate?: string; createdAt?: string; lastAssignedAt?: string | null; total: number; completed: number }

const fmtDay = (d?: string) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'no due date');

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

  // Most recently given to a batch first (assigning it again counts), with search in the picker.
  const items = useMemo(() => newestFirst(rows.filter(r => r.total > 0).map(r => ({
    id: r._id, title: r.title, givenAt: r.lastAssignedAt || null, createdAt: r.createdAt,
    meta: `${r.dueDate ? `due ${fmtDay(r.dueDate)} · ` : ''}${r.completed} of ${r.total} done`,
  }))), [rows]);
  // Keep the picked assignment if it is still in the list; otherwise start with the newest.
  useEffect(() => {
    if (!items.some(r => r.id === itemId)) setItemId(items[0]?.id || '');
  }, [items, itemId]);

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
        <div className="dnd-pick grow">
          <span>Assignment</span>
          <ReportPicker
            items={loading ? [] : items}
            value={itemId}
            onChange={setItemId}
            label="Choose an assignment"
            disabled={loading || !items.length}
            emptyText={loading ? 'Loading…' : `No assignments given${batch ? ' to this batch' : ''} yet`}
          />
        </div>
      </div>
      {itemId && <DoneNotDonePanel kind="assignment" itemId={itemId} preferBatch={batch} />}
    </div>
  );
};

export default DoneNotDoneTab;
