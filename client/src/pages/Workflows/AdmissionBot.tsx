import React, { useEffect, useMemo, useState } from 'react';
import { workflowApi, BotSettings, BotTryTurn, Options } from '../../api/workflowApi';

/**
 * Workflows → Admission bot: everything the rule-based bot says and understands, editable without
 * a code change (server services/workflow/admissionBot*.ts). The bot itself runs inside a
 * "WhatsApp message received" workflow (template: “Admission bot”).
 */
const MESSAGE_LABELS: [string, string, string?][] = [
  ['greeting', 'Welcome message', '{{name_part}} becomes “ Ravi” when their name is known.'],
  ['askCourse', 'Ask: course'], ['askYear', 'Ask: graduation year'], ['askQualification', 'Ask: qualification'], ['askMode', 'Ask: online / offline'], ['askName', 'Ask: name'],
  ['placementEligible', 'Placement — graduated in or after the cutoff year', '{{year}} = their year, {{cutoff}} = the cutoff year.'],
  ['placementLimited', 'Placement — graduated before the cutoff year', '{{year}}, {{cutoff}}'],
  ['hr', 'Job at your institute (HR)'], ['jobsClarify', '“A job” — training or a job with you?'],
  ['clarify', 'Not understood'], ['noFact', 'A fact the course page does not have', '{{what}} (fee, duration, syllabus), {{course}}'],
];
const COLLECT: [string, string][] = [['course', 'Course'], ['gradYear', 'Graduation year'], ['qualification', 'Qualification'], ['mode', 'Online / offline'], ['name', 'Name']];
const MENU: [string, string][] = [['courses', 'Courses'], ['placement', 'Placement'], ['hr', 'Job with you'], ['counsellor', 'Counsellor'], ['training', 'Training + placement']];
const PLACEHOLDERS: Record<string, string> = { courses: '{{course_list}}', fees: '{{course}}, {{fee}}', syllabus: '{{course}}, {{syllabus}}', duration: '{{course}}, {{duration}}' };
const words = (s: string) => s.split(/[\n,]/).map(x => x.trim()).filter(Boolean);

const AdmissionBotTab: React.FC = () => {
  const [s, setS] = useState<BotSettings | null>(null);
  const [saved, setSaved] = useState('');
  const [opts, setOpts] = useState<Options | null>(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [tryText, setTryText] = useState('hi\nwhat is the fee?\nJava\nplacements? I finish in 2026');
  const [tryOut, setTryOut] = useState<BotTryTurn[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const take = (x: BotSettings) => { setS(x); setSaved(JSON.stringify(x)); };
  useEffect(() => {
    workflowApi.botSettings().then(take).catch(e => setErr(e.message));
    workflowApi.options().then(setOpts).catch(() => undefined);
  }, []);
  useEffect(() => { if (!ok) return undefined; const t = setTimeout(() => setOk(''), 3500); return () => clearTimeout(t); }, [ok]);
  const dirty = useMemo(() => !!s && JSON.stringify(s) !== saved, [s, saved]);

  if (!s) return err ? <div className="wf-err">{err}</div> : <p className="wf-muted">Loading…</p>;
  const set = (patch: Partial<BotSettings>) => setS({ ...s, ...patch });
  const save = async () => {
    setBusy(true); setErr('');
    try { take(await workflowApi.saveBotSettings(s)); setOk('Saved — the bot uses it from the next message.'); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const tryIt = async () => {
    setErr('');
    try { if (dirty) take(await workflowApi.saveBotSettings(s)); setTryOut(await workflowApi.tryBot(tryText.split('\n').map(x => x.trim()).filter(Boolean))); } catch (e: any) { setErr(e.message); }
  };
  const hrUsers = (opts?.users || []);

  return (
    <div className="wf-bot">
      <div className="wf-bot-main">
        <div className="wf-card wf-bot-card">
          <div className="wf-card-head">
            <span className="wf-head-ico"><i className="fa-solid fa-robot" /></span>
            <div><h3>Admission bot</h3><p>Rule-based — keywords in English, Telugu and Tanglish, your own answers, no AI cost. It runs inside a workflow made from the <b>Admission bot</b> template (switch that workflow on or off to start or stop the bot).</p></div>
          </div>
          <div className="wf-bot-grid">
            <div className="wf-conv-field">
              <label htmlFor="bot-cutoff">Placement cutoff year</label>
              <input id="bot-cutoff" className="wf-input" type="number" min={2000} max={2100} value={s.cutoffYear} onChange={e => set({ cutoffYear: Number(e.target.value) })} />
              <small className="wf-hint">Graduating in or after this year → Training + Placement Support. Before it → training, with limited placement support.</small>
            </div>
            <div className="wf-conv-field">
              <label htmlFor="bot-q">Detail questions (at most)</label>
              <input id="bot-q" className="wf-input" type="number" min={0} max={10} value={s.maxQuestions} onChange={e => set({ maxQuestions: Number(e.target.value) })} />
              <small className="wf-hint">Then it hands over, even if something is still missing.</small>
            </div>
            <div className="wf-conv-field">
              <label htmlFor="bot-f">Answers (at most)</label>
              <input id="bot-f" className="wf-input" type="number" min={1} max={10} value={s.maxFaq} onChange={e => set({ maxFaq: Number(e.target.value) })} />
              <small className="wf-hint">Several questions in one message count as one answer.</small>
            </div>
          </div>
          <div className="wf-conv-field" style={{ marginTop: 14 }}>
            <label>Details to collect (in this order; never one the lead already has)</label>
            <div className="wf-chips">
              {COLLECT.map(([k, l]) => (
                <button type="button" key={k} className={`wf-chip ${s.collect[k] !== false ? 'on' : ''}`} onClick={() => set({ collect: { ...s.collect, [k]: s.collect[k] === false } })}>
                  <i className={`fa-solid ${s.collect[k] !== false ? 'fa-check' : 'fa-xmark'}`} /> {l}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="wf-card wf-bot-card">
          <div className="wf-card-head"><span className="wf-head-ico"><i className="fa-solid fa-key" /></span><div><h3>What it understands and answers</h3><p>Keywords are separated by commas or new lines. Write Telugu words and Tanglish spellings too (fees entha, ఫీజు).</p></div></div>
          {s.intents.map(it => (
            <div key={it.key} className={`wf-bot-intent ${open === it.key ? 'open' : ''}`}>
              <button type="button" className="wf-bot-intent-head" onClick={() => setOpen(o => (o === it.key ? null : it.key))} aria-expanded={open === it.key}>
                <b>{it.label}</b>
                <span className="wf-muted">{it.keywords.slice(0, 6).join(', ')}{it.keywords.length > 6 ? ` +${it.keywords.length - 6}` : ''}</span>
                <i className={`fa-solid ${open === it.key ? 'fa-chevron-up' : 'fa-chevron-down'}`} />
              </button>
              {open === it.key && (
                <div className="wf-bot-intent-body">
                  <div className="wf-field">
                    <label>Keywords</label>
                    <textarea className="wf-textarea" rows={3} value={it.keywords.join(', ')} onChange={e => set({ intents: s.intents.map(x => (x.key === it.key ? { ...x, keywords: words(e.target.value) } : x)) })} />
                  </div>
                  {it.answers ? (
                    <div className="wf-field">
                      <label>Answer</label>
                      <textarea className="wf-textarea" rows={3} value={it.response} onChange={e => set({ intents: s.intents.map(x => (x.key === it.key ? { ...x, response: e.target.value } : x)) })} />
                      {PLACEHOLDERS[it.key] && <small className="wf-hint">Filled in from Website Content → Courses: {PLACEHOLDERS[it.key]}.</small>}
                    </div>
                  ) : (
                    <small className="wf-hint">
                      {it.key === 'placement' ? 'The answer depends on their graduation year — edit the two placement messages below.'
                        : it.key === 'counsellor' || it.key === 'negotiate' ? 'Goes straight to a counsellor (the workflow’s handover branch).'
                          : it.key === 'hr_job' ? 'Sends the HR message and adds them to HR enquiries — never an admission lead.'
                            : it.key === 'job_general' ? 'Asks whether they want training with placement support or a job with you.'
                              : 'A greeting shows the welcome menu.'}
                    </small>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="wf-card wf-bot-card">
          <div className="wf-card-head"><span className="wf-head-ico"><i className="fa-regular fa-message" /></span><div><h3>Messages</h3><p>The bot’s own words. Leave one empty to go back to the built-in text.</p></div></div>
          {MESSAGE_LABELS.map(([k, l, hint]) => (
            <div className="wf-field" key={k}>
              <label>{l}</label>
              <textarea className="wf-textarea" rows={k === 'greeting' || k.startsWith('placement') ? 4 : 2} value={s.messages[k] || ''} placeholder={s.defaults.messages[k]} onChange={e => set({ messages: { ...s.messages, [k]: e.target.value } })} />
              {hint && <small className="wf-hint">{hint}</small>}
            </div>
          ))}
          <div className="wf-field">
            <label>Menu options (at most 24 characters each — WhatsApp’s limit)</label>
            <div className="wf-bot-grid">
              {MENU.map(([k, l]) => (
                <div key={k}><small className="wf-muted">{l}</small><input className="wf-input" maxLength={24} value={s.menu[k] || ''} onChange={e => set({ menu: { ...s.menu, [k]: e.target.value } })} /></div>
              ))}
            </div>
          </div>
        </div>

        <div className="wf-card wf-bot-card">
          <div className="wf-card-head"><span className="wf-head-ico"><i className="fa-solid fa-graduation-cap" /></span><div><h3>Courses</h3><p>From Website Content → Courses (published ones). Fees, duration and syllabus come from there — the bot never makes them up.</p></div></div>
          {s.courses.map(c => (
            <div className="wf-bot-course" key={c.key}>
              <label className="wf-check-row" style={{ margin: 0 }}>
                <input type="checkbox" checked={c.enabled} onChange={e => set({ courses: s.courses.map(x => (x.key === c.key ? { ...x, enabled: e.target.checked } : x)) })} />
                <span><b>{c.name}</b><small>{[c.duration, c.fee && `fee ${c.fee}`].filter(Boolean).join(' · ') || 'No fee / duration on its course page yet'}</small></span>
              </label>
              <div className="wf-field" style={{ marginTop: 8 }}>
                <small className="wf-muted">Built in: {c.builtIn.join(', ')}</small>
                <input className="wf-input" placeholder="More words for this course (e.g. జావా, jfs)" value={c.keywords.join(', ')} onChange={e => set({ courses: s.courses.map(x => (x.key === c.key ? { ...x, keywords: words(e.target.value) } : x)) })} />
              </div>
            </div>
          ))}
          {!s.courses.length && <p className="wf-muted">No published course yet — add them in Website Content → Courses.</p>}
        </div>

        <div className="wf-card wf-bot-card">
          <div className="wf-card-head"><span className="wf-head-ico"><i className="fa-solid fa-briefcase" /></span><div><h3>HR team</h3><p>Told when someone asks for a job at your institute (Workflows → HR enquiries). Nobody picked: the admins.</p></div></div>
          <div className="wf-chips">
            {hrUsers.map(u => {
              const on = s.hrUserIds.includes(u._id);
              return <button type="button" key={u._id} className={`wf-chip ${on ? 'on' : ''}`} onClick={() => set({ hrUserIds: on ? s.hrUserIds.filter(x => x !== u._id) : [...s.hrUserIds, u._id] })}>{u.name}</button>;
            })}
          </div>
        </div>

        {err && <div className="wf-err">{err}</div>}
        {ok && <div className="wf-ok">{ok}</div>}
        <div className="wf-bot-save">
          <button className="wf-btn primary lg" disabled={busy || !dirty} onClick={save}><i className="fa-regular fa-floppy-disk" /> {busy ? 'Saving…' : 'Save'}</button>
          {dirty && <span className="wf-unsaved">Unsaved changes</span>}
        </div>
      </div>

      <div className="wf-bot-side">
        <div className="wf-card wf-bot-card">
          <div className="wf-card-head"><span className="wf-head-ico"><i className="fa-solid fa-flask" /></span><div><h3>Try it</h3><p>One message per line, as a student would send them. Nothing is sent.</p></div></div>
          <textarea className="wf-textarea" rows={5} value={tryText} onChange={e => setTryText(e.target.value)} aria-label="Messages to try" />
          <button className="wf-btn" style={{ marginTop: 8 }} onClick={tryIt}><i className="fa-solid fa-play" /> Try</button>
          {tryOut && (
            <div className="wf-bot-chat">
              {tryOut.map((t, i) => (
                <React.Fragment key={i}>
                  <div className="wf-bot-msg them">{t.text}</div>
                  {t.messages.map((m, j) => (
                    <div key={j} className="wf-bot-msg bot">
                      <span style={{ whiteSpace: 'pre-wrap' }}>{m.text}</span>
                      {m.options && <div className="wf-bot-opts">{m.options.map(o => <span key={o}>{o}</span>)}</div>}
                    </div>
                  ))}
                  <div className={`wf-bot-note ${t.outcome}`}>{t.outcome === 'continue' ? '↳' : t.outcome === 'hr' ? '💼 HR' : '🙋 Over to a counsellor'} · {t.reason}</div>
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdmissionBotTab;
