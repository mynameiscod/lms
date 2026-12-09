import React, { useState } from 'react';
import { openAiAdsApi } from '../../api';
import { num, useApi } from './shared';

/**
 * ChatGPT Ads conversion delivery (OpenAI Ads PR B/C): status, history, validate, retry, settings.
 * The API key is write-only — the screen only ever says whether one is configured.
 */
interface Status {
  configuredForThisInstitute: boolean; enabled: boolean; validateOnly: boolean; pixelId: string; credentialConfigured: boolean;
  problems: string[]; counts: Record<string, number>; retries: number;
  lastDelivered?: { at?: string; eventId: string }; lastFailed?: { at?: string; eventId: string; error?: string };
}
interface Conv { _id: string; leadId: string; eventId: string; status: string; attempts: number; eventTime: string; lastAttemptAt?: string; nextAttemptAt?: string; deliveredAt?: string; httpStatus?: number; lastError?: string; validateOnly?: boolean }

const STATUS_LABEL: Record<string, string> = {
  pending: 'Waiting', processing: 'Sending', retry_scheduled: 'Will retry', delivered: 'Delivered', validated: 'Checked (validation-only)', failed: 'Failed', skipped: 'Not sent',
};
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

const OpenAiAds: React.FC<{ canManage: boolean }> = ({ canManage }) => {
  const st = useApi<Status>(() => openAiAdsApi.status(), []);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const list = useApi<{ rows: Conv[]; total: number; page: number; limit: number }>(() => openAiAdsApi.conversions({ status: filter, page }), [filter, page]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [pixelId, setPixelId] = useState('');

  const act = async (fn: () => Promise<any>, done: (r: any) => string) => {
    setBusy(true); setMsg(null);
    try {
      const r = await fn();
      if (r?.success === false) throw new Error(r.message);
      setMsg({ ok: true, text: done(r?.data) });
      st.reload(); list.reload();
    } catch (e: any) { setMsg({ ok: false, text: e?.message || 'Something went wrong' }); } finally { setBusy(false); }
  };
  const s = st.data;

  return (
    <div>
      {st.error && <p className="wa-error">{st.error}</p>}
      {s && (
        <>
          {!s.configuredForThisInstitute ? (
            <section className="wa-card"><p className="wa-empty">ChatGPT Ads conversions are not set up for this institute.</p></section>
          ) : (
            <>
              <div className="wa-tiles">
                <div className="wa-tile"><span className="wa-tile-label">Delivery</span><strong>{s.enabled ? (s.validateOnly ? 'Validation-only' : 'Live') : 'Off'}</strong><span className="wa-tile-note">{s.enabled ? (s.validateOnly ? 'OpenAI checks events, stores nothing' : 'real conversions are sent') : 'nothing is queued or sent'}</span></div>
                <div className="wa-tile"><span className="wa-tile-label">Pixel</span><strong>{s.pixelId || '—'}</strong><span className="wa-tile-note">API key {s.credentialConfigured ? 'configured' : 'not set'}</span></div>
                <div className="wa-tile"><span className="wa-tile-label">Delivered</span><strong>{num((s.counts.delivered || 0) + (s.counts.validated || 0))}</strong><span className="wa-tile-note">{num(s.counts.validated || 0)} validation-only · last {when(s.lastDelivered?.at)}</span></div>
                <div className="wa-tile"><span className="wa-tile-label">Waiting</span><strong>{num((s.counts.pending || 0) + (s.counts.retry_scheduled || 0) + (s.counts.processing || 0))}</strong><span className="wa-tile-note">{num(s.retries)} retries so far</span></div>
                <div className="wa-tile"><span className="wa-tile-label">Failed</span><strong>{num(s.counts.failed || 0)}</strong><span className="wa-tile-note">{num(s.counts.skipped || 0)} not sent on purpose</span></div>
              </div>
              {s.problems.length > 0 && <div className="wa-note"><strong>Needs attention:</strong> {s.problems.join(' ')}</div>}
              {s.lastFailed && <p className="wa-muted wa-small">Last failure {when(s.lastFailed.at)}: {s.lastFailed.error}</p>}

              {canManage && (
                <section className="wa-card">
                  <div className="wa-card-head"><h3>Settings</h3></div>
                  <div className="wa-filters">
                    <button className="wa-btn" disabled={busy} onClick={() => act(() => openAiAdsApi.validate(), (d) => d?.message || 'Done')}>Validate configuration</button>
                    <button className="wa-btn" disabled={busy} onClick={() => act(() => openAiAdsApi.saveSettings({ enabled: !s.enabled }), () => (s.enabled ? 'Delivery switched off.' : 'Delivery switched on.'))}>{s.enabled ? 'Switch delivery off' : 'Switch delivery on'}</button>
                    <button className="wa-btn" disabled={busy} onClick={() => {
                      if (s.validateOnly && !window.confirm('Go live? New eligible leads will be sent to OpenAI as real conversions.')) return;
                      act(() => openAiAdsApi.saveSettings({ validateOnly: !s.validateOnly }), () => (s.validateOnly ? 'Live delivery on.' : 'Back to validation-only.'));
                    }}>{s.validateOnly ? 'Go live' : 'Back to validation-only'}</button>
                    <button className="wa-btn" disabled={busy || !s.counts.failed} onClick={() => act(() => openAiAdsApi.retryFailed(), (d) => `${d?.requeued || 0} queued again.`)}>Retry failed</button>
                  </div>
                  <div className="wa-filters">
                    <input className="wa-select wa-select-wide" type="password" autoComplete="new-password" placeholder={s.credentialConfigured ? 'Replace the conversion API key' : 'Conversion API key (Ads Manager → Conversions)'} value={apiKey} onChange={(e) => setApiKey(e.target.value)} aria-label="Conversion API key" />
                    <input className="wa-select" placeholder="Pixel ID" value={pixelId} onChange={(e) => setPixelId(e.target.value)} aria-label="Pixel ID" />
                    <button className="wa-btn" disabled={busy || (!apiKey.trim() && !pixelId.trim())} onClick={() => act(() => openAiAdsApi.saveSettings({ ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}), ...(pixelId.trim() ? { pixelId: pixelId.trim() } : {}) }), () => { setApiKey(''); setPixelId(''); return 'Saved. The key is stored encrypted and never shown again.'; })}>Save</button>
                  </div>
                  <p className="wa-muted wa-small">Only new website leads from a ChatGPT ad, with the visitor's advertising consent, are sent — no names, phones, emails or hashes. Use the Conversions API key, not the Advertiser API key.</p>
                </section>
              )}
              {msg && <p className={msg.ok ? 'wa-note' : 'wa-error'} role="status">{msg.text}</p>}
            </>
          )}
        </>
      )}

      {s?.configuredForThisInstitute && (
        <section className="wa-card">
          <div className="wa-card-head">
            <h3>Delivery history</h3>
            <select className="wa-select" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }} aria-label="Status">
              <option value="">All</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          {list.data?.rows.length ? (
            <div className="wa-table-wrap"><table className="wa-table">
              <thead><tr><th>Lead created</th><th>Status</th><th className="n">Attempts</th><th>Last try</th><th>Next try</th><th>Details</th>{canManage && <th />}</tr></thead>
              <tbody>{list.data.rows.map((r) => (
                <tr key={r._id}>
                  <td><a className="wa-lead-link" href={`/leads/${r.leadId}`}>{when(r.eventTime)}</a></td>
                  <td>{STATUS_LABEL[r.status] || r.status}</td>
                  <td className="n">{r.attempts}</td>
                  <td>{when(r.lastAttemptAt)}</td>
                  <td>{r.status === 'retry_scheduled' ? when(r.nextAttemptAt) : '—'}</td>
                  <td className="wa-small">{r.lastError || (r.httpStatus ? `HTTP ${r.httpStatus}` : '')}</td>
                  {canManage && <td>{['failed', 'validated', 'skipped'].includes(r.status) && <button className="wa-link" disabled={busy} onClick={() => act(() => openAiAdsApi.retryOne(r._id), () => 'Queued again.')}>Retry</button>}</td>}
                </tr>
              ))}</tbody>
            </table></div>
          ) : <p className="wa-empty">{list.loading ? 'Loading…' : 'No conversions yet.'}</p>}
          {list.data && list.data.total > list.data.limit && (
            <div className="wa-filters">
              <button className="wa-link" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span className="wa-muted wa-small">Page {page} of {Math.ceil(list.data.total / list.data.limit)}</span>
              <button className="wa-link" disabled={page * list.data.limit >= list.data.total} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default OpenAiAds;
