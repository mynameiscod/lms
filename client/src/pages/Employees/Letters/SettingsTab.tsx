import React, { useEffect, useState } from 'react';
import { hrLettersApi, letterErr, LetterSettings, RequiredDoc, SalaryRow, SalaryRule, SalaryBasis, inr } from '../../../api/hrLettersApi';

const BASIS: [SalaryBasis, string][] = [
  ['percent_ctc', '% of CTC'], ['percent_basic', '% of Basic'], ['fixed_annual', 'Fixed ₹ per year'], ['remainder', 'Whatever is left'],
];

const AssetPicker: React.FC<{ which: 'logo' | 'signature'; has: boolean; onChange: (s: LetterSettings) => void; setMsg: (m: { ok: boolean; text: string }) => void }> = ({ which, has, onChange, setMsg }) => {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true; let made = '';
    if (has) hrLettersApi.assetUrl(which).then((u) => { made = u; if (alive) setUrl(u); }).catch(() => undefined); else setUrl('');
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [has, which]);
  const pick = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try { onChange(await hrLettersApi.uploadAsset(which, file)); setMsg({ ok: true, text: which === 'logo' ? 'Logo uploaded.' : 'Signature uploaded.' }); } catch (e) { setMsg({ ok: false, text: letterErr(e) }); } finally { setBusy(false); }
  };
  const remove = async () => { setBusy(true); try { onChange(await hrLettersApi.removeAsset(which)); } catch (e) { setMsg({ ok: false, text: letterErr(e) }); } finally { setBusy(false); } };
  return (
    <div className="ltr-asset">
      <div className="ltr-asset-box">{url ? <img src={url} alt={which === 'logo' ? 'Company logo' : 'Signatory signature'} /> : (which === 'logo' ? 'No logo' : 'No signature')}</div>
      <div className="emp-row" style={{ gap: 6 }}>
        <label className="emp-btn sm ghost" style={{ cursor: 'pointer' }}>
          {busy ? 'Uploading…' : has ? 'Replace' : 'Upload'}
          <input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {has && <button type="button" className="emp-btn sm ghost" onClick={remove} disabled={busy}>Remove</button>}
      </div>
    </div>
  );
};

const SettingsTab: React.FC = () => {
  const [s, setS] = useState<LetterSettings | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sampleCtc, setSampleCtc] = useState(480000);
  const [preview, setPreview] = useState<SalaryRow[]>([]);
  const [phones, setPhones] = useState('');
  const [emails, setEmails] = useState('');

  useEffect(() => {
    hrLettersApi.settings().then((r) => { setS(r); setPhones(r.hrNotifyPhones.join(', ')); setEmails(r.hrNotifyEmails.join(', ')); }).catch((e) => setMsg({ ok: false, text: letterErr(e) }));
  }, []);
  useEffect(() => {
    if (!s) return;
    const t = setTimeout(() => { hrLettersApi.salaryPreview(sampleCtc, s.salaryRules).then(setPreview).catch(() => setPreview([])); }, 300);
    return () => clearTimeout(t);
  }, [s, sampleCtc]);

  if (!s) return <div className="emp-card">{msg ? <div className="emp-msg err">{msg.text}</div> : <div className="emp-empty">Loading…</div>}</div>;

  const setRule = (i: number, patch: Partial<SalaryRule>) => setS({ ...s, salaryRules: s.salaryRules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const setDoc = (i: number, patch: Partial<RequiredDoc>) => setS({ ...s, requiredDocs: s.requiredDocs.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await hrLettersApi.saveSettings({
        companyName: s.companyName, address: s.address, footer: s.footer, signatoryName: s.signatoryName, signatoryTitle: s.signatoryTitle,
        refPrefix: s.refPrefix, offerValidDays: s.offerValidDays, salaryRules: s.salaryRules, requiredDocs: s.requiredDocs,
        reminderDaysBefore: s.reminderDaysBefore, appointmentOnJoining: s.appointmentOnJoining,
        hrNotifyPhones: phones.split(/[,\n]/).map((x) => x.trim()).filter(Boolean), hrNotifyEmails: emails.split(/[,\n]/).map((x) => x.trim()).filter(Boolean),
      } as any);
      setS(r); setPhones(r.hrNotifyPhones.join(', ')); setEmails(r.hrNotifyEmails.join(', '));
      setMsg({ ok: true, text: 'Settings saved. They apply to letters prepared from now on.' });
    } catch (e) { setMsg({ ok: false, text: letterErr(e) }); } finally { setBusy(false); }
  };

  const total = preview.reduce((n, r) => n + r.annual, 0);

  return (
    <>
      {msg && <div className={`emp-msg ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div>}
      <div className="emp-card">
        <h2>Letterhead</h2>
        <div className="emp-grid c2">
          <div className="emp-field"><label htmlFor="st-co">Registered company name</label><input id="st-co" className="emp-input" value={s.companyName} onChange={(e) => setS({ ...s, companyName: e.target.value })} /></div>
          <div className="emp-field"><label>Logo (PNG or JPG)</label><AssetPicker which="logo" has={!!s.logoFileId} onChange={(r) => setS({ ...s, logoFileId: r.logoFileId })} setMsg={setMsg} /></div>
          <div className="emp-field"><label htmlFor="st-ad">Address</label><textarea id="st-ad" className="emp-textarea" style={{ minHeight: 56 }} value={s.address} onChange={(e) => setS({ ...s, address: e.target.value })} /></div>
          <div className="emp-field"><label htmlFor="st-ft">Footer line</label><input id="st-ft" className="emp-input" placeholder="www.example.com · CIN U72900TG2020PTC000000" value={s.footer} onChange={(e) => setS({ ...s, footer: e.target.value })} /><p className="emp-hint">Printed at the bottom of every page.</p></div>
        </div>
      </div>

      <div className="emp-card">
        <h2>Who signs</h2>
        <div className="emp-grid c3">
          <div className="emp-field"><label htmlFor="st-sn">Signatory name</label><input id="st-sn" className="emp-input" value={s.signatoryName} onChange={(e) => setS({ ...s, signatoryName: e.target.value })} /></div>
          <div className="emp-field"><label htmlFor="st-stt">Title</label><input id="st-stt" className="emp-input" placeholder="e.g. Director — HR" value={s.signatoryTitle} onChange={(e) => setS({ ...s, signatoryTitle: e.target.value })} /></div>
          <div className="emp-field"><label>Signature image</label><AssetPicker which="signature" has={!!s.signatureFileId} onChange={(r) => setS({ ...s, signatureFileId: r.signatureFileId })} setMsg={setMsg} /><p className="emp-hint">A PNG with a transparent background looks best.</p></div>
        </div>
      </div>

      <div className="emp-card">
        <h2>Salary breakup</h2>
        <p className="emp-hint" style={{ marginTop: 0 }}>Worked out from the CTC for every new letter, top to bottom. "Whatever is left" makes the total match the CTC exactly. HR can still change the numbers on a letter.</p>
        {s.salaryRules.map((r, i) => (
          <div key={i} className="ltr-rule">
            <input className="emp-input" aria-label="Component name" value={r.name} onChange={(e) => setRule(i, { name: e.target.value })} />
            <select className="emp-select" aria-label="How it is worked out" value={r.basis} onChange={(e) => setRule(i, { basis: e.target.value as SalaryBasis })}>
              {BASIS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
            <input className="emp-input" type="number" min={0} aria-label="Value" disabled={r.basis === 'remainder'} value={r.basis === 'remainder' ? '' : r.value} onChange={(e) => setRule(i, { value: Number(e.target.value) })} />
            <input className="emp-input" type="number" min={0} aria-label="Cap per month" placeholder="Cap/month" disabled={r.basis === 'remainder'} value={r.capMonthly || ''} onChange={(e) => setRule(i, { capMonthly: Number(e.target.value) })} />
            <button type="button" className="ltr-x" aria-label={`Remove ${r.name}`} onClick={() => setS({ ...s, salaryRules: s.salaryRules.filter((_, j) => j !== i) })}>✕</button>
          </div>
        ))}
        <button type="button" className="emp-btn sm ghost" onClick={() => setS({ ...s, salaryRules: [...s.salaryRules, { name: '', basis: 'percent_ctc', value: 0, capMonthly: 0 }] })}>+ Add component</button>

        <div style={{ marginTop: 16, maxWidth: 520 }}>
          <div className="emp-row"><label htmlFor="st-sample" className="emp-label">Try it with a CTC of ₹</label><input id="st-sample" className="emp-input xs" type="number" value={sampleCtc} onChange={(e) => setSampleCtc(Number(e.target.value) || 0)} /></div>
          <table className="ltr-salary">
            <thead><tr><th>Component</th><th className="num">Per month</th><th className="num">Per year</th></tr></thead>
            <tbody>{preview.map((r) => <tr key={r.name}><td>{r.name}</td><td className="num">{inr(r.monthly)}</td><td className="num">{inr(r.annual)}</td></tr>)}</tbody>
            <tfoot><tr><td>Total (CTC)</td><td className="num">{inr(total / 12)}</td><td className="num">{inr(total)}</td></tr></tfoot>
          </table>
          {total !== sampleCtc && preview.length > 0 && <p className="emp-hint" style={{ color: '#b45309' }}>The lines add up to {inr(total)}, not {inr(sampleCtc)}. Add a "Whatever is left" component to balance it.</p>}
        </div>
      </div>

      <div className="emp-card">
        <h2>Joining documents (new hires)</h2>
        <p className="emp-hint" style={{ marginTop: 0 }}>Asked for on the same link right after a new candidate accepts. Files go to their employee profile.</p>
        {s.requiredDocs.map((d, i) => (
          <div key={i} className="emp-row" style={{ marginBottom: 8 }}>
            <input className="emp-input" style={{ maxWidth: 360 }} aria-label="Document name" value={d.label} onChange={(e) => setDoc(i, { label: e.target.value })} />
            <label className="emp-row" style={{ gap: 6, fontSize: 13.5 }}><input type="checkbox" checked={d.required} onChange={(e) => setDoc(i, { required: e.target.checked })} /> Required</label>
            <button type="button" className="ltr-x" aria-label={`Remove ${d.label}`} onClick={() => setS({ ...s, requiredDocs: s.requiredDocs.filter((_, j) => j !== i) })}>✕</button>
          </div>
        ))}
        <button type="button" className="emp-btn sm ghost" onClick={() => setS({ ...s, requiredDocs: [...s.requiredDocs, { key: `doc${Date.now() % 100000}`, label: '', required: false }] })}>+ Add document</button>
      </div>

      <div className="emp-card">
        <h2>Numbers, validity and alerts</h2>
        <div className="emp-grid c2">
          <div className="emp-field"><label htmlFor="st-ref">Reference prefix</label><input id="st-ref" className="emp-input" value={s.refPrefix} onChange={(e) => setS({ ...s, refPrefix: e.target.value })} /><p className="emp-hint">Letters are numbered {s.refPrefix || 'HR'}/{new Date().getFullYear()}/0001, 0002…</p></div>
          <div className="emp-field"><label htmlFor="st-val">Offer valid for (days after sending)</label><input id="st-val" className="emp-input" type="number" min={1} max={90} value={s.offerValidDays} onChange={(e) => setS({ ...s, offerValidDays: Number(e.target.value) })} /></div>
          <div className="emp-field"><label htmlFor="st-rem">Remind the person (days before it expires)</label><input id="st-rem" className="emp-input" type="number" min={0} max={30} value={s.reminderDaysBefore} onChange={(e) => setS({ ...s, reminderDaysBefore: Number(e.target.value) })} /><p className="emp-hint">One reminder with the same link, by email and WhatsApp. 0 = no reminder.</p></div>
          <div className="emp-field"><label htmlFor="st-join">On a new joiner's joining date</label>
            <select id="st-join" className="emp-select" value={s.appointmentOnJoining} onChange={(e) => setS({ ...s, appointmentOnJoining: e.target.value as any })}>
              <option value="approval">Prepare the appointment letter and wait for approval</option>
              <option value="auto">Prepare, approve and send the appointment letter</option>
              <option value="off">Do nothing</option>
            </select>
            <p className="emp-hint">For people who joined through an accepted offer letter. Runs at 9 AM; HR is told.</p>
          </div>
          <div className="emp-field"><label htmlFor="st-ph">Tell HR on WhatsApp (mobiles, comma-separated)</label><input id="st-ph" className="emp-input" placeholder="9876543210, 9123456780" value={phones} onChange={(e) => setPhones(e.target.value)} /><p className="emp-hint">When someone accepts, declines or sends their documents. Needs the "HR letters — accepted / declined" WhatsApp template.</p></div>
          <div className="emp-field"><label htmlFor="st-em">Tell HR by email</label><input id="st-em" className="emp-input" placeholder="hr@example.com" value={emails} onChange={(e) => setEmails(e.target.value)} /></div>
        </div>
      </div>
      <div className="emp-row" style={{ justifyContent: 'flex-end' }}><button type="button" className="emp-btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button></div>
    </>
  );
};

export default SettingsTab;
