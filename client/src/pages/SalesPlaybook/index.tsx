import React, { useEffect, useState } from 'react';
import { salesPlaybookApi, playbookErr, Playbook, PlaybookObjection } from '../../api/salesPlaybookApi';
import './SalesPlaybook.css';

/**
 * Sales Playbook: what CodeBegun wants every sales call to sound like. The call coach judges each
 * uploaded call against this, and its "say this instead" lines may only use facts written here.
 * Design: docs/design/sales-call-coach.md.
 */

type ListKey = 'courses' | 'offers' | 'steps' | 'objections';
const EMPTY: Record<ListKey, any> = {
  courses: { name: '', duration: '', fee: '', emi: '', suits: '' },
  offers: { text: '', validUntil: '' },
  steps: { name: '', detail: '' },
  objections: { objection: '', answer: '', avoid: '' },
};
const day = (d?: string | null) => (d ? String(d).slice(0, 10) : '');

export default function SalesPlaybookPage() {
  const [pb, setPb] = useState<Playbook | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'danger' | 'info'; text: string } | null>(null);
  const [drafts, setDrafts] = useState<PlaybookObjection[] | null>(null);
  const [finding, setFinding] = useState(false);
  // The two one-per-line boxes keep their raw text so a new empty line can be typed.
  const [neverSayText, setNeverSayText] = useState('');
  const [toneText, setToneText] = useState('');
  const load = (p: Playbook) => { setPb(p); setNeverSayText(p.neverSay.join('\n')); setToneText(p.tone.join('\n')); };

  useEffect(() => {
    salesPlaybookApi.get().then(load).catch((e) => setMsg({ type: 'danger', text: playbookErr(e, 'Could not load the playbook') }));
  }, []);

  if (!pb) return <div className="spb-page">{msg ? <div className={`alert alert-${msg.type}`}>{msg.text}</div> : <div className="spb-muted">Loading…</div>}</div>;

  const set = (patch: Partial<Playbook>) => { setPb({ ...pb, ...patch }); setDirty(true); };
  const setRow = (key: ListKey, i: number, field: string, value: string) => {
    const rows = [...(pb[key] as any[])];
    rows[i] = { ...rows[i], [field]: value };
    set({ [key]: rows } as any);
  };
  const addRow = (key: ListKey) => set({ [key]: [...(pb[key] as any[]), { ...EMPTY[key] }] } as any);
  const removeRow = (key: ListKey, i: number) => set({ [key]: (pb[key] as any[]).filter((_, j) => j !== i) } as any);
  const moveRow = (key: ListKey, i: number, by: number) => {
    const rows = [...(pb[key] as any[])];
    const j = i + by;
    if (j < 0 || j >= rows.length) return;
    [rows[i], rows[j]] = [rows[j], rows[i]];
    set({ [key]: rows } as any);
  };
  const lines = (v: string) => v.split('\n').map((x) => x.trim()).filter(Boolean);

  const save = async () => {
    setSaving(true); setMsg(null);
    try {
      const saved = await salesPlaybookApi.save(pb);
      load(saved); setDirty(false);
      setMsg({ type: 'success', text: `Playbook saved (version ${saved.version}).${saved.coachEnabled ? ' New calls are coached against it.' : ''}` });
    } catch (e) { setMsg({ type: 'danger', text: playbookErr(e, 'Could not save') }); }
    finally { setSaving(false); }
  };

  const toggleCoach = async () => {
    setMsg(null);
    try {
      const next = await salesPlaybookApi.setCoach(!pb.coachEnabled);
      setPb({ ...pb, coachEnabled: !!next.coachEnabled });
      setMsg({ type: 'success', text: next.coachEnabled ? 'Sales coach is on. New call uploads are coached against this playbook.' : 'Sales coach is off. Calls are analysed the old way.' });
    } catch (e) { setMsg({ type: 'danger', text: playbookErr(e) }); }
  };

  const findObjections = async () => {
    setFinding(true); setMsg(null);
    try { setDrafts(await salesPlaybookApi.suggestObjections()); }
    catch (e) { setMsg({ type: 'danger', text: playbookErr(e, 'Could not read past calls') }); }
    finally { setFinding(false); }
  };
  const addDraft = (d: PlaybookObjection) => {
    set({ objections: [...pb.objections, { objection: d.objection, answer: d.answer, avoid: d.avoid || '' }] });
    setDrafts((ds) => (ds || []).filter((x) => x !== d));
  };

  const rowTools = (key: ListKey, i: number, n: number) => (
    <div className="spb-tools">
      <button type="button" className="spb-icon" onClick={() => moveRow(key, i, -1)} disabled={i === 0} aria-label="Move up">▲</button>
      <button type="button" className="spb-icon" onClick={() => moveRow(key, i, 1)} disabled={i === n - 1} aria-label="Move down">▼</button>
      <button type="button" className="spb-link danger" onClick={() => removeRow(key, i)}>Remove</button>
    </div>
  );

  return (
    <div className="spb-page">
      <header className="spb-head">
        <div>
          <h1>Sales Playbook</h1>
          <p>How CodeBegun wants every sales call to go. The call coach checks each uploaded call against this page, and its “say this instead” lines only use the facts written here, so keep fees and offers up to date.</p>
        </div>
        <button className="spb-btn spb-primary" onClick={save} disabled={saving || !dirty}>{saving ? 'Saving…' : dirty ? 'Save' : 'Saved'}</button>
      </header>

      {msg && <div className={`alert alert-${msg.type} py-2`} role="status">{msg.text}</div>}

      <section className={`spb-card spb-switch${pb.coachEnabled ? ' on' : ''}`}>
        <div>
          <h2>Sales coach {pb.coachEnabled ? 'is ON' : 'is OFF'}</h2>
          <p className="spb-muted">
            {pb.coachEnabled
              ? 'New call recordings are coached against this playbook. Old calls keep their old analysis until someone presses “Re-coach” on the lead page.'
              : pb.version
                ? 'Calls are still analysed the old, generic way. Switch on when the playbook is ready.'
                : 'Fill in and save the playbook first, then switch the coach on.'}
          </p>
        </div>
        <button className={`spb-btn ${pb.coachEnabled ? '' : 'spb-primary'}`} onClick={toggleCoach} disabled={dirty || !pb.version} title={dirty ? 'Save your changes first' : ''}>
          {pb.coachEnabled ? 'Switch off' : 'Switch on'}
        </button>
      </section>

      {pb.isStarter && <div className="alert alert-info py-2">This is a starter playbook. Add your courses, fees and offers, check the steps and objections, then save.</div>}

      <section className="spb-card">
        <h2>About us</h2>
        <p className="spb-muted">A few lines the coach can rely on: who we are, where, what we are allowed to say about placements.</p>
        <textarea className="form-control" rows={4} maxLength={3000} value={pb.about} onChange={(e) => set({ about: e.target.value })} />
      </section>

      <section className="spb-card">
        <h2>Courses</h2>
        <p className="spb-muted">The coach flags a counsellor who quotes a different fee or duration than written here.</p>
        {pb.courses.length === 0 && <div className="spb-empty">No courses yet.</div>}
        {pb.courses.map((c, i) => (
          <div className="spb-row" key={i}>
            <div className="spb-grid spb-grid-5">
              <label>Course<input className="form-control" value={c.name} onChange={(e) => setRow('courses', i, 'name', e.target.value)} placeholder="Java Full Stack" /></label>
              <label>Duration<input className="form-control" value={c.duration || ''} onChange={(e) => setRow('courses', i, 'duration', e.target.value)} placeholder="6 months" /></label>
              <label>Fee<input className="form-control" value={c.fee || ''} onChange={(e) => setRow('courses', i, 'fee', e.target.value)} placeholder="₹" /></label>
              <label>EMI<input className="form-control" value={c.emi || ''} onChange={(e) => setRow('courses', i, 'emi', e.target.value)} placeholder="₹ × months" /></label>
              <label>Suits<input className="form-control" value={c.suits || ''} onChange={(e) => setRow('courses', i, 'suits', e.target.value)} placeholder="Freshers, B.Tech" /></label>
            </div>
            {rowTools('courses', i, pb.courses.length)}
          </div>
        ))}
        <button className="spb-btn" onClick={() => addRow('courses')}>+ Add course</button>
      </section>

      <section className="spb-card">
        <h2>Current offers</h2>
        <p className="spb-muted">Only offers listed here are suggested. An offer stops being used after its last date. With no offers, the coach never suggests a discount.</p>
        {pb.offers.length === 0 && <div className="spb-empty">No offers.</div>}
        {pb.offers.map((o, i) => (
          <div className="spb-row" key={i}>
            <div className="spb-grid spb-grid-offer">
              <label>Offer<input className="form-control" value={o.text} onChange={(e) => setRow('offers', i, 'text', e.target.value)} placeholder="Referral ₹1,500 per friend who joins and pays in full" /></label>
              <label>Valid until<input type="date" className="form-control" value={day(o.validUntil)} onChange={(e) => setRow('offers', i, 'validUntil', e.target.value)} /></label>
            </div>
            {rowTools('offers', i, pb.offers.length)}
          </div>
        ))}
        <button className="spb-btn" onClick={() => addRow('offers')}>+ Add offer</button>
      </section>

      <section className="spb-card">
        <h2>Call steps</h2>
        <p className="spb-muted">What every call should do, in order. Each coached call gets a checklist of these: done, partly or missed.</p>
        {pb.steps.map((s, i) => (
          <div className="spb-row" key={i}>
            <div className="spb-grid spb-grid-step">
              <label>Step {i + 1}<input className="form-control" value={s.name} onChange={(e) => setRow('steps', i, 'name', e.target.value)} /></label>
              <label>What good looks like<input className="form-control" value={s.detail || ''} onChange={(e) => setRow('steps', i, 'detail', e.target.value)} /></label>
            </div>
            {rowTools('steps', i, pb.steps.length)}
          </div>
        ))}
        <button className="spb-btn" onClick={() => addRow('steps')}>+ Add step</button>
      </section>

      <section className="spb-card">
        <div className="spb-between">
          <h2>Objections</h2>
          <button className="spb-btn" onClick={findObjections} disabled={finding}>{finding ? 'Reading past calls…' : '✨ Find common objections in past calls'}</button>
        </div>
        <p className="spb-muted">What students say, the answer we want, and what not to do. The coach uses your answer to write the better line.</p>

        {drafts && (
          <div className="spb-drafts">
            <div className="spb-between"><strong>Found in the last 200 calls</strong><button className="spb-link" onClick={() => setDrafts(null)}>Close</button></div>
            {drafts.length === 0 && <div className="spb-muted">Nothing new found.</div>}
            {drafts.map((d, i) => (
              <div className="spb-draft" key={i}>
                <div><strong>“{d.objection}”</strong>{d.seen ? <span className="spb-muted"> · in about {d.seen} calls</span> : null}</div>
                <div className="spb-muted">Answer: {d.answer}</div>
                {d.avoid && <div className="spb-muted">Avoid: {d.avoid}</div>}
                <button className="spb-link" onClick={() => addDraft(d)}>+ Add to playbook</button>
              </div>
            ))}
          </div>
        )}

        {pb.objections.map((o, i) => (
          <div className="spb-row" key={i}>
            <div className="spb-grid spb-grid-obj">
              <label>Student says<input className="form-control" value={o.objection} onChange={(e) => setRow('objections', i, 'objection', e.target.value)} /></label>
              <label>Our answer<textarea className="form-control" rows={2} value={o.answer} onChange={(e) => setRow('objections', i, 'answer', e.target.value)} /></label>
              <label>Avoid<input className="form-control" value={o.avoid || ''} onChange={(e) => setRow('objections', i, 'avoid', e.target.value)} /></label>
            </div>
            {rowTools('objections', i, pb.objections.length)}
          </div>
        ))}
        <button className="spb-btn" onClick={() => addRow('objections')}>+ Add objection</button>
      </section>

      <section className="spb-card spb-two">
        <div>
          <h2>Never say or promise</h2>
          <p className="spb-muted">One per line. Saying any of these is flagged in red on the call.</p>
          <textarea className="form-control" rows={5} value={neverSayText} onChange={(e) => { setNeverSayText(e.target.value); set({ neverSay: lines(e.target.value) }); }} />
        </div>
        <div>
          <h2>Tone</h2>
          <p className="spb-muted">One per line.</p>
          <textarea className="form-control" rows={5} value={toneText} onChange={(e) => { setToneText(e.target.value); set({ tone: lines(e.target.value) }); }} />
        </div>
      </section>

      <div className="spb-foot">
        {pb.version ? <span className="spb-muted">Version {pb.version}{pb.updatedAt ? ` · saved ${new Date(pb.updatedAt).toLocaleString()}` : ''}</span> : <span />}
        <button className="spb-btn spb-primary" onClick={save} disabled={saving || !dirty}>{saving ? 'Saving…' : dirty ? 'Save' : 'Saved'}</button>
      </div>
    </div>
  );
}
