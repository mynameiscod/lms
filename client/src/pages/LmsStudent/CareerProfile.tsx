import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { careerProfileApi, CareerProfile as Profile, Pillar } from '../../api/careerProfileApi';
import { PILLAR_LABEL, buildMarkdown, downloadMarkdown } from '../CareerProfile/parts';
import { Box, Empty, Field, Figures, Head, Icon, Loading, Note, Page, Tabs, Tone } from '../../components/studentUi';
import './lmsStudent.css';

const ROLES = ['Frontend Developer', 'Backend Developer', 'Full Stack Developer', 'Software Engineer', 'Data Analyst', 'Data Scientist', 'DevOps Engineer', 'Mobile Developer', 'QA / SDET', 'Machine Learning Engineer', 'Cloud Engineer', 'UI/UX Designer'];
const PILLARS: Pillar[] = ['resume', 'github', 'linkedin'];
const ORDER: Record<string, number> = { high: 0, medium: 1, low: 2 };
const toneOf = (n: number): Tone => (n >= 75 ? 'ok' : n >= 50 ? 'warn' : 'bad');
const name = (k: string) => k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()).replace(/ ([A-Z])/g, (_, c) => ` ${c.toLowerCase()}`);
const line = (x: any) => (x && typeof x === 'object' ? Object.values(x).filter(Boolean).join(', ') : String(x));

/** One piece of rewritten text: copy it, or ask for a new version of just that piece. */
const Piece: React.FC<{ title: string; value: any; busy: boolean; onRedo: () => void }> = ({ title, value, busy, onRedo }) => {
  const [ok, setOk] = useState(false);
  const list = Array.isArray(value) ? value.map(line) : null;
  const text = list ? list.join('\n') : typeof value === 'string' ? value : Object.entries(value).map(([k, v]) => `${name(k)}: ${line(v)}`).join('\n');
  const copy = () => navigator.clipboard?.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 2000); }).catch(() => undefined);
  return (
    <div className="cpf-piece">
      <header><h3>{title}</h3><button type="button" className="su-link" onClick={copy}><Icon name={ok ? 'check' : 'copy'} /> {ok ? 'Copied' : 'Copy'}</button><button type="button" className="su-link" disabled={busy} onClick={onRedo}><Icon name="rotate" /> {busy ? 'Rewriting' : 'Rewrite'}</button></header>
      {list ? <ul>{list.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p>{text}</p>}
    </div>
  );
};

/** The LMS student's career profile: details in, then scores, what to fix and ready-to-use text for each of the three. */
const CareerProfile: React.FC = () => {
  const nav = useNavigate();
  const [cp, setCp] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [f, setF] = useState({ targetRole: '', githubUrl: '', linkedinUrl: '', linkedinPasted: '' });
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ tone: Tone; text: string } | null>(null);
  const [tab, setTab] = useState<Pillar>('resume');
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    try { const { data } = await careerProfileApi.getMy(); const p: Profile = data.data; setCp(p); setF({ targetRole: p.targetRole || '', githubUrl: p.githubUrl || '', linkedinUrl: p.linkedinUrl || '', linkedinPasted: p.linkedinPasted || '' }); }
    catch (e: any) { setMsg({ tone: 'bad', text: e?.response?.data?.message || 'Could not load your career profile. Refresh the page to try again.' }); }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const reviewed = !!cp && PILLARS.some((p) => cp[p]?.reviewedAt);
  const act = async (key: string, run: () => Promise<any>, ok?: string) => {
    setBusy(key); setMsg(null);
    try { const { data } = await run(); setCp(data.data); if (ok) setMsg({ tone: 'ok', text: ok }); return true; }
    catch (e: any) { setMsg({ tone: 'bad', text: e?.response?.data?.message || 'That did not work. Try again in a minute.' }); return false; }
    finally { setBusy(''); }
  };
  const save = () => act('save', () => careerProfileApi.updateMy(f), 'Saved.');
  const review = async () => { if (await act('review', async () => { await careerProfileApi.updateMy(f); return careerProfileApi.runReview(); }, 'Your review is ready.')) setEditing(false); };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<any>) => setF({ ...f, [k]: e.target.value });

  if (loading) return <Page><Head title="Career profile" /><Loading rows={2} height={220} /></Page>;
  const p = cp?.[tab];
  const issues = [...(p?.issues || [])].sort((a, b) => (ORDER[a.severity || 'low'] ?? 2) - (ORDER[b.severity || 'low'] ?? 2));
  const checks = p?.checklist || [];
  const pieces = Object.entries(p?.improved || {}).filter(([, v]) => v && (!Array.isArray(v) || v.length) && (typeof v !== 'object' || Object.keys(v as object).length));

  return (
    <Page>
      <Head title="Career profile" sub="Get your resume, GitHub and LinkedIn reviewed together, with text you can copy straight in.">
        {reviewed && !editing && <><button type="button" className="su-btn quiet small" onClick={() => cp && downloadMarkdown(`career-profile-${(cp.studentName || 'me').replace(/\s+/g, '-')}.md`, buildMarkdown(cp))}><Icon name="download" /> Download</button><button type="button" className="su-btn small" onClick={() => setEditing(true)}>Update and review again</button></>}
      </Head>
      {msg && <Note tone={msg.tone}>{msg.text}</Note>}
      {cp?.reviewerNotes && <Note icon="comment"><b>From your trainer:</b> {cp.reviewerNotes}</Note>}

      {(!reviewed || editing) && (
        <div className="su-split" style={{ ['--side' as any]: '32%' }}>
        <Box title="Your details">
          <form className="su-form" onSubmit={(e) => { e.preventDefault(); review(); }}>
            <Field label="Job you want" wide><input className="su-input" list="cpf-roles" value={f.targetRole} onChange={set('targetRole')} placeholder="Full Stack Developer" /></Field>
            <datalist id="cpf-roles">{ROLES.map((r) => <option key={r} value={r} />)}</datalist>
            <Field label="GitHub link" hint="We read your public profile and repositories."><input className="su-input" value={f.githubUrl} onChange={set('githubUrl')} placeholder="https://github.com/yourname" /></Field>
            <Field label="LinkedIn link"><input className="su-input" value={f.linkedinUrl} onChange={set('linkedinUrl')} placeholder="https://linkedin.com/in/yourname" /></Field>
            <Field label="Your LinkedIn text" wide hint="LinkedIn does not let us read it, so paste your headline, About section and experience here."><textarea className="su-input" style={{ minHeight: 170 }} value={f.linkedinPasted} onChange={set('linkedinPasted')} /></Field>
            <div className="wide su-soft">Your resume comes from the resume builder. <button type="button" className="su-link" onClick={() => nav('/resume-builder')}>Open resume builder <Icon name="arrow-right" /></button></div>
            <div className="wide su-acts"><button className="su-btn" disabled={!!busy}>{busy === 'review' ? 'Reviewing. This takes about a minute.' : reviewed ? 'Review again' : 'Review my profile'}</button>
              <button type="button" className="su-btn quiet" disabled={!!busy} onClick={save}>{busy === 'save' ? 'Saving' : 'Save for later'}</button>{editing && <button type="button" className="su-btn quiet" disabled={!!busy} onClick={() => setEditing(false)}>Cancel</button>}</div>
          </form>
        </Box>
        <Box title="What you get">
          <ul className="cpf-get">
            <li><Icon name="gauge-high" /><span><b>A score for each one</b>Resume, GitHub and LinkedIn are marked out of 100.</span></li>
            <li><Icon name="list-check" /><span><b>What to fix first</b>The biggest problems are at the top, each with how to fix it.</span></li>
            <li><Icon name="copy" /><span><b>Text ready to use</b>A better summary, headline and project points that you can copy.</span></li>
          </ul>
        </Box>
        </div>
      )}

      {reviewed && cp && !editing && <>
        <Figures label="Your scores" items={PILLARS.map((k) => ({ label: PILLAR_LABEL[k], value: cp[k]?.reviewedAt ? cp[k].score || 0 : '—', pct: cp[k]?.score || 0, tone: toneOf(cp[k]?.score || 0), note: cp[k]?.reviewedAt ? `${cp[k].issues?.length || 0} to fix` : 'Not reviewed yet', onClick: () => setTab(k) }))} />
        <Tabs label="Show" value={tab} onChange={(t) => setTab(t as Pillar)} items={PILLARS.map((k) => ({ key: k, label: PILLAR_LABEL[k] }))} />
        {!p?.reviewedAt ? <Empty icon="file-circle-question" title={`${PILLAR_LABEL[tab]} is not reviewed yet`}><p>{tab === 'resume' ? 'Make your resume in the resume builder, then review again.' : `Add your ${PILLAR_LABEL[tab]} details, then review again.`}</p></Empty> : <>
          {checks.length > 0 && (
            <Box title="Quick checks" side={<span>{checks.filter((c) => c.status === 'pass').length} of {checks.length} fine</span>}>
              <ul className="cpf-checks">{checks.map((c, i) => <li key={i} className={c.status}><Icon name={c.status === 'pass' ? 'circle-check' : c.status === 'warn' ? 'circle-exclamation' : 'circle-xmark'} /><span><b>{c.label}</b>{c.status !== 'pass' && <small>{c.hint}</small>}</span></li>)}</ul>
            </Box>
          )}
          <div className={pieces.length ? 'su-split' : 'su-col'} style={{ ['--side' as any]: '50%' }}>
          <Box title="What to fix">
            {!issues.length ? <Empty slim icon="circle-check" title="Nothing to fix here" /> : (
              <ul className="su-rows">{issues.map((x, i) => <li key={i} className="su-row cpf-fix"><span className="su-row-main"><span className="su-row-t">{x.problem}</span>{x.fix && <span className="cpf-how">{x.fix}</span>}</span><span className={`su-tag ${x.severity === 'high' ? 'bad' : x.severity === 'medium' ? 'warn' : ''}`}>{x.area || 'General'}</span></li>)}</ul>
            )}
          </Box>
          {pieces.length > 0 && <Box title="Ready to use">{pieces.map(([k, v]) => <Piece key={k} title={name(k)} value={v} busy={busy === k} onRedo={() => act(k, () => careerProfileApi.regenerateMySection(tab, k))} />)}</Box>}
          </div>
        </>}
      </>}
    </Page>
  );
};

export default CareerProfile;
