import React, { useEffect, useRef, useState } from 'react';
import { Step, Path, Condition, Options, Workflow, TriggerType, WfSettings, WorkflowRow, workflowApi } from '../../api/workflowApi';
import { waTemplateApi } from '../../api/whatsAppTemplateApi';
import {
  TRIGGERS, STEPS, BASE_VARS, DEMO_VARS, answerKeys, conditionFields, OPS, opsFor, FieldDef,
  PRIORITIES, CALL_OUTCOMES, DEMO_OUTCOMES, MEETING_TYPES, SAVE_TO, offsetText, newStep,
} from './meta';
import { numberSteps } from './tree';

/* ── Small inputs ─────────────────────────────────────────────────────── */

/** Textarea (or input) with clickable {{placeholder}} chips that insert at the cursor. */
export const VarText: React.FC<{ value: string; onChange: (v: string) => void; vars: { key: string; label: string }[]; rows?: number; single?: boolean; placeholder?: string }> = ({ value, onChange, vars, rows = 4, single, placeholder }) => {
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const insert = (k: string) => {
    const el = ref.current;
    const token = `{{${k}}}`;
    const v = value || '';
    if (!el) { onChange(v + token); return; }
    const a = el.selectionStart ?? v.length, b = el.selectionEnd ?? v.length;
    onChange(v.slice(0, a) + token + v.slice(b));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + token.length, a + token.length); });
  };
  return (
    <>
      {single
        ? <input ref={ref} className="wf-input" value={value || ''} placeholder={placeholder} onChange={e => onChange(e.target.value)} />
        : <textarea ref={ref} className="wf-textarea" rows={rows} value={value || ''} placeholder={placeholder} onChange={e => onChange(e.target.value)} />}
      <div className="wf-chips">{vars.map(v => <button type="button" key={v.key} className="wf-chip var" title={`Insert {{${v.key}}}`} onClick={() => insert(v.key)}>{v.label}</button>)}</div>
    </>
  );
};

/** Toggle chips for a multi-select; nothing selected means "any". */
export const MultiChips: React.FC<{ options: { value: string; label: string }[]; value: string[]; onChange: (v: string[]) => void; empty?: string }> = ({ options, value, onChange, empty }) => (
  <div>
    <div className="wf-chips">
      {options.map(o => {
        const on = value.includes(o.value);
        return <button type="button" key={o.value} className={`wf-chip ${on ? 'on' : ''}`} onClick={() => onChange(on ? value.filter(x => x !== o.value) : [...value, o.value])}>{o.label}</button>;
      })}
      {!options.length && <span className="wf-hint">Nothing to choose yet.</span>}
    </div>
    {empty && !value.length && <small className="wf-hint">{empty}</small>}
  </div>
);

/** Comma/Enter separated tags (keywords). */
const Tags: React.FC<{ value: string[]; onChange: (v: string[]) => void; placeholder?: string }> = ({ value, onChange, placeholder }) => {
  const [draft, setDraft] = React.useState('');
  const add = () => {
    const parts = draft.split(',').map(x => x.trim()).filter(Boolean);
    if (parts.length) onChange(Array.from(new Set([...value, ...parts])));
    setDraft('');
  };
  return (
    <div>
      <input className="wf-input" value={draft} placeholder={placeholder} onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } }} onBlur={add} />
      <div className="wf-chips">{value.map(k => <button type="button" key={k} className="wf-chip on" onClick={() => onChange(value.filter(x => x !== k))}>{k} ×</button>)}</div>
    </div>
  );
};

const Check: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }> = ({ checked, onChange, label, hint }) => (
  <label className="wf-check-row"><input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} /><span>{label}{hint && <small>{hint}</small>}</span></label>
);

const Field: React.FC<{ label: string; hint?: React.ReactNode; children: React.ReactNode }> = ({ label, hint, children }) => (
  <div className="wf-field"><label>{label}</label>{children}{hint && <small>{hint}</small>}</div>
);

/* ── Trigger ──────────────────────────────────────────────────────────── */
export const TriggerEditor: React.FC<{ wf: Workflow; onChange: (t: Workflow['trigger']) => void; options: Options | null }> = ({ wf, onChange, options }) => {
  const t = wf.trigger;
  const c = t.config || {};
  const set = (patch: Record<string, any>) => onChange({ ...t, config: { ...c, ...patch } });
  const list = (v: any): string[] => (Array.isArray(v) ? v : []);
  return (
    <>
      <Field label="Start this workflow when…">
        <select className="wf-select" value={t.type} onChange={e => onChange({ type: e.target.value as TriggerType, config: {} })}>
          {(Object.keys(TRIGGERS) as TriggerType[]).map(k => <option key={k} value={k}>{TRIGGERS[k].label}</option>)}
        </select>
        <small>{TRIGGERS[t.type].what}</small>
      </Field>

      {t.type === 'lead_created' && (
        <Field label="Only leads from these sources">
          <MultiChips options={(options?.sources || []).map(s => ({ value: s, label: s }))} value={list(c.sources)} onChange={v => set({ sources: v })} empty="None picked = every source." />
          <div className="wf-warn">Avoid double messages: if this workflow sends the welcome, switch off the old “WhatsApp welcome” on <a href="/lead-sources">Lead Sources</a>, and for <b>whatsapp</b> leads the old <a href="/qualification-settings">Qualification Questions</a> bot (or leave the whatsapp source out here).</div>
        </Field>
      )}
      {t.type === 'stage_changed' && (
        <Field label="When the lead moves into">
          <MultiChips options={(options?.stages || []).map(s => ({ value: s._id, label: s.name }))} value={list(c.stageIds)}
            onChange={v => {
              // Un-picking a stage drops its sub-stage picks.
              const subs: Record<string, string[]> = {};
              Object.entries(c.subStages || {}).forEach(([k, x]) => { if (v.includes(k) && list(x).length) subs[k] = list(x); });
              set({ stageIds: v, subStages: subs });
            }} />
          <small>Stage changes made by a workflow do not start other workflows (so they cannot loop).</small>
        </Field>
      )}
      {t.type === 'stage_changed' && list(c.stageIds).map(sid => {
        const subs = (options?.subStages || []).filter(x => x.stageId === sid && x.isActive);
        if (!subs.length) return null;
        const name = options?.stages.find(s => s._id === sid)?.name || 'this stage';
        const picked = list((c.subStages || {})[sid]);
        return (
          <Field key={sid} label={`Sub-stage in ${name}`}
            hint={picked.length ? `Starts when a counsellor sets ${name} → ${picked.map(x => subs.find(y => y._id === x)?.name || '?').join(' or ')} — also when the lead is already in ${name} and only the sub-stage changes.` : `None picked = any move into ${name}.`}>
            <MultiChips options={subs.map(x => ({ value: x._id, label: x.name }))} value={picked}
              onChange={v => set({ subStages: { ...(c.subStages || {}), [sid]: v } })} />
          </Field>
        );
      })}
      {t.type === 'message_received' && (
        <>
          <Field label="Which messages">
            <div className="wf-chips">
              <button type="button" className={`wf-chip ${c.match !== 'keywords' ? 'on' : ''}`} onClick={() => set({ match: 'any' })}>Any message</button>
              <button type="button" className={`wf-chip ${c.match === 'keywords' ? 'on' : ''}`} onClick={() => set({ match: 'keywords' })}>Contains a keyword</button>
            </div>
          </Field>
          {c.match === 'keywords' && (
            <>
              <Field label="Keywords" hint="Type and press Enter. Matches whole words in any language: “fee” matches “What is the fee?” but not “coffee”.">
                <Tags value={list(c.keywords)} onChange={v => set({ keywords: v })} placeholder="fee, fees, price…" />
              </Field>
              <Check checked={c.matchMode === 'exact'} onChange={v => set({ matchMode: v ? 'exact' : 'contains' })} label="The whole message must be the keyword" hint="For menu replies like “1”, “2”, “hi”." />
            </>
          )}
          <div className="wf-info">A message that answers a question a workflow asked goes to that workflow, not here. Keyword workflows win over “any message” ones; out-of-office replies still go out.</div>
        </>
      )}
      {t.type === 'demo_booked' && (
        <Field label="Meeting types">
          <MultiChips options={Object.entries(MEETING_TYPES).map(([value, label]) => ({ value, label }))} value={list(c.meetingTypes)} onChange={v => set({ meetingTypes: v })} empty="None picked = both." />
          <small>If the demo is moved, the reminders restart for the new time. If it is cancelled, they stop.</small>
        </Field>
      )}
      {t.type === 'demo_outcome' && (
        <Field label="Outcome">
          <MultiChips options={Object.entries(DEMO_OUTCOMES).map(([value, label]) => ({ value, label }))} value={list(c.outcomes)} onChange={v => set({ outcomes: v })} empty="None picked = any outcome." />
        </Field>
      )}
      {t.type === 'call_result' && (
        <Field label="Call outcome">
          <MultiChips options={Object.entries(CALL_OUTCOMES).map(([value, label]) => ({ value, label }))} value={list(c.outcomes)} onChange={v => set({ outcomes: v })} empty="None picked = any outcome." />
        </Field>
      )}
      {t.type !== 'manual' && (
        <Field label="When">
          <select className="wf-select" value={c.officeHours || 'any'} onChange={e => set({ officeHours: e.target.value })}>
            <option value="any">Any time</option>
            <option value="outside">{t.type === 'message_received' ? 'Only outside office hours (out-of-office reply)' : t.type === 'lead_created' ? 'Only outside office hours (after-hours leads)' : 'Only outside office hours'}</option>
            <option value="inside">Only during office hours</option>
          </select>
          <small>Office hours, Sundays and holidays are set on the Workflows page → Office hours.</small>
        </Field>
      )}
    </>
  );
};

/* ── Workflow settings ───────────────────────────────────────────────── */
export const SettingsEditor: React.FC<{ wf: Workflow; onChange: (patch: Partial<Workflow>) => void; options: Options | null }> = ({ wf, onChange, options }) => {
  const s = wf.settings;
  const set = (patch: Partial<WfSettings>) => onChange({ settings: { ...s, ...patch } });
  const cooldownHours = Math.round((s.cooldownMinutes || 0) / 60 * 10) / 10;
  return (
    <>
      <Field label="Description (for your team)">
        <textarea className="wf-textarea" rows={2} value={wf.description || ''} onChange={e => onChange({ description: e.target.value })} />
      </Field>
      <Field label="When may messages go out?">
        <select className="wf-select" value={s.sendWindow} onChange={e => set({ sendWindow: e.target.value as any })}>
          <option value="any">Any time</option>
          <option value="office_hours">Only in office hours (hold until the office opens)</option>
        </select>
        <small>Replies to something the person just sent always go straight away.</small>
      </Field>
      <Check checked={s.allowReentry} onChange={v => set({ allowReentry: v })} label="The same person can go through it again" hint="Off = once per person, ever. Keyword and out-of-office replies need this on." />
      {s.allowReentry && (
        <Field label="…but not more often than every" hint="0 = no limit (still never two at the same time).">
          <div className="wf-inline"><input className="wf-input" type="number" min={0} step={0.5} value={cooldownHours} onChange={e => set({ cooldownMinutes: Math.round(Number(e.target.value || 0) * 60) })} /><span className="none wf-muted">hours</span></div>
        </Field>
      )}
      <Check checked={s.stopOnReply} onChange={v => set({ stopOnReply: v })} label="Stop when they reply" hint="For follow-up sequences: a message from them ends the sequence." />
      <Check checked={s.runWhenHumanTakenOver} onChange={v => set({ runWhenHumanTakenOver: v })} label="Also run when a counsellor has taken over the chat" hint="Normally a workflow stays quiet once someone replies by hand. Turn on for out-of-office replies." />
      <Field label="Most automatic messages per person from this workflow" hint="0 = no limit of its own. Applies when Conversation control is on (Workflows → Conversations), where the limit for all workflows together is set too.">
        <div className="wf-inline">
          <input className="wf-input" type="number" min={0} max={100} value={s.maxMessages || 0} onChange={e => set({ maxMessages: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} />
          <span className="none wf-muted">messages</span>
        </div>
      </Field>
      <Field label="Stop when the lead reaches these stages">
        <MultiChips options={(options?.stages || []).map(x => ({ value: x._id, label: x.name }))} value={s.stopStageIds || []} onChange={v => set({ stopStageIds: v })} empty="e.g. Enrolled, Lost." />
      </Field>
      {(options?.subStages || []).some(x => x.isActive) && (
        <Field label="…or these sub-stages" hint="e.g. stop the CNA follow-ups once the counsellor sets Contacted → Interested.">
          <MultiChips options={(options?.subStages || []).filter(x => x.isActive).map(x => ({ value: x._id, label: `${options?.stages.find(st => st._id === x.stageId)?.name || '?'} → ${x.name}` }))}
            value={s.stopSubStageIds || []} onChange={v => set({ stopSubStageIds: v })} />
        </Field>
      )}
    </>
  );
};

/* ── Conditions (inside a path) ──────────────────────────────────────── */
const ValueInput: React.FC<{ def?: FieldDef; cond: Condition; onChange: (v: any) => void; options: Options | null }> = ({ def, cond, onChange, options }) => {
  if (['empty', 'not_empty'].includes(cond.op)) return null;
  const v = Array.isArray(cond.value) ? cond.value[0] || '' : cond.value || '';
  const select = (opts: { value: string; label: string }[]) => (
    <select className="wf-select" value={v} onChange={e => onChange(e.target.value)}>
      <option value="">Choose…</option>
      {opts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
  switch (def?.kind) {
    case 'stage': return select((options?.stages || []).map(s => ({ value: s._id, label: s.name })));
    case 'substage': return select((options?.subStages || []).filter(x => x.isActive || x._id === v).map(x => ({ value: x._id, label: `${options?.stages.find(s => s._id === x.stageId)?.name || '?'} → ${x.name}` })));
    case 'source': return select((options?.sources || []).map(s => ({ value: s, label: s })));
    case 'priority': return select(PRIORITIES.map(p => ({ value: p, label: p })));
    case 'yesno': return select([{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]);
    case 'outcome': return select(Object.entries(CALL_OUTCOMES).map(([value, label]) => ({ value, label })));
    case 'demo': return select([...Object.entries(DEMO_OUTCOMES), ['scheduled', 'Scheduled']].map(([value, label]) => ({ value, label })));
    case 'user': return select((options?.users || []).map(u => ({ value: u._id, label: u.name })));
    default: return <input className="wf-input" type={def?.kind === 'number' ? 'number' : 'text'} value={v} placeholder="value" onChange={e => onChange(e.target.value)} list={def?.kind === 'course' ? 'wf-courses' : undefined} />;
  }
};

export const PathEditor: React.FC<{ path: Path; steps: Step[]; onChange: (p: Path) => void; options: Options | null; isLast: boolean }> = ({ path, steps, onChange, options, isLast }) => {
  const fields = conditionFields(steps);
  const [customKey, setCustomKey] = React.useState('');
  const setCond = (i: number, patch: Partial<Condition>) => onChange({ ...path, conditions: path.conditions.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const keys = answerKeys(steps);
  return (
    <>
      <Field label="Path name"><input className="wf-input" value={path.name} onChange={e => onChange({ ...path, name: e.target.value })} /></Field>
      {!path.conditions.length
        ? <div className="wf-info">No conditions: everyone who did not match an earlier path goes here.{!isLast && ' Paths are checked left to right, so keep this one last.'}</div>
        : (
          <Field label="Go this way when">
            <div className="wf-chips" style={{ marginBottom: 8 }}>
              <button type="button" className={`wf-chip ${path.match === 'all' ? 'on' : ''}`} onClick={() => onChange({ ...path, match: 'all' })}>All conditions</button>
              <button type="button" className={`wf-chip ${path.match === 'any' ? 'on' : ''}`} onClick={() => onChange({ ...path, match: 'any' })}>Any condition</button>
            </div>
          </Field>
        )}
      {path.conditions.map((c, i) => {
        const def = fields.find(f => f.key === c.field);
        return (
          <div className="wf-cond" key={i}>
            <div className="wf-inline">
              <select className="wf-select" value={def ? c.field : (c.field.startsWith('custom.') ? c.field : '')} onChange={e => setCond(i, { field: e.target.value, value: '', op: 'is' })}>
                <option value="">Choose what to check…</option>
                {Array.from(new Set(fields.map(f => f.group))).map(g => (
                  <optgroup key={g} label={g}>{fields.filter(f => f.group === g).map(f => <option key={f.key} value={f.key}>{f.label}</option>)}</optgroup>
                ))}
                {c.field.startsWith('custom.') && !def && <option value={c.field}>Field: {c.field.slice(7)}</option>}
              </select>
              <button type="button" className="wf-x none" title="Remove condition" onClick={() => onChange({ ...path, conditions: path.conditions.filter((_, j) => j !== i) })}><i className="fa-solid fa-xmark" /></button>
            </div>
            <div className="wf-inline">
              <select className="wf-select" value={c.op} onChange={e => setCond(i, { op: e.target.value })}>
                {opsFor(def?.kind || 'text').map(o => <option key={o} value={o}>{OPS[o]}</option>)}
              </select>
              <ValueInput def={def} cond={c} options={options} onChange={v => setCond(i, { value: v })} />
            </div>
          </div>
        );
      })}
      <div className="wf-row">
        <button type="button" className="wf-btn sm" onClick={() => onChange({ ...path, conditions: [...path.conditions, { field: keys[0] ? `answer.${keys[0]}` : '', op: 'is', value: '' }] })}><i className="fa-solid fa-plus" /> Condition</button>
        <input className="wf-input" style={{ width: 150 }} placeholder="custom field name" value={customKey} onChange={e => setCustomKey(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))} />
        <button type="button" className="wf-btn sm" disabled={!customKey} onClick={() => { onChange({ ...path, conditions: [...path.conditions, { field: `custom.${customKey}`, op: 'is', value: '' }] }); setCustomKey(''); }}>+ Lead field</button>
      </div>
      <datalist id="wf-courses">{(options?.courses || []).map(c => <option key={c} value={c} />)}</datalist>
      <Check
        checked={path.steps[path.steps.length - 1]?.type === 'stop'}
        onChange={v => {
          const last = path.steps[path.steps.length - 1];
          if (v && last?.type !== 'stop') onChange({ ...path, steps: [...path.steps, newStep('stop')] });
          if (!v && last?.type === 'stop') onChange({ ...path, steps: path.steps.slice(0, -1) });
        }}
        label="Don't continue after this path"
        hint="Off: when this path's steps are done, the person carries on with the steps where all paths join. On: the workflow ends at the end of this path."
      />
    </>
  );
};

/* ── Steps ────────────────────────────────────────────────────────────── */
/** A PDF-header template sends its own brochure; a step may send a different PDF instead. */
const PdfOverride: React.FC<{ t: Options['templates'][number]; value: { documentUrl?: string; fileName?: string }; onChange: (p: { documentUrl?: string; fileName?: string }) => void }> = ({ t, value, onChange }) => {
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const upload = async (f?: File) => {
    if (!f) return;
    setBusy(true); setErr('');
    try { const r = await waTemplateApi.uploadPdf(f); onChange({ documentUrl: r.url, fileName: value.fileName || r.fileName }); }
    catch (e: any) { setErr(e?.response?.data?.message || e.message || 'Upload failed'); }
    setBusy(false);
  };
  return (
    <div className="wf-field">
      <label>PDF</label>
      {!value.documentUrl && (t.hasDocument
        ? <div className="wf-info">Sends the template's PDF: <b>{t.fileName || 'document.pdf'}</b>. Upload another below to send a different one from this step.</div>
        : <div className="wf-warn">This template has no PDF stored — upload one here (or edit the template).</div>)}
      <div className="wf-row">
        <button type="button" className="wf-btn sm" disabled={busy} onClick={() => fileRef.current?.click()}><i className="fa-solid fa-file-arrow-up" /> {busy ? 'Uploading…' : value.documentUrl ? 'Replace PDF' : 'Use a different PDF'}</button>
        <input ref={fileRef} type="file" accept="application/pdf,.pdf" style={{ display: 'none' }} onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} />
        {value.documentUrl && <><a className="wf-small" href={value.documentUrl} target="_blank" rel="noreferrer">Open ↗</a><button type="button" className="wf-btn sm ghost" onClick={() => onChange({ documentUrl: '', fileName: '' })}>Use the template's PDF</button></>}
      </div>
      {value.documentUrl && <input className="wf-input" style={{ marginTop: 6 }} placeholder="File name people see" value={value.fileName || ''} onChange={e => onChange({ fileName: e.target.value })} />}
      {err && <div className="wf-err">{err}</div>}
    </div>
  );
};

const TemplatePicker: React.FC<{ templateId: string; values: string[]; buttonParam?: string; pdf?: { documentUrl?: string; fileName?: string }; onChange: (p: { templateId?: string; values?: string[]; buttonParam?: string; documentUrl?: string; fileName?: string }) => void; options: Options | null; vars: { key: string; label: string }[] }> = ({ templateId, values, buttonParam, pdf, onChange, options, vars }) => {
  const tpls = options?.templates || [];
  const t = tpls.find(x => x._id === templateId);
  return (
    <>
      <select className="wf-select" value={templateId || ''} onChange={e => {
        const nt = tpls.find(x => x._id === e.target.value);
        onChange({ templateId: e.target.value, values: Array.from({ length: nt?.variables || 0 }, (_, i) => values[i] || (i === 0 ? '{{first_name}}' : '')) });
      }}>
        <option value="">Choose a template…</option>
        {tpls.filter(x => x.status === 'APPROVED').map(x => <option key={x._id} value={x._id}>{x.name} · {x.category.toLowerCase()} · {x.language}</option>)}
        {tpls.some(x => x.status !== 'APPROVED') && <optgroup label="Not approved by Meta yet">{tpls.filter(x => x.status !== 'APPROVED').map(x => <option key={x._id} value={x._id} disabled>{x.name} ({x.status.toLowerCase()})</option>)}</optgroup>}
      </select>
      {!tpls.length && <small className="wf-hint">No templates yet — create them on <a href="/admin/whatsapp-templates">WhatsApp Templates</a> and wait for Meta's approval.</small>}
      {t && (
        <>
          <div className="wf-tpl">{t.body}</div>
          {t.category === 'MARKETING' && <div className="wf-warn">Marketing template: Meta may hold back marketing messages to people who get many of them, and they cost more (≈ ₹0.80 vs ≈ ₹0.12 for utility).</div>}
          {Array.from({ length: t.variables }, (_, i) => (
            <div className="wf-field" key={i}>
              <label>{`{{${i + 1}}}`}</label>
              <VarText single value={values[i] || ''} vars={vars} onChange={v => { const nv = [...values]; nv[i] = v; onChange({ values: nv }); }} />
            </div>
          ))}
          {t.hasUrlButton && <Field label="Button link ending" hint="The part that replaces {{1}} in the template's button URL."><VarText single value={buttonParam || ''} vars={vars} onChange={v => onChange({ buttonParam: v })} /></Field>}
          {t.headerFormat === 'DOCUMENT' && pdf && <PdfOverride t={t} value={pdf} onChange={p => onChange(p)} />}
        </>
      )}
    </>
  );
};

/** WhatsApp's own limits for a question's options (Meta, not ours). */
export const OPTION_LIMITS = { buttons: { max: 3, label: 20, detail: 200 }, list: { max: 10, label: 24, detail: 72 }, numbered: { max: 10, label: 200, detail: 0 } } as const;

/** Roughly what the person sees on WhatsApp for a question. */
const QuestionPreview: React.FC<{ c: Record<string, any> }> = ({ c }) => {
  const opts: string[] = (c.options || []).map((o: string) => String(o || '').trim());
  const details: string[] = c.optionDetails || [];
  const rows = opts.map((label, i) => ({ label, detail: String(details[i] || '').trim() })).filter(r => r.label);
  const q = String(c.question || '').trim() || 'Your question';
  const withDetails = rows.filter(r => r.detail);
  return (
    <div className="wf-wa-preview" aria-label="WhatsApp preview">
      <div className="wf-wa-bubble">
        <div className="wf-wa-text">
          {q}
          {c.answerType === 'numbered' && rows.length > 0 && <>{'\n\n'}{rows.map((r, i) => `${i + 1}. ${r.label}`).join('\n')}{'\n\n'}Reply with the number.</>}
          {c.answerType === 'buttons' && withDetails.length > 0 && <>{'\n\n'}{withDetails.map(r => `• ${r.label}: ${r.detail}`).join('\n')}</>}
        </div>
        {c.answerType === 'list' && <div className="wf-wa-btn"><i className="fa-solid fa-list-ul" /> {c.listButton || 'Choose'}</div>}
      </div>
      {c.answerType === 'buttons' && rows.map(r => <div key={r.label} className="wf-wa-btn solo">{r.label.slice(0, 20)}</div>)}
      {c.answerType === 'list' && (
        <div className="wf-wa-list">
          {rows.map(r => <div key={r.label} className="wf-wa-row"><b>{r.label.slice(0, 24)}</b>{r.detail && <small>{r.detail.slice(0, 72)}</small>}</div>)}
        </div>
      )}
    </div>
  );
};

export const StepEditor: React.FC<{ step: Step; wf: Workflow; onChange: (s: Step) => void; options: Options | null; onBranchByAnswer?: () => void; branchedByAnswer?: boolean }> = ({ step, wf, onChange, options, onBranchByAnswer, branchedByAnswer }) => {
  const c = step.config || {};
  const set = (patch: Record<string, any>) => onChange({ ...step, config: { ...c, ...patch } });
  const isDemo = wf.trigger.type === 'demo_booked' || wf.trigger.type === 'demo_outcome';
  const vars = [...BASE_VARS, ...(isDemo ? DEMO_VARS : []), ...answerKeys(wf.steps).map(k => ({ key: `answer.${k}`, label: `Answer: ${k}` }))];
  const firstContact = wf.trigger.type === 'lead_created' || wf.trigger.type === 'stage_changed' || isDemo || wf.trigger.type === 'call_result';

  switch (step.type) {
    case 'send_message': return (
      <>
        <Field label="Message"><VarText value={c.text} vars={vars} rows={5} onChange={v => set({ text: v })} /></Field>
        {firstContact && <div className="wf-warn">WhatsApp only delivers free text to people who messaged you in the last 24 hours. For everyone else, pick a fallback template below (or use “Send template” instead).</div>}
        <Field label="Fallback template (when the 24-hour window is closed)">
          <TemplatePicker templateId={c.fallbackTemplateId || ''} values={c.fallbackValues || []} options={options} vars={vars}
            onChange={p => set({ ...(p.templateId !== undefined ? { fallbackTemplateId: p.templateId } : {}), ...(p.values ? { fallbackValues: p.values } : {}) })} />
        </Field>
      </>
    );
    case 'send_template': return (
      <Field label="Template"><TemplatePicker templateId={c.templateId} values={c.values || []} buttonParam={c.buttonParam} pdf={{ documentUrl: c.documentUrl, fileName: c.fileName }} options={options} vars={vars} onChange={p => set(p)} /></Field>
    );
    case 'send_media': {
      const source = c.kind === 'image' ? 'link' : (c.source || 'link');
      const brochures = options?.brochures || [];
      const ready = brochures.filter(b => b.url && (source !== 'all_courses' || b.published));
      const relative = ready.some(b => !/^https:\/\//i.test(b.url));
      return (
        <>
          <Field label="Type">
            <select className="wf-select" value={c.kind || 'document'} onChange={e => set({ kind: e.target.value, ...(e.target.value === 'image' ? { source: 'link' } : {}) })}><option value="document">PDF / document</option><option value="image">Image</option></select>
          </Field>
          {c.kind !== 'image' && (
            <Field label="Which file">
              <div className="wf-chips">
                {[['link', 'A link'], ['course', 'One course’s brochure'], ['all_courses', 'Every course’s brochure']].map(([v, l]) => (
                  <button type="button" key={v} className={`wf-chip ${source === v ? 'on' : ''}`} onClick={() => set({ source: v })}>{l}</button>
                ))}
              </div>
            </Field>
          )}
          {source === 'link' && (
            <>
              <Field label="Public link (https)" hint="Upload the brochure somewhere public (Google Drive “anyone with the link” does NOT work — use your website or storage link that opens the file directly).">
                <input className="wf-input" value={c.url || ''} placeholder="https://…/brochure.pdf" onChange={e => set({ url: e.target.value.trim() })} />
              </Field>
              {c.kind !== 'image' && <Field label="File name they see"><input className="wf-input" value={c.fileName || ''} placeholder="Brochure.pdf" onChange={e => set({ fileName: e.target.value })} /></Field>}
            </>
          )}
          {source === 'course' && (
            <Field label="Course" hint="Its brochure link from Website Content → Courses — replace the PDF there and this sends the new one.">
              <select className="wf-select" value={c.courseKey || ''} onChange={e => set({ courseKey: e.target.value })}>
                <option value="">Choose…</option>
                {brochures.map(b => <option key={b.key} value={b.key} disabled={!b.url}>{b.name}{b.url ? '' : ' — no brochure yet'}</option>)}
              </select>
            </Field>
          )}
          {source === 'all_courses' && (
            <div className="wf-info">
              <b>{ready.length} brochure{ready.length === 1 ? '' : 's'} will go, one message each:</b> {ready.map(b => b.name).join(', ') || 'none yet'}.
              {' '}It sends every course that is published on the website and has a brochure (Website Content → Courses), so a new or replaced brochure is picked up by itself.
            </div>
          )}
          {source !== 'link' && relative && (
            <Field label="Your website address" hint="Some brochure links are short (like /brochures/java.pdf). WhatsApp needs the full link, so this is put in front of them.">
              <input className="wf-input" value={c.siteBase || ''} placeholder="https://www.yourwebsite.com" onChange={e => set({ siteBase: e.target.value.trim() })} />
            </Field>
          )}
          <Field label="Caption" hint={source !== 'link' ? '{{course}} becomes the course name.' : undefined}><VarText single value={c.caption || ''} vars={vars} onChange={v => set({ caption: v })} /></Field>
          <div className="wf-warn">Files go only inside the 24-hour window (after they messaged you) — e.g. right after they tap your template’s button (“Wait for their reply”).</div>
        </>
      );
    }
    case 'admission_bot': return (
      <>
        <div className="wf-info">
          <b>One turn per message.</b> The bot reads their message with your keywords (English, Telugu, Tanglish — no AI), answers what it can in one message, asks for the next detail you still need (course, graduation year, qualification, online/offline, name — never one the lead already has) and remembers the chat.
          {' '}Keywords, answers, the placement cutoff year, limits and the HR team are in <a href="/workflows?tab=bot">Workflows → Admission bot</a>.
        </div>
        <Field label="What happens next" hint="Add a Paths step after this one: “Answer: bot_outcome” is handover (over to a counsellor), limit (message limit reached), hr (a job at your institute — already in HR enquiries), or continue.">
          <div className="wf-chips">{['handover', 'limit', 'hr', 'continue'].map(x => <span key={x} className="wf-chip">{x}</span>)}</div>
        </Field>
      </>
    );
    case 'welcome_check': return (
      <>
        <div className="wf-info">
          <b>The welcome goes on only when:</b> the number is a valid WhatsApp number, they have not sent STOP, the lead is not marked do-not-contact, no counsellor is handling the chat, and this lead has not had the welcome before.
          It is recorded on the lead (started → completed, template sent, brochures sent), so a lead update or a reply never sends it again. To send it again on purpose, use <b>Run again</b> on the lead’s run (Runs).
        </div>
        <Check checked={c.skipDuplicates !== false} onChange={v => set({ skipDuplicates: v })} label="Skip duplicate leads" hint="When an earlier lead already has this number, this one gets no welcome." />
      </>
    );
    case 'wait_reply': {
      const btns: string[] = Array.isArray(c.buttons) ? c.buttons : [];
      return (
        <>
          <Field label="Wait for" hint="Type your template’s button text exactly (e.g. Send me the brochures). Leave it empty to go on with any reply. Other messages meanwhile go to your other workflows (e.g. the admission bot).">
            {btns.map((b, i) => (
              <div className="wf-opt-row" key={i}>
                <span className="n">{i + 1}.</span>
                <input className="wf-input" value={b} maxLength={25} aria-label={`Button ${i + 1}`} onChange={e => set({ buttons: btns.map((x, j) => (j === i ? e.target.value : x)) })} />
                <button type="button" className="wf-x" aria-label={`Remove button ${i + 1}`} onClick={() => set({ buttons: btns.filter((_, j) => j !== i) })}><i className="fa-solid fa-xmark" /></button>
              </div>
            ))}
            {btns.length < 3 && <button type="button" className="wf-btn sm" onClick={() => set({ buttons: [...btns, ''] })}><i className="fa-solid fa-plus" /> Button text</button>}
            {!btns.length && <small className="wf-hint">No button: any reply goes on.</small>}
          </Field>
          <Field label="If they don't reply within">
            <div className="wf-inline">
              <input className="wf-input" type="number" min={1} max={720} value={c.timeoutHours || 72} onChange={e => set({ timeoutHours: Number(e.target.value) })} />
              <span className="none wf-muted">hours</span>
              <select className="wf-select" value={c.onTimeout || 'continue'} onChange={e => set({ onTimeout: e.target.value })}>
                <option value="continue">continue</option>
                <option value="stop">stop the workflow</option>
              </select>
            </div>
          </Field>
          <Field label="Save the reply as (optional)" hint="Then {{answer.name}} works in messages and paths.">
            <input className="wf-input" value={c.key || ''} placeholder="brochure_tap" onChange={e => set({ key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^[^a-z]+/, '') })} />
          </Field>
        </>
      );
    }
    case 'ask_question': {
      const opts: string[] = Array.isArray(c.options) ? c.options : [];
      const details: string[] = Array.isArray(c.optionDetails) ? c.optionDetails : [];
      const kind = (c.answerType === 'buttons' || c.answerType === 'list' || c.answerType === 'numbered') ? c.answerType as keyof typeof OPTION_LIMITS : null;
      const lim = kind ? OPTION_LIMITS[kind] : null;
      const setOptions = (o: string[], d: string[]) => set({ options: o, optionDetails: d });
      const hint = kind === 'buttons' ? 'A button shows at most 20 characters (WhatsApp limit). Need more? Write it in “More about it” — it is shown in the message above the buttons.'
        : kind === 'list' ? 'A list option shows at most 24 characters (WhatsApp limit), with up to 72 more characters under it in “More about it”.'
        : 'Sent as a numbered message — no short-text limit (up to 200 characters each). They reply with the number or the words.';
      return (
        <>
          <Field label="Question"><VarText value={c.question} vars={vars} rows={3} onChange={v => set({ question: v })} /></Field>
          <Field label="Answer name" hint="Used as {{answer.name}} in messages and in path conditions. Letters, numbers, _ only.">
            <input className="wf-input" value={c.key || ''} placeholder="passout_year" onChange={e => set({ key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^[^a-z]+/, '') })} />
          </Field>
          <Field label="How they answer">
            <div className="wf-chips">
              {[['buttons', 'Buttons (up to 3)'], ['list', 'List (up to 10)'], ['numbered', 'Numbered options (long text)'], ['text', 'Typed answer']].map(([v, l]) => (
                <button type="button" key={v} className={`wf-chip ${(c.answerType || 'text') === v ? 'on' : ''}`}
                  onClick={() => { const n = v === 'buttons' ? 3 : 10; set({ answerType: v, options: v === 'text' ? [] : opts.length ? opts.slice(0, n) : ['', ''], optionDetails: v === 'text' ? [] : details.slice(0, n) }); }}>{l}</button>
              ))}
            </div>
          </Field>
          {kind && lim && (
            <Field label="Options" hint={hint}>
              {opts.map((o, i) => (
                <div className="wf-opt-block" key={i}>
                  <div className="wf-opt-row">
                    <span className="n">{i + 1}.</span>
                    <input className="wf-input" value={o} maxLength={lim.label} aria-label={`Option ${i + 1}`}
                      onChange={e => setOptions(opts.map((x, j) => (j === i ? e.target.value : x)), details)} />
                    <span className={`wf-count ${o.length >= lim.label ? 'full' : ''}`}>{o.length}/{lim.label}</span>
                    <button type="button" className="wf-x" aria-label={`Remove option ${i + 1}`} onClick={() => setOptions(opts.filter((_, j) => j !== i), details.filter((_, j) => j !== i))}><i className="fa-solid fa-xmark" /></button>
                  </div>
                  {lim.detail > 0 && (
                    <input className="wf-input wf-opt-detail" value={details[i] || ''} maxLength={lim.detail} aria-label={`More about option ${i + 1}`}
                      placeholder={kind === 'list' ? 'More about it (shown under the option, optional)' : 'More about it (shown in the message, optional)'}
                      onChange={e => { const d = opts.map((_, j) => details[j] || ''); d[i] = e.target.value; setOptions(opts, d); }} />
                  )}
                </div>
              ))}
              {opts.length < lim.max && <button type="button" className="wf-btn sm" onClick={() => setOptions([...opts, ''], [...opts.map((_, j) => details[j] || ''), ''])}><i className="fa-solid fa-plus" /> Option</button>}
              {kind === 'list' && <div className="wf-field" style={{ marginTop: 10 }}><label>List button text</label><input className="wf-input" maxLength={20} value={c.listButton || ''} placeholder="Choose" onChange={e => set({ listButton: e.target.value })} /></div>}
              <QuestionPreview c={c} />
              {onBranchByAnswer && opts.some(o => o.trim()) && (
                <button type="button" className="wf-btn sm wf-branch-btn" onClick={onBranchByAnswer}>
                  <i className="fa-solid fa-code-branch" /> {branchedByAnswer ? 'Update the paths for each option' : 'Make a path for each option'}
                </button>
              )}
              {onBranchByAnswer && opts.some(o => o.trim()) && <small className="wf-hint">{branchedByAnswer ? 'Adds a path for any new option; paths you already built stay as they are.' : 'Adds a Paths step right after this question, with one path per option — then add what each option should do.'}</small>}
            </Field>
          )}
          <Field label="Save the answer on the lead">
            <select className="wf-select" value={String(c.saveTo || '').startsWith('custom.') ? 'custom' : c.saveTo || ''} onChange={e => set({ saveTo: e.target.value === 'custom' ? 'custom.' : e.target.value })}>
              {Object.entries(SAVE_TO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              <option value="custom">A lead field (custom)…</option>
            </select>
            {String(c.saveTo || '').startsWith('custom.') && <input className="wf-input" style={{ marginTop: 6 }} placeholder="field name, e.g. city" value={String(c.saveTo).slice(7)} onChange={e => set({ saveTo: `custom.${e.target.value.replace(/[^a-zA-Z0-9_]/g, '')}` })} />}
          </Field>
          <Field label="If they don't answer within">
            <div className="wf-inline">
              <input className="wf-input" type="number" min={1} max={720} value={c.timeoutHours || 24} onChange={e => set({ timeoutHours: Number(e.target.value) })} />
              <span className="none wf-muted">hours</span>
              <select className="wf-select" value={c.onTimeout || 'continue'} onChange={e => set({ onTimeout: e.target.value })}>
                <option value="continue">continue (answer stays empty)</option>
                <option value="stop">stop the workflow</option>
              </select>
            </div>
          </Field>
          {c.answerType !== 'text' && <Check checked={c.acceptOther !== false} onChange={v => set({ acceptOther: v })} label="Keep their own words if they type something else twice" hint="Off = save nothing and move on." />}
          {c.answerType !== 'text' && (
            <>
              <Check checked={Number(c.keepOpenDays) > 0} onChange={v => set({ keepOpenDays: v ? 7 : 0 })}
                label="Keep this list open after the workflow ends"
                hint="They can tap another option later (or the same one again) and get what it sends — e.g. a menu of brochures." />
              {Number(c.keepOpenDays) > 0 && (
                <div className="wf-nested">
                  <Field label="Keep it open for">
                    <div className="wf-inline">
                      <input className="wf-input" type="number" min={1} max={30} value={c.keepOpenDays} onChange={e => set({ keepOpenDays: Math.min(30, Math.max(1, Number(e.target.value) || 1)) })} />
                      <span className="none wf-muted">days after their last tap</span>
                    </div>
                  </Field>
                  <Check checked={!!c.resendMenu} onChange={v => set({ resendMenu: v })} label="Send the list again after each choice" hint="Off = the list they already have keeps working, nothing extra is sent." />
                </div>
              )}
            </>
          )}
          {firstContact && <div className="wf-info">If they have not messaged you in the last 24 hours, the workflow first waits for any message from them (e.g. a tap on a button in your welcome template), then asks.</div>}
        </>
      );
    }
    case 'ai_reply': return (
      <>
        <Field label="Knowledge sheet" hint="Everything the AI may answer from: courses, fees, timings, duration, placements, address, how to book a demo. It will not answer anything that is not here.">
          <textarea className="wf-textarea" rows={10} value={c.knowledge || ''} onChange={e => set({ knowledge: e.target.value })} />
        </Field>
        <Field label="Extra instructions (optional)"><textarea className="wf-textarea" rows={2} value={c.instructions || ''} placeholder="e.g. Always invite them to a free demo." onChange={e => set({ instructions: e.target.value })} /></Field>
        <Field label="When the AI is not sure, send"><VarText value={c.handoffMessage || ''} vars={vars} rows={2} onChange={v => set({ handoffMessage: v })} /></Field>
        <Check checked={c.pauseBot !== false} onChange={v => set({ pauseBot: v })} label="Then pause automatic replies for this chat" hint="The counsellor is notified and answers by hand." />
        <div className="wf-info">AI cost is roughly ₹0.10–0.50 per conversation.</div>
      </>
    );
    case 'wait': return (
      <>
        <Field label="Wait">
          <div className="wf-inline">
            <input className="wf-input" type="number" min={1} value={c.amount || 1} onChange={e => set({ amount: Number(e.target.value) })} />
            <select className="wf-select" value={c.unit || 'hours'} onChange={e => set({ unit: e.target.value })}><option value="minutes">minutes</option><option value="hours">hours</option><option value="days">days</option></select>
          </div>
        </Field>
        <Check checked={!!c.officeHoursOnly} onChange={v => set({ officeHoursOnly: v })} label="If that lands outside office hours, wait until the office opens" />
      </>
    );
    case 'wait_office': return (
      <>
        <Field label="Then wait a little longer (optional)" hint="Minutes after opening, e.g. 15 so the team is settled. 0 = right at opening.">
          <div className="wf-inline"><input className="wf-input" type="number" min={0} value={c.afterMinutes ?? 0} onChange={e => set({ afterMinutes: Math.max(0, Number(e.target.value) || 0) })} /><span className="none wf-muted">minutes after opening</span></div>
        </Field>
        <div className="wf-info">If the office is already open when someone reaches this step, they go straight on. Sundays and holidays follow your office hours.</div>
      </>
    );
    case 'wait_until': {
      const m = Number(c.offsetMinutes) || 0;
      const unit = Math.abs(m) % 1440 === 0 && m !== 0 ? 1440 : Math.abs(m) % 60 === 0 && m !== 0 ? 60 : 1;
      const amount = Math.abs(m) / unit;
      const setOff = (a: number, u: number, sign: number) => set({ offsetMinutes: sign * Math.abs(a) * u });
      return (
        <>
          <Field label="Wait until" hint={`= ${offsetText(m)}. If that time has already passed (demo booked late), this step is skipped — no late reminders.`}>
            <div className="wf-inline">
              <input className="wf-input" type="number" min={0} value={amount} onChange={e => setOff(Number(e.target.value), unit, m > 0 ? 1 : -1)} />
              <select className="wf-select" value={unit} onChange={e => setOff(amount, Number(e.target.value), m > 0 ? 1 : -1)}><option value={1}>minutes</option><option value={60}>hours</option><option value={1440}>days</option></select>
              <select className="wf-select" value={m > 0 ? 1 : -1} onChange={e => setOff(amount, unit, Number(e.target.value))}><option value={-1}>before</option><option value={1}>after</option></select>
            </div>
          </Field>
          {wf.trigger.type !== 'demo_booked' && <div className="wf-warn">This step only works when the trigger is “Demo booked”.</div>}
        </>
      );
    }
    case 'update_lead': return (
      <>
        <Field label="Move to stage">
          <select className="wf-select" value={c.stageId || ''} onChange={e => set({ stageId: e.target.value, subStageId: '' })}>
            <option value="">Leave as is</option>
            {(options?.stages || []).filter(s => s.isActive).map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
          </select>
          <small>Uses the normal stage rules (milestones, history). Does not start other “stage changed” workflows.</small>
        </Field>
        {c.stageId && (options?.subStages || []).some(x => x.stageId === c.stageId && x.isActive) && (
          <Field label="Sub-stage" hint="If the lead is already in this stage, only the sub-stage changes.">
            <select className="wf-select" value={c.subStageId || ''} onChange={e => set({ subStageId: e.target.value })}>
              <option value="">None</option>
              {(options?.subStages || []).filter(x => x.stageId === c.stageId && x.isActive).map(x => <option key={x._id} value={x._id}>{x.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="Priority">
          <select className="wf-select" value={c.priority || ''} onChange={e => set({ priority: e.target.value })}>
            <option value="">Leave as is</option>{PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </Field>
        <Field label="Set a field">
          <div className="wf-inline">
            <select className="wf-select" value={String(c.field || '').startsWith('custom.') ? 'custom' : c.field || ''} onChange={e => set({ field: e.target.value === 'custom' ? 'custom.' : e.target.value })}>
              <option value="">—</option><option value="email">Email</option><option value="name">Name</option><option value="course">Add course interest</option><option value="passout_year">Passout year</option><option value="custom">Custom field…</option>
            </select>
            {String(c.field || '').startsWith('custom.') && <input className="wf-input" placeholder="field name" value={String(c.field).slice(7)} onChange={e => set({ field: `custom.${e.target.value.replace(/[^a-zA-Z0-9_]/g, '')}` })} />}
          </div>
          {c.field && <div style={{ marginTop: 6 }}><VarText single value={c.value || ''} vars={vars} onChange={v => set({ value: v })} placeholder="new value" /></div>}
        </Field>
        <Field label="Add a note to the timeline"><VarText value={c.note || ''} vars={vars} rows={2} onChange={v => set({ note: v })} /></Field>
      </>
    );
    case 'assign': return (
      <>
        <Field label="Give the lead to">
          <select className="wf-select" value={c.mode || 'auto'} onChange={e => set({ mode: e.target.value })}>
            <option value="auto">Lead Assignment setting (round robin / rules)</option>
            <option value="user">A specific person</option>
          </select>
        </Field>
        {c.mode === 'user' && (
          <>
            <Field label="Person">
              <select className="wf-select" value={c.userId || ''} onChange={e => set({ userId: e.target.value })}>
                <option value="">Choose…</option>{(options?.users || []).map(u => <option key={u._id} value={u._id}>{u.name}</option>)}
              </select>
            </Field>
            <Check checked={c.onlyIfUnassigned !== false} onChange={v => set({ onlyIfUnassigned: v })} label="Only if nobody owns the lead yet" />
          </>
        )}
        {c.mode !== 'user' && <small className="wf-hint">Only gives an owner to unassigned leads. Set up on <a href="/lead-assignment-settings">Lead Assignment</a>.</small>}
      </>
    );
    case 'follow_up': return (
      <>
        <Field label="Title"><VarText single value={c.title || ''} vars={vars} onChange={v => set({ title: v })} /></Field>
        <Field label="Due in"><div className="wf-inline"><input className="wf-input" type="number" min={0} value={c.inHours ?? 0} onChange={e => set({ inHours: Number(e.target.value) })} /><span className="none wf-muted">hours (0 = now)</span></div></Field>
        <Field label="Type & priority">
          <div className="wf-inline">
            <select className="wf-select" value={c.type || 'call'} onChange={e => set({ type: e.target.value })}><option value="call">Call</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option><option value="meeting">Meeting</option></select>
            <select className="wf-select" value={c.priority || 'medium'} onChange={e => set({ priority: e.target.value })}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="urgent">Urgent</option></select>
          </div>
        </Field>
        <Field label="For">
          <select className="wf-select" value={c.userId || ''} onChange={e => set({ userId: e.target.value })}>
            <option value="">The lead's counsellor</option>{(options?.users || []).map(u => <option key={u._id} value={u._id}>{u.name}</option>)}
          </select>
        </Field>
      </>
    );
    case 'notify':
    case 'handoff': return (
      <>
        {step.type === 'handoff' && <Field label="Message to the person first (optional)"><VarText value={c.message || ''} vars={vars} rows={2} onChange={v => set({ message: v })} placeholder="Connecting you with our counsellor…" /></Field>}
        <Field label="Notify">
          <select className="wf-select" value={c.to || 'owner'} onChange={e => set({ to: e.target.value })}>
            <option value="owner">The lead's counsellor (admins if nobody)</option><option value="admins">Admins</option><option value="users">Chosen people</option>
          </select>
          {c.to === 'users' && <MultiChips options={(options?.users || []).map(u => ({ value: u._id, label: u.name }))} value={c.userIds || []} onChange={v => set({ userIds: v })} />}
        </Field>
        <Field label={step.type === 'handoff' ? 'Note for the counsellor' : 'Notification'}><VarText value={step.type === 'handoff' ? c.note || '' : c.message || ''} vars={vars} rows={2} onChange={v => set(step.type === 'handoff' ? { note: v } : { message: v })} /></Field>
        {step.type === 'handoff' && <div className="wf-info">Pauses automatic replies for this chat and ends the workflow. Resume the bot from the chat when you are done.</div>}
      </>
    );
    case 'webhook': return (
      <>
        <Field label="URL (https)"><input className="wf-input" value={c.url || ''} placeholder="https://hooks.example.com/…" onChange={e => set({ url: e.target.value.trim() })} /></Field>
        <small className="wf-hint">Sends a POST with JSON: event, workflow, lead (name, phone, email, source, course, stage), phone, answers, trigger.</small>
      </>
    );
    case 'goto': {
      const nums = numberSteps(wf.steps);
      const all: Step[] = [];
      const walk = (l: Step[]) => l.forEach(x => { all.push(x); (x.paths || []).forEach(pp => walk(pp.steps)); });
      walk(wf.steps);
      const targets = all.filter(x => x.id !== step.id && x.type !== 'goto');
      return (
        <>
          <Field label="Go back to" hint="Usually the question with your menu — it is asked again and their new pick takes its path.">
            <select className="wf-select" value={c.targetId || ''} onChange={e => set({ targetId: e.target.value })}>
              <option value="">Choose a step…</option>
              {targets.map(x => <option key={x.id} value={x.id}>{nums[x.id]}. {STEPS[x.type].label}{x.type === 'ask_question' && x.config?.question ? ` — ${String(x.config.question).slice(0, 40)}` : ''}</option>)}
            </select>
          </Field>
          <Field label="At most" hint="After this many times the workflow carries on below instead (so it can never loop forever).">
            <div className="wf-inline"><input className="wf-input" type="number" min={1} max={20} value={c.maxTimes ?? 5} onChange={e => set({ maxTimes: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })} /><span className="none wf-muted">times</span></div>
          </Field>
        </>
      );
    }
    case 'run_workflow': return <RunWorkflowEditor wf={wf} config={c} set={set} />;
    case 'stop': return <div className="wf-info">The workflow ends here.</div>;
    case 'paths': return <div className="wf-info">Click a path's label on the canvas to set its conditions. Paths are checked left to right; the first match is taken. Use “+ Add path” under the branches for more.</div>;
    default: return null;
  }
};

export const stepHelp = (s: Step) => STEPS[s.type]?.what || '';

/** "Run another workflow": which one, and whether to wait for it. */
const RunWorkflowEditor: React.FC<{ wf: Workflow; config: Record<string, any>; set: (p: Record<string, any>) => void }> = ({ wf, config: c, set }) => {
  const [list, setList] = useState<WorkflowRow[] | null>(null);
  useEffect(() => { workflowApi.list().then(setList).catch(() => setList([])); }, []);
  const others = (list || []).filter(w => w._id !== wf._id);
  const chosen = others.find(w => w._id === c.workflowId);
  return (
    <>
      <Field label="Workflow to run" hint="Its own trigger is ignored — it starts here for this person. Tip: give reusable parts the trigger “Only when tested or started by another workflow”.">
        <select className="wf-select" value={c.workflowId || ''} onChange={e => { const w = others.find(x => x._id === e.target.value); set({ workflowId: e.target.value, workflowName: w?.name || '' }); }}>
          <option value="">{list ? 'Choose a workflow…' : 'Loading…'}</option>
          {others.map(w => <option key={w._id} value={w._id}>{w.name}{w.status !== 'active' ? ` (${w.status === 'draft' ? 'draft' : 'paused'})` : ''}</option>)}
        </select>
      </Field>
      {chosen && chosen.status !== 'active' && <div className="wf-warn">“{chosen.name}” is not switched on, so this step is skipped for real leads (a test run still runs it).</div>}
      <Field label="Then">
        <div className="wf-chips">
          {[['wait', 'Wait until it finishes'], ['continue', 'Carry on straight away']].map(([v, l]) => (
            <button type="button" key={v} className={`wf-chip ${(c.mode || 'wait') === v ? 'on' : ''}`} onClick={() => set({ mode: v })}>{l}</button>
          ))}
        </div>
      </Field>
      <small className="wf-hint">{(c.mode || 'wait') === 'wait'
        ? 'This workflow pauses until the other one ends (or only keeps a list open), then continues — answers it collected can be used here as {{answer.…}}.'
        : 'Both run at the same time from here.'} A workflow never starts one that is already running in the same chain, so they cannot loop.</small>
    </>
  );
};
