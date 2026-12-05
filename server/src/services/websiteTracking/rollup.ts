/**
 * The popular-clicks roll-up (spec: web_clicks_daily, filled every 15 minutes from web_events).
 *
 * Each run rebuilds whole IST days (today and yesterday, so late batches still count) from the raw
 * click events: clicks, distinct visitors, and "leads after" = visitors who sent the enquiry form
 * later in the same session. Rebuilding a day is idempotent, so two servers running it at once, or a
 * rerun, give the same rows. Test-key data never counts.
 */
import mongoose from 'mongoose';
import { WebEvent, WebClickDaily } from '../../models/WebTracking';
import { istDay, istRange } from '../../utils/istTime';

export const CLICK_TYPES = ['click', 'whatsapp_click', 'call_click', 'download'] as const;
const KIND_LABEL: Record<string, string> = { whatsapp_click: 'WhatsApp', call_click: 'Call', download: 'Download' };

/** One button's key on a page: its elementId, else its text, else the kind of click. */
export function elementOf(type: string, props: Record<string, any> = {}): { element: string; label: string } {
  const label = String(props.label || '').trim().slice(0, 80);
  const id = String(props.elementId || '').trim().slice(0, 80);
  if (type === 'download') {
    const file = String(props.file || '').split('/').pop()?.slice(0, 80) || '';
    return { element: id ? `id:${id}` : `download:${file || label || 'file'}`, label: label || (file ? `Download: ${file}` : 'Download') };
  }
  if (type !== 'click') {
    const section = String(props.section || '').trim().slice(0, 40);
    return { element: id ? `id:${id}` : `${type}${section ? `:${section}` : ''}`, label: label || `${KIND_LABEL[type]}${section ? ` (${section})` : ''}` };
  }
  if (id) return { element: `id:${id}`, label: label || id };
  return { element: label ? `text:${label.toLowerCase()}` : 'text:(no text)', label: label || '(no text)' };
}

export async function rollupClicksForDay(tenantId: any, day: string): Promise<number> {
  const t = new mongoose.Types.ObjectId(String(tenantId));
  const { start, end } = istRange(day, day);
  const base = { tenantId: t, test: { $ne: true }, ts: { $gte: start, $lte: end } };
  const [clicks, submits] = await Promise.all([
    WebEvent.find({ ...base, type: { $in: CLICK_TYPES as any } }).select('type path ts sessionId visitorId props').lean(),
    // A form sent up to the end of the next day still follows a late-evening click.
    WebEvent.find({ tenantId: t, test: { $ne: true }, type: 'form_submit', ts: { $gte: start, $lte: new Date(end.getTime() + 86_400_000) } }).select('sessionId ts').lean(),
  ]);
  const lastSubmit = new Map<string, number>();
  for (const s of submits as any[]) lastSubmit.set(s.sessionId, Math.max(lastSubmit.get(s.sessionId) || 0, new Date(s.ts).getTime()));

  const rows = new Map<string, { path: string; element: string; kind: string; label: string; labelTs: number; clicks: number; visitors: Set<string>; after: Set<string> }>();
  for (const c of clicks as any[]) {
    const { element, label } = elementOf(c.type, c.props || {});
    const key = `${c.path}\u0000${element}`;
    const ts = new Date(c.ts).getTime();
    const r = rows.get(key) || { path: c.path, element, kind: c.type, label, labelTs: 0, clicks: 0, visitors: new Set<string>(), after: new Set<string>() };
    r.clicks += 1;
    r.visitors.add(c.visitorId);
    if (ts >= r.labelTs) { r.label = label; r.labelTs = ts; } // the latest button text
    if ((lastSubmit.get(c.sessionId) || 0) > ts) r.after.add(c.visitorId);
    rows.set(key, r);
  }
  const docs = [...rows.values()].map((r) => ({
    tenantId: t, day, path: r.path, element: r.element, kind: r.kind, label: r.label,
    clicks: r.clicks, uniqueVisitors: r.visitors.size, leadsAfter: r.after.size, createdAt: new Date(), updatedAt: new Date(),
  }));
  await WebClickDaily.deleteMany({ tenantId: t, day });
  if (docs.length) await WebClickDaily.collection.insertMany(docs, { ordered: false });
  return docs.length;
}

/** Today and yesterday (IST) for every institute that has website events in that window. */
export async function rollupRecentClicks(now = new Date()): Promise<void> {
  const days = [istDay(new Date(now.getTime() - 86_400_000)), istDay(now)];
  const since = istRange(days[0], days[0]).start;
  const tenants: any[] = await WebEvent.distinct('tenantId', { ts: { $gte: since }, type: { $in: CLICK_TYPES as any } });
  for (const t of tenants) for (const d of days) await rollupClicksForDay(t, d);
}

let timer: NodeJS.Timeout | null = null;
let perfTimer: NodeJS.Timeout | null = null;
export function startWebsiteRollups(): void {
  if (timer) return;
  const run = () => rollupRecentClicks().catch((e) => console.error('[website-rollup] clicks', e?.message));
  timer = setInterval(run, 15 * 60_000);
  setTimeout(run, 60_000);
  // Performance: web_perf_daily and its alerts, every hour (loaded lazily: it pulls in email + notifications).
  const perf = () => import('./performance').then((m) => m.rollupRecentPerf()).catch((e) => console.error('[website-rollup] performance', e?.message));
  perfTimer = setInterval(perf, 60 * 60_000);
  setTimeout(perf, 90_000);
  console.log('📈 Website roll-ups scheduled: clicks every 15 minutes, performance every hour');
}
