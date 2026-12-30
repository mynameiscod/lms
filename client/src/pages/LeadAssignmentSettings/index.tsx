import React, { useEffect, useMemo, useState } from 'react';
import { leadApi, leadAssignmentApi } from '../../api';
import './LeadAssignmentSettings.css';

// Admins always receive leads and students never do, so neither is offered here.
const HIDDEN_RECEIVER_ROLES = new Set(['SUPER_ADMIN', 'TENANT_ADMIN', 'STUDENT']);
const roleLabel = (name: string) =>
  /^[A-Z_]+$/.test(name) ? name.toLowerCase().split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : name;

/**
 * Lead Assignment — the ONE place an admin decides how new leads get a counsellor (2026-11-09).
 * Replaced Lead Distribution and the Assignment tab of Lead Scoring. Applies to every lead source.
 */
type Mode = 'manual' | 'round_robin' | 'rules';
type G = 'male' | 'female' | null;
interface Member { userId: string; available: boolean; maxPerDay: number | null; gender: G; genderFromHr?: boolean }
interface Rule { name: string; enabled: boolean; sources: string[]; courses: string[]; members: string[]; always?: boolean }
interface ReceiverRole { _id: string; name: string; receives: boolean }
interface Counsellor { _id: string; firstName?: string; lastName?: string; email: string; roleName?: string }

const SOURCE_LABEL: Record<string, string> = {
  meta_form: 'Meta Ads', meta_ads: 'Meta Ads', facebook: 'Facebook', instagram: 'Instagram', google_ads: 'Google Ads', chatgpt_ads: 'ChatGPT Ads', website: 'Website',
  whatsapp: 'WhatsApp', walkin: 'Walk-in', apply_page: 'Apply page', referral: 'Referral', phone: 'Phone', google_sheet: 'Google Sheet', linkedin: 'LinkedIn',
  youtube: 'YouTube', assessment: 'Assessment', other: 'Other',
};
const MODES: { key: Mode; title: string; text: string }[] = [
  { key: 'manual', title: 'Manual', text: 'Nobody is assigned automatically. Admins assign every lead by hand.' },
  { key: 'round_robin', title: 'Round robin', text: 'New leads rotate between the counsellors below, one after another.' },
  { key: 'rules', title: 'Rules', text: 'Leads matching a rule (source or course) go to that rule’s counsellors; the rest rotate between everyone below.' },
];
const toMember = (m: any): Member => ({ userId: m.userId, available: m.available !== false, maxPerDay: m.maxPerDay ?? null, gender: m.gender === 'male' || m.gender === 'female' ? m.gender : null, genderFromHr: !!m.genderFromHr });
const name = (c?: Counsellor) => (c ? `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email : 'Unknown');

const LeadAssignmentSettings: React.FC = () => {
  const [mode, setMode] = useState<Mode>('manual');
  const [genderPref, setGenderPref] = useState<'off' | 'opposite'>('off');
  const [members, setMembers] = useState<Member[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [counsellors, setCounsellors] = useState<Counsellor[]>([]);
  const [roles, setRoles] = useState<ReceiverRole[]>([]);
  const [canChooseRoles, setCanChooseRoles] = useState(false);
  const [sources, setSources] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    Promise.all([
      leadAssignmentApi.get(),
      leadApi.getSources().catch(() => ({ data: [] })),
    ]).then(([r, s]: any[]) => {
      const d = r?.data || {};
      setMode(d.mode || 'manual');
      setGenderPref(d.genderPreference === 'opposite' ? 'opposite' : 'off');
      setMembers((d.members || []).map(toMember));
      setRules(d.rules || []);
      setCounsellors(d.counsellors || []);
      setRoles(d.receiverRoles || []);
      setCanChooseRoles(!!d.canChooseReceivers);
      const known = (s?.data || []).map((x: any) => (typeof x === 'string' ? x : x._id || x.source)).filter(Boolean);
      setSources(Array.from(new Set([...Object.keys(SOURCE_LABEL), ...known])));
    }).catch((e: any) => setMsg({ type: 'danger', text: e.message || 'Could not load lead assignment' }))
      .finally(() => setLoading(false));
  }, []);

  const byId = useMemo(() => new Map(counsellors.map(c => [c._id, c])), [counsellors]);
  const memberIds = members.map(m => m.userId);
  const notAdded = counsellors.filter(c => !memberIds.includes(c._id));

  const setMember = (id: string, patch: Partial<Member>) => setMembers(ms => ms.map(m => (m.userId === id ? { ...m, ...patch } : m)));
  const removeMember = (id: string) => {
    // A rule may keep them: they then get only that rule's leads.
    setMembers(ms => ms.filter(m => m.userId !== id));
  };
  const move = (i: number, d: number) => setMembers(ms => {
    const j = i + d; if (j < 0 || j >= ms.length) return ms;
    const c = [...ms]; [c[i], c[j]] = [c[j], c[i]]; return c;
  });
  const setRule = (i: number, patch: Partial<Rule>) => setRules(rs => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const toggleIn = (list: string[], v: string) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);

  const save = async () => {
    setSaving(true); setMsg(null);
    try {
      const r: any = await leadAssignmentApi.save({
        mode, members, rules, genderPreference: genderPref,
        ...(canChooseRoles ? { receiverRoleIds: roles.filter(x => x.receives).map(x => x._id) } : {}),
      });
      const d = r?.data || {};
      setMembers(d.members ? d.members.map(toMember) : members); setRules(d.rules || rules);
      // Who can receive leads may have changed: reload the people list.
      const fresh: any = await leadAssignmentApi.get().catch(() => null);
      if (fresh?.data) { setCounsellors(fresh.data.counsellors || []); setRoles(fresh.data.receiverRoles || []); }
      setMsg({ type: 'success', text: 'Saved. New leads from every source now follow this setting.' });
    } catch (e: any) { setMsg({ type: 'danger', text: e.message || 'Could not save' }); }
    finally { setSaving(false); }
  };

  // The preference needs counsellors of both genders who are taking leads.
  const active = members.filter(m => m.available);
  const men = active.filter(m => m.gender === 'male').length;
  const women = active.filter(m => m.gender === 'female').length;
  const unmarked = members.filter(m => !m.gender).length;

  if (loading) return <div className="las-page"><div className="las-muted">Loading…</div></div>;

  return (
    <div className="las-page">
      <header className="las-head">
        <div>
          <h1>Lead Assignment</h1>
          <p>How new leads get a counsellor. One setting for every source: Meta, website, WhatsApp, Google Sheets, Google Ads, assessment, manual and import.</p>
        </div>
        <button className="las-btn las-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </header>

      {msg && <div className={`alert alert-${msg.type} py-2`} role="status">{msg.text}</div>}

      <section className="las-card">
        <h2>Who can receive leads</h2>
        <p className="las-muted">
          Super Admin and System Admin can always be assigned leads. Tick the other roles whose staff should be assignable too
          (for example managers who handle some leads themselves). Ticking a role does not add them to round robin; add them under Counsellors if you want that.
        </p>
        {roles.length === 0 ? (
          <div className="las-empty">No custom roles yet. Create roles under Settings → Roles.</div>
        ) : (
          <div className="las-roles" role="group" aria-label="Roles that can receive leads">
            {roles.filter(r => !HIDDEN_RECEIVER_ROLES.has(r.name.toUpperCase())).map(r => (
              <label key={r._id} className={`las-role${r.receives ? ' on' : ''}${canChooseRoles ? '' : ' locked'}`}>
                <input
                  type="checkbox"
                  checked={r.receives}
                  disabled={!canChooseRoles}
                  onChange={() => setRoles(rs => rs.map(x => (x._id === r._id ? { ...x, receives: !x.receives } : x)))}
                />
                <span>{roleLabel(r.name)}</span>
              </label>
            ))}
          </div>
        )}
        {!canChooseRoles && <p className="las-muted small mt-2">Only Super Admin or System Admin can change this.</p>}
      </section>

      <section className="las-card">
        <h2>Method</h2>
        <div className="las-modes" role="radiogroup" aria-label="Assignment method">
          {MODES.map(m => (
            <label key={m.key} className={`las-mode${mode === m.key ? ' on' : ''}`}>
              <input type="radio" name="mode" checked={mode === m.key} onChange={() => setMode(m.key)} />
              <span className="las-mode-title">{m.title}</span>
              <span className="las-mode-text">{m.text}</span>
            </label>
          ))}
        </div>
      </section>

      {mode !== 'manual' && (
        <section className="las-card">
          <h2>Counsellors</h2>
          <p className="las-muted">Leads rotate in this order. Switch someone off while they are on leave. A daily cap stops new leads once they have that many today.</p>
          {members.length === 0 && <div className="las-empty">No counsellors yet. Add at least one below.</div>}
          {members.length > 0 && (
            <table className="las-table">
              <thead><tr><th>Order</th><th>Counsellor</th><th>Gender</th><th>Taking leads</th><th>Daily cap</th><th /></tr></thead>
              <tbody>
                {members.map((m, i) => (
                  <tr key={m.userId} className={m.available ? '' : 'off'}>
                    <td className="las-order">
                      <button className="las-icon" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">▲</button>
                      <span>{i + 1}</span>
                      <button className="las-icon" onClick={() => move(i, 1)} disabled={i === members.length - 1} aria-label="Move down">▼</button>
                    </td>
                    <td>
                      <div className="fw-semibold">{name(byId.get(m.userId))}</div>
                      <div className="las-muted small">{byId.get(m.userId)?.roleName || (byId.has(m.userId) ? '' : 'No longer a counsellor — will be skipped')}</div>
                    </td>
                    <td>
                      <select className="form-select form-select-sm las-gender" value={m.gender || ''}
                        onChange={e => setMember(m.userId, { gender: (e.target.value || null) as G, genderFromHr: false })}
                        aria-label={`Gender of ${name(byId.get(m.userId))}`}>
                        <option value="">Not set</option>
                        <option value="male">Male</option>
                        <option value="female">Female</option>
                      </select>
                      {m.genderFromHr && <div className="las-muted small">From HR record</div>}
                    </td>
                    <td data-label="Taking leads">
                      <div className="form-check form-switch m-0">
                        <input className="form-check-input" type="checkbox" role="switch" checked={m.available}
                          onChange={e => setMember(m.userId, { available: e.target.checked })} aria-label={`${name(byId.get(m.userId))} taking leads`} />
                      </div>
                    </td>
                    <td>
                      <input className="form-control form-control-sm las-cap" type="number" min={0} placeholder="No cap"
                        value={m.maxPerDay ?? ''} onChange={e => setMember(m.userId, { maxPerDay: e.target.value === '' ? null : Number(e.target.value) })}
                        aria-label={`Daily cap for ${name(byId.get(m.userId))}`} />
                    </td>
                    <td><button className="las-link danger" onClick={() => removeMember(m.userId)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {notAdded.length > 0 && (
            <div className="las-add">
              <select className="form-select form-select-sm" value="" onChange={e => e.target.value && setMembers(ms => [...ms, { userId: e.target.value, available: true, maxPerDay: null, gender: null }])} aria-label="Add counsellor">
                <option value="">+ Add counsellor…</option>
                {notAdded.map(c => <option key={c._id} value={c._id}>{name(c)}{c.roleName ? ` — ${c.roleName}` : ''}</option>)}
              </select>
            </div>
          )}
          <p className="las-muted small mt-2">Only people who can receive leads appear here: Super Admin, System Admin and the roles ticked above.</p>
        </section>
      )}

      {mode !== 'manual' && (
        <section className="las-card">
          <h2>Gender preference</h2>
          <p className="las-muted">The lead’s gender is guessed from their name. Counsellors can correct it on the lead page.</p>
          <div className="las-modes las-modes-2" role="radiogroup" aria-label="Gender preference">
            <label className={`las-mode${genderPref === 'off' ? ' on' : ''}`}>
              <input type="radio" name="genderPref" checked={genderPref === 'off'} onChange={() => setGenderPref('off')} />
              <span className="las-mode-title">Off</span>
              <span className="las-mode-text">Gender plays no part. Leads follow the rotation above.</span>
            </label>
            <label className={`las-mode${genderPref === 'opposite' ? ' on' : ''}`}>
              <input type="radio" name="genderPref" checked={genderPref === 'opposite'} onChange={() => setGenderPref('opposite')} />
              <span className="las-mode-title">Opposite gender first</span>
              <span className="las-mode-text">Female leads go to male counsellors, and male leads to female counsellors, taking turns within each group.</span>
            </label>
          </div>
          {genderPref === 'opposite' && (
            <ul className="las-gender-notes">
              <li>If no counsellor of that gender is free (switched off or at their daily cap), the lead goes to the next person in the normal rotation. It never waits.</li>
              <li>When the name doesn’t show the gender (Sai, Kiran, emoji names), the normal rotation decides.</li>
              {mode === 'rules' && <li>A lead matching a rule stays with that rule’s counsellors. The preference applies among them.</li>}
              {(men === 0 || women === 0) && <li className="warn">Set the gender of counsellors taking leads above: right now {men} male and {women} female, so the preference has nobody to send some leads to.</li>}
              {unmarked > 0 && men > 0 && women > 0 && <li>{unmarked} counsellor{unmarked === 1 ? ' has' : 's have'} no gender set. They get leads only through the normal rotation.</li>}
            </ul>
          )}
        </section>
      )}

      {mode === 'rules' && (
        <section className="las-card">
          <div className="las-row">
            <h2>Rules</h2>
            <button className="las-btn" onClick={() => setRules(rs => [...rs, { name: `Rule ${rs.length + 1}`, enabled: true, sources: [], courses: [], members: [] }])}>+ Add rule</button>
          </div>
          <p className="las-muted">Checked top to bottom; the first rule that matches wins. A lead that matches no rule rotates between all counsellors above.</p>
          {rules.length === 0 && <div className="las-empty">No rules yet — every lead uses the round robin above.</div>}
          {rules.map((r, i) => (
            <div key={i} className={`las-rule${r.enabled ? '' : ' off'}`}>
              <div className="las-row">
                <input className="form-control form-control-sm las-rule-name" value={r.name} onChange={e => setRule(i, { name: e.target.value })} aria-label="Rule name" />
                <div className="d-flex align-items-center gap-3">
                  <label className="form-check form-switch m-0 d-flex align-items-center gap-2">
                    <input className="form-check-input" type="checkbox" role="switch" checked={r.enabled} onChange={e => setRule(i, { enabled: e.target.checked })} />
                    <span className="small">On</span>
                  </label>
                  <button className="las-icon" disabled={i === 0} onClick={() => setRules(rs => { const c = [...rs]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; return c; })} aria-label="Move rule up">▲</button>
                  <button className="las-icon" disabled={i === rules.length - 1} onClick={() => setRules(rs => { const c = [...rs]; [c[i + 1], c[i]] = [c[i], c[i + 1]]; return c; })} aria-label="Move rule down">▼</button>
                  <button className="las-link danger" onClick={() => setRules(rs => rs.filter((_, k) => k !== i))}>Delete</button>
                </div>
              </div>
              <div className="las-field">
                <span className="las-label">Source is</span>
                <div className="las-chips">
                  {sources.map(s => (
                    <button type="button" key={s} className={`las-chip${r.sources.includes(s) ? ' on' : ''}`} onClick={() => setRule(i, { sources: toggleIn(r.sources, s) })}>{SOURCE_LABEL[s] || s}</button>
                  ))}
                </div>
                <span className="las-muted small">None picked = any source.</span>
              </div>
              <div className="las-field">
                <span className="las-label">Course contains</span>
                <input className="form-control form-control-sm" placeholder="e.g. Java, Python (comma separated; empty = any course)"
                  value={r.courses.join(', ')} onChange={e => setRule(i, { courses: e.target.value.split(',').map(x => x.trimStart()) })}
                  onBlur={() => setRule(i, { courses: r.courses.map(x => x.trim()).filter(Boolean) })} aria-label="Courses" />
              </div>
              <div className="las-field">
                <span className="las-label">Give to</span>
                <div className="las-chips">
                  {counsellors.length === 0 && <span className="las-muted small">No one can receive leads yet.</span>}
                  {[...members.map(m => m.userId), ...notAdded.map(c => c._id)].map(id => (
                    <button type="button" key={id} className={`las-chip${r.members.includes(id) ? ' on' : ''}`} onClick={() => setRule(i, { members: toggleIn(r.members, id) })}
                      title={memberIds.includes(id) ? undefined : 'Not in the rotation above: gets only this rule’s leads'}>
                      {name(byId.get(id))}{!memberIds.includes(id) && <span className="las-chip-note"> · this rule only</span>}
                    </button>
                  ))}
                </div>
              </div>
              <label className="las-always">
                <input className="form-check-input" type="checkbox" checked={!!r.always} onChange={e => setRule(i, { always: e.target.checked })} />
                <span>
                  <b>Always these people</b>
                  <span className="las-muted small d-block">Ignores leave and daily limits. A lead that already has another counsellor moves to them when it asks again for this course. You can still reassign by hand.</span>
                </span>
              </label>
            </div>
          ))}
        </section>
      )}

      <section className="las-card las-notes">
        <h2>Always true</h2>
        <ul>
          <li>A lead that already has a counsellor keeps them — except when it asks again for a course an <b>Always these people</b> rule covers.</li>
          <li>Leads Outpero is calling wait for the call result, then get a counsellor (or after the wait set in Outpero settings).</li>
          <li>When the AI call says <b>not interested</b>, <b>wrong number</b> or <b>opt-out</b>, the lead stays unassigned. Admins can still assign it by hand.</li>
          <li>Admins can assign or reassign any lead from the Leads screen (row menu → Assign, or select several → Assign).</li>
        </ul>
      </section>
    </div>
  );
};

export default LeadAssignmentSettings;
