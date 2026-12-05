/**
 * Website performance (visitor tracking, phase 4): real visitors' page speed (web_vitals events,
 * one per page view) and JavaScript errors (js_error events).
 *
 * - web_perf_daily is rebuilt every hour for today and yesterday (IST): per page and device, plus
 *   the whole site ('*') — it feeds the per-day trend and site score.
 * - Range numbers (slowest pages, device / network split, overall p75) are worked out from the raw
 *   events, so they match a manual calculation exactly.
 * - p75 = the 75th percentile by nearest rank: sort the values, take the ceil(0.75 × n)-th.
 * - A page view is "good" when each of LCP, INP and CLS that was measured is within Google's "good".
 * - Alerts: a page whose LCP p75 today is over 4 s (with at least 3 page views measured), or JS
 *   errors today at least 3× yesterday's (and at least 10). One alert per day, kind and page, sent
 *   as an in-app notice and an email to everyone with view_website_performance. Test-key data
 *   never counts in reports; its alerts are kept (marked test, in-app only) so the website team can
 *   check alerts work without a staging server.
 */
import mongoose from 'mongoose';
import { WebEvent, WebPerfDaily, WebPerfAlert } from '../../models/WebTracking';
import User from '../../models/User';
import { istDay, istRange } from '../../utils/istTime';
import { rangeOf } from './reports';
import { ROLE_PERMISSIONS } from '../../middleware/roleGuard';
import { createNotifications } from '../../notifications/notificationService';
import { EmailService } from '../emailService';

export const METRICS = ['lcp', 'inp', 'cls', 'fcp', 'ttfb', 'loadMs'] as const;
type Metric = typeof METRICS[number];
/** Google's thresholds (good ≤ first, needs work ≤ second, else poor). Load time has no official one. */
export const THRESHOLDS: Record<Exclude<Metric, 'loadMs'>, [number, number]> = {
  lcp: [2500, 4000], inp: [200, 500], cls: [0.1, 0.25], fcp: [1800, 3000], ttfb: [800, 1800],
};
export const SLOW_LCP_MS = 4000;
export const ALERT_MIN_SAMPLES = 3;
export const JS_JUMP = 3;
export const JS_MIN_ERRORS = 10;

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const r2 = (n: number) => Math.round(n * 100) / 100;

export function p75(values: number[]): number | null {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  return v[Math.ceil(0.75 * v.length) - 1];
}
export function rating(metric: keyof typeof THRESHOLDS, v: number | null | undefined): 'good' | 'needs-work' | 'poor' | null {
  if (v == null) return null;
  const [g, n] = THRESHOLDS[metric];
  return v <= g ? 'good' : v <= n ? 'needs-work' : 'poor';
}
export function isGoodView(p: Record<string, any>): boolean {
  return (['lcp', 'inp', 'cls'] as const).every((m) => p[m] == null || rating(m, Number(p[m])) === 'good');
}

/** The numbers for one group of web_vitals events. */
function summarise(events: any[]): Record<string, any> {
  const out: Record<string, any> = { samples: events.length };
  for (const m of METRICS) {
    const vals = events.map((e) => e.props?.[m]).filter((x) => x != null).map(Number);
    const v = p75(vals);
    out[`${m === 'loadMs' ? 'load' : m}P75`] = v == null ? null : m === 'cls' ? r2(v) : Math.round(v);
  }
  out.goodPct = events.length ? r2((events.filter((e) => isGoodView(e.props || {})).length / events.length) * 100) : 0;
  return out;
}

/* ── Roll-up ───────────────────────────────────────────────────────────────── */
export async function rollupPerfForDay(tenantId: any, day: string): Promise<number> {
  const t = oid(tenantId);
  const { start, end } = istRange(day, day);
  const base = { tenantId: t, test: { $ne: true }, ts: { $gte: start, $lte: end } };
  const [vitals, errors] = await Promise.all([
    WebEvent.find({ ...base, type: 'web_vitals' }).select('path deviceType props').lean(),
    WebEvent.find({ ...base, type: 'js_error' }).select('path deviceType').lean(),
  ]);
  const groups = new Map<string, { path: string; device: string; v: any[]; errors: number }>();
  const add = (path: string, device: string, e: any, isError: boolean) => {
    const k = `${path}\u0000${device}`;
    const g = groups.get(k) || { path, device, v: [], errors: 0 };
    if (isError) g.errors += 1; else g.v.push(e);
    groups.set(k, g);
  };
  for (const list of [[vitals, false], [errors, true]] as [any[], boolean][]) {
    for (const e of list[0]) {
      const d = e.deviceType || 'unknown';
      for (const [p, dv] of [[e.path, d], [e.path, '*'], ['*', d], ['*', '*']]) add(p, dv, e, list[1]);
    }
  }
  const docs = [...groups.values()].map((g) => ({ tenantId: t, day, path: g.path, deviceType: g.device, ...summarise(g.v), jsErrors: g.errors, createdAt: new Date(), updatedAt: new Date() }));
  await WebPerfDaily.deleteMany({ tenantId: t, day });
  if (docs.length) await WebPerfDaily.collection.insertMany(docs, { ordered: false });
  return docs.length;
}

/* ── Alerts ────────────────────────────────────────────────────────────────── */
async function recipients(tenantId: any): Promise<{ id: string; email?: string }[]> {
  const builtIn = Object.entries(ROLE_PERMISSIONS).filter(([role, perms]) => role !== 'SUPER_ADMIN' && (perms as string[]).includes('view_website_performance')).map(([role]) => role);
  const roles = await mongoose.model('Role').find({ permissions: 'view_website_performance', $or: [{ tenantId: oid(tenantId) }, { tenantId: null }, { tenantId: { $exists: false } }] }).select('_id').lean();
  const users = await User.find({
    tenantId: oid(tenantId), isActive: { $ne: false },
    $or: [{ role: { $in: builtIn } }, { customRoleId: { $in: roles.map((r: any) => r._id) } }],
  }).select('_id email').limit(50).lean();
  return users.map((u: any) => ({ id: String(u._id), email: u.email }));
}

async function raise(tenantId: any, a: { day: string; kind: 'slow_lcp' | 'js_errors'; path: string; test: boolean; value: number; previous?: number; samples?: number; message: string }) {
  let created: any;
  try {
    created = await WebPerfAlert.create({ tenantId: oid(tenantId), ...a });
  } catch (e: any) {
    if (e?.code === 11000) return false; // already raised today
    throw e;
  }
  try {
    const to = await recipients(tenantId);
    const title = `${a.test ? '[Test] ' : ''}${a.kind === 'slow_lcp' ? 'Slow page on your website' : 'JavaScript errors jumped on your website'}`;
    await createNotifications(String(tenantId), to.map((u) => u.id), 'general', title, a.message, '/website-analytics?tab=performance');
    if (!a.test) {
      const mail = new EmailService(String(tenantId));
      const html = `<p>${a.message}</p><p>See <b>Website Analytics → Performance</b> in the LMS for the details.</p>`;
      await Promise.all(to.filter((u) => u.email).map((u) => mail.sendGenericEmail(u.email!, title, html).catch(() => false)));
    }
    await WebPerfAlert.updateOne({ _id: created._id }, { $set: { notified: to.length } });
  } catch (e: any) {
    console.error('[website-perf] alert notify failed', e?.message);
  }
  return true;
}

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** Today's alerts for one institute; real data and test-key data are checked apart. */
export async function checkPerfAlerts(tenantId: any, now = new Date()): Promise<number> {
  const t = oid(tenantId);
  const today = istDay(now); const yesterday = istDay(new Date(now.getTime() - 86_400_000));
  const todayR = istRange(today, today); const yR = istRange(yesterday, yesterday);
  let raised = 0;
  for (const test of [false, true]) {
    const testMatch = test ? true : { $ne: true };
    const vitals = await WebEvent.find({ tenantId: t, test: testMatch, type: 'web_vitals', ts: { $gte: todayR.start, $lte: todayR.end }, 'props.lcp': { $ne: null } }).select('path props.lcp').lean();
    const byPath = new Map<string, number[]>();
    for (const e of vitals as any[]) { const a = byPath.get(e.path) || []; a.push(Number(e.props.lcp)); byPath.set(e.path, a); }
    for (const [path, vals] of byPath) {
      const v = p75(vals);
      if (v != null && v > SLOW_LCP_MS && vals.length >= ALERT_MIN_SAMPLES) {
        if (await raise(tenantId, { day: today, kind: 'slow_lcp', path, test, value: v, samples: vals.length,
          message: `${path}: the main content takes ${secs(v)} to show for 3 in 4 visitors today (LCP, ${vals.length} page views). Over 4 s is "poor".` })) raised++;
      }
    }
    const [errToday, errYesterday] = await Promise.all([
      WebEvent.countDocuments({ tenantId: t, test: testMatch, type: 'js_error', ts: { $gte: todayR.start, $lte: todayR.end } }),
      WebEvent.countDocuments({ tenantId: t, test: testMatch, type: 'js_error', ts: { $gte: yR.start, $lte: yR.end } }),
    ]);
    if (errToday >= JS_MIN_ERRORS && errToday >= JS_JUMP * Math.max(1, errYesterday)) {
      if (await raise(tenantId, { day: today, kind: 'js_errors', path: '*', test, value: errToday, previous: errYesterday,
        message: `${errToday} JavaScript errors on the website today, against ${errYesterday} yesterday.` })) raised++;
    }
  }
  return raised;
}

export async function rollupRecentPerf(now = new Date()): Promise<void> {
  const days = [istDay(new Date(now.getTime() - 86_400_000)), istDay(now)];
  const since = istRange(days[0], days[0]).start;
  const tenants: any[] = await WebEvent.distinct('tenantId', { ts: { $gte: since }, type: { $in: ['web_vitals', 'js_error'] } });
  for (const t of tenants) {
    for (const d of days) await rollupPerfForDay(t, d);
    await checkPerfAlerts(t, now);
  }
}

/* ── The report ────────────────────────────────────────────────────────────── */
export async function performanceReport(tenantId: any, f: { from?: string; to?: string; device?: string; connection?: string }) {
  const r = rangeOf(f.from, f.to);
  const t = oid(tenantId);
  const match: Record<string, any> = { tenantId: t, test: { $ne: true }, ts: { $gte: r.start, $lte: r.end } };
  const device = (f.device || '').trim().slice(0, 20); const connection = (f.connection || '').trim().slice(0, 20);
  const vMatch: Record<string, any> = { ...match, type: 'web_vitals' };
  if (device) vMatch.deviceType = device;
  if (connection) vMatch['props.connection'] = connection;
  const eMatch: Record<string, any> = { ...match, type: 'js_error' };
  if (device) eMatch.deviceType = device;

  const [vitals, rows, errors, alerts] = await Promise.all([
    WebEvent.find(vMatch).select('path deviceType props').limit(200_000).lean(),
    WebPerfDaily.find({ tenantId: t, path: '*', day: { $gte: r.fromDay, $lte: r.toDay } }).sort({ day: 1 }).lean(),
    WebEvent.aggregate([
      { $match: eMatch },
      { $group: { _id: { message: '$props.message', path: '$path' }, count: { $sum: 1 }, firstSeen: { $min: '$ts' }, lastSeen: { $max: '$ts' }, source: { $last: '$props.source' }, line: { $last: '$props.line' } } },
      { $sort: { count: -1 } }, { $limit: 30 },
    ]),
    WebPerfAlert.find({ tenantId: t, createdAt: { $gte: new Date(Date.now() - 30 * 86_400_000) } }).sort({ createdAt: -1 }).limit(30).lean(),
  ]);

  const groupBy = (key: (e: any) => string) => {
    const m = new Map<string, any[]>();
    for (const e of vitals as any[]) { const k = key(e) || 'unknown'; const a = m.get(k) || []; a.push(e); m.set(k, a); }
    return m;
  };
  const overall = summarise(vitals as any[]);
  const pages = [...groupBy((e) => e.path).entries()].map(([path, ev]): Record<string, any> => ({ path, ...summarise(ev) }))
    .sort((a, b) => (b.lcpP75 ?? -1) - (a.lcpP75 ?? -1)).slice(0, 25);
  const devices = [...groupBy((e) => e.deviceType).entries()].map(([d, ev]): Record<string, any> => ({ device: d, ...summarise(ev) })).sort((a, b) => b.samples - a.samples);
  const networks = [...groupBy((e) => e.props?.connection).entries()].map(([c, ev]): Record<string, any> => ({ connection: c, ...summarise(ev) })).sort((a, b) => b.samples - a.samples);

  // Per day, from the roll-up: the site score per device and the p75 trend for the chosen device.
  const days: Record<string, any> = {};
  for (const row of rows as any[]) {
    const d = (days[row.day] = days[row.day] || { day: row.day });
    if (row.deviceType === 'mobile') d.mobileGood = row.goodPct;
    if (row.deviceType === 'desktop') d.desktopGood = row.goodPct;
    if (row.deviceType === (device || '*')) Object.assign(d, { samples: row.samples, lcpP75: row.lcpP75, inpP75: row.inpP75, clsP75: row.clsP75, fcpP75: row.fcpP75, ttfbP75: row.ttfbP75, loadP75: row.loadP75, goodPct: row.goodPct, jsErrors: row.jsErrors });
  }
  const series: any[] = [];
  for (let d = new Date(`${r.fromDay}T12:00:00+05:30`); istDay(d) <= r.toDay; d = new Date(d.getTime() + 86_400_000)) {
    const day = istDay(d); series.push(days[day] || { day });
  }

  return {
    range: { from: r.fromDay, to: r.toDay, clipped: r.clipped },
    thresholds: THRESHOLDS,
    overall,
    series,
    pages,
    devices,
    networks,
    errors: errors.map((e: any) => ({ message: e._id.message || '(no message)', path: e._id.path, count: e.count, firstSeen: e.firstSeen, lastSeen: e.lastSeen, source: e.source || '', line: e.line ?? null })),
    alerts: alerts.map((a: any) => ({ id: String(a._id), day: a.day, kind: a.kind, path: a.path, test: a.test, value: a.value, previous: a.previous, samples: a.samples, message: a.message, at: a.createdAt })),
  };
}
