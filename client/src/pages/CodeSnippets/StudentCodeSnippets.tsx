import React, { useState, useEffect, useCallback } from 'react';
import { codeSnippetApi } from '../../api/codeSnippetApi';
import ShareOnLinkedIn from '../../components/common/ShareOnLinkedIn';
import { Bar, Box, Empty, Head, Icon, Loading, Note, Page, Tabs, Tone, daysTo, longDay, whenWord } from '../../components/studentUi';
import './StudentCodeSnippets.css';

const LANG_LABELS: Record<string, string> = {
  javascript: 'JavaScript', typescript: 'TypeScript', python: 'Python',
  java: 'Java', cpp: 'C++', c: 'C', csharp: 'C#', go: 'Go',
  rust: 'Rust', sql: 'SQL', html: 'HTML', css: 'CSS',
  php: 'PHP', ruby: 'Ruby', kotlin: 'Kotlin', swift: 'Swift',
};
const langOf = (l: string) => LANG_LABELS[l] || l;

interface SnippetOption { text: string; }
interface SnippetQuestion { _id: string; question: string; type: 'text' | 'mcq_single' | 'mcq_multiple'; options: SnippetOption[]; marks: number; }
interface Submission { status: string; totalMarksAwarded: number; answers: any[]; grades: any[]; overallFeedback: string; shareToken?: string; submittedAt?: string; createdAt?: string; }
interface Assessment {
  _id: string; title: string; description: string; language: string; codeSnippet: string; questions: SnippetQuestion[];
  totalMarks: number; dueDate?: string; createdAt: string; submission: Submission | null;
}
interface AnswerState { questionId: string; selectedOptions: string[]; textAnswer: string; explanation: string; }

type State = 'todo' | 'waiting' | 'marked';
const stateOf = (a: Assessment): State => (!a.submission ? 'todo' : a.submission.status === 'graded' ? 'marked' : 'waiting');
const pctOf = (a: Assessment) => (a.totalMarks > 0 ? Math.round(((a.submission?.totalMarksAwarded || 0) / a.totalMarks) * 100) : 0);
const toneOf = (pct: number): Tone => (pct >= 70 ? 'ok' : pct >= 40 ? 'warn' : 'bad');
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

const Code: React.FC<{ a: Assessment }> = ({ a }) => (
  <section className="sn-code" aria-label="The code"><header>{langOf(a.language)}</header><pre>{a.codeSnippet.split('\n').map((l, i) => <span key={i}>{l || ' '}</span>)}</pre></section>
);

export default function StudentCodeSnippets() {
  const [list, setList] = useState<Assessment[] | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [active, setActive] = useState<Assessment | null>(null);
  const [answers, setAnswers] = useState<AnswerState[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [sendErr, setSendErr] = useState('');
  const [sent, setSent] = useState('');
  const [viewing, setViewing] = useState<Assessment | null>(null);
  const [viewErr, setViewErr] = useState('');
  const [search, setSearch] = useState('');
  const [lang, setLang] = useState('');
  const [tab, setTab] = useState<'all' | State>('all');

  const load = useCallback(async () => {
    try { const res = await codeSnippetApi.getStudentAssessments(); setList(res.data.data || []); setLoadErr(''); }
    catch { setList((l) => l || []); setLoadErr('Could not load your code snippets. Refresh the page to try again.'); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { window.scrollTo(0, 0); }, [active, viewing]);

  const open = (a: Assessment) => {
    setSent(''); setSendErr(''); setViewErr('');
    if (a.submission) {
      // The list carries only the status and marks; the answers and the feedback come from here.
      setViewing(a);
      codeSnippetApi.getMySubmission(a._id)
        .then((r) => setViewing((v) => (v && v._id === a._id ? { ...a, submission: r.data.data || a.submission } : v)))
        .catch(() => setViewErr('Could not load your answers. Go back and open this again.'));
      return;
    }
    setAnswers(a.questions.map((q) => ({ questionId: q._id, selectedOptions: [], textAnswer: '', explanation: '' })));
    setActive(a);
  };
  const update = (idx: number, patch: Partial<AnswerState>) => setAnswers((prev) => prev.map((a, i) => (i === idx ? { ...a, ...patch } : a)));
  const toggle = (idx: number, text: string, single: boolean) => setAnswers((prev) => prev.map((a, i) => {
    if (i !== idx) return a;
    if (single) return { ...a, selectedOptions: [text] };
    return { ...a, selectedOptions: a.selectedOptions.includes(text) ? a.selectedOptions.filter((o) => o !== text) : [...a.selectedOptions, text] };
  }));
  const complete = (i: number) => {
    const a = answers[i], q = active?.questions[i];
    return !!a && !!q && a.explanation.trim().length > 0 && (q.type === 'text' ? a.textAnswer.trim().length > 0 : a.selectedOptions.length > 0);
  };
  const leave = () => {
    const started = answers.some((a) => a.explanation || a.textAnswer || a.selectedOptions.length);
    if (!started || window.confirm('Leave without submitting? Your answers are not saved.')) setActive(null);
  };
  const submit = async () => {
    if (!active) return;
    setSubmitting(true); setSendErr('');
    try { await codeSnippetApi.submit(active._id, answers); setSent(active.title); setActive(null); await load(); }
    catch (e: any) { setSendErr(e.response?.data?.message || 'Could not submit. Your answers are still here, so try again.'); }
    setSubmitting(false);
  };

  /* Result */
  if (viewing) {
    const sub = viewing.submission!;
    const marked = sub.status === 'graded';
    return (
      <Page>
        <button type="button" className="su-link sn-back" onClick={() => setViewing(null)}><Icon name="arrow-left" /> All code snippets</button>
        <Head title={viewing.title} sub={viewing.description}>
          {marked && sub.shareToken && <ShareOnLinkedIn shareToken={sub.shareToken} title={viewing.title} type="snippet" percentage={viewing.totalMarks > 0 ? pctOf(viewing) : undefined} />}
        </Head>
        {marked ? <Box className="sn-score"><div><b>{sub.totalMarksAwarded}</b><span>of {viewing.totalMarks} marks</span></div><Bar pct={pctOf(viewing)} tone={toneOf(pctOf(viewing))} label={`${pctOf(viewing)}%`} />{sub.overallFeedback && <p><b>From your instructor.</b> {sub.overallFeedback}</p>}</Box>
          : <Note icon="clock">Submitted. Your instructor has not marked it yet.</Note>}
        <div className="sn-work"><Code a={viewing} /><div className="sn-qs">
        {viewErr ? <Note tone="bad">{viewErr}</Note> : !sub.answers ? <Loading rows={2} height={140} /> : viewing.questions.map((q, i) => {
          const ans = sub.answers?.find((a: any) => a.questionId?.toString() === q._id.toString());
          const grade = sub.grades?.find((g: any) => g.questionId?.toString() === q._id.toString());
          return (
            <Box key={q._id} className="sn-q">
              <header><span>Question {i + 1}</span>{grade && <span className={`su-tag ${toneOf(q.marks ? (grade.marksAwarded / q.marks) * 100 : 0)}`}>{grade.marksAwarded} of {plural(q.marks, 'mark')}</span>}</header>
              <h2>{q.question}</h2>
              {ans ? <dl><dt>Your answer</dt><dd>{q.type === 'text' ? ans.textAnswer || 'Not answered' : ans.selectedOptions?.join(', ') || 'Not answered'}</dd><dt>Your explanation</dt><dd>{ans.explanation}</dd></dl> : <p className="su-soft">Not answered.</p>}
              {grade?.feedback && <Note icon="comment">{grade.feedback}</Note>}
            </Box>
          );
        })}
        </div></div>
      </Page>
    );
  }

  /* Answering */
  if (active) {
    const ready = active.questions.filter((_, i) => complete(i)).length;
    const left = active.questions.length - ready;
    return (
      <Page>
        <button type="button" className="su-link sn-back" onClick={leave}><Icon name="arrow-left" /> All code snippets</button>
        <Head title={active.title} sub={<>{active.description && <>{active.description}<br /></>}{plural(active.questions.length, 'question')}, {active.totalMarks} marks.{active.dueDate && ` Due ${longDay(active.dueDate)}.`} You can submit once.</>} />
        <div className="sn-work">
          <Code a={active} />
          <div className="sn-qs">
            {active.questions.map((q, i) => {
              const a = answers[i];
              return (
                <Box key={q._id} className="sn-q">
                  <header><span>Question {i + 1} of {active.questions.length}</span><span>{plural(q.marks, 'mark')}</span></header>
                  <h2>{q.question}</h2>
                  {q.type === 'text' ? <label className="su-field"><span>Your answer</span><textarea className="su-input" style={{ minHeight: 90 }} value={a?.textAnswer || ''} onChange={(e) => update(i, { textAnswer: e.target.value })} /></label> : (
                    <fieldset><legend>{q.type === 'mcq_single' ? 'Choose one' : 'Choose every correct answer'}</legend>
                      {q.options.map((o, k) => {
                        const on = a?.selectedOptions.includes(o.text) || false;
                        return <label key={k} className={on ? 'on' : ''}><input type={q.type === 'mcq_single' ? 'radio' : 'checkbox'} name={`q${i}`} checked={on} onChange={() => toggle(i, o.text, q.type === 'mcq_single')} /><span>{o.text}</span></label>;
                      })}
                    </fieldset>
                  )}
                  <label className="su-field"><span>Why is this your answer?</span><textarea className="su-input" value={a?.explanation || ''} placeholder="Point to the lines that decide it and say what they do." onChange={(e) => update(i, { explanation: e.target.value })} /></label>
                </Box>
              );
            })}
            {sendErr && <Note tone="bad">{sendErr}</Note>}
            <div className="sn-send"><div><b>{left ? `${plural(left, 'question')} left` : 'Ready to submit'}</b><Bar pct={(ready / Math.max(1, active.questions.length)) * 100} tone={left ? '' : 'ok'} label={`${ready} of ${active.questions.length} complete`} /><small>Each question needs an answer and a reason.</small></div>
              <button type="button" className="su-btn" onClick={submit} disabled={left > 0 || submitting}>{submitting ? 'Submitting…' : 'Submit'}</button></div>
          </div>
        </div>
      </Page>
    );
  }

  /* List: what is still to do comes first, the nearest due date on top */
  const rank: Record<State, number> = { todo: 0, waiting: 1, marked: 2 };
  const all = [...(list || [])].sort((a, b) => rank[stateOf(a)] - rank[stateOf(b)] || +new Date(a.dueDate || 8.64e15) - +new Date(b.dueDate || 8.64e15));
  const count = (s: State) => all.filter((a) => stateOf(a) === s).length;
  const languages = Array.from(new Set(all.map((a) => a.language)));
  const q = search.trim().toLowerCase();
  const rows = all.filter((a) => (tab === 'all' || stateOf(a) === tab) && (!lang || a.language === lang) && (!q || `${a.title} ${a.description || ''}`.toLowerCase().includes(q)));

  return (
    <Page>
      <Head title="Code snippets" sub="Read a piece of code, answer the questions and explain why. This is what interviewers ask you to do out loud." />
      {sent && <Note tone="ok" icon="circle-check">You submitted {sent}. Your marks show here when your instructor has checked it.</Note>}
      {loadErr && <Note tone="bad">{loadErr}</Note>}
      {!list ? <Loading rows={4} height={90} /> : !all.length ? !loadErr && <Empty icon="code" title="No code snippets yet"><p>When your instructor sets a code snippet, it shows here.</p></Empty> : <>
        <Tabs label="Show" value={tab} onChange={(v) => setTab(v as any)} items={[{ key: 'all', label: 'All', count: all.length }, { key: 'todo', label: 'To do', count: count('todo') }, { key: 'waiting', label: 'Waiting for marks', count: count('waiting') }, { key: 'marked', label: 'Marked', count: count('marked') }]} />
        {all.length > 6 && <div className="su-filter"><input className="su-input" type="search" aria-label="Search" placeholder="Search by name" value={search} onChange={(e) => setSearch(e.target.value)} />
          {languages.length > 1 && <select className="su-input sn-lang" aria-label="Language" value={lang} onChange={(e) => setLang(e.target.value)}><option value="">All languages</option>{languages.map((l) => <option key={l} value={l}>{langOf(l)}</option>)}</select>}</div>}
        {!rows.length ? <Empty icon="magnifying-glass" title="Nothing here"><p>Try another tab{q || lang ? ' or clear the search' : ''}.</p></Empty> : (
          <div className="su-grid sn-grid">
            {rows.map((a) => {
              const s = stateOf(a);
              const late = s === 'todo' && a.dueDate && daysTo(a.dueDate) < 0;
              return (
                <article key={a._id} className="su-box su-card sn-card">
                  <div className="su-card-top"><span className="su-ic teal"><Icon name="code" /></span>
                    <div><h3>{a.title}</h3><span className="su-soft su-small">{langOf(a.language)}</span></div>
                    {s === 'marked' ? <span className={`su-tag ${toneOf(pctOf(a))}`}>{a.submission!.totalMarksAwarded} of {a.totalMarks}</span> : s === 'waiting' ? <span className="su-tag info">Waiting for marks</span> : <span className="su-tag">To do</span>}</div>
                  {a.description && <p>{a.description}</p>}
                  <dl><div><dt>Questions</dt><dd>{a.questions.length}</dd></div><div><dt>Marks</dt><dd>{a.totalMarks}</dd></div>
                    <div><dt>{late ? 'Was due' : 'Due'}</dt><dd className={s === 'todo' && a.dueDate ? `su-due ${late ? 'bad' : daysTo(a.dueDate) <= 1 ? 'warn' : 'plain'}` : ''}>{a.dueDate ? whenWord(a.dueDate) : 'No date'}</dd></div></dl>
                  <div className="su-card-foot"><button type="button" className={`su-btn small ${s === 'todo' ? '' : 'quiet'}`} onClick={() => open(a)}>{s === 'todo' ? 'Start' : s === 'marked' ? 'See result' : 'See answers'}{s === 'todo' && <Icon name="arrow-right" />}</button></div>
                </article>
              );
            })}
          </div>
        )}
      </>}
    </Page>
  );
}
