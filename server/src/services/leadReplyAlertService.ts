import mongoose from 'mongoose';
import Lead from '../models/Lead';
import User from '../models/User';
import Notification from '../models/Notification';
import WhatsAppThread from '../models/WhatsAppThread';
import WhatsAppChatMessage from '../models/WhatsAppChatMessage';
import { createNotifications } from '../notifications/notificationService';
import { emitToUser } from '../realtime/userSocket';
import { settingsOf, deliver, Alert } from './leadAlertService';

/**
 * "A lead replied on WhatsApp" (2026-12-16). The reply already shows on the lead's timeline; this
 * tells the lead's owner straight away, with what the lead wrote and which of our messages they
 * were answering (the one they swiped to reply on, else the last one we sent them).
 *
 *   Who        the lead's current owner (the new one after a reassign), only. No owner → not here:
 *              services/waChatOwnership.ts holds it for admins/managers and the next counsellor.
 *   How        bell + popup always; push too when Lead Alerts is switched on. Never email or
 *              WhatsApp: a chat can be many messages, and those channels cost or flood.
 *   Bursts     more messages within 10 minutes do not ring again: the same bell item shows the
 *              latest message and "3 messages". While our bot is talking to them, the window is
 *              2 hours: the first reply rings, the rest of the bot chat folds in (the bot's
 *              "over to you" handover rings on its own).
 *   Off        the switch on Lead Alerts → the old "💬 WhatsApp from …" bell, which opens the inbox.
 */

const MIN = 60_000;
export const BURST_MS = 10 * MIN;
export const BOT_CHAT_MS = 2 * 60 * MIN;
/** Our message counts as a live bot chat when the bot or a workflow question sent it this recently. */
const BOT_LIVE_MS = 30 * MIN;
/** Meta's timestamp is whole seconds: our message sent in that same second still came first. */
const SKEW_MS = 2000;

const oid = (id: any) => new mongoose.Types.ObjectId(String(id));
const clip = (s: string, n: number) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const fullName = (u: any) => `${u?.firstName || ''} ${u?.lastName || ''}`.trim();
const TZ = 'Asia/Kolkata';
const istDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: TZ });

/** "2:10 pm" today, "15 Dec, 2:10 pm" before. */
export function whenText(at: Date, now: Date): string {
  const time = at.toLocaleTimeString('en-IN', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true });
  return istDay(at) === istDay(now) ? time : `${at.toLocaleDateString('en-IN', { timeZone: TZ, day: 'numeric', month: 'short' })}, ${time}`;
}

/** Who sent our message, in words. */
async function senderText(m: any): Promise<string> {
  if (m.sentBy && ['chat', 'test'].includes(m.source)) {
    const u: any = await User.findById(m.sentBy).select('firstName lastName').lean();
    if (u) return `sent by ${fullName(u)}`;
  }
  return ({ bot: 'bot', automation: 'workflow', broadcast: 'broadcast', system: 'automatic message', chat: 'sent from the CRM', test: 'sent from the CRM' } as Record<string, string>)[m.source] || 'our message';
}

/** "Replied to: template "no_answer_1" (automatic message, 2:10 pm)". */
export async function repliedToText(m: any, now: Date): Promise<string> {
  if (!m) return '';
  const what = m.kind === 'template' && m.templateName ? `template "${m.templateName}"` : m.body ? `"${clip(m.body, 60)}"` : 'our message';
  return `Replied to: ${what} (${await senderText(m)}, ${whenText(new Date(m.createdAt), now)})`;
}

/** The message they answered: the one they swiped to reply on, else the last one we sent before theirs. */
async function answered(tenantId: string, phone: string, at: Date, replyToWamid?: string): Promise<any> {
  const t = oid(tenantId);
  if (replyToWamid) {
    const m = await WhatsAppChatMessage.findOne({ tenantId: t, wamid: replyToWamid, direction: 'out' }).lean();
    if (m) return m;
  }
  return WhatsAppChatMessage.findOne({ tenantId: t, phone, direction: 'out', kind: { $ne: 'note' }, status: { $ne: 'failed' }, createdAt: { $lte: new Date(at.getTime() + SKEW_MS) } })
    .sort({ createdAt: -1 }).lean();
}

/** Bell + popup (+ push when Lead Alerts is on) for each person. */
export const replyTell = {
  send: async (tenantId: string, userIds: string[], a: Omit<Alert, 'tenantId' | 'userId'>): Promise<void> => {
    const s: any = await settingsOf(tenantId).catch(() => ({ enabled: false }));
    for (const userId of userIds) {
      if (s?.enabled) { await deliver({ ...a, tenantId, userId }, s).catch((e: any) => console.warn('[lead-reply] alert failed', e?.message)); continue; }
      await createNotifications(tenantId, [userId], 'general', a.title, a.body, a.link).catch(() => undefined);
      emitToUser(userId, 'lead:assigned', { title: a.title, body: a.body, link: a.link, count: 1, stage: a.stage });
    }
  },
};

export interface InboundInfo { at?: Date; preview: string; replyToWamid?: string }

/**
 * Tell the owner a lead replied. Returns false when this is not a lead's chat or the switch is off,
 * so the caller rings the old inbox bell instead.
 */
export async function alertLeadReply(tenantId: string, phone: string, thread: any, info: InboundInfo, recipientsOf: () => Promise<string[]>, now = new Date()): Promise<boolean> {
  if (!thread?.links?.leadId) return false;
  const s: any = await settingsOf(tenantId).catch(() => null);
  if (s?.replies?.on === false) return false;
  const lead: any = await Lead.findOne({ _id: thread.links.leadId, tenantId: oid(tenantId), archivedAt: null }).select('name').lean();
  if (!lead) return false;

  const at = info.at || now;
  const ours = await answered(tenantId, phone, at, info.replyToWamid);
  const botChat = !!ours && ['bot', 'automation'].includes(ours.source) && ours.kind !== 'template' && Math.abs(at.getTime() - new Date(ours.createdAt).getTime()) < BOT_LIVE_MS;
  const name = lead.name || `+${phone}`;
  const link = `/leads/${lead._id}`;
  const said = clip(info.preview || 'New message', 160);
  const last = thread.leadReply;
  const lastAt = last?.at ? new Date(last.at).getTime() : 0;

  // Folded into the bell item already rung: newest message and how many.
  if (last && String(last.leadId || '') === String(lead._id) && now.getTime() - lastAt < (botChat ? BOT_CHAT_MS : BURST_MS) && (last.userIds || []).length) {
    const count = (Number(last.count) || 1) + 1;
    await Notification.updateMany(
      { tenantId: oid(tenantId), userId: { $in: last.userIds.map(oid) }, link, createdAt: { $gte: new Date(lastAt - MIN) }, title: { $regex: 'replied on WhatsApp' } },
      { $set: { body: `${count} messages · latest: "${said}"`, read: false } },
    );
    await WhatsAppThread.updateOne({ _id: thread._id }, { $set: { 'leadReply.count': count } });
    return true;
  }

  const userIds = await recipientsOf();
  if (!userIds.length) return true;
  const replied = await repliedToText(ours, now);
  await replyTell.send(tenantId, userIds, {
    stage: 'reply', leadIds: [String(lead._id)], link,
    title: `💬 ${name} replied on WhatsApp`,
    body: `"${said}"${replied ? `\n${replied}` : ''}`.slice(0, 400),
    waLine: `${name} replied on WhatsApp`,
  });
  await WhatsAppThread.updateOne({ _id: thread._id }, {
    $set: { leadReply: { at: now, count: 1, leadId: lead._id, userIds: userIds.map(oid) }, lastNotifiedAt: now },
  });
  return true;
}
