import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { leadMentionApi, LeadTag } from '../../api/leadMentionApi';
import './LeadTagsCard.css';

/**
 * Tags on this lead ("@Kavitha please follow up"): who asked whom, what, whether it was seen, the
 * replies, and Mark done. Opening the lead as the person tagged marks their tags seen (server).
 */
export const whenShort = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso); const now = new Date();
  const ist = (x: Date) => new Date(x.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  if (ist(d) === ist(now)) return `Today, ${time}`;
  if (ist(d) === ist(new Date(now.getTime() - 86_400_000))) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${time}`;
};

interface Props { leadId: string; version?: number; onChanged?: (msg: string) => void; onError?: (msg: string) => void }

export const TagThread: React.FC<{ t: LeadTag; me: string; isAdmin: boolean; showLead?: boolean; onSaved: (t: LeadTag, msg: string) => void; onError?: (msg: string) => void }> = ({ t, me, isAdmin, showLead, onSaved, onError }) => {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);
  const [doneNote, setDoneNote] = useState('');
  const mine = t.to?._id === me;
  const canAct = mine || t.from?._id === me || isAdmin;
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { const r = await leadMentionApi.reply(t._id, text.trim()); setText(''); onSaved(r, 'Reply sent'); }
    catch (e: any) { onError?.(e.message || 'Could not send the reply'); }
    finally { setBusy(false); }
  };
  const finish = async () => {
    setBusy(true);
    try { const r = await leadMentionApi.done(t._id, doneNote.trim() || undefined); setDoneOpen(false); setDoneNote(''); onSaved(r, 'Marked done'); }
    catch (e: any) { onError?.(e.message || 'Could not mark it done'); }
    finally { setBusy(false); }
  };
  return (
    <article className={`ltc-tag ${t.status}${mine && t.status === 'open' ? ' mine' : ''}`}>
      <header className="ltc-head">
        <span className="ltc-who"><b>{t.from?.name || 'Someone'}</b> <i className="bi bi-arrow-right" aria-label="tagged" /> <b>{t.to?.name || 'Someone'}</b></span>
        <span className={`ltc-chip ${t.status}`}>{t.status === 'done' ? 'Done' : 'Open'}</span>
      </header>
      {showLead && <Link className="ltc-lead" to={`/leads/${t.leadId}#tags`}><i className="bi bi-person" aria-hidden="true" /> {t.leadName || 'Lead'}</Link>}
      <p className="ltc-text">{t.text}</p>
      <div className="ltc-meta">
        <span>{whenShort(t.createdAt)}{t.source === 'stage_change' ? ' · while moving the lead' : ''}</span>
        <span>{t.seenAt ? <><i className="bi bi-eye" aria-hidden="true" /> Seen {whenShort(t.seenAt)}</> : <><i className="bi bi-eye-slash" aria-hidden="true" /> Not seen yet</>}</span>
        {t.remindedAt && t.status === 'open' && <span><i className="bi bi-alarm" aria-hidden="true" /> Reminded</span>}
      </div>
      {t.replies.length > 0 && (
        <ul className="ltc-replies">
          {t.replies.map(r => (
            <li key={r._id}><b>{r.by?.name || 'Someone'}</b> <span className="ltc-time">{whenShort(r.at)}</span><div>{r.text}</div></li>
          ))}
        </ul>
      )}
      {t.status === 'done' && (
        <div className="ltc-done"><i className="bi bi-check2-circle" aria-hidden="true" /> {t.doneBy || 'Someone'} marked it done {whenShort(t.doneAt)}{t.doneNote ? `: ${t.doneNote}` : ''}</div>
      )}
      {canAct && (
        <div className="ltc-actions">
          <div className="ltc-reply">
            <input className="form-control form-control-sm" value={text} maxLength={2000} placeholder={mine ? `Reply to ${t.from?.name || 'them'}…` : 'Write a reply…'}
              aria-label="Reply" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); send(); } }} disabled={busy} />
            <button type="button" className="ltc-btn" onClick={send} disabled={busy || !text.trim()}>Reply</button>
          </div>
          {t.status === 'open' && !doneOpen && <button type="button" className="ltc-btn primary" onClick={() => setDoneOpen(true)} disabled={busy}><i className="bi bi-check2" /> Mark done</button>}
          {t.status === 'open' && doneOpen && (
            <div className="ltc-reply">
              <input className="form-control form-control-sm" value={doneNote} maxLength={2000} placeholder="What did you do? (optional)" aria-label="Done note" autoFocus
                onChange={e => setDoneNote(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); finish(); } if (e.key === 'Escape') setDoneOpen(false); }} disabled={busy} />
              <button type="button" className="ltc-btn primary" onClick={finish} disabled={busy}>Done</button>
              <button type="button" className="ltc-btn ghost" onClick={() => setDoneOpen(false)} disabled={busy}>Cancel</button>
            </div>
          )}
        </div>
      )}
    </article>
  );
};

const LeadTagsCard: React.FC<Props> = ({ leadId, version, onChanged, onError }) => {
  const { user } = useAuth();
  const me = String((user as any)?._id || (user as any)?.id || '');
  const isAdmin = user?.role === 'SUPER_ADMIN' || user?.role === 'TENANT_ADMIN';
  const [tags, setTags] = useState<LeadTag[] | null>(null);
  const load = useCallback(() => { leadMentionApi.forLead(leadId).then(setTags).catch(() => setTags([])); }, [leadId]);
  useEffect(() => { load(); }, [load, version]);
  // Links from alerts end in #tags: bring the card into view once it has loaded.
  useEffect(() => {
    if (tags?.length && window.location.hash === '#tags') document.getElementById('tags')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [tags]);
  if (!tags?.length) return null;
  const open = tags.filter(t => t.status === 'open').length;
  return (
    <section className="ldv-card ltc" id="tags">
      <div className="ldv-card-head">
        <h3><i className="bi bi-at" aria-hidden="true" /> Team tags</h3>
        {open > 0 && <span className="ldv-chip warn">{open} open</span>}
      </div>
      {tags.map(t => (
        <TagThread key={t._id} t={t} me={me} isAdmin={isAdmin} onError={onError}
          onSaved={(n, msg) => { setTags(cur => (cur || []).map(x => (x._id === n._id ? n : x))); onChanged?.(msg); }} />
      ))}
    </section>
  );
};

export default LeadTagsCard;
