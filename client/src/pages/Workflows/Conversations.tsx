import React, { useCallback, useEffect, useState } from 'react';
import { workflowApi, ControlSettings, Conversation, OwnerState } from '../../api/workflowApi';

/**
 * Conversations tab: conversation control (server services/workflow/control.ts) — one automated
 * responder per chat, a message limit per enquiry, pause everything — and who holds each chat now.
 */
const OWNER: Record<OwnerState, { label: string; cls: string; icon: string }> = {
  WORKFLOW: { label: 'Workflow', cls: 'running', icon: 'fa-robot' },
  HUMAN_COUNSELLOR: { label: 'Counsellor', cls: 'completed', icon: 'fa-headset' },
  BOT_STOPPED: { label: 'Stopped', cls: 'failed', icon: 'fa-circle-stop' },
  BOT_PAUSED: { label: 'Paused', cls: 'paused', icon: 'fa-pause' },
  OPTED_OUT: { label: 'Opted out (STOP)', cls: 'stopped', icon: 'fa-ban' },
  FREE: { label: 'Free', cls: 'draft', icon: 'fa-circle' },
};

const when = (d?: string) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');

const ConversationsTab: React.FC = () => {
  const [c, setC] = useState<ControlSettings | null>(null);
  const [rows, setRows] = useState<Conversation[] | null>(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState('');
  const load = useCallback(() => {
    workflowApi.control().then(setC).catch(e => setErr(e.message));
    workflowApi.conversations().then(setRows).catch(e => setErr(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!ok) return undefined; const t = setTimeout(() => setOk(''), 3500); return () => clearTimeout(t); }, [ok]);

  const save = async (patch: Partial<ControlSettings>, msg: string) => {
    setErr('');
    try { setC(await workflowApi.saveControl(patch)); setOk(msg); } catch (e: any) { setErr(e.message); }
  };
  const act = async (phone: string, what: 'handover' | 'resume') => {
    setBusy(phone); setErr('');
    try {
      if (what === 'handover') await workflowApi.handOver(phone); else await workflowApi.resumeChat(phone);
      setOk(what === 'handover' ? 'Handed to a person — automatic messages stop for this chat.' : 'Automation resumed for this chat, with a fresh message count.');
      setRows(await workflowApi.conversations());
    } catch (e: any) { setErr(e.message); } finally { setBusy(''); }
  };

  if (!c) return err ? <div className="wf-err">{err}</div> : <p className="wf-muted">Loading…</p>;
  return (
    <div className="wf-conv">
      <div className="wf-card wf-conv-control">
        <div className="wf-card-head">
          <span className="wf-head-ico"><i className="fa-solid fa-shield-halved" /></span>
          <div><h3>Conversation control</h3><p>One bot at a time per chat, a limit on automatic messages, and a counsellor always comes first.</p></div>
          <span className="wf-spacer" />
          <label className="wf-enable">
            {c.enabled ? 'On' : 'Off'}
            <button className={`wf-switch violet ${c.enabled ? 'on' : ''}`} aria-label="Conversation control"
              onClick={() => save({ enabled: !c.enabled }, c.enabled ? 'Conversation control is off — workflows work as before.' : 'Conversation control is on.')} />
          </label>
        </div>

        {!c.enabled ? (
          <div className="wf-status off"><i className="fa-solid fa-circle-pause" /><div><b>Off — workflows work as before.</b><span>Switch it on so only one workflow talks to a person at a time, and each enquiry gets at most {c.maxPerEnquiry} automatic messages.</span></div></div>
        ) : c.paused ? (
          <div className="wf-status closed"><i className="fa-solid fa-pause" /><div><b>All automatic WhatsApp messages are paused.</b><span>Nothing automatic goes out until you resume. Messages people send still arrive in the inbox.</span></div></div>
        ) : (
          <div className="wf-status open"><i className="fa-regular fa-circle-check" /><div><b>On.</b><span>The first workflow that talks to a person holds the chat until it is done; replies wait while the welcome is still sending; a counsellor's reply stops the bots for that chat.</span></div></div>
        )}

        <div className={`wf-conv-grid ${c.enabled ? '' : 'wf-dim'}`}>
          <div className="wf-conv-field">
            <label htmlFor="cc-max">Automatic messages per enquiry</label>
            <div className="wf-inline">
              <input id="cc-max" className="wf-input" type="number" min={1} max={100} value={c.maxPerEnquiry} disabled={!c.enabled}
                onChange={e => setC({ ...c, maxPerEnquiry: Number(e.target.value) })} onBlur={() => save({ maxPerEnquiry: c.maxPerEnquiry }, 'Limit saved.')} />
              <span className="wf-muted">messages, all workflows together (welcome included)</span>
            </div>
            <small className="wf-hint">At the limit the chat goes to a person: automation stops for it and the counsellor is told. The closing “a counsellor will call you” message still goes.</small>
          </div>
          <div className="wf-conv-field">
            <label htmlFor="cc-reset">A new enquiry starts after</label>
            <div className="wf-inline">
              <input id="cc-reset" className="wf-input" type="number" min={1} max={90} value={c.enquiryResetDays} disabled={!c.enabled}
                onChange={e => setC({ ...c, enquiryResetDays: Number(e.target.value) })} onBlur={() => save({ enquiryResetDays: c.enquiryResetDays }, 'Saved.')} />
              <span className="wf-muted">quiet days (the count starts again)</span>
            </div>
          </div>
          <div className="wf-conv-field">
            <label>Pause all automation</label>
            <button className={`wf-btn ${c.paused ? 'green' : 'danger'}`} disabled={!c.enabled}
              onClick={() => save({ paused: !c.paused }, c.paused ? 'Automation resumed.' : 'All automatic messages paused.')}>
              <i className={`fa-solid ${c.paused ? 'fa-play' : 'fa-pause'}`} /> {c.paused ? 'Resume automation' : 'Pause everything'}
            </button>
            <small className="wf-hint">For emergencies. Demo reminders and every other workflow message stop too.</small>
          </div>
        </div>
        {err && <div className="wf-err">{err}</div>}
        {ok && <div className="wf-ok">{ok}</div>}
      </div>

      <div className="wf-card wf-table-card">
        <div className="wf-conv-head">
          <div><h3>Chats right now</h3><p>Chats automation touched in the last 14 days, and chats a person holds or that are stopped.</p></div>
          <button className="wf-btn sm" onClick={load}><i className="fa-solid fa-rotate" /> Refresh</button>
        </div>
        <table className="wf-table big wf-conv-table">
          <thead><tr><th>Person</th><th>Who holds the chat</th><th>Automatic messages</th><th>Last message</th><th /></tr></thead>
          <tbody>
            {rows === null && <tr><td colSpan={5} className="wf-table-empty">Loading…</td></tr>}
            {rows?.length === 0 && <tr><td colSpan={5} className="wf-table-empty">No chats yet. They appear here once a workflow messages someone.</td></tr>}
            {rows?.map(r => {
              const o = OWNER[r.owner] || OWNER.FREE;
              const canResume = ['BOT_STOPPED', 'HUMAN_COUNSELLOR'].includes(r.owner);
              const canHand = ['WORKFLOW', 'FREE', 'BOT_STOPPED'].includes(r.owner);
              return (
                <tr key={r.phone}>
                  <td>
                    <div className="wf-name">{r.leadId ? <a href={`/leads/${r.leadId}`}>{r.name || r.phone}</a> : (r.name || r.phone)}</div>
                    <small className="wf-muted">{r.phone}</small>
                  </td>
                  <td>
                    <span className={`wf-pill ${o.cls}`}><i className={`fa-solid ${o.icon}`} /> {o.label}</span>
                    {r.owner === 'WORKFLOW' && r.workflowName && <div className="wf-small wf-muted" style={{ marginTop: 4 }}>{r.workflowName}</div>}
                    {r.owner === 'BOT_STOPPED' && r.stoppedReason && <div className="wf-small wf-muted" style={{ marginTop: 4 }}>{r.stoppedReason}</div>}
                  </td>
                  <td>
                    <div className="wf-meter" title={`${r.sent} of ${r.limit}`}><span style={{ width: `${Math.min(100, (r.sent / Math.max(1, r.limit)) * 100)}%` }} className={r.sent >= r.limit ? 'full' : ''} /></div>
                    <small className="wf-muted">{r.sent} of {r.limit}</small>
                  </td>
                  <td><small className="wf-muted">{when(r.lastMessageAt)}</small><div className="wf-conv-preview">{r.lastPreview}</div></td>
                  <td className="wf-conv-actions">
                    <a className="wf-btn sm" href={`/whatsapp-inbox?phone=${r.phone}`}><i className="fa-regular fa-comments" /> Open chat</a>
                    {canHand && <button className="wf-btn sm" disabled={busy === r.phone} onClick={() => act(r.phone, 'handover')}><i className="fa-solid fa-headset" /> Hand over</button>}
                    {canResume && <button className="wf-btn sm green" disabled={busy === r.phone} onClick={() => act(r.phone, 'resume')}><i className="fa-solid fa-play" /> Resume bot</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default ConversationsTab;
