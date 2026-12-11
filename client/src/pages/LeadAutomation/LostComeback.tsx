import React, { useEffect, useMemo, useState } from 'react';
import { leadAutomationApi } from '../../api';
import './FollowUpLadder.css';
import './LostComeback.css';

/**
 * CRM automation → "When a Lost lead comes back" and "Before marking a lead Lost" (2026-12-11).
 * Server: services/leadComebackService.ts. Reopening is on by default (back to New Lead).
 */
type Mode = 'reopen' | 'reopen_after_days' | 'flag_only';
interface StageOpt { _id: string; name: string; milestone: string; subStages: { _id: string; name: string }[] }
interface View {
  mode: Mode; afterDays: number; reopenStageId: string | null; reassignAfterDays: number;
  lostNeedsContact: boolean; exemptStageIds: string[]; exemptSubStageIds: string[]; stages: StageOpt[];
}

const MODES: { key: Mode; title: string; what: string }[] = [
  { key: 'reopen', title: 'Reopen it automatically', what: 'The lead moves back to the stage below, with a follow-up due now for its owner.' },
  { key: 'reopen_after_days', title: 'Reopen only if it was lost a while ago', what: 'Someone marked Lost recently who fills the form again stays Lost, and is only flagged.' },
  { key: 'flag_only', title: 'Only flag it', what: 'The stage stays Lost. The lead is flagged “Enquired again” and its owner is told.' },
];

const LostComeback: React.FC = () => {
  const [v, setV] = useState<View | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    leadAutomationApi.comeback().then((r: any) => setV(r.data)).catch((e: any) => setMsg({ type: 'danger', text: e.message || 'Could not load these settings' }));
  }, []);

  const set = (p: Partial<View>) => setV((x) => (x ? { ...x, ...p } : x));
  const openStages = useMemo(() => (v?.stages || []).filter((s) => !['lost', 'enrolled'].includes(s.milestone)), [v]);
  const lostStages = useMemo(() => (v?.stages || []).filter((s) => s.milestone === 'lost'), [v]);
  const flip = (list: 'exemptStageIds' | 'exemptSubStageIds', id: string) => {
    if (!v) return;
    set({ [list]: v[list].includes(id) ? v[list].filter((x) => x !== id) : [...v[list], id] } as any);
  };

  const save = async () => {
    if (!v) return;
    setSaving(true); setMsg(null);
    try {
      const r: any = await leadAutomationApi.saveComeback({
        mode: v.mode, afterDays: v.afterDays, reopenStageId: v.reopenStageId, reassignAfterDays: v.reassignAfterDays,
        lostNeedsContact: v.lostNeedsContact, exemptStageIds: v.exemptStageIds, exemptSubStageIds: v.exemptSubStageIds,
      });
      setV(r.data);
      setMsg({ type: 'success', text: 'Saved.' });
    } catch (e: any) { setMsg({ type: 'danger', text: e.message || 'Could not save' }); }
    finally { setSaving(false); }
  };

  if (!v) return <section className="ful">{msg ? <div className={`alert alert-${msg.type} py-2 m-0`}>{msg.text}</div> : <div className="text-muted">Loading…</div>}</section>;

  const target = openStages.find((s) => s._id === v.reopenStageId)?.name || 'New Lead';

  return (
    <section className="ful on lcb">
      <header className="ful-head">
        <div>
          <h2><i className="bi bi-arrow-repeat" aria-hidden="true" /> Lost leads that come back</h2>
          <p>When a lead in a Lost stage enquires again (Meta form, website, landing page, Google Ads, WhatsApp, skill assessment), what should happen? Enrolled leads are never reopened, only flagged.</p>
        </div>
      </header>

      {msg && <div className={`alert alert-${msg.type} py-2`} role="status">{msg.text}</div>}

      <div className="ful-grid">
        <div className="ful-block">
          <h3>1. When a Lost lead comes back</h3>
          <div className="lcb-modes" role="radiogroup" aria-label="When a Lost lead comes back">
            {MODES.map((m) => (
              <label key={m.key} className={`lcb-mode${v.mode === m.key ? ' on' : ''}`}>
                <input type="radio" name="lcb-mode" checked={v.mode === m.key} onChange={() => set({ mode: m.key })} />
                <span>
                  <b>{m.title}</b>
                  <small>{m.what}</small>
                  {m.key === 'reopen_after_days' && v.mode === m.key && (
                    <span className="lcb-inline">
                      Lost at least
                      <input type="number" className="form-control form-control-sm ful-num" min={1} max={365} value={v.afterDays}
                        onChange={(e) => set({ afterDays: Math.max(1, Number(e.target.value) || 1) })} aria-label="Days lost before reopening" />
                      days ago
                    </span>
                  )}
                </span>
              </label>
            ))}
          </div>

          {v.mode !== 'flag_only' && (
            <>
              <h3 className="mt">2. Move it to</h3>
              <select className="form-select form-select-sm lcb-select" value={v.reopenStageId || ''} onChange={(e) => set({ reopenStageId: e.target.value || null })} aria-label="Stage returning leads move to">
                {openStages.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
              </select>
              <p className="ful-hint">The note on the lead keeps the old close, for example: “Was Lost (Not interested · Wrong audience) on 7 Jul, 160 days ago”.</p>

              <h3 className="mt">3. Who gets it</h3>
              <p className="ful-hint">The same counsellor keeps it. Lead Assignment (round robin or your rules) picks someone new if they have left, nobody owns it, or it was lost long ago.</p>
              <span className="lcb-inline">
                Pick someone new when it was lost at least
                <span className="lcb-nowrap">
                  <input type="number" className="form-control form-control-sm ful-num" min={0} max={1000} value={v.reassignAfterDays}
                    onChange={(e) => set({ reassignAfterDays: Math.max(0, Number(e.target.value) || 0) })} aria-label="Days lost before reassigning" />
                  days ago
                </span>
              </span>
              {v.reassignAfterDays === 0 && <p className="ful-hint">0 = always keep the same counsellor (unless they have left).</p>}
            </>
          )}
        </div>

        <div className="ful-block">
          <div className="lcb-rule-head">
            <h3>4. Before marking a lead Lost</h3>
            <label className="ful-switch">
              <input type="checkbox" checked={v.lostNeedsContact} onChange={(e) => set({ lostNeedsContact: e.target.checked })} />
              <span className="ful-switch-ui" aria-hidden="true" /> <b>{v.lostNeedsContact ? 'On' : 'Off'}</b>
            </label>
          </div>
          <p className="ful-hint">
            {v.lostNeedsContact
              ? 'A counsellor can mark a lead Lost only after a call, WhatsApp or email is logged on it. Admins can still close it, and that is written on the lead.'
              : 'Off: anyone who can move leads can mark them Lost, even if nobody ever called.'}
          </p>
          {v.lostNeedsContact && (
            <>
              <h3 className="mt">These closes need no call first</h3>
              <p className="ful-hint">For example a wrong number or a duplicate.</p>
              {lostStages.length === 0 && <p className="ful-hint warn">No Lost stage in your pipeline yet.</p>}
              {lostStages.map((s) => (
                <div key={s._id} className="ful-stage">
                  {s.subStages.length === 0 ? (
                    <div className="ful-chips">
                      <label className={`ful-chip${v.exemptStageIds.includes(s._id) ? ' on' : ''}`}>
                        <input type="checkbox" checked={v.exemptStageIds.includes(s._id)} onChange={() => flip('exemptStageIds', s._id)} /> {s.name}
                      </label>
                    </div>
                  ) : (
                    <>
                      <span className="ful-stage-name">{s.name}</span>
                      <div className="ful-chips">
                        {s.subStages.map((x) => (
                          <label key={x._id} className={`ful-chip${v.exemptSubStageIds.includes(x._id) ? ' on' : ''}`}>
                            <input type="checkbox" checked={v.exemptSubStageIds.includes(x._id)} onChange={() => flip('exemptSubStageIds', x._id)} /> {x.name}
                          </label>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              ))}
              <p className="ful-hint">The follow-up ladder’s own move to Lost (after its last unanswered call) is never blocked.</p>
            </>
          )}
        </div>
      </div>

      <footer className="ful-foot">
        <span className="ful-hint">
          {v.mode === 'flag_only' ? 'Returning Lost leads stay Lost and are flagged.' : `Returning Lost leads go to ${target}${v.mode === 'reopen_after_days' ? ` when lost ${v.afterDays}+ days ago` : ''}, with a follow-up due now.`}
        </span>
        <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </footer>
    </section>
  );
};

export default LostComeback;
