import React, { useEffect, useRef, useState } from 'react';
import { websiteAnalyticsApi } from '../../api';
import { num, shortDay, useApi } from './shared';

/**
 * Click heatmap: pick a page and device; every click the tracker saw there is drawn where it happened
 * (x, y = % of the page's width and full height) over a full-page screenshot staff upload here.
 */
interface Pages { pages: { path: string; clicks: number }[]; shots: { id: string; path: string; device: string; updatedAt: string }[] }
interface Heat {
  range: { from: string; to: string }; path: string; device: string; total: number;
  cells: { x: number; y: number; n: number }[]; labels: { label: string; clicks: number; x: number; y: number }[];
  shot: { id: string; updatedAt: string } | null;
}
const DEVICES = [{ key: 'mobile', label: 'Mobile', icon: 'bi-phone' }, { key: 'desktop', label: 'Desktop', icon: 'bi-laptop' }];

const Heatmap: React.FC<{ from: string; to: string }> = ({ from, to }) => {
  const pages = useApi<Pages>(() => websiteAnalyticsApi.heatmapPages(), []);
  const [page, setPage] = useState('');
  const [device, setDevice] = useState('mobile');
  const [version, setVersion] = useState(0);
  const chosen = page || pages.data?.pages[0]?.path || '';
  const heat = useApi<Heat>(() => (chosen ? websiteAnalyticsApi.heatmap({ path: chosen, device, from, to }) : Promise.resolve({ data: null })), [chosen, device, from, to, version]);
  const [img, setImg] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const shotId = heat.data?.shot?.id;
  useEffect(() => {
    let url = ''; let live = true;
    setImg('');
    if (shotId) websiteAnalyticsApi.shotUrl(shotId).then(u => { url = u; if (live) setImg(u); else URL.revokeObjectURL(u); }).catch(() => undefined);
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [shotId, heat.data?.shot?.updatedAt]);

  const upload = async (file?: File) => {
    if (!file || !chosen) return;
    setBusy(true); setMsg(null);
    try {
      const r: any = await websiteAnalyticsApi.uploadShot(chosen, device, file);
      if (!r?.success) throw new Error(r?.message || 'Upload failed');
      setMsg({ kind: 'ok', text: 'Screenshot saved.' });
      setVersion(v => v + 1);
    } catch (e: any) { setMsg({ kind: 'err', text: e?.message || 'Upload failed' }); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  };
  const remove = async () => {
    if (!shotId || !window.confirm('Remove this screenshot? The clicks stay.')) return;
    setBusy(true);
    try { await websiteAnalyticsApi.deleteShot(shotId); setVersion(v => v + 1); } finally { setBusy(false); }
  };

  if (pages.error) return <p className="wa-error">{pages.error}</p>;
  if (!pages.data) return <p className="wa-empty">Loading…</p>;
  if (!pages.data.pages.length) return <section className="wa-card"><p className="wa-empty">No clicks with a position yet. The heatmap fills in once the website sends clicks with x and y.</p></section>;

  const max = Math.max(1, ...(heat.data?.cells || []).map(c => c.n));
  const hasShot = !!heat.data?.shot;
  return (
    <div>
      <div className="wa-card wa-heat-bar">
        <select className="wa-select wa-select-wide" value={chosen} onChange={e => setPage(e.target.value)} aria-label="Page">
          {pages.data.pages.map(p => <option key={p.path} value={p.path}>{p.path} ({num(p.clicks)} clicks)</option>)}
        </select>
        <div className="wa-seg" role="group" aria-label="Device">
          {DEVICES.map(d => <button key={d.key} className={device === d.key ? 'on' : ''} onClick={() => setDevice(d.key)}><i className={`bi ${d.icon}`} aria-hidden="true" /> {d.label}</button>)}
        </div>
        <span className="wa-muted">{heat.data ? `${num(heat.data.total)} clicks · ${shortDay(heat.data.range.from)} – ${shortDay(heat.data.range.to)}` : ''}</span>
        <div className="wa-heat-actions">
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => upload(e.target.files?.[0])} />
          <button className="wa-btn" disabled={busy || !chosen} onClick={() => fileRef.current?.click()}><i className="bi bi-upload" aria-hidden="true" /> {hasShot ? 'Replace screenshot' : 'Upload screenshot'}</button>
          {hasShot && <button className="wa-link" disabled={busy} onClick={remove}>Remove</button>}
        </div>
      </div>
      {msg && <p className={msg.kind === 'ok' ? 'wa-note' : 'wa-error'}>{msg.text}</p>}

      <div className="wa-heat-layout">
        <section className="wa-card wa-heat-card">
          <div className={`wa-heat-stage ${device}`}>
            {img ? <img src={img} alt={`Screenshot of ${chosen} on ${device}`} /> : (
              <div className="wa-heat-blank">
                <i className="bi bi-image" aria-hidden="true" />
                <p>No screenshot for this page on {device} yet.</p>
                <p className="wa-muted">Upload a <strong>full-page</strong> screenshot taken at {device === 'mobile' ? 'phone width (about 390 px)' : 'desktop width (about 1440 px)'}: the dots are placed by % of the whole page's width and height.</p>
              </div>
            )}
            <div className="wa-heat-dots" aria-hidden="true">
              {(heat.data?.cells || []).map(c => {
                const k = c.n / max;
                return <span key={`${c.x}-${c.y}`} style={{ left: `${c.x}%`, top: `${c.y}%`, width: `${14 + k * 26}px`, height: `${14 + k * 26}px`, opacity: 0.35 + k * 0.5 }} title={`${c.n} click${c.n === 1 ? '' : 's'}`} />;
              })}
            </div>
          </div>
        </section>
        <section className="wa-card wa-heat-side">
          <div className="wa-card-head"><h3>Most clicked here</h3></div>
          {heat.data?.labels.length ? (
            <ol className="wa-rank">
              {heat.data.labels.map((l, i) => (
                <li key={l.label}><span className="wa-rank-n">{i + 1}</span><span className="wa-rank-main"><strong>{l.label}</strong><span className="wa-path">around {Math.round(l.x)}% across, {Math.round(l.y)}% down</span></span><span className="wa-rank-v">{num(l.clicks)}</span></li>
              ))}
            </ol>
          ) : <p className="wa-empty">{heat.loading ? 'Loading…' : `No clicks on this page on ${device} in this range.`}</p>}
          <p className="wa-muted wa-small">Bigger, darker dots = more clicks in that spot. Test data is never shown.</p>
        </section>
      </div>
    </div>
  );
};

export default Heatmap;
