import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { leadReportApi } from '../../api';
import '../LeadsAnalysis/LeadsAnalysis.css';
import './CounsellorReport.css';

/**
 * Counsellor Report (2026-12-31) — Leads › Counsellor Report. Two tabs on one page:
 *   Report     every counsellor's new and old leads, called / connected / not reached, notes, lost reasons;
 *   Probables  every probable, per batch, for every counsellor.
 * No teams: everyone who owns leads is listed. Sales Teams (My day, Mark probable) is unchanged.
 * Every definition lives in server/src/services/counsellorReportService.ts.
 * State is in the URL (?tab=&preset=&from=&to=&userId=&course=&source=&kind=&owner=&loss=&batch=&chance=).
 */
type Preset = 'today' | 'yesterday' | 'week' | 'month' | '30' | 'all' | 'custom';
const PRESETS: { key: Preset; label: string }[] = [
  { key: 'today', label: 'Today' }, { key: 'yesterday', label: 'Yesterday' }, { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' }, { key: '30', label: 'Last 30 days' }, { key: 'all', label: 'All time' }, { key: 'custom', label: 'Custom' },
];
type Kind = 'new' | 'called' | 'connected' | 'notReached' | 'notCalled' | 'old' | 'lost' | 'probables' | 'waReplied' | 'dueToday' | 'overdue';
const KIND_LABEL: Record<Kind, string> = {
  new: 'New leads', called: 'Called', connected: 'Connected', notReached: 'Not reached', notCalled: 'Not called yet',
  old: 'Old leads worked', lost: 'Lost', probables: 'Probables',
  waReplied: 'WhatsApp replies', dueToday: 'Follow-ups today', overdue: 'Overdue follow-ups',
};
const KIND_HELP: Record<Kind, string> = {
  new: 'Leads that came in between the dates, with the counsellor who has them now.',
  called: 'New leads with at least one call in the dates.',
  connected: 'New leads with a connected call, or that reached Connected, in the dates.',
  notReached: 'New leads that were called but not connected.',
  notCalled: 'New leads with no call in the dates.',
  old: 'Leads that came in earlier and were worked in the dates (call, WhatsApp, note or stage change).',
  lost: 'Leads marked Lost in the dates, with the reason the counsellor gave.',
  probables: 'Leads marked probable in the dates.',
  waReplied: 'Leads who wrote to us on WhatsApp in the dates (each lead once, however many messages). Not answered yet are first.',
  dueToday: 'Right now, whatever the dates: open leads whose next follow-up is today.',
  overdue: 'Right now, whatever the dates: open leads whose follow-up date has passed.',
};
const CHANCE: Record<string, string> = { high: 'High', medium: 'Medium', low: 'Low' };
const SOURCE_LABEL: Record<string, string> = {
  meta_form: 'Meta', meta_ads: 'Meta Ads', google_ads: 'Google Ads', chatgpt_ads: 'ChatGPT Ads', website: 'Website', whatsapp: 'WhatsApp',
  walkin: 'Walk-in', apply_page: 'Apply page', referral: 'Referral', google_sheet: 'Google Sheet', other: 'Other',
};
const sourceLabel = (s: string) => SOURCE_LABEL[s] || s.replace(/_/g, ' ');
const DAY = 86_400_000;
const istIso = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const shift = (iso: string, days: number) => istIso(new Date(new Date(`${iso}T12:00:00+05:30`).getTime() + days * DAY));
const fmtDate = (iso: string) => new Date(`${iso}T12:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const num = (n?: number | null) => (n === null || n === undefined ? '—' : n.toLocaleString('en-IN'));
const when = (d?: string | null) => {
  if (!d) return '';
  const x = new Date(d);
  const time = x.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const today = istIso(new Date());
  const day = istIso(x);
  if (day === today) return `Today, ${time}`;
  if (day === shift(today, -1)) return `Yesterday, ${time}`;
  return `${x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) })}, ${time}`;
};
const dayOnly = (d?: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const outcome = (o?: string | null) => (o ? o.replace(/_/g, ' ') : 'no outcome');

/** From/to for a preset (IST calendar days); null for all time. */
function rangeOf(p: Preset, custom: { from: string; to: string }): { from: string; to: string } | null {
  const today = istIso(new Date());
  switch (p) {
    case 'today': return { from: today, to: today };
    case 'yesterday': { const y = shift(today, -1); return { from: y, to: y }; }
    case 'week': { const dow = (new Date(`${today}T12:00:00+05:30`).getUTCDay() + 6) % 7; return { from: shift(today, -dow), to: today }; } // Monday
    case 'month': return { from: `${today.slice(0, 7)}-01`, to: today };
    case '30': return { from: shift(today, -29), to: today };
    case 'all': return null;
    default: return { from: custom.from || today, to: custom.to || today };
  }
}

export default function CounsellorReportPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'probables' ? 'probables' : 'report';
  const preset = (PRESETS.some((p) => p.key === params.get('preset')) ? params.get('preset') : 'today') as Preset;
  const range = useMemo(() => rangeOf(preset, { from: params.get('from') || '', to: params.get('to') || '' }), [preset, params]);
  const userId = params.get('userId') || '';
  const course = params.get('course') || '';
  const source = params.get('source') || '';
  const kind = (tab === 'probables' ? 'probables' : (params.get('kind') as Kind) || 'new') as Kind;
  const owner = params.get('owner') || '';
  const loss = params.get('loss') || '';
  const batch = params.get('batch') || '';
  const chance = params.get('chance') || '';
  const page = Number(params.get('page')) || 1;

  const [report, setReport] = useState<any>(null);
  const [list, setList] = useState<any>(null);
  const [error, setError] = useState('');
  const [loadingList, setLoadingList] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [custom, setCustom] = useState({ from: params.get('from') || '', to: params.get('to') || '' });

  const update = useCallback((patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => { if (v === null || v === '') next.delete(k); else next.set(k, v); });
    if (!('page' in patch)) next.delete('page');
    setParams(next);
  }, [params, setParams]);

  const base = useMemo(() => ({ from: range?.from, to: range?.to, userId: userId || undefined, course: course || undefined, source: source || undefined }), [range, userId, course, source]);

  useEffect(() => {
    let live = true;
    setError('');
    leadReportApi.counsellors(base)
      .then((r: any) => { if (live) setReport(r.data); })
      .catch((e: any) => { if (live) setError(e.message || 'Could not load the report'); });
    return () => { live = false; };
  }, [base]);

  useEffect(() => {
    let live = true;
    setLoadingList(true);
    leadReportApi.counsellorLeads({ ...base, kind, ownerId: owner || undefined, lossGroup: loss || undefined, batchId: batch || undefined, chance: chance || undefined, page: String(page) })
      .then((r: any) => { if (live) setList(r.data); })
      .catch((e: any) => { if (live) setError(e.message || 'Could not load the leads'); })
      .finally(() => { if (live) setLoadingList(false); });
    return () => { live = false; };
  }, [base, kind, owner, loss, batch, chance, page]);

  const pickPreset = (p: Preset) => {
    if (p === 'custom') {
      const r = range || { from: shift(istIso(new Date()), -6), to: istIso(new Date()) };
      setCustom(r); update({ preset: 'custom', from: r.from, to: r.to });
    } else update({ preset: p === 'today' ? null : p, from: null, to: null });
  };
  const customError = custom.from && custom.to && custom.from > custom.to ? 'From must be before To' : '';
  const showList = (k: Kind, ownerId = '', lossGroup = '') => {
    update({ kind: k === 'new' ? null : k, owner: ownerId || null, loss: lossGroup || null });
    setTimeout(() => document.getElementById('cr-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const download = async () => {
    setDownloading(true);
    try {
      const blob = await leadReportApi.counsellorsXlsx({ ...base, ownerId: owner || undefined });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `Counsellor report - ${range ? `${range.from} to ${range.to}` : 'all time'}.xlsx`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e: any) { setError(e.message); } finally { setDownloading(false); }
  };

  const rangeLabel = !range ? 'All time' : range.from === range.to ? fmtDate(range.from) : `${fmtDate(range.from)} – ${fmtDate(range.to)}`;
  const t = report?.totals;
  const ownerName = owner ? (report?.options?.counsellors || []).find((c: any) => c.userId === owner)?.name || 'one counsellor' : '';
  const lossName = loss ? (report?.lostReasons || []).find((g: any) => g.key === loss)?.label || loss : '';
  const batchName = batch ? (report?.batches || []).find((b: any) => b.batchId === batch)?.name || 'one batch' : '';

  const filters = (
    <div className="la-card la-dates cr-filters">
      <div className="la-chips" role="group" aria-label="Dates">
        {PRESETS.map((p) => (
          <button key={p.key} type="button" className={`la-chip ${preset === p.key ? 'on' : ''}`} onClick={() => pickPreset(p.key)} aria-pressed={preset === p.key}>{p.label}</button>
        ))}
      </div>
      <div className="la-date-row">
        {preset === 'custom' ? (
          <div className="la-custom">
            <label>From<input type="date" value={custom.from} max={custom.to || undefined} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} /></label>
            <label>To<input type="date" value={custom.to} min={custom.from || undefined} max={istIso(new Date())} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} /></label>
            <button type="button" className="la-btn pri" onClick={() => update({ preset: 'custom', from: custom.from, to: custom.to })} disabled={!!customError || !custom.from || !custom.to}>Apply</button>
            {customError && <span className="la-err-inline">{customError}</span>}
          </div>
        ) : <span className="la-range"><i className="bi bi-calendar3" aria-hidden="true" /> {rangeLabel}</span>}
      </div>
      <div className="cr-selects">
        <select value={userId} onChange={(e) => update({ userId: e.target.value, owner: null })} aria-label="Counsellor">
          <option value="">Counsellor: All</option>
          {(report?.options?.counsellors || []).map((c: any) => <option key={c.userId} value={c.userId}>{c.name}</option>)}
        </select>
        <select value={course} onChange={(e) => update({ course: e.target.value })} aria-label="Course">
          <option value="">Course: All</option>
          {(report?.options?.courses || []).map((c: string) => <option key={c} value={c}>{c}</option>)}
          {course && !(report?.options?.courses || []).includes(course) && <option value={course}>{course}</option>}
        </select>
        <select value={source} onChange={(e) => update({ source: e.target.value })} aria-label="Source">
          <option value="">Source: All</option>
          {(report?.options?.sources || []).map((s: string) => <option key={s} value={s}>{sourceLabel(s)}</option>)}
        </select>
        {(userId || course || source) && <button type="button" className="la-link" onClick={() => update({ userId: null, course: null, source: null, owner: null })}>Clear filters</button>}
      </div>
    </div>
  );

  const pager = list && list.pages > 1 && (
    <div className="cr-pager">
      <button type="button" className="la-btn" disabled={list.page <= 1} onClick={() => update({ page: String(list.page - 1) })}>Previous</button>
      <span>Page {list.page} of {list.pages}</span>
      <button type="button" className="la-btn" disabled={list.page >= list.pages} onClick={() => update({ page: String(list.page + 1) })}>Next</button>
    </div>
  );

  const Tile: React.FC<{ k: Kind; v?: number; sub?: string; tone?: string }> = ({ k, v, sub, tone }) => (
    <button type="button" className={`la-kpi cr-kpi ${tone || ''} ${kind === k && !owner && !loss ? 'on' : ''}`} onClick={() => (k === 'probables' ? update({ tab: 'probables', kind: null, owner: null, loss: null }) : showList(k))}>
      <div className="la-kpi-l">{KIND_LABEL[k]}</div>
      <div className="la-kpi-v">{t ? num(v) : '…'}</div>
      {sub && <div className="la-kpi-s">{sub}</div>}
    </button>
  );
  const Cell: React.FC<{ k: Kind; v: number; ownerId: string; tone?: string }> = ({ k, v, ownerId, tone }) => (
    <td className={`n ${tone || ''}`}>
      {v ? <button type="button" className={`cr-num ${kind === k && owner === ownerId ? 'on' : ''}`} onClick={() => (k === 'probables' ? update({ tab: 'probables', owner: ownerId, kind: null, loss: null }) : showList(k, ownerId))}>{num(v)}</button>
        : <span className="la-muted">0</span>}
    </td>
  );

  return (
    <div className="la-page cr-page">
      <div className="la-head">
        <div>
          <p className="la-eyebrow">Leads › Counsellor Report</p>
          <h1>Counsellor Report</h1>
          <p className="la-sub">Every counsellor's leads, calls, notes and lost reasons, and every probable, on one page. Leads count for the counsellor who has them now.</p>
        </div>
        <div className="la-actions">
          <button type="button" className="la-btn" onClick={download} disabled={downloading || !report}><i className="bi bi-download" aria-hidden="true" /> {downloading ? 'Preparing…' : 'Excel'}</button>
        </div>
      </div>

      <div className="cr-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'report'} className={tab === 'report' ? 'on' : ''} onClick={() => update({ tab: null, kind: null, owner: null, loss: null, batch: null, chance: null })}>
          <i className="bi bi-people" aria-hidden="true" /> Report
        </button>
        <button type="button" role="tab" aria-selected={tab === 'probables'} className={tab === 'probables' ? 'on' : ''} onClick={() => update({ tab: 'probables', kind: null, owner: null, loss: null })}>
          <i className="bi bi-bullseye" aria-hidden="true" /> Probables{t ? <span className="cr-tab-n">{num(t.probables)}</span> : null}
        </button>
      </div>

      {filters}
      {error && <div className="la-error">{error}</div>}
      {report?.truncated && <div className="la-error">Only the newest 30,000 leads are counted. Pick fewer days.</div>}

      {tab === 'report' ? (
        <>
          <div className="la-kpis cr-kpis">
            <Tile k="new" v={t?.new} sub={t?.old ? `+ ${num(t.old)} old worked` : undefined} />
            <Tile k="called" v={t?.called} />
            <Tile k="connected" v={t?.connected} sub={t?.connectedPct !== null && t?.connectedPct !== undefined ? `${t.connectedPct}% of new` : undefined} tone="good" />
            <Tile k="notReached" v={t?.notReached} />
            <Tile k="notCalled" v={t?.notCalled} tone={t?.notCalled ? 'warn' : ''} />
            <Tile k="old" v={t?.old} />
            <Tile k="waReplied" v={t?.waReplied} sub={t?.waReplied ? (t.waUnanswered ? `${num(t.waUnanswered)} not answered yet` : 'all answered') : undefined} tone={t?.waUnanswered ? 'warn' : ''} />
            <Tile k="dueToday" v={t?.dueToday} sub="right now" />
            <Tile k="overdue" v={t?.overdue} sub="right now" tone={t?.overdue ? 'bad' : ''} />
            <Tile k="lost" v={t?.lost} tone="bad" />
            <Tile k="probables" v={t?.probables} sub={t?.probables ? `${num(t.probablesHigh)} high · ${num(t.joined)} joined` : undefined} />
          </div>

          <div className="cr-row">
            <div className="la-card cr-people">
              <div className="la-card-head"><h2>By counsellor</h2><span className="la-muted">Click a number to see those leads</span></div>
              {!report ? <div className="la-skeleton cr-skel" /> : (
                <div className="la-table-wrap">
                  <table className="la-table cr-table">
                    <thead><tr>
                      <th>Counsellor</th><th className="n">New</th><th className="n">Called</th><th className="n">Connected</th><th className="n">Not reached</th>
                      <th className="n">Not called</th><th className="n">Old worked</th>
                      <th className="n" title="Leads who wrote on WhatsApp in the dates">WA replies</th>
                      <th className="n" title="Follow-ups due today, right now">Due today</th><th className="n" title="Follow-ups overdue, right now">Overdue</th>
                      <th className="n">Lost</th><th className="n">Probables</th><th className="n">Joined</th>
                    </tr></thead>
                    <tbody>
                      {report.counsellors.length === 0 && <tr><td colSpan={13} className="la-empty">No leads in these dates</td></tr>}
                      {report.counsellors.map((c: any) => (
                        <tr key={c.userId} className={owner === c.userId ? 'cr-sel' : ''}>
                          <td className="la-strong">{c.name}</td>
                          <Cell k="new" v={c.new} ownerId={c.userId} />
                          <Cell k="called" v={c.called} ownerId={c.userId} />
                          <td className="n">{c.connected ? <button type="button" className={`cr-num good ${kind === 'connected' && owner === c.userId ? 'on' : ''}`} onClick={() => showList('connected', c.userId)}>{num(c.connected)}</button> : <span className="la-muted">0</span>}
                            {c.connectedPct !== null && <span className="la-small"> {c.connectedPct}%</span>}</td>
                          <Cell k="notReached" v={c.notReached} ownerId={c.userId} />
                          <Cell k="notCalled" v={c.notCalled} ownerId={c.userId} tone={c.notCalled ? 'cr-warn' : ''} />
                          <Cell k="old" v={c.old} ownerId={c.userId} />
                          <td className="n">{c.waReplied ? <button type="button" className={`cr-num ${kind === 'waReplied' && owner === c.userId ? 'on' : ''}`} onClick={() => showList('waReplied', c.userId)}>{num(c.waReplied)}</button> : <span className="la-muted">0</span>}
                            {c.waUnanswered > 0 && <span className="la-small cr-warn-text" title="Not answered yet"> {c.waUnanswered} open</span>}</td>
                          <Cell k="dueToday" v={c.dueToday} ownerId={c.userId} />
                          <Cell k="overdue" v={c.overdue} ownerId={c.userId} tone={c.overdue ? 'cr-bad' : ''} />
                          <Cell k="lost" v={c.lost} ownerId={c.userId} />
                          <Cell k="probables" v={c.probables} ownerId={c.userId} />
                          <td className={`n ${c.joined ? 'la-good' : ''}`}>{num(c.joined)}</td>
                        </tr>
                      ))}
                    </tbody>
                    {report.counsellors.length > 1 && (
                      <tfoot><tr>
                        <td>Total</td><td className="n">{num(t.new)}</td><td className="n">{num(t.called)}</td><td className="n">{num(t.connected)}</td><td className="n">{num(t.notReached)}</td>
                        <td className="n">{num(t.notCalled)}</td><td className="n">{num(t.old)}</td>
                        <td className="n">{num(t.waReplied)}</td><td className="n">{num(t.dueToday)}</td><td className="n">{num(t.overdue)}</td><td className="n">{num(t.lost)}</td><td className="n">{num(t.probables)}</td><td className="n">{num(t.joined)}</td>
                      </tr></tfoot>
                    )}
                  </table>
                </div>
              )}
            </div>

            <div className="la-card cr-lost">
              <div className="la-card-head"><h2>Why leads were lost</h2>{t && <span className="la-muted">{num(t.lost)} lost</span>}</div>
              {!report ? <div className="la-skeleton cr-skel" /> : report.lostReasons.length === 0 ? <p className="la-muted cr-none">No leads lost in these dates.</p> : (
                <div>
                  {report.lostReasons.map((g: any) => (
                    <button key={g.key} type="button" className={`la-bar cr-bar ${loss === g.key ? 'on' : ''}`} onClick={() => showList('lost', owner, g.key)}>
                      <span className="la-bar-label">{g.label}</span>
                      <span className="la-track"><span className="la-fill navy" style={{ width: `${Math.max(4, (g.count / report.lostReasons[0].count) * 100)}%`, display: 'block' }} /></span>
                      <span className="la-bar-num"><b>{num(g.count)}</b></span>
                    </button>
                  ))}
                  <p className="la-note">Grouped from the reason each counsellor typed. Click one to see the leads and the exact words.</p>
                </div>
              )}
            </div>
          </div>

          <div className="la-card" id="cr-list">
            <div className="la-card-head">
              <div>
                <h2>{KIND_LABEL[kind]}{ownerName ? ` · ${ownerName}` : ''}{lossName ? ` · ${lossName}` : ''}</h2>
                <p className="la-small cr-help">{KIND_HELP[kind]}</p>
              </div>
              <div className="cr-list-meta">
                {list && <span className="la-muted">{num(list.total)} lead{list.total === 1 ? '' : 's'}</span>}
                {(owner || loss || kind !== 'new') && <button type="button" className="la-link" onClick={() => update({ kind: null, owner: null, loss: null })}>Show all new leads</button>}
              </div>
            </div>
            <LeadList rows={list?.rows} loading={loadingList} showLost={kind === 'lost'} mode={kind === 'waReplied' ? 'wa' : kind === 'dueToday' || kind === 'overdue' ? 'followup' : 'calls'} />
            {pager}
          </div>
        </>
      ) : (
        <>
          <div className="la-kpis">
            <div className="la-kpi"><div className="la-kpi-l">Probables</div><div className="la-kpi-v">{t ? num(t.probables) : '…'}</div><div className="la-kpi-s">marked {range ? 'in these dates' : 'ever'}</div></div>
            <div className="la-kpi good"><div className="la-kpi-l">High chance</div><div className="la-kpi-v">{t ? num(t.probablesHigh) : '…'}</div></div>
            <div className="la-kpi good"><div className="la-kpi-l">Joined</div><div className="la-kpi-v">{t ? num(t.joined) : '…'}</div><div className="la-kpi-s">now in an enrolled stage</div></div>
            <div className="la-kpi"><div className="la-kpi-l">Batches</div><div className="la-kpi-v">{report ? num(report.batches.length) : '…'}</div></div>
          </div>

          <div className="la-card">
            <div className="la-card-head"><h2>By batch</h2><span className="la-muted">Click a batch to see its probables</span></div>
            {!report ? <div className="la-skeleton cr-skel" /> : report.batches.length === 0 ? (
              <p className="la-muted cr-none">No probables {range ? 'marked in these dates' : 'yet'}. Counsellors mark them from Sales Teams › Leads with <b>Mark probable</b>.</p>
            ) : (
              <div className="cr-batches">
                <button type="button" className={`cr-batch all ${!batch ? 'on' : ''}`} onClick={() => update({ batch: null })}>
                  <span className="cr-batch-name">All batches</span>
                  <span className="cr-batch-n"><b>{num(t.probables)}</b> probables</span>
                </button>
                {report.batches.map((b: any) => (
                  <button key={b.batchId} type="button" className={`cr-batch ${batch === b.batchId ? 'on' : ''}`} onClick={() => update({ batch: batch === b.batchId ? null : b.batchId })}>
                    <span className="cr-batch-date"><i className="bi bi-calendar-event" aria-hidden="true" /> Starts {dayOnly(b.startDate)}</span>
                    <span className="cr-batch-name">{b.name}</span>
                    <span className="cr-batch-n"><b>{num(b.count)}</b> probable{b.count === 1 ? '' : 's'}</span>
                    <span className="cr-batch-meta">
                      {b.high > 0 && <span className="cr-pill good">{b.high} high</span>}
                      {b.joined > 0 && <span className="cr-pill navy">{b.joined} joined</span>}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="la-card" id="cr-list">
            <div className="la-card-head">
              <div>
                <h2>Probables{batchName ? ` · ${batchName}` : ''}{ownerName ? ` · ${ownerName}` : ''}</h2>
                <p className="la-small cr-help">Soonest batch first. "Joined" means the lead is now in an enrolled stage.</p>
              </div>
              <div className="cr-list-meta">
                <div className="la-chips" role="group" aria-label="Chance">
                  {['', 'high', 'medium', 'low'].map((c) => (
                    <button key={c || 'all'} type="button" className={`la-chip ${chance === c ? 'on' : ''}`} onClick={() => update({ chance: c || null })} aria-pressed={chance === c}>{c ? CHANCE[c] : 'Any chance'}</button>
                  ))}
                </div>
                {list && <span className="la-muted">{num(list.total)} lead{list.total === 1 ? '' : 's'}</span>}
                {owner && <button type="button" className="la-link" onClick={() => update({ owner: null })}>All counsellors</button>}
              </div>
            </div>
            <ProbableList rows={list?.rows} loading={loadingList} />
            {pager}
          </div>
        </>
      )}
    </div>
  );
}

/** Opens a lead in a new tab, so the report keeps its place. */
const LeadName: React.FC<{ r: any }> = ({ r }) => (
  <>
    <a className="cr-lead" href={`/leads/${r.leadId}`} target="_blank" rel="noreferrer">{r.name}</a>
    <div className="la-small">{r.phone}{r.course ? ` · ${r.course}` : ''}</div>
  </>
);
const Stage: React.FC<{ r: any }> = ({ r }) => (r.stage ? (
  <>
    <span className="cr-stage" style={{ ['--stage' as any]: r.stage.color }}>{r.stage.name}</span>
    {r.subStage && <div className="la-small">{r.subStage}</div>}
  </>
) : <span className="la-muted">—</span>);

function Notes({ notes, count }: { notes: any[]; count: number }) {
  const [open, setOpen] = useState(false);
  if (!notes?.length) return <span className="la-muted">No notes</span>;
  const shown = open ? notes : notes.slice(0, 1);
  return (
    <div className="cr-notes">
      {shown.map((n, i) => (
        <div key={i} className="cr-note">
          <p>{n.text}</p>
          <span className="la-small">{when(n.at)}{n.byName ? ` · ${n.byName}` : ''}{n.kind === 'call' ? ' · on a call' : ''}</span>
        </div>
      ))}
      {count > 1 && <button type="button" className="la-link cr-more" onClick={() => setOpen((o) => !o)}>{open ? 'Show less' : `+ ${Math.min(count, 5) - 1} more`}</button>}
    </div>
  );
}

function LeadList({ rows, loading, showLost, mode }: { rows?: any[]; loading: boolean; showLost: boolean; mode: 'calls' | 'wa' | 'followup' }) {
  if (!rows) return <div className="la-skeleton cr-skel" />;
  const cols = 6 + (showLost ? 1 : 0) + (mode !== 'calls' ? 1 : 0);
  return (
    <div className={`la-table-wrap ${loading ? 'cr-dim' : ''}`}>
      <table className="la-table cr-leads">
        <thead><tr>
          <th>Lead</th><th>Counsellor</th>{mode === 'wa' && <th>WhatsApp</th>}{mode === 'followup' && <th>Follow-up</th>}
          <th>Arrived</th><th>Stage</th><th>Calls</th>{showLost && <th>Lost reason</th>}<th>Notes</th>
        </tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={cols} className="la-empty">No leads here</td></tr>}
          {rows.map((r) => (
            <tr key={r.leadId}>
              <td data-label="Lead"><LeadName r={r} /></td>
              <td data-label="Counsellor" className="la-nowrap">{r.owner || '—'}{r.reassigned && <span className="cr-pill violet" title="Given to this counsellor after it came in">Reassigned</span>}</td>
              {mode === 'wa' && (
                <td data-label="WhatsApp" className="cr-reason">
                  {r.wa ? <>
                    <span className="cr-wa-text">“{r.wa.lastText || '…'}”</span>
                    <div className="la-small">{r.wa.messages} message{r.wa.messages === 1 ? '' : 's'} · last {when(r.wa.lastAt)}</div>
                    {r.wa.answered ? <span className="cr-pill good">Answered</span> : <span className="cr-pill amber">Not answered yet</span>}
                  </> : '—'}
                </td>
              )}
              {mode === 'followup' && (
                <td data-label="Follow-up" className="la-nowrap">{r.followUpAt ? <span className={new Date(r.followUpAt).getTime() < Date.now() ? 'la-bad' : 'la-strong'}><i className="bi bi-calendar3" aria-hidden="true" /> {when(r.followUpAt)}</span> : '—'}</td>
              )}
              <td data-label="Arrived" className="la-nowrap">{when(r.arrivedAt)}{!r.isNew && <div className="la-small">old lead</div>}</td>
              <td data-label="Stage"><Stage r={r} /></td>
              <td data-label="Calls" className="la-nowrap">
                {r.calls ? <>{r.calls} call{r.calls === 1 ? '' : 's'}{r.connected && <span className="cr-pill good">Connected</span>}
                  {r.lastCall && <div className="la-small">Last: {outcome(r.lastCall.outcome)}, {when(r.lastCall.at)}</div>}</>
                  : r.connected ? <span className="cr-pill good">Connected</span> : <span className="la-muted">Not called</span>}
              </td>
              {showLost && (
                <td data-label="Lost reason" className="cr-reason">
                  {r.lost ? <><b>{r.lost.reason || 'No reason given'}</b>{r.lost.detail && <div>{r.lost.detail}</div>}<div className="la-small">{r.lost.group}{r.lost.at ? ` · ${when(r.lost.at)}` : ''}</div></> : '—'}
                </td>
              )}
              <td data-label="Notes" className="cr-notes-cell"><Notes notes={r.notes} count={r.notesCount} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ProbableList({ rows, loading }: { rows?: any[]; loading: boolean }) {
  if (!rows) return <div className="la-skeleton cr-skel" />;
  return (
    <div className={`la-table-wrap ${loading ? 'cr-dim' : ''}`}>
      <table className="la-table cr-leads">
        <thead><tr><th>Lead</th><th>Counsellor</th><th>Batch</th><th>Chance</th><th>Stage</th><th>Note</th><th>Marked</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={7} className="la-empty">No probables here</td></tr>}
          {rows.map((r) => (
            <tr key={r.leadId}>
              <td data-label="Lead"><LeadName r={r} /></td>
              <td data-label="Counsellor" className="la-nowrap">{r.owner || '—'}</td>
              <td data-label="Batch"><span className="la-strong">{r.batchName}</span><div className="la-small">Starts {dayOnly(r.batchStart)}</div></td>
              <td data-label="Chance">{r.joined ? <span className="cr-pill navy"><i className="bi bi-patch-check-fill" aria-hidden="true" /> Joined</span> : <span className={`cr-pill ${r.chance === 'high' ? 'good' : r.chance === 'low' ? 'grey' : 'amber'}`}>{CHANCE[r.chance] || r.chance}</span>}</td>
              <td data-label="Stage"><Stage r={r} /></td>
              <td data-label="Note" className="cr-reason">{r.note || <span className="la-muted">—</span>}</td>
              <td data-label="Marked" className="la-nowrap">{when(r.markedAt)}{r.markedBy && <div className="la-small">by {r.markedBy}</div>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
