import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { leadReportApi } from '../../api';
import './LeadsAnalysis.css';

/**
 * Leads Analysis (2026-12-24) — every campaign, then one campaign's full report: how many leads,
 * how far they got, why the lost ones were lost, and who the leads are. Leads are those that came
 * in between the dates, with where they are today. Every definition lives in
 * server/src/services/leadsAnalysisService.ts. Spend only shows for people allowed to see it.
 * State is in the URL (?campaign=&preset=&from=&to=) so Back and shared links work.
 */
type Preset = 'today' | 'yesterday' | '7' | '30' | 'month' | 'last_month' | '90' | 'since' | 'custom';
const PRESETS: { key: Preset; label: string }[] = [
  { key: 'today', label: 'Today' }, { key: 'yesterday', label: 'Yesterday' }, { key: '7', label: 'Last 7 days' },
  { key: '30', label: 'Last 30 days' }, { key: 'month', label: 'This month' }, { key: 'last_month', label: 'Last month' },
  { key: '90', label: 'Last 90 days' }, { key: 'since', label: 'Since campaign started' }, { key: 'custom', label: 'Custom' },
];
const DAY = 86_400_000;
const istIso = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const shift = (iso: string, days: number) => istIso(new Date(new Date(`${iso}T12:00:00+05:30`).getTime() + days * DAY));
const fmtDate = (iso: string) => new Date(`${iso}T12:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const num = (n?: number | null) => (n === null || n === undefined ? '—' : n.toLocaleString('en-IN'));
const pc = (n?: number | null) => (n === null || n === undefined ? '—' : `${n}%`);
const inr = (n?: number | null) => (n === null || n === undefined ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`);
const SOURCE_LABEL: Record<string, string> = { meta_form: 'Meta', google_ads: 'Google Ads', chatgpt_ads: 'ChatGPT Ads', website: 'Website', whatsapp: 'WhatsApp', walkin: 'Walk-in', apply_page: 'Apply page', referral: 'Referral', google_sheet: 'Google Sheet', other: 'Other' };

/** From/to for a preset (IST calendar days). "Since campaign started" goes back at most a year. */
function rangeOf(p: Preset, custom: { from: string; to: string }, startedAt?: string | null): { from: string; to: string } {
  const today = istIso(new Date());
  switch (p) {
    case 'today': return { from: today, to: today };
    case 'yesterday': { const y = shift(today, -1); return { from: y, to: y }; }
    case '7': return { from: shift(today, -6), to: today };
    case '30': return { from: shift(today, -29), to: today };
    case '90': return { from: shift(today, -89), to: today };
    case 'month': return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'last_month': {
      const first = `${today.slice(0, 7)}-01`; const end = shift(first, -1);
      return { from: `${end.slice(0, 7)}-01`, to: end };
    }
    case 'since': {
      const yearAgo = shift(today, -365);
      const s = startedAt ? istIso(new Date(startedAt)) : yearAgo;
      return { from: s < yearAgo ? yearAgo : s, to: today };
    }
    default: return { from: custom.from || shift(today, -29), to: custom.to || today };
  }
}

/** "▲ 12% vs previous" — colour only for the measures where up is clearly good or bad. */
const Vs: React.FC<{ now: number; before?: number | null; goodWhenUp?: boolean }> = ({ now, before, goodWhenUp = true }) => {
  if (before === null || before === undefined) return null;
  if (!before) return <span className="la-vs none">{now ? 'none before' : 'same as before'}</span>;
  const ch = Math.round(((now - before) / before) * 100);
  if (ch === 0) return <span className="la-vs none">same as before</span>;
  const good = (ch > 0) === goodWhenUp;
  return <span className={`la-vs ${good ? 'good' : 'bad'}`}>{ch > 0 ? '▲' : '▼'} {Math.abs(ch)}% <span className="la-vs-sub">vs previous ({num(before)})</span></span>;
};

const Bar: React.FC<{ label: React.ReactNode; count: number; pct: number | null; max: number; tone?: 'navy' | 'teal' | 'grey' }> = ({ label, count, pct, max, tone = 'navy' }) => (
  <div className="la-bar">
    <div className="la-bar-label">{label}</div>
    <div className="la-track" aria-hidden="true"><div className={`la-fill ${tone}`} style={{ width: `${max ? Math.max(count ? 1.5 : 0, (count / max) * 100) : 0}%` }} /></div>
    <div className="la-bar-num"><b>{num(count)}</b> · {pc(pct)}</div>
  </div>
);

/** A breakdown table (education, year, location, score, ads, weeks, counsellors). */
const GroupTable: React.FC<{ rows: any[]; first: string; share?: boolean; extra?: { head: string; cell: (r: any) => React.ReactNode }[]; total?: any; lossCol?: boolean }> = ({ rows, first, share, extra = [], total, lossCol = true }) => (
  <div className="la-table-wrap">
    <table className="la-table">
      <thead><tr>
        <th>{first}</th><th className="n">Leads</th>{share && <th className="n">Share</th>}<th className="n">Connected</th><th className="n">Seat reserved</th><th className="n">Enrolled</th><th className="n">Lost</th>
        {lossCol && <th>Main lost reason</th>}{extra.map((e) => <th key={e.head} className="n">{e.head}</th>)}
      </tr></thead>
      <tbody>
        {rows.length === 0 && <tr><td colSpan={8 + extra.length} className="la-empty">No leads</td></tr>}
        {rows.map((r) => (
          <tr key={r.key}>
            <td className={r.key === 'unknown' || r.key === 'none' || r.key === 'unassigned' ? 'la-muted' : 'la-strong'}>{r.label}{r.adSet ? <div className="la-small">{r.adSet}</div> : null}</td>
            <td className="n">{num(r.leads)}</td>
            {share && <td className="n">{pc(r.share)}</td>}
            <td className="n">{num(r.connected)} <span className="la-muted">({pc(r.connectedPct)})</span></td>
            <td className={`n ${r.seatReserved ? 'la-good' : ''}`}>{num(r.seatReserved)}</td>
            <td className={`n ${r.enrolled ? 'la-good' : ''}`}>{num(r.enrolled)}</td>
            <td className={`n ${r.lostPct !== null && r.lostPct >= 50 && r.leads >= 5 ? 'la-bad' : ''}`}>{num(r.lost)} <span className="la-muted">({pc(r.lostPct)})</span></td>
            {lossCol && <td className="la-muted">{r.topLostReason || '—'}</td>}
            {extra.map((e) => <td key={e.head} className="n">{e.cell(r)}</td>)}
          </tr>
        ))}
      </tbody>
      {total && (
        <tfoot><tr>
          <td>Total</td><td className="n">{num(total.leads)}</td>{share && <td className="n">100%</td>}
          <td className="n">{num(total.connected)} ({pc(total.connectedPct)})</td><td className="n">{num(total.seatReserved)}</td><td className="n">{num(total.enrolled)}</td>
          <td className="n">{num(total.lost)} ({pc(total.lostPct)})</td>{lossCol && <td />}{extra.map((e) => <td key={e.head} className="n">{total[`__${e.head}`] ?? ''}</td>)}
        </tr></tfoot>
      )}
    </table>
  </div>
);

const LeadsAnalysis: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const campaign = params.get('campaign') || '';
  const preset = (PRESETS.some((p) => p.key === params.get('preset')) ? params.get('preset') : '30') as Preset;
  const compare = params.get('compare') !== '0';
  const [custom, setCustom] = useState({ from: params.get('from') || '', to: params.get('to') || '' });
  const [startedAt, setStartedAt] = useState<string | null>(null);
  useEffect(() => { setStartedAt(null); }, [campaign]);
  const range = useMemo(() => rangeOf(preset, { from: params.get('from') || '', to: params.get('to') || '' }, startedAt), [preset, params, startedAt]);

  const [list, setList] = useState<any>(null);
  const [report, setReport] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [showTexts, setShowTexts] = useState(false);

  const update = useCallback((patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => { if (v === null || v === '') next.delete(k); else next.set(k, v); });
    setParams(next);
  }, [params, setParams]);

  // The campaign list (also feeds the picker) for the same dates.
  useEffect(() => {
    let live = true;
    setError('');
    leadReportApi.analysisCampaigns(range.from, range.to)
      .then((r: any) => { if (live) setList(r.data); })
      .catch((e: any) => { if (live) setError(e.message || 'Could not load the campaigns'); });
    return () => { live = false; };
  }, [range.from, range.to]);

  useEffect(() => {
    if (!campaign) { setReport(null); return; }
    let live = true;
    setLoading(true); setError('');
    leadReportApi.analysisCampaign(campaign, range.from, range.to, compare && preset !== 'since')
      .then((r: any) => { if (!live) return; setReport(r.data); setStartedAt(r.data.startedAt || null); })
      .catch((e: any) => { if (live) setError(e.message || 'Could not load the report'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [campaign, range.from, range.to, compare, preset]);

  const pickPreset = (p: Preset) => {
    if (p === 'custom') { setCustom({ from: range.from, to: range.to }); update({ preset: 'custom', from: range.from, to: range.to }); }
    else update({ preset: p, from: null, to: null });
  };
  const customError = useMemo(() => {
    if (preset !== 'custom' || !custom.from || !custom.to) return '';
    if (custom.from > custom.to) return 'From must be on or before To';
    if ((new Date(custom.to).getTime() - new Date(custom.from).getTime()) / DAY > 365) return 'Pick at most one year';
    return '';
  }, [preset, custom]);
  const applyCustom = () => { if (!customError && custom.from && custom.to) update({ preset: 'custom', from: custom.from, to: custom.to }); };

  const download = async () => {
    if (!report) return;
    setDownloading(true);
    try {
      const blob = await leadReportApi.analysisCampaignXlsx(campaign, range.from, range.to);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `Leads analysis - ${report.name} - ${range.from} to ${range.to}.xlsx`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e: any) { setError(e.message); } finally { setDownloading(false); }
  };

  /** The Lead Dashboard reads its filters from this tab's saved state: put this campaign and dates there. */
  const openLeads = () => {
    if (!report || report.key === 'none') return;
    try {
      sessionStorage.setItem('leadDashboard.state.v1', JSON.stringify({
        rangeKey: 'custom', custom: { from: range.from, to: range.to }, tab: 'all', page: 1, countByV2: 'created',
        // 'enquired' = came in or re-enquired in the dates, so the leads that came back are listed too.
        filters: { stageId: '', subStageId: '', course: '', source: '', campaign: report.name, assignedTo: '', teamManager: '', gender: '', reached: '', dateField: 'enquired' },
      }));
    } catch { /* storage unavailable */ }
    navigate('/leads');
  };

  const rangeLabel = range.from === range.to ? fmtDate(range.from) : `${fmtDate(range.from)} – ${fmtDate(range.to)}`;
  const showSpend = !!(report?.showSpend ?? list?.showSpend);
  const canExport = !!(report?.canExport ?? list?.canExport);

  const dateBar = (
    <div className="la-card la-dates la-noprint">
      <div className="la-chips" role="group" aria-label="Dates">
        {PRESETS.filter((p) => p.key !== 'since' || campaign).map((p) => (
          <button key={p.key} type="button" className={`la-chip ${preset === p.key ? 'on' : ''}`} onClick={() => pickPreset(p.key)}>{p.label}</button>
        ))}
      </div>
      <div className="la-date-row">
        {preset === 'custom' ? (
          <div className="la-custom">
            <label>From<input type="date" value={custom.from} max={custom.to || undefined} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} /></label>
            <label>To<input type="date" value={custom.to} min={custom.from || undefined} max={istIso(new Date())} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} /></label>
            <button type="button" className="la-btn pri" onClick={applyCustom} disabled={!!customError || !custom.from || !custom.to}>Apply</button>
            {customError && <span className="la-err-inline">{customError}</span>}
          </div>
        ) : <span className="la-range"><i className="bi bi-calendar3" aria-hidden="true" /> {rangeLabel}</span>}
        {campaign && preset !== 'since' && (
          <label className="la-toggle"><input type="checkbox" checked={compare} onChange={(e) => update({ compare: e.target.checked ? null : '0' })} /> Compare with the previous {Math.round((new Date(range.to).getTime() - new Date(range.from).getTime()) / DAY) + 1} days</label>
        )}
      </div>
    </div>
  );

  // ── All campaigns ──
  if (!campaign) {
    const rows: any[] = list?.campaigns || [];
    return (
      <div className="la-page">
        <div className="la-head">
          <div>
            <p className="la-eyebrow">Leads › Leads Analysis</p>
            <h1>Leads Analysis</h1>
            <p className="la-sub">Every campaign: leads that came in, or came back through it, between the dates, and where they are today. Pick one for its full report.</p>
          </div>
        </div>
        {dateBar}
        {error && <div className="la-error">{error}</div>}
        <div className="la-card">
          <div className="la-card-head"><h2>All campaigns</h2>{list && <span className="la-muted">{num(list.total?.leads)} leads · {rows.length} campaign{rows.length === 1 ? '' : 's'}</span>}</div>
          {!list ? <div className="la-skeleton" /> : (
            <div className="la-table-wrap">
              <table className="la-table la-click">
                <thead><tr>
                  <th>Campaign</th><th className="n">Leads</th><th className="n">Connected</th><th className="n">Lost</th><th className="n">Seat reserved</th><th className="n">Enrolled</th><th className="n">Still open</th><th className="n" title="Share of leads who answered the education question with a degree or diploma">Graduates</th>
                  {showSpend && <><th className="n">Spend</th><th className="n">Cost / lead</th><th className="n">Cost / admission</th></>}
                </tr></thead>
                <tbody>
                  {rows.length === 0 && <tr><td colSpan={showSpend ? 11 : 8} className="la-empty">No leads came in between these dates</td></tr>}
                  {rows.map((r) => (
                    <tr key={r.key} tabIndex={0} onClick={() => update({ campaign: r.key })} onKeyDown={(e) => { if (e.key === 'Enter') update({ campaign: r.key }); }}>
                      <td className={r.key === 'none' ? 'la-muted' : 'la-strong'}>{r.name}<div className="la-small">{r.sources.map((s: string) => SOURCE_LABEL[s] || s).join(' · ')}</div></td>
                      <td className="n la-strong">{num(r.leads)}{r.cameBack > 0 && <div className="la-small la-nowrap" title="Already a lead, filled this campaign's form again">{num(r.newLeads)} new · {num(r.cameBack)} back</div>}</td>
                      <td className="n">{num(r.connected)} <span className="la-muted">({pc(r.connectedPct)})</span></td>
                      <td className={`n ${r.lostPct >= 50 && r.leads >= 5 ? 'la-bad' : ''}`}>{num(r.lost)} <span className="la-muted">({pc(r.lostPct)})</span></td>
                      <td className="n">{num(r.seatReserved)} <span className="la-muted">({pc(r.seatReservedPct)})</span></td>
                      <td className={`n ${r.enrolled ? 'la-good' : ''}`}>{num(r.enrolled)} <span className="la-muted">({pc(r.enrolledPct)})</span></td>
                      <td className="n">{num(r.open)}</td>
                      <td className="n">{r.educationKnown ? pc(r.fitPct) : <span className="la-muted">not asked</span>}</td>
                      {showSpend && <><td className="n">{inr(r.spend)}</td><td className="n">{inr(r.costPerLead)}</td><td className="n">{inr(r.costPerAdmission)}</td></>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {list?.truncated && <p className="la-note">Only the first 50,000 leads are counted. Pick fewer days.</p>}
        </div>
      </div>
    );
  }

  // ── One campaign ──
  const t = report?.totals; const prev = report?.previous;
  const unreach = (report?.lossReasons || []).filter((r: any) => r.unreachable);
  const unreachTotal = unreach.reduce((s: number, r: any) => s + r.count, 0);
  const others = (report?.lossReasons || []).filter((r: any) => !r.unreachable);
  const lossMax = Math.max(unreachTotal, ...others.map((r: any) => r.count), 1);
  const UNREACH_SHORT: Record<string, string> = { unreachable_wrong: 'wrong no.', unreachable_noanswer: 'no answer', unreachable_off: 'switched off' };
  const kpi = (label: string, value: number | undefined, sub: React.ReactNode, tone = '', before?: number | null, goodWhenUp = true) => (
    <div className={`la-kpi ${tone}`}>
      <div className="la-kpi-l">{label}</div>
      <div className="la-kpi-v">{num(value)}</div>
      <div className="la-kpi-s">{sub}</div>
      {prev && before !== undefined && value !== undefined && <Vs now={value} before={before} goodWhenUp={goodWhenUp} />}
    </div>
  );

  return (
    <div className="la-page">
      <div className="la-head">
        <div>
          <p className="la-eyebrow"><button type="button" className="la-link la-noprint" onClick={() => update({ campaign: null })}>Leads Analysis</button><span className="la-print-only">Leads Analysis</span> › Campaign report</p>
          <h1>{report?.name || 'Loading…'}</h1>
          {report && <p className="la-sub">{report.sources.map((s: string) => SOURCE_LABEL[s] || s).join(' · ') || '—'}{report.startedAt ? ` · started ${fmtDate(istIso(new Date(report.startedAt)))}` : ''} · leads that came in or came back {rangeLabel}</p>}
        </div>
        <div className="la-actions la-noprint">
          {canExport && <button type="button" className="la-btn" onClick={download} disabled={!report || downloading}><i className="bi bi-file-earmark-excel" aria-hidden="true" /> {downloading ? 'Preparing…' : 'Excel'}</button>}
          {canExport && <button type="button" className="la-btn" onClick={() => window.print()} disabled={!report}><i className="bi bi-file-earmark-pdf" aria-hidden="true" /> PDF</button>}
          {report && report.key !== 'none' && <button type="button" className="la-btn pri" onClick={openLeads}>Open these leads</button>}
        </div>
      </div>

      <div className="la-card la-picker la-noprint">
        <label>Campaign
          <select value={campaign} onChange={(e) => update({ campaign: e.target.value })}>
            {!(list?.campaigns || []).some((c: any) => c.key === campaign) && <option value={campaign}>{report?.name || campaign.replace(/^n:/, '')} (no leads in these dates)</option>}
            {(list?.campaigns || []).map((c: any) => <option key={c.key} value={c.key}>{c.name} — {c.leads} lead{c.leads === 1 ? '' : 's'}</option>)}
          </select>
        </label>
      </div>
      {dateBar}
      {error && <div className="la-error">{error}</div>}

      {!report || loading ? <div className="la-skeleton" /> : (
        <>
          <div className="la-kpis">
            {kpi('Leads', t.leads, t.cameBack ? `${num(t.newLeads)} new · ${num(t.cameBack)} came back` : 'all new', '', prev?.leads)}
            {kpi('Contacted', t.contacted, `${pc(t.contactedPct)} of ${num(t.leads)}`)}
            {kpi('Connected', t.connected, `${pc(t.connectedPct)} of ${num(t.leads)}`, '', prev?.connected)}
            {kpi('Qualified', t.qualified, `${pc(t.qualifiedPct)} of ${num(t.leads)}`)}
            {kpi('Demo attended', t.demoAttended, `${pc(t.demoAttendedPct)} · ${num(t.demoBooked)} booked`)}
            {kpi('Seat reserved', t.seatReserved, `${pc(t.seatReservedPct)} of ${num(t.leads)}`, 'good', prev?.seatReserved)}
            {kpi('Enrolled', t.enrolled, `${pc(t.enrolledPct)} of ${num(t.leads)}`, 'good', prev?.enrolled)}
            {kpi('Lost', t.lost, `${pc(t.lostPct)} of ${num(t.leads)}`, 'bad', prev?.lost, false)}
            {kpi('Still open', t.open, `${pc(t.openPct)} · being worked`)}
          </div>

          {showSpend && report.cost && (
            <div className="la-kpis la-cost">
              <div className="la-kpi dark"><div className="la-kpi-l">Ad spend</div><div className="la-kpi-v">{report.cost.spend === null ? 'Not synced' : inr(report.cost.spend)}</div><div className="la-kpi-s">from Meta, same dates</div></div>
              <div className="la-kpi dark"><div className="la-kpi-l">Cost per lead</div><div className="la-kpi-v">{inr(report.cost.costPerLead)}</div><div className="la-kpi-s">spend ÷ {num(t.leads)}</div></div>
              <div className="la-kpi dark"><div className="la-kpi-l">Cost per connected</div><div className="la-kpi-v">{inr(report.cost.costPerConnected)}</div><div className="la-kpi-s">÷ {num(t.connected)}</div></div>
              <div className="la-kpi dark"><div className="la-kpi-l">Cost per seat reserved</div><div className="la-kpi-v">{inr(report.cost.costPerSeat)}</div><div className="la-kpi-s">÷ {num(t.seatReserved)}</div></div>
              <div className="la-kpi dark"><div className="la-kpi-l">Cost per admission</div><div className="la-kpi-v">{inr(report.cost.costPerAdmission)}</div><div className="la-kpi-s">÷ {num(t.enrolled)}</div></div>
            </div>
          )}

          <div className="la-row">
            <div className="la-card">
              <h2>Funnel</h2>
              <p className="la-sub">Number and % of the {num(t.leads)} leads that reached each step.</p>
              {report.funnel.map((f: any, i: number) => <Bar key={f.key} label={f.label} count={f.count} pct={f.pct} max={t.leads} tone={i < 3 ? 'navy' : 'teal'} />)}
              {t.medianFirstCallMin !== null && <p className="la-note">Half the leads got their first call within <b>{t.medianFirstCallMin < 120 ? `${t.medianFirstCallMin} min` : `${Math.round(t.medianFirstCallMin / 60)} h`}</b> of coming in{t.cameBack ? ' (new leads only)' : ''}.</p>}
            </div>
            <div className="la-card">
              <h2>Why leads were lost</h2>
              <p className="la-sub">{num(report.lostTotal)} lost lead{report.lostTotal === 1 ? '' : 's'}, one main reason each. Grey = never reached.</p>
              {report.lostTotal === 0 ? <p className="la-empty">No lost leads in these dates</p> : (
                <>
                  {unreachTotal > 0 && (
                    <Bar label={<span><b>Unreachable</b><span className="la-small la-block">{unreach.map((u: any) => `${UNREACH_SHORT[u.key]} ${u.count}`).join(' · ')}</span></span>}
                      count={unreachTotal} pct={Math.round((unreachTotal / report.lostTotal) * 1000) / 10} max={lossMax} tone="grey" />
                  )}
                  {others.map((r: any) => <Bar key={r.key} label={r.label} count={r.count} pct={r.pct} max={lossMax} />)}
                  <button type="button" className="la-link la-noprint" onClick={() => setShowTexts((v) => !v)}>{showTexts ? 'Hide' : 'Show'} what counsellors wrote and where it was put</button>
                  {showTexts && (
                    <div className="la-table-wrap"><table className="la-table la-compact">
                      <thead><tr><th>What was written</th><th>Put under</th><th className="n">Leads</th></tr></thead>
                      <tbody>{report.reasonTexts.map((r: any) => <tr key={`${r.text}|${r.group}`}><td>{r.text}</td><td className="la-muted">{r.group}</td><td className="n">{r.count}</td></tr>)}</tbody>
                    </table></div>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="la-card">
            <h2>Lead quality: who these leads are</h2>
            <p className="la-sub">From the lead form's education answer. Each row: how many came and how far they got.</p>
            <GroupTable rows={report.education} first="Education" share total={{ ...t }} />
            {t.leads < 30 && <p className="la-note">Small numbers: treat these as a hint, not a conclusion.</p>}
          </div>

          <div className="la-row">
            <div className="la-card"><h2>By pass-out year</h2><GroupTable rows={report.passoutYear} first="Pass-out year" share lossCol={false} /></div>
            <div className="la-card"><h2>By lead score</h2><GroupTable rows={report.priority} first="Score" lossCol={false} /></div>
          </div>

          <div className="la-card"><h2>By location</h2><p className="la-sub">From the lead form's city / location answer. Top 8 places; the rest are grouped.</p><GroupTable rows={report.location} first="Location" /></div>

          <div className="la-card">
            <h2>Ads in this campaign</h2>
            <p className="la-sub">The same numbers, one row per ad, to see which ad brings the better leads.</p>
            <GroupTable rows={report.ads} first="Ad" extra={showSpend ? [
              { head: 'Spend', cell: (r) => inr(r.spend) },
              { head: 'Cost / lead', cell: (r) => inr(r.costPerLead) },
              { head: 'Cost / admission', cell: (r) => inr(r.costPerAdmission) },
            ] : []} />
          </div>

          <div className="la-row">
            <div className="la-card"><h2>{report.trend.unit === 'day' ? 'Day by day' : 'Week by week'}</h2><GroupTable rows={report.trend.rows} first={report.trend.unit === 'day' ? 'Day' : 'Week'} lossCol={false} /></div>
            <div className="la-card"><h2>Counsellors on this campaign</h2><p className="la-sub">Whoever owns the lead now. First call = half their leads were called within this time.</p>
              <GroupTable rows={report.counsellors} first="Counsellor" lossCol={false} extra={[{ head: 'First call', cell: (r) => (r.medianFirstCallMin === null ? '—' : r.medianFirstCallMin < 120 ? `${r.medianFirstCallMin} min` : `${Math.round(r.medianFirstCallMin / 60)} h`) }]} />
            </div>
          </div>

          <p className="la-note">Counted: leads that came in between the dates, and leads that were already in the CRM and filled this campaign's form again then ("came back"), with where they are today. A step counts once the lead reached it, even if it moved on. Lost = in a Lost stage now.{report.truncated ? ' Only the first 50,000 leads are counted.' : ''}</p>
        </>
      )}
    </div>
  );
};

export default LeadsAnalysis;
