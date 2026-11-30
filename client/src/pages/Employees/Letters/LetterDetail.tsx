import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { employeesApi, EmployeeConfig } from '../../../api/employeesApi';
import { hrLettersApi, letterErr, Letter, LetterSettings, LetterTemplate, SalaryRow, statusLabel, statusTone, inr } from '../../../api/hrLettersApi';
import { useLetterPerms } from './index';
import '../employees.css';
import './letters.css';

const fmtDate = (s?: string | null) => (s ? new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const fmtStamp = (s?: string) => (s ? new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const isoDay = (s?: string | null) => (s ? new Date(s).toISOString().slice(0, 10) : '');

const ACTION_LABEL: Record<string, string> = {
  created: 'Prepared', edited: 'Edited', submitted: 'Sent for approval', approved: 'Approved', rejected: 'Sent back', back_to_draft: 'Back to draft',
  sent: 'Sent', resent: 'Sent again', send_failed: 'Sending failed', viewed: 'Opened by the person', accepted: 'Accepted and signed', declined: 'Declined',
  withdrawn: 'Withdrawn', expired: 'Expired', employee_created: 'Employee record created', employee_not_created: 'Employee record NOT created',
  document_uploaded: 'Document uploaded', documents_completed: 'All joining documents in', reminded: 'Reminder sent',
};

const STEPS = ['Prepared', 'Approved', 'Sent', 'Opened', 'Accepted'];
const STEPS_NO_REPLY = ['Prepared', 'Approved', 'Issued', 'Opened'];
const ORDER = ['draft', 'pending_approval', 'approved', 'sent', 'viewed', 'accepted'];

/** The letter as the person will read it (a screen version of the PDF). */
const Paper: React.FC<{ l: Letter; settings: LetterSettings | null; logo: string }> = ({ l, settings, logo }) => {
  const total = l.salaryRows.reduce((n, r) => n + r.annual, 0);
  return (
    <div className="ltr-paper">
      <div className="ltr-paper-head">
        <div>{logo ? <img src={logo} alt="" /> : null}</div>
        <div className="ltr-paper-co"><b>{settings?.companyName}</b><span>{settings?.address}</span></div>
      </div>
      <div className="ltr-paper-meta"><span>{l.refNo ? `Ref: ${l.refNo}` : 'Ref: given when sent'}</span><span>Date: {fmtDate(l.sentAt || new Date().toISOString())}</span></div>
      <div style={{ fontSize: 14 }}><b>To,</b><br />{l.name}{l.candidate?.address ? <><br /><span className="emp-muted">{l.candidate.address}</span></> : null}</div>
      {l.subject && <div className="ltr-paper-subject">Subject: {l.subject}</div>}
      <div className="ltr-paper-body">{l.body}</div>
      <div className="ltr-paper-sign">For {settings?.companyName}<b>{settings?.signatoryName || 'Authorised Signatory'}</b><span className="emp-muted">{settings?.signatoryTitle}</span></div>
      {l.includeSalaryTable && l.salaryRows.length > 0 && (
        <div style={{ marginTop: 28 }}>
          <b>Annexure A — Compensation structure</b>
          <table className="ltr-salary">
            <thead><tr><th>Component</th><th className="num">Per month</th><th className="num">Per year</th></tr></thead>
            <tbody>{l.salaryRows.map((r) => <tr key={r.name}><td>{r.name}</td><td className="num">{inr(r.monthly)}</td><td className="num">{inr(r.annual)}</td></tr>)}</tbody>
            <tfoot><tr><td>Total cost to company</td><td className="num">{inr(total / 12)}</td><td className="num">{inr(total)}</td></tr></tfoot>
          </table>
        </div>
      )}
    </div>
  );
};

const LetterDetail: React.FC = () => {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { canManage, canApprove } = useLetterPerms();
  const [l, setL] = useState<Letter | null>(null);
  const [settings, setSettings] = useState<LetterSettings | null>(null);
  const [logo, setLogo] = useState('');
  const [templates, setTemplates] = useState<LetterTemplate[]>([]);
  const [config, setConfig] = useState<EmployeeConfig | null>(null);
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err' | 'info'; text: string } | null>(null);
  const [link, setLink] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try { setL(await hrLettersApi.get(id)); } catch (e) { setMsg({ tone: 'err', text: letterErr(e) }); }
  }, [id]);
  useEffect(() => {
    load();
    hrLettersApi.settings().then((s) => { setSettings(s); if (s.logoFileId) hrLettersApi.assetUrl('logo').then(setLogo).catch(() => undefined); }).catch(() => undefined);
    hrLettersApi.templates().then(setTemplates).catch(() => undefined);
    employeesApi.config().then(setConfig).catch(() => undefined);
  }, [load]);

  const run = async (fn: () => Promise<any>, ok?: string) => {
    setBusy(true); setMsg(null);
    try { const r = await fn(); if (ok) setMsg({ tone: 'ok', text: ok }); return r; } catch (e) { setMsg({ tone: 'err', text: letterErr(e) }); return null; } finally { setBusy(false); }
  };

  const startEdit = () => {
    if (!l) return;
    setDraft({
      candidate: { ...(l.candidate || {}) },
      fields: { ...l.fields, joiningDate: isoDay(l.fields.joiningDate), effectiveDate: isoDay(l.fields.effectiveDate), exitDate: isoDay(l.fields.exitDate) },
      subject: l.subject, body: l.body, salaryRows: l.salaryRows.map((r) => ({ ...r })), includeSalaryTable: l.includeSalaryTable,
    });
    setEdit(true);
  };
  const warnReapproval = l && ['approved', 'pending_approval'].includes(l.status);

  const saveEdit = async (extra: any = {}) => {
    if (!l || !draft) return;
    const body: any = { fields: { ...draft.fields, ctc: Number(draft.fields.ctc) || 0, previousCtc: Number(draft.fields.previousCtc) || 0 }, subject: draft.subject, body: draft.body, salaryRows: draft.salaryRows, includeSalaryTable: draft.includeSalaryTable, ...extra };
    if (l.newHire) body.candidate = draft.candidate;
    if (extra.recomputeSalary || extra.refill) delete body.salaryRows;
    if (extra.refill) { delete body.subject; delete body.body; }
    const r = await run(() => hrLettersApi.update(l._id, body), extra.refill ? 'Text filled in again from the template.' : 'Saved.');
    if (r) { setL(r); if (extra.refill || extra.recomputeSalary) setDraft({ ...draft, subject: r.subject, body: r.body, salaryRows: r.salaryRows.map((x: SalaryRow) => ({ ...x })) }); else setEdit(false); }
  };

  const doSend = async (linkOnly: boolean) => {
    if (!l) return;
    const r = await run(() => hrLettersApi.send(l._id, linkOnly));
    if (r) {
      setL(r.letter); setLink(r.link);
      setMsg({ tone: r.errors.length ? 'info' : 'ok', text: linkOnly ? 'Issued. Copy the link below and share it with the person.' : `Sent by ${r.sentVia.join(' and ')}.${r.errors.length ? ` Not sent: ${r.errors.join(' ')}` : ''}` });
    }
  };

  if (!l) return <div className="emp-page">{msg ? <div className="emp-msg err">{msg.text}</div> : <div className="emp-empty">Loading…</div>}</div>;

  const st = l.status;
  const stepIndex = ORDER.indexOf(st);
  const salaryTotal = (draft?.salaryRows || []).reduce((n: number, r: SalaryRow) => n + (Number(r.annual) || 0), 0);

  return (
    <div className="emp-page">
      <div className="emp-head">
        <div>
          <h1>{l.typeLabel} — {l.name || 'Unnamed'}</h1>
          <p className="emp-sub">{l.fields.designation}{l.fields.department ? ` · ${l.fields.department}` : ''}{l.refNo ? ` · ${l.refNo}` : ''} · prepared by {l.createdByName || '—'}</p>
        </div>
        <div className="emp-actions">
          <button type="button" className="emp-btn ghost" onClick={() => navigate('/employees/letters')}>← All letters</button>
          <button type="button" className="emp-btn ghost" onClick={() => run(() => hrLettersApi.openPdf(l._id, l.signedPdfFileId ? 'signed' : l.pdfFileId ? 'issued' : 'preview'))}>
            {l.signedPdfFileId ? 'Signed PDF' : l.pdfFileId ? 'Issued PDF' : 'Preview PDF'}
          </button>
        </div>
      </div>
      {msg && <div className={`emp-msg ${msg.tone}`}>{msg.text}</div>}
      {st === 'draft' && l.rejectionNote && <div className="ltr-banner warn"><b>Sent back by the approver:</b> {l.rejectionNote}</div>}
      {st === 'accepted' && <div className="ltr-banner good">Accepted on {fmtStamp(l.acceptedAt)} — signed as “{l.signature?.typedName}”, code verified on {l.signature?.otpPhone}.</div>}
      {st === 'declined' && <div className="ltr-banner bad">Declined on {fmtStamp(l.declinedAt)}: “{l.declineReason}”</div>}
      {st === 'withdrawn' && <div className="ltr-banner bad">Withdrawn{l.withdrawReason ? `: ${l.withdrawReason}` : ''}. The link no longer works.</div>}
      {st === 'expired' && <div className="ltr-banner warn">Expired on {fmtDate(l.validUntil)} without a reply. Prepare a new letter to offer again.</div>}

      <div className="ltr-layout">
        <div>
          {edit && draft ? (
            <div className="emp-card">
              <h2>Edit letter</h2>
              {warnReapproval && <div className="ltr-banner warn">Saving changes sends this letter back to draft. It will need approval again.</div>}
              {l.newHire && (
                <div className="emp-grid c2" style={{ marginBottom: 12 }}>
                  {(['firstName', 'lastName', 'phone', 'email'] as const).map((k) => (
                    <div className="emp-field" key={k}><label htmlFor={`ed-${k}`}>{{ firstName: 'First name', lastName: 'Last name', phone: 'Mobile', email: 'Email' }[k]}</label>
                      <input id={`ed-${k}`} className="emp-input" value={draft.candidate[k] || ''} onChange={(e) => setDraft({ ...draft, candidate: { ...draft.candidate, [k]: e.target.value } })} /></div>
                  ))}
                  <div className="emp-field" style={{ gridColumn: '1 / -1' }}><label htmlFor="ed-addr">Address</label><input id="ed-addr" className="emp-input" value={draft.candidate.address || ''} onChange={(e) => setDraft({ ...draft, candidate: { ...draft.candidate, address: e.target.value } })} /></div>
                </div>
              )}
              {l.type === 'hike' && (
                <div className="emp-grid c3" style={{ marginBottom: 12 }}>
                  <div className="emp-field"><label htmlFor="ed-pctc">Previous CTC (₹)</label><input id="ed-pctc" className="emp-input" type="number" min={0} value={draft.fields.previousCtc || 0} onChange={(e) => setDraft({ ...draft, fields: { ...draft.fields, previousCtc: e.target.value } })} /></div>
                  <div className="emp-field"><label htmlFor="ed-eff">Effective from</label><input id="ed-eff" className="emp-input" type="date" value={draft.fields.effectiveDate || ''} onChange={(e) => setDraft({ ...draft, fields: { ...draft.fields, effectiveDate: e.target.value } })} /></div>
                  <div className="emp-field"><label htmlFor="ed-pdes">Previous designation (if promoted)</label><input id="ed-pdes" className="emp-input" value={draft.fields.previousDesignation || ''} onChange={(e) => setDraft({ ...draft, fields: { ...draft.fields, previousDesignation: e.target.value } })} /></div>
                </div>
              )}
              {(l.type === 'experience' || l.type === 'relieving') && (
                <div className="emp-grid c3" style={{ marginBottom: 12 }}>
                  <div className="emp-field"><label htmlFor="ed-exit">Last working day</label><input id="ed-exit" className="emp-input" type="date" value={draft.fields.exitDate || ''} onChange={(e) => setDraft({ ...draft, fields: { ...draft.fields, exitDate: e.target.value } })} /></div>
                </div>
              )}
              <div className="emp-grid c3" style={{ marginBottom: 12 }}>
                <div className="emp-field"><label htmlFor="ed-des">Designation</label><input id="ed-des" className="emp-input" list="ed-des-l" value={draft.fields.designation} onChange={(e) => setDraft({ ...draft, fields: { ...draft.fields, designation: e.target.value } })} /><datalist id="ed-des-l">{(config?.designations || []).map((x) => <option key={x} value={x} />)}</datalist></div>
                <div className="emp-field"><label htmlFor="ed-dep">Department</label><input id="ed-dep" className="emp-input" value={draft.fields.department} onChange={(e) => setDraft({ ...draft, fields: { ...draft.fields, department: e.target.value } })} /></div>
                <div className="emp-field"><label htmlFor="ed-typ">Employment type</label><input id="ed-typ" className="emp-input" value={draft.fields.employmentType} onChange={(e) => setDraft({ ...draft, fields: { ...draft.fields, employmentType: e.target.value } })} /></div>
                <div className="emp-field"><label htmlFor="ed-loc">Work location</label><input id="ed-loc" className="emp-input" value={draft.fields.workLocation} onChange={(e) => setDraft({ ...draft, fields: { ...draft.fields, workLocation: e.target.value } })} /></div>
                <div className="emp-field"><label htmlFor="ed-jd">Date of joining</label><input id="ed-jd" className="emp-input" type="date" value={draft.fields.joiningDate || ''} onChange={(e) => setDraft({ ...draft, fields: { ...draft.fields, joiningDate: e.target.value } })} /></div>
                <div className="emp-field"><label htmlFor="ed-ctc">{l.type === 'hike' ? 'New annual CTC (₹)' : 'Annual CTC (₹)'}</label><input id="ed-ctc" className="emp-input" type="number" min={0} value={draft.fields.ctc} onChange={(e) => setDraft({ ...draft, fields: { ...draft.fields, ctc: e.target.value } })} /></div>
                <div className="emp-field"><label htmlFor="ed-mgr">Reporting to (as printed)</label><input id="ed-mgr" className="emp-input" value={draft.fields.reportingManagerName} onChange={(e) => setDraft({ ...draft, fields: { ...draft.fields, reportingManagerName: e.target.value } })} /></div>
                <div className="emp-field"><label htmlFor="ed-prob">Probation (months)</label><input id="ed-prob" className="emp-input" type="number" min={0} value={draft.fields.probationMonths} onChange={(e) => setDraft({ ...draft, fields: { ...draft.fields, probationMonths: Number(e.target.value) } })} /></div>
                <div className="emp-field"><label htmlFor="ed-not">Notice (days)</label><input id="ed-not" className="emp-input" type="number" min={0} value={draft.fields.noticeDays} onChange={(e) => setDraft({ ...draft, fields: { ...draft.fields, noticeDays: Number(e.target.value) } })} /></div>
              </div>
              <div className="emp-row" style={{ marginBottom: 10, gap: 8 }}>
                <span className="emp-hint" style={{ margin: 0 }}>Changed the details above? Fill the text in again from a template:</span>
                <select className="emp-select" style={{ width: 'auto' }} aria-label="Template" defaultValue={l.templateId || ''} id="ed-tpl">
                  {templates.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                </select>
                <button type="button" className="emp-btn sm ghost" disabled={busy} onClick={() => { if (window.confirm('Replace the subject and text with the template, filled in with the details above? Your manual edits to the text will be lost.')) saveEdit({ refill: true, templateId: (document.getElementById('ed-tpl') as HTMLSelectElement)?.value }); }}>Re-fill text</button>
              </div>
              <div className="emp-field" style={{ marginBottom: 10 }}><label htmlFor="ed-subj">Subject</label><input id="ed-subj" className="emp-input" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} /></div>
              <div className="emp-field"><label htmlFor="ed-body">Letter text</label><textarea id="ed-body" className="emp-textarea ltr-body-edit" value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} /></div>

              <h3>Salary breakup</h3>
              <label className="emp-row" style={{ fontSize: 13.5, marginBottom: 6 }}><input type="checkbox" checked={draft.includeSalaryTable} onChange={(e) => setDraft({ ...draft, includeSalaryTable: e.target.checked })} /> Include as Annexure A</label>
              {draft.includeSalaryTable && (
                <>
                  <table className="ltr-salary">
                    <thead><tr><th>Component</th><th className="num">Per year (₹)</th><th className="num">Per month</th><th /></tr></thead>
                    <tbody>
                      {draft.salaryRows.map((r: SalaryRow, i: number) => (
                        <tr key={i}>
                          <td><input aria-label="Component" value={r.name} onChange={(e) => setDraft({ ...draft, salaryRows: draft.salaryRows.map((x: SalaryRow, j: number) => (j === i ? { ...x, name: e.target.value } : x)) })} /></td>
                          <td><input className="num" type="number" min={0} aria-label="Per year" value={r.annual} onChange={(e) => setDraft({ ...draft, salaryRows: draft.salaryRows.map((x: SalaryRow, j: number) => (j === i ? { ...x, annual: Number(e.target.value), monthly: Math.round(Number(e.target.value) / 12) } : x)) })} /></td>
                          <td className="num">{inr(r.annual / 12)}</td>
                          <td><button type="button" className="ltr-x" aria-label="Remove line" onClick={() => setDraft({ ...draft, salaryRows: draft.salaryRows.filter((_: any, j: number) => j !== i) })}>✕</button></td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot><tr><td>Total</td><td className="num" style={{ color: Math.abs(salaryTotal - Number(draft.fields.ctc)) > 12 ? '#b91c1c' : undefined }}>{inr(salaryTotal)}</td><td className="num">{inr(salaryTotal / 12)}</td><td /></tr></tfoot>
                  </table>
                  <div className="emp-row" style={{ marginTop: 8 }}>
                    <button type="button" className="emp-btn sm ghost" onClick={() => setDraft({ ...draft, salaryRows: [...draft.salaryRows, { name: '', annual: 0, monthly: 0 }] })}>+ Line</button>
                    <button type="button" className="emp-btn sm ghost" disabled={busy} onClick={() => saveEdit({ recomputeSalary: true })}>Recalculate from CTC</button>
                    {Math.abs(salaryTotal - Number(draft.fields.ctc)) > 12 && <span className="emp-hint" style={{ color: '#b91c1c', margin: 0 }}>Must add up to the CTC ({inr(Number(draft.fields.ctc))}).</span>}
                  </div>
                </>
              )}
              <div className="emp-row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
                <button type="button" className="emp-btn ghost" onClick={() => setEdit(false)} disabled={busy}>Cancel</button>
                <button type="button" className="emp-btn" onClick={() => saveEdit()} disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
              </div>
            </div>
          ) : <Paper l={l} settings={settings} logo={logo} />}
        </div>

        <div className="ltr-side">
          <div className="emp-card">
            <div className="ltr-status"><span className={`emp-badge ${statusTone(st, l.requiresAcceptance)}`}>{statusLabel(st, l.requiresAcceptance)}</span>{l.validUntil && ['sent', 'viewed'].includes(st) && <span className="emp-muted" style={{ fontSize: 12.5 }}>valid until {fmtDate(l.validUntil)}</span>}</div>
            <ul className="ltr-steps">
              {(l.requiresAcceptance ? STEPS : STEPS_NO_REPLY).map((label, i, all) => {
                const done = stepIndex > i || st === 'accepted' || (!l.requiresAcceptance && st === 'viewed' && i === all.length - 1);
                const now = stepIndex === i && st !== 'accepted' && !done;
                return <li key={label} className={done ? 'done' : now ? 'now' : ''}><i className={`fa-solid ${done ? 'fa-circle-check' : now ? 'fa-circle-dot' : 'fa-circle'}`} aria-hidden="true" />{label}</li>;
              })}
            </ul>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
              {st === 'draft' && canManage && !edit && <>
                <button type="button" className="emp-btn" disabled={busy} onClick={async () => { const r = await run(() => hrLettersApi.submit(l._id), 'Sent for approval.'); if (r) setL(r); }}>Send for approval</button>
                <button type="button" className="emp-btn ghost" onClick={startEdit}>Edit letter</button>
                {!l.pdfFileId && <button type="button" className="emp-btn ghost sm" disabled={busy} onClick={async () => { if (window.confirm('Delete this draft?')) { const r = await run(() => hrLettersApi.remove(l._id)); if (r) navigate('/employees/letters'); } }}>Delete draft</button>}
              </>}

              {st === 'pending_approval' && <>
                {canApprove ? <>
                  <textarea className="emp-textarea" style={{ minHeight: 56 }} placeholder="Note (needed if you send it back)" aria-label="Approval note" value={note} onChange={(e) => setNote(e.target.value)} />
                  <button type="button" className="emp-btn good" disabled={busy} onClick={async () => { const r = await run(() => hrLettersApi.approve(l._id, note), 'Approved. HR can send it now.'); if (r) { setL(r); setNote(''); } }}>Approve</button>
                  <button type="button" className="emp-btn ghost" disabled={busy} onClick={async () => { const r = await run(() => hrLettersApi.reject(l._id, note), 'Sent back to HR with your note.'); if (r) { setL(r); setNote(''); } }}>Send back with note</button>
                </> : <p className="emp-hint" style={{ margin: 0 }}>Waiting for an approver. You will be able to send it once it is approved.</p>}
                {canManage && !edit && <button type="button" className="emp-btn ghost sm" onClick={startEdit}>Edit (needs approval again)</button>}
              </>}

              {st === 'approved' && canManage && <>
                <p className="emp-hint" style={{ margin: 0 }}>Approved by {l.approvedByName}. Sending emails the PDF{l.contact?.email ? ` to ${l.contact.email}` : ''} and sends a WhatsApp link{l.contact?.phone ? ` to ${l.contact.phone}` : ''}.{l.requiresAcceptance ? '' : ' No reply is needed — a copy is filed on the employee profile.'}</p>
                <button type="button" className="emp-btn" disabled={busy} onClick={() => doSend(false)}>{busy ? 'Sending…' : 'Send letter'}</button>
                <button type="button" className="emp-btn ghost sm" disabled={busy} onClick={() => doSend(true)}>Copy link instead (share it yourself)</button>
                {!edit && <button type="button" className="emp-btn ghost sm" onClick={startEdit}>Edit (needs approval again)</button>}
              </>}

              {['sent', 'viewed'].includes(st) && canManage && <>
                <p className="emp-hint" style={{ margin: 0 }}>{!l.requiresAcceptance ? `Issued ${fmtStamp(l.sentAt)} by ${(l.sentVia || []).join(' + ')}${st === 'viewed' ? `, opened ${fmtStamp(l.viewedAt)}` : ''}.` : st === 'viewed' ? `Opened ${fmtStamp(l.viewedAt)}. No reply yet.` : `Sent ${fmtStamp(l.sentAt)} by ${(l.sentVia || []).join(' + ')}. Not opened yet.`}</p>
                <button type="button" className="emp-btn ghost" disabled={busy} onClick={() => doSend(false)}>Send again (new link)</button>
                <button type="button" className="emp-btn ghost sm" disabled={busy} onClick={() => doSend(true)}>Copy a new link</button>
                <button type="button" className="emp-btn ghost sm" disabled={busy} onClick={async () => { const why = window.prompt('Why are you withdrawing this letter? (kept on the record)'); if (why) { const r = await run(() => hrLettersApi.withdraw(l._id, why), 'Withdrawn. The link no longer works.'); if (r) setL(r); } }}>Withdraw</button>
              </>}

              {['draft', 'pending_approval', 'approved'].includes(st) && canManage && !edit && st !== 'draft' && (
                <button type="button" className="emp-btn ghost sm" disabled={busy} onClick={async () => { if (window.confirm('Withdraw this letter?')) { const r = await run(() => hrLettersApi.withdraw(l._id, ''), 'Withdrawn.'); if (r) setL(r); } }}>Withdraw</button>
              )}

              {link && (
                <div className="ltr-banner info" style={{ wordBreak: 'break-all', marginBottom: 0 }}>
                  <div style={{ fontSize: 12, marginBottom: 4 }}>Personal link (anyone with it can respond — share it only with {l.name}):</div>
                  <code style={{ fontSize: 12 }}>{link}</code>
                  <div><button type="button" className="emp-btn sm" style={{ marginTop: 6 }} onClick={() => { navigator.clipboard?.writeText(link); setMsg({ tone: 'ok', text: 'Link copied.' }); }}>Copy link</button></div>
                </div>
              )}

              {st === 'accepted' && <>
                <button type="button" className="emp-btn" onClick={() => run(() => hrLettersApi.openPdf(l._id, 'signed'))}>Open signed letter</button>
                {(l.createdEmployeeId || l.employeeId) && <button type="button" className="emp-btn ghost" onClick={() => navigate(`/employees/${l.createdEmployeeId || l.employeeId}`)}>Open employee profile</button>}
                {l.newHire && !l.createdEmployeeId && <div className="ltr-banner warn" style={{ marginBottom: 0 }}>The employee record could not be created automatically (see history). Add them from Employees.</div>}
              </>}
            </div>
          </div>

          <div className="emp-card">
            <h2>Recipient</h2>
            <div style={{ fontSize: 13.5, lineHeight: 1.7 }}>
              <div><b>{l.name}</b> <span className="emp-badge grey">{l.newHire ? 'New candidate' : 'Employee'}</span></div>
              <div>{l.contact?.phone || <span className="emp-muted">No mobile</span>}</div>
              <div>{l.contact?.email || <span className="emp-muted">No email</span>}</div>
              {l.fields.ctc > 0 && <div>CTC {inr(l.fields.ctc)}{l.type === 'hike' && l.fields.previousCtc ? ` (was ${inr(l.fields.previousCtc)})` : ''}</div>}
              {l.type === 'hike' ? <div>Effective {fmtDate(l.fields.effectiveDate) || '—'}</div>
                : l.type === 'experience' || l.type === 'relieving' ? <div>Last working day {fmtDate(l.fields.exitDate) || '—'}</div>
                : <div>Joins {fmtDate(l.fields.joiningDate) || '—'}</div>}
              {l.source === 'joining_day' && <div className="emp-muted" style={{ fontSize: 12 }}>Prepared automatically on the joining day</div>}
            </div>
            {l.newHire && st === 'accepted' && (
              <>
                <h3>Joining documents</h3>
                {(l.candidateDocs || []).length ? (
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>{(l.candidateDocs || []).map((d) => <li key={d.key}>{d.label}</li>)}</ul>
                ) : <p className="emp-hint" style={{ margin: 0 }}>None uploaded yet. They can upload them from the same link.</p>}
                {l.docsCompletedAt && <p className="emp-hint" style={{ color: '#166534' }}>All required documents in ({fmtStamp(l.docsCompletedAt)}).</p>}
              </>
            )}
          </div>

          <div className="emp-card">
            <h2>History</h2>
            <ul className="ltr-timeline">
              {[...l.trail].reverse().map((t, i) => (
                <li key={i}><b>{ACTION_LABEL[t.action] || t.action}</b>{t.byName ? ` · ${t.byName}` : ''}<span>{fmtStamp(t.at)}{t.note ? ` — ${t.note}` : ''}</span></li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LetterDetail;
