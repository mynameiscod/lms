import React, { useCallback, useEffect, useState } from 'react';
import { collegeDataApi, cdErr, Campaign, College, Filter, Preview, Template, fmtWhen, inr } from '../../api/collegeDataApi';
import { FilterPanel, Modal, Perms } from './shared';

const STATUS: Record<string, { label: string; tone: string }> = {
  scheduled: { label: 'Scheduled', tone: 'blue' }, running: { label: 'Sending', tone: 'violet' }, check: { label: 'Check first batch', tone: 'amber' },
  paused: { label: 'Paused', tone: 'grey' }, done: { label: 'Done', tone: 'green' }, cancelled: { label: 'Cancelled', tone: 'grey' }, failed: { label: 'Stopped', tone: 'red' },
};
const PURPOSE: Record<string, string> = { update: 'Update / course launch', wishes: 'Wishes / greetings', hiring: 'Hiring / jobs' };
const nowLocal = () => { const d = new Date(Date.now() + 10 * 60_000); d.setSeconds(0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

const NewSend: React.FC<{ onClose: () => void; onCreated: () => void }> = ({ onClose, onCreated }) => {
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [colleges, setColleges] = useState<College[]>([]);
  const [uploads, setUploads] = useState<{ _id: string; label: string; count: number }[]>([]);
  const [name, setName] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [values, setValues] = useState<string[]>([]);
  const [buttonParam, setButtonParam] = useState('');
  const [purpose, setPurpose] = useState('update');
  const [filter, setFilter] = useState<Filter>({});
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const [at, setAt] = useState(nowLocal());
  const [firstBatch, setFirstBatch] = useState<string>('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    collegeDataApi.templates().then(setTemplates).catch((e) => setErr(cdErr(e)));
    collegeDataApi.colleges().then(setColleges).catch(() => undefined);
    collegeDataApi.uploadChoices().then(setUploads).catch(() => undefined);
  }, []);
  const t = templates?.find((x) => x._id === templateId);
  useEffect(() => { setValues(Array.from({ length: t?.shape.bodyVarCount || 0 }, (_, i) => (i === 0 ? '{name}' : ''))); }, [t]);
  const filterKey = JSON.stringify(filter);
  useEffect(() => {
    const tm = setTimeout(() => {
      collegeDataApi.preview(filter).then((p) => { setPreview(p); setFirstBatch((fb) => (fb === '' ? String(p.firstBatch) : fb)); }).catch((e) => setErr(cdErr(e)));
    }, 300);
    return () => clearTimeout(tm);
  }, [filterKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const body = t ? t.body.replace(/\{\{(\d+)\}\}/g, (_m, n) => values[Number(n) - 1] || `{{${n}}}`) : '';
  const ready = name.trim() && t && values.every((v) => v.trim()) && (t.shape.urlButtonIndex < 0 || buttonParam.trim()) && preview && preview.count > 0;

  const create = async () => {
    if (!preview || !t) return;
    const fb = Number(firstBatch) || 0;
    const msg = `Send "${t.name}" to ${preview.count.toLocaleString('en-IN')} people?\n\n`
      + `${fb > 0 && fb < preview.count ? `The first ${fb} go out, then it waits for you to check and press Continue.\n` : ''}`
      + `At most ${preview.dailyLimit} college messages a day${preview.days > 1 ? ` — this takes about ${preview.days} days` : ''}.\n`
      + `Estimated Meta cost: ${inr(preview.cost.low)}–${inr(preview.cost.high)}.`;
    if (!window.confirm(msg)) return;
    setBusy(true); setErr('');
    try {
      await collegeDataApi.createCampaign({
        name: name.trim(), templateId, values, buttonParam: buttonParam || undefined, purpose, filter,
        scheduledAt: when === 'later' ? new Date(at).toISOString() : undefined, firstBatch: fb,
      });
      onCreated();
    } catch (e) { setErr(cdErr(e)); } finally { setBusy(false); }
  };

  return (
    <Modal title="New WhatsApp send" onClose={onClose} wide>
      <div className="emp-grid c2">
        <div className="emp-field"><label>Name of this send</label><input className="emp-input" placeholder="Java batch launch – Jan" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="emp-field"><label>What is it for</label>
          <select className="emp-select" value={purpose} onChange={(e) => setPurpose(e.target.value)}>
            {Object.entries(PURPOSE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <span className="emp-muted cd-small">Replies go to the WhatsApp inbox only — no bot, no lead.</span>
        </div>
      </div>

      <h3 className="inc-h3 cd-mt">Template</h3>
      {templates && !templates.length && <p className="inc-amber">No approved WhatsApp templates yet. Create one in WhatsApp Templates and wait for Meta to approve it.</p>}
      <select className="emp-select" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
        <option value="">Pick an approved template…</option>
        {(templates || []).map((x) => <option key={x._id} value={x._id}>{x.name} · {x.category.toLowerCase()} · {x.language}</option>)}
      </select>
      {t && (
        <div className="cd-tpl">
          {values.map((v, i) => (
            <div className="emp-field" key={i}><label>{`{{${i + 1}}}`}{i === 0 ? ' — {name} becomes their first name' : ''}</label>
              <input className="emp-input" value={v} onChange={(e) => setValues(values.map((x, j) => (j === i ? e.target.value : x)))} />
            </div>
          ))}
          {t.shape.urlButtonIndex >= 0 && <div className="emp-field"><label>Button link ending</label><input className="emp-input" value={buttonParam} onChange={(e) => setButtonParam(e.target.value)} /></div>}
          <div className="cd-bubble">{body}</div>
        </div>
      )}

      <h3 className="inc-h3 cd-mt">Who</h3>
      <FilterPanel value={filter} onChange={setFilter} colleges={colleges} uploads={uploads} />
      {preview && (
        <div className={`cd-preview ${preview.count ? '' : 'none'}`}>
          <b>{preview.count.toLocaleString('en-IN')}</b> will get it
          <span className="emp-muted cd-small"> · {preview.label}</span>
          <div className="cd-small">
            {preview.optedOut > 0 && <>{preview.optedOut} opted out (never sent) · </>}
            {preview.quietSkipped > 0 && <>{preview.quietSkipped} skipped, messaged in the last {preview.quietDays} days · </>}
            Estimated Meta cost {inr(preview.cost.low)}–{inr(preview.cost.high)} · daily limit {preview.dailyLimit} ({preview.sentToday} sent today)
          </div>
        </div>
      )}

      <h3 className="inc-h3 cd-mt">When</h3>
      <div className="emp-row">
        <label className="inc-check"><input type="radio" checked={when === 'now'} onChange={() => setWhen('now')} /> Now</label>
        <label className="inc-check"><input type="radio" checked={when === 'later'} onChange={() => setWhen('later')} /> Later</label>
        {when === 'later' && <input type="datetime-local" className="emp-input cd-auto" value={at} onChange={(e) => setAt(e.target.value)} />}
        <label className="cd-small">First batch <input className="emp-input xs" type="number" min={0} value={firstBatch} onChange={(e) => setFirstBatch(e.target.value)} /> then wait for Continue (0 = send all)</label>
      </div>
      {err && <p className="inc-bad">{err}</p>}
      <div className="inc-modal-actions">
        <button type="button" className="emp-btn ghost" onClick={onClose}>Cancel</button>
        <button type="button" className="emp-btn good" disabled={busy || !ready} onClick={create}>{when === 'later' ? 'Schedule' : 'Send'}</button>
      </div>
    </Modal>
  );
};

const Bar: React.FC<{ c: Campaign }> = ({ c }) => {
  const pct = c.total ? Math.round((c.cursor / c.total) * 100) : 0;
  return <div className="cd-progress"><i style={{ width: `${pct}%` }} /></div>;
};

const SendTab: React.FC<{ perms: Perms }> = ({ perms }) => {
  const [rows, setRows] = useState<Campaign[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState('');
  const load = useCallback(async () => { try { setRows(await collegeDataApi.campaigns()); setErr(''); } catch (e) { setErr(cdErr(e)); } }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!rows?.some((r) => ['running', 'scheduled'].includes(r.status))) return undefined;
    const tm = setInterval(load, 8000);
    return () => clearInterval(tm);
  }, [rows, load]);
  const act = async (id: string, a: 'continue' | 'pause' | 'resume' | 'cancel') => {
    if (a === 'cancel' && !window.confirm('Cancel this send? Whoever has not got it yet will not.')) return;
    try { await collegeDataApi.campaignAction(id, a); load(); } catch (e) { setErr(cdErr(e)); }
  };

  return (
    <div>
      <div className="inc-toolbar">
        <p className="emp-muted cd-small cd-safety">🛡 Safety on: opted-out people are never messaged, nobody gets two messages within the quiet days, a first batch goes out before the rest, and there is a daily limit (Settings). Anyone replying STOP is opted out.</p>
        {perms.canSend && <button type="button" className="emp-btn" onClick={() => setCreating(true)}>+ New send</button>}
      </div>
      {err && <p className="inc-bad">{err}</p>}
      {!rows ? <p className="emp-muted">Loading…</p> : !rows.length ? <div className="emp-card"><p className="emp-empty">No sends yet.</p></div> : rows.map((c) => {
        const s = STATUS[c.status];
        const dl = c.delivery;
        return (
          <div key={c._id} className={`emp-card cd-send ${c.status === 'check' ? 'attn' : ''}`}>
            <div className="cd-send-head">
              <div>
                <h3>{c.name} <span className={`emp-badge ${s.tone}`}>{s.label}</span></h3>
                <div className="emp-muted cd-small">{c.templateName} · {PURPOSE[c.purpose] || c.purpose} · {c.filterLabel}</div>
                <div className="emp-muted cd-small">{c.status === 'scheduled' ? `Goes out ${fmtWhen(c.scheduledAt)}` : c.startedAt ? `Started ${fmtWhen(c.startedAt)}` : ''}{c.finishedAt ? ` · finished ${fmtWhen(c.finishedAt)}` : ''}{c.byName ? ` · by ${c.byName}` : ''}</div>
              </div>
              {perms.canSend && (
                <div className="inc-actions">
                  {c.status === 'check' && <button type="button" className="emp-btn good sm" onClick={() => act(c._id, 'continue')}>Continue sending</button>}
                  {['running', 'scheduled', 'check'].includes(c.status) && <button type="button" className="emp-btn ghost sm" onClick={() => act(c._id, 'pause')}>Pause</button>}
                  {c.status === 'paused' && <button type="button" className="emp-btn sm" onClick={() => act(c._id, 'resume')}>Resume</button>}
                  {!['done', 'cancelled', 'failed'].includes(c.status) && <button type="button" className="emp-btn ghost sm" onClick={() => act(c._id, 'cancel')}>Cancel</button>}
                </div>
              )}
            </div>
            {c.total > 0 && <Bar c={c} />}
            <div className="cd-send-nums">
              <span><b>{c.sent}</b> sent of {c.total}</span>
              {dl && <span><b>{dl.delivered + dl.read}</b> delivered</span>}
              {dl && <span><b>{dl.read}</b> read</span>}
              <span className={c.failed || dl?.failed ? 'inc-bad' : ''}><b>{Math.max(c.failed, dl?.failed || 0)}</b> failed</span>
              {c.skipped > 0 && <span><b>{c.skipped}</b> skipped</span>}
            </div>
            {c.note && <p className={`cd-small ${c.status === 'check' ? 'inc-amber' : 'emp-muted'}`}>{c.note}</p>}
            {!!c.failures?.length && <details className="cd-small"><summary>Why some failed</summary>{c.failures.slice(0, 20).map((f, i) => <div key={i}>+{f.phone}: {f.error}</div>)}</details>}
          </div>
        );
      })}
      {creating && <NewSend onClose={() => setCreating(false)} onCreated={() => { setCreating(false); load(); }} />}
    </div>
  );
};

export default SendTab;
