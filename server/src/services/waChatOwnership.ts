import mongoose from 'mongoose';
import WhatsAppThread from '../models/WhatsAppThread';
import Lead from '../models/Lead';
import User from '../models/User';
import { SalesTeam } from '../models/SalesTeam';
import { permissionsOf } from '../middleware/roleGuard';
import { emitWaThread } from '../realtime/whatsAppChatRealtime';
import { phoneCandidates } from '../utils/leadPhone';

/**
 * WHO OWNS A WHATSAPP CHAT, WHO SEES IT, WHO IS TOLD (2026-12-29).
 *
 *   Owner      the lead's counsellor (the chat follows the lead), else whoever took the chat.
 *   Linking    a chat is tied to its lead the moment the lead is created, its number changes or it
 *              gets a counsellor (hook on the Lead model + the 20 s assignment job as a safety net),
 *              and every open inbox is told at once. Before this the chat looked again only after
 *              6 hours, so a WhatsApp lead showed "Not in CRM / Nobody yet" all evening.
 *   Seeing     admins (institute admin / WhatsApp admin) and sales-team managers see every chat;
 *              everyone else sees only the chats they own.
 *   Alerts     owned chat → only the owner, always. Nobody owns it → after a 2-minute grace (the
 *              lead is usually created and assigned by then) admins and team managers; the counsellor
 *              who then gets the lead is told what came in while it waited. A lead's message not
 *              answered in 15 minutes → the owner's team manager, once per message.
 */

const oid = (id: any) => new mongoose.Types.ObjectId(String(id));
const fullName = (u: any) => [u?.firstName, u?.lastName].filter(Boolean).join(' ').trim();
const clip = (s: string, n: number) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

export const UNOWNED_GRACE_MS = 2 * 60_000;
export const REPLY_ESCALATE_MS = 15 * 60_000;
const ESCALATE_LOOKBACK_MS = 12 * 3_600_000;
const EPOCH = new Date(0);
const ADMIN_PERMS = ['manage_whatsapp_templates', 'manage_tenant', 'manage_tenant_settings'];

// ── Linking chats to leads ──────────────────────────────────────────────────

/**
 * The chats of these leads point at their lead (newest lead for the number), and open inboxes refresh.
 * When a lead has an owner now, whatever came in while the chat waited is handed to them.
 */
export async function syncLeadChats(leads: { _id?: any; tenantId?: any; phone?: string | null }[]): Promise<number> {
  const { linkThread } = await import('./whatsAppChatInbox');
  let n = 0;
  for (const l of leads) {
    if (!l?.tenantId || !l.phone) continue;
    const tenantId = String(l.tenantId);
    const forms = phoneCandidates(l.phone);
    if (!forms.length) continue;
    const threads: any[] = await WhatsAppThread.find({ tenantId: oid(tenantId), phone: { $in: forms } }).select('phone').limit(5).lean();
    for (const t of threads) {
      await linkThread(tenantId, t.phone);
      emitWaThread(tenantId, { phone: t.phone, reason: 'assign' });
      await handOverWaiting(tenantId, t.phone).catch((e) => console.warn('[wa-owner] hand-over failed', e?.message));
      n++;
    }
  }
  return n;
}

/** syncLeadChats for the leads one write touched, after it, never slowing or failing the write. */
export function syncAfterWrite(find: () => Promise<any[]>) {
  setImmediate(() => {
    find().then((rows) => syncLeadChats(rows)).catch((e) => console.warn('[wa-owner] chat sync failed', e?.message));
  });
}

// ── Who may see which chats ─────────────────────────────────────────────────

export interface ChatViewer { id: string; all: boolean }

/** Admins and sales-team managers see every chat; everyone else only their own. */
export async function chatViewer(tenantId: string, user: any): Promise<ChatViewer> {
  const id = String(user?.id || user?._id || '');
  if (user?.role === 'SUPER_ADMIN' || user?.role === 'TENANT_ADMIN') return { id, all: true };
  const perms = await permissionsOf(user);
  if (ADMIN_PERMS.some((k) => perms.includes(k))) return { id, all: true };
  const manager = mongoose.isValidObjectId(id) && await SalesTeam.exists({ tenantId: oid(tenantId), managerId: oid(id), active: true });
  return { id, all: !!manager };
}

/** Throws 403 unless this person may open the chat with this number. */
export async function assertCanOpenChat(tenantId: string, viewer: ChatViewer, phone: string): Promise<void> {
  if (viewer.all) return;
  const { effectiveOwner, InboxError, linkThread } = await import('./whatsAppChatInbox');
  let t: any = await WhatsAppThread.findOne({ tenantId: oid(tenantId), phone }).select('assignedTo links').lean();
  let owner = t ? (await effectiveOwner(tenantId, t)).id : null;
  // Not tied to its lead yet (an older chat): tie it now and look again, so a counsellor is never
  // shut out of their own lead's chat.
  if (t && owner !== viewer.id && !t.links?.leadId) {
    await linkThread(tenantId, phone).catch(() => undefined);
    t = await WhatsAppThread.findOne({ tenantId: oid(tenantId), phone }).select('assignedTo links').lean();
    owner = t ? (await effectiveOwner(tenantId, t)).id : null;
  }
  // No chat yet (a first message from a lead's page): allowed when the lead is theirs.
  if (!t) {
    const lead: any = await Lead.findOne({ tenantId: oid(tenantId), phone: { $in: phoneCandidates(phone) } }).sort({ createdAt: -1 }).select('assignedTo').lean();
    if (lead?.assignedTo && String(lead.assignedTo) === viewer.id) return;
  }
  if (owner && owner === viewer.id) return;
  throw new InboxError(owner ? 'This chat belongs to another counsellor.' : 'This chat has no counsellor yet. An admin or manager will pick it up.', 403);
}

// ── Who hears about chats nobody owns ───────────────────────────────────────

const unownedCache = new Map<string, { at: number; ids: string[] }>();

/** Admins and active sales-team managers who can chat on WhatsApp; never every counsellor. */
export async function unownedRecipients(tenantId: string): Promise<string[]> {
  const hit = unownedCache.get(tenantId);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.ids;
  const { chatStaff } = await import('./whatsAppChatInbox');
  const staff = new Set((await chatStaff(tenantId)).map((s) => s._id));
  const [users, teams]: any[] = await Promise.all([
    User.find({ _id: { $in: Array.from(staff).map(oid) } }).select('role customRoleId').lean(),
    SalesTeam.find({ tenantId: oid(tenantId), active: true }).select('managerId').lean(),
  ]);
  const ids = new Set<string>();
  for (const u of users) {
    if (u.role === 'TENANT_ADMIN') { ids.add(String(u._id)); continue; }
    const perms = await permissionsOf({ role: u.role, customRoleId: u.customRoleId });
    if (ADMIN_PERMS.some((k) => perms.includes(k))) ids.add(String(u._id));
  }
  for (const t of teams) if (staff.has(String(t.managerId))) ids.add(String(t.managerId));
  // Nobody fits (no admin can chat): the institute's admins, so a message is never heard by no one.
  if (!ids.size) {
    const admins: any[] = await User.find({ tenantId: oid(tenantId), role: 'TENANT_ADMIN', isActive: { $ne: false } }).select('_id').limit(20).lean();
    admins.forEach((a) => ids.add(String(a._id)));
  }
  const out = Array.from(ids);
  unownedCache.set(tenantId, { at: Date.now(), ids: out });
  return out;
}
export const _resetOwnershipCache = () => unownedCache.clear();

const nameOf = (t: any, phone: string) => t?.links?.leadName || t?.links?.placementName || t?.links?.userName || t?.contactName || `+${phone}`;

/** A message came in and nobody owns the chat: remember it; admins/managers hear after the grace. */
export async function noteUnowned(tenantId: string, t: any, preview: string, at = new Date()): Promise<void> {
  await WhatsAppThread.updateOne({ _id: t._id }, {
    $min: { 'waiting.since': at },
    $max: { 'waiting.lastAt': at },
    $inc: { 'waiting.count': 1 },
    $set: { 'waiting.preview': clip(preview || 'New message', 160) },
  });
  // Already raised with admins/managers: later messages ring them again, at most every 10 minutes.
  if (t.waiting?.toldAt && (!t.lastNotifiedAt || Date.now() - new Date(t.lastNotifiedAt).getTime() >= 10 * 60_000)) {
    await tellUnowned(tenantId, { ...t, waiting: { ...t.waiting, count: (t.waiting.count || 0) + 1, preview } });
  }
}

async function tellUnowned(tenantId: string, t: any): Promise<void> {
  const ids = await unownedRecipients(tenantId);
  if (!ids.length) return;
  const { replyTell } = await import('./leadReplyAlertService');
  const n = Number(t.waiting?.count) || 1;
  const lead = t.links?.leadId;
  await replyTell.send(tenantId, ids, {
    stage: 'reply', leadIds: lead ? [String(lead)] : [], link: `/whatsapp-inbox?phone=${t.phone}`,
    title: lead ? `💬 ${nameOf(t, t.phone)} is waiting for a counsellor` : `💬 WhatsApp from ${nameOf(t, t.phone)} (no counsellor)`,
    body: `${n > 1 ? `${n} messages · latest: ` : ''}"${clip(t.waiting?.preview || '', 160)}"\n${lead ? 'The lead has no counsellor yet. Assign it or reply.' : 'Not a lead. Reply or make it a lead.'}`.slice(0, 400),
    waLine: `${nameOf(t, t.phone)} wrote on WhatsApp and nobody owns the chat`,
  });
  await WhatsAppThread.updateOne({ _id: t._id }, { $set: { lastNotifiedAt: new Date() } });
}

/**
 * The chat has an owner now: tell them what came in while it waited (once, claimed), unless they
 * already answered it themselves.
 */
export async function handOverWaiting(tenantId: string, phone: string, extra?: { preview: string }): Promise<boolean> {
  const t: any = await WhatsAppThread.findOne({ tenantId: oid(tenantId), phone, 'waiting.count': { $gt: 0 } })
    .select('phone assignedTo links contactName waiting lastStaffReplyAt handledAt').lean();
  if (!t) return false;
  const { effectiveOwner } = await import('./whatsAppChatInbox');
  const owner = (await effectiveOwner(tenantId, t)).id;
  if (!owner) return false;
  const claimed = await WhatsAppThread.updateOne({ _id: t._id, 'waiting.since': t.waiting.since }, { $unset: { waiting: 1 } });
  if (!claimed.modifiedCount) return false;
  const answered = Math.max(new Date(t.lastStaffReplyAt || EPOCH).getTime(), new Date(t.handledAt || EPOCH).getTime());
  if (!extra && answered >= new Date(t.waiting.lastAt || t.waiting.since).getTime()) return true;
  const n = (Number(t.waiting.count) || 1) + (extra ? 1 : 0);
  const said = clip(extra?.preview || t.waiting.preview || '', 160);
  const { replyTell } = await import('./leadReplyAlertService');
  const lead = t.links?.leadId;
  await replyTell.send(tenantId, [owner], {
    stage: 'reply', leadIds: lead ? [String(lead)] : [], link: lead ? `/leads/${lead}` : `/whatsapp-inbox?phone=${phone}`,
    title: `💬 ${nameOf(t, phone)} wrote on WhatsApp before you got ${lead ? 'this lead' : 'this chat'}`,
    body: `${n > 1 ? `${n} messages · latest: ` : ''}"${said}"\nOpen the chat to answer.`.slice(0, 400),
    waLine: `${nameOf(t, phone)} wrote on WhatsApp before you got the lead`,
  });
  await WhatsAppThread.updateOne({ _id: t._id }, { $set: { lastNotifiedAt: new Date() } });
  return true;
}

// ── Timed jobs (every 20 s from the Sales Teams tick) ───────────────────────

/** Chats nobody owns after the grace: admins/managers are told, or the new owner is handed them. */
export async function runUnownedChatAlerts(now = new Date()): Promise<number> {
  const rows: any[] = await WhatsAppThread.find({ 'waiting.since': { $lte: new Date(now.getTime() - UNOWNED_GRACE_MS) }, 'waiting.toldAt': null })
    .select('tenantId phone assignedTo links contactName waiting lastStaffReplyAt handledAt lastNotifiedAt').limit(200).lean();
  const { effectiveOwner, automationPhones } = await import('./whatsAppChatInbox');
  const autoByTenant = new Map<string, Set<string>>();
  let n = 0;
  for (const t of rows) {
    const tid = String(t.tenantId);
    // Someone answered it meanwhile: nothing to raise.
    const answered = Math.max(new Date(t.lastStaffReplyAt || EPOCH).getTime(), new Date(t.handledAt || EPOCH).getTime());
    if (answered >= new Date(t.waiting.lastAt || t.waiting.since).getTime()) {
      await WhatsAppThread.updateOne({ _id: t._id, 'waiting.since': t.waiting.since }, { $unset: { waiting: 1 } });
      continue;
    }
    if ((await effectiveOwner(tid, t)).id) { if (await handOverWaiting(tid, t.phone)) n++; continue; }
    // A workflow or the bot is still talking to them (and usually makes the lead at the end): wait.
    if (!autoByTenant.has(tid)) autoByTenant.set(tid, new Set(await automationPhones(tid).catch(() => [] as string[])));
    if (autoByTenant.get(tid)!.has(t.phone)) continue;
    const claimed = await WhatsAppThread.updateOne({ _id: t._id, 'waiting.toldAt': null }, { $set: { 'waiting.toldAt': now } });
    if (!claimed.modifiedCount) continue;
    await tellUnowned(tid, t).catch((e) => console.warn('[wa-owner] unowned alert failed', e?.message));
    n++;
  }
  return n;
}

/** A lead wrote, their counsellor has not answered in 15 minutes: their team manager hears, once. */
export async function runReplyEscalations(now = new Date()): Promise<number> {
  const rows: any[] = await WhatsAppThread.find({
    lastInboundAt: { $gte: new Date(now.getTime() - ESCALATE_LOOKBACK_MS), $lte: new Date(now.getTime() - REPLY_ESCALATE_MS) },
    'links.leadId': { $exists: true },
    $expr: { $ne: [{ $ifNull: ['$replyEscalatedFor', EPOCH] }, '$lastInboundAt'] },
  }).select('tenantId phone links lastInboundAt lastStaffReplyAt handledAt lastPreview').limit(300).lean();
  if (!rows.length) return 0;
  const { automationPhones } = await import('./whatsAppChatInbox');
  const autoByTenant = new Map<string, Set<string>>();
  let n = 0;
  for (const t of rows) {
    const tid = String(t.tenantId);
    const inboundAt = new Date(t.lastInboundAt).getTime();
    const lead: any = await Lead.findOne({ _id: t.links.leadId, tenantId: t.tenantId, archivedAt: null }).select('name assignedTo lastContactedAt').lean();
    const seen = Math.max(new Date(t.lastStaffReplyAt || EPOCH).getTime(), new Date(t.handledAt || EPOCH).getTime(), new Date(lead?.lastContactedAt || EPOCH).getTime());
    if (!lead?.assignedTo || seen >= inboundAt) continue;
    if (!autoByTenant.has(tid)) autoByTenant.set(tid, new Set(await automationPhones(tid).catch(() => [] as string[])));
    if (autoByTenant.get(tid)!.has(t.phone)) continue; // a workflow or the bot is still talking to them
    const owner = String(lead.assignedTo);
    const team: any = await SalesTeam.findOne({ tenantId: t.tenantId, active: true, memberIds: oid(owner) }).select('managerId').lean();
    const mgr = team?.managerId ? String(team.managerId) : '';
    if (!mgr || mgr === owner) continue;
    const claimed = await WhatsAppThread.updateOne({ _id: t._id, lastInboundAt: t.lastInboundAt, replyEscalatedFor: { $ne: t.lastInboundAt } }, { $set: { replyEscalatedFor: t.lastInboundAt } });
    if (!claimed.modifiedCount) continue;
    const who: any = await User.findById(owner).select('firstName lastName').lean();
    const mins = Math.round((now.getTime() - inboundAt) / 60_000);
    const { replyTell } = await import('./leadReplyAlertService');
    await replyTell.send(tid, [mgr], {
      stage: 'reply', leadIds: [String(lead._id)], link: `/whatsapp-inbox?phone=${t.phone}`,
      title: `⚠️ ${fullName(who) || 'Your team member'} hasn't answered ${lead.name || `+${t.phone}`} on WhatsApp`,
      body: `They wrote ${mins} minutes ago and nobody has replied, called or marked it handled.${t.lastPreview ? `\nLast message: "${clip(t.lastPreview, 120)}"` : ''}`.slice(0, 400),
      waLine: `${fullName(who) || 'your team member'} has not answered ${lead.name || 'a lead'} on WhatsApp for ${mins} minutes`,
    }).catch((e: any) => console.warn('[wa-owner] escalation failed', e?.message));
    n++;
  }
  return n;
}
