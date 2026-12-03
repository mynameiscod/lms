import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { leadMentionApi, LeadTag, TagPerson } from '../../api/leadMentionApi';
import { TagThread } from '../../components/leads/LeadTagsCard';
import './LeadTags.css';

/**
 * Team Tags — every "@name please follow up" in one place:
 *   Tagged to me   what teammates asked me (oldest open first), reply / mark done here or on the lead
 *   I tagged       what I asked others, and whether they saw, replied, finished
 *   Everyone       admins: all tags, by person, status and dates
 */
type Box = 'to' | 'from' | 'all';

const TagsPage: React.FC = () => {
  const { user } = useAuth();
  const me = String((user as any)?._id || (user as any)?.id || '');
  const isAdmin = user?.role === 'SUPER_ADMIN' || user?.role === 'TENANT_ADMIN';
  const [box, setBox] = useState<Box>('to');
  const [status, setStatus] = useState<'open' | 'done' | 'all'>('open');
  const [person, setPerson] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [people, setPeople] = useState<TagPerson[]>([]);
  const [rows, setRows] = useState<LeadTag[] | null>(null);
  const [counts, setCounts] = useState<{ toMe: number; fromMe: number }>({ toMe: 0, fromMe: 0 });
  const [toast, setToast] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);
  const [err, setErr] = useState('');

  const notify = (type: 'success' | 'danger', text: string) => { setToast({ type, text }); window.setTimeout(() => setToast(null), 3000); };
  const load = useCallback(async () => {
    setRows(null); setErr('');
    try {
      const data = box === 'all'
        ? await leadMentionApi.all({ status: status === 'all' ? '' : status, userId: person || undefined, from: from || undefined, to: to || undefined })
        : await leadMentionApi.mine(box, status);
      setRows(data);
    } catch (e: any) { setErr(e.message || 'Could not load the tags'); setRows([]); }
    leadMentionApi.counts().then(setCounts).catch(() => {});
  }, [box, status, person, from, to]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (isAdmin) leadMentionApi.people().then(setPeople).catch(() => {}); }, [isAdmin]);

  const TABS: [Box, string, number | null][] = [['to', 'Tagged to me', counts.toMe], ['from', 'I tagged', counts.fromMe], ...(isAdmin ? [['all', 'Everyone', null] as [Box, string, number | null]] : [])];
  const empty = box === 'to'
    ? (status === 'open' ? 'Nothing waiting for you. When a teammate writes @your name on a lead, it shows here.' : 'No tags here yet.')
    : box === 'from' ? 'You have not tagged anyone yet. Write @name in a lead note, or in the note when you move a lead.' : 'No tags match these filters.';

  return (
    <div className="ltp">
      <header className="ltp-head">
        <div>
          <h1><i className="bi bi-at" aria-hidden="true" /> Team Tags</h1>
          <p>Write <b>@name</b> in a lead note or when moving a lead. They are told, reply on the lead, and mark it done. Not answered in 1 hour: they get a reminder. Open after 24 hours: you are told.</p>
        </div>
      </header>

      <div className="ltp-tabs" role="tablist">
        {TABS.map(([k, label, n]) => (
          <button key={k} role="tab" aria-selected={box === k} className={box === k ? 'active' : ''} onClick={() => setBox(k)}>
            {label}{n ? <span className="ltp-count">{n}</span> : null}
          </button>
        ))}
      </div>

      <div className="ltp-filters">
        <label>Status
          <select className="form-select form-select-sm" value={status} onChange={e => setStatus(e.target.value as any)}>
            <option value="open">Open</option><option value="done">Done</option><option value="all">All</option>
          </select>
        </label>
        {box === 'all' && (
          <>
            <label>Person
              <select className="form-select form-select-sm" value={person} onChange={e => setPerson(e.target.value)}>
                <option value="">Everyone</option>
                {people.map(p => <option key={p._id} value={p._id}>{p.name}</option>)}
              </select>
            </label>
            <label>From<input type="date" className="form-control form-control-sm" value={from} onChange={e => setFrom(e.target.value)} /></label>
            <label>To<input type="date" className="form-control form-control-sm" value={to} onChange={e => setTo(e.target.value)} /></label>
          </>
        )}
      </div>

      {toast && <div className={`alert alert-${toast.type} py-2`}>{toast.text}</div>}
      {err && <div className="alert alert-danger py-2">{err}</div>}

      {rows === null ? <p className="ltp-empty">Loading…</p>
        : !rows.length ? <p className="ltp-empty">{empty}</p>
          : (
            <div className="ltp-list">
              {rows.map(t => (
                <TagThread key={t._id} t={t} me={me} isAdmin={isAdmin} showLead onError={m => notify('danger', m)}
                  onSaved={(n, msg) => {
                    notify('success', msg);
                    // Done while looking at Open: it leaves the list.
                    setRows(cur => (cur || []).map(x => (x._id === n._id ? n : x)).filter(x => status === 'all' || x.status === status));
                    leadMentionApi.counts().then(setCounts).catch(() => {});
                  }} />
              ))}
            </div>
          )}
    </div>
  );
};

export default TagsPage;
