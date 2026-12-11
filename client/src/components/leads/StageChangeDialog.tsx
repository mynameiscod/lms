import React, { useEffect, useMemo, useState } from 'react';
import { leadApi, leadPipelineApi, leadAutomationApi } from '../../api';
import { Modal } from '../common';
import MentionText from './MentionText';
import { useAuth } from '../../contexts/AuthContext';
import './StageChangeDialog.css';

/**
 * Move one lead (or many, in bulk) to a stage → sub-stage → reason, asking only for what the
 * institute's pipeline requires. The server (leadLifecycleService) enforces the same rules;
 * this dialog just asks up front so counsellors are not bounced by errors.
 */

interface Reason { _id: string; name: string; isActive: boolean; requiresDetail: boolean }
interface SubStage { _id: string; name: string; color?: string; isActive: boolean; requiresReason: boolean; requiresNote: boolean; requiresFollowUp: boolean; reasons: Reason[] }
interface Stage { _id: string; name: string; color: string; isActive: boolean; requiresReason?: boolean; requiresNote?: boolean; isLostStage?: boolean; milestone?: string; subStages: SubStage[] }
/** "No Lost without a contact attempt" (server: leadComebackService.lostCheckForLead). */
interface LostCheck { enforced: boolean; contacted: boolean; exemptStageIds: string[]; exemptSubStageIds: string[] }

export type StageDialogOutcome = 'moved' | 'pending_approval' | 'bulk';

interface Props {
  open: boolean;
  onClose: () => void;
  /** One id = single lead; several = bulk move. */
  leadIds: string[];
  /** Pre-select a target stage (e.g. the stage dropped on, or clicked in the pipeline bar). */
  initialStageId?: string | null;
  currentStageId?: string | null;
  currentSubStageId?: string | null;
  onDone: (outcome: StageDialogOutcome, message: string) => void;
}

const toLocalInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const QUICK_FOLLOW_UPS: { label: string; at: () => Date }[] = [
  { label: 'In 2 hours', at: () => new Date(Date.now() + 2 * 3600_000) },
  { label: 'Tomorrow 10 AM', at: () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return d; } },
  { label: 'In 3 days', at: () => { const d = new Date(); d.setDate(d.getDate() + 3); d.setHours(10, 0, 0, 0); return d; } },
  { label: 'Next week', at: () => { const d = new Date(); d.setDate(d.getDate() + 7); d.setHours(10, 0, 0, 0); return d; } },
];

const StageChangeDialog: React.FC<Props> = ({ open, onClose, leadIds, initialStageId, currentStageId, currentSubStageId, onDone }) => {
  const bulk = leadIds.length > 1;
  const [stages, setStages] = useState<Stage[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [stageId, setStageId] = useState('');
  const [subStageId, setSubStageId] = useState('');
  const [reasonId, setReasonId] = useState('');
  const [reasonText, setReasonText] = useState('');
  const [reasonDetail, setReasonDetail] = useState('');
  const [note, setNote] = useState('');
  const [mentions, setMentions] = useState<string[]>([]);
  const [followUp, setFollowUp] = useState('');
  /** Follow-up ladder: what picking this sub-stage does for this lead (server decides; shown here). */
  const [ladder, setLadder] = useState<{ kind: 'none' | 'no_answer' | 'lost' | 'callback'; attempt?: number; of?: number; at?: string; stepLabel?: string; shifted?: boolean } | null>(null);
  const { user } = useAuth();
  const isAdmin = !!user && ['SUPER_ADMIN', 'TENANT_ADMIN'].includes(user.role);
  const [lostCheck, setLostCheck] = useState<LostCheck | null>(null);
  const [override, setOverride] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(''); setReasonId(''); setReasonText(''); setReasonDetail(''); setNote(''); setFollowUp(''); setOverride(false); setLostCheck(null);
    setStageId(initialStageId || currentStageId || '');
    setSubStageId(initialStageId && initialStageId !== currentStageId ? '' : currentSubStageId || '');
    setLoading(true);
    leadPipelineApi.get()
      .then((res: any) => setStages((res.data?.stages || []).filter((s: Stage) => s.isActive)))
      .catch((e: any) => setError(e.message || 'Could not load stages'))
      .finally(() => setLoading(false));
  }, [open, initialStageId, currentStageId, currentSubStageId]);

  const stage = useMemo(() => stages.find(s => s._id === stageId) || null, [stages, stageId]);
  const subs = useMemo(() => (stage?.subStages || []).filter(s => s.isActive), [stage]);
  const sub = useMemo(() => subs.find(s => s._id === subStageId) || null, [subs, subStageId]);
  const reasons = useMemo(() => (sub?.reasons || []).filter(r => r.isActive), [sub]);
  const reason = useMemo(() => reasons.find(r => r._id === reasonId) || null, [reasons, reasonId]);

  // What this target asks for (mirrors server rules).
  const needSub = !bulk && subs.length > 0;
  // A sub-stage that requires a reason but has no reasons listed yet asks for a typed one
  // (the server accepts that too), instead of blocking with nothing to pick.
  const needReasonFromList = !!sub?.requiresReason && reasons.length > 0;
  const subNeedsTypedReason = !!sub?.requiresReason && reasons.length === 0;
  const stageNeedsReason = !!stage && (!!stage.requiresReason || stage.name === 'Not Interested');
  const needTypedReason = (stageNeedsReason && !reason && !needReasonFromList) || subNeedsTypedReason;
  const needDetail = !!reason?.requiresDetail;
  const needNote = !!(stage?.requiresNote || sub?.requiresNote);
  const ladderOn = !!ladder && ladder.kind !== 'none';
  // The ladder sets the follow-up for "no answer" / "call back", so the date is not required there.
  const needFollowUp = !bulk && !!sub?.requiresFollowUp && !ladderOn;

  const subId = sub?._id || '';
  const firstLeadId = leadIds[0] || '';
  useEffect(() => {
    setLadder(null);
    if (!open || bulk || !subId || !firstLeadId) return;
    let live = true;
    leadAutomationApi.ladderPreview(firstLeadId, subId).then((r: any) => {
      if (!live) return;
      setLadder(r.data || null);
      // "Call back requested": the counsellor picks the time; next morning is filled in to start from.
      if (r.data?.kind === 'callback' && r.data.at) setFollowUp(f => f || toLocalInput(new Date(r.data.at)));
    }).catch(() => { if (live) setLadder(null); });
    return () => { live = false; };
  }, [open, bulk, subId, firstLeadId]);

  // Moving to a Lost stage: is a call or message logged on this lead? (one lead only; bulk skips them on the server)
  const toLost = !!stage && (!!stage.isLostStage || stage.milestone === 'lost') && stage._id !== currentStageId;
  useEffect(() => {
    if (!open || bulk || !toLost || !firstLeadId) return;
    let live = true;
    leadAutomationApi.lostCheck(firstLeadId).then((r: any) => { if (live) setLostCheck(r.data || null); }).catch(() => { if (live) setLostCheck(null); });
    return () => { live = false; };
  }, [open, bulk, toLost, firstLeadId]);
  const exempt = !!lostCheck && !!stage && (lostCheck.exemptStageIds.includes(stage._id) || (!!sub && lostCheck.exemptSubStageIds.includes(sub._id)));
  const noContact = toLost && !bulk && !!lostCheck?.enforced && !lostCheck.contacted && !exempt;

  const pickStage = (id: string) => { setStageId(id); setSubStageId(''); setReasonId(''); setError(''); };
  const pickSub = (id: string) => { setSubStageId(id === subStageId ? '' : id); setReasonId(''); setError(''); };

  const problems = (): string | null => {
    if (!stage) return 'Pick a stage';
    if (needSub && !sub) return `Pick a sub-stage of “${stage.name}”`;
    if (needReasonFromList && !reason) return `Pick a reason for “${sub!.name}”`;
    if (needDetail && !reasonDetail.trim()) return `Add details for “${reason!.name}”`;
    if (needTypedReason && !reasonText.trim()) return 'Type a reason';
    if (needNote && !note.trim()) return 'A note is required here';
    if (needFollowUp && !followUp) return 'Set the next follow-up';
    if (followUp && new Date(followUp).getTime() < Date.now() - 60_000) return 'The follow-up is in the past';
    if (noContact && !(isAdmin && override)) return isAdmin ? 'Tick “Mark Lost anyway” to close it without a call' : 'Call or message this lead before marking it Lost';
    return null;
  };

  const submit = async () => {
    const p = problems();
    if (p) { setError(p); return; }
    setSaving(true); setError('');
    const payload: any = {
      stageId,
      ...(sub ? { subStageId: sub._id } : {}),
      ...(reason ? { reasonId: reason._id } : {}),
      ...(reasonDetail.trim() ? { reasonDetail: reasonDetail.trim() } : {}),
      ...(reasonText.trim() ? { reason: reasonText.trim() } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(!bulk && note.trim() && mentions.length ? { mentions } : {}),
      ...(followUp ? { nextFollowUp: new Date(followUp).toISOString() } : {}),
      ...(isAdmin && override && toLost ? { overrideNoContact: true } : {}),
    };
    try {
      if (bulk) {
        const res: any = await leadApi.bulkChangeStage({ leadIds, ...payload });
        const d = res.data || {};
        const parts = [`${d.moved || 0} moved`];
        if (d.pendingApproval) parts.push(`${d.pendingApproval} waiting for manager approval`);
        if (d.unchanged) parts.push(`${d.unchanged} already there`);
        if (d.noContact) parts.push(`${d.noContact} not moved (nobody has called or messaged them yet)`);
        if (d.failed) {
          // Say why, so a stuck group of leads can be fixed instead of guessed at.
          const why = (d.errors || []).map((x: any) => String(x.message || '')).find(Boolean);
          parts.push(`${d.failed} could not be moved${why ? ` (${why.slice(0, 160)})` : ''}`);
        }
        onDone('bulk', `${stage!.name}: ${parts.join(', ')}`);
      } else {
        const res: any = await leadApi.changeStageFull(leadIds[0], payload);
        if (res?.data?.pendingApproval) onDone('pending_approval', `Sent to a manager for approval: ${stage!.name}`);
        else onDone('moved', `Moved to ${stage!.name}${sub ? ` › ${sub.name}` : ''}${mentions.length && note.trim() ? ` · ${mentions.length === 1 ? 'teammate' : `${mentions.length} teammates`} told` : ''}`);
      }
      onClose();
    } catch (e: any) {
      setError(e.message || 'Could not move the lead');
    } finally {
      setSaving(false);
    }
  };

  const req = <span className="scd-req" aria-label="required">*</span>;

  return (
    <Modal isOpen={open} onClose={onClose} title={bulk ? `Move ${leadIds.length} leads` : 'Move lead'} size="medium">
      {loading ? <div className="scd-loading">Loading stages…</div> : (
        <div className="scd">
          <div className="mb-3">
            <label className="form-label">Stage {req}</label>
            <select className="form-select" value={stageId} onChange={e => pickStage(e.target.value)}>
              <option value="">Pick a stage…</option>
              {stages.map(s => <option key={s._id} value={s._id}>{s.name}{s._id === currentStageId ? ' (current)' : ''}</option>)}
            </select>
            {noContact && (
              <div className="scd-nocontact" role="alert">
                <i className="bi bi-telephone-x" aria-hidden="true" />
                <div>
                  <b>Nobody has called or messaged this lead yet.</b>
                  <span>{isAdmin ? 'Leads are marked Lost only after a contact attempt. As an admin you can still close it; that is written on the lead.' : 'Call or WhatsApp them first, log it, then mark it Lost. Wrong numbers and duplicates can be closed without a call.'}</span>
                  {isAdmin && (
                    <label className="scd-override">
                      <input type="checkbox" checked={override} onChange={e => { setOverride(e.target.checked); setError(''); }} /> Mark Lost anyway
                    </label>
                  )}
                </div>
              </div>
            )}
            {toLost && bulk && (
              <div className="form-text">
                Leads nobody has called or messaged yet are skipped.
                {isAdmin && <label className="scd-override ms-2"><input type="checkbox" checked={override} onChange={e => setOverride(e.target.checked)} /> Mark them Lost anyway</label>}
              </div>
            )}
          </div>

          {subs.length > 0 && (
            <div className="mb-3">
              <label className="form-label">Sub-stage {needSub && req}{bulk && <span className="text-muted fw-normal"> (optional)</span>}</label>
              <div className="scd-chips">
                {subs.map(s => (
                  <button type="button" key={s._id} className={`scd-chip${s._id === subStageId ? ' active' : ''}`}
                    style={{ ['--chip' as any]: s.color || stage?.color }} onClick={() => pickSub(s._id)}>
                    {s.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {sub && reasons.length > 0 && (
            <div className="mb-3">
              <label className="form-label">Reason {needReasonFromList && req}</label>
              <select className="form-select" value={reasonId} onChange={e => { setReasonId(e.target.value); setError(''); }}>
                <option value="">{needReasonFromList ? 'Pick a reason…' : 'No reason'}</option>
                {reasons.map(r => <option key={r._id} value={r._id}>{r.name}</option>)}
              </select>
            </div>
          )}

          {needDetail && (
            <div className="mb-3">
              <label className="form-label">Details {req}</label>
              <input className="form-control" value={reasonDetail} maxLength={1000} onChange={e => setReasonDetail(e.target.value)} placeholder="What exactly happened?" />
            </div>
          )}

          {needTypedReason && (
            <div className="mb-3">
              <label className="form-label">Reason {req}</label>
              <input className="form-control" value={reasonText} maxLength={500} onChange={e => setReasonText(e.target.value)} placeholder="Why is the lead moving here?" />
            </div>
          )}

          <div className="mb-3">
            <label className="form-label">Note {needNote ? req : <span className="text-muted fw-normal">(optional)</span>}</label>
            {bulk
              ? <textarea className="form-control" rows={2} value={note} maxLength={2000} onChange={e => setNote(e.target.value)} placeholder="What was discussed?" />
              : <MentionText value={note} onChange={setNote} onMentionsChange={setMentions} maxLength={2000} placeholder="What was discussed? Type @ to tag a teammate." ariaLabel="Note" noHint />}
          </div>

          {!bulk && ladder?.kind === 'no_answer' && (
            <div className="scd-ladder" role="status">
              <i className="bi bi-telephone-x" aria-hidden="true" />
              <span><b>No answer: attempt {ladder.attempt} of {ladder.of}.</b> The next call is set automatically for <b>{new Date(ladder.at!).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</b> ({ladder.stepLabel}{ladder.shifted ? ', moved to the next office opening' : ''}). Pick a time below only to change it.{ladder.attempt === ladder.of ? ' If that call is not answered either, the lead moves to Lost.' : ''}</span>
            </div>
          )}
          {!bulk && ladder?.kind === 'lost' && (
            <div className="scd-ladder lost" role="status">
              <i className="bi bi-exclamation-octagon" aria-hidden="true" />
              <span><b>Unanswered call number {ladder.attempt}.</b> Every follow-up has been tried, so the lead moves to <b>Lost</b> automatically when you save.</span>
            </div>
          )}
          {!bulk && ladder?.kind === 'callback' && (
            <div className="scd-ladder" role="status">
              <i className="bi bi-telephone-inbound" aria-hidden="true" />
              <span><b>Call back requested.</b> Pick when to call; the next morning is filled in. The no-answer count starts again.</span>
            </div>
          )}

          {!bulk && ladder?.kind !== 'lost' && (
            <div className="mb-3">
              <label className="form-label">Next follow-up {needFollowUp ? req : <span className="text-muted fw-normal">{ladder?.kind === 'no_answer' ? '(automatic — change only if needed)' : '(optional)'}</span>}</label>
              <div className="scd-chips mb-2">
                {QUICK_FOLLOW_UPS.map(q => (
                  <button type="button" key={q.label} className="scd-chip scd-chip-plain" onClick={() => setFollowUp(toLocalInput(q.at()))}>{q.label}</button>
                ))}
              </div>
              <input type="datetime-local" className="form-control" value={followUp} onChange={e => setFollowUp(e.target.value)} />
            </div>
          )}

          {error && <div className="alert alert-danger py-2 mb-3">{error}</div>}

          <div className="scd-actions">
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={submit} disabled={saving || !stageId}>
              {saving ? 'Saving…' : bulk ? `Move ${leadIds.length} leads` : 'Move lead'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};

export default StageChangeDialog;
