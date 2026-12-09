import React, { useEffect, useState } from 'react';
import { collegeDataApi, cdErr, College, Settings, fmtDay, fmtWhen } from '../../api/collegeDataApi';
import { Perms } from './shared';

const SettingsTab: React.FC<{ perms: Perms }> = ({ perms }) => {
  const [s, setS] = useState<Settings | null>(null);
  const [f, setF] = useState({ dailyLimit: '', quietDays: '', firstBatch: '' });
  const [colleges, setColleges] = useState<College[]>([]);
  const [key, setKey] = useState({ name: '', source: '', collegeId: '' });
  const [newKey, setNewKey] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const show = (v: Settings) => { setS(v); setF({ dailyLimit: String(v.dailyLimit), quietDays: String(v.quietDays), firstBatch: String(v.firstBatch) }); };
  useEffect(() => {
    collegeDataApi.settings().then(show).catch((e) => setErr(cdErr(e)));
    collegeDataApi.colleges().then(setColleges).catch(() => undefined);
  }, []);
  const run = async (fn: () => Promise<any>, done?: string) => {
    setErr(''); setMsg('');
    try { await fn(); if (done) setMsg(done); } catch (e) { setErr(cdErr(e)); }
  };
  if (!s) return <p className="emp-muted">{err || 'Loading…'}</p>;
  const origin = window.location.origin;

  return (
    <div>
      {err && <p className="inc-bad">{err}</p>}
      {msg && <p className="inc-green">{msg}</p>}
      <div className="emp-card">
        <h2>Sending safety</h2>
        <div className="emp-grid c3">
          <div className="emp-field"><label>Daily limit (college messages per day)</label><input className="emp-input" type="number" min={1} disabled={!perms.canManage} value={f.dailyLimit} onChange={(e) => setF({ ...f, dailyLimit: e.target.value })} /></div>
          <div className="emp-field"><label>Quiet days (no 2nd message within)</label><input className="emp-input" type="number" min={0} disabled={!perms.canManage} value={f.quietDays} onChange={(e) => setF({ ...f, quietDays: e.target.value })} /></div>
          <div className="emp-field"><label>First batch (then wait for Continue)</label><input className="emp-input" type="number" min={0} disabled={!perms.canManage} value={f.firstBatch} onChange={(e) => setF({ ...f, firstBatch: e.target.value })} /></div>
        </div>
        <p className="emp-muted cd-small">These protect your WhatsApp number: too many people blocking or reporting your messages lowers its quality rating and Meta can limit it — and it is the same number your counsellors use. Start small with a new list.</p>
        {perms.canManage && <button type="button" className="emp-btn sm" onClick={() => run(async () => show(await collegeDataApi.saveSettings({ dailyLimit: Number(f.dailyLimit), quietDays: Number(f.quietDays), firstBatch: Number(f.firstBatch) })), 'Saved.')}>Save</button>}
      </div>

      <div className="emp-card">
        <h2>API — send contacts from another system</h2>
        <p className="cd-small"><code>POST {origin}/api/v1/public/college-data/contacts</code> with the header <code>X-Api-Key: &lt;key&gt;</code></p>
        <pre className="cd-code">{`{
  "college": "ABC Engineering College",
  "source": "Website seminar form",
  "contacts": [
    { "name": "Ravi Kumar", "phone": "9848012345", "email": "ravi@example.com",
      "branch": "CSE", "passoutYear": 2026, "tags": ["java"] }
  ]
}`}</pre>
        <p className="emp-muted cd-small">Up to 1000 contacts per call, 120 calls per 15 minutes per key. A new college name is created. Reply: <code>{'{ importId, added, updated, duplicates, rejected }'}</code>. Each call shows under Uploads and can be undone.</p>
        {newKey && (
          <div className="cd-banner green">
            Copy this key now — it is shown only once:<br /><code className="cd-key">{newKey}</code>
            <button type="button" className="emp-btn ghost sm" onClick={() => navigator.clipboard?.writeText(newKey)}>Copy</button>
          </div>
        )}
        {perms.canManage && (
          <div className="emp-grid c3 cd-mt">
            <div className="emp-field"><label>Key name (who uses it)</label><input className="emp-input" value={key.name} onChange={(e) => setKey({ ...key, name: e.target.value })} /></div>
            <div className="emp-field"><label>Got data from (default)</label><input className="emp-input" placeholder="Website form" value={key.source} onChange={(e) => setKey({ ...key, source: e.target.value })} /></div>
            <div className="emp-field"><label>College (when a call names none)</label>
              <select className="emp-select" value={key.collegeId} onChange={(e) => setKey({ ...key, collegeId: e.target.value })}>
                <option value="">None — the call must name it</option>
                {colleges.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </select>
            </div>
          </div>
        )}
        {perms.canManage && <button type="button" className="emp-btn sm cd-mt" disabled={!key.name.trim()} onClick={() => run(async () => { const r = await collegeDataApi.createKey({ name: key.name, source: key.source || undefined, collegeId: key.collegeId || undefined }); setNewKey(r.key); show(r.view); setKey({ name: '', source: '', collegeId: '' }); })}>Create key</button>}
        {!!s.apiKeys.length && (
          <table className="emp-table cd-mt">
            <thead><tr><th>Name</th><th>Key</th><th>Source</th><th>Created</th><th>Last used</th><th /></tr></thead>
            <tbody>{s.apiKeys.map((k) => (
              <tr key={k._id} className={k.revokedAt ? 'inc-dim' : ''}>
                <td>{k.name}</td><td><code>{k.prefix}…</code></td><td>{k.source}</td><td>{fmtDay(k.createdAt)}{k.byName ? ` · ${k.byName}` : ''}</td>
                <td>{k.lastUsedAt ? fmtWhen(k.lastUsedAt) : 'Never'}</td>
                <td>{k.revokedAt ? <span className="emp-badge grey">Revoked</span> : perms.canManage && <button type="button" className="emp-btn ghost sm" onClick={() => window.confirm(`Revoke "${k.name}"? Anything using it stops working.`) && run(async () => show(await collegeDataApi.revokeKey(k._id)), 'Key revoked.')}>Revoke</button>}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>

      <div className="emp-card">
        <h2>Downloads</h2>
        {!s.exports.length ? <p className="emp-empty">No one has downloaded contacts yet.</p> : (
          <ul className="inc-history">{s.exports.map((x, i) => <li key={i}>{fmtWhen(x.at)} · {x.byName} downloaded {x.count} contact(s)</li>)}</ul>
        )}
      </div>
    </div>
  );
};

export default SettingsTab;
