import React, { useCallback, useEffect, useState } from 'react';
import { leaveApi } from '../../api';
import { Box, Empty, Field, Head, Loading, Note, Page, Tone, daysTo, longDay } from '../../components/studentUi';

const STATUS: Record<string, [Tone, string]> = { pending: ['warn', 'Waiting for approval'], approved: ['ok', 'Approved'], rejected: ['bad', 'Not approved'] };
const span = (a: string, b: string) => Math.round((+new Date(b.slice(0, 10)) - +new Date(a.slice(0, 10))) / 86_400_000) + 1;
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** Ask for leave, and see what the institute said. Approved days are marked as leave in attendance. */
const MyLeave: React.FC = () => {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [list, setList] = useState<any[] | null>(null);
  const [msg, setMsg] = useState<{ tone: Tone; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => { try { const r = await leaveApi.my(); setList(r.data || []); } catch { setList([]); } }, []);
  useEffect(() => { load(); }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (to < from) { setMsg({ tone: 'bad', text: 'The last day is before the first day. Check the dates.' }); return; }
    setBusy(true); setMsg(null);
    try {
      await leaveApi.apply({ fromDate: from, toDate: to, reason: reason.trim() });
      setFrom(''); setTo(''); setReason('');
      setMsg({ tone: 'ok', text: 'Request sent. You will see the answer here.' });
      load();
    } catch (x: any) { setMsg({ tone: 'bad', text: x.message || 'Could not send the request. Try again.' }); }
    setBusy(false);
  };

  return (
    <Page>
      <Head title="Apply for leave" sub="Once your institute approves it, those days are marked as leave in your attendance." />
      <div className="su-split" style={{ ['--side' as any]: '50%' }}>
      <Box title="New request">
        <form onSubmit={submit} className="su-form">
          <Field label="First day"><input type="date" className="su-input" required value={from} onChange={(e) => { setFrom(e.target.value); if (!to || to < e.target.value) setTo(e.target.value); }} /></Field>
          <Field label="Last day" hint={from && to && to >= from ? days(span(from, to)) : undefined}><input type="date" className="su-input" required min={from || undefined} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field label="Reason" wide><textarea className="su-input" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Family function, medical, travel" /></Field>
          {msg && <div className="wide"><Note tone={msg.tone}>{msg.text}</Note></div>}
          <div className="wide"><button className="su-btn" disabled={busy || !reason.trim()}>{busy ? 'Sending' : 'Send request'}</button></div>
        </form>
      </Box>
      <Box title="Your requests" side={list?.length ? <span>{list.length}</span> : undefined}>
        {!list ? <Loading rows={2} height={60} /> : !list.length ? <Empty slim icon="calendar" title="No requests yet" /> : (
          <ul className="su-rows">
            {list.map((l) => {
              const [tone, text] = STATUS[l.status] || ['', l.status];
              const one = l.fromDate?.slice(0, 10) === l.toDate?.slice(0, 10);
              return (
                <li key={l._id} className="su-row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
                  <span className="su-row-main" style={{ flexBasis: 220 }}><span className="su-row-t">{one ? longDay(l.fromDate) : `${longDay(l.fromDate)} to ${longDay(l.toDate)}`}</span>
                    <span className="su-row-s">{days(span(l.fromDate, l.toDate))}{daysTo(l.toDate) < 0 ? ', past' : ''}. {l.reason}</span>{l.reviewNote && <span className="su-row-s"><b>Reply:</b> {l.reviewNote}</span>}</span>
                  <span className={`su-tag ${tone}`}>{text}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Box>
      </div>
    </Page>
  );
};

export default MyLeave;
