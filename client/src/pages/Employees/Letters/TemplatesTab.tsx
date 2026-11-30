import React, { useEffect, useRef, useState } from 'react';
import { hrLettersApi, letterErr, LetterTemplate, LETTER_TYPES, LetterType } from '../../../api/hrLettersApi';

/** The wording of each letter type. Placeholders like {{designation}} are filled in for each person. */
const TemplatesTab: React.FC = () => {
  const [items, setItems] = useState<LetterTemplate[]>([]);
  const [placeholders, setPlaceholders] = useState<[string, string][]>([]);
  const [sel, setSel] = useState<LetterTemplate | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const load = async (keep?: string) => {
    const [list, meta] = await Promise.all([hrLettersApi.templates(), hrLettersApi.meta()]);
    setItems(list); setPlaceholders(meta.placeholders);
    setSel((cur) => list.find((x) => x._id === (keep || cur?._id)) || list[0] || null);
  };
  useEffect(() => { load().catch((e) => setMsg({ ok: false, text: letterErr(e) })); }, []);

  const insert = (key: string) => {
    if (!sel) return;
    const el = bodyRef.current;
    const token = `{{${key}}}`;
    if (!el) { setSel({ ...sel, body: sel.body + token }); return; }
    const a = el.selectionStart ?? sel.body.length; const b = el.selectionEnd ?? a;
    const next = sel.body.slice(0, a) + token + sel.body.slice(b);
    setSel({ ...sel, body: next });
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + token.length, a + token.length); });
  };

  const save = async () => {
    if (!sel) return;
    setBusy(true); setMsg(null);
    try { const r = await hrLettersApi.saveTemplate(sel._id, { name: sel.name, subject: sel.subject, body: sel.body, includeSalaryTable: sel.includeSalaryTable, requiresAcceptance: sel.requiresAcceptance }); await load(r._id); setMsg({ ok: true, text: 'Template saved. Letters already prepared keep their own text.' }); } catch (e) { setMsg({ ok: false, text: letterErr(e) }); } finally { setBusy(false); }
  };
  const add = async (type: LetterType) => {
    setBusy(true); setMsg(null);
    try { const r = await hrLettersApi.createTemplate({ type }); await load(r._id); } catch (e) { setMsg({ ok: false, text: letterErr(e) }); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!sel || !window.confirm(`Remove the template "${sel.name}"? Letters already prepared from it are not affected.`)) return;
    setBusy(true); setMsg(null);
    try { await hrLettersApi.deleteTemplate(sel._id); await load(); } catch (e) { setMsg({ ok: false, text: letterErr(e) }); } finally { setBusy(false); }
  };

  return (
    <div className="ltr-layout">
      <div className="emp-card">
        {msg && <div className={`emp-msg ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div>}
        {!sel ? <div className="emp-empty">Loading…</div> : (
          <>
            <div className="emp-grid c2" style={{ marginBottom: 12 }}>
              <div className="emp-field"><label htmlFor="tp-name">Template name</label><input id="tp-name" className="emp-input" value={sel.name} onChange={(e) => setSel({ ...sel, name: e.target.value })} /></div>
              <div className="emp-field"><label htmlFor="tp-subj">Subject line</label><input id="tp-subj" className="emp-input" value={sel.subject} onChange={(e) => setSel({ ...sel, subject: e.target.value })} /></div>
            </div>
            <div className="emp-field">
              <label htmlFor="tp-body">Letter text</label>
              <textarea id="tp-body" ref={bodyRef} className="emp-textarea ltr-body-edit" value={sel.body} onChange={(e) => setSel({ ...sel, body: e.target.value })} />
              <p className="emp-hint">Leave a blank line between paragraphs. Lines starting with "- " become bullet points. The greeting, signature block and company letterhead are added for you.</p>
            </div>
            <label className="emp-row" style={{ marginTop: 10, fontSize: 14 }}>
              <input type="checkbox" checked={sel.includeSalaryTable} onChange={(e) => setSel({ ...sel, includeSalaryTable: e.target.checked })} />
              Add the salary breakup as "Annexure A"
            </label>
            {sel.type !== 'offer' && (
              <label className="emp-row" style={{ marginTop: 6, fontSize: 14 }}>
                <input type="checkbox" checked={sel.requiresAcceptance} onChange={(e) => setSel({ ...sel, requiresAcceptance: e.target.checked })} />
                The employee accepts it online (name + code on their mobile)
              </label>
            )}
            <div className="emp-row" style={{ marginTop: 14, justifyContent: 'space-between' }}>
              <button type="button" className="emp-btn ghost sm" onClick={remove} disabled={busy || items.filter((x) => x.type === sel.type).length <= 1}>Remove template</button>
              <button type="button" className="emp-btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save template'}</button>
            </div>
          </>
        )}
      </div>
      <div className="ltr-side">
        <div className="emp-card">
          <h2>Templates</h2>
          {LETTER_TYPES.map((lt) => (
            <div key={lt.key} style={{ marginBottom: 10 }}>
              <div className="emp-row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                <span className="emp-label">{lt.label}</span>
                <button type="button" className="emp-btn sm ghost" style={{ padding: '2px 8px' }} onClick={() => add(lt.key)} disabled={busy} aria-label={`Add ${lt.label} template`}>+</button>
              </div>
              {items.filter((x) => x.type === lt.key).map((x) => (
                <button key={x._id} type="button" className={`emp-chip ${sel?._id === x._id ? 'on' : ''}`} style={{ display: 'flex', width: '100%', marginBottom: 4, justifyContent: 'flex-start' }} onClick={() => setSel(x)}>{x.name}</button>
              ))}
            </div>
          ))}
        </div>
        <div className="emp-card">
          <h2>Placeholders</h2>
          <p className="emp-hint" style={{ marginTop: 0 }}>Click to insert at the cursor.</p>
          <div className="ltr-chips">
            {placeholders.map(([k, label]) => <button key={k} type="button" className="ltr-chip" title={label} onClick={() => insert(k)}>{`{{${k}}}`}</button>)}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TemplatesTab;
