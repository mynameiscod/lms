import React, { useCallback, useEffect, useState } from 'react';
import { resourceApi, Resource, fmtSize } from '../../api/resourceApi';
import { Empty, Field, Head, Icon, Loading, Note, Page, Sheet, Tabs, Tone } from '../../components/studentUi';
import '../LmsStudent/lmsStudent.css';

const ICON: Record<string, string> = { project: 'diagram-project', document: 'file-lines', template: 'shapes', dataset: 'table' };
const cap = (s = '') => s.charAt(0).toUpperCase() + s.slice(1);

/** Projects, documents, templates and datasets the institute shares. Some download straight away; others need an approval. */
const ResourceLibrary: React.FC = () => {
  const [items, setItems] = useState<Resource[] | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [ask, setAsk] = useState<Resource | null>(null);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ tone: Tone; text: string } | null>(null);

  const load = useCallback(async () => {
    try { const d = await resourceApi.list(); setItems(d.resources); setActive(d.activeProjectId); }
    catch { setItems([]); setMsg({ tone: 'bad', text: 'Could not load the library. Refresh the page to try again.' }); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const request = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ask) return;
    setBusy(ask._id);
    try { await resourceApi.requestAccess(ask._id, note); setMsg({ tone: 'ok', text: `Request sent for ${ask.title}. The files open here once it is approved.` }); setAsk(null); await load(); }
    catch (x: any) { setAsk(null); setMsg({ tone: 'bad', text: x?.response?.data?.message || 'Could not send the request. Try again.' }); }
    setBusy('');
  };
  const download = async (r: Resource, id: string, name: string) => {
    setBusy(r._id + id); setMsg(null);
    try { await resourceApi.download(r._id, id, name); } catch (x: any) { setMsg({ tone: 'bad', text: x.message || 'The download did not start. Try again.' }); }
    setBusy('');
  };

  const types = Array.from(new Set((items || []).map((r) => r.resourceType)));
  const shown = (items || []).filter((r) => (!type || r.resourceType === type) && (!q || [r.title, ...(r.tags || []), ...(r.techStack || [])].join(' ').toLowerCase().includes(q.toLowerCase())));

  return (
    <Page>
      <Head title="Project library" sub="Starter projects, templates and documents shared by your mentors." />
      {msg && <Note tone={msg.tone}>{msg.text}</Note>}
      {!items ? <Loading rows={2} height={200} /> : !items.length ? <Empty icon="folder-open" title="Nothing shared yet"><p>Projects and documents appear here when your mentors share them.</p></Empty> : <>
        <div className="su-filter">
          <input className="su-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or technology" aria-label="Search the library" />
          {types.length > 1 && <Tabs label="Type" value={type} onChange={setType} items={[{ key: '', label: 'All' }, ...types.map((t) => ({ key: t, label: `${cap(t)}s` }))]} />}
        </div>
        {!shown.length ? <Empty icon="magnifying-glass" title="Nothing matches"><p>Try another word or type.</p></Empty> : (
          <div className="su-grid">
            {shown.map((r) => {
              const ready = r.access === 'open' || r.access === 'approved';
              const taken = !!active && active !== r._id;
              return (
                <article key={r._id} className="su-box su-card">
                  <div className="su-card-top"><span className="su-ic"><Icon name={ICON[r.resourceType] || 'folder'} /></span>
                    <div><h3>{r.title}</h3><span className="su-soft su-small">{[cap(r.resourceType), cap(r.difficulty), r.targetRole].filter(Boolean).join(', ')}</span></div></div>
                  {r.description && <p className="rl-desc">{r.description}</p>}
                  {!!r.techStack?.length && <div className="su-chips">{r.techStack.slice(0, 6).map((t) => <span key={t} className="su-chip">{t}</span>)}</div>}
                  <div className="su-card-foot">
                    {ready ? (r.files.length ? r.files.map((f) => (
                      <button key={f.fileId} type="button" className="rl-file" disabled={!!busy} onClick={() => download(r, f.fileId, f.fileName)}><Icon name="download" /><span>{busy === r._id + f.fileId ? 'Downloading' : f.fileName}</span><small>{fmtSize(f.sizeBytes)}</small></button>
                    )) : <span className="su-soft">No files added yet.</span>)
                      : r.access === 'requested' ? <span className="su-tag warn">Waiting for approval</span>
                        : taken ? <span className="su-soft su-small"><Icon name="lock" /> You can work on one project at a time.</span>
                          : <>{r.access === 'rejected' && <span className="su-tag bad">Not approved</span>}<button type="button" className="su-btn small" disabled={!!busy} onClick={() => { setNote(''); setAsk(r); }}>{r.access === 'rejected' ? 'Ask again' : 'Ask for access'}</button></>}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </>}
      {ask && (
        <Sheet title="Ask for access" sub={ask.title} onClose={() => setAsk(null)} footer={<><button type="button" className="su-btn quiet" onClick={() => setAsk(null)}>Cancel</button><button form="rl-ask" className="su-btn" disabled={!!busy}>{busy ? 'Sending' : 'Send request'}</button></>}>
          <form id="rl-ask" onSubmit={request}><Field label="Why you want it" hint="You can leave this empty."><textarea className="su-input" autoFocus value={note} onChange={(e) => setNote(e.target.value)} /></Field></form>
        </Sheet>
      )}
    </Page>
  );
};

export default ResourceLibrary;
