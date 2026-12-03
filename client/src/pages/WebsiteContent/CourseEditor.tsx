import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { websiteSectionsApi, WcCourse } from '../../api';
import { History, ImagePick, LinesBox } from './shared';

/**
 * One course's edit form (2026-12-03): everything the website needs for a full course page.
 * Tabs: Basics | Fees & Batch | Curriculum | Placement timeline | Projects | FAQs | SEO & Image.
 * Nothing is saved until Save; an uploaded brochure is used only then.
 */

type Tab = 'basics' | 'fees' | 'modules' | 'timeline' | 'projects' | 'faqs' | 'seo';
type ListKey = 'modules' | 'projects' | 'timeline' | 'faqs';

/** The same list the server checks before a course can be published (websiteSectionsService.missingForPublish). */
export function missingForPublish(c: WcCourse): string[] {
  const miss: string[] = [];
  const lines = (a: string[]) => a.filter((x) => x.trim()).length;
  if (!(c.title || c.name).trim()) miss.push('title');
  if (!c.tagline.trim()) miss.push('tagline');
  if (!lines(c.tags)) miss.push('skill chips (tags)');
  if (!c.duration.trim()) miss.push('duration');
  if (!c.mode.trim()) miss.push('mode');
  if (!c.seatsText.trim()) miss.push('seats');
  if (!c.fee.trim()) miss.push('fee');
  if (!c.pageUrl.trim()) miss.push('course page link');
  if (!lines(c.tools)) miss.push('tools');
  const mods = c.modules.filter((m) => m.title.trim());
  if (!mods.length) miss.push('curriculum modules');
  else mods.forEach((m, i) => { if (!lines(m.topics)) miss.push(`topics for module ${i + 1} (${m.title.trim()})`); });
  if (!c.projects.some((p) => p.title.trim())) miss.push('projects');
  if (!c.faqs.some((f) => f.q.trim() && f.a.trim())) miss.push('FAQs');
  return miss;
}

const sizeText = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const isUploaded = (url: string) => /\/api\/v1\/public\/[^/]+\/brochures\/[^/]+\.pdf$/.test(url);
const MAX_PDF = 30 * 1024 * 1024;

/** Brochure: upload a PDF (button or drag and drop, with progress) or paste a link. */
const BrochureField: React.FC<{ courseKey: string; value: string; onChange: (v: string) => void; onError: (m: string) => void }> = ({ courseKey, value, onChange, onError }) => {
  const [mode, setMode] = useState<'upload' | 'link'>(value && !isUploaded(value) ? 'link' : 'upload');
  const [progress, setProgress] = useState<number | null>(null);
  const [picked, setPicked] = useState<{ name: string; bytes: number } | null>(null);
  const [drag, setDrag] = useState(false);
  const [msg, setMsg] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const send = async (f?: File | null) => {
    setMsg('');
    if (!f) return;
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') { setMsg('Only PDF files can be uploaded. Your current brochure is unchanged.'); return; }
    if (f.size > MAX_PDF) { setMsg(`That file is ${sizeText(f.size)}. The limit is 30 MB. Your current brochure is unchanged.`); return; }
    setProgress(0);
    try {
      const r = await websiteSectionsApi.uploadBrochure(courseKey, f, setProgress);
      onChange(r.url);
      setPicked({ name: r.originalName || f.name, bytes: r.bytes });
    } catch (e: any) {
      setMsg(`${e.message} Your current brochure is unchanged.`);
      onError(e.message);
    } finally {
      setProgress(null);
      if (input.current) input.current.value = '';
    }
  };
  const remove = () => {
    if (!window.confirm('Are you sure you want to remove the brochure? The website stops showing it when you save.')) return;
    onChange(''); setPicked(null);
  };
  const fileLabel = picked ? `${picked.name} · ${sizeText(picked.bytes)}` : value ? decodeURIComponent(value.split('/').pop() || value) : '';

  return (
    <div className="wct-brochure">
      <div className="wct-brochure-head">
        <span className="wct-brochure-label">Brochure <em>(optional, PDF)</em></span>
        <div className="wct-seg" role="radiogroup" aria-label="Brochure source">
          <button type="button" role="radio" aria-checked={mode === 'upload'} className={mode === 'upload' ? 'on' : ''} onClick={() => setMode('upload')}><i className="fa-solid fa-upload" /> Upload from device</button>
          <button type="button" role="radio" aria-checked={mode === 'link'} className={mode === 'link' ? 'on' : ''} onClick={() => setMode('link')}><i className="fa-solid fa-link" /> Paste a link</button>
        </div>
      </div>

      {mode === 'link' ? (
        <input value={value} maxLength={500} onChange={(e) => onChange(e.target.value)} placeholder="/brochures/java.pdf or https://…" aria-label="Brochure link" />
      ) : value && progress === null ? (
        <div className="wct-brochure-file">
          <i className="fa-regular fa-file-pdf" aria-hidden="true" />
          <span className="wct-brochure-name" title={fileLabel}>{fileLabel}</span>
          <div className="wct-brochure-actions">
            <a className="wct-btn ghost sm" href={value.startsWith('/') && !value.startsWith('/api/') ? `https://www.codebegun.com${value}` : value} target="_blank" rel="noopener noreferrer"><i className="fa-solid fa-eye" /> View</a>
            <button type="button" className="wct-btn ghost sm" onClick={() => input.current?.click()}><i className="fa-solid fa-rotate" /> Replace</button>
            <button type="button" className="wct-btn ghost sm danger" onClick={remove}><i className="fa-solid fa-trash" /> Remove</button>
          </div>
        </div>
      ) : (
        <div className={`wct-drop ${drag ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); send(e.dataTransfer.files?.[0]); }}>
          {progress !== null ? (
            <div className="wct-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Uploading brochure">
              <div className="wct-progress-bar" style={{ width: `${progress}%` }} />
              <span>{progress < 100 ? `Uploading… ${progress}%` : 'Checking the file…'}</span>
            </div>
          ) : (
            <>
              <i className="fa-regular fa-file-pdf" aria-hidden="true" />
              <span>Drag the PDF here, or</span>
              <button type="button" className="wct-btn ghost sm" onClick={() => input.current?.click()}>Choose File</button>
              <small>PDF only, up to 30 MB</small>
            </>
          )}
        </div>
      )}
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => send(e.target.files?.[0])} />
      {msg && <div className="wct-brochure-msg" role="alert">{msg}</div>}
      {mode === 'upload' && value && !isUploaded(value) && <small className="wct-muted">Now using a pasted link. Uploading a file replaces it.</small>}
    </div>
  );
};

const Counter: React.FC<{ n: number; target: number }> = ({ n, target }) => (
  <em className={n > target ? 'wct-over' : ''}>{n}/{target}</em>
);

export const CourseEditor: React.FC<{
  form: WcCourse; setForm: (c: WcCourse) => void; saving: boolean; onCancel: () => void; onSave: () => void; onError: (m: string) => void;
}> = ({ form, setForm, saving, onCancel, onSave, onError }) => {
  const [tab, setTab] = useState<Tab>('basics');
  const upd = (p: Partial<WcCourse>) => setForm({ ...form, ...p });
  const listRow = <K extends ListKey>(k: K, i: number, p: Partial<WcCourse[K][number]>) =>
    setForm({ ...form, [k]: (form[k] as any[]).map((x, j) => (j === i ? { ...x, ...p } : x)) } as WcCourse);
  const listMove = (k: ListKey, i: number, d: number) => {
    const a = [...(form[k] as any[])]; const j = i + d;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]];
    setForm({ ...form, [k]: a } as WcCourse);
  };
  const listDel = (k: ListKey, i: number) => setForm({ ...form, [k]: (form[k] as any[]).filter((_, j) => j !== i) } as WcCourse);
  const RowTools: React.FC<{ k: ListKey; i: number; n: number }> = ({ k, i, n }) => (
    <div className="wct-card-actions">
      <button type="button" className="wct-icon" onClick={() => listMove(k, i, -1)} disabled={i === 0} aria-label={`Move item ${i + 1} up`}><i className="fa-solid fa-arrow-up" /></button>
      <button type="button" className="wct-icon" onClick={() => listMove(k, i, 1)} disabled={i === n - 1} aria-label={`Move item ${i + 1} down`}><i className="fa-solid fa-arrow-down" /></button>
      <span className="wct-grow" />
      <button type="button" className="wct-icon danger" onClick={() => listDel(k, i)} aria-label={`Remove item ${i + 1}`}><i className="fa-solid fa-trash" /></button>
    </div>
  );

  const missing = missingForPublish(form);
  const wasLive = form.missing !== undefined && form.published && form.missing.length > 0;
  const tabs: [Tab, string][] = [
    ['basics', 'Basics'], ['fees', 'Fees & Batch'], ['modules', `Curriculum (${form.modules.length})`], ['timeline', `Placement timeline (${form.timeline.length})`],
    ['projects', `Projects (${form.projects.length})`], ['faqs', `FAQs (${form.faqs.length})`], ['seo', 'SEO & Image'],
  ];

  return (
    <div className="wct-form">
      {form.published && missing.length > 0 && (
        <div className="wct-warn" role="note">
          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
          <span>{wasLive ? 'This course is live, but its page is missing: ' : 'Missing for a full course page: '}<b>{missing.join(', ')}</b>. {wasLive ? 'It stays live; fill these in when you can.' : ''}</span>
        </div>
      )}
      <div className="wct-tabs small" role="tablist">
        {tabs.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`wct-tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === 'basics' && (
        <>
          <div className="wct-form-two">
            <label><span>Title on the website</span><input value={form.title} maxLength={120} onChange={(e) => upd({ title: e.target.value })} /></label>
            <label><span>Badge <em>(optional)</em></span><input value={form.badge} maxLength={30} onChange={(e) => upd({ badge: e.target.value })} placeholder="Most Popular" /></label>
          </div>
          <label><span>Tagline</span><input value={form.tagline} maxLength={240} onChange={(e) => upd({ tagline: e.target.value })} placeholder="145-day live course with 6 real projects" /></label>
          <div className="wct-form-three">
            <label><span>Duration</span><input value={form.duration} maxLength={40} onChange={(e) => upd({ duration: e.target.value })} placeholder="145 Days" /></label>
            <label><span>Mode</span><input value={form.mode} maxLength={60} onChange={(e) => upd({ mode: e.target.value })} placeholder="Online & Offline" /></label>
            <label><span>Coding level <em>(optional)</em></span>
              <select value={form.codingLevel} onChange={(e) => upd({ codingLevel: e.target.value as WcCourse['codingLevel'] })}>
                <option value="">Not set</option><option value="none">None</option><option value="basic">Basic</option><option value="high">High</option>
              </select>
            </label>
          </div>
          <div className="wct-form-two">
            <LinesBox label={<>Skill chips <em>(one per line, up to 8)</em></>} value={form.tags} onChange={(v) => upd({ tags: v })} rows={4} placeholder={'Java\nSpring Boot\nReact'} />
            <LinesBox label={<>Tools <em>(one per line)</em></>} value={form.tools} onChange={(v) => upd({ tools: v })} rows={4} placeholder={'Git\nDocker\nAWS'} />
          </div>
          <div className="wct-form-two">
            <LinesBox label={<>Highlights <em>(optional, one per line)</em></>} value={form.highlights} onChange={(v) => upd({ highlights: v })} rows={3} placeholder={'6 real projects\nPlacement support till you are placed'} />
            <LinesBox label={<>Career roles <em>(optional, one per line)</em></>} value={form.careerRoles} onChange={(v) => upd({ careerRoles: v })} rows={3} placeholder={'Java Developer\nFull Stack Developer'} />
          </div>
          <label><span>Course page link</span><input value={form.pageUrl} maxLength={300} onChange={(e) => upd({ pageUrl: e.target.value })} placeholder="/courses/java-full-stack" /></label>
          <BrochureField courseKey={form.key} value={form.brochureUrl} onChange={(v) => upd({ brochureUrl: v })} onError={onError} />
          <label className={`wct-check ${form.active ? '' : 'dim'}`}>
            <input type="checkbox" checked={form.published} onChange={(e) => upd({ published: e.target.checked })} />
            Published: show this course on the website{form.active ? '' : ' (switched off in Website Batches, so it stays hidden)'}
          </label>
          {!form.published && missing.length > 0 && (
            <div className="wct-muted">Before it can be published, fill in: <b>{missing.join(', ')}</b>.</div>
          )}
        </>
      )}

      {tab === 'fees' && (
        <>
          <div className="wct-form-three">
            <label><span>Fee</span><input value={form.fee} maxLength={40} onChange={(e) => upd({ fee: e.target.value })} placeholder="₹35,000" /></label>
            <label><span>Old fee, shown struck through <em>(optional)</em></span><input value={form.oldFee} maxLength={40} onChange={(e) => upd({ oldFee: e.target.value })} placeholder="₹1,55,000" /></label>
            <label><span>Seats</span><input value={form.seatsText} maxLength={40} onChange={(e) => upd({ seatsText: e.target.value })} placeholder="Only 27 / Batch" /></label>
          </div>
          <div className={`wct-course-batch ${form.nextBatch ? '' : 'none'}`}>
            {form.nextBatch
              ? <>Next batch on the website: <b>{form.nextBatch.displayDate}</b> · {form.nextBatch.seatsLeft} seats left{form.nextBatch.mode ? ` · ${form.nextBatch.mode}` : ''}</>
              : <>No upcoming batch, so the website shows none.</>}
          </div>
          <div className="wct-muted">The batch date and seats left are set in <Link to="/website-batches">Website Batches</Link>.</div>
        </>
      )}

      {tab === 'modules' && (
        <>
          {form.modules.map((m, i) => (
            <div key={i} className="wct-rowbox">
              <div className="wct-form-two">
                <label><span>Module {i + 1}</span><input value={m.title} maxLength={100} onChange={(e) => listRow('modules', i, { title: e.target.value })} placeholder="Core Java" /></label>
                <label><span>Days <em>(optional)</em></span><input value={m.days} maxLength={30} onChange={(e) => listRow('modules', i, { days: e.target.value })} placeholder="Days 1–25" /></label>
              </div>
              <LinesBox label={<>Topics <em>(one per line)</em></>} value={m.topics} onChange={(v) => listRow('modules', i, { topics: v })} rows={3} />
              <RowTools k="modules" i={i} n={form.modules.length} />
            </div>
          ))}
          <button type="button" className="wct-btn ghost sm" onClick={() => upd({ modules: [...form.modules, { title: '', days: '', topics: [] }] })}><i className="fa-solid fa-plus" /> Add module</button>
        </>
      )}

      {tab === 'timeline' && (
        <>
          {form.timeline.map((t, i) => (
            <div key={i} className="wct-rowbox">
              <div className="wct-form-two">
                <label><span>Day</span><input value={t.day} maxLength={20} onChange={(e) => listRow('timeline', i, { day: e.target.value })} placeholder="Day 30" /></label>
                <label><span>Stage</span><input value={t.title} maxLength={80} onChange={(e) => listRow('timeline', i, { title: e.target.value })} placeholder="Resume & profile" /></label>
              </div>
              <LinesBox label={<>Points <em>(one per line)</em></>} value={t.points} onChange={(v) => listRow('timeline', i, { points: v })} rows={2} />
              <RowTools k="timeline" i={i} n={form.timeline.length} />
            </div>
          ))}
          <button type="button" className="wct-btn ghost sm" onClick={() => upd({ timeline: [...form.timeline, { day: '', title: '', points: [] }] })}><i className="fa-solid fa-plus" /> Add stage</button>
        </>
      )}

      {tab === 'projects' && (
        <>
          {form.projects.map((p, i) => (
            <div key={i} className="wct-rowbox">
              <label><span>Project {i + 1}</span><input value={p.title} maxLength={80} onChange={(e) => listRow('projects', i, { title: e.target.value })} placeholder="ShopKart" /></label>
              <label><span>Description</span><textarea rows={2} value={p.description} maxLength={400} onChange={(e) => listRow('projects', i, { description: e.target.value })} /></label>
              <LinesBox label={<>Tags <em>(one per line)</em></>} value={p.tags} onChange={(v) => listRow('projects', i, { tags: v })} rows={2} />
              <RowTools k="projects" i={i} n={form.projects.length} />
            </div>
          ))}
          <button type="button" className="wct-btn ghost sm" onClick={() => upd({ projects: [...form.projects, { title: '', description: '', tags: [] }] })}><i className="fa-solid fa-plus" /> Add project</button>
        </>
      )}

      {tab === 'faqs' && (
        <>
          {form.faqs.map((f, i) => (
            <div key={i} className="wct-rowbox">
              <label><span>Question {i + 1}</span><input value={f.q} maxLength={200} onChange={(e) => listRow('faqs', i, { q: e.target.value })} /></label>
              <label><span>Answer</span><textarea rows={3} value={f.a} maxLength={1500} onChange={(e) => listRow('faqs', i, { a: e.target.value })} /></label>
              <RowTools k="faqs" i={i} n={form.faqs.length} />
            </div>
          ))}
          <button type="button" className="wct-btn ghost sm" onClick={() => upd({ faqs: [...form.faqs, { q: '', a: '' }] })}><i className="fa-solid fa-plus" /> Add FAQ</button>
        </>
      )}

      {tab === 'seo' && (
        <>
          <div className="wct-seo-image">
            <span className="wct-brochure-label">Course image <em>(optional; shown on the course card and page)</em></span>
            <ImagePick kind="thumb" url={form.imageUrl || null} fallback="No image" onUploaded={(_id, url) => upd({ imageUrl: url })} onClear={() => upd({ imageUrl: '' })} onError={onError} />
            <label><span>Or paste an image link <em>(full https:// link)</em></span><input value={form.imageUrl} maxLength={500} onChange={(e) => upd({ imageUrl: e.target.value })} placeholder="https://…" /></label>
          </div>
          <label><span>SEO title <Counter n={form.seoTitle.length} target={60} /></span><input value={form.seoTitle} maxLength={80} onChange={(e) => upd({ seoTitle: e.target.value })} placeholder={`${form.title || form.name} Course in Hyderabad | CodeBegun`} /></label>
          <label><span>SEO description <Counter n={form.seoDescription.length} target={155} /></span><textarea rows={3} value={form.seoDescription} maxLength={200} onChange={(e) => upd({ seoDescription: e.target.value })} placeholder="What a Google searcher reads under the title." /></label>
          <div className="wct-serp" aria-label="How it may look on Google">
            <div className="wct-serp-url">www.codebegun.com{form.pageUrl || '/courses/…'}</div>
            <div className="wct-serp-title">{form.seoTitle || form.title || form.name}</div>
            <div className="wct-serp-desc">{form.seoDescription || form.tagline || 'Add an SEO description.'}</div>
          </div>
        </>
      )}

      <History items={form.history} />
      <div className="wct-form-actions">
        <button type="button" className="wct-btn ghost" onClick={onCancel} disabled={saving}>Cancel</button>
        <button type="button" className="wct-btn primary" onClick={onSave} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </div>
  );
};
