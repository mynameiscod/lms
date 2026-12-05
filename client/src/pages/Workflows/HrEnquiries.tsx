import React, { useCallback, useEffect, useState } from 'react';
import { workflowApi, HrEnquiryRow } from '../../api/workflowApi';

/**
 * Workflows → HR enquiries: people who asked the admission bot for a job AT the institute. Kept
 * apart from admission leads (server: models/AdmissionBot.ts HrEnquiry).
 */
const STATUS: [HrEnquiryRow['status'], string][] = [['new', 'New'], ['contacted', 'Contacted'], ['closed', 'Closed']];
const when = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const HrEnquiriesTab: React.FC = () => {
  const [filter, setFilter] = useState<string>('open');
  const [rows, setRows] = useState<HrEnquiryRow[] | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => {
    setErr('');
    workflowApi.hrEnquiries(filter === 'open' || filter === 'all' ? undefined : filter)
      .then(r => setRows(filter === 'open' ? r.filter(x => x.status !== 'closed') : r))
      .catch(e => { setErr(e.message); setRows([]); });
  }, [filter]);
  useEffect(() => { load(); }, [load]);
  const update = async (id: string, patch: { status?: string; note?: string }) => {
    try { await workflowApi.updateHrEnquiry(id, patch); setRows(rs => rs && rs.map(r => (r._id === id ? { ...r, ...patch } as HrEnquiryRow : r))); } catch (e: any) { setErr(e.message); }
  };

  return (
    <div className="wf-card wf-table-card">
      <div className="wf-conv-head">
        <div><h3>HR enquiries</h3><p>People asking for a job at your institute — from the admission bot. They are not admission leads.</p></div>
        <div className="wf-seg">
          {[['open', 'Open'], ['new', 'New'], ['contacted', 'Contacted'], ['closed', 'Closed'], ['all', 'All']].map(([v, l]) => (
            <button key={v} className={filter === v ? 'on' : ''} onClick={() => setFilter(v)}>{l}</button>
          ))}
        </div>
      </div>
      {err && <div className="wf-err" style={{ margin: '0 18px 12px' }}>{err}</div>}
      <table className="wf-table big wf-conv-table">
        <thead><tr><th>Person</th><th>What they wrote</th><th>Status</th><th>Note</th><th /></tr></thead>
        <tbody>
          {rows === null && <tr><td colSpan={5} className="wf-table-empty">Loading…</td></tr>}
          {rows?.length === 0 && <tr><td colSpan={5} className="wf-table-empty">No job enquiries here. They appear when someone asks the admission bot about working with you.</td></tr>}
          {rows?.map(r => (
            <tr key={r._id}>
              <td><div className="wf-name">{r.name || r.phone}</div><small className="wf-muted">{r.phone} · {when(r.createdAt)}</small></td>
              <td><div className="wf-conv-preview" title={r.message} style={{ whiteSpace: 'normal' }}>{r.message}</div></td>
              <td>
                <select className="wf-select" aria-label="Status" value={r.status} onChange={e => update(r._id, { status: e.target.value })}>
                  {STATUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </td>
              <td><input className="wf-input" defaultValue={r.note} placeholder="e.g. resume received" aria-label="Note" onBlur={e => { if (e.target.value !== r.note) update(r._id, { note: e.target.value }); }} /></td>
              <td className="wf-conv-actions"><a className="wf-btn sm" href={`/whatsapp-inbox?phone=${r.phone}`}><i className="fa-regular fa-comments" /> Open chat</a></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default HrEnquiriesTab;
