import mongoose from 'mongoose';
import { CollegeCampaign, CollegeContact, DataCollege, CollegeImport, CampaignFilter } from '../models/CollegeData';
import WhatsAppTemplate from '../models/WhatsAppTemplate';
import WhatsAppBroadcast from '../models/WhatsAppBroadcast';
import WhatsAppMessageLog from '../models/WhatsAppMessageLog';
import { CollegeDataError, Actor, contactMatch, getConfig, addTouch } from './collegeDataService';

/**
 * College Data → WhatsApp sends. Safety first, because where these lists came from varies:
 *  - opted-out contacts never get a message, and nobody gets two within the quiet days;
 *  - a FIRST BATCH goes out, then the send waits for someone to check delivery and press Continue;
 *  - a DAILY LIMIT across all college sends; the rest carries on the next day by itself.
 * Each send also writes a normal WhatsApp broadcast row (Templates → Sent, and its delivery report),
 * and marks recipients so replies go to the inbox — no bot, no lead.
 */

const oid = (id: any) => new mongoose.Types.ObjectId(String(id));
const isId = (id: any) => mongoose.isValidObjectId(id);
const DAY = 86_400_000;
export const MAX_RECIPIENTS = 50_000;
const PER_TICK = 300;
const COST_PER_MSG = { low: 0.8, high: 0.9 }; // ₹, marketing template in India — shown as an estimate only

const istDay = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
const PURPOSES = ['update', 'wishes', 'hiring'] as const;

function cleanFilter(f: any = {}): CampaignFilter {
  const arr = (v: any) => (Array.isArray(v) ? v.map(String).filter(Boolean).slice(0, 200) : []);
  return {
    collegeIds: arr(f.collegeIds).filter(isId), passoutYears: arr(f.passoutYears).map(Number).filter((y) => y > 1900),
    branches: arr(f.branches), sources: arr(f.sources), tags: arr(f.tags), importIds: arr(f.importIds).filter(isId),
    notContactedDays: Number(f.notContactedDays) > 0 ? Math.min(3650, Math.round(Number(f.notContactedDays))) : undefined,
    neverContacted: !!f.neverContacted, search: f.search ? String(f.search).slice(0, 60) : undefined,
  };
}

/** Who a filter reaches right now: matched, minus opted out (always) and minus anyone messaged within the quiet days. */
async function eligible(tenantId: string, f: CampaignFilter) {
  const cfg = await getConfig(tenantId);
  const q: any = contactMatch(tenantId, { ...f, status: 'active' });
  const matched = await CollegeContact.countDocuments(q);
  const cutoff = new Date(Date.now() - cfg.quietDays * DAY);
  const quiet = cfg.quietDays > 0 ? { $or: [{ lastWhatsAppAt: null }, { lastWhatsAppAt: { $lt: cutoff } }] } : {};
  const qq = { ...q, $and: [...(q.$and || []), quiet] };
  return { q: qq, matched, cfg };
}

export async function describeFilter(tenantId: string, f: CampaignFilter) {
  const parts: string[] = [];
  if (f.collegeIds?.length) {
    const names = (await DataCollege.find({ _id: { $in: f.collegeIds.map(oid) }, tenantId: oid(tenantId) }).select('name').lean()).map((c: any) => c.name);
    parts.push(names.length > 3 ? `${names.slice(0, 3).join(', ')} +${names.length - 3}` : names.join(', '));
  } else parts.push('All colleges');
  if (f.passoutYears?.length) parts.push(`Passout ${f.passoutYears.join(', ')}`);
  if (f.branches?.length) parts.push(f.branches.join(', '));
  if (f.sources?.length) parts.push(`From ${f.sources.join(', ')}`);
  if (f.tags?.length) parts.push(`Tags ${f.tags.join(', ')}`);
  if (f.importIds?.length) parts.push(`${f.importIds.length} upload(s)`);
  if (f.neverContacted) parts.push('Never contacted');
  else if (f.notContactedDays) parts.push(`Not contacted in ${f.notContactedDays} days`);
  if (f.search) parts.push(`"${f.search}"`);
  return parts.join(' · ');
}

export async function preview(tenantId: string, body: any) {
  const f = cleanFilter(body.filter);
  const { q, matched, cfg } = await eligible(tenantId, f);
  const [count, optedOut, sample] = await Promise.all([
    CollegeContact.countDocuments(q),
    CollegeContact.countDocuments(contactMatch(tenantId, { ...f, status: 'opted_out' })),
    CollegeContact.find(q).select('name phone').limit(5).lean(),
  ]);
  const sentToday = await sentOn(tenantId, istDay());
  return {
    count, matched, optedOut, quietSkipped: matched - count, label: await describeFilter(tenantId, f),
    cost: { low: Math.round(count * COST_PER_MSG.low), high: Math.round(count * COST_PER_MSG.high) },
    dailyLimit: cfg.dailyLimit, sentToday, quietDays: cfg.quietDays, firstBatch: cfg.firstBatch,
    days: Math.max(1, Math.ceil(count / cfg.dailyLimit)),
    sample: sample.map((s: any) => s.name || s.phone),
  };
}

async function sentOn(tenantId: string, day: string) {
  const [r] = await CollegeCampaign.aggregate([{ $match: { tenantId: oid(tenantId), day } }, { $group: { _id: null, n: { $sum: '$daySent' } } }]);
  return r?.n || 0;
}

export async function createCampaign(tenantId: string, actor: Actor, body: any) {
  const name = String(body.name || '').trim().slice(0, 160);
  if (!name) throw new CollegeDataError('Give the send a name (for example "Java batch launch – Jan").');
  if (!isId(body.templateId)) throw new CollegeDataError('Pick a WhatsApp template.');
  const t: any = await WhatsAppTemplate.findOne({ _id: oid(body.templateId), tenantId: oid(tenantId) }).lean();
  if (!t) throw new CollegeDataError('Template not found.', 404);
  if (t.status !== 'APPROVED') throw new CollegeDataError(`That template is ${t.status} — Meta only sends approved templates.`);
  const purpose = PURPOSES.includes(body.purpose) ? body.purpose : 'update';
  const f = cleanFilter(body.filter);
  const { cfg } = await eligible(tenantId, f);
  const when = body.scheduledAt ? new Date(body.scheduledAt) : new Date();
  if (Number.isNaN(when.getTime())) throw new CollegeDataError('That date and time is not valid.');
  if (when.getTime() > Date.now() + 180 * DAY) throw new CollegeDataError('Schedule at most 6 months ahead.');
  const firstBatch = body.firstBatch === undefined || body.firstBatch === '' ? cfg.firstBatch : Math.max(0, Math.min(100000, Math.round(Number(body.firstBatch) || 0)));
  const preview0 = await preview(tenantId, { filter: f });
  if (!preview0.count) throw new CollegeDataError('Nobody to send to: everyone matching is opted out or was messaged in the last quiet days.');
  if (preview0.count > MAX_RECIPIENTS) throw new CollegeDataError(`That is ${preview0.count} people; at most ${MAX_RECIPIENTS} per send. Narrow it down (college or passout year).`);
  const c = await CollegeCampaign.create({
    tenantId: oid(tenantId), name, templateId: t._id, templateName: t.name,
    values: (Array.isArray(body.values) ? body.values : []).map((v: any) => String(v ?? '').slice(0, 1000)).slice(0, 20),
    buttonParam: body.buttonParam ? String(body.buttonParam).slice(0, 500) : undefined,
    purpose, filter: f, filterLabel: preview0.label, scheduledAt: when, firstBatch, status: 'scheduled',
    createdBy: isId(actor.id) ? oid(actor.id) : undefined, byName: actor.name,
  });
  // A send for "now" starts within the minute; kick it so the screen shows progress straight away.
  if (when.getTime() <= Date.now() + 5_000) setImmediate(() => { tick().catch(() => {}); });
  return c;
}

async function deliveryOf(broadcastIds: any[]) {
  if (!broadcastIds.length) return new Map<string, any>();
  const rows = await WhatsAppMessageLog.aggregate([
    { $match: { broadcastId: { $in: broadcastIds } } },
    { $group: { _id: { b: '$broadcastId', s: '$status' }, n: { $sum: 1 } } },
  ]);
  const m = new Map<string, any>();
  for (const r of rows) {
    const k = String(r._id.b);
    const o = m.get(k) || { accepted: 0, sent: 0, delivered: 0, read: 0, failed: 0 };
    o[r._id.s] = (o[r._id.s] || 0) + r.n;
    m.set(k, o);
  }
  return m;
}

/** Replies after a send went out, from the people it reached (history entries). */
async function repliesOf(c: any) {
  if (!c.startedAt || !c.recipients?.length) return 0;
  return CollegeContact.countDocuments({ _id: { $in: c.recipients.slice(0, c.cursor) }, touches: { $elemMatch: { kind: 'reply', at: { $gte: c.startedAt } } } });
}

export async function listCampaigns(tenantId: string) {
  const rows: any[] = await CollegeCampaign.find({ tenantId: oid(tenantId) }).select('-recipients').sort({ createdAt: -1 }).limit(100).lean();
  const del = await deliveryOf(rows.map((r) => r.broadcastId).filter(Boolean));
  return rows.map((r) => ({ ...r, delivery: r.broadcastId ? del.get(String(r.broadcastId)) || null : null }));
}

export async function getCampaign(tenantId: string, id: string) {
  if (!isId(id)) throw new CollegeDataError('Send not found.', 404);
  const c: any = await CollegeCampaign.findOne({ _id: oid(id), tenantId: oid(tenantId) }).lean();
  if (!c) throw new CollegeDataError('Send not found.', 404);
  const del = await deliveryOf(c.broadcastId ? [c.broadcastId] : []);
  const replied = await repliesOf(c);
  const { recipients, ...rest } = c;
  return { ...rest, delivery: c.broadcastId ? del.get(String(c.broadcastId)) || null : null, replied };
}

export async function campaignAction(tenantId: string, actor: Actor, id: string, action: string) {
  if (!isId(id)) throw new CollegeDataError('Send not found.', 404);
  const c = await CollegeCampaign.findOne({ _id: oid(id), tenantId: oid(tenantId) });
  if (!c) throw new CollegeDataError('Send not found.', 404);
  const st = c.status;
  if (action === 'continue') {
    if (st !== 'check') throw new CollegeDataError('Only a send waiting after its first batch can continue.', 409);
    c.firstBatchApproved = true; c.status = 'running'; c.note = `Continued by ${actor.name}`;
  } else if (action === 'pause') {
    if (!['running', 'scheduled', 'check'].includes(st)) throw new CollegeDataError('This send is not running.', 409);
    c.status = 'paused'; c.note = `Paused by ${actor.name}`;
  } else if (action === 'resume') {
    if (st !== 'paused') throw new CollegeDataError('This send is not paused.', 409);
    c.status = c.recipients.length ? 'running' : 'scheduled'; c.note = `Resumed by ${actor.name}`;
  } else if (action === 'cancel') {
    if (['done', 'cancelled', 'failed'].includes(st)) throw new CollegeDataError('This send has already finished.', 409);
    c.status = 'cancelled'; c.finishedAt = new Date(); c.note = `Cancelled by ${actor.name}`;
    if (c.broadcastId) await WhatsAppBroadcast.updateOne({ _id: c.broadcastId }, { $set: { status: 'done', finishedAt: new Date() } });
  } else throw new CollegeDataError('Unknown action.');
  await c.save();
  if (c.status === 'running') setImmediate(() => { tick().catch(() => {}); });
  return getCampaign(tenantId, id);
}

/* ═════════════════════════ The sender ═════════════════════════ */

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
let inFlight: Promise<void> | null = null;

async function startDue(c: any) {
  const f = c.filter as CampaignFilter;
  const { q } = await eligible(String(c.tenantId), f);
  const ids = (await CollegeContact.find(q).select('_id').sort({ collegeId: 1, _id: 1 }).limit(MAX_RECIPIENTS).lean()).map((x: any) => x._id);
  if (!ids.length) {
    await CollegeCampaign.updateOne({ _id: c._id }, { $set: { status: 'done', total: 0, finishedAt: new Date(), note: 'Nobody left to send to when it was due (opted out or messaged recently).' } });
    return null;
  }
  const b = await WhatsAppBroadcast.create({
    tenantId: c.tenantId, templateId: c.templateId, templateName: c.templateName, audience: `College Data: ${c.filterLabel} (${ids.length})`,
    total: ids.length, createdBy: c.createdBy, purpose: c.purpose,
  });
  const phones = (await CollegeContact.find({ _id: { $in: ids } }).select('phone').lean()).map((x: any) => x.phone);
  const { markRepliesNotLeads } = await import('./whatsAppReplyContext');
  await markRepliesNotLeads(String(c.tenantId), phones, { kind: c.purpose, templateName: c.templateName, broadcastId: b._id });
  await CollegeCampaign.updateOne({ _id: c._id }, { $set: { recipients: ids, total: ids.length, cursor: 0, status: 'running', broadcastId: b._id, startedAt: new Date() } });
  return CollegeCampaign.findById(c._id);
}

async function runOne(c0: any) {
  let c: any = c0;
  if (c.status === 'scheduled') { c = await startDue(c); if (!c) return; }
  const tenantId = String(c.tenantId);
  const cfg = await getConfig(tenantId);
  const t: any = await WhatsAppTemplate.findById(c.templateId);
  if (!t || t.status !== 'APPROVED') {
    await CollegeCampaign.updateOne({ _id: c._id }, { $set: { status: 'failed', finishedAt: new Date(), note: 'The template is no longer approved, so the send stopped.' } });
    return;
  }
  const day = istDay();
  let daySent = c.day === day ? c.daySent : 0;
  const allowance = cfg.dailyLimit - (await sentOn(tenantId, day));
  if (allowance <= 0) {
    await CollegeCampaign.updateOne({ _id: c._id }, { $set: { note: `Daily limit of ${cfg.dailyLimit} reached — carries on tomorrow.` } });
    return; // stays locked for 5 minutes, then checks again
  }
  if (/^Daily limit|^Error/.test(c.note || '')) await CollegeCampaign.updateOne({ _id: c._id }, { $set: { note: '' } });
  let stopAt = Math.min(c.total, c.cursor + Math.min(PER_TICK, allowance));
  const firstBatchStop = c.firstBatch > 0 && !c.firstBatchApproved && c.firstBatch < c.total;
  if (firstBatchStop) stopAt = Math.min(stopAt, c.firstBatch);

  const { sendTemplateTo } = await import('./whatsAppTemplateService');
  const quietCut = new Date(Date.now() - cfg.quietDays * DAY);
  let { sent, failed, skipped, cursor } = c;
  const failures = [...(c.failures || [])];
  const ids = c.recipients.slice(cursor, stopAt);
  const contacts = new Map((await CollegeContact.find({ _id: { $in: ids } }).select('name phone optedOut lastWhatsAppAt touches.campaignId').lean()).map((x: any) => [String(x._id), x]));
  for (const id of ids) {
    // Stop at once if someone paused or cancelled while we were sending.
    if ((cursor - c.cursor) % 25 === 0 && cursor !== c.cursor) {
      const now: any = await CollegeCampaign.findById(c._id).select('status').lean();
      if (now?.status !== 'running') break;
    }
    cursor++;
    const p: any = contacts.get(String(id));
    const thisSend = p && (p.touches || []).some((x: any) => String(x.campaignId) === String(c._id));
    if (!p || p.optedOut?.at || thisSend || (cfg.quietDays > 0 && p.lastWhatsAppAt && new Date(p.lastWhatsAppAt) > quietCut)) { skipped++; continue; }
    const first = (p.name || '').split(' ')[0] || 'there';
    const personalise = (v: string) => String(v || '').replace(/\{name\}/gi, first);
    const res = await sendTemplateTo(tenantId, t, p.phone, {
      body: (c.values || []).map(personalise),
      urlButtonParam: c.buttonParam ? personalise(c.buttonParam) : undefined,
      log: { source: 'broadcast', broadcastId: c.broadcastId, sentBy: c.createdBy ? String(c.createdBy) : undefined },
    });
    await addTouch({ _id: p._id }, { at: new Date(), kind: 'whatsapp', text: `${c.name} (${c.templateName})`, campaignId: c._id, wamid: res.messageId, ok: res.ok, byName: c.byName });
    if (res.ok) { sent++; daySent++; } else { failed++; if (failures.length < 100) failures.push({ phone: p.phone, error: res.error || 'failed' }); }
    if (cursor % 10 === 0) {
      await CollegeCampaign.updateOne({ _id: c._id }, { $set: { sent, failed, skipped, cursor, failures, day, daySent, lockedUntil: new Date(Date.now() + 5 * 60_000) } });
      await WhatsAppBroadcast.updateOne({ _id: c.broadcastId }, { $set: { sent, failed } });
    }
    await sleep(120);
  }
  const fresh: any = await CollegeCampaign.findById(c._id).select('status').lean();
  const set: any = { sent, failed, skipped, cursor, failures, day, daySent, lockedUntil: null };
  if (fresh?.status === 'running') {
    if (cursor >= c.total) { set.status = 'done'; set.finishedAt = new Date(); set.note = ''; }
    else if (firstBatchStop && cursor >= c.firstBatch) {
      set.status = 'check';
      set.note = `First ${c.firstBatch} sent. Check delivered / read / failed, then press Continue to send the other ${c.total - cursor}.`;
      notifyCreator(c, `First batch of "${c.name}" sent`, set.note);
    }
  }
  await CollegeCampaign.updateOne({ _id: c._id }, { $set: set });
  await WhatsAppBroadcast.updateOne({ _id: c.broadcastId }, { $set: { sent, failed, ...(set.status === 'done' ? { status: 'done', finishedAt: new Date() } : {}) } });
}

async function notifyCreator(c: any, title: string, body: string) {
  try {
    if (!c.createdBy) return;
    const { createNotifications } = await import('../notifications/notificationService');
    await createNotifications(String(c.tenantId), [String(c.createdBy)], 'general', title, body, '/college-data?tab=send');
  } catch (e: any) { console.warn('[college-data] notify failed', e?.message); }
}

/** One pass: start what is due, send the next slice of what is running. One send at a time, locked across servers. */
export function tick(): Promise<void> {
  if (!inFlight) inFlight = runTick().finally(() => { inFlight = null; });
  return inFlight;
}
async function runTick() {
  {
    for (let i = 0; i < 20; i++) {
      const now = new Date();
      const c = await CollegeCampaign.findOneAndUpdate(
        {
          $and: [
            { $or: [{ status: 'running' }, { status: 'scheduled', scheduledAt: { $lte: now } }] },
            { $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }] },
          ],
        },
        { $set: { lockedUntil: new Date(now.getTime() + 5 * 60_000) } },
        { sort: { scheduledAt: 1 }, new: true },
      );
      if (!c) break;
      try { await runOne(c); } catch (e: any) {
        console.error('[college-data] send failed', e);
        await CollegeCampaign.updateOne({ _id: c._id }, { $set: { lockedUntil: new Date(Date.now() + 5 * 60_000), note: `Error: ${String(e?.message || e).slice(0, 200)} — will retry.` } });
      }
    }
  }
}

let timer: NodeJS.Timeout | null = null;
export function startCollegeCampaignScheduler() {
  if (timer || process.env.NODE_ENV === 'test') return;
  timer = setInterval(() => { tick().catch((e) => console.error('[college-data] tick', e?.message)); }, 60_000);
}

export async function uploadNames(tenantId: string) {
  return (await CollegeImport.find({ tenantId: oid(tenantId), status: { $ne: 'undone' } }).select('fileName method source createdAt counts').sort({ createdAt: -1 }).limit(100).lean())
    .map((i: any) => ({ _id: i._id, label: `${i.fileName || i.method} · ${i.source} · ${new Date(i.createdAt).toLocaleDateString('en-IN')}`, count: i.counts?.added || 0 }));
}

/** Approved templates for the Send screen — a sender does not need the Templates permission to pick one. */
export async function approvedTemplates(tenantId: string) {
  const { templateShape } = await import('./whatsAppTemplateShape');
  const rows: any[] = await WhatsAppTemplate.find({ tenantId: oid(tenantId), status: 'APPROVED' }).sort({ updatedAt: -1 }).lean();
  return rows.map((t) => ({ _id: t._id, name: t.name, language: t.language, category: t.category, body: t.body, header: t.header, buttons: t.buttons, shape: templateShape(t) }));
}
