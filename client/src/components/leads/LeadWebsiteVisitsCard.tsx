import React, { useEffect, useState } from 'react';
import { leadApi } from '../../api';
import './LeadWebsiteVisitsCard.css';

/**
 * Website visits on the lead page (visitor tracking, phase 2): what this person did on the website
 * before and after enquiring. Shown only when the enquiry came with a visitor id (the visitor
 * accepted tracking) — without it the lead page looks exactly as before. Each load is audit-logged.
 */
interface Page { path: string; title?: string; views: number; seconds: number }
interface Session {
  sessionId: string; startedAt: string; endedAt?: string; source: string; campaign?: string; pages: Page[];
  clicks: string[]; activeSeconds: number; deviceType?: string; city?: string; converted: boolean; test: boolean;
}
interface Visits {
  linked: boolean; visitors: number; sessions: Session[]; totalSessions: number; summary: string;
  topInterest: Page[]; hot: boolean; lastVisitAt?: string;
}

const SHOWN = 3;
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const spent = (s: number) => (s < 60 ? `${Math.round(s)}s` : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);
const pageName = (p: Page) => p.title || p.path;
const DEVICE: Record<string, string> = { mobile: 'bi-phone', tablet: 'bi-tablet', desktop: 'bi-laptop' };

const LeadWebsiteVisitsCard: React.FC<{ leadId: string; canDelete?: boolean; onDeleted?: (m: string) => void; onError?: (m: string) => void }> = ({ leadId, canDelete, onDeleted, onError }) => {
  const [data, setData] = useState<Visits | null>(null);
  const [all, setAll] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    leadApi.websiteVisits(leadId).then((r: any) => { if (live) setData(r?.data || null); }).catch(() => { if (live) setData(null); });
    return () => { live = false; };
  }, [leadId]);

  if (!data?.linked) return null;

  const remove = async () => {
    setBusy(true);
    try {
      const r: any = await leadApi.deleteWebsiteVisits(leadId);
      if (r?.success === false) throw new Error(r.message);
      setData(null);
      onDeleted?.('Website visit data deleted');
    } catch (e: any) {
      onError?.(e?.message || 'Could not delete website visit data');
    } finally { setBusy(false); setConfirm(false); }
  };

  const sessions = all ? data.sessions : data.sessions.slice(0, SHOWN);
  return (
    <section className="ldv-card lwv">
      <div className="ldv-card-head">
        <h3><i className="bi bi-globe2" aria-hidden="true" /> Website visits</h3>
        {data.hot && <span className="ldv-chip bad lwv-hot" title="Came back to the website in the last 24 hours"><i className="bi bi-fire" aria-hidden="true" /> Hot lead</span>}
      </div>

      {data.sessions.length ? (
        <>
          <p className="lwv-summary">{data.summary}</p>
          {data.topInterest.length > 0 && (
            <div className="lwv-interest">
              <div className="ldv-label">Top interest</div>
              <ul>
                {data.topInterest.map(p => (
                  <li key={p.path}><span className="lwv-page" title={p.path}>{pageName(p)}</span><span className="ldv-muted">{p.seconds ? spent(p.seconds) : `${p.views} view${p.views === 1 ? '' : 's'}`}</span></li>
                ))}
              </ul>
            </div>
          )}

          <div className="ldv-label">Visit timeline</div>
          <ol className="lwv-timeline">
            {sessions.map(s => (
              <li key={s.sessionId} className={s.converted ? 'converted' : ''}>
                <div className="lwv-when">
                  <strong>{when(s.startedAt)}</strong>
                  {s.converted && <span className="ldv-chip good">Enquired</span>}
                  {s.test && <span className="ldv-chip info">Test</span>}
                </div>
                <div className="lwv-meta">
                  <span><i className="bi bi-signpost-split" aria-hidden="true" /> {s.source}{s.campaign ? ` · ${s.campaign}` : ''}</span>
                  <span><i className="bi bi-clock" aria-hidden="true" /> {spent(s.activeSeconds)}</span>
                  {s.deviceType && <span><i className={`bi ${DEVICE[s.deviceType] || 'bi-display'}`} aria-hidden="true" /> {s.city || s.deviceType}</span>}
                </div>
                {s.pages.length > 0 && (
                  <div className="lwv-line"><span className="lwv-k">Pages</span>
                    <span>{s.pages.map(p => `${pageName(p)}${p.views > 1 ? ` ×${p.views}` : ''}`).join(' → ')}</span>
                  </div>
                )}
                {s.clicks.length > 0 && <div className="lwv-line"><span className="lwv-k">Clicked</span><span>{s.clicks.join(', ')}</span></div>}
              </li>
            ))}
          </ol>
          {data.sessions.length > SHOWN && (
            <button className="ldv-link" onClick={() => setAll(v => !v)}>{all ? 'Show fewer' : `Show all ${data.sessions.length} visits`}</button>
          )}
          {data.totalSessions > data.sessions.length && <p className="ldv-footnote">Showing the latest {data.sessions.length} of {data.totalSessions} visits.</p>}
        </>
      ) : (
        <p className="lwv-summary ldv-muted">Linked to the website. No visits recorded yet — they appear here as the website sends them.</p>
      )}
      {data.visitors > 1 && <p className="ldv-footnote">Visits from {data.visitors} devices.</p>}

      {canDelete && (confirm ? (
        <div className="lwv-confirm">
          <span>Delete every website visit recorded for this lead? This cannot be undone.</span>
          <div>
            <button className="ldv-btn" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
            <button className="ldv-btn lwv-danger" disabled={busy} onClick={remove}>{busy ? 'Deleting…' : 'Delete'}</button>
          </div>
        </div>
      ) : (
        <button className="ldv-link lwv-delete" onClick={() => setConfirm(true)}>Delete website data</button>
      ))}
    </section>
  );
};

export default LeadWebsiteVisitsCard;
