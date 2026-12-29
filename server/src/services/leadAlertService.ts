import mongoose from 'mongoose';
import Lead from '../models/Lead';
import User from '../models/User';
import WhatsAppTemplate from '../models/WhatsAppTemplate';
import { SalesTeam, SalesAssignAlert } from '../models/SalesTeam';
import {
  LeadAlertSetting, LeadAlertPerson, PushDevice, LeadAlertMark, LeadAlertLog, WebPushKey,
  AlertChannel, AlertStage,
} from '../models/LeadAlert';
import { createNotifications } from '../notifications/notificationService';
import { emitToUser } from '../realtime/userSocket';
import { EmailService } from './emailService';
import { CODEBEGUN_LOGO_URL, appBase, escapeHtml } from './assessmentEmailTemplate';
import { sendTemplateTo, templateShape } from './whatsAppTemplateService';
import { ownerActedSince } from './leadFirstContactService';
import { istDay, istMinuteOfDay } from '../utils/istTime';
import { sendWebPush, generateVapidKeys, VapidKeys } from '../utils/webPush';

/**
 * LEAD ASSIGNMENT ALERTS — "a lead was assigned to you" reaches the counsellor, and if nobody calls,
 * the counsellor is reminded and then their manager is told. Every part is switched on by an admin.
 *
 *   Master switch OFF   exactly what happened before: bell + a short popup for the new owner.
 *   Master switch ON    per channel:
 *     in-app     bell + a popup that stays until opened or closed, with a sound (sound switch)
 *     push       a phone/desktop notification on every device the person allowed (free)
 *     email      to the person's login email (free)
 *     whatsapp   an approved template to the person's WhatsApp number (paid per message; monthly limit)
 *   Escalation  no call or note by the owner X minutes after assignment → remind the owner;
 *               Y minutes → tell the manager of their sales team (with a Reassign link).
 *   Quiet hours push / email / WhatsApp wait, then go out as ONE summary per person when the hours end.
 *               The bell still gets everything (it is silent).
 *
 *   Many leads at once (bulk assign) are ONE alert per person, never one per lead.
 *   Every attempt is in LeadAlertLog: sent / failed (why) / held / skipped (why), and WhatsApp cost.
 */

const LOOKBACK_HOURS = 12;
const MAX_LIST = 3;

export interface LeadBrief { _id: string; name: string; course?: string; source?: string; assignedAt?: Date; ownerName?: string }
export interface Alert {
  tenantId: string; userId: string; stage: AlertStage;
  title: string; body: string; link: string;
  /** The one line WhatsApp puts into the template's {{2}}. */
  waLine: string;
  leadIds: string[];
}

/** Swappable in tests: the outside world. */
export const outbound = {
  email: (tenantId: string, to: string, subject: string, html: string, text: string) =>
    new EmailService(tenantId).sendGenericEmail(to, subject, html, text),
  push: sendWebPush,
  whatsapp: (tenantId: string, t: any, phone: string, opts: any) => sendTemplateTo(tenantId, t, phone, opts),
};

// ── Settings ────────────────────────────────────────────────────────────────

export async function settingsOf(tenantId: string): Promise<any> {
  const doc: any = await LeadAlertSetting.findOne({ tenantId: new mongoose.Types.ObjectId(String(tenantId)) }).lean();
  if (doc) return doc;
  const d: any = new LeadAlertSetting({ tenantId }).toObject();
  delete d._id;
  return d;
}

const toMin = (hhmm: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  return m ? Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2])) : -1;
};

/** Inside the institute's quiet hours (IST)? A range like 21:00–08:00 runs over midnight. */
export function inQuietHours(s: any, now = new Date()): boolean {
  if (!s?.quiet?.on) return false;
  const a = toMin(s.quiet.start); const b = toMin(s.quiet.end);
  if (a < 0 || b < 0 || a === b) return false;
  const m = istMinuteOfDay(now);
  return a < b ? m >= a && m < b : m >= a || m < b;
}

export const monthStart = (now = new Date()) => new Date(`${istDay(now).slice(0, 7)}-01T00:00:00+05:30`);

export async function whatsAppUsage(tenantId: string, now = new Date()) {
  const rows = await LeadAlertLog.aggregate([
    { $match: { tenantId: new mongoose.Types.ObjectId(String(tenantId)), channel: 'whatsapp', status: 'sent', createdAt: { $gte: monthStart(now) } } },
    { $group: { _id: null, n: { $sum: 1 }, cost: { $sum: '$cost' } } },
  ]);
  return { sent: rows[0]?.n || 0, cost: Math.round((rows[0]?.cost || 0) * 100) / 100 };
}

// ── Push keys ───────────────────────────────────────────────────────────────

let vapidCache: VapidKeys | null = null;
export async function vapidKeys(): Promise<VapidKeys> {
  if (vapidCache) return vapidCache;
  let k: any = await WebPushKey.findById('vapid').lean();
  if (!k) {
    try { await WebPushKey.create({ _id: 'vapid', ...generateVapidKeys() }); } catch (e: any) { if (e?.code !== 11000) throw e; }
    k = await WebPushKey.findById('vapid').lean();
  }
  vapidCache = { publicKey: k.publicKey, privateKey: k.privateKey };
  return vapidCache;
}
export const _resetVapidCache = () => { vapidCache = null; };

const vapidSubject = () => {
  if (process.env.VAPID_SUBJECT) return process.env.VAPID_SUBJECT;
  const base = appBase();
  return /^https:\/\//i.test(base) ? base : 'https://platform.codebegun.com';
};

// ── Delivery ────────────────────────────────────────────────────────────────

const log = (a: Alert, channel: AlertChannel, status: string, extra: any = {}) =>
  LeadAlertLog.create({
    tenantId: a.tenantId, userId: a.userId, stage: a.stage, channel, status,
    title: a.title, body: a.body, link: a.link, leadIds: a.leadIds, ...extra,
  }).catch((e: any) => console.error('[lead-alerts] log failed', e?.message));

const plain = (s: string) => String(s || '').replace(/^[^\p{L}\p{N}]+/u, '').trim();

function alertEmail(a: Alert) {
  const link = `${appBase()}${a.link}`;
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#F4F8FC;font-family:Arial,Helvetica,sans-serif;color:#102A4F">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F8FC;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #DCE5EF">
<tr><td style="background:#051D64;padding:18px 24px"><img src="${CODEBEGUN_LOGO_URL}" alt="CodeBegun" height="28" style="display:block"></td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 12px;font-size:20px;color:#051D64">${escapeHtml(plain(a.title))}</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6">${escapeHtml(a.body)}</p>
<a href="${link}" style="display:inline-block;background:#359AAD;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px">${a.link.startsWith('/leads/') ? 'Open the lead' : 'Open the CRM'}</a>
</td></tr></table></td></tr></table></body></html>`;
  return { subject: plain(a.title), html, text: `${a.body}\n\n${link}` };
}

async function sendPush(a: Alert): Promise<void> {
  const devices: any[] = await PushDevice.find({ userId: a.userId }).lean();
  if (!devices.length) { await log(a, 'push', 'skipped', { error: 'No device has allowed notifications yet' }); return; }
  const keys = await vapidKeys();
  const payload = { title: plain(a.title), body: a.body, link: a.link, tag: `lead-alert-${a.stage}-${a.leadIds[0] || 'x'}` };
  let ok = 0; let firstError = '';
  for (const d of devices) {
    const r = await outbound.push({ endpoint: d.endpoint, p256dh: d.p256dh, auth: d.auth }, payload, keys, vapidSubject());
    if (r.ok) { ok++; await PushDevice.updateOne({ _id: d._id }, { $set: { lastOkAt: new Date(), failures: 0 } }); continue; }
    firstError = firstError || r.error || 'push failed';
    if (r.gone) await PushDevice.deleteOne({ _id: d._id });
    else await PushDevice.updateOne({ _id: d._id }, { $inc: { failures: 1 } });
  }
  await log(a, 'push', ok ? 'sent' : 'failed', { to: `${ok} of ${devices.length} device${devices.length === 1 ? '' : 's'}`, error: ok ? '' : firstError });
}

async function sendEmail(a: Alert, user: any): Promise<void> {
  if (!user?.email) { await log(a, 'email', 'skipped', { error: 'No email address' }); return; }
  const e = alertEmail(a);
  try {
    const ok = await outbound.email(a.tenantId, user.email, e.subject, e.html, e.text);
    await log(a, 'email', ok ? 'sent' : 'failed', { to: user.email, error: ok ? '' : 'The mail service did not accept it' });
  } catch (err: any) {
    await log(a, 'email', 'failed', { to: user.email, error: err?.message || 'send failed' });
  }
}

/** Tell the admins once a month that the WhatsApp limit stopped WhatsApp alerts. */
async function noteLimitReached(tenantId: string, limit: number, now: Date) {
  const done = await LeadAlertLog.exists({ tenantId, stage: 'limit', createdAt: { $gte: monthStart(now) } });
  if (done) return;
  const admins: any[] = await User.find({ tenantId, role: 'TENANT_ADMIN', isActive: { $ne: false } }).select('_id').lean();
  const title = '💬 WhatsApp lead alerts paused for this month';
  const body = `The monthly limit of ${limit} WhatsApp messages is reached. Alerts continue by app, push and email. Raise the limit on Lead Alerts to resume.`;
  for (const u of admins) {
    await createNotifications(tenantId, [String(u._id)], 'general', title, body, '/lead-alerts').catch(() => undefined);
    await log({ tenantId, userId: String(u._id), stage: 'limit', title, body, link: '/lead-alerts', waLine: '', leadIds: [] }, 'inapp', 'sent');
  }
}

async function sendWhatsApp(a: Alert, s: any, user: any, now: Date): Promise<void> {
  const tid = a.tenantId;
  const t: any = s.whatsapp?.templateId ? await WhatsAppTemplate.findOne({ _id: s.whatsapp.templateId, tenantId: tid }) : null;
  if (!t || t.status !== 'APPROVED') { await log(a, 'whatsapp', 'skipped', { error: t ? `Template "${t.name}" is ${t.status}, not approved` : 'No approved template chosen' }); return; }
  const person: any = await LeadAlertPerson.findOne({ tenantId: tid, userId: a.userId }).lean();
  if (person?.whatsappOff) { await log(a, 'whatsapp', 'skipped', { error: 'WhatsApp alerts are off for this person' }); return; }
  const phone = String(person?.whatsapp || user?.phone || '').trim();
  if (!phone) { await log(a, 'whatsapp', 'skipped', { error: 'No WhatsApp number for this person' }); return; }
  const limit = Number(s.whatsapp?.monthlyLimit ?? 0);
  const used = (await whatsAppUsage(tid, now)).sent;
  if (used >= limit) {
    await log(a, 'whatsapp', 'skipped', { to: phone, error: `Monthly limit reached (${used} of ${limit})` });
    await noteLimitReached(tid, limit, now);
    return;
  }
  const first = String(user?.firstName || '').trim().split(/\s+/)[0] || 'there';
  const shape = templateShape(t);
  const r = await outbound.whatsapp(tid, t, phone, {
    body: [first, a.waLine].slice(0, Math.max(shape.bodyVarCount, 1)),
    urlButtonParam: shape.urlButtonIndex >= 0 ? a.link.replace(/^\/+/, '') : undefined,
    log: { source: 'system' },
  });
  if (r.ok) await log(a, 'whatsapp', 'sent', { to: phone, wamid: r.messageId, cost: Number(s.whatsapp?.pricePerMessage) || 0 });
  else await log(a, 'whatsapp', 'failed', { to: phone, error: r.error || 'send failed' });
}

/** WhatsApp is for the first alert; reminders and manager alerts only when the admin allows it. */
// Follow-up alerts have their own WhatsApp switch, already applied to s.channels.whatsapp.
const whatsAppApplies = (s: any, stage: AlertStage) => !!s.channels?.whatsapp && (['assigned', 'summary', 'test', 'mention', 'comeback'].includes(stage) || stage.startsWith('fu_') || !!s.whatsapp?.onEscalations);

/** One channel, now. */
export async function sendOn(channel: Exclude<AlertChannel, 'inapp'>, a: Alert, s: any, now = new Date()): Promise<void> {
  try {
    const user: any = channel === 'push' ? null : await User.findById(a.userId).select('firstName email phone').lean();
    if (channel === 'push') await sendPush(a);
    else if (channel === 'email') await sendEmail(a, user);
    else await sendWhatsApp(a, s, user, now);
  } catch (e: any) {
    await log(a, channel, 'failed', { error: e?.message || 'failed' });
  }
}

/**
 * Everything one person should get for one alert. `opts.test` ignores the master switch and quiet
 * hours (the admin's "Send me a test").
 */
export async function deliver(a: Alert, s: any, now = new Date(), opts: { test?: boolean } = {}): Promise<void> {
  const quiet = !opts.test && inQuietHours(s, now);
  await createNotifications(a.tenantId, [a.userId], 'general', a.title, a.body, a.link).catch((e: any) => console.error('[lead-alerts] bell failed', e?.message));
  emitToUser(a.userId, 'lead:assigned', {
    title: a.title, body: a.body, link: a.link, count: a.leadIds.length, stage: a.stage,
    sticky: true, sound: !!s.channels?.sound && !quiet,
  });
  await log(a, 'inapp', 'sent');
  const channels: Exclude<AlertChannel, 'inapp'>[] = [];
  if (s.channels?.push) channels.push('push');
  // A WhatsApp reply can be one of many messages: push only, never email or a paid WhatsApp.
  const chatty = a.stage === 'reply';
  if (s.channels?.email && !chatty) channels.push('email');
  if (whatsAppApplies(s, a.stage) && !chatty) channels.push('whatsapp');
  for (const c of channels) {
    if (quiet) await log(a, c, 'held');
    else await sendOn(c, a, s, now);
  }
}

// ── What each alert says ────────────────────────────────────────────────────

const names = (leads: LeadBrief[]) => {
  const shown = leads.slice(0, MAX_LIST).map((l) => l.name).join(', ');
  return leads.length > MAX_LIST ? `${shown} and ${leads.length - MAX_LIST} more` : shown;
};
const detail = (l: LeadBrief) => [l.course, l.source && `from ${String(l.source).replace(/_/g, ' ')}`].filter(Boolean).join(', ');
const minsSince = (d: Date | undefined, now: Date) => Math.max(0, Math.round((now.getTime() - new Date(d || now).getTime()) / 60000));

export function assignedAlert(tenantId: string, userId: string, leads: LeadBrief[], s: any): Alert {
  const one = leads.length === 1;
  const callIn = s?.enabled && s?.escalation?.remindOn ? ` within ${s.escalation.remindAfterMin} minutes` : ' now';
  const l = leads[0];
  return {
    tenantId, userId, stage: 'assigned', leadIds: leads.map((x) => x._id),
    title: one ? `📞 New lead assigned: ${l.name}` : `📞 ${leads.length} new leads assigned to you`,
    body: one ? `${detail(l) ? `${detail(l)}. ` : ''}Call them${callIn} and log the call on the lead.` : `${names(leads)}. Call them${callIn}.`,
    link: one ? `/leads/${l._id}` : '/follow-up-queue',
    waLine: one ? `a new lead, ${l.name}${detail(l) ? ` (${detail(l)})` : ''}, is assigned to you` : `${leads.length} new leads are assigned to you (${names(leads)})`,
  };
}

export function remindAlert(tenantId: string, userId: string, leads: LeadBrief[], now: Date): Alert {
  const one = leads.length === 1;
  const l = leads[0];
  const m = minsSince(l.assignedAt, now);
  return {
    tenantId, userId, stage: 'remind', leadIds: leads.map((x) => x._id),
    title: one ? `⏰ Not called yet: ${l.name}` : `⏰ ${leads.length} new leads not called yet`,
    body: one ? `Assigned to you ${m} minutes ago and no call or note is logged. Call now.` : `${names(leads)}. No call or note logged yet. Call now.`,
    link: one ? `/leads/${l._id}` : '/follow-up-queue',
    waLine: one ? `reminder, ${l.name} was assigned to you ${m} minutes ago and is not called yet` : `reminder, ${leads.length} new leads assigned to you are not called yet (${names(leads)})`,
  };
}

export function managerAlert(tenantId: string, managerId: string, leads: LeadBrief[], now: Date, reassign: boolean): Alert {
  const one = leads.length === 1;
  const l = leads[0];
  const m = minsSince(l.assignedAt, now);
  const byOwner = new Map<string, string[]>();
  for (const x of leads) byOwner.set(x.ownerName || 'Someone', [...(byOwner.get(x.ownerName || 'Someone') || []), x.name]);
  const list = Array.from(byOwner.entries()).map(([o, ls]) => `${o}: ${ls.slice(0, MAX_LIST).join(', ')}${ls.length > MAX_LIST ? ` +${ls.length - MAX_LIST}` : ''}`).join(' · ');
  return {
    tenantId, userId: managerId, stage: 'manager', leadIds: leads.map((x) => x._id),
    title: one ? `⚠️ ${l.ownerName || 'Your team member'} hasn't called ${l.name}` : `⚠️ ${leads.length} new leads not called by your team`,
    body: one ? `Assigned ${m} minutes ago, no call or note logged.${reassign ? ' Reassign it if they cannot call now.' : ''}` : `${list}. No call or note logged.`,
    link: one ? `/leads/${l._id}${reassign ? '?reassign=1' : ''}` : '/my-team',
    waLine: one ? `${l.ownerName || 'your team member'} has not called ${l.name}, assigned ${m} minutes ago` : `${leads.length} new leads are not called by your team (${list})`,
  };
}

// ── The jobs ────────────────────────────────────────────────────────────────

const fullName = (u: any) => `${u?.firstName || ''} ${u?.lastName || ''}`.trim();
const brief = (l: any): LeadBrief => ({
  _id: String(l._id), name: l.name || 'New lead', course: (l.courseInterest || [])[0] || '', source: l.source || '', assignedAt: l.assignment?.assignedAt,
});

/** New assignments of the last few minutes, each alerted once (any instance, any number of runs). */
export async function alertNewAssignments(now = new Date()): Promise<number> {
  const since = new Date(now.getTime() - 10 * 60_000);
  const leads: any[] = await Lead.find({ 'assignment.assignedAt': { $gte: since, $lte: now }, assignedTo: { $ne: null }, archivedAt: null })
    .select('tenantId name phone courseInterest source assignedTo assignment.assignedAt assignment.assignedBy').limit(500).lean();
  const byUser = new Map<string, { tenantId: string; leads: LeadBrief[] }>();
  const fresh: any[] = [];
  for (const l of leads) {
    if (!l.assignment?.assignedAt) continue;
    // Someone who took a lead themselves needs no alert.
    if (l.assignment.assignedBy && String(l.assignment.assignedBy) === String(l.assignedTo)) continue;
    try {
      await SalesAssignAlert.create({ leadId: l._id, assignedAt: l.assignment.assignedAt });
    } catch (e: any) {
      if (e?.code === 11000) continue; // already alerted
      throw e;
    }
    fresh.push(l);
    const k = String(l.assignedTo);
    const cur = byUser.get(k) || { tenantId: String(l.tenantId), leads: [] };
    cur.leads.push(brief(l));
    byUser.set(k, cur);
  }
  const settingsCache = new Map<string, any>();
  for (const [userId, v] of byUser) {
    if (!settingsCache.has(v.tenantId)) settingsCache.set(v.tenantId, await settingsOf(v.tenantId));
    const s = settingsCache.get(v.tenantId);
    const a = assignedAlert(v.tenantId, userId, v.leads, s);
    if (s.enabled) { await deliver(a, s, now); continue; }
    // Switched off: what it always did — the bell and a short popup.
    await createNotifications(v.tenantId, [userId], 'general', a.title, a.body, a.link).catch((e: any) => console.error('[sales-teams] assign alert failed', e?.message));
    emitToUser(userId, 'lead:assigned', { title: a.title, body: a.body, link: a.link, count: v.leads.length });
  }
  // Safety net for writes the Lead hook cannot see (bulk writes): their WhatsApp chats show the new counsellor.
  if (fresh.length) {
    const { syncLeadChats } = await import('./waChatOwnership');
    await syncLeadChats(fresh).catch((e: any) => console.warn('[lead-alerts] chat sync failed', e?.message));
  }
  return byUser.size;
}

/** No call or note by the owner after the set minutes: remind the owner, then tell the manager. */
export async function runEscalations(now = new Date()): Promise<{ remind: number; manager: number }> {
  const out = { remind: 0, manager: 0 };
  const all: any[] = await LeadAlertSetting.find({ enabled: true, $or: [{ 'escalation.remindOn': true }, { 'escalation.managerOn': true }] }).lean();
  for (const s of all) {
    for (const stage of ['remind', 'manager'] as const) {
      const on = stage === 'remind' ? s.escalation?.remindOn : s.escalation?.managerOn;
      if (!on) continue;
      const after = Number(stage === 'remind' ? s.escalation.remindAfterMin : s.escalation.managerAfterMin) || 30;
      const lower = Math.max(now.getTime() - LOOKBACK_HOURS * 3_600_000, s.enabledAt ? new Date(s.enabledAt).getTime() : 0);
      const upper = now.getTime() - after * 60_000;
      if (upper < lower) continue;
      const leads: any[] = await Lead.find({
        tenantId: s.tenantId, archivedAt: null, assignedTo: { $ne: null },
        'assignment.assignedAt': { $gte: new Date(lower), $lte: new Date(upper) },
      }).select('name courseInterest source assignedTo assignment.assignedAt activities.type activities.createdBy activities.createdAt activities.description')
        .sort({ 'assignment.assignedAt': 1 }).limit(500).lean();
      const due: any[] = [];
      for (const l of leads) {
        if (ownerActedSince(l, new Date(l.assignment.assignedAt).getTime())) continue;
        try { await LeadAlertMark.create({ leadId: l._id, assignedAt: l.assignment.assignedAt, stage }); } catch (e: any) { if (e?.code === 11000) continue; throw e; }
        due.push(l);
      }
      if (!due.length) continue;
      const tid = String(s.tenantId);
      if (stage === 'remind') {
        const byOwner = new Map<string, LeadBrief[]>();
        for (const l of due) byOwner.set(String(l.assignedTo), [...(byOwner.get(String(l.assignedTo)) || []), brief(l)]);
        for (const [owner, ls] of byOwner) { await deliver(remindAlert(tid, owner, ls, now), s, now); out.remind++; }
        continue;
      }
      // Manager: the manager of the owner's active sales team.
      const owners = Array.from(new Set(due.map((l) => String(l.assignedTo))));
      const [teams, people]: any[] = await Promise.all([
        SalesTeam.find({ tenantId: s.tenantId, active: true, memberIds: { $in: owners.map((o) => new mongoose.Types.ObjectId(o)) } }).select('managerId memberIds').lean(),
        User.find({ _id: { $in: owners } }).select('firstName lastName').lean(),
      ]);
      const nameOf = new Map<string, string>(people.map((u: any) => [String(u._id), fullName(u)]));
      const managerOf = new Map<string, string>();
      for (const t of teams) for (const m of t.memberIds || []) managerOf.set(String(m), String(t.managerId));
      const byManager = new Map<string, LeadBrief[]>();
      for (const l of due) {
        const mgr = managerOf.get(String(l.assignedTo));
        const b = { ...brief(l), ownerName: nameOf.get(String(l.assignedTo)) || 'Someone' };
        if (!mgr) {
          await log({ tenantId: tid, userId: String(l.assignedTo), stage: 'manager', title: `No manager to tell about ${b.name}`, body: '', link: `/leads/${b._id}`, waLine: '', leadIds: [b._id] },
            'inapp', 'skipped', { error: 'This person is not in an active sales team, so there is no manager to tell' });
          continue;
        }
        byManager.set(mgr, [...(byManager.get(mgr) || []), b]);
      }
      for (const [mgr, ls] of byManager) { await deliver(managerAlert(tid, mgr, ls, now, !!s.escalation?.reassignOn), s, now); out.manager++; }
    }
  }
  return out;
}

/** After quiet hours: everything held for a person goes out as one summary per channel. */
export async function releaseHeld(now = new Date()): Promise<number> {
  const groups: any[] = await LeadAlertLog.aggregate([
    { $match: { status: 'held' } },
    { $sort: { createdAt: 1 } },
    { $group: { _id: { tenantId: '$tenantId', userId: '$userId', channel: '$channel' }, ids: { $push: '$_id' }, titles: { $push: '$title' }, leadIds: { $push: '$leadIds' } } },
    { $limit: 2000 },
  ]);
  const cache = new Map<string, any>();
  let sent = 0;
  for (const g of groups) {
    const tid = String(g._id.tenantId);
    if (!cache.has(tid)) cache.set(tid, await settingsOf(tid));
    const s = cache.get(tid);
    if (s.enabled && inQuietHours(s, now)) continue;
    if (!s.enabled) {
      await LeadAlertLog.updateMany({ _id: { $in: g.ids }, status: 'held' }, { $set: { status: 'skipped', error: 'Alerts were switched off before quiet hours ended', releasedAt: now } });
      continue;
    }
    // Claim first, so two API instances never both send the summary.
    const claimed = await LeadAlertLog.updateMany({ _id: { $in: g.ids }, status: 'held' }, { $set: { status: 'released', releasedAt: now } });
    if (!claimed.modifiedCount) continue;
    const n = g.ids.length;
    const leadIds = Array.from(new Set(([] as any[]).concat(...g.leadIds).map(String)));
    const lines = g.titles.map(plain);
    const a: Alert = {
      tenantId: tid, userId: String(g._id.userId), stage: 'summary', leadIds,
      title: `🌅 While you were away: ${n} lead alert${n === 1 ? '' : 's'}`,
      body: `${lines.slice(0, MAX_LIST).join(' · ')}${lines.length > MAX_LIST ? ` · and ${lines.length - MAX_LIST} more` : ''}`,
      link: '/follow-up-queue',
      waLine: `${n} lead alert${n === 1 ? '' : 's'} came in during quiet hours (${lines.slice(0, 2).join('; ')}${lines.length > 2 ? '; …' : ''})`,
    };
    await sendOn(g._id.channel, a, s, now);
    sent++;
  }
  return sent;
}

let lastSlowRun = 0;
/** Called from the Sales Teams tick (every 20 s); escalations and summaries run once a minute. */
export async function runLeadAlertJobs(now = new Date()): Promise<void> {
  // WhatsApp chats nobody owns (2-minute grace) — every tick, so it is not a minute late.
  try {
    const { runUnownedChatAlerts } = await import('./waChatOwnership');
    await runUnownedChatAlerts(now);
  } catch (e: any) { console.error('[lead-alerts] unowned chat alerts failed', e?.message); }
  if (now.getTime() - lastSlowRun < 55_000) return;
  lastSlowRun = now.getTime();
  try { await runEscalations(now); } catch (e: any) { console.error('[lead-alerts] escalations failed', e?.message); }
  try { await releaseHeld(now); } catch (e: any) { console.error('[lead-alerts] summaries failed', e?.message); }
  try {
    const { runReplyEscalations } = await import('./waChatOwnership');
    await runReplyEscalations(now);
  } catch (e: any) { console.error('[lead-alerts] WhatsApp reply escalations failed', e?.message); }
  try {
    const { runMentionReminders } = await import('./leadMentionService');
    await runMentionReminders(now);
  } catch (e: any) { console.error('[lead-alerts] tag reminders failed', e?.message); }
  try {
    const { runFollowUpAlerts } = await import('./leadFollowUpAlertService');
    await runFollowUpAlerts(now);
  } catch (e: any) { console.error('[lead-alerts] follow-up alerts failed', e?.message); }
}
