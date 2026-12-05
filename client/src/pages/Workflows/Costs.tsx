import React, { useCallback, useEffect, useState } from 'react';
import { workflowApi, CostReport, CostRates } from '../../api/workflowApi';
import { StatCard } from './Runs';

/**
 * Workflows → Costs & usage: what WhatsApp automation did and what Meta charged for it in a period
 * (server services/workflow/costReport.ts). Meta's charges come from its delivery reports at your
 * rates; infrastructure is shown apart.
 */
const PERIODS: [number, string][] = [[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days']];
const CATEGORY: Record<string, [string, string]> = {
  marketing: ['Marketing', 'Templates that promote (welcome, offers, re-engagement)'],
  utility: ['Utility', 'Templates about something they did (demo reminder, confirmation) — free inside the 24-hour window'],
  authentication: ['Authentication', 'One-time passwords'],
  service: ['Service', 'Replies inside the 24-hour window (bot answers, brochures, staff replies) — free'],
};
/** ₹860, ₹861.50, ₹0.86 — paise always two digits. */
const rupees = (n: number | null | undefined) => (n == null ? '—' : `₹${n.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`);
const num = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-IN'));

/** One horizontal bar per row: a single series in one hue; the exact value is written and on hover. */
const Bars: React.FC<{ rows: { label: string; n: number }[]; unit?: string; empty: string }> = ({ rows, unit = '', empty }) => {
  const max = Math.max(1, ...rows.map(r => r.n));
  if (!rows.length) return <p className="wf-muted" style={{ margin: 0 }}>{empty}</p>;
  return (
    <div className="wf-bars" role="table">
      {rows.map(r => (
        <div className="wf-bar-row" role="row" key={r.label} title={`${r.label}: ${num(r.n)}${unit}`}>
          <span className="wf-bar-label" role="cell">{r.label}</span>
          <span className="wf-bar-track" role="cell" aria-hidden><span style={{ width: `${Math.max(2, (r.n / max) * 100)}%` }} /></span>
          <b className="wf-bar-value" role="cell">{num(r.n)}{unit}</b>
        </div>
      ))}
    </div>
  );
};

const CostsTab: React.FC = () => {
  const [days, setDays] = useState(30);
  const [r, setR] = useState<CostReport | null>(null);
  const [rates, setRates] = useState<CostRates | null>(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const load = useCallback(() => {
    setErr('');
    workflowApi.costs(days).then(x => { setR(x); setRates(x.rates); }).catch(e => setErr(e.message));
  }, [days]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!ok) return undefined; const t = setTimeout(() => setOk(''), 3000); return () => clearTimeout(t); }, [ok]);
  const saveRates = async () => {
    if (!rates) return;
    try { await workflowApi.saveCostRates(rates); setOk('Rates saved.'); load(); } catch (e: any) { setErr(e.message); }
  };

  if (!r || !rates) return err ? <div className="wf-err">{err}</div> : <p className="wf-muted">Loading…</p>;
  const ratesDirty = JSON.stringify(rates) !== JSON.stringify(r.rates);
  const w = r.whatsapp;
  return (
    <div className="wf-costs">
      <div className="wf-row" style={{ marginBottom: 4 }}>
        <div className="wf-seg">{PERIODS.map(([d, l]) => <button key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>{l}</button>)}</div>
        <span className="wf-spacer" />
        <button className="wf-btn" onClick={load}><i className="fa-solid fa-rotate" /> Refresh</button>
      </div>

      <div className="wf-stats five">
        <StatCard tone="violet" icon="fa-indian-rupee-sign" label="WhatsApp charges" value={rupees(w.total)} />
        <StatCard tone="blue" icon="fa-paper-plane" label="Messages sent" value={num(w.messages)} />
        <StatCard tone="green" icon="fa-user-plus" label="Cost per new lead" value={rupees(w.perLead)} />
        <StatCard tone="amber" icon="fa-comments" label="Cost per conversation" value={rupees(w.perConversation)} />
        <StatCard tone="plain" icon="fa-graduation-cap" label="Enrolled" value={<>{num(r.conversions.enrolled)}{r.conversions.rate != null && <small className="wf-stat-sub"> · {r.conversions.rate}% of new leads</small>}</>} />
      </div>

      <div className="wf-cost-grid">
        <div className="wf-card wf-bot-card wf-cost-wide">
          <div className="wf-card-head"><span className="wf-head-ico"><i className="fa-brands fa-whatsapp" /></span><div><h3>WhatsApp charges by category</h3><p>From Meta’s delivery report of each message, at your rate per message. Keep the rates the same as your WhatsApp Manager → Pricing.</p></div></div>
          <table className="wf-table wf-cost-table">
            <thead><tr><th>Category</th><th>Messages</th><th>Charged</th><th>Rate (₹ / message)</th><th>Cost</th></tr></thead>
            <tbody>
              {w.byCategory.map(c => (
                <tr key={c.category}>
                  <td><b>{CATEGORY[c.category][0]}</b><div className="wf-small wf-muted">{CATEGORY[c.category][1]}</div></td>
                  <td>{num(c.messages)}{c.estimated > 0 && <div className="wf-small wf-muted">{num(c.estimated)} estimated</div>}</td>
                  <td>{num(c.billable)}</td>
                  <td><input className="wf-input wf-rate" type="number" min={0} max={100} step="0.01" aria-label={`${CATEGORY[c.category][0]} rate`} value={rates[c.category]} onChange={e => setRates({ ...rates, [c.category]: Number(e.target.value) })} /></td>
                  <td><b>{rupees(c.cost)}</b></td>
                </tr>
              ))}
              <tr className="wf-cost-total"><td><b>Total</b></td><td>{num(w.messages)}</td><td>{num(w.byCategory.reduce((n, c) => n + c.billable, 0))}</td><td>{ratesDirty && <button className="wf-btn sm primary" onClick={saveRates}>Save rates</button>}</td><td><b>{rupees(w.total)}</b></td></tr>
            </tbody>
          </table>
          {ok && <div className="wf-ok">{ok}</div>}
          {w.estimated > 0 && <small className="wf-hint">{num(w.estimated)} message{w.estimated === 1 ? '' : 's'} had no delivery report yet (sent earlier, or still on the way): a template is counted by its template’s category, free text as free service.</small>}
        </div>

        <div className="wf-card wf-bot-card">
          <div className="wf-card-head"><span className="wf-head-ico"><i className="fa-solid fa-user-group" /></span><div><h3>Who sent them</h3><p>Messages in the period, with what they cost.</p></div></div>
          <Bars rows={w.bySender.map(s => ({ label: `${s.sender} · ${rupees(s.cost)}`, n: s.messages }))} empty="Nothing sent in this period." />
          <div className="wf-cost-facts">
            <div><span>Automatic messages per bot enquiry</span><b>{w.automation.perEnquiry ?? '—'}</b></div>
            <div><span>Chats messaged</span><b>{num(w.conversations)}</b></div>
          </div>
        </div>

        <div className="wf-card wf-bot-card">
          <div className="wf-card-head"><span className="wf-head-ico"><i className="fa-solid fa-inbox" /></span><div><h3>Enquiries</h3><p>People who wrote to you, and what came of them.</p></div></div>
          <div className="wf-cost-facts">
            <div><span>WhatsApp enquiries (people who wrote)</span><b>{num(r.enquiries.whatsapp)}</b></div>
            <div><span>Admission bot conversations</span><b>{num(r.enquiries.botConversations)}</b></div>
            <div><span>New leads (all sources)</span><b>{num(r.enquiries.newLeads)}</b></div>
            <div><span>Handed over to a counsellor</span><b>{num(r.handover.total)}</b></div>
            <div><span>HR enquiries (job with you)</span><b>{num(r.enquiries.hr)}</b></div>
            <div><span>Enrolled</span><b>{num(r.conversions.enrolled)}{r.conversions.costPerEnrolment != null ? ` · ${rupees(r.conversions.costPerEnrolment)} each` : ''}</b></div>
          </div>
        </div>

        <div className="wf-card wf-bot-card">
          <div className="wf-card-head"><span className="wf-head-ico"><i className="fa-solid fa-file-pdf" /></span><div><h3>Welcome & brochures</h3><p>New leads that got the welcome (once per lead).</p></div></div>
          <div className="wf-cost-facts">
            <div><span>Welcomes started</span><b>{num(r.welcome.started)}</b></div>
            <div><span>Template sent</span><b>{num(r.welcome.templates)}</b></div>
            <div><span>Tapped and got the brochures</span><b>{num(r.welcome.completed)}</b></div>
            <div><span>Brochure files sent</span><b>{num(r.welcome.brochures)}</b></div>
            <div><span>Still waiting for a tap</span><b>{num(r.welcome.waiting)}</b></div>
            <div><span>Stopped (no tap in time, counsellor took over…)</span><b>{num(r.welcome.stopped)}</b></div>
          </div>
        </div>

        <div className="wf-card wf-bot-card">
          <div className="wf-card-head"><span className="wf-head-ico"><i className="fa-solid fa-phone" /></span><div><h3>Counsellor follow-ups</h3><p>Call tasks the workflows created.</p></div></div>
          <div className="wf-cost-facts">
            <div><span>Created</span><b>{num(r.followUps.total)}</b></div>
            <div><span>Done</span><b>{num(r.followUps.completed)}</b></div>
            <div><span>Still to do</span><b>{num(r.followUps.open)}</b></div>
            <div className={r.followUps.overdue ? 'warn' : ''}><span>{r.followUps.overdue ? <><i className="fa-solid fa-triangle-exclamation" /> Overdue</> : 'Overdue'}</span><b>{num(r.followUps.overdue)}</b></div>
            <div><span>Missed</span><b>{num(r.followUps.missed)}</b></div>
          </div>
        </div>

        <div className="wf-card wf-bot-card">
          <div className="wf-card-head"><span className="wf-head-ico"><i className="fa-solid fa-hand-holding-hand" /></span><div><h3>Why the bot handed over</h3><p>Chats it passed to a counsellor.</p></div></div>
          <Bars rows={r.handover.reasons.map(x => ({ label: x.reason, n: x.n }))} empty="No handovers in this period." />
        </div>

        <div className="wf-card wf-bot-card">
          <div className="wf-card-head"><span className="wf-head-ico"><i className="fa-solid fa-graduation-cap" /></span><div><h3>Course interest</h3><p>The course each bot chat was about.</p></div></div>
          <Bars rows={r.courses.bot.map(x => ({ label: x.course, n: x.n }))} empty="No bot chats about a course yet." />
          {r.courses.leads.length > 0 && <><div className="wf-small wf-muted" style={{ margin: '14px 0 6px' }}>New leads by course interest (all sources)</div><Bars rows={r.courses.leads.map(x => ({ label: x.course, n: x.n }))} empty="" /></>}
        </div>

        <div className="wf-card wf-bot-card">
          <div className="wf-card-head"><span className="wf-head-ico"><i className="fa-solid fa-server" /></span><div><h3>Infrastructure</h3><p>Kept apart from Meta’s charges.</p></div></div>
          <p style={{ margin: 0 }}>{r.infrastructure.note}</p>
        </div>
      </div>
      {err && <div className="wf-err">{err}</div>}
    </div>
  );
};

export default CostsTab;
