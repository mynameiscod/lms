import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { roleApi } from '../../api';
import type { LeadCampaignOption } from '../../api';
import type { LeadAccessMode, LeadAccessSetting } from '../../types';

/**
 * "Lead access" on a role: which leads its people see. Default keeps the old rule (Full Lead
 * Management → all, Assign Leads → team, else own), so BDMs and managers change only if chosen here.
 * "Only these campaigns" is for an outside agency: every permission the role has then works on
 * those campaigns' leads only (server services/leadAccess.ts).
 */
const MODES: { value: LeadAccessMode; label: string; help: string }[] = [
  { value: 'default', label: 'As the permissions say', help: 'Full Lead Management sees all leads, Assign Leads sees their team’s leads, everyone else sees their own. This is how it worked before.' },
  { value: 'all', label: 'All leads', help: 'Every lead in the institute.' },
  { value: 'team', label: 'Their team’s leads', help: 'Their own leads and the leads of people who report to them.' },
  { value: 'own', label: 'Only their own leads', help: 'Leads assigned to them.' },
  { value: 'campaigns', label: 'Only these campaigns', help: 'Only leads from the campaigns you choose, plus leads they add or are given. Everything else they can open (reports, exports, WhatsApp, workflows) shows only these leads.' },
];

export const leadAccessSummary = (a?: LeadAccessSetting | null): string | null => {
  if (!a || !a.mode || a.mode === 'default') return null;
  if (a.mode !== 'campaigns') return MODES.find((m) => m.value === a.mode)?.label || null;
  const n = (a.campaigns?.length || 0) + (a.prefixes?.length || 0);
  return n ? `Only ${n} campaign${n === 1 ? '' : 's'}` : 'Only campaigns (none chosen)';
};

/** Meta's campaign states in plain words. */
const statusLabel = (s: string) => ({ ACTIVE: 'Active', PAUSED: 'Paused', CAMPAIGN_PAUSED: 'Paused', ARCHIVED: 'Archived', DELETED: 'Deleted', IN_PROCESS: 'Starting', WITH_ISSUES: 'Has issues' } as Record<string, string>)[s] || s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ');
const fmtDate = (d?: string) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

interface Props { value: LeadAccessSetting; onChange: (v: LeadAccessSetting) => void }

const LeadAccessCard: React.FC<Props> = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const mode = value.mode || 'default';
  const campaigns = value.campaigns || [];
  const prefixes = value.prefixes || [];
  const current = MODES.find((m) => m.value === mode) || MODES[0];

  const removeCampaign = (key: string) => onChange({ ...value, campaigns: campaigns.filter((c) => c.key !== key) });
  const removePrefix = (p: string) => onChange({ ...value, prefixes: prefixes.filter((x) => x !== p) });

  return (
    <div className="rl-access">
      <label className="rl-field">
        <span className="rl-label">Lead access</span>
        <select className="rl-input" value={mode} onChange={(e) => onChange({ mode: e.target.value as LeadAccessMode, campaigns, prefixes })}>
          {MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </label>
      <p className="rl-access-help">{current.help}</p>
      {mode === 'campaigns' && (
        <div className="rl-access-pick">
          {campaigns.length + prefixes.length === 0
            ? <p className="rl-access-none">No campaigns chosen yet, so they will see only leads they add or are given.</p>
            : (
              <div className="rl-access-chips">
                {campaigns.map((c) => (
                  <span key={c.key} className="rl-access-chip" title={c.name}>
                    <span className="rl-access-chip-text">{c.name}</span>
                    <button type="button" aria-label={`Remove ${c.name}`} onClick={() => removeCampaign(c.key)}>×</button>
                  </span>
                ))}
                {prefixes.map((p) => (
                  <span key={`p:${p}`} className="rl-access-chip prefix" title={`Every campaign whose name starts with "${p}"`}>
                    <span className="rl-access-chip-text">Starts with “{p}”</span>
                    <button type="button" aria-label={`Remove ${p}`} onClick={() => removePrefix(p)}>×</button>
                  </span>
                ))}
              </div>
            )}
          <button type="button" className="rl-btn ghost rl-access-btn" onClick={() => setOpen(true)}>
            {campaigns.length + prefixes.length ? 'Change campaigns' : 'Choose campaigns'}
          </button>
        </div>
      )}
      {open && (
        <CampaignPicker
          initial={{ campaigns, prefixes }}
          onClose={() => setOpen(false)}
          onDone={(pick) => { onChange({ mode: 'campaigns', ...pick }); setOpen(false); }}
        />
      )}
    </div>
  );
};

interface Pick { campaigns: { key: string; name: string }[]; prefixes: string[] }

const CampaignPicker: React.FC<{ initial: Pick; onClose: () => void; onDone: (p: Pick) => void }> = ({ initial, onClose, onDone }) => {
  const [all, setAll] = useState<LeadCampaignOption[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [meta, setMeta] = useState<{ ok: boolean; message?: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [q, setQ] = useState('');
  const [chosen, setChosen] = useState<Map<string, string>>(() => new Map(initial.campaigns.map((c) => [c.key, c.name])));
  const [prefixes, setPrefixes] = useState<string[]>(initial.prefixes);
  const [prefixDraft, setPrefixDraft] = useState('');
  const [prefixError, setPrefixError] = useState('');
  const [count, setCount] = useState<number | null>(null);
  const [counting, setCounting] = useState(false);
  const seq = useRef(0);

  const load = (fresh = false) => {
    if (fresh) setRefreshing(true);
    return roleApi.getLeadAccessCampaigns('', fresh)
      .then((r) => { setAll(r.data || []); setMeta(r.meta || null); setLoadError(''); })
      .catch((e) => { setLoadError(e.message); setAll((prev) => prev || []); })
      .finally(() => setRefreshing(false));
  };
  useEffect(() => { load(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pick = useMemo<Pick>(() => ({ campaigns: Array.from(chosen, ([key, name]) => ({ key, name })), prefixes }), [chosen, prefixes]);

  // The lead count follows the choice (debounced; only the latest answer is shown).
  useEffect(() => {
    const n = ++seq.current;
    if (!pick.campaigns.length && !pick.prefixes.length) { setCount(0); setCounting(false); return undefined; }
    setCounting(true);
    const t = window.setTimeout(() => {
      roleApi.previewLeadAccess(pick)
        .then((r) => { if (n === seq.current) setCount(r.data.leads); })
        .catch(() => { if (n === seq.current) setCount(null); })
        .finally(() => { if (n === seq.current) setCounting(false); });
    }, 350);
    return () => window.clearTimeout(t);
  }, [pick]);

  const term = q.trim().toLowerCase();
  const rows = (all || []).filter((c) => !term || c.name.toLowerCase().includes(term) || c.platform.toLowerCase().includes(term));
  // Chosen campaigns that no longer have leads still show, so they can be removed.
  const missing = pick.campaigns.filter((c) => !(all || []).some((a) => a.key === c.key) && (!term || c.name.toLowerCase().includes(term)));

  const toggle = (c: { key: string; name: string }) => setChosen((prev) => {
    const n = new Map(prev);
    if (n.has(c.key)) n.delete(c.key); else n.set(c.key, c.name);
    return n;
  });
  const addPrefix = () => {
    const p = prefixDraft.trim();
    if (!p) return;
    if (p.length < 3) { setPrefixError('Use at least 3 characters, so it cannot match every campaign.'); return; }
    if (!prefixes.some((x) => x.toLowerCase() === p.toLowerCase())) setPrefixes([...prefixes, p]);
    setPrefixDraft(''); setPrefixError('');
  };

  return createPortal(
    <div className="la-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="la-dialog" role="dialog" aria-modal="true" aria-labelledby="la-title">
        <div className="la-head">
          <div>
            <h2 id="la-title">Choose campaigns</h2>
            <p>People with this role see only leads from these campaigns, plus leads they add or are given.</p>
          </div>
          <button type="button" className="la-x" aria-label="Close" onClick={onClose}>×</button>
        </div>

        <div className="la-body">
          <div className="la-toolbar">
            <div className="la-search">
              <span aria-hidden>🔍</span>
              <input placeholder="Search campaigns…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
            </div>
            <button type="button" className="rl-btn ghost la-refresh" onClick={() => load(true)} disabled={refreshing} title="Load the latest campaigns from your Meta ad account">
              {refreshing ? 'Refreshing…' : '↻ Refresh from Meta'}
            </button>
          </div>
          {meta && !meta.ok && (
            <div className="la-note">
              Showing only campaigns that already have leads. New Meta campaigns appear here once the Meta ad account is connected
              {meta.message ? ` (${meta.message.replace(/[.\s]+$/, '')})` : ''}.
            </div>
          )}

          <div className="la-list" role="list">
            {all === null && <div className="la-empty">Loading campaigns…</div>}
            {loadError && <div className="la-empty error">{loadError}</div>}
            {all !== null && !loadError && rows.length === 0 && missing.length === 0 && (
              <div className="la-empty">{term ? `No campaign matches “${q}”.` : 'No leads have come from a campaign yet.'}</div>
            )}
            {missing.map((c) => (
              <label key={c.key} className="la-row checked" role="listitem">
                <input type="checkbox" checked onChange={() => toggle(c)} />
                <span className="la-name">{c.name}<small>No leads yet</small></span>
                <span className="la-count">0</span>
              </label>
            ))}
            {rows.map((c) => (
              <label key={c.key} className={`la-row ${chosen.has(c.key) ? 'checked' : ''}`} role="listitem">
                <input type="checkbox" checked={chosen.has(c.key)} onChange={() => toggle(c)} />
                <span className="la-name">
                  {c.name}
                  <small>
                    {c.status && <span className={`la-status ${c.status === 'ACTIVE' ? 'on' : ''}`}>{statusLabel(c.status)}</span>}
                    {[c.platform ? c.platform.charAt(0).toUpperCase() + c.platform.slice(1) : '',
                      c.lastAt ? `last lead ${fmtDate(c.lastAt)}` : c.createdAt ? `created ${fmtDate(c.createdAt)} · no leads yet` : ''].filter(Boolean).join(' · ')}
                  </small>
                </span>
                <span className="la-count" title="Leads">{c.leads.toLocaleString('en-IN')}</span>
              </label>
            ))}
          </div>

          <div className="la-prefix">
            <div className="la-prefix-title">Campaigns made later</div>
            <p>Add the start of a campaign name (for example “CB-Agency-”). Every campaign whose name starts with it is included, also ones created later.</p>
            <div className="la-prefix-add">
              <input className="rl-input" placeholder="Name starts with…" value={prefixDraft}
                onChange={(e) => { setPrefixDraft(e.target.value); setPrefixError(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addPrefix(); } }} />
              <button type="button" className="rl-btn ghost" onClick={addPrefix}>Add</button>
            </div>
            {prefixError && <div className="la-prefix-error">{prefixError}</div>}
            {prefixes.length > 0 && (
              <div className="rl-access-chips">
                {prefixes.map((p) => (
                  <span key={p} className="rl-access-chip prefix">
                    <span className="rl-access-chip-text">Starts with “{p}”</span>
                    <button type="button" aria-label={`Remove ${p}`} onClick={() => setPrefixes(prefixes.filter((x) => x !== p))}>×</button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="la-foot">
          <span className="la-total" aria-live="polite">
            {pick.campaigns.length} campaign{pick.campaigns.length === 1 ? '' : 's'}{prefixes.length ? ` + ${prefixes.length} name start${prefixes.length === 1 ? '' : 's'}` : ''}
            {' · '}
            {counting ? 'counting leads…' : count === null ? 'lead count unavailable' : `${count.toLocaleString('en-IN')} lead${count === 1 ? '' : 's'}`}
          </span>
          <div className="la-foot-actions">
            <button type="button" className="rl-btn ghost" onClick={onClose}>Cancel</button>
            <button type="button" className="rl-btn primary" onClick={() => onDone(pick)}>Use these</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default LeadAccessCard;
