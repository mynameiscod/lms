import React, { useEffect, useMemo, useState } from 'react';
import { leadAutomationApi } from '../../api';
import './FollowUpLadder.css';

/**
 * CRM automation → Follow-up ladder (2026-12-09): automatic follow-ups for unanswered calls.
 * Server: services/leadFollowUpLadderService.ts. Off until switched on here.
 */
type Kind = 'hours' | 'next_morning' | 'days';
interface Step { kind: Kind; value: number }
interface StageOpt { _id: string; name: string; lost: boolean; subStages: { _id: string; name: string }[] }
interface View {
  enabled: boolean; noAnswer: string[]; callback: string[]; steps: Step[];
  lostStageId: string | null; lostSubStageId: string | null; lostReason: string; stages: StageOpt[];
}

const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];
const label = (s: Step) => (s.kind === 'next_morning' ? 'next morning' : `${s.value} ${s.kind === 'hours' ? (s.value === 1 ? 'hour' : 'hours') : (s.value === 1 ? 'day' : 'days')} later`);

const FollowUpLadder: React.FC = () => {
  const [v, setV] = useState<View | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    leadAutomationApi.ladder().then((r: any) => setV(r.data)).catch((e: any) => setMsg({ type: 'danger', text: e.message || 'Could not load the follow-up ladder' }));
  }, []);

  const set = (p: Partial<View>) => setV((x) => (x ? { ...x, ...p } : x));
  const working = useMemo(() => (v?.stages || []).filter((s) => !s.lost && s.subStages.length), [v]);
  const lostStages = useMemo(() => (v?.stages || []).filter((s) => s.lost), [v]);
  const lostSubs = lostStages.find((s) => s._id === v?.lostStageId)?.subStages || [];

  const toggle = (list: 'noAnswer' | 'callback', id: string) => {
    if (!v) return;
    const other = list === 'noAnswer' ? 'callback' : 'noAnswer';
    const on = v[list].includes(id);
    set({ [list]: on ? v[list].filter((x) => x !== id) : [...v[list], id], [other]: v[other].filter((x) => x !== id) } as any);
  };
  const setStep = (i: number, p: Partial<Step>) => set({ steps: v!.steps.map((s, k) => (k === i ? { ...s, ...p, value: p.kind === 'next_morning' ? 0 : (p.kind && s.kind === 'next_morning' ? 1 : (p.value ?? s.value)) } : s)) });

  const save = async () => {
    if (!v) return;
    setSaving(true); setMsg(null);
    try {
      const r: any = await leadAutomationApi.saveLadder({ enabled: v.enabled, noAnswer: v.noAnswer, callback: v.callback, steps: v.steps, lostStageId: v.lostStageId, lostSubStageId: v.lostSubStageId, lostReason: v.lostReason });
      setV(r.data);
      setMsg({ type: 'success', text: v.enabled ? 'Saved. From now on, unanswered calls get their next follow-up automatically.' : 'Saved. The follow-up ladder is off.' });
    } catch (e: any) { setMsg({ type: 'danger', text: e.message || 'Could not save' }); }
    finally { setSaving(false); }
  };

  if (!v) return <section className="ful card-like">{msg ? <div className={`alert alert-${msg.type} py-2 m-0`}>{msg.text}</div> : <div className="text-muted">Loading the follow-up ladder…</div>}</section>;

  const lostSub = lostSubs.find((s) => s._id === v.lostSubStageId);
  const lostName = lostStages.find((s) => s._id === v.lostStageId)?.name;

  return (
    <section className={`ful${v.enabled ? ' on' : ''}`}>
      <header className="ful-head">
        <div>
          <h2><i className="bi bi-telephone-x" aria-hidden="true" /> Follow-up ladder for unanswered calls</h2>
          <p>Each unanswered call sets the next follow-up for the counsellor automatically. After the last try, the lead moves to Lost.</p>
        </div>
        <label className="ful-switch">
          <input type="checkbox" checked={v.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
          <span className="ful-switch-ui" aria-hidden="true" /> <b>{v.enabled ? 'On' : 'Off'}</b>
        </label>
      </header>

      {msg && <div className={`alert alert-${msg.type} py-2`} role="status">{msg.text}</div>}

      <div className="ful-grid">
        <div className="ful-block">
          <h3>1. Which sub-stages mean “no answer”</h3>
          <p className="ful-hint">Each time a lead is moved to one of these (again), it counts as one unanswered call.</p>
          {working.map((s) => (
            <div key={s._id} className="ful-stage">
              <span className="ful-stage-name">{s.name}</span>
              <div className="ful-chips">
                {s.subStages.map((x) => (
                  <label key={x._id} className={`ful-chip${v.noAnswer.includes(x._id) ? ' on' : ''}`}>
                    <input type="checkbox" checked={v.noAnswer.includes(x._id)} onChange={() => toggle('noAnswer', x._id)} /> {x.name}
                  </label>
                ))}
              </div>
            </div>
          ))}
          <h3 className="mt">“Call back requested”</h3>
          <p className="ful-hint">The lead answered, so the count starts again. The counsellor picks the time; next morning is offered.</p>
          <div className="ful-chips">
            {working.flatMap((s) => s.subStages.map((x) => ({ ...x, stage: s.name }))).map((x) => (
              <label key={x._id} className={`ful-chip${v.callback.includes(x._id) ? ' on' : ''}`}>
                <input type="checkbox" checked={v.callback.includes(x._id)} onChange={() => toggle('callback', x._id)} /> {x.name}
              </label>
            ))}
          </div>
        </div>

        <div className="ful-block">
          <h3>2. When to call again</h3>
          <p className="ful-hint">Times stay inside your office hours: a call that would fall after closing moves to the next opening.</p>
          <ol className="ful-steps">
            {v.steps.map((s, i) => (
              <li key={i}>
                <span className="ful-step-n">{ORDINAL[i]} no answer</span>
                <span className="ful-arrow" aria-hidden="true">→ call</span>
                <select className="form-select form-select-sm" value={s.kind} onChange={(e) => setStep(i, { kind: e.target.value as Kind })} aria-label={`Step ${i + 1} kind`}>
                  <option value="hours">hours later</option>
                  <option value="next_morning">next morning</option>
                  <option value="days">days later</option>
                </select>
                {s.kind !== 'next_morning' && (
                  <input type="number" className="form-control form-control-sm ful-num" min={1} max={s.kind === 'hours' ? 72 : 180} value={s.value}
                    onChange={(e) => setStep(i, { value: Math.max(1, Number(e.target.value) || 1) })} aria-label={`Step ${i + 1} ${s.kind}`} />
                )}
                <button type="button" className="ful-x" onClick={() => set({ steps: v.steps.filter((_, k) => k !== i) })} disabled={v.steps.length <= 1} aria-label={`Remove step ${i + 1}`}><i className="bi bi-x-lg" /></button>
              </li>
            ))}
            <li className="ful-final">
              <span className="ful-step-n">{ORDINAL[v.steps.length] || `${v.steps.length + 1}th`} no answer</span>
              <span className="ful-arrow" aria-hidden="true">→</span>
              <span><b>Lost</b>{lostSub ? ` › ${lostSub.name}` : ''}</span>
            </li>
          </ol>
          {v.steps.length < 12 && <button type="button" className="btn btn-link btn-sm p-0" onClick={() => set({ steps: [...v.steps, { kind: 'days', value: 7 }] })}><i className="bi bi-plus-lg" /> Add a step</button>}
          <p className="ful-summary">{v.steps.map(label).join(' → ')} → Lost</p>

          <h3 className="mt">3. After the last try</h3>
          <div className="ful-lost">
            <label><span>Move to</span>
              <select className="form-select form-select-sm" value={v.lostStageId || ''} onChange={(e) => set({ lostStageId: e.target.value || null, lostSubStageId: null })}>
                <option value="">Don’t move (leave it for a person)</option>
                {lostStages.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
              </select>
            </label>
            {v.lostStageId && (
              <label><span>Sub-stage</span>
                <select className="form-select form-select-sm" value={v.lostSubStageId || ''} onChange={(e) => set({ lostSubStageId: e.target.value || null })}>
                  <option value="">None</option>
                  {lostSubs.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}
                </select>
              </label>
            )}
          </div>
          {v.lostStageId && (
            <label className="ful-reason"><span>Lost reason</span>
              <textarea className="form-control form-control-sm" rows={2} maxLength={300} value={v.lostReason} onChange={(e) => set({ lostReason: e.target.value })} />
            </label>
          )}
          {!lostStages.length && <p className="ful-hint warn">No lost stage in your pipeline yet, so the ladder stops at the last step.</p>}
          {v.lostStageId && !v.lostSubStageId && lostSubs.length > 0 && <p className="ful-hint warn">Pick the sub-stage (for example “Tried multiple times”).</p>}
          {lostName && <p className="ful-hint">The lead moves to {lostName}{lostSub ? ` › ${lostSub.name}` : ''} by the automation, with this reason. It can be reopened like any lost lead.</p>}
        </div>
      </div>

      <footer className="ful-foot">
        <span className="ful-hint">While this is on, “Retry unanswered calls” below steps aside, so calls are never scheduled twice.</span>
        <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save follow-up ladder'}</button>
      </footer>
    </section>
  );
};

export default FollowUpLadder;
