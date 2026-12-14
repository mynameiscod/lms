import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { projectStudioApi, MyProjectData, PTask, TaskState, CatalogItem, PROOF_LABEL, errMsg } from '../../api/projectStudioApi';
import { Markdown } from '../ProblemBank/shared';
import { Bar, Box, Empty, Head, Icon, Loading, Note, Page, Sheet, Strip, Tone } from '../../components/studentUi';
import '../ProblemBank/ProblemBank.css';
import './MyProject.css';

/**
 * A student's project: pick one released project (once), add the GitHub repository, then work
 * through the tasks: read the brief, build in your own repo, submit proof, answer the interview
 * questions.
 */

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'task';
const STATUS: Record<string, { text: string; tone: Tone }> = {
  submitted: { text: 'Waiting for review', tone: 'info' }, changes: { text: 'Changes asked for', tone: 'bad' }, done: { text: 'Done', tone: 'ok' },
};
const n = (k: number, word: string) => `${k} ${word}${k === 1 ? '' : 's'}`;

/* Picking a project */
const Catalog: React.FC<{ items: CatalogItem[]; onPicked: () => void }> = ({ items, onPicked }) => {
  const [open, setOpen] = useState<CatalogItem | null>(null);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const close = () => { if (!busy) { setOpen(null); setSure(false); setErr(''); } };
  const pick = async () => {
    if (!open) return;
    setBusy(true); setErr('');
    try { await projectStudioApi.pick(open._id); onPicked(); }
    catch (e) { setErr(errMsg(e, 'Could not pick this project. Try again.')); }
    setBusy(false);
  };
  if (!items.length) return <Empty icon="diagram-project" title="No project yet"><p>Your mentors have not released a project to your batch yet. It shows here when they do.</p></Empty>;
  return (
    <>
      <Note tone="warn" icon="circle-info">Choose with care. Once you pick a project, only your mentor can change it.</Note>
      <div className="su-grid">
        {items.map((c) => (
          <section key={c._id} className="su-box su-card">
            <h3>{c.title}</h3>
            <p className="su-soft">{[c.domain, c.level && c.level[0].toUpperCase() + c.level.slice(1)].filter(Boolean).join(', ')}. {n(c.sprintCount, 'sprint')}, {n(c.dayCount, 'day')}, {n(c.taskCount, 'task')}.</p>
            <div className="su-chips">{c.techStack.map((s) => <span key={s} className="su-chip">{s}</span>)}</div>
            <div className="su-card-foot"><button type="button" className="su-btn small" onClick={() => setOpen(c)}>See the plan</button></div>
          </section>
        ))}
      </div>
      {open && (
        <Sheet wide={!sure} title={sure ? `Build ${open.title}?` : open.title} sub={sure ? undefined : `${n(open.sprintCount, 'sprint')}, ${n(open.dayCount, 'day')}, ${n(open.taskCount, 'task')}`} onClose={close}
          footer={sure ? <><button type="button" className="su-btn quiet" disabled={busy} onClick={() => setSure(false)}>Back</button><button type="button" className="su-btn" disabled={busy} onClick={pick}>{busy ? 'Picking…' : 'Yes, this is my project'}</button></>
            : <><button type="button" className="su-btn quiet" onClick={close}>Close</button><button type="button" className="su-btn" onClick={() => setSure(true)}>Pick this project</button></>}>
          {err && <Note tone="bad">{err}</Note>}
          {sure ? <p>This becomes your project for the whole course. You cannot switch to another one later. Only your mentor can change it.</p> : <>
            <Markdown text={open.summary} empty="No summary yet." />
            <h3 className="mp-h">The sprints</h3>
            <ol className="mp-plan">{open.sprints.map((s, i) => <li key={i}><b>{s.title}</b> <span className="su-soft">{n(s.days, 'day')}</span>{s.goal && <p>{s.goal}</p>}</li>)}</ol>
          </>}
        </Sheet>
      )}
    </>
  );
};

/* Repository */
const Repo: React.FC<{ repoUrl?: string; title: string; onSaved: (u: string) => void }> = ({ repoUrl, title, onSaved }) => {
  const [editing, setEditing] = useState(!repoUrl);
  const [url, setUrl] = useState(repoUrl || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { const r = await projectStudioApi.setRepo(url); onSaved(r.repoUrl); setEditing(false); }
    catch (x) { setErr(errMsg(x, 'Could not save the repository. Try again.')); }
    setBusy(false);
  };
  if (!editing && repoUrl) return (
    <Box className="mp-repo">
      <i className="fa-brands fa-github" aria-hidden />
      <span><small>Your repository</small><a href={repoUrl} target="_blank" rel="noreferrer">{repoUrl.replace('https://github.com/', '')}</a></span>
      <button type="button" className="su-btn small quiet" onClick={() => setEditing(true)}>Change</button>
    </Box>
  );
  return (
    <Box title={repoUrl ? 'Change your repository' : 'First, create your GitHub repository'}>
      {!repoUrl && <ol className="mp-steps">
        <li>Open <a href="https://github.com/new" target="_blank" rel="noreferrer">github.com/new</a> and name it, for example <code>{slug(title)}</code>. Keep it Public, because it goes on your resume, and tick “Add a README”.</li>
        <li>Clone it to your laptop and open it in VS Code.</li>
        <li>Paste the repository link here. You submit every task from this repository.</li>
      </ol>}
      <form className="mp-repo-form" onSubmit={save}>
        <input className="su-input" aria-label="Repository link" value={url} placeholder="https://github.com/your-name/project-name" onChange={(e) => setUrl(e.target.value)} />
        <button type="submit" className="su-btn" disabled={busy || !url.trim()}>{busy ? 'Saving…' : 'Save'}</button>
        {repoUrl && <button type="button" className="su-btn quiet" onClick={() => { setUrl(repoUrl); setEditing(false); setErr(''); }}>Cancel</button>}
      </form>
      {err && <div style={{ marginTop: 12 }}><Note tone="bad">{err}</Note></div>}
    </Box>
  );
};

/* One task */
const TaskSheet: React.FC<{ task: PTask; where: string; state?: TaskState; repoUrl?: string; onClose: () => void; onChanged: () => void }> = ({ task, where, state, repoUrl, onClose, onChanged }) => {
  const [proofUrl, setProofUrl] = useState(state?.proofUrl || '');
  const [note, setNote] = useState(state?.note || '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: Tone; text: string } | null>(null);
  const [shown, setShown] = useState<Set<number>>(new Set());
  const [checks, setChecks] = useState(state?.selfCheck || []);
  const branch = `feature/${slug(task.title)}`;
  const needsRepo = (task.proofType === 'commit' || task.proofType === 'pr') && !repoUrl;
  const close = useCallback(() => { if (!busy) onClose(); }, [busy, onClose]);

  const submit = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await projectStudioApi.submit(String(task._id), { proofUrl, note });
      setMsg({ tone: 'ok', text: r.status === 'done' ? 'Task done. Answer the interview questions next.' : 'Submitted. Your mentor will review it.' });
      onChanged();
    } catch (e) { setMsg({ tone: 'bad', text: errMsg(e, 'Could not submit. Try again.') }); }
    setBusy(false);
  };
  const mark = async (i: number, knew: boolean) => {
    try { const r = await projectStudioApi.selfCheck(String(task._id), i, knew); setChecks(r.selfCheck); } catch (e) { setMsg({ tone: 'bad', text: errMsg(e) }); }
  };

  return (
    <Sheet wide title={task.title} sub={where} onClose={close}>
      <div className="mp-task">
        {state && <Note tone={STATUS[state.status]?.tone}><b>{STATUS[state.status]?.text}.</b> {state.reviewNote}</Note>}
        {task.story && <p className="mp-story">{task.story}</p>}
        {task.brief && <Markdown text={task.brief} empty="" />}
        {task.acceptance.length > 0 && <section><h3 className="mp-h">It is done when</h3><ul className="mp-done">{task.acceptance.map((a, i) => <li key={i}><Icon name="check" /><span>{a}</span></li>)}</ul></section>}
        <section><h3 className="mp-h">Git commands for this task</h3>
          <pre>{`git checkout main && git pull
git checkout -b ${branch}
# build the task, then
git add .
git commit -m "${task.title.replace(/"/g, "'")}"
git push -u origin ${branch}
# open a pull request on GitHub and merge it into main`}</pre></section>

        {state?.status !== 'done' && <section className="mp-submit"><h3 className="mp-h">Submit your work</h3>
          {needsRepo ? <Note tone="warn">Add your GitHub repository at the top of the project page first.</Note> : <>
            {task.proofType !== 'text' && <label className="su-field"><span>{PROOF_LABEL[task.proofType]}</span><input className="su-input" value={proofUrl} onChange={(e) => setProofUrl(e.target.value)}
              placeholder={task.proofType === 'commit' ? `${repoUrl}/commit/…` : task.proofType === 'pr' ? `${repoUrl}/pull/…` : 'https://…'} /></label>}
            <label className="su-field"><span>{task.proofType === 'text' ? 'What you built and how it works' : 'Note for your mentor (optional)'}</span><textarea className="su-input" style={{ minHeight: task.proofType === 'text' ? 150 : 80 }} value={note} onChange={(e) => setNote(e.target.value)} />
              {task.proofType === 'text' && <small>At least 20 characters.</small>}</label>
            <button type="button" className="su-btn" disabled={busy} onClick={submit}>{busy ? 'Submitting…' : state ? 'Submit again' : 'Submit'}</button>
          </>}
        </section>}
        {msg && <Note tone={msg.tone}>{msg.text}</Note>}

        <section><h3 className="mp-h">Interview questions</h3>
          {(task.questionCount || 0) === 0 ? <p className="su-soft">This task has none.</p>
            : task.questions.length === 0 ? <p className="su-soft"><Icon name="lock" /> {n(task.questionCount || 0, 'question')} open when you submit this task.</p>
              : <ol className="mp-qa">{task.questions.map((q, i) => {
                const c = checks.find((x) => x.i === i);
                return (
                  <li key={i}><b>{q.q}</b>
                    {!shown.has(i) ? <button type="button" className="su-link" onClick={() => setShown(new Set([...shown, i]))}>Answer it out loud, then show the model answer</button> : <>
                      <p>{q.a || 'No model answer given.'}</p>
                      <div className="su-chips" role="group" aria-label="How did you do?">
                        <button type="button" className={`su-btn small ${c?.knew === true ? '' : 'quiet'}`} aria-pressed={c?.knew === true} onClick={() => mark(i, true)}>I knew it</button>
                        <button type="button" className={`su-btn small ${c?.knew === false ? '' : 'quiet'}`} aria-pressed={c?.knew === false} onClick={() => mark(i, false)}>I need practice</button>
                      </div></>}
                  </li>
                );
              })}</ol>}
        </section>
      </div>
    </Sheet>
  );
};

/* Page */
const MyProject: React.FC = () => {
  const [data, setData] = useState<MyProjectData | null>(null);
  const [err, setErr] = useState('');
  const [openTask, setOpenTask] = useState<string | null>(null);
  const load = useCallback(() => { projectStudioApi.me().then(setData).catch((e) => setErr(errMsg(e, 'Could not load your project. Refresh the page to try again.'))); }, []);
  useEffect(() => { load(); }, [load]);
  const closeTask = useCallback(() => setOpenTask(null), []);

  const e = data?.enrollment;
  const t = data?.template;
  const states = useMemo(() => new Map((e?.tasks || []).map((s) => [s.taskId, s])), [e]);
  const flat = useMemo(() => {
    const out: { task: PTask; where: string }[] = [];
    for (const s of t?.sprints || []) for (const d of s.days) for (const k of d.tasks) out.push({ task: k, where: `${s.title}, ${d.title}` });
    return out;
  }, [t]);
  const statusOf = (k: PTask) => states.get(String(k._id))?.status;
  const next = flat.find((x) => !statusOf(x.task) || statusOf(x.task) === 'changes') || flat.find((x) => statusOf(x.task) !== 'done');
  const doneCount = flat.filter((x) => statusOf(x.task) === 'done').length;
  const current = flat.find((x) => String(x.task._id) === openTask);

  if (err) return <Page><Head title="My project" /><Note tone="bad">{err}</Note></Page>;
  if (!data) return <Page><Head title="My project" /><Loading rows={3} height={140} /></Page>;
  if (!e || !t) return <Page><Head title="My project" sub="Pick one project and build it from start to finish. It goes on your resume." /><Catalog items={data.catalog || []} onPicked={load} /></Page>;

  const nextState = next && statusOf(next.task);
  const repo = <Repo key={e.repoUrl || ''} repoUrl={e.repoUrl} title={t.title} onSaved={(u) => setData({ ...data, enrollment: { ...e, repoUrl: u } })} />;

  return (
    <Page>
      <Head title={t.title} sub={t.reviewMode !== 'auto' ? 'Build it one task at a time. A mentor checks each task.' : 'Build it one task at a time.'} />
      {!e.repoUrl && repo}

      <div className="mp-cols">
        <div className="mp-main">
          <section className="su-box mp-now">
            <span className={`su-ic ${!next ? 'ok' : nextState === 'changes' ? 'bad' : 'teal'}`}><Icon name={!next ? 'flag-checkered' : nextState === 'changes' ? 'pen' : nextState === 'submitted' ? 'clock' : 'play'} /></span>
            <div className="su-row-main">
              <span className="mp-kick">{next ? nextState === 'changes' ? 'Changes asked for' : nextState === 'submitted' ? 'Waiting for review' : doneCount ? 'Next task' : 'Start here' : 'Project finished'}</span>
              <h2>{next ? next.task.title : 'You finished every task'}</h2>
              <p>{next ? next.task.story || next.where : 'Add the project to your resume and practise the interview questions below.'}</p>
            </div>
            {next && <button type="button" className="su-btn" onClick={() => setOpenTask(String(next.task._id))}>Open the task <Icon name="arrow-right" /></button>}
          </section>
          {t.sprints.map((s) => {
            const tasks = s.days.flatMap((d) => d.tasks);
            const done = tasks.filter((k) => statusOf(k) === 'done').length;
            return (
              <Box key={s._id} title={s.title} side={<span>{done} of {tasks.length}</span>}>
                {s.goal && <p className="su-soft mp-goal">{s.goal}</p>}
                <Strip label={`${done} of ${tasks.length} tasks done`} steps={tasks.map((k) => statusOf(k) === 'done' ? 'done' : statusOf(k) ? 'part' : k === next?.task ? 'now' : '')} />
                {s.days.map((d) => (
                  <div key={d._id} className="mp-day">
                    <h3>{d.title}</h3>
                    <ul className="su-rows">
                      {d.tasks.map((k) => {
                        const st = statusOf(k);
                        return (
                          <li key={k._id}><button type="button" className="su-row" onClick={() => setOpenTask(String(k._id))}>
                            <span className={`mp-dot ${st || ''}`}>{st && <Icon name={st === 'done' ? 'check' : st === 'changes' ? 'exclamation' : 'clock'} />}</span>
                            <span className="su-row-main"><span className="su-row-t">{k.title}</span>{k.story && <span className="su-row-s">{k.story}</span>}</span>
                            {st ? <span className={`su-tag ${STATUS[st]?.tone}`}>{STATUS[st]?.text}</span> : k === next?.task ? <span className="su-tag info">Next</span> : null}
                          </button></li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </Box>
            );
          })}
        </div>
        <aside className="su-col">
          <Box title="Progress" className="mp-prog">
            <div><b>{e.completionPct}%</b><span>{doneCount} of {flat.length} tasks done</span></div>
            <Bar pct={e.completionPct} tone={e.completionPct >= 100 ? 'ok' : ''} label={`${e.completionPct}% complete`} />
          </Box>
          {e.repoUrl && repo}
          <Box title="About this project">
            <div className="su-chips">{t.techStack.map((s) => <span key={s} className="su-chip">{s}</span>)}</div>
            {t.summary && <div className="mp-about"><Markdown text={t.summary} empty="" /></div>}
          </Box>
        </aside>
      </div>
      {current && <TaskSheet key={String(current.task._id)} task={current.task} where={current.where} state={states.get(String(current.task._id))} repoUrl={e.repoUrl} onClose={closeTask} onChanged={load} />}
    </Page>
  );
};

export default MyProject;
