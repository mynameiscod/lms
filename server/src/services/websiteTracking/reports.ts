/**
 * Website dashboard and popular clicks (visitor tracking, phase 3). Test-key data never counts.
 *
 * Dashboard numbers come from the raw sessions and events (filterable by source, device and city);
 * popular clicks come from the web_clicks_daily roll-up (rollup.ts), so they are up to 15 minutes old.
 * Days are IST days. Definitions, so a manual count can match:
 *   visitors   = distinct visitorIds with a session that started in the range
 *   enquiries  = distinct visitors with a session where the enquiry form was sent (form_submit, or the
 *                session sent with a website-lead)
 *   conversion = enquiries ÷ visitors
 */
import mongoose from 'mongoose';
import { WebSession, WebEvent, WebClickDaily } from '../../models/WebTracking';
import { istDay, istRange } from '../../utils/istTime';

export const MAX_RANGE_DAYS = 92;
const COURSE_PAGE = /(^|\/)(courses?|programs?)(\/|$)|full-stack|data-(science|analytics)|genai|fde/i;
const TZ = '+05:30';

export interface DashFilters { from?: string; to?: string; source?: string; device?: string; city?: string }

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const clean = (v: unknown, n = 120) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

/** The range, at most 92 days (the start moves forward when longer). */
export function rangeOf(from?: string, to?: string) {
  const r = istRange(from, to);
  const days = Math.round((r.end.getTime() - r.start.getTime()) / 86_400_000);
  if (days > MAX_RANGE_DAYS) {
    const fromDay = istDay(new Date(r.end.getTime() - (MAX_RANGE_DAYS - 1) * 86_400_000));
    return { ...istRange(fromDay, r.toDay), clipped: true };
  }
  return { ...r, clipped: false };
}

function sessionMatch(tenantId: any, f: DashFilters, start: Date, end: Date) {
  const m: Record<string, any> = { tenantId: oid(tenantId), test: { $ne: true }, startedAt: { $gte: start, $lte: end } };
  const source = clean(f.source); const device = clean(f.device, 20); const city = clean(f.city, 80);
  if (source) m.source = source === 'Unknown' ? { $in: [null, ''] } : source;
  if (device) m.deviceType = device === 'unknown' ? { $in: [null, ''] } : device;
  if (city) m.city = city === 'Unknown' ? { $in: [null, ''] } : city;
  return { match: m, filtered: !!(source || device || city) };
}

export async function dashboard(tenantId: any, f: DashFilters) {
  const r = rangeOf(f.from, f.to);
  const { match, filtered } = sessionMatch(tenantId, f, r.start, r.end);
  const enquired = { $cond: ['$converted', '$visitorId', '$$REMOVE'] };

  const [perDay, totalsRow, sources, cities, devices, exits] = await Promise.all([
    WebSession.aggregate([
      { $match: match },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$startedAt', timezone: TZ } }, visitors: { $addToSet: '$visitorId' }, sessions: { $sum: 1 }, pageViews: { $sum: '$pageViews' }, enq: { $addToSet: enquired } } },
      { $project: { day: '$_id', _id: 0, visitors: { $size: '$visitors' }, sessions: 1, pageViews: 1, enquiries: { $size: '$enq' } } },
      { $sort: { day: 1 } },
    ]),
    WebSession.aggregate([
      { $match: match },
      { $group: { _id: null, visitors: { $addToSet: '$visitorId' }, sessions: { $sum: 1 }, pageViews: { $sum: '$pageViews' }, enq: { $addToSet: enquired }, active: { $sum: '$activeSeconds' } } },
      { $project: { _id: 0, visitors: { $size: '$visitors' }, sessions: 1, pageViews: 1, enquiries: { $size: '$enq' }, active: 1 } },
    ]),
    WebSession.aggregate([
      { $match: match },
      { $group: { _id: { source: { $ifNull: ['$source', 'Unknown'] }, medium: { $ifNull: ['$utmMedium', ''] }, campaign: { $ifNull: ['$utmCampaign', ''] } }, visitors: { $addToSet: '$visitorId' }, sessions: { $sum: 1 }, enq: { $addToSet: enquired } } },
      { $project: { _id: 0, source: '$_id.source', medium: '$_id.medium', campaign: '$_id.campaign', visitors: { $size: '$visitors' }, sessions: 1, enquiries: { $size: '$enq' } } },
      { $sort: { visitors: -1, sessions: -1 } }, { $limit: 30 },
    ]),
    WebSession.aggregate([
      { $match: match },
      { $group: { _id: { $ifNull: ['$city', 'Unknown'] }, visitors: { $addToSet: '$visitorId' }, enq: { $addToSet: enquired } } },
      { $project: { _id: 0, city: '$_id', visitors: { $size: '$visitors' }, enquiries: { $size: '$enq' } } },
      { $sort: { visitors: -1 } }, { $limit: 15 },
    ]),
    WebSession.aggregate([
      { $match: match },
      { $group: { _id: { $ifNull: ['$deviceType', 'unknown'] }, visitors: { $addToSet: '$visitorId' }, sessions: { $sum: 1 }, enq: { $addToSet: enquired } } },
      { $project: { _id: 0, device: '$_id', visitors: { $size: '$visitors' }, sessions: 1, enquiries: { $size: '$enq' } } },
      { $sort: { visitors: -1 } },
    ]),
    WebSession.aggregate([{ $match: match }, { $group: { _id: '$exitPage', n: { $sum: 1 } } }]),
  ]);

  // Events of the same sessions: by session id when filtered, else by time (the cheaper index).
  const eventScope: Record<string, any> = { tenantId: oid(tenantId), test: { $ne: true } };
  if (filtered) eventScope.sessionId = { $in: await WebSession.distinct('sessionId', match) };
  else eventScope.ts = { $gte: r.start, $lte: r.end };

  const [pages, funnelRows] = await Promise.all([
    WebEvent.aggregate([
      { $match: { ...eventScope, type: { $in: ['page_view', 'page_leave', 'form_start'] } } },
      { $group: {
        _id: '$path',
        views: { $sum: { $cond: [{ $eq: ['$type', 'page_view'] }, 1, 0] } },
        leaves: { $sum: { $cond: [{ $eq: ['$type', 'page_leave'] }, 1, 0] } },
        active: { $sum: { $cond: [{ $eq: ['$type', 'page_leave'] }, { $ifNull: ['$props.activeSeconds', 0] }, 0] } },
        formStarts: { $addToSet: { $cond: [{ $eq: ['$type', 'form_start'] }, '$sessionId', '$$REMOVE'] } },
        title: { $last: { $cond: [{ $eq: ['$type', 'page_view'] }, '$props.title', '$$REMOVE'] } },
      } },
      { $sort: { views: -1 } }, { $limit: 25 },
    ]),
    WebEvent.aggregate([
      { $match: { ...eventScope, type: { $in: ['page_view', 'form_start'] } } },
      { $group: { _id: { s: '$sessionId', type: '$type' }, paths: { $addToSet: '$path' } } },
    ]),
  ]);

  const exitOf = new Map(exits.map((e: any) => [e._id, e.n]));
  const t = totalsRow[0] || { visitors: 0, sessions: 0, pageViews: 0, enquiries: 0, active: 0 };
  const courseSessions = new Set<string>(); const formSessions = new Set<string>();
  for (const row of funnelRows as any[]) {
    if (row._id.type === 'form_start') formSessions.add(row._id.s);
    else if (row.paths.some((p: string) => COURSE_PAGE.test(p))) courseSessions.add(row._id.s);
  }
  const sent = await WebSession.countDocuments({ ...match, converted: true });
  const steps = [
    { step: 'Landed', sessions: t.sessions },
    { step: 'Viewed a course', sessions: courseSessions.size },
    { step: 'Started the form', sessions: formSessions.size },
    { step: 'Sent the form', sessions: sent },
  ].map((s, i, a) => ({ ...s, ofLanded: pct(s.sessions, a[0].sessions), dropOff: i ? Math.max(0, Math.round((100 - pct(s.sessions, a[i - 1].sessions)) * 10) / 10) : 0 }));

  // Every day of the range, even the quiet ones, so the chart has no gaps.
  const byDay = new Map(perDay.map((d: any) => [d.day, d]));
  const series: any[] = [];
  for (let d = new Date(`${r.fromDay}T12:00:00${TZ}`); istDay(d) <= r.toDay; d = new Date(d.getTime() + 86_400_000)) {
    const day = istDay(d);
    const row: any = byDay.get(day) || { day, visitors: 0, sessions: 0, pageViews: 0, enquiries: 0 };
    series.push({ ...row, conversion: pct(row.enquiries, row.visitors) });
  }

  return {
    range: { from: r.fromDay, to: r.toDay, clipped: r.clipped },
    totals: { visitors: t.visitors, sessions: t.sessions, pageViews: t.pageViews, enquiries: t.enquiries, conversion: pct(t.enquiries, t.visitors), avgSessionSeconds: t.sessions ? Math.round(t.active / t.sessions) : 0 },
    series,
    topPages: pages.map((p: any) => ({ path: p._id, title: p.title || '', views: p.views, avgActiveSeconds: p.leaves ? Math.round(p.active / p.leaves) : 0, exits: exitOf.get(p._id) || 0, formStarts: p.formStarts.length })),
    sources: sources.map((s: any) => ({ ...s, conversion: pct(s.enquiries, s.visitors) })),
    funnel: steps,
    cities: cities.map((c: any) => ({ ...c, conversion: pct(c.enquiries, c.visitors) })),
    // Share of sessions (a visitor on both a phone and a laptop would count twice by visitors).
    devices: devices.map((d: any) => ({ ...d, share: pct(d.sessions, t.sessions), conversion: pct(d.enquiries, d.visitors) })),
    topClicksToday: (await clickRows(tenantId, istDay(), istDay())).slice(0, 5),
  };
}

/** Visitors active in the last 5 minutes and where they are now. */
export async function liveNow(tenantId: any, now = new Date()) {
  const since = new Date(now.getTime() - 5 * 60_000);
  const rows: any[] = await WebSession.find({ tenantId: oid(tenantId), test: { $ne: true }, endedAt: { $gte: since } })
    .select('visitorId exitPage source deviceType city endedAt startedAt pageViews leadId').sort({ endedAt: -1 }).limit(200).lean();
  const seen = new Set<string>(); const visitors: any[] = [];
  for (const s of rows) {
    if (seen.has(s.visitorId)) continue;
    seen.add(s.visitorId);
    visitors.push({ visitor: `…${String(s.visitorId).slice(-6)}`, page: s.exitPage || '/', source: s.source || 'Unknown', device: s.deviceType || '', city: s.city || '', lastSeenAt: s.endedAt, startedAt: s.startedAt, pageViews: s.pageViews || 0, leadId: s.leadId || null });
  }
  const pages = new Map<string, number>();
  for (const v of visitors) pages.set(v.page, (pages.get(v.page) || 0) + 1);
  return { count: visitors.length, visitors: visitors.slice(0, 50), pages: [...pages.entries()].map(([path, n]) => ({ path, visitors: n })).sort((a, b) => b.visitors - a.visitors).slice(0, 10), at: now };
}

/* ── Popular clicks (from the roll-up) ─────────────────────────────────────── */
interface ClickRow { path: string; element: string; kind: string; label: string; clicks: number; uniqueVisitors: number; leadsAfter: number; enquiryRate: number }

async function clickRows(tenantId: any, fromDay: string, toDay: string, path?: string): Promise<ClickRow[]> {
  const match: Record<string, any> = { tenantId: oid(tenantId), day: { $gte: fromDay, $lte: toDay } };
  if (path) match.path = path;
  const rows = await WebClickDaily.aggregate([
    { $match: match }, { $sort: { day: 1 } },
    { $group: { _id: { path: '$path', element: '$element' }, kind: { $first: '$kind' }, label: { $last: '$label' }, clicks: { $sum: '$clicks' }, uniqueVisitors: { $sum: '$uniqueVisitors' }, leadsAfter: { $sum: '$leadsAfter' } } },
    { $sort: { clicks: -1 } },
  ]);
  return rows.map((x: any) => ({ path: x._id.path, element: x._id.element, kind: x.kind, label: x.label, clicks: x.clicks, uniqueVisitors: x.uniqueVisitors, leadsAfter: x.leadsAfter, enquiryRate: pct(x.leadsAfter, x.clicks) }));
}

const dayShift = (day: string, n: number) => istDay(new Date(new Date(`${day}T12:00:00${TZ}`).getTime() + n * 86_400_000));

export async function popularClicks(tenantId: any, f: { from?: string; to?: string; path?: string }) {
  const r = rangeOf(f.from, f.to);
  const len = Math.round((r.end.getTime() - r.start.getTime()) / 86_400_000);
  const prevTo = dayShift(r.fromDay, -1); const prevFrom = dayShift(r.fromDay, -len);
  const [rows, prev] = await Promise.all([clickRows(tenantId, r.fromDay, r.toDay), clickRows(tenantId, prevFrom, prevTo)]);
  const prevOf = new Map(prev.map((p) => [`${p.path}\u0000${p.element}`, p.clicks]));
  const withChange = (x: ClickRow) => {
    const before = prevOf.get(`${x.path}\u0000${x.element}`) || 0;
    return { ...x, previousClicks: before, change: before ? Math.round(((x.clicks - before) / before) * 1000) / 10 : null };
  };

  // Pages with clicks, for the page picker.
  const pageTotals = new Map<string, number>();
  for (const x of rows) pageTotals.set(x.path, (pageTotals.get(x.path) || 0) + x.clicks);
  const pages = [...pageTotals.entries()].map(([path, clicks]) => ({ path, clicks })).sort((a, b) => b.clicks - a.clicks);
  const page = clean(f.path, 300) || pages[0]?.path || '';

  // Dead buttons: clicked in the 180 days before, but not once in the last 30 days.
  const today = istDay();
  const recentFrom = dayShift(today, -29);
  const [recent, older] = await Promise.all([clickRows(tenantId, recentFrom, today), clickRows(tenantId, dayShift(today, -180), dayShift(recentFrom, -1))]);
  const recentKeys = new Set(recent.map((x) => `${x.path}\u0000${x.element}`));
  const dead = older.filter((x) => !recentKeys.has(`${x.path}\u0000${x.element}`)).slice(0, 50)
    .map((x) => ({ path: x.path, element: x.element, label: x.label, kind: x.kind, clicksBefore: x.clicks }));

  return {
    range: { from: r.fromDay, to: r.toDay, clipped: r.clipped, previous: { from: prevFrom, to: prevTo } },
    totalClicks: rows.reduce((n, x) => n + x.clicks, 0),
    top: rows.slice(0, 20).map(withChange),
    pages,
    page,
    pageButtons: rows.filter((x) => x.path === page).map(withChange),
    leadingToEnquiries: rows.filter((x) => x.clicks >= 5 && x.leadsAfter > 0).sort((a, b) => b.enquiryRate - a.enquiryRate || b.leadsAfter - a.leadsAfter).slice(0, 20),
    dead,
  };
}

/** Values for the filter menus (last 92 days). */
export async function filterOptions(tenantId: any) {
  const since = new Date(Date.now() - MAX_RANGE_DAYS * 86_400_000);
  const base = { tenantId: oid(tenantId), test: { $ne: true }, startedAt: { $gte: since } };
  const [sources, cities, devices] = await Promise.all([
    WebSession.distinct('source', base), WebSession.distinct('city', base), WebSession.distinct('deviceType', base),
  ]);
  const tidy = (a: any[]) => a.filter((x) => typeof x === 'string' && x).sort((x, y) => x.localeCompare(y));
  return { sources: tidy(sources), cities: tidy(cities), devices: tidy(devices) };
}
