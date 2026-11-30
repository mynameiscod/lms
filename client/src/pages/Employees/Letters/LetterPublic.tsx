import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import SignaturePad from '../../../components/agreements/SignaturePad';
import { publicLetterApi, letterErr, PublicLetter, inr } from '../../../api/hrLettersApi';
import '../employees.css';
import './letters.css';

const fmtDate = (s?: string | null) => (s ? new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

/**
 * The page a person reaches from their letter link: read it, then accept (typed name, optional
 * drawn signature, a code sent to their mobile) or decline. A new joiner then uploads documents.
 */
const LetterPublic: React.FC = () => {
  const { token = '' } = useParams();
  const [l, setL] = useState<PublicLetter | null>(null);
  const [err, setErr] = useState('');
  const [mode, setMode] = useState<'read' | 'accept' | 'decline'>('read');
  const [name, setName] = useState('');
  const [agree, setAgree] = useState(false);
  const [signature, setSignature] = useState('');
  const [code, setCode] = useState('');
  const [codeInfo, setCodeInfo] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [uploading, setUploading] = useState('');

  const load = useCallback(async () => {
    try { setL(await publicLetterApi.get(token)); } catch (e) { setErr(letterErr(e, 'This link is not valid.')); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  if (err) return <div className="ltrp-page"><div className="ltrp-wrap"><div className="ltrp-card"><h2>Link not available</h2><p className="ltrp-muted">{err}</p></div></div></div>;
  if (!l) return <div className="ltrp-page"><div className="ltrp-wrap"><div className="ltrp-card">Loading your letter…</div></div></div>;

  const open = l.requiresAcceptance && ['sent', 'viewed'].includes(l.status);
  const issued = !l.requiresAcceptance && ['sent', 'viewed'].includes(l.status);
  const total = l.salaryRows.reduce((n, r) => n + r.annual, 0);

  const sendCode = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await publicLetterApi.otp(token);
      if (r.throttledSeconds) setCodeInfo(`Please wait ${r.throttledSeconds}s before asking for another code.`);
      else setCodeInfo(r.channel === 'email' ? 'We emailed you a 6-digit code.' : `We sent a 6-digit code to your WhatsApp ${r.phoneMasked}.`);
      if (r.devCode) setCode(r.devCode);
    } catch (e) { setMsg({ ok: false, text: letterErr(e) }); } finally { setBusy(false); }
  };
  const accept = async () => {
    setBusy(true); setMsg(null);
    try { await publicLetterApi.accept(token, { name, code, agree, signature: signature || undefined }); await load(); setMode('read'); window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { setMsg({ ok: false, text: letterErr(e) }); } finally { setBusy(false); }
  };
  const decline = async () => {
    setBusy(true); setMsg(null);
    try { await publicLetterApi.decline(token, reason); await load(); setMode('read'); } catch (e) { setMsg({ ok: false, text: letterErr(e) }); } finally { setBusy(false); }
  };
  const upload = async (key: string, file?: File) => {
    if (!file) return;
    setUploading(key); setMsg(null);
    try { setL(await publicLetterApi.uploadDoc(token, key, file)); } catch (e) { setMsg({ ok: false, text: letterErr(e) }); } finally { setUploading(''); }
  };
  const finish = async () => {
    setBusy(true); setMsg(null);
    try { setL(await publicLetterApi.finishDocs(token)); } catch (e) { setMsg({ ok: false, text: letterErr(e) }); } finally { setBusy(false); }
  };

  return (
    <div className="ltrp-page">
      <div className="ltrp-wrap">
        {l.status === 'accepted' && <div className="ltr-banner good">You accepted this letter on {fmtDate(l.acceptedAt)}.{l.type === 'offer' ? ' Welcome aboard!' : ''} A signed copy is below.</div>}
        {l.status === 'declined' && <div className="ltr-banner bad">You declined this letter. Thank you for letting us know.</div>}
        {l.status === 'expired' && <div className="ltr-banner warn">This offer expired on {fmtDate(l.validUntil)}. Please contact HR if you are still interested.</div>}
        {l.status === 'withdrawn' && <div className="ltr-banner bad">This letter has been withdrawn.</div>}
        {open && <div className="ltr-banner info">Please read your {l.typeLabel.toLowerCase()} and respond{l.validUntil ? <> by <b>{fmtDate(l.validUntil)}</b></> : null}.</div>}
        {issued && <div className="ltr-banner good">Here is your {l.typeLabel.toLowerCase()}. You can download it as a PDF below; no reply is needed.</div>}

        <div className="ltr-paper">
          <div className="ltr-paper-head">
            <div>{l.company.hasLogo ? <img src={publicLetterApi.logoUrl(token)} alt={l.company.name} /> : null}</div>
            <div className="ltr-paper-co"><b>{l.company.name}</b><span>{l.company.address}</span></div>
          </div>
          <div className="ltr-paper-meta"><span>Ref: {l.refNo}</span><span>Date: {fmtDate(l.sentAt)}</span></div>
          <div style={{ fontSize: 14 }}><b>To,</b><br />{l.toName}</div>
          {l.subject && <div className="ltr-paper-subject">Subject: {l.subject}</div>}
          <div className="ltr-paper-body">{l.body}</div>
          <div className="ltr-paper-sign">For {l.company.name}<b>{l.signatory.name || 'Authorised Signatory'}</b><span className="ltrp-muted">{l.signatory.title}</span></div>
          {l.salaryRows.length > 0 && (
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

        <div className="ltrp-actions" style={{ justifyContent: 'center' }}>
          <a className="emp-btn ghost" href={publicLetterApi.pdfUrl(token, true)}>{l.status === 'accepted' ? 'Download signed PDF' : 'Download PDF'}</a>
        </div>

        {msg && <div className={`emp-msg ${msg.ok ? 'ok' : 'err'}`} style={{ marginTop: 14 }}>{msg.text}</div>}

        {open && mode === 'read' && (
          <div className="ltrp-card" style={{ textAlign: 'center' }}>
            <h2>Your response</h2>
            <p className="ltrp-muted">Accepting takes a minute: type your name, sign if you like, and confirm with a code sent to your mobile.</p>
            <div className="ltrp-actions" style={{ justifyContent: 'center' }}>
              <button type="button" className="emp-btn good ltrp-big" onClick={() => setMode('accept')}>{l.type === 'offer' ? 'Accept the offer' : 'Accept'}</button>
              <button type="button" className="emp-btn ghost ltrp-big" onClick={() => setMode('decline')}>Decline</button>
            </div>
          </div>
        )}

        {open && mode === 'accept' && (
          <div className="ltrp-card">
            <h2>{l.type === 'offer' ? 'Accept the offer' : 'Accept the letter'}</h2>
            <div className="emp-field" style={{ marginTop: 10 }}>
              <label htmlFor="lp-name">Type your full name as on the letter</label>
              <input id="lp-name" className="emp-input" placeholder={l.toName} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </div>
            <div className="emp-field" style={{ marginTop: 12 }}>
              <label>Your signature (optional — draw with your finger or mouse)</label>
              <div className="ltrp-sig"><SignaturePad onChange={setSignature} height={150} /></div>
            </div>
            <label className="emp-row" style={{ marginTop: 12, fontSize: 14, alignItems: 'flex-start' }}>
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ marginTop: 3 }} />
              <span>I have read this letter, including Annexure A, and I accept it on the terms set out.</span>
            </label>
            <div className="emp-row" style={{ marginTop: 14 }}>
              <button type="button" className="emp-btn ghost" onClick={sendCode} disabled={busy}>{codeInfo ? 'Send code again' : 'Send me a code'}</button>
              <input className="emp-input xs" inputMode="numeric" maxLength={6} placeholder="6-digit code" aria-label="Verification code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            </div>
            {codeInfo && <p className="emp-hint">{codeInfo}</p>}
            <div className="ltrp-actions">
              <button type="button" className="emp-btn good ltrp-big" disabled={busy || !name.trim() || !agree || code.length < 4} onClick={accept}>{busy ? 'Please wait…' : 'Accept and sign'}</button>
              <button type="button" className="emp-btn ghost" onClick={() => setMode('read')} disabled={busy}>Back</button>
            </div>
          </div>
        )}

        {open && mode === 'decline' && (
          <div className="ltrp-card">
            <h2>Decline the offer</h2>
            <div className="emp-field" style={{ marginTop: 10 }}>
              <label htmlFor="lp-why">Please tell us briefly why</label>
              <textarea id="lp-why" className="emp-textarea" value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <div className="ltrp-actions">
              <button type="button" className="emp-btn danger" disabled={busy || !reason.trim()} onClick={decline}>Decline the offer</button>
              <button type="button" className="emp-btn ghost" onClick={() => setMode('read')} disabled={busy}>Back</button>
            </div>
          </div>
        )}

        {l.status === 'accepted' && l.newHire && l.documents.length > 0 && (
          <div className="ltrp-card">
            <h2>{l.docsCompletedAt ? 'Your documents — thank you!' : 'Next: your joining documents'}</h2>
            <p className="ltrp-muted">Upload a clear photo or PDF of each (up to 5 MB). They go straight to HR.</p>
            {l.documents.map((d) => (
              <div className="ltrp-doc" key={d.key}>
                <div><b>{d.label}</b>{d.required && <span className="emp-badge amber" style={{ marginLeft: 6 }}>Required</span>}{d.uploaded && <span className="emp-badge green" style={{ marginLeft: 6 }}>Uploaded</span>}</div>
                <label className="emp-btn sm ghost" style={{ cursor: 'pointer' }}>
                  {uploading === d.key ? 'Uploading…' : d.uploaded ? 'Replace' : 'Upload'}
                  <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" hidden onChange={(e) => { upload(d.key, e.target.files?.[0]); e.target.value = ''; }} />
                </label>
              </div>
            ))}
            {!l.docsCompletedAt && <div className="ltrp-actions"><button type="button" className="emp-btn" disabled={busy} onClick={finish}>I have uploaded everything</button></div>}
          </div>
        )}
        <p className="ltrp-muted" style={{ textAlign: 'center', marginTop: 20 }}>{l.company.footer}</p>
      </div>
    </div>
  );
};

export default LetterPublic;
