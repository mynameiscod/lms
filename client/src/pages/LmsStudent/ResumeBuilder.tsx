import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { resumeApi, emptySections, ResumeData, ResumeSections, ResumeTemplate, ResumeDesign, ResumeTailorResult } from '../../api/resumeApi';
import { ResumeDocument, TEMPLATES, FONT_OPTIONS, ACCENT_PRESETS } from '../ResumeBuilder/templates';
import { RichTextEditor } from '../ResumeBuilder/RichText';
import { Bar, Box, Field, Head, Icon, Loading, Note, Page, Sheet, Tabs, Tone } from '../../components/studentUi';
import '../ResumeBuilder/ResumeBuilder.css'; // the resume document itself, its editor and the print rules
import './resumeBuilder.css';

/** The LMS student's resume page. Same data, templates and AI calls as pages/ResumeBuilder, which CareerPilot uses. */

const PARTS: { key: string; label: string; max: number }[] = [
  { key: 'contact', label: 'Contact', max: 10 }, { key: 'summary', label: 'Summary', max: 15 }, { key: 'experience', label: 'Experience', max: 20 },
  { key: 'education', label: 'Education', max: 15 }, { key: 'skills', label: 'Skills', max: 20 }, { key: 'projects', label: 'Projects', max: 10 }, { key: 'ats', label: 'Easy for software to read', max: 10 },
];
const toneOf = (n: number): Tone => (n >= 75 ? 'ok' : n >= 50 ? 'warn' : 'bad');
const verdict = (n: number) => (n >= 80 ? 'Excellent' : n >= 65 ? 'Good, with room to improve' : n >= 50 ? 'A fair start' : 'Needs work');
const blank = {
  experience: () => ({ company: '', role: '', from: '', to: '', current: false, bullets: [''] }),
  education: () => ({ degree: '', college: '', university: '', year: '', cgpa: '' }),
  projects: () => ({ name: '', tech: [] as string[], description: '', link: '' }),
  certifications: () => ({ name: '', issuer: '', year: '' }),
};
type ListKey = keyof typeof blank;

const jump = (key: string) => setTimeout(() => {
  const el = document.getElementById(`lr-${key}`);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  el.classList.add('lr-flash');
  setTimeout(() => el.classList.remove('lr-flash'), 1600);
}, 80);
const partOf = (section: string) => {
  const k = (section || '').toLowerCase();
  return ['contact', 'summary', 'experience', 'education', 'skill', 'project', 'cert'].find((p) => k.includes(p)) || 'contact';
};
const ID: Record<string, string> = { skill: 'skills', project: 'projects', cert: 'certifications' };

/* The page at its real width, scaled to fit the column. */
const Paper: React.FC<{ sections: ResumeSections; template: ResumeTemplate; design: ResumeDesign }> = ({ sections, template, design }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0.5);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const size = () => setFit(Math.min(1.35, el.clientWidth / 720) || 0.5);
    size();
    const ro = new ResizeObserver(size);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return <div className="lr-paper" ref={ref}><div className="resume-print-area" style={{ zoom: fit, width: 720 } as React.CSSProperties}><ResumeDocument sections={sections} template={template} design={design} /></div></div>;
};

const Upload: React.FC<{ onDone: (d: ResumeData) => void; onClose: () => void }> = ({ onDone, onClose }) => {
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async (file?: File) => {
    if (!file || busy) return;
    if (!['pdf', 'doc', 'docx'].includes(file.name.split('.').pop()?.toLowerCase() || '')) { setErr('Choose a PDF or Word file.'); return; }
    setBusy(true); setErr('');
    try { const r = await resumeApi.upload(file); onDone(r.data.data); }
    catch (e: any) { setErr(e.response?.data?.message || 'Could not read that file. Try again, or try another file.'); setBusy(false); }
  };
  return (
    <Sheet title="Start from a resume you have" sub="We read it and fill in the sections for you. What is on this page now will be replaced." onClose={() => { if (!busy) onClose(); }}>
      <label className={`lr-drop ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files[0]); }}>
        <input type="file" accept=".pdf,.doc,.docx" disabled={busy} onChange={(e) => send(e.target.files?.[0])} />
        <Icon name={busy ? 'hourglass-half' : 'file-arrow-up'} />
        <b>{busy ? 'Reading your resume…' : 'Choose a file, or drop it here'}</b>
        <span>{busy ? 'This can take up to a minute.' : 'PDF or Word, up to 10 MB'}</span>
      </label>
      {err && <Note tone="bad">{err}</Note>}
    </Sheet>
  );
};

const Form: React.FC<{ s: ResumeSections; set: (s: ResumeSections) => void }> = ({ s, set }) => {
  const up = (patch: Partial<ResumeSections>) => set({ ...s, ...patch });
  const add = (k: ListKey) => up({ [k]: [...s[k], blank[k]()] } as any);
  const edit = (k: ListKey, i: number, patch: any) => up({ [k]: (s[k] as any[]).map((x, j) => (j === i ? { ...x, ...patch } : x)) } as any);
  const drop = (k: ListKey, i: number, name: string) => {
    if (JSON.stringify(s[k][i]) !== JSON.stringify(blank[k]()) && !window.confirm(`Remove ${name || 'this entry'} from your resume?`)) return;
    up({ [k]: (s[k] as any[]).filter((_, j) => j !== i) } as any);
  };
  const [group, setGroup] = useState('');
  const [skill, setSkill] = useState<Record<number, string>>({});
  // What is being typed in "Technologies", kept raw so "React, " keeps its comma and space until the box loses focus.
  const [tech, setTech] = useState<Record<number, string>>({});
  const addGroup = () => { if (group.trim()) { up({ skills: [...s.skills, { category: group.trim(), items: [] }] }); setGroup(''); } };
  const setItems = (i: number, items: string[]) => up({ skills: s.skills.map((g, j) => (j === i ? { ...g, items } : g)) });
  const addSkill = (i: number) => {
    const more = (skill[i] || '').split(',').map((x) => x.trim()).filter((x) => x && !s.skills[i].items.includes(x));
    if (more.length) setItems(i, [...s.skills[i].items, ...more]);
    setSkill((p) => ({ ...p, [i]: '' }));
  };
  const enter = (fn: () => void) => (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); fn(); } };
  const contact = (key: string, label: string, placeholder: string, type = 'text') => (
    <Field label={label}><input className="su-input" type={type} value={(s.contact as any)[key] || ''} placeholder={placeholder} onChange={(e) => up({ contact: { ...s.contact, [key]: e.target.value } })} /></Field>
  );
  const text = (k: ListKey, i: number, key: string, label: string, placeholder: string, extra: any = {}) => (
    <Field label={label}><input className="su-input" value={(s[k][i] as any)[key] || ''} placeholder={placeholder} onChange={(e) => edit(k, i, { [key]: e.target.value })} {...extra} /></Field>
  );
  const addBtn = (k: ListKey, label: string) => <button type="button" className="su-btn small quiet" onClick={() => add(k)}><Icon name="plus" /> {label}</button>;
  const entry = (k: ListKey, i: number, name: string, what: string, children: React.ReactNode) => (
    <div key={i} className="lr-entry"><header><h3>{name || `${what} ${i + 1}`}</h3><button type="button" className="su-link lr-del" onClick={() => drop(k, i, name)}><Icon name="trash-can" /> Remove</button></header><div className="su-form">{children}</div></div>
  );
  const none = (k: ListKey, line: string) => !s[k].length && <p className="su-soft">{line}</p>;

  return (
    <div className="lr-form">
      <div id="lr-contact"><Box title="Contact"><div className="su-form">
        {contact('name', 'Full name', 'Ananya Rao')}{contact('title', 'Job title you want', 'Java full stack developer')}
        {contact('email', 'Email', 'ananya@example.com', 'email')}{contact('phone', 'Phone', '+91 98765 43210', 'tel')}
        {contact('location', 'City', 'Hyderabad')}{contact('linkedin', 'LinkedIn', 'linkedin.com/in/your-name')}
        {contact('github', 'GitHub', 'github.com/your-name')}{contact('portfolio', 'Website', 'yoursite.dev')}
      </div></Box></div>

      <div id="lr-summary"><Box title="Summary" side={<span>{s.summary.length} of 500</span>}>
        <Field label="Two or three lines about you" hint="Say the role you want, your strongest skills and one thing you have built."><textarea className="su-input" maxLength={500} value={s.summary} onChange={(e) => up({ summary: e.target.value })} /></Field>
      </Box></div>

      <div id="lr-skills"><Box title="Skills">
        <p className="su-soft lr-lead">Put skills in groups such as Languages, Frameworks and Tools.</p>
        {s.skills.map((g, i) => (
          <div key={i} className="lr-entry"><header><h3>{g.category}</h3><button type="button" className="su-link lr-del" onClick={() => { if (!g.items.length || window.confirm(`Remove ${g.category} and its skills?`)) up({ skills: s.skills.filter((_, j) => j !== i) }); }}><Icon name="trash-can" /> Remove</button></header>
            {g.items.length > 0 && <div className="su-chips lr-skills">{g.items.map((x, k) => <span key={x + k} className="su-chip">{x}<button type="button" aria-label={`Remove ${x}`} onClick={() => setItems(i, g.items.filter((_, j) => j !== k))}><Icon name="xmark" /></button></span>)}</div>}
            <div className="lr-add"><input className="su-input" aria-label={`Add a skill to ${g.category}`} value={skill[i] || ''} placeholder="Type a skill, or several with commas" onChange={(e) => setSkill((p) => ({ ...p, [i]: e.target.value }))} onKeyDown={enter(() => addSkill(i))} /><button type="button" className="su-btn quiet" onClick={() => addSkill(i)}>Add</button></div>
          </div>
        ))}
        <div className="lr-add lr-newgroup"><input className="su-input" aria-label="New group" value={group} placeholder="New group, for example Languages" onChange={(e) => setGroup(e.target.value)} onKeyDown={enter(addGroup)} /><button type="button" className="su-btn quiet" disabled={!group.trim()} onClick={addGroup}>Add group</button></div>
      </Box></div>

      <div id="lr-projects"><Box title="Projects" side={addBtn('projects', 'Add project')}>
        {none('projects', 'Add the projects you built, your own and the ones from class. For a fresher these matter most.')}
        {s.projects.map((p, i) => entry('projects', i, p.name, 'Project', <>
          {text('projects', i, 'name', 'Name', 'Library management system')}{text('projects', i, 'link', 'Link', 'github.com/your-name/project')}
          <Field wide label="Technologies" hint="Separate them with commas."><input className="su-input" value={tech[i] ?? p.tech.join(', ')} placeholder="Java, Spring Boot, MySQL" onChange={(e) => setTech((d) => ({ ...d, [i]: e.target.value }))} onBlur={() => { if (tech[i] === undefined) return; edit('projects', i, { tech: tech[i].split(',').map((t) => t.trim()).filter(Boolean) }); setTech((d) => { const n = { ...d }; delete n[i]; return n; }); }} /></Field>
          <div className="su-field wide"><span>What it does and what you did</span><RichTextEditor value={p.description} onChange={(html) => edit('projects', i, { description: html })} rows={4} placeholder="Built the booking module. Cut page load from 4 seconds to 1 by adding pagination." /></div>
        </>))}
      </Box></div>

      <div id="lr-experience"><Box title="Work experience" side={addBtn('experience', 'Add experience')}>
        {none('experience', 'Internships and part-time work count. If you have none, leave this empty.')}
        {s.experience.map((x, i) => entry('experience', i, [x.role, x.company].filter(Boolean).join(', '), 'Experience', <>
          {text('experience', i, 'role', 'Job title', 'Software intern')}{text('experience', i, 'company', 'Company', 'Acme Technologies')}
          {text('experience', i, 'from', 'From', 'Jan 2026')}{text('experience', i, 'to', 'To', 'Jun 2026', x.current ? { value: 'Present', disabled: true } : {})}
          <label className="lr-check wide"><input type="checkbox" checked={x.current} onChange={(e) => edit('experience', i, { current: e.target.checked, to: '' })} /> I work here now</label>
          <div className="su-field wide"><span>What you did</span>
            {x.bullets.map((b, k) => <div key={k} className="lr-point"><input className="su-input" aria-label={`Point ${k + 1}`} value={b} placeholder="Wrote 30 API tests that caught 12 bugs before release" onChange={(e) => edit('experience', i, { bullets: x.bullets.map((y, j) => (j === k ? e.target.value : y)) })} /><button type="button" className="su-x" aria-label={`Remove point ${k + 1}`} onClick={() => edit('experience', i, { bullets: x.bullets.filter((_, j) => j !== k) })}><Icon name="xmark" /></button></div>)}
            <button type="button" className="su-link" onClick={() => edit('experience', i, { bullets: [...x.bullets, ''] })}><Icon name="plus" /> Add a point</button>
          </div>
        </>))}
      </Box></div>

      <div id="lr-education"><Box title="Education" side={addBtn('education', 'Add education')}>
        {none('education', 'Start with your latest degree.')}
        {s.education.map((x, i) => entry('education', i, x.degree, 'Education', <>
          {text('education', i, 'degree', 'Degree', 'B.Tech in Computer Science')}{text('education', i, 'college', 'College', 'College name')}
          {text('education', i, 'university', 'University', 'JNTU Hyderabad')}{text('education', i, 'year', 'Year you finished', '2026')}
          {text('education', i, 'cgpa', 'CGPA or percentage', '8.5')}
        </>))}
      </Box></div>

      <div id="lr-certifications"><Box title="Certifications" side={addBtn('certifications', 'Add certification')}>
        {none('certifications', 'Add courses and exams you passed, if you have any.')}
        {s.certifications.map((x, i) => entry('certifications', i, x.name, 'Certification', <>
          {text('certifications', i, 'name', 'Name', 'AWS Cloud Practitioner')}{text('certifications', i, 'issuer', 'Given by', 'Amazon Web Services')}{text('certifications', i, 'year', 'Year', '2026')}
        </>))}
      </Box></div>
    </div>
  );
};

/* Compare the resume with one job. */
const Match: React.FC<{ save: () => Promise<void>; onSummary: (s: string) => void; onClose: () => void }> = ({ save, onSummary, onClose }) => {
  const [jd, setJd] = useState('');
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<ResumeTailorResult | null>(null);
  const [err, setErr] = useState('');
  const run = async () => {
    setBusy(true); setR(null); setErr('');
    try { await save(); const res = await resumeApi.tailor(jd.trim()); setR(res.data.data); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Could not compare them just now. Try again in a minute.'); }
    setBusy(false);
  };
  return (
    <Sheet wide title="Match your resume to a job" sub="Paste the job description. You see how well you fit, which words are missing and a summary written for that job." onClose={() => { if (!busy) onClose(); }}
      footer={<><button type="button" className="su-btn quiet" disabled={busy} onClick={onClose}>Close</button><button type="button" className="su-btn" disabled={busy || jd.trim().length < 30} onClick={run}>{busy ? 'Comparing…' : r ? 'Compare again' : 'Compare'}</button></>}>
      <div className="lr-match">
        <Field label="Job description" hint={busy ? 'This takes up to half a minute.' : 'Copy the whole text, including the skills they ask for.'}><textarea className="su-input" style={{ minHeight: 170 }} value={jd} disabled={busy} onChange={(e) => setJd(e.target.value)} /></Field>
        {err && <Note tone="bad">{err}</Note>}
        {r && <>
          <div className="lr-score"><b>{r.matchScore}%</b><div><strong>{r.jobTitle || 'This job'}</strong><Bar pct={r.matchScore} tone={toneOf(r.matchScore)} label={`${r.matchScore}% match`} /></div></div>
          {r.missingKeywords.length > 0 && <section><h3>Words this job uses that your resume does not</h3><div className="su-chips">{r.missingKeywords.map((k) => <span key={k} className="su-tag bad">{k}</span>)}</div><p className="su-soft">Add only the ones you can talk about in an interview.</p></section>}
          {r.matchedKeywords.length > 0 && <section><h3>Already there</h3><div className="su-chips">{r.matchedKeywords.map((k) => <span key={k} className="su-tag ok">{k}</span>)}</div></section>}
          {r.tailoredSummary && <section><h3>A summary for this job</h3><p>{r.tailoredSummary}</p><button type="button" className="su-btn small" onClick={() => onSummary(r.tailoredSummary)}>Use this summary</button></section>}
          {r.tailoredBullets.length > 0 && <section><h3>Points you could use</h3><ul>{r.tailoredBullets.map((b, i) => <li key={i}>{b}</li>)}</ul></section>}
          {r.suggestions.length > 0 && <section><h3>What to do next</h3><ul>{r.suggestions.map((x, i) => <li key={i}>{x.area && <b>{x.area}: </b>}{x.fix}</li>)}</ul></section>}
        </>}
      </div>
    </Sheet>
  );
};

const LmsResumeBuilder: React.FC = () => {
  const [tab, setTab] = useState('write');
  const [resume, setResume] = useState<ResumeData | null>(null);
  const [sections, setSections] = useState<ResumeSections>(emptySections());
  const [template, setTemplate] = useState<ResumeTemplate>('classic');
  const [design, setDesign] = useState<ResumeDesign>({});
  const [status, setStatus] = useState<'loading' | 'failed' | 'saved' | 'saving' | 'unsaved'>('loading');
  const [busy, setBusy] = useState<'' | 'score' | 'improve' | 'share'>('');
  const [note, setNote] = useState<{ tone: Tone; text: string; undo?: ResumeSections } | null>(null);
  const [dialog, setDialog] = useState<'' | 'upload' | 'match' | 'improve'>('');
  const ready = useRef(false);

  useEffect(() => {
    resumeApi.getMy().then((res) => {
      const r: ResumeData | null = res.data.data;
      if (r) { setResume(r); setSections({ ...emptySections(), ...r.sections }); setTemplate(r.template || 'classic'); setDesign(r.design || {}); }
      setStatus('saved');
      setTimeout(() => { ready.current = true; }, 300);
    }).catch(() => setStatus('failed')); // never open an empty form here: saving it would wipe the resume
  }, []);

  useEffect(() => {
    if (!ready.current) return undefined;
    setStatus('unsaved');
    const t = setTimeout(async () => {
      try { setStatus('saving'); await resumeApi.saveSections(sections, template, design); setStatus('saved'); }
      catch { setStatus('unsaved'); setNote({ tone: 'bad', text: 'Your last change is not saved. Check your internet. It saves again when you next type.' }); }
    }, 1200);
    return () => clearTimeout(t);
  }, [sections, template, design]);

  // Printing shows only the copy of the resume at the end of <body>, so the PDF has no blank pages or page furniture.
  useEffect(() => { document.body.classList.add('lr-on'); return () => document.body.classList.remove('lr-on'); }, []);

  const save = useCallback(async () => { await resumeApi.saveSections(sections, template, design); setStatus('saved'); }, [sections, template, design]);

  const download = () => {
    // The browser names the PDF after the page title: Name_Title_Codebegun_profile
    const clean = (s?: string) => (s || '').trim().replace(/[^\w\s-]/g, '').replace(/\s+/g, '_');
    const was = document.title;
    document.title = [clean(sections.contact.name) || 'Resume', clean(sections.contact.title), 'Codebegun', 'profile'].filter(Boolean).join('_');
    window.print();
    setTimeout(() => { document.title = was; }, 800);
  };
  const share = async () => {
    setBusy('share');
    try {
      await save();
      const res = await resumeApi.share();
      const url = `${window.location.origin}/resume/view/${res.data.data.shareToken}`;
      try { await navigator.clipboard.writeText(url); setNote({ tone: 'ok', text: 'Link copied. Anyone with it can see your resume.' }); }
      catch { window.prompt('Copy your resume link:', url); }
    } catch { setNote({ tone: 'bad', text: 'Could not make a link. Try again.' }); }
    setBusy('');
  };
  const score = async () => {
    setBusy('score'); setNote(null);
    try {
      await save();
      const res = await resumeApi.score();
      setResume((p) => ({ ...(p || {}), score: res.data.data.score } as ResumeData));
      setTab('write'); jump('score');
    } catch { setNote({ tone: 'bad', text: 'Could not check your resume just now. Try again in a minute.' }); }
    setBusy('');
  };
  const improve = async () => {
    setBusy('improve'); setNote(null);
    const before = sections;
    try {
      await save();
      const res = await resumeApi.improve();
      const next: ResumeSections = { ...emptySections(), ...(res.data.data.sections || {}) };
      setSections(next);
      setResume((p) => ({ ...(p || {}), sections: next, score: res.data.data.score } as ResumeData));
      const total = res.data.data.score?.total;
      setNote({ tone: 'ok', text: `Your resume is rewritten.${total != null ? ` It scores ${total} now.` : ''} Read every line and keep only what is true.`, undo: before });
      setTab('write');
    } catch { setNote({ tone: 'bad', text: 'Could not rewrite your resume just now. Nothing was changed.' }); }
    setBusy(''); setDialog('');
  };
  const fix = (section: string) => {
    const p = partOf(section), key = ID[p] || p;
    if (key in blank && !(sections as any)[key].length) setSections((s) => ({ ...s, [key]: [blank[key as ListKey]()] } as ResumeSections));
    setTab('write'); jump(key);
  };

  if (status === 'loading') return <Page><Head title="Resume" /><Loading rows={3} height={200} /></Page>;
  if (status === 'failed') return <Page><Head title="Resume" /><Note tone="bad">Could not load your resume. Refresh the page to try again. Nothing you wrote is lost.</Note></Page>;

  const sc = resume?.score;
  const skillCount = sections.skills.reduce((n, g) => n + g.items.length, 0);
  const todo = [
    { key: 'contact', label: 'Add your name, email and phone', done: !!(sections.contact.name && sections.contact.email && sections.contact.phone) },
    { key: 'summary', label: 'Write a summary of two lines or more', done: sections.summary.trim().length >= 120 },
    { key: 'skills', label: 'List at least 5 skills', done: skillCount >= 5 },
    { key: 'projects', label: 'Add a project', done: sections.projects.length > 0 },
    { key: 'education', label: 'Add your education', done: sections.education.length > 0 },
  ];
  const left = todo.filter((t) => !t.done);
  const setD = (patch: Partial<ResumeDesign>) => setDesign((d) => ({ ...d, ...patch }));
  const pick = <T,>(label: string, options: [string, T][], on: (v: T) => boolean, set: (v: T) => void) => (
    <div className="su-field"><span>{label}</span><div className="lr-pick" role="group" aria-label={label}>{options.map(([t, v]) => <button key={t} type="button" aria-pressed={on(v)} onClick={() => set(v)}>{t}</button>)}</div></div>
  );

  return (
    <Page className="lr">
      <Head title="Resume" sub={<span className={`lr-state ${status}`}>{status === 'saving' ? 'Saving…' : status === 'unsaved' ? 'Not saved yet' : 'Saved. It saves by itself while you type.'}</span>}>
        <button type="button" className="su-btn quiet" onClick={() => setDialog('upload')}><Icon name="file-arrow-up" /> Upload</button>
        <button type="button" className="su-btn quiet" disabled={!!busy} onClick={share}><Icon name="link" /> {busy === 'share' ? 'Copying…' : 'Copy link'}</button>
        <button type="button" className="su-btn" onClick={download}><Icon name="download" /> Download PDF</button>
      </Head>
      <Tabs label="Resume" value={tab} onChange={setTab} items={[{ key: 'write', label: 'Write' }, { key: 'design', label: 'Design' }]} />
      {note && <Note tone={note.tone}>{note.text} {note.undo && <button type="button" className="su-link lr-undo" onClick={() => { setSections(note.undo!); setNote({ tone: '', text: 'Your own version is back.' }); }}>Undo the rewrite</button>}</Note>}

      {tab === 'write' ? (
        <div className="lr-cols">
          <Form s={sections} set={setSections} />
          <aside className="lr-side">
            <div id="lr-score"><Box title={sc ? 'Your score' : 'Before you send it'}>
              {sc ? <>
                <div className="lr-score"><b>{sc.total}</b><div><strong>{verdict(sc.total)}</strong><Bar pct={sc.total} tone={toneOf(sc.total)} label={`${sc.total} of 100`} /></div></div>
                <ul className="lr-parts">{PARTS.map((p) => {
                  const max = (sc as any).maxes?.[p.key] ?? p.max;
                  const pct = max ? Math.round((((sc.breakdown as any)[p.key] ?? 0) / max) * 100) : 0;
                  return <li key={p.key}><span>{p.label}</span>{max ? <><Bar pct={pct} tone={toneOf(pct)} label={`${p.label} ${pct}%`} /><b>{pct}%</b></> : <small>Not counted for freshers</small>}</li>;
                })}</ul>
              </> : <ul className="lr-todo">{todo.map((t) => <li key={t.key} className={t.done ? 'done' : ''}><i className={t.done ? "fa-solid fa-circle-check" : "fa-regular fa-circle"} aria-hidden />{t.done ? <span>{t.label}</span> : <button type="button" className="su-link" onClick={() => fix(t.key)}>{t.label}</button>}</li>)}</ul>}
              <div className="lr-ai">
                <button type="button" className="su-btn" disabled={!!busy} onClick={score}>{busy === 'score' ? 'Checking your resume…' : sc ? 'Check it again' : 'Check my resume'}</button>
                <button type="button" className="su-btn quiet" disabled={!!busy} onClick={() => setDialog('match')}>Match it to a job</button>
                <button type="button" className="su-btn quiet" disabled={!!busy} onClick={() => setDialog('improve')}>Rewrite it with AI</button>
              </div>
            </Box></div>

            {sc && (sc.suggestions.length > 0 || sc.atsWarnings.length > 0 || sc.keywordsMissing.length > 0) && <Box title="What to fix" side={sc.suggestions.length ? <span>{sc.suggestions.length}</span> : undefined}>
              <ul className="lr-fixes">{sc.suggestions.map((x, i) => <li key={i}><b>{x.issue}</b><p>{x.fix}</p><button type="button" className="su-link" onClick={() => fix(x.section)}>Go to {x.section ? x.section.toLowerCase() : 'this section'} <Icon name="arrow-right" /></button></li>)}
                {sc.atsWarnings.map((w, i) => <li key={`w${i}`}><p>{w}</p></li>)}</ul>
              {sc.keywordsMissing.length > 0 && <><h3 className="lr-h">Words recruiters search for</h3><div className="su-chips">{sc.keywordsMissing.map((k) => <span key={k} className="su-chip">{k}</span>)}</div></>}
            </Box>}
            {sc && left.length > 0 && <Box title="Still empty"><ul className="lr-todo">{left.map((t) => <li key={t.key}><i className="fa-regular fa-circle" aria-hidden /><button type="button" className="su-link" onClick={() => fix(t.key)}>{t.label}</button></li>)}</ul></Box>}

            <Box title="Preview" side={<button type="button" className="su-link" onClick={() => { setTab('design'); window.scrollTo(0, 0); }}>Change the design</button>}><Paper sections={sections} template={template} design={design} /></Box>
          </aside>
        </div>
      ) : (
        <div className="lr-design">
          <Box title="Template">
            <div className="lr-templates">{TEMPLATES.map((t) => <button key={t.id} type="button" aria-pressed={template === t.id} onClick={() => setTemplate(t.id)}><i style={{ background: t.accent }} /><b>{t.name}</b><span>{t.blurb.replace(/ — /g, ', ')}</span></button>)}</div>
            <div className="lr-controls">
              <Field label="Font"><select className="su-input" value={design.fontFamily || ''} onChange={(e) => setD({ fontFamily: e.target.value || undefined })}>{FONT_OPTIONS.map((o) => <option key={o.label} value={o.value}>{o.label}</option>)}</select></Field>
              {pick<number>('Text size', [['Small', 0.9], ['Normal', 1], ['Large', 1.12]], (v) => (design.scale || 1) === v, (v) => setD({ scale: v }))}
              {pick<number>('Line spacing', [['Tight', 1.35], ['Normal', 1.5], ['Wide', 1.7]], (v) => design.lineHeight === v, (v) => setD({ lineHeight: v }))}
              {pick<'left' | 'center'>('Name and contact', [['Left', 'left'], ['Centre', 'center']], (v) => design.align === v, (v) => setD({ align: v }))}
              {pick<boolean>('LinkedIn and GitHub', [['Full link', true], ['Short name', false]], (v) => (design.showLinkUrls !== false) === v, (v) => setD({ showLinkUrls: v }))}
              <div className="su-field"><span>Colour</span><div className="lr-colours">{ACCENT_PRESETS.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={(design.accent || '').toLowerCase() === c.toLowerCase()} style={{ background: c }} onClick={() => setD({ accent: c })} />)}<input type="color" aria-label="Your own colour" value={design.accent || '#1e3a5f'} onChange={(e) => setD({ accent: e.target.value })} /></div></div>
              <button type="button" className="su-link" onClick={() => setDesign({})}><Icon name="rotate-left" /> Back to the template's own look</button>
            </div>
          </Box>
          <div className="lr-big"><Paper sections={sections} template={template} design={design} /></div>
        </div>
      )}

      {dialog === 'upload' && <Upload onClose={() => setDialog('')} onDone={(d) => { setResume(d); setSections({ ...emptySections(), ...d.sections }); setDialog(''); setTab('write'); setNote({ tone: 'ok', text: 'Your resume is filled in. Read through it and correct anything we misread.' }); }} />}
      {dialog === 'match' && <Match save={save} onClose={() => setDialog('')} onSummary={(x) => { setSections((s) => ({ ...s, summary: x })); setDialog(''); setTab('write'); setNote({ tone: 'ok', text: 'Summary changed for this job.' }); jump('summary'); }} />}
      {dialog === 'improve' && <Sheet title="Rewrite your resume with AI?" onClose={() => { if (!busy) setDialog(''); }}
        footer={<><button type="button" className="su-btn quiet" disabled={!!busy} onClick={() => setDialog('')}>Not now</button><button type="button" className="su-btn" disabled={!!busy} onClick={improve}>{busy ? 'Rewriting…' : 'Rewrite it'}</button></>}>
        <p>It rewrites your summary, points, project descriptions and skills. Your details stay the same, and you can undo it. {busy ? 'This takes about 40 seconds. Keep this page open.' : 'Read the result before you send it, because you must be able to explain every line.'}</p>
      </Sheet>}
      {createPortal(<div className="lr-print"><div className="resume-print-area"><ResumeDocument sections={sections} template={template} design={design} /></div></div>, document.body)}
    </Page>
  );
};

export default LmsResumeBuilder;
