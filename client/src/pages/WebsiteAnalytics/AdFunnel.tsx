import React, { useState } from 'react';
import { websiteAnalyticsApi } from '../../api';
import { num, cap, useApi } from './shared';

/**
 * Website & Advertising Funnel (OpenAI Ads PR C): website visitors → course engagement → form starts
 * → successful submissions → CRM leads → qualified → admissions, by course and by channel.
 * Server: services/websiteTracking/adFunnel.ts (definitions of every number are there).
 */
interface Stage { key: string; label: string; unit: 'visitors' | 'leads'; count: number; fromPrevious: number; dropOff: number }
interface Row { key: string; label?: string; name?: string; sessions?: number; visitors: number; formStarts: number; leads: number; qualified: number; admissions: number; revenue: number; conversionRate: number; dropOffRate?: number }
interface FunnelData {
  range: { from: string; to: string; clipped: boolean };
  truncated: boolean;
  kpis: Record<string, number>;
  stages: Stage[];
  courses: Row[];
  channels: Row[];
  channelOptions: { key: string; label: string }[];
  courseOptions: { key: string; name: string }[];
  notes: string[];
}

const rupees = (n: number) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;
const Tile: React.FC<{ label: string; value: string; note?: string }> = ({ label, value, note }) => (
  <div className="wa-tile"><span className="wa-tile-label">{label}</span><strong>{value}</strong>{note && <span className="wa-tile-note">{note}</span>}</div>
);

const AdFunnel: React.FC<{ from: string; to: string }> = ({ from, to }) => {
  const [f, setF] = useState({ course: '', channel: '', campaign: '', landing: '', device: '' });
  const [asTable, setAsTable] = useState(false);
  const { data, error, loading } = useApi<FunnelData>(() => websiteAnalyticsApi.adFunnel({ from, to, ...f }), [from, to, f.course, f.channel, f.campaign, f.landing, f.device]);
  const k = data?.kpis || {};
  const top = Math.max(1, ...(data?.stages || []).map((s) => s.count));
  const any = !!(f.course || f.channel || f.campaign || f.landing || f.device);

  return (
    <div>
      <div className="wa-filters">
        <select className="wa-select" value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })} aria-label="Channel">
          <option value="">All channels</option>
          {(data?.channelOptions || []).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        <select className="wa-select" value={f.course} onChange={(e) => setF({ ...f, course: e.target.value })} aria-label="Course">
          <option value="">All courses</option>
          {(data?.courseOptions || []).map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
        </select>
        <select className="wa-select" value={f.device} onChange={(e) => setF({ ...f, device: e.target.value })} aria-label="Device">
          <option value="">All devices</option>
          {['mobile', 'desktop', 'tablet'].map((d) => <option key={d} value={d}>{cap(d)}</option>)}
        </select>
        <input className="wa-select" placeholder="Campaign (utm_campaign)" value={f.campaign} onChange={(e) => setF({ ...f, campaign: e.target.value })} aria-label="Campaign" />
        <input className="wa-select" placeholder="Landing page, e.g. /courses/java" value={f.landing} onChange={(e) => setF({ ...f, landing: e.target.value })} aria-label="Landing page" />
        {any && <button className="wa-link" onClick={() => setF({ course: '', channel: '', campaign: '', landing: '', device: '' })}>Clear filters</button>}
      </div>

      {error && <p className="wa-error">{error}</p>}
      {loading && !data && <p className="wa-loading">Loading…</p>}
      {data && (
        <>
          {data.range.clipped && <p className="wa-note">Ranges are at most 92 days; showing {data.range.from} to {data.range.to}.</p>}
          {data.truncated && <p className="wa-note">Very many sessions in this range; numbers use the first 300,000. Pick a shorter range for exact counts.</p>}

          <div className="wa-tiles">
            <Tile label="Website sessions" value={num(k.sessions)} note={`${num(k.engagedSessions)} engaged`} />
            <Tile label="Unique visitors" value={num(k.visitors)} note={`${num(k.coursePageVisitors)} engaged with a course`} />
            <Tile label="Form starts" value={num(k.formStarts)} note={`${k.abandonmentRate}% abandoned`} />
            <Tile label="OTP verification" value={`${k.otpVerificationRate}%`} note={`${num(k.otpVerified)} of ${num(k.otpRequested)} requested`} />
            <Tile label="Successful submissions" value={num(k.submissions)} note={`${num(k.technicalFailures)} technical failure${k.technicalFailures === 1 ? '' : 's'}`} />
            <Tile label="CRM leads" value={num(k.leads)} note={`${k.visitorToLeadRate}% of visitors`} />
            <Tile label="Qualified leads" value={num(k.qualified)} />
            <Tile label="Admissions" value={num(k.admissions)} note={`${k.leadToAdmissionRate}% of leads`} />
            <Tile label="Revenue" value={rupees(k.revenue)} note="fees paid by converted students" />
            <Tile label="Form checks failed" value={num(k.validationFailures)} note="sessions with a validation error" />
          </div>

          <section className="wa-card">
            <div className="wa-card-head">
              <h3>Funnel</h3>
              <button className="wa-link wa-link-inline" onClick={() => setAsTable(!asTable)}>{asTable ? 'Show as bars' : 'Show as table'}</button>
            </div>
            {asTable ? (
              <div className="wa-table-wrap"><table className="wa-table">
                <thead><tr><th>Stage</th><th>Counted in</th><th className="n">Count</th><th className="n">Of previous</th><th className="n">Dropped</th></tr></thead>
                <tbody>{data.stages.map((s) => <tr key={s.key}><td>{s.label}</td><td>{s.unit}</td><td className="n">{num(s.count)}</td><td className="n">{s.fromPrevious}%</td><td className="n">{num(s.dropOff)}</td></tr>)}</tbody>
              </table></div>
            ) : (
              <ol className="wa-funnel">
                {data.stages.map((s, i) => (
                  <li key={s.key} title={`${s.label}: ${s.count} ${s.unit}${i ? ` — ${s.fromPrevious}% of the stage before, ${s.dropOff} dropped` : ''}`}>
                    <div className="wa-funnel-row"><span>{s.label} <span className="wa-muted wa-small">({s.unit})</span></span><strong>{num(s.count)}</strong></div>
                    <div className="wa-meter"><span style={{ width: `${Math.max((s.count / top) * 100, s.count ? 1.5 : 0)}%` }} /></div>
                    <div className="wa-muted wa-small">{i === 0 ? 'start' : `${s.fromPrevious}% of the stage before · ${num(s.dropOff)} dropped off`}</div>
                  </li>
                ))}
              </ol>
            )}
            <p className="wa-muted wa-small">Website stages count unique visitors whose visit started in the range; CRM stages count leads created by a website enquiry in the range.</p>
          </section>

          <section className="wa-card">
            <div className="wa-card-head"><h3>By channel</h3></div>
            {data.channels.length ? (
              <div className="wa-table-wrap"><table className="wa-table">
                <thead><tr><th>Channel</th><th className="n">Sessions</th><th className="n">Visitors</th><th className="n">Form starts</th><th className="n">Leads</th><th className="n">Qualified</th><th className="n">Admissions</th><th className="n">Revenue</th><th className="n">Visitor → lead</th></tr></thead>
                <tbody>{data.channels.map((c) => (
                  <tr key={c.key}><td>{c.label}</td><td className="n">{num(c.sessions || 0)}</td><td className="n">{num(c.visitors)}</td><td className="n">{num(c.formStarts)}</td><td className="n">{num(c.leads)}</td><td className="n">{num(c.qualified)}</td><td className="n">{num(c.admissions)}</td><td className="n">{rupees(c.revenue)}</td><td className="n">{c.conversionRate}%</td></tr>
                ))}</tbody>
              </table></div>
            ) : <p className="wa-empty">No visits or website leads in this range.</p>}
          </section>

          <section className="wa-card">
            <div className="wa-card-head"><h3>By course</h3></div>
            {data.courses.length ? (
              <div className="wa-table-wrap"><table className="wa-table">
                <thead><tr><th>Course</th><th className="n">Visitors</th><th className="n">Form starts</th><th className="n">Leads</th><th className="n">Qualified</th><th className="n">Admissions</th><th className="n">Revenue</th><th className="n">Conversion</th><th className="n">Form drop-off</th></tr></thead>
                <tbody>{data.courses.map((c) => (
                  <tr key={c.key}><td>{c.name}</td><td className="n">{num(c.visitors)}</td><td className="n">{num(c.formStarts)}</td><td className="n">{num(c.leads)}</td><td className="n">{num(c.qualified)}</td><td className="n">{num(c.admissions)}</td><td className="n">{rupees(c.revenue)}</td><td className="n">{c.conversionRate}%</td><td className="n">{c.dropOffRate ?? 0}%</td></tr>
                ))}</tbody>
              </table></div>
            ) : <p className="wa-empty">No course activity yet. Courses appear once the website sends the course key with its events and enquiries.</p>}
          </section>

          {data.notes.map((n) => <p key={n} className="wa-muted wa-small">{n}</p>)}
        </>
      )}
    </div>
  );
};

export default AdFunnel;
