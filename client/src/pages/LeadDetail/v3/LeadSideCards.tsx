import React from 'react';
import { coursesLatestFirst, courseAskTitle } from '../../../utils/leadCourses';
import { TimelineRow } from './LeadTimeline';
import { TYPE_LABEL } from './LeadActivityFeed';

/**
 * Right-column cards of the lead page (2026-12-12 redesign): current assignment, assignment &
 * transfer history, lead overview, quick actions; and the Activity Summary tab.
 */
const personName = (u: any) => (u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.name || '' : '');
const initial = (n: string) => (n.trim()[0] || '?').toUpperCase();
export const fmtWhen = (iso?: string | Date | null) => (iso
  ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
  : '—');

export interface HistoryItem { key: string; title: string; by: string; at: string; kind: 'assigned' | 'unassigned' | 'created' | 'auto' }

/** Assignment events (newest first) read from the lead's activity log. */
export function assignmentHistory(activities: any[], sourceLabel: string): HistoryItem[] {
  const out: HistoryItem[] = [];
  for (const a of activities || []) {
    const d = String(a.description || '');
    const by = personName(a.createdBy);
    if (a.type === 'created') {
      out.push({ key: a._id || `c${a.createdAt}`, title: 'Lead created', by: by ? `by ${by}` : `by ${sourceLabel} (automated)`, at: a.createdAt, kind: 'created' });
    } else if (a.type === 'assignment') {
      let m = /^Lead assigned to (.+?) by (.+?)( \(bulk\))?$/.exec(d);
      if (m) { out.push({ key: a._id || d + a.createdAt, title: `Assigned to ${m[1]}`, by: `by ${m[2]}${m[3] ? ' (bulk)' : ''}`, at: a.createdAt, kind: 'assigned' }); continue; }
      m = /^Lead unassigned by (.+?)( \(bulk\))?$/.exec(d);
      if (m) { out.push({ key: a._id || d + a.createdAt, title: 'Unassigned', by: `by ${m[1]}`, at: a.createdAt, kind: 'unassigned' }); continue; }
      m = /^Assigned automatically by (.+)$/.exec(d);
      if (m) { out.push({ key: a._id || d + a.createdAt, title: 'Assigned automatically', by: `by ${m[1]}`, at: a.createdAt, kind: 'auto' }); continue; }
      out.push({ key: a._id || d + a.createdAt, title: d || 'Owner changed', by: by ? `by ${by}` : '', at: a.createdAt, kind: 'assigned' });
    }
  }
  return out.sort((x, y) => new Date(y.at).getTime() - new Date(x.at).getTime());
}

/* ── Lead Assignment (current) ── */
export const CurrentAssignmentCard: React.FC<{ lead: any; latest?: HistoryItem; canReassign: boolean; onReassign: () => void }> = ({ lead, latest, canReassign, onReassign }) => {
  const owner = personName(lead.assignedTo);
  const assignedBy = personName(lead.assignment?.assignedBy);
  const at = lead.assignment?.assignedAt || latest?.at;
  return (
    <section className="ldv-card ldx-card">
      <div className="ldx-card-head"><h3>Lead Assignment <span className="ldx-muted">(Current)</span></h3></div>
      <div className="ldx-assign">
        <span className={`ldx-avatar${owner ? '' : ' none'}`} aria-hidden="true">{owner ? initial(owner) : <i className="bi bi-person" />}</span>
        <div className="ldx-assign-who">
          <span className="ldx-label">Assigned to</span>
          <strong>{owner || 'Unassigned'}</strong>
        </div>
        {owner && (
          <div className="ldx-assign-by">
            <span>{assignedBy ? `by ${assignedBy}` : latest?.by || ''}</span>
            {at && <span className="ldx-muted">on {fmtWhen(at)}</span>}
          </div>
        )}
        {canReassign && (
          <button type="button" className="ldx-btn-primary" onClick={onReassign}>
            <i className="bi bi-arrow-left-right" aria-hidden="true" /> {owner ? 'Reassign' : 'Assign'}
          </button>
        )}
      </div>
    </section>
  );
};

/** "12 min", "3 h 5 min", "2 days". */
export const spanText = (m: number) => (m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${Math.floor(m / 1440)} day${Math.floor(m / 1440) === 1 ? '' : 's'}`);
const callTone = (m: number | null) => (m == null ? 'slate' : m >= 15 ? 'bad' : m >= 5 ? 'warn' : 'good');

/* ── Owners: every owner, when they got the lead and their own first call ── */
export interface OwnerPeriod { userId: string | null; name: string; current: boolean; assignedAt: string | null; until: string | null; firstCallAt: string | null; minutes: number | null; reason?: string }
export const OwnersCard: React.FC<{ owners?: OwnerPeriod[] }> = ({ owners }) => {
  if (!owners?.length) return null;
  return (
    <section className="ldv-card ldx-card">
      <div className="ldx-card-head"><h3>Owners <span className="ldx-muted">(time to first call)</span></h3></div>
      <ol className="ldx-owners">
        {owners.map((o, i) => (
          <li key={`${o.userId || 'none'}-${o.assignedAt || i}`} className={o.current ? 'current' : ''}>
            <span className="ldx-avatar sm" aria-hidden="true">{initial(o.name)}</span>
            <div className="ldx-owner-main">
              <div className="ldx-owner-name"><strong>{o.name}</strong>{o.current ? <span className="ldx-pill good">Now</span> : null}</div>
              <span className="ldx-muted">Assigned {fmtWhen(o.assignedAt)}{!o.current && o.until ? ` · until ${fmtWhen(o.until)}` : ''}</span>
              <span className="ldx-muted">First call {o.firstCallAt ? fmtWhen(o.firstCallAt) : o.current ? 'not yet' : 'none'}</span>
            </div>
            <span className={`ldx-chip ${callTone(o.minutes)}`} title="From being assigned to their own first call, office hours counted">
              {o.minutes != null ? spanText(o.minutes) : o.current ? 'Not called' : 'No call'}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
};

/* ── Assignment & Transfer History ── */
export const AssignmentHistoryCard: React.FC<{ items: HistoryItem[]; limit?: number; onViewAll?: () => void; title?: boolean }> = ({ items, limit, onViewAll, title = true }) => {
  const list = limit ? items.slice(0, limit) : items;
  const currentKey = items.find((i) => i.kind !== 'created')?.key;
  const body = !items.length ? <p className="ldv-empty">No assignments yet.</p> : (
    <ol className="ldx-history">
      {list.map((h) => {
        const name = h.title.replace(/^Assigned to /, '');
        return (
          <li key={h.key}>
            <span className={`ldx-avatar sm kind-${h.kind}`} aria-hidden="true">
              {h.kind === 'created' ? <i className="bi bi-plus-lg" /> : h.kind === 'unassigned' ? <i className="bi bi-person-dash" /> : h.kind === 'auto' ? <i className="bi bi-arrow-repeat" /> : initial(name)}
            </span>
            <div className="ldx-history-what"><strong>{h.title}</strong><span className="ldx-muted">{h.by}</span></div>
            <span className="ldx-history-when">{fmtWhen(h.at)}</span>
            {h.key === currentKey && h.kind !== 'unassigned' && <span className="ldx-pill good">Current</span>}
          </li>
        );
      })}
    </ol>
  );
  if (!title) return body;
  return (
    <section className="ldv-card ldx-card">
      <div className="ldx-card-head">
        <h3>Assignment &amp; Transfer History</h3>
        {onViewAll && items.length > (limit || 0) && <button type="button" className="ldx-link" onClick={onViewAll}>View all</button>}
      </div>
      {body}
    </section>
  );
};

/* ── Lead Overview ── */
export const LeadOverviewCard: React.FC<{ lead: any; stage: any; sourceLabel: string; lastActivity?: string; ageDays: number; priority?: React.ReactNode }> = ({ lead, stage, sourceLabel, lastActivity, ageDays, priority }) => (
  <section className="ldv-card ldx-card">
    <div className="ldx-card-head"><h3>Lead Overview</h3></div>
    <dl className="ldx-overview">
      <div><dt>Status</dt><dd>{stage ? <span className="ldx-pill" style={{ ['--pill' as any]: stage.color || '#16a34a' }}>{stage.name}</span> : '—'}</dd></div>
      <div><dt>Created on</dt><dd>{fmtWhen(lead.createdAt)}</dd></div>
      <div><dt>Course</dt><dd title={courseAskTitle(lead) || undefined}>{(lead.courseInterest || []).length ? coursesLatestFirst(lead).map((c) => <span key={c} className="ldx-pill blue">{c}</span>) : '—'}</dd></div>
      <div><dt>Last activity</dt><dd>{lastActivity ? fmtWhen(lastActivity) : '—'}</dd></div>
      <div><dt>Source</dt><dd><span className="ldx-pill slate">{sourceLabel}</span>{lead.sourceDetails?.via === 'chatgpt' && <span className="ldx-pill green" title="Came from a link in a ChatGPT answer (free, not an ad)">via ChatGPT</span>}</dd></div>
      <div><dt>Lead age</dt><dd><i className="bi bi-clock" aria-hidden="true" /> {ageDays} day{ageDays === 1 ? '' : 's'}</dd></div>
      {priority && <div><dt>Priority</dt><dd>{priority}</dd></div>}
    </dl>
  </section>
);

/* ── Quick Actions ── */
export interface QuickAction { key: string; label: string; icon: string; tone?: string; onClick: () => void; hidden?: boolean }
export const QuickActionsCard: React.FC<{ actions: QuickAction[] }> = ({ actions }) => (
  <section className="ldv-card ldx-card ldx-quick-card">
    <div className="ldx-card-head"><h3>Quick Actions</h3></div>
    <div className="ldx-quick">
      {actions.filter((a) => !a.hidden).map((a) => (
        <button key={a.key} type="button" className={`ldx-quick-btn tone-${a.tone || 'slate'}`} onClick={a.onClick}>
          <i className={`bi ${a.icon}`} aria-hidden="true" /> {a.label}
        </button>
      ))}
    </div>
  </section>
);

/* ── Activity Summary tab ── */
export const ActivitySummary: React.FC<{ rows: TimelineRow[]; lead: any }> = ({ rows, lead }) => {
  const contactTypes = ['call', 'whatsapp', 'email', 'meeting'];
  const contacts = rows.filter((r) => contactTypes.includes(r.type || ''));
  const first = contacts[contacts.length - 1];
  const last = rows[0];
  const byPerson = new Map<string, Record<string, number>>();
  for (const r of rows) {
    if (!r.by) continue;
    const e = byPerson.get(r.by) || {};
    const t = r.type || 'note';
    e[t] = (e[t] || 0) + 1;
    byPerson.set(r.by, e);
  }
  const cols = ['call', 'whatsapp', 'email', 'note', 'meeting', 'status_change'];
  const talkSec = rows.reduce((n, r) => n + (r.type === 'call' && r.durationSec ? r.durationSec : 0), 0);
  const stageMoves = rows.filter((r) => r.type === 'status_change').length;
  return (
    <div className="ldx-summary">
      <dl className="ldx-summary-facts">
        <div><dt>Lead created</dt><dd>{fmtWhen(lead.createdAt)}</dd></div>
        <div><dt>First contact</dt><dd>{first ? fmtWhen(first.at) : 'Not yet'}</dd></div>
        <div><dt>Last activity</dt><dd>{last ? fmtWhen(last.at) : '—'}</dd></div>
        <div><dt>Stage moves</dt><dd>{stageMoves}</dd></div>
        <div><dt>Talk time logged</dt><dd>{talkSec ? `${Math.round(talkSec / 60)} min` : '—'}</dd></div>
        <div><dt>Unanswered calls in a row</dt><dd>{lead.noAnswer?.count || 0}</dd></div>
      </dl>
      {byPerson.size > 0 ? (
        <div className="ldx-table-wrap">
          <table className="ldx-table">
            <thead><tr><th>Done by</th>{cols.map((c) => <th key={c}>{TYPE_LABEL[c]}</th>)}<th>Total</th></tr></thead>
            <tbody>
              {[...byPerson.entries()].map(([who, c]) => (
                <tr key={who}>
                  <td>{who}</td>
                  {cols.map((k) => <td key={k}>{c[k] || 0}</td>)}
                  <td><b>{Object.values(c).reduce((a, b) => a + b, 0)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="ldv-empty">No activity by the team yet.</p>}
    </div>
  );
};
