import React, { useCallback, useEffect, useState } from 'react';
import { projectApi, PROJECT_ROLES, ProjectPlan } from '../../api/projectApi';
import { Bar, Box, Empty, Head, Icon, Loading, Note, Page, Sheet, Tabs, Tone } from '../../components/studentUi';
import './lmsStudent.css';

const doneOf = (p: ProjectPlan) => (p.tasks || []).filter((t) => t.done).length;
const pctOf = (p: ProjectPlan) => (p.tasks?.length ? Math.round((doneOf(p) / p.tasks.length) * 100) : 0);
const LEVEL: Record<string, Tone> = { Beginner: 'ok', Intermediate: 'warn', Advanced: 'bad' };
const Stack: React.FC<{ items?: string[]; max?: number }> = ({ items, max = 6 }) => (items?.length ? <div className="su-chips">{items.slice(0, max).map((s) => <span key={s} className="su-chip">{s}</span>)}{items.length > max && <span className="su-chip">+{items.length - max}</span>}</div> : null);
const List: React.FC<{ items?: string[]; ordered?: boolean; none: string }> = ({ items, ordered, none }) => {
  const Tag = ordered ? 'ol' : 'ul';
  return items?.length ? <Tag className="pj-list">{items.map((x, i) => <li key={i}>{x}</li>)}</Tag> : <p className="su-soft">{none}</p>;
};

/** The LMS student's AI project builder: their projects first, then suggestions for a role. */
const ProjectBuilder: React.FC = () => {
  const [role, setRole] = useState('');
  const [ideas, setIdeas] = useState<any[]>([]);
  const [ideasFor, setIdeasFor] = useState('');
  const [mine, setMine] = useState<ProjectPlan[] | null>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<ProjectPlan | null>(null);
  const [tab, setTab] = useState('tasks');
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => projectApi.list().then(setMine).catch(() => { setMine([]); setErr('Could not load your projects. Refresh the page to try again.'); }), []);
  useEffect(() => { load(); }, [load]);

  const suggest = async () => {
    setBusy('ideas'); setErr('');
    try { const r = await projectApi.recommend(role || undefined); setIdeas(r.projects || []); setIdeasFor(r.role || role); if (!r.projects?.length) setErr('No suggestions came back. Try another role.'); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Could not get suggestions. Try again in a minute.'); }
    setBusy('');
  };
  const start = async (idea: any) => {
    setBusy(idea.title); setErr('');
    try { const p = await projectApi.create({ ...idea, targetRole: ideasFor || role }); await load(); setIdeas((l) => l.filter((x) => x !== idea)); setTab('tasks'); setOpen(p); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Could not add this project. Try again.'); }
    setBusy('');
  };
  const view = async (p: ProjectPlan) => { setTab('tasks'); setOpen(p); try { setOpen(await projectApi.get(p._id!)); } catch { /* the list copy is already shown */ } };
  const tick = async (i: number, done: boolean) => {
    if (!open?._id) return;
    const before = open;
    const next = { ...open, tasks: open.tasks.map((t, n) => (n === i ? { ...t, done } : t)) };
    const put = (p: ProjectPlan) => { setOpen(p); setMine((l) => (l || []).map((x) => (x._id === p._id ? p : x))); };
    put(next);
    try { put(await projectApi.toggleTask(open._id, i, done)); } catch { put(before); }
  };
  const remove = async () => {
    if (!open?._id || !window.confirm(`Delete "${open.title}" and its checklist?`)) return;
    try { await projectApi.remove(open._id); setOpen(null); load(); } catch { setErr('Could not delete it. Try again.'); }
  };

  return (
    <Page>
      <Head title="Project builder" sub="Build a project that fits the job you want. Each plan has its features, database, APIs and a checklist to work through." />
      <Box className="pj-ask">
        <label htmlFor="pj-role"><b>What job are you preparing for?</b><span>Pick a role, or leave it to match your profile.</span></label>
        <select id="pj-role" className="su-input" value={role} onChange={(e) => setRole(e.target.value)}><option value="">Match my profile</option>{PROJECT_ROLES.map((r) => <option key={r}>{r}</option>)}</select>
        <button type="button" className="su-btn" onClick={suggest} disabled={!!busy}>{busy === 'ideas' ? 'Finding projects' : 'Suggest projects'}</button>
      </Box>
      {err && <Note tone="bad">{err}</Note>}
      {busy === 'ideas' && <Loading rows={2} height={150} />}

      {ideas.length > 0 && (
        <section className="pj-sec">
          <h2>Suggested for {ideasFor || 'you'}</h2>
          <div className="su-grid">
            {ideas.map((r, i) => (
              <article key={i} className="su-box su-card">
                <div className="su-card-top"><div><h3>{r.title}</h3></div>{r.difficulty && <span className={`su-tag ${LEVEL[r.difficulty] || ''}`}>{r.difficulty}</span>}</div>
                <p>{r.description}</p><Stack items={r.techStack} />
                <div className="su-card-foot"><button type="button" className="su-btn small" disabled={!!busy} onClick={() => start(r)}>{busy === r.title ? 'Adding' : 'Start this project'}</button></div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="pj-sec">
        <h2>Your projects</h2>
        {!mine ? <Loading rows={1} height={170} /> : !mine.length ? <Empty icon="diagram-project" title="No projects yet"><p>Ask for suggestions above and start the one you like. Your checklist stays here.</p></Empty> : (
          <div className="su-grid">
            {mine.map((p) => (
              <button type="button" key={p._id} className="su-box su-card pj-card" onClick={() => view(p)}>
                <span className="su-card-top"><span className="pj-t">{p.title}</span>{pctOf(p) === 100 && <span className="su-tag ok">Finished</span>}</span>
                <Stack items={p.techStack} max={5} />
                <span className="pj-prog"><Bar pct={pctOf(p)} tone={pctOf(p) === 100 ? 'ok' : ''} label={`${pctOf(p)}% done`} /><span>{doneOf(p)} of {p.tasks?.length || 0} steps done</span></span>
              </button>
            ))}
          </div>
        )}
      </section>

      {open && (
        <Sheet wide title={open.title} sub={[open.targetRole, open.difficulty].filter(Boolean).join(', ')} onClose={() => setOpen(null)}
          footer={<><button type="button" className="su-btn danger first" onClick={remove}>Delete project</button><button type="button" className="su-btn quiet" onClick={() => setOpen(null)}>Close</button></>}>
          <Tabs label="Project plan" value={tab} onChange={setTab} items={[
            { key: 'tasks', label: 'Checklist', count: `${doneOf(open)}/${open.tasks?.length || 0}` }, { key: 'overview', label: 'Overview' }, { key: 'screens', label: 'Screens' },
            { key: 'schema', label: 'Database' }, { key: 'api', label: 'APIs' }, { key: 'deploy', label: 'Deploy' }, { key: 'readme', label: 'README' }]} />
          <div className="pj-body">
            {tab === 'tasks' && <>
              <Bar pct={pctOf(open)} tone="ok" label={`${pctOf(open)}% done`} />
              <ul className="pj-tasks">{(open.tasks || []).map((t, i) => <li key={i}><label className={t.done ? 'done' : ''}><input type="checkbox" checked={t.done} onChange={(e) => tick(i, e.target.checked)} /><span>{t.title}</span></label></li>)}</ul>
            </>}
            {tab === 'overview' && <><p>{open.description}</p><Stack items={open.techStack} max={30} /><h3>Features</h3><List items={open.features} none="No features listed." /></>}
            {tab === 'screens' && <List items={open.frontendScreens} none="No screens listed." />}
            {tab === 'schema' && (open.dbSchema ? <pre>{open.dbSchema}</pre> : <p className="su-soft">No database design for this project.</p>)}
            {tab === 'api' && (open.apiList?.length ? <pre>{open.apiList.join('\n')}</pre> : <p className="su-soft">No APIs listed.</p>)}
            {tab === 'deploy' && <List ordered items={open.deploymentSteps} none="No deploy steps listed." />}
            {tab === 'readme' && (open.readme ? <><button type="button" className="su-btn small quiet" onClick={() => { navigator.clipboard?.writeText(open.readme || '').then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}><Icon name={copied ? 'check' : 'copy'} /> {copied ? 'Copied' : 'Copy README'}</button><pre>{open.readme}</pre></> : <p className="su-soft">No README for this project.</p>)}
          </div>
        </Sheet>
      )}
    </Page>
  );
};

export default ProjectBuilder;
