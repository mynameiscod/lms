import React, { useEffect, useState, useCallback } from 'react';
import { leaveApi } from '../../api';

const STATUS_COLOR: Record<string, string> = { pending: '#f59e0b', approved: '#10b981', rejected: '#ef4444' };
const fmt = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

const MyLeave: React.FC = () => {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [reason, setReason] = useState('');
  const [list, setList] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    try { const r = await leaveApi.my(); setList(r.data || []); } catch { /* ignore */ }
  }, []);
  useEffect(() => { load(); }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromDate || !toDate || !reason.trim()) { setMsg('Please pick dates and enter a reason.'); return; }
    if (toDate < fromDate) { setMsg('End date cannot be before start date.'); return; }
    try {
      setSubmitting(true); setMsg('');
      await leaveApi.apply({ fromDate, toDate, reason: reason.trim() });
      setFromDate(''); setToDate(''); setReason('');
      setMsg('✅ Leave request submitted — your admin will review it.');
      load();
    } catch (err: any) { setMsg(err.message || 'Failed to submit'); }
    finally { setSubmitting(false); }
  };

  const inp: React.CSSProperties = { width: '100%', border: '1px solid #cbd5e1', borderRadius: 8, padding: '10px 12px', fontSize: 14, marginTop: 6, boxSizing: 'border-box' };
  const lbl: React.CSSProperties = { fontSize: 13, fontWeight: 600, color: '#334155' };

  return (
    <div style={{ padding: 'clamp(14px, 2.4vw, 24px)', maxWidth: 820 }}>
      <h1 style={{ fontSize: 22, fontWeight: 700, color: '#0f172a', margin: 0 }}>Apply for leave</h1>
      <p style={{ color: '#64748b', fontSize: 14, margin: '4px 0 18px' }}>Request leave for a date range. Once approved, those days are marked as leave in your attendance.</p>

      <form onSubmit={submit} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 20, marginBottom: 24 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 14 }}>
          <div><span style={lbl}>From *</span><input type="date" style={inp} value={fromDate} onChange={e => setFromDate(e.target.value)} /></div>
          <div><span style={lbl}>To *</span><input type="date" style={inp} value={toDate} onChange={e => setToDate(e.target.value)} /></div>
        </div>
        <div style={{ marginTop: 14 }}><span style={lbl}>Reason *</span>
          <textarea style={{ ...inp, minHeight: 90, resize: 'vertical' }} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Family function, medical, etc." />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 14, flexWrap: 'wrap' }}>
          <button type="submit" disabled={submitting} style={{ background: '#051D64', color: '#fff', border: 'none', borderRadius: 8, padding: '10px 20px', flexShrink: 0, fontWeight: 700, fontSize: 14, cursor: 'pointer', opacity: submitting ? 0.6 : 1 }}>
            {submitting ? 'Submitting…' : 'Submit Request'}
          </button>
          {msg && <span style={{ fontSize: 13, color: msg.startsWith('✅') ? '#16a34a' : '#dc2626' }}>{msg}</span>}
        </div>
      </form>

      <h2 style={{ fontSize: 16, fontWeight: 700, color: '#0f172a' }}>My Requests</h2>
      {list.length === 0 ? <div style={{ color: '#94a3b8', padding: 20 }}>No leave requests yet.</div> : (
        <div style={{ border: '1px solid #e5e7eb', borderRadius: 12, overflow: 'hidden', marginTop: 8 }}>
          {list.map(l => (
            <div key={l._id} style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', background: '#fff', padding: '12px 16px', borderBottom: '1px solid #f1f5f9', alignItems: 'center' }}>
              <div style={{ flex: '0 0 200px', fontSize: 13.5, fontWeight: 700, color: '#0f172a' }}>{l.fromDate?.slice(0, 10) === l.toDate?.slice(0, 10) ? fmt(l.fromDate) : `${fmt(l.fromDate)} – ${fmt(l.toDate)}`}</div>
              <div style={{ flex: '1 1 200px', minWidth: 0, fontSize: 13.5, color: '#475569' }}>{l.reason}{l.reviewNote && <span style={{ color: '#94a3b8' }}> · note: {l.reviewNote}</span>}</div>
              <span style={{ background: (STATUS_COLOR[l.status] || '#6b7280') + '22', color: STATUS_COLOR[l.status] || '#6b7280', padding: '3px 12px', borderRadius: 999, fontSize: 12, fontWeight: 700, textTransform: 'capitalize' }}>{l.status}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default MyLeave;
