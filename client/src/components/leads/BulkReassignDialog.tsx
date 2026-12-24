import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { leadApi, leadPipelineApi } from '../../api';
import { Modal } from '../common';
import './BulkReassignDialog.css';

/**
 * Lead Dashboard → "Bulk reassign" (2026-12-15): share old leads, or one counsellor's leads,
 * between counsellors by round robin or fewest open leads first, optionally moving them to a
 * stage. Preview first, then it runs with a progress bar; a run can be undone for 7 days.
 * Server: leadBulkReassignService.
 */

interface Counsellor { _id: string; name: string; roleName: string; openLeads: number; inRoundRobin: boolean; available: boolean }
interface ReasonOpt { _id: string; name: string; isActive: boolean; requiresDetail?: boolean }
interface SubOpt { _id: string; name: string; isActive: boolean; requiresReason?: boolean; requiresNote?: boolean; reasons?: ReasonOpt[] }
interface StageOpt { _id: string; name: string; isActive: boolean; milestone?: string; milestoneEffective?: string; isLostStage?: boolean; requiresReason?: boolean; requiresNote?: boolean; subStages: SubOpt[] }
interface Preview {
  total: number; toReassign: number; pickedLabel: string; stageName: string | null; warnings: string[];
  perCounsellor: { userId: string; name: string; count: number; openBefore: number }[];
  skipped: { reason: string; count: number }[];
}
interface Run {
  _id: string; status: 'running' | 'done' | 'failed' | 'undoing' | 'undone'; total: number; processed: number; reassigned: number;
  pickedLabel: string; split: string; stageName?: string; createdByName: string; createdAt: string; canUndo: boolean; error?: string;
  perCounsellor: { userId: string; name: string; count: number }[]; skipped: { reason: string; count: number }[];
  stage: { moved: number; pendingApproval: number; unchanged: number; failed: number };
  stageErrors?: { message: string; count: number }[];
  undo?: { restored: number; leftAlone: number; stageFailed: number };
}

interface Props {
  open: boolean;
  onClose: () => void;
  /** Leads ticked in the table (may be empty). */
  selectedIds: string[];
  /** The table's current query params, for "all leads matching the filters". */
  filterParams: Record<string, any>;
  /** How many leads the table's filters match. */
  matchingTotal: number;
  /** Called after a run or an undo finished, so the page can reload. */
  onChanged: (message: string) => void;
}

const fmtDate = (s: string) => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

const BulkReassignDialog: React.FC<Props> = ({ open, onClose, selectedIds, filterParams, matchingTotal, onChanged }) => {
  const [view, setView] = useState<'form' | 'run' | 'history'>('form');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [counsellors, setCounsellors] = useState<Counsellor[]>([]);
  const [stages, setStages] = useState<StageOpt[]>([]);
  const [undoDays, setUndoDays] = useState(7);
  const [maxLeads, setMaxLeads] = useState(5000);

  const [which, setWhich] = useState<'ticked' | 'filters'>('filters');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [split, setSplit] = useState<'round_robin' | 'least_loaded'>('round_robin');
  const [gender, setGender] = useState(false);
  const [stageId, setStageId] = useState('');
  const [subStageId, setSubStageId] = useState('');
  const [reasonId, setReasonId] = useState('');
  const [reasonText, setReasonText] = useState('');
  const [reasonDetail, setReasonDetail] = useState('');
  const [note, setNote] = useState('');
  const [find, setFind] = useState('');

  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const [history, setHistory] = useState<Run[]>([]);
  const [confirmUndo, setConfirmUndo] = useState('');
  const poll = useRef<number | null>(null);

  const stopPoll = () => { if (poll.current) { window.clearInterval(poll.current); poll.current = null; } };
  useEffect(() => stopPoll, []);

  useEffect(() => {
    if (!open) { stopPoll(); return; }
    setView('form'); setError(''); setPreview(null); setRun(null); setNote(''); setStageId(''); setSubStageId(''); setReasonId(''); setReasonText(''); setReasonDetail(''); setFind(''); setConfirmUndo('');
    setWhich(selectedIds.length ? 'ticked' : 'filters');
    setLoading(true);
    Promise.all([leadApi.bulkReassignOptions(), leadPipelineApi.get()])
      .then(([o, p]: any[]) => {
        const d = o.data || {};
        setCounsellors(d.counsellors || []);
        setPicked(new Set(d.defaultIds || []));
        setGender(!!d.genderPreference);
        setUndoDays(d.undoDays || 7); setMaxLeads(d.maxLeads || 5000);
        setStages(((p.data?.stages || []) as StageOpt[]).filter(s => s.isActive && s.milestone !== 'enrolled'));
      })
      .catch((e: any) => setError(e.message || 'Could not load counsellors'))
      .finally(() => setLoading(false));
    // Only when it opens: the selection cannot change while the dialog is up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Any change means the preview no longer matches.
  useEffect(() => { setPreview(null); }, [which, picked, split, gender, stageId, subStageId, reasonId, reasonText, reasonDetail, note]);

  const stage = useMemo(() => stages.find(s => s._id === stageId) || null, [stages, stageId]);
  const subs = useMemo(() => (stage?.subStages || []).filter(s => s.isActive), [stage]);
  const sub = useMemo(() => subs.find(s => s._id === subStageId) || null, [subs, subStageId]);
  const reasons = useMemo(() => (sub?.reasons || []).filter(r => r.isActive), [sub]);
  const reason = useMemo(() => reasons.find(r => r._id === reasonId) || null, [reasons, reasonId]);
  // What the picked stage asks for: the same rules as moving one lead (the server checks them too).
  // A Lost stage always needs a reason (picked from the sub-stage's list, else typed).
  const lostTarget = !!stage && (!!stage.isLostStage || stage.milestone === 'lost' || stage.milestoneEffective === 'lost');
  const subNeedsReason = !!sub && (!!sub.requiresReason || lostTarget);
  const needReasonFromList = subNeedsReason && reasons.length > 0;
  const stageNeedsReason = !!stage && (!!stage.requiresReason || stage.name === 'Not Interested' || lostTarget);
  const needTypedReason = (subNeedsReason && reasons.length === 0) || (stageNeedsReason && !reason && !needReasonFromList);
  const needDetail = !!reason?.requiresDetail;
  const needNote = !!(stage?.requiresNote || sub?.requiresNote);
  const missing = !stageId ? ''
    : needReasonFromList && !reason ? `Pick a reason for "${sub!.name}"`
    : needTypedReason && !reasonText.trim() ? 'Type the reason for the stage change'
    : needDetail && !reasonDetail.trim() ? `Add details for "${reason!.name}"`
    : needNote && !note.trim() ? 'This stage needs a note'
    : '';
  const shown = useMemo(() => {
    const q = find.trim().toLowerCase();
    return q ? counsellors.filter(c => `${c.name} ${c.roleName}`.toLowerCase().includes(q)) : counsellors;
  }, [counsellors, find]);

  const payload = () => ({
    ...(which === 'ticked' ? { leadIds: selectedIds } : { filters: filterParams }),
    counsellorIds: counsellors.filter(c => picked.has(c._id)).map(c => c._id),
    split, genderPreference: gender, stageId: stageId || undefined, subStageId: (stageId && subStageId) || undefined, note: note.trim() || undefined,
    ...(stageId ? { reasonId: reasonId || undefined, reasonText: (needTypedReason && reasonText.trim()) || undefined, reasonDetail: (needDetail && reasonDetail.trim()) || undefined } : {}),
  });

  const toggle = (id: string) => setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const doPreview = async () => {
    setBusy(true); setError('');
    try { const r: any = await leadApi.bulkReassignPreview(payload()); setPreview(r.data); }
    catch (e: any) { setError(e.message || 'Could not work out the split'); }
    finally { setBusy(false); }
  };

  const follow = useCallback((runId: string, after: (r: Run) => void) => {
    stopPoll();
    const tick = async () => {
      try {
        const r: any = await leadApi.bulkReassignRun(runId);
        setRun(r.data);
        if (!['running', 'undoing'].includes(r.data.status)) { stopPoll(); after(r.data); }
      } catch (e: any) { stopPoll(); setError(e.message || 'Could not read the progress'); }
    };
    tick();
    poll.current = window.setInterval(tick, 1200);
  }, []);

  const start = async () => {
    setBusy(true); setError('');
    try {
      const r: any = await leadApi.bulkReassign(payload());
      setView('run');
      follow(r.data.runId, (done) => onChanged(done.status === 'done' ? `${plural(done.reassigned, 'lead')} reassigned` : 'Reassignment stopped part-way'));
    } catch (e: any) { setError(e.message || 'Could not start the reassignment'); }
    finally { setBusy(false); }
  };

  const undo = async (runId: string) => {
    setBusy(true); setError(''); setConfirmUndo('');
    try {
      await leadApi.undoBulkReassign(runId);
      setView('run');
      follow(runId, (done) => onChanged(done.status === 'undone' ? `Undone: ${plural(done.undo?.restored || 0, 'lead')} put back` : 'Undo stopped part-way'));
    } catch (e: any) { setError(e.message || 'Could not undo'); }
    finally { setBusy(false); }
  };

  const openHistory = async () => {
    setView('history'); setError('');
    try { const r: any = await leadApi.bulkReassignRuns(); setHistory(r.data || []); }
    catch (e: any) { setError(e.message || 'Could not load past reassignments'); }
  };

  const leadsCount = which === 'ticked' ? selectedIds.length : matchingTotal;
  const tooMany = leadsCount > maxLeads;
  const canPreview = !loading && picked.size > 0 && leadsCount > 0 && !tooMany && !missing;

  const undoButton = (r: Run) => r.canUndo && (
    confirmUndo === r._id
      ? <span className="bra-confirm">Put {plural(r.reassigned, 'lead')} back?
          <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => undo(r._id)}>Yes, undo</button>
          <button className="btn btn-link btn-sm" onClick={() => setConfirmUndo('')}>No</button></span>
      : <button className="btn btn-outline-danger btn-sm" onClick={() => setConfirmUndo(r._id)}><i className="bi bi-arrow-counterclockwise" /> Undo</button>
  );

  const runView = run && (
    <div className="bra-run">
      {['running', 'undoing'].includes(run.status) ? (
        <>
          <p className="bra-run-title">{run.status === 'running' ? 'Reassigning…' : 'Undoing…'} {run.processed} of {run.total}</p>
          <div className="bra-bar" role="progressbar" aria-valuenow={run.processed} aria-valuemin={0} aria-valuemax={run.total}>
            <div style={{ width: `${run.total ? Math.round((run.processed / run.total) * 100) : 0}%` }} />
          </div>
          <p className="bra-muted">You can close this window. It keeps going, and the bell will tell each counsellor.</p>
        </>
      ) : run.status === 'undone' ? (
        <div className="bra-done">
          <i className="bi bi-arrow-counterclockwise" />
          <div>
            <strong>Undone: {plural(run.undo?.restored || 0, 'lead')} put back</strong>
            {!!run.undo?.leftAlone && <div className="bra-muted">{plural(run.undo.leftAlone, 'lead')} left as they are: someone reassigned or moved them since.</div>}
            {!!run.undo?.stageFailed && <div className="bra-muted">{plural(run.undo.stageFailed, 'lead')} got their owner back but not their old stage.</div>}
          </div>
        </div>
      ) : (
        <>
          <div className={`bra-done${run.status === 'failed' ? ' warn' : ''}`}>
            <i className={`bi ${run.status === 'failed' ? 'bi-exclamation-triangle' : 'bi-check-circle'}`} />
            <div>
              <strong>{plural(run.reassigned, 'lead')} reassigned</strong>
              {run.error && <div className="bra-muted">{run.error}</div>}
            </div>
          </div>
          <table className="bra-table">
            <thead><tr><th>Counsellor</th><th className="num">Leads given</th></tr></thead>
            <tbody>{run.perCounsellor.map(p => <tr key={p.userId}><td>{p.name}</td><td className="num">{p.count}</td></tr>)}</tbody>
          </table>
          {run.stageName && (
            <p className="bra-line">Stage <strong>{run.stageName}</strong>: {run.stage.moved} moved
              {!!run.stage.pendingApproval && `, ${run.stage.pendingApproval} waiting for approval`}
              {!!run.stage.unchanged && `, ${run.stage.unchanged} already there`}
              {!!run.stage.failed && `, ${run.stage.failed} not moved`}</p>
          )}
          {(run.stageErrors || []).map(e => (
            <p key={e.message} className="bra-line bra-warn"><i className="bi bi-exclamation-circle" /> {plural(e.count, 'lead')} not moved: {e.message}</p>
          ))}
          {run.skipped.length > 0 && <p className="bra-line bra-muted">Not reassigned: {run.skipped.map(s => `${s.reason} (${s.count})`).join(', ')}</p>}
          <div className="bra-actions">
            {undoButton(run)}
            <button className="btn btn-primary btn-sm" onClick={onClose}>Close</button>
          </div>
        </>
      )}
      {run.status === 'undone' && <div className="bra-actions"><button className="btn btn-primary btn-sm" onClick={onClose}>Close</button></div>}
    </div>
  );

  return (
    <Modal isOpen={open} onClose={onClose} title={view === 'history' ? 'Recent bulk reassignments' : 'Bulk reassign leads'} size="large">
      <div className="bra">
        {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}

        {view === 'history' && (
          <>
            {!history.length ? <p className="bra-muted">No bulk reassignments yet.</p> : (
              <ul className="bra-history">
                {history.map(r => (
                  <li key={r._id}>
                    <div className="bra-history-main">
                      <strong>{plural(r.reassigned, 'lead')}</strong> · {r.perCounsellor.filter(p => p.count).map(p => `${p.name} ${p.count}`).join(', ')}
                      {r.stageName && <> · to {r.stageName}</>}
                      <div className="bra-muted">{fmtDate(r.createdAt)} by {r.createdByName} · {r.split === 'least_loaded' ? 'fewest open leads first' : 'round robin'}
                        {r.status === 'undone' && <span className="bra-pill">Undone</span>}
                        {['running', 'undoing'].includes(r.status) && <span className="bra-pill live">{r.status === 'running' ? 'Running' : 'Undoing'}</span>}
                        {r.status === 'failed' && <span className="bra-pill warn">Stopped part-way</span>}
                      </div>
                    </div>
                    <div className="bra-history-act">{undoButton(r)}</div>
                  </li>
                ))}
              </ul>
            )}
            <div className="bra-actions"><button className="btn btn-outline-secondary btn-sm" onClick={() => setView('form')}><i className="bi bi-arrow-left" /> Back</button></div>
          </>
        )}

        {view === 'run' && runView}

        {view === 'form' && (loading ? <div className="bra-muted p-4 text-center">Loading…</div> : (
          <>
            <section>
              <h6>1. Which leads</h6>
              <div className="bra-choices">
                {selectedIds.length > 0 && (
                  <label className={`bra-choice${which === 'ticked' ? ' on' : ''}`}>
                    <input type="radio" checked={which === 'ticked'} onChange={() => setWhich('ticked')} />
                    <span><strong>The {plural(selectedIds.length, 'lead')} you ticked</strong></span>
                  </label>
                )}
                <label className={`bra-choice${which === 'filters' ? ' on' : ''}`}>
                  <input type="radio" checked={which === 'filters'} onChange={() => setWhich('filters')} />
                  <span><strong>All {plural(matchingTotal, 'lead')} matching the table's filters</strong>
                    <small>Every page, not just this one. Set the Counsellor, Stage and dates filters first.</small></span>
                </label>
              </div>
              {tooMany && <p className="bra-warn">That is more than {maxLeads} leads. Narrow the filters and run it in parts.</p>}
            </section>

            <section>
              <div className="bra-head">
                <h6>2. Give them to <span className="bra-muted">({picked.size} picked)</span></h6>
                <span className="bra-head-links">
                  <button className="btn btn-link btn-sm" onClick={() => setPicked(new Set(counsellors.map(c => c._id)))}>Select all</button>
                  <button className="btn btn-link btn-sm" onClick={() => setPicked(new Set())}>Clear</button>
                </span>
              </div>
              {counsellors.length > 8 && <input className="form-control form-control-sm mb-2" placeholder="Find a counsellor" value={find} onChange={e => setFind(e.target.value)} />}
              <div className="bra-people">
                {shown.map(c => (
                  <label key={c._id} className={`bra-person${picked.has(c._id) ? ' on' : ''}`}>
                    <input type="checkbox" checked={picked.has(c._id)} onChange={() => toggle(c._id)} />
                    <span className="bra-person-name">{c.name}<small>{c.roleName}</small></span>
                    <span className="bra-person-meta">
                      <span title="Open leads they own now">{c.openLeads} open</span>
                      {!c.available && <span className="bra-pill warn">Unavailable</span>}
                    </span>
                  </label>
                ))}
              </div>
              <p className="bra-muted mt-1">A lead never goes back to the counsellor who has it now.</p>
            </section>

            <section>
              <h6>3. How to share them</h6>
              <div className="bra-choices two">
                <label className={`bra-choice${split === 'round_robin' ? ' on' : ''}`}>
                  <input type="radio" checked={split === 'round_robin'} onChange={() => setSplit('round_robin')} />
                  <span><strong>Round robin</strong><small>Equal turns: everyone gets the same number.</small></span>
                </label>
                <label className={`bra-choice${split === 'least_loaded' ? ' on' : ''}`}>
                  <input type="radio" checked={split === 'least_loaded'} onChange={() => setSplit('least_loaded')} />
                  <span><strong>Fewest open leads first</strong><small>Evens out the work: people with fewer open leads get more.</small></span>
                </label>
              </div>
              <label className="bra-check">
                <input type="checkbox" checked={gender} onChange={e => setGender(e.target.checked)} />
                Gender preference: a female lead goes to a male counsellor and a male lead to a female counsellor when one is picked
              </label>
            </section>

            <section>
              <h6>4. Change their stage <span className="bra-muted">(optional)</span></h6>
              <div className="bra-row">
                <select className="form-select form-select-sm" value={stageId} onChange={e => { setStageId(e.target.value); setSubStageId(''); setReasonId(''); }} aria-label="Stage">
                  <option value="">Keep their current stage</option>
                  {stages.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
                </select>
                {stageId && subs.length > 0 && (
                  <select className="form-select form-select-sm" value={subStageId} onChange={e => { setSubStageId(e.target.value); setReasonId(''); }} aria-label="Sub-stage">
                    <option value="">No sub-stage</option>
                    {subs.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
                  </select>
                )}
                {sub && reasons.length > 0 && (
                  <select className="form-select form-select-sm" value={reasonId} onChange={e => setReasonId(e.target.value)} aria-label="Reason">
                    <option value="">{needReasonFromList ? 'Pick a reason (required)' : 'No reason'}</option>
                    {reasons.map(r => <option key={r._id} value={r._id}>{r.name}</option>)}
                  </select>
                )}
              </div>
              {needTypedReason && (
                <input className="form-control form-control-sm mt-2" maxLength={500} value={reasonText} onChange={e => setReasonText(e.target.value)}
                  placeholder="Reason (required), for example: Counsellor changed" aria-label="Reason" />
              )}
              {needDetail && (
                <input className="form-control form-control-sm mt-2" maxLength={1000} value={reasonDetail} onChange={e => setReasonDetail(e.target.value)}
                  placeholder={`Details for "${reason!.name}" (required)`} aria-label="Reason details" />
              )}
              <textarea className="form-control form-control-sm mt-2" rows={2} maxLength={1000} placeholder={`Note on each lead (${needNote ? 'required for this stage' : 'optional'}), for example: Old leads from Ravi, call again`} value={note} onChange={e => setNote(e.target.value)} />
            </section>

            {preview && (
              <section className="bra-preview">
                <h6>Preview: {plural(preview.toReassign, 'lead')} will be reassigned</h6>
                <table className="bra-table">
                  <thead><tr><th>Counsellor</th><th className="num">Open now</th><th className="num">Will get</th><th className="num">Open after</th></tr></thead>
                  <tbody>
                    {preview.perCounsellor.map(p => (
                      <tr key={p.userId}><td>{p.name}</td><td className="num">{p.openBefore}</td><td className="num"><strong>{p.count}</strong></td><td className="num">{p.openBefore + p.count}</td></tr>
                    ))}
                  </tbody>
                </table>
                {preview.skipped.length > 0 && (
                  <p className="bra-line"><strong>Skipped:</strong> {preview.skipped.map(s => `${s.reason} (${s.count})`).join(', ')}</p>
                )}
                {preview.stageName && <p className="bra-line">Each lead also moves to <strong>{preview.stageName}</strong>, with the usual stage rules.</p>}
                <p className="bra-line bra-muted">Their open follow-up tasks move to the new counsellor; a lead with none gets a "call this lead" task. Each counsellor gets one notice. You can undo this for {undoDays} days.</p>
                {preview.warnings.map(w => <p key={w} className="bra-line bra-muted"><i className="bi bi-info-circle" /> {w}</p>)}
              </section>
            )}

            {missing && <p className="bra-line bra-warn" role="status"><i className="bi bi-exclamation-circle" /> {missing}</p>}
            <div className="bra-actions">
              <button className="btn btn-link btn-sm me-auto" onClick={openHistory}><i className="bi bi-clock-history" /> Recent reassignments</button>
              <button className="btn btn-outline-secondary btn-sm" onClick={onClose}>Cancel</button>
              {!preview
                ? <button className="btn btn-primary btn-sm" disabled={!canPreview || busy} onClick={doPreview}>{busy ? 'Working it out…' : 'Preview'}</button>
                : <button className="btn btn-primary btn-sm" disabled={busy || !preview.toReassign} onClick={start}>{busy ? 'Starting…' : `Reassign ${plural(preview.toReassign, 'lead')}`}</button>}
            </div>
          </>
        ))}
      </div>
    </Modal>
  );
};

export default BulkReassignDialog;
