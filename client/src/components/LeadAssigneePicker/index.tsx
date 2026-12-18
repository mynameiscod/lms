import React, { useEffect, useMemo, useState } from 'react';
import { leadApi } from '../../api';
import './LeadAssigneePicker.css';

/**
 * Pick who gets a lead, showing the calls each person still has to make right now, so the one with
 * the fewest can be chosen (owner decision 2026-12-12). Used by every assign / reassign dialog.
 *
 * Numbers come from GET /leads/counsellors?load=1 and go down as the work is done:
 *   New to call      leads they got and have not called yet (not how many were assigned)
 *   Follow-ups today open leads with a follow-up due today, not done yet
 *   Overdue          open leads whose follow-up date has passed
 *   Pending          the distinct leads in those three
 * The list arrives fewest pending first; people on leave or at their daily cap go last.
 */
export interface AssigneeOption {
  _id: string;
  firstName?: string;
  lastName?: string;
  email: string;
  roleName?: string;
  load?: { toCall: number; dueToday: number; overdue: number; pending: number };
  available?: boolean;
  atCap?: boolean;
  maxPerDay?: number | null;
  /** The System counsellor: parks leads nobody should work (no calls, follow-ups closed). */
  isSystem?: boolean;
}

interface Props {
  value: string;
  onChange: (userId: string) => void;
  /** Show an "Unassigned" choice (value ""). */
  allowUnassign?: boolean;
  unassignLabel?: string;
  /** The lead's current owner, marked in the list. */
  currentOwnerId?: string | null;
}

const fullName = (u: AssigneeOption) => `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email;
const initial = (u: AssigneeOption) => (fullName(u)[0] || '?').toUpperCase();

const LeadAssigneePicker: React.FC<Props> = ({ value, onChange, allowUnassign = true, unassignLabel = 'Unassigned', currentOwnerId }) => {
  const [people, setPeople] = useState<AssigneeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');

  // Fetched every time the dialog opens, so the numbers are current.
  useEffect(() => {
    let alive = true;
    leadApi.getCounsellorsWithLoad()
      .then((r: any) => { if (alive) setPeople(r?.data || []); })
      .catch((e: any) => { if (alive) setError(e?.message || 'Could not load the team'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const leastBusyId = useMemo(() => people.find((p) => !p.isSystem && p.available !== false && !p.atCap)?._id, [people]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return people;
    return people.filter((p) => `${fullName(p)} ${p.email} ${p.roleName || ''}`.toLowerCase().includes(s));
  }, [people, q]);

  return (
    <div className="lap">
      <div className="lap-search">
        <i className="bi bi-search" aria-hidden="true" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by name or role"
          aria-label="Search people"
        />
      </div>
      <div className="lap-legend" aria-hidden="true">Fewest pending calls first · counts are what is left right now</div>

      <div className="lap-list" role="radiogroup" aria-label="Assign to">
        {allowUnassign && !q && (
          <button type="button" role="radio" aria-checked={value === ''} className={`lap-row lap-none${value === '' ? ' on' : ''}`} onClick={() => onChange('')}>
            <span className="lap-avatar lap-avatar-none"><i className="bi bi-person-dash" /></span>
            <span className="lap-main"><span className="lap-name">{unassignLabel}</span></span>
          </button>
        )}
        {loading && <div className="lap-empty">Loading the team…</div>}
        {!loading && error && <div className="lap-empty lap-error">{error}</div>}
        {!loading && !error && shown.length === 0 && <div className="lap-empty">Nobody matches “{q}”.</div>}
        {shown.map((p) => {
          if (p.isSystem) {
            return (
              <button
                key={p._id}
                type="button"
                role="radio"
                aria-checked={value === p._id}
                className={`lap-row lap-system${value === p._id ? ' on' : ''}`}
                onClick={() => onChange(p._id)}
              >
                <span className="lap-avatar lap-avatar-system"><i className="bi bi-cpu" /></span>
                <span className="lap-main">
                  <span className="lap-top">
                    <span className="lap-name">System</span>
                    {currentOwnerId && p._id === String(currentOwnerId) && <span className="lap-tag">Current owner</span>}
                  </span>
                  <span className="lap-counts"><span>For leads nobody should call. Their follow-ups are closed.</span></span>
                </span>
                <span className="lap-check" aria-hidden="true">{value === p._id && <i className="bi bi-check-circle-fill" />}</span>
              </button>
            );
          }
          const off = p.available === false;
          const l = p.load || { toCall: 0, dueToday: 0, overdue: 0, pending: 0 };
          return (
            <button
              key={p._id}
              type="button"
              role="radio"
              aria-checked={value === p._id}
              className={`lap-row${value === p._id ? ' on' : ''}${off || p.atCap ? ' dim' : ''}`}
              onClick={() => onChange(p._id)}
            >
              <span className="lap-avatar">{initial(p)}</span>
              <span className="lap-main">
                <span className="lap-top">
                  <span className="lap-name">{fullName(p)}</span>
                  {p.roleName && <span className="lap-role">{p.roleName}</span>}
                  {p._id === leastBusyId && <span className="lap-tag lap-tag-best">Least busy</span>}
                  {currentOwnerId && p._id === String(currentOwnerId) && <span className="lap-tag">Current owner</span>}
                  {off && <span className="lap-tag lap-tag-off">On leave</span>}
                  {!off && p.atCap && <span className="lap-tag lap-tag-off">Daily cap reached</span>}
                </span>
                <span className="lap-counts">
                  <span title="New leads they have not called yet"><b>{l.toCall}</b> new to call</span>
                  <span title="Follow-ups due today, not done yet"><b>{l.dueToday}</b> follow-up{l.dueToday === 1 ? '' : 's'} today</span>
                  <span className={l.overdue ? 'lap-overdue' : ''} title="Open leads whose follow-up date has passed"><b>{l.overdue}</b> overdue</span>
                </span>
              </span>
              <span className="lap-pending" title="All the calls waiting for them now"><b>{l.pending}</b> pending</span>
              <span className="lap-check" aria-hidden="true">{value === p._id && <i className="bi bi-check-circle-fill" />}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default LeadAssigneePicker;
