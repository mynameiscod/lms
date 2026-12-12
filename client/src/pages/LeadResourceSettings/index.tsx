import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { leadResourceApi, resourceError, fmtTime, ResourceItem, ResourceSettings } from '../../api/leadResourceApi';
import { RESOURCE_TEMPLATES } from './templates';
import './leadResourceSettings.css';

/**
 * Leads → Send Resources (2026-12-08): what counsellors send a lead in one tap — PDFs (placements…),
 * the office location and the social links. Course brochures come from Website Content → Courses.
 * Also shows the two WhatsApp templates to create, and whether they are approved and assigned.
 */
const KIND_LABEL: Record<ResourceItem['kind'], string> = { pdf: 'PDF', link: 'Link', location: 'Location', demo: 'Demo class' };
const ICONS: Record<ResourceItem['kind'], string> = { pdf: 'bi-file-earmark-pdf', link: 'bi-link-45deg', location: 'bi-geo-alt', demo: 'bi-camera-video' };

export default function LeadResourceSettingsPage() {
  const [data, setData] = useState<ResourceSettings | null>(null);
  const [items, setItems] = useState<ResourceItem[]>([]);
  const [brochures, setBrochures] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadFor = useRef<number>(-1);

  const load = () => leadResourceApi.settings().then(r => { setData(r); setItems(r.items); setBrochures(r.brochures); setDirty(false); }).catch(e => setError(resourceError(e)));
  useEffect(() => { load(); }, []);
  const say = (ok: boolean, text: string) => { setToast({ ok, text }); window.setTimeout(() => setToast(null), 4000); };

  const patch = (i: number, p: Partial<ResourceItem>) => { setItems(list => list.map((x, n) => (n === i ? { ...x, ...p } : x))); setDirty(true); };
  const add = (kind: ResourceItem['kind']) => {
    const key = `${kind}_${Math.random().toString(36).slice(2, 7)}`;
    // A new demo slot reuses the last slot's link — usually the same Meet room.
    const lastDemo = [...items].reverse().find(x => x.kind === 'demo');
    const extra = kind === 'location' ? { address: '' } : kind === 'demo' ? { label: 'Demo class', time: '', url: lastDemo?.url || '' } : {};
    setItems(list => {
      const row: ResourceItem = { key, kind, label: '', url: '', enabled: true, ...extra };
      // A demo slot goes under the other slots, so they stay together.
      const at = kind === 'demo' ? list.map(x => x.kind).lastIndexOf('demo') + 1 : 0;
      return at > 0 ? [...list.slice(0, at), row, ...list.slice(at)] : [...list, row];
    });
    setDirty(true);
  };
  const remove = (i: number) => { setItems(list => list.filter((_, n) => n !== i)); setDirty(true); };
  const move = (i: number, by: number) => {
    setItems(list => { const a = [...list]; const j = i + by; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; });
    setDirty(true);
  };

  const pickPdf = (i: number) => { uploadFor.current = i; fileRef.current?.click(); };
  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = '';
    const i = uploadFor.current; if (!f || i < 0) return;
    if (f.type && f.type !== 'application/pdf') { say(false, 'Choose a PDF file.'); return; }
    setUploading(items[i].key);
    try {
      const r = await leadResourceApi.uploadPdf(items[i].key, f);
      patch(i, { url: r.url, fileName: items[i].fileName || r.fileName });
      say(true, `${f.name} uploaded. Press Save to use it.`);
    } catch (err) { say(false, resourceError(err)); }
    finally { setUploading(null); }
  };

  const save = async () => {
    setBusy(true);
    try { const r = await leadResourceApi.save({ items, brochures }); setData(d => (d ? { ...d, ...r } : d)); setItems(r.items); setDirty(false); say(true, 'Saved. Counsellors see the changes the next time they open Send.'); }
    catch (e) { say(false, resourceError(e)); }
    finally { setBusy(false); }
  };

  const copy = (text: string) => { navigator.clipboard?.writeText(text).then(() => say(true, 'Copied')).catch(() => {}); };

  if (error) return <div className="lrs-page"><div className="lrs-alert bad">{error}</div></div>;
  if (!data) return <div className="lrs-page"><p className="lrs-muted">Loading…</p></div>;
  const t = data.templates;
  const ready = (name: string | null) => (name ? <span className="lrs-pill ok"><i className="bi bi-check-circle-fill" /> {name}</span> : <span className="lrs-pill warn"><i className="bi bi-hourglass-split" /> Not assigned yet</span>);

  return (
    <div className="lrs-page">
      <header className="lrs-head">
        <div>
          <h1><i className="bi bi-send" aria-hidden="true" /> Send Resources</h1>
          <p>What counsellors send a lead in one tap, from the lead page, the "How did the call go?" box and the Leads list. It goes on WhatsApp and is noted on the lead's timeline.</p>
        </div>
        <button className="lrs-btn primary" onClick={save} disabled={busy || !dirty}>{busy ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}</button>
      </header>
      {toast && <div className={`lrs-alert ${toast.ok ? 'ok' : 'bad'}`} role="status">{toast.text}</div>}

      <section className="lrs-card">
        <h2>Resources</h2>
        <p className="lrs-muted">Fill in a link or upload a PDF. Anything left empty or switched off isn't offered to counsellors. Each <b>demo slot</b> is a time and its Meet / Zoom link; the lead gets “Hi Vamshi, join our free live demo class:” with one line per slot they were sent, e.g. “🕒 3:00 PM : https://meet.google.com/…”.</p>
        <input ref={fileRef} type="file" accept="application/pdf" hidden onChange={onFile} />
        <div className="lrs-rows">
          {items.map((it, i) => (
            <div key={it.key} className={`lrs-row ${it.enabled ? '' : 'off'}`}>
              <div className="lrs-row-top">
                <span className="lrs-kind"><i className={`bi ${it.icon || ICONS[it.kind]}`} aria-hidden="true" /> {KIND_LABEL[it.kind]}</span>
                <input className="lrs-name" value={it.label} maxLength={60} placeholder="Name the lead sees, e.g. Placements" onChange={e => patch(i, { label: e.target.value })} aria-label="Name" />
                <label className="lrs-switch" title={it.enabled ? 'Offered to counsellors' : 'Not offered'}>
                  <input type="checkbox" checked={it.enabled} onChange={e => patch(i, { enabled: e.target.checked })} /> <span>{it.enabled ? 'On' : 'Off'}</span>
                </label>
                <div className="lrs-order">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up"><i className="bi bi-arrow-up" /></button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label="Move down"><i className="bi bi-arrow-down" /></button>
                  <button type="button" onClick={() => remove(i)} aria-label={`Remove ${it.label || 'resource'}`}><i className="bi bi-trash" /></button>
                </div>
              </div>
              {it.kind === 'pdf' ? (
                <div className="lrs-field">
                  <button type="button" className="lrs-btn" onClick={() => pickPdf(i)} disabled={uploading === it.key}>
                    <i className="bi bi-upload" /> {uploading === it.key ? 'Uploading…' : it.url ? 'Replace PDF' : 'Upload PDF'}
                  </button>
                  {it.url ? <a href={it.url} target="_blank" rel="noreferrer" className="lrs-file"><i className="bi bi-file-earmark-pdf" /> {it.fileName || 'Open the PDF'}</a> : <span className="lrs-muted">No PDF yet (max 30 MB)</span>}
                  {it.url && <input className="lrs-input" value={it.fileName || ''} maxLength={120} placeholder="File name the lead sees" onChange={e => patch(i, { fileName: e.target.value })} aria-label="File name the lead sees" />}
                </div>
              ) : (
                <div className="lrs-field">
                  {it.kind === 'demo' && (
                    <label className="lrs-time">
                      <span>Time</span>
                      <input type="time" value={it.time || ''} onChange={e => patch(i, { time: e.target.value })} aria-label="Demo time" required />
                      {it.time ? <small>{fmtTime(it.time)}</small> : <small className="lrs-need">Set the time</small>}
                    </label>
                  )}
                  {it.kind === 'location' && <input className="lrs-input wide" value={it.address || ''} maxLength={300} placeholder="Address, e.g. 102, SM Reddy Complex, Madhapur, Hyderabad 500081" onChange={e => patch(i, { address: e.target.value })} aria-label="Address" />}
                  <input className="lrs-input wide" value={it.url} maxLength={600} placeholder={it.kind === 'location' ? 'Google Maps link (https://maps.app.goo.gl/…)' : it.kind === 'demo' ? 'Meet / Zoom link (https://meet.google.com/…)' : 'https://…'} onChange={e => patch(i, { url: e.target.value.trim() })} aria-label={it.kind === 'location' ? 'Map link' : it.kind === 'demo' ? 'Demo link' : 'Link'} />
                  {it.url && <a href={it.url} target="_blank" rel="noreferrer" className="lrs-open" title="Check the link">Open <i className="bi bi-box-arrow-up-right" /></a>}
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="lrs-add">
          <button type="button" className="lrs-btn" onClick={() => add('pdf')}><i className="bi bi-plus-lg" /> Add a PDF</button>
          <button type="button" className="lrs-btn" onClick={() => add('link')}><i className="bi bi-plus-lg" /> Add a link</button>
          <button type="button" className="lrs-btn" onClick={() => add('location')}><i className="bi bi-plus-lg" /> Add a location</button>
          <button type="button" className="lrs-btn" onClick={() => add('demo')}><i className="bi bi-plus-lg" /> Add a demo slot</button>
        </div>
      </section>

      <section className="lrs-card">
        <h2>Course brochures</h2>
        <label className="lrs-check">
          <input type="checkbox" checked={brochures} onChange={e => { setBrochures(e.target.checked); setDirty(true); }} />
          <span>Offer each course's brochure. The brochure for the course the lead asked about is picked for them.</span>
        </label>
        {data.courseBrochures.length ? (
          <ul className="lrs-brochures">
            {data.courseBrochures.map(b => <li key={b.key}><i className="bi bi-file-earmark-pdf" aria-hidden="true" /> <a href={b.url} target="_blank" rel="noreferrer">{b.course}</a></li>)}
          </ul>
        ) : <p className="lrs-alert warn">No course has a brochure yet.</p>}
        <p className="lrs-muted">Brochures are uploaded per course on <Link to="/website-content">Website Content → Courses</Link>, the same ones the website uses.</p>
      </section>

      <section className="lrs-card">
        <h2>WhatsApp templates</h2>
        <p className="lrs-muted">
          {!t.connected ? <b>WhatsApp isn't connected for this institute. Until it is, counsellors send from their own WhatsApp. </b> : null}
          When a lead messaged you in the last 24 hours, resources go as free messages. Otherwise WhatsApp only allows approved templates, so create these two on <Link to="/admin/whatsapp-templates">WhatsApp Templates</Link> (that submits them to Meta). When Meta approves them, assign each under <b>Where used</b>. Until then, counsellors get the message ready to send from their own WhatsApp.
        </p>
        <div className="lrs-tpls">
          {RESOURCE_TEMPLATES.map((d, n) => (
            <div key={d.name} className="lrs-tpl">
              <div className="lrs-tpl-head">
                <h3>{d.use}</h3>
                {ready(n === 0 ? t.pdfTemplate : t.linksTemplate)}
              </div>
              <dl>
                <dt>Name</dt><dd><code>{d.name}</code> <button type="button" className="lrs-copy" onClick={() => copy(d.name)}>Copy</button></dd>
                <dt>Category</dt><dd>Utility · English</dd>
                <dt>Header</dt><dd>{d.header}</dd>
                <dt>Body</dt><dd><div className="lrs-body">{d.body}</div><button type="button" className="lrs-copy" onClick={() => copy(d.body)}>Copy</button></dd>
                <dt>Footer</dt><dd>{d.footer} <button type="button" className="lrs-copy" onClick={() => copy(d.footer)}>Copy</button></dd>
                <dt>Samples</dt><dd>{'{{1}}'} {d.samples[0]}<br />{'{{2}}'} {d.samples[1]}</dd>
              </dl>
              <p className="lrs-muted">{d.note}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
