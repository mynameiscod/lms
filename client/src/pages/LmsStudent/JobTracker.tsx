import React, { useCallback, useEffect, useState } from 'react';
import { jobApplicationApi, JobApplication, JobStatus, JOB_STATUSES } from '../../api/jobApplicationApi';
import { Empty, Field, Head, Icon, Loading, Note, Page, Sheet, Tabs, day, daysTo } from '../../components/studentUi';
import './lmsStudent.css';

type Draft = Partial<JobApplication>;
const blank: Draft = { company: '', role: '', location: '', workMode: '', jobUrl: '', salary: '', source: '', status: 'wishlist', contactName: '', contactEmail: '', nextAction: '', nextActionAt: '', notes: '' };
const HINT: Record<JobStatus, string> = { wishlist: 'Roles you want to apply to', applied: 'Waiting to hear back', interviewing: 'In the interview rounds', offer: 'Offers you received', rejected: 'Closed, for your records' };
const WORK: Record<string, string> = { onsite: 'On site', remote: 'Remote', hybrid: 'Hybrid' };

/** The LMS student's job applications, one column per stage (one tab per stage on a small screen). */
const JobTracker: React.FC = () => {
  const [apps, setApps] = useState<JobApplication[] | null>(null);
  const [edit, setEdit] = useState<Draft | null>(null);
  const [stage, setStage] = useState<JobStatus>('wishlist');
  const [drag, setDrag] = useState('');
  const [over, setOver] = useState<JobStatus | ''>('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try { const r = await jobApplicationApi.list(); setApps(r.applications || []); } catch { setApps((a) => a || []); setErr('Could not load your applications. Refresh the page to try again.'); }
  }, []);
  useEffect(() => { load(); }, [load]);
  // Open on the first stage that has something in it.
  useEffect(() => { if (apps?.length) setStage((s) => (apps.some((a) => a.status === s) ? s : JOB_STATUSES.find((x) => apps.some((a) => a.status === x.key))!.key)); }, [apps]);

  const move = async (id: string, status: JobStatus) => {
    setApps((l) => (l || []).map((a) => (a._id === id ? { ...a, status } : a)));
    try { await jobApplicationApi.move(id, status); setErr(''); } catch { setErr('Could not move it. Try again.'); load(); }
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    setBusy(true); setErr('');
    try {
      const { _id, status, order, createdAt, updatedAt, ...body } = edit as JobApplication;
      if (_id) {
        await jobApplicationApi.update(_id, body);
        // The stage has its own call; saving the details alone leaves it where it was.
        if (status !== apps?.find((a) => a._id === _id)?.status) await jobApplicationApi.move(_id, status);
      } else await jobApplicationApi.create(edit);
      setEdit(null); await load();
    } catch (x: any) { setErr(x?.response?.data?.message || 'Could not save. Try again.'); }
    setBusy(false);
  };
  const remove = async () => {
    if (!edit?._id || !window.confirm(`Delete ${edit.role} at ${edit.company}?`)) return;
    try { await jobApplicationApi.remove(edit._id); setEdit(null); await load(); } catch { setErr('Could not delete it. Try again.'); }
  };
  const open = (a: JobApplication) => { setErr(''); setEdit({ ...a, appliedAt: a.appliedAt?.slice(0, 10), nextActionAt: a.nextActionAt?.slice(0, 10) }); };
  const set = (k: keyof JobApplication) => (e: React.ChangeEvent<any>) => setEdit((d) => ({ ...d, [k]: e.target.value }));
  const text = (k: keyof JobApplication, p: React.InputHTMLAttributes<HTMLInputElement> = {}) => <input className="su-input" value={(edit?.[k] as string) || ''} onChange={set(k)} {...p} />;

  const card = (a: JobApplication) => {
    const n = a.nextActionAt ? daysTo(a.nextActionAt) : null;
    return (
      <button type="button" key={a._id} className={`jt-card ${drag === a._id ? 'lift' : ''}`} draggable onDragStart={() => setDrag(a._id!)} onDragEnd={() => setDrag('')} onClick={() => open(a)}>
        <b>{a.role}</b><span>{a.company}</span>
        {(a.location || a.workMode || a.salary) && <small>{[a.location, WORK[a.workMode || ''], a.salary].filter(Boolean).join(', ')}</small>}
        {a.nextAction && <small className={`jt-next ${n !== null && n < 0 ? 'late' : ''}`}><Icon name="bell" /> {a.nextAction}{a.nextActionAt ? `, ${day(a.nextActionAt)}` : ''}</small>}
      </button>
    );
  };
  const of = (s: JobStatus) => (apps || []).filter((a) => a.status === s);
  const add = (status: JobStatus = 'wishlist') => { setErr(''); setEdit({ ...blank, status }); };

  return (
    <Page>
      <Head title="Job tracker" sub="Every application in one place, from the first idea to the offer."><button type="button" className="su-btn" onClick={() => add()}><Icon name="plus" /> Add application</button></Head>
      {err && !edit && <Note tone="bad">{err}</Note>}
      {!apps ? <Loading rows={2} height={220} /> : !apps.length ? (
        <Empty icon="briefcase" title="No applications yet"><p>Add a role you want to apply to. Set a reminder for the next step, and move it along as things progress.</p><button type="button" className="su-btn" onClick={() => add()}>Add your first application</button></Empty>
      ) : <>
        <div className="jt-tabs"><Tabs label="Stage" value={stage} onChange={(s) => setStage(s as JobStatus)} items={JOB_STATUSES.map((s) => ({ key: s.key, label: s.label, count: of(s.key).length }))} /></div>
        <div className="jt-board">
          {JOB_STATUSES.map((s) => (
            <section key={s.key} className={`jt-col ${stage === s.key ? 'open' : ''} ${over === s.key ? 'over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setOver(s.key); }} onDragLeave={() => setOver('')}
              onDrop={() => { setOver(''); const a = apps.find((x) => x._id === drag); if (a && a.status !== s.key) move(a._id!, s.key); }}>
              <header><h2>{s.label}</h2><span>{of(s.key).length}</span></header>
              {of(s.key).map(card)}
              {!of(s.key).length && <p className="jt-none">{HINT[s.key]}</p>}
            </section>
          ))}
        </div>
      </>}

      {edit && (
        <Sheet title={edit._id ? `${edit.role || 'Application'}` : 'Add application'} sub={edit._id ? edit.company : undefined} onClose={() => { if (!busy) setEdit(null); }}
          footer={<>{edit._id && <button type="button" className="su-btn danger first" onClick={remove}>Delete</button>}<button type="button" className="su-btn quiet" onClick={() => setEdit(null)}>Cancel</button><button form="jt-form" className="su-btn" disabled={busy}>{busy ? 'Saving' : edit._id ? 'Save changes' : 'Add application'}</button></>}>
          <form id="jt-form" className="su-form" onSubmit={save}>
            {err && <div className="wide"><Note tone="bad">{err}</Note></div>}
            <Field label="Company">{text('company', { required: true, autoFocus: !edit._id })}</Field>
            <Field label="Role">{text('role', { required: true })}</Field>
            <Field label="Stage"><select className="su-input" value={edit.status} onChange={set('status')}>{JOB_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></Field>
            <Field label="Applied on">{text('appliedAt', { type: 'date' })}</Field>
            <Field label="Next step">{text('nextAction', { placeholder: 'Follow up with the recruiter' })}</Field>
            <Field label="Do it by">{text('nextActionAt', { type: 'date' })}</Field>
            <Field label="Location">{text('location')}</Field>
            <Field label="Work mode"><select className="su-input" value={edit.workMode || ''} onChange={set('workMode')}><option value="">Not given</option>{Object.entries(WORK).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="Salary">{text('salary', { placeholder: '₹6 to 8 LPA' })}</Field>
            <Field label="Found on">{text('source', { placeholder: 'LinkedIn, Naukri, referral' })}</Field>
            <Field label="Contact name">{text('contactName')}</Field>
            <Field label="Contact email">{text('contactEmail', { type: 'email' })}</Field>
            <Field label="Job link" wide hint={edit.jobUrl && /^https?:/.test(edit.jobUrl) ? <a className="su-link" href={edit.jobUrl} target="_blank" rel="noreferrer">Open the job <Icon name="arrow-up-right-from-square" /></a> : undefined}>{text('jobUrl', { placeholder: 'https://' })}</Field>
            <Field label="Notes" wide><textarea className="su-input" value={edit.notes || ''} onChange={set('notes')} /></Field>
          </form>
        </Sheet>
      )}
    </Page>
  );
};

export default JobTracker;
