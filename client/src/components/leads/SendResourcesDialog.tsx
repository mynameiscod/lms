import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { leadResourceApi, resourceError, shareText, LeadResources, Resource } from '../../api/leadResourceApi';
import { waNumber, displayPhone } from '../../utils/phone';
import './SendResourcesDialog.css';

/**
 * Send on WhatsApp (2026-12-08): the course brochure has its own Send button; everything else
 * (placements, location, demo class, Instagram…) is picked first and sent together with one Send.
 * Nothing goes on a tap of a resource itself — taps landed three or four times by accident
 * (owner report). Double taps are blocked here and, within a minute, on the server too; "Send
 * again" is the deliberate way to repeat. Whatever WhatsApp could not send is offered as a ready
 * message for the counsellor's own WhatsApp.
 *
 * Opened from the lead page, the "How did the call go?" box and the Leads list.
 */
interface Props { leadId: string; onClose: () => void; onSent?: (message: string) => void }
type State = 'sending' | 'sent' | 'failed';

export default function SendResourcesDialog({ leadId, onClose, onSent }: Props) {
  const [data, setData] = useState<LeadResources | null>(null);
  const [loadError, setLoadError] = useState('');
  const [state, setState] = useState<Record<string, { s: State; error?: string; via?: string }>>({});
  const [fallback, setFallback] = useState<{ text: string; labels: string[] } | null>(null);
  const [course, setCourse] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  /** Set the moment a send starts — a second tap in the same instant (before React redraws) finds it. */
  const busy = useRef(false);

  useEffect(() => {
    leadResourceApi.forLead(leadId).then(r => { setData(r); setCourse(r.suggested || r.brochures[0]?.key || ''); }).catch(e => setLoadError(resourceError(e)));
  }, [leadId]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const ch = data?.channel;
  /** WhatsApp from the institute's number can't send at all → the taps open the counsellor's own WhatsApp. */
  const ownOnly = !!ch && (!ch.connected || (!ch.windowOpen && !ch.pdfTemplate && !ch.linksTemplate));
  const all = useMemo(() => new Map([...(data?.brochures || []), ...(data?.items || [])].map(r => [r.key, r])), [data]);
  const brochure = data?.brochures.find(b => b.key === course) || null;

  const openOwn = (list: Resource[]) => {
    if (!data || !list.length) return;
    window.open(`https://wa.me/${waNumber(data.lead.phone)}?text=${encodeURIComponent(shareText(data.lead.name, list))}`, '_blank', 'noopener');
    leadResourceApi.noteManual(leadId, list.map(r => r.label)).catch(() => {});
    setState(s => ({ ...s, ...Object.fromEntries(list.map(r => [r.key, { s: 'sent' as State, via: 'own' }])) }));
    setFallback(null);
  };

  const send = async (keys: string[]) => {
    const list = keys.map(k => all.get(k)).filter(Boolean) as Resource[];
    if (!list.length || !data || busy.current) return;
    busy.current = true;
    if (ownOnly) { openOwn(list); setPicked(p => p.filter(k => !keys.includes(k))); setTimeout(() => { busy.current = false; }, 1500); return; }
    // Picking something already sent and pressing Send is the deliberate "send it again".
    const again = list.some(r => state[r.key]?.s === 'sent');
    setState(s => ({ ...s, ...Object.fromEntries(list.map(r => [r.key, { s: 'sending' as State }])) }));
    setFallback(null);
    try {
      const r = await leadResourceApi.send(leadId, list.map(x => x.key), again);
      setPicked(p => p.filter(k => !r.results.some(x => x.ok && x.key === k)));
      setState(s => ({ ...s, ...Object.fromEntries(r.results.map(x => [x.key, { s: (x.ok ? 'sent' : 'failed') as State, error: x.error, via: x.via }])) }));
      const failed = r.results.filter(x => !x.ok);
      if (failed.length) setFallback({ text: r.fallbackText, labels: failed.map(x => x.label) });
      if (r.sent) onSent?.(`Sent on WhatsApp: ${r.results.filter(x => x.ok).map(x => x.label).join(', ')}`);
    } catch (e) {
      const msg = resourceError(e);
      setState(s => ({ ...s, ...Object.fromEntries(list.map(x => [x.key, { s: 'failed' as State, error: msg }])) }));
      setFallback({ text: shareText(data.lead.name, list), labels: list.map(x => x.label) });
    } finally { busy.current = false; }
  };

  const sending = Object.values(state).some(x => x.s === 'sending');
  const statusText = (st?: { s: State; error?: string; via?: string }) =>
    !st ? '' : st.s === 'sending' ? 'Sending…' : st.s === 'failed' ? 'Not sent' : st.via === 'own' ? 'Opened in your WhatsApp' : st.via === 'duplicate' ? 'Already sent' : 'Sent';

  /** A pickable resource: tapping only selects it. */
  const chip = (r: Resource) => {
    const st = state[r.key];
    const on = picked.includes(r.key);
    return (
      <button key={r.key} type="button" role="checkbox" aria-checked={on} className={`srd-chip${on ? ' on' : ''} ${st?.s || ''}`} disabled={st?.s === 'sending'}
        onClick={() => setPicked(p => (p.includes(r.key) ? p.filter(k => k !== r.key) : [...p, r.key]))}
        title={st?.s === 'failed' ? st.error : st?.s === 'sent' ? 'Sent. Pick it and press Send to send it again.' : `Pick ${r.label}`}>
        <i className={`bi ${on ? 'bi-check-square-fill' : 'bi-square'} srd-tick`} aria-hidden="true" />
        <i className={`bi ${r.icon}`} aria-hidden="true" />
        <span className="srd-chip-text">
          {r.label}
          {st && <small className={`srd-state ${st.s}`}>{st.s === 'sending' ? <span className="spinner-border spinner-border-sm" aria-hidden="true" /> : <i className={`bi ${st.s === 'failed' ? 'bi-exclamation-circle-fill' : 'bi-check-circle-fill'}`} aria-hidden="true" />} {statusText(st)}</small>}
        </span>
      </button>
    );
  };

  const items = data?.items || [];
  const allPicked = items.length > 0 && items.every(i => picked.includes(i.key));
  const bst = brochure ? state[brochure.key] : undefined;
  const nothing = !!data && !data.brochures.length && !data.items.length;

  return createPortal(
    <div className="srd-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="srd" role="dialog" aria-modal="true" aria-labelledby="srd-title">
        <div className="srd-head">
          <span className="srd-icon" aria-hidden="true"><i className="bi bi-send" /></span>
          <div className="srd-titles">
            <h3 id="srd-title">Send to {data?.lead.name || 'lead'}</h3>
            <p>{data ? `${displayPhone(data.lead.phone)} · on WhatsApp` : 'Loading…'}</p>
          </div>
          <button type="button" className="srd-x" onClick={onClose} aria-label="Close"><i className="bi bi-x-lg" /></button>
        </div>

        <div className="srd-body">
          {loadError && <div className="srd-note bad" role="alert">{loadError}</div>}
          {!data && !loadError && <div className="srd-loading"><span className="spinner-border spinner-border-sm" /> Loading…</div>}

          {ch && (
            <div className={`srd-note ${ownOnly ? 'warn' : 'ok'}`}>
              <i className={`bi ${ownOnly ? 'bi-phone' : ch.windowOpen ? 'bi-chat-dots' : 'bi-patch-check'}`} aria-hidden="true" />
              <span>
                {!ch.connected ? 'WhatsApp isn\'t connected for the institute, so Send opens your own WhatsApp with the message ready.'
                  : ownOnly ? 'The WhatsApp templates aren\'t approved yet, so Send opens your own WhatsApp with the message ready.'
                  : ch.windowOpen ? 'They messaged you in the last 24 hours, so PDFs go as files (free messages).'
                  : 'Goes from the institute\'s WhatsApp as an approved template.'}
              </span>
            </div>
          )}

          {nothing && (
            <div className="srd-note warn">
              <i className="bi bi-info-circle" aria-hidden="true" />
              <span>Nothing is set up to send yet. An admin adds the PDFs and links on <Link to="/leads/send-resources" onClick={onClose}>Leads → Send Resources</Link>, and course brochures on Website Content → Courses.</span>
            </div>
          )}

          {!!data?.brochures.length && (
            <section className="srd-group">
              <h4>Course brochure {data.suggested && course === data.suggested && <small>the course they asked about</small>}</h4>
              <div className="srd-brochure">
                <select value={course} onChange={e => setCourse(e.target.value)} aria-label="Course">
                  {data.brochures.map(b => <option key={b.key} value={b.key}>{b.course}{b.key === data.suggested ? ' (asked about)' : ''}</option>)}
                </select>
                {brochure && (
                  <button type="button" className={`srd-send-brochure ${bst?.s || ''}`} disabled={!brochure || bst?.s === 'sending' || bst?.s === 'sent' || sending} onClick={() => send([brochure.key])}>
                    {bst?.s === 'sending' ? <><span className="spinner-border spinner-border-sm" aria-hidden="true" /> Sending…</>
                      : bst?.s === 'sent' ? <><i className="bi bi-check-circle-fill" aria-hidden="true" /> {statusText(bst)}</>
                      : <><i className="bi bi-send" aria-hidden="true" /> {bst?.s === 'failed' ? 'Try again' : 'Send'}</>}
                  </button>
                )}
              </div>
              {bst?.s === 'sent' && bst.via !== 'own' && (
                <button type="button" className="srd-again" disabled={sending} onClick={() => send([brochure!.key])}>Send this brochure again</button>
              )}
            </section>
          )}

          {!!items.length && (
            <section className="srd-group">
              <h4>
                Pick what to send
                <button type="button" className="srd-pickall" onClick={() => setPicked(allPicked ? [] : items.map(i => i.key))}>{allPicked ? 'Clear' : 'Pick all'}</button>
              </h4>
              <div className="srd-chips">{items.map(r => chip(r))}</div>
            </section>
          )}

          {fallback && (
            <div className="srd-note bad" role="alert">
              <i className="bi bi-exclamation-triangle" aria-hidden="true" />
              <span>
                <b>Not sent: {fallback.labels.join(', ')}.</b> {Object.values(state).find(x => x.s === 'failed')?.error}
                <button type="button" className="srd-own" onClick={() => openOwn(fallback.labels.map(l => [...all.values()].find(r => r.label === l)).filter(Boolean) as Resource[])}>
                  <i className="bi bi-whatsapp" aria-hidden="true" /> Send from my WhatsApp
                </button>
              </span>
            </div>
          )}
        </div>

        <div className="srd-foot">
          <button type="button" className="srd-btn" onClick={onClose}>Done</button>
          <span className="srd-grow" />
          {!!items.length && (
            <button type="button" className="srd-btn primary" disabled={!picked.length || sending} onClick={() => send(picked)}>
              {sending && picked.some(k => state[k]?.s === 'sending') ? <><span className="spinner-border spinner-border-sm" aria-hidden="true" /> Sending…</>
                : <><i className="bi bi-send" aria-hidden="true" /> Send{picked.length ? ` (${picked.length})` : ''}</>}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
