import mongoose from 'mongoose';
import Lead from '../models/Lead';
import User from '../models/User';
import LeadMention, { MentionSource } from '../models/LeadMention';
import { createNotifications } from '../notifications/notificationService';
import { emitToUser } from '../realtime/userSocket';
import { Alert, deliver, settingsOf } from './leadAlertService';

/**
 * TAGS ON A LEAD (2026-12-03) — "@Kavitha please follow up".
 *
 *   Tag        written in a note (Notes tab, Log activity) or in the note of a stage move. One row
 *              per person tagged (models/LeadMention.ts). The tagged person can open that lead even
 *              when it is not theirs (middleware/leadScope.ts).
 *   Told       bell + popup always; push / email / WhatsApp through the admin's Lead Alerts switches.
 *   Reply      the tagged person (or the tagger, or an admin) writes on the tag; the other side is told.
 *   Done       the tagged person marks it done (optionally with a note); the tagger is told.
 *   Reminder   no reply from the tagged person 1 hour after the tag → they are reminded once.
 *              Still open 24 hours after the tag → the tagger is told once.
 *   Log        every step is also a 'mention' activity on the lead, with who and when.
 */

export const REMIND_AFTER_MS = 60 * 60 * 1000;
export const ESCALATE_AFTER_MS = 24 * 60 * 60 * 1000;
const STAFF_ROLES = ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'];
const MAX_TAGS = 10;

export class MentionError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const oid = (id: string) => new mongoose.Types.ObjectId(String(id));
const validId = (id: any) => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id);
const fullName = (u: any) => `${u?.firstName || ''} ${u?.lastName || ''}`.trim() || u?.email || 'Someone';
const snippet = (s: string, n = 120) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** The ids a client sent: an array, a JSON array string (multipart forms) or "a,b". Never more than MAX_TAGS. */
export function parseMentionIds(raw: any): string[] {
  let list: any[] = [];
  if (Array.isArray(raw)) list = raw;
  else if (typeof raw === 'string' && raw.trim()) {
    try { const j = JSON.parse(raw); list = Array.isArray(j) ? j : [j]; } catch { list = raw.split(','); }
  }
  return Array.from(new Set(list.map((x) => String(x || '').trim()).filter(validId))).slice(0, MAX_TAGS);
}

/** Who can be tagged: active staff of the institute (admins, system admins, staff). */
export async function taggablePeople(tenantId: string) {
  const users: any[] = await User.find({ tenantId: oid(tenantId), isActive: { $ne: false }, role: { $in: STAFF_ROLES } })
    .select('firstName lastName email role customRoleId').populate('customRoleId', 'name').lean();
  return users
    .map((u) => ({
      _id: String(u._id), name: fullName(u),
      roleName: u.customRoleId?.name || (u.role === 'SUPER_ADMIN' ? 'Super Admin' : u.role === 'TENANT_ADMIN' ? 'System Admin' : 'Staff'),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Has this person been tagged on this lead (any time)? Lets them open it. */
export async function isTaggedOn(tenantId: string, leadId: string, userId: string): Promise<boolean> {
  if (!validId(leadId) || !validId(String(userId))) return false;
  return !!(await LeadMention.exists({ tenantId: oid(tenantId), leadId: oid(leadId), toUser: oid(String(userId)) }));
}

// ── Telling people ───────────────────────────────────────────────────────────

/** Swappable in tests. */
export const tell = {
  send: async (a: Alert): Promise<void> => {
    const s = await settingsOf(a.tenantId);
    if (s.enabled) { await deliver(a, s); return; }
    // Lead Alerts switched off: the bell and a popup, as for a new lead.
    await createNotifications(a.tenantId, [a.userId], 'general', a.title, a.body, a.link).catch((e: any) => console.error('[tags] bell failed', e?.message));
    emitToUser(a.userId, 'lead:assigned', { title: a.title, body: a.body, link: a.link, count: 1 });
  },
};

const alertFor = (tenantId: string, userId: string, stage: Alert['stage'], leadId: string, title: string, body: string, waLine: string): Alert =>
  ({ tenantId, userId, stage, title, body, waLine, link: `/leads/${leadId}#tags`, leadIds: [leadId] });

async function logOnLead(tenantId: string, leadId: string, by: string, description: string, metadata: Record<string, any>) {
  await Lead.updateOne({ _id: oid(leadId), tenantId: oid(tenantId) }, {
    $push: { activities: { type: 'mention', description: description.slice(0, 2000), createdBy: oid(by), createdAt: new Date(), metadata } },
  });
}

// ── Tag ──────────────────────────────────────────────────────────────────────

export async function createMentions(p: {
  tenantId: string; leadId: string; fromUserId: string; userIds: string[]; text: string; source: MentionSource;
}): Promise<number> {
  const ids = parseMentionIds(p.userIds).filter((id) => id !== String(p.fromUserId));
  const text = String(p.text || '').trim();
  if (!ids.length || !text) return 0;
  const [lead, from, people]: any[] = await Promise.all([
    Lead.findOne({ _id: oid(p.leadId), tenantId: oid(p.tenantId) }).select('name').lean(),
    User.findById(p.fromUserId).select('firstName lastName email').lean(),
    User.find({ _id: { $in: ids.map(oid) }, tenantId: oid(p.tenantId), isActive: { $ne: false }, role: { $in: STAFF_ROLES } }).select('firstName lastName email').lean(),
  ]);
  if (!lead || !people.length) return 0;
  const fromName = fullName(from);
  for (const u of people) {
    const m = await LeadMention.create({
      tenantId: oid(p.tenantId), leadId: lead._id, leadName: lead.name || '', fromUser: oid(p.fromUserId), toUser: u._id,
      text: text.slice(0, 4000), source: p.source,
    });
    const toName = fullName(u);
    await logOnLead(p.tenantId, String(lead._id), p.fromUserId, `Tagged ${toName}: ${snippet(text, 400)}`, { mention: 'tagged', mentionId: String(m._id), toUser: String(u._id), toName });
    await tell.send(alertFor(p.tenantId, String(u._id), 'mention', String(lead._id),
      `🏷️ ${fromName} tagged you on ${lead.name || 'a lead'}`,
      `"${snippet(text)}" Open the lead, reply and mark it done when you have taken it forward.`,
      `${fromName} tagged you on the lead ${lead.name || ''}: ${snippet(text, 80)}`));
  }
  return people.length;
}

// ── Read ─────────────────────────────────────────────────────────────────────

const POP = [
  { path: 'fromUser', select: 'firstName lastName email' },
  { path: 'toUser', select: 'firstName lastName email' },
  { path: 'doneBy', select: 'firstName lastName email' },
  { path: 'replies.by', select: 'firstName lastName email' },
];

const shape = (m: any) => ({
  _id: String(m._id), leadId: String(m.leadId), leadName: m.leadName, text: m.text, source: m.source, status: m.status,
  from: m.fromUser ? { _id: String(m.fromUser._id), name: fullName(m.fromUser) } : null,
  to: m.toUser ? { _id: String(m.toUser._id), name: fullName(m.toUser) } : null,
  seenAt: m.seenAt, doneAt: m.doneAt, doneNote: m.doneNote || '', doneBy: m.doneBy ? fullName(m.doneBy) : '',
  remindedAt: m.remindedAt, createdAt: m.createdAt,
  replies: (m.replies || []).map((r: any) => ({ _id: String(r._id), by: r.by ? { _id: String(r.by._id), name: fullName(r.by) } : null, text: r.text, at: r.at })),
});

export async function listForLead(tenantId: string, leadId: string) {
  const rows = await LeadMention.find({ tenantId: oid(tenantId), leadId: oid(leadId) }).sort({ createdAt: -1 }).limit(100).populate(POP).lean();
  return rows.map(shape);
}

/** The tagged person opened the lead: their unseen tags on it are seen (logged once). */
export async function markSeen(tenantId: string, leadId: string, userId: string): Promise<number> {
  const rows: any[] = await LeadMention.find({ tenantId: oid(tenantId), leadId: oid(leadId), toUser: oid(userId), seenAt: null }).select('_id').lean();
  let n = 0;
  for (const r of rows) {
    const claimed = await LeadMention.updateOne({ _id: r._id, seenAt: null }, { $set: { seenAt: new Date() } });
    if (!claimed.modifiedCount) continue;
    n++;
    const u: any = await User.findById(userId).select('firstName lastName email').lean();
    await logOnLead(tenantId, leadId, userId, `${fullName(u)} saw the tag`, { mention: 'seen', mentionId: String(r._id) });
  }
  return n;
}

export async function listMine(tenantId: string, userId: string, box: 'to' | 'from', status: 'open' | 'done' | 'all') {
  const q: any = { tenantId: oid(tenantId), [box === 'from' ? 'fromUser' : 'toUser']: oid(userId) };
  if (status !== 'all') q.status = status;
  const rows = await LeadMention.find(q).sort(status === 'open' ? { createdAt: 1 } : { createdAt: -1 }).limit(300).populate(POP).lean();
  return rows.map(shape);
}

export async function counts(tenantId: string, userId: string) {
  const [toMe, fromMe] = await Promise.all([
    LeadMention.countDocuments({ tenantId: oid(tenantId), toUser: oid(userId), status: 'open' }),
    LeadMention.countDocuments({ tenantId: oid(tenantId), fromUser: oid(userId), status: 'open' }),
  ]);
  return { toMe, fromMe };
}

/** Everyone's tags (admins): filter by person (tagged or tagger), status and dates (YYYY-MM-DD, IST). */
export async function listAll(tenantId: string, f: { userId?: string; status?: string; from?: string; to?: string }) {
  const q: any = { tenantId: oid(tenantId) };
  if (validId(f.userId)) q.$or = [{ toUser: oid(f.userId!) }, { fromUser: oid(f.userId!) }];
  if (f.status === 'open' || f.status === 'done') q.status = f.status;
  const day = (s?: string) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '');
  if (day(f.from) || day(f.to)) {
    q.createdAt = {};
    if (day(f.from)) q.createdAt.$gte = new Date(`${day(f.from)}T00:00:00+05:30`);
    if (day(f.to)) q.createdAt.$lte = new Date(`${day(f.to)}T23:59:59.999+05:30`);
  }
  const rows = await LeadMention.find(q).sort({ createdAt: -1 }).limit(500).populate(POP).lean();
  return rows.map(shape);
}

// ── Reply / done ─────────────────────────────────────────────────────────────

async function loadFor(tenantId: string, id: string, userId: string, isAdmin: boolean) {
  if (!validId(id)) throw new MentionError('Tag not found', 404);
  const m: any = await LeadMention.findOne({ _id: oid(id), tenantId: oid(tenantId) });
  if (!m) throw new MentionError('Tag not found', 404);
  const me = String(userId);
  const side = String(m.toUser) === me ? 'to' : String(m.fromUser) === me ? 'from' : isAdmin ? 'admin' : null;
  if (!side) throw new MentionError('Only the person tagged, the person who tagged, or an admin can do this', 403);
  return { m, side };
}

export async function reply(tenantId: string, id: string, userId: string, text: string, isAdmin: boolean) {
  const body = String(text || '').trim();
  if (!body) throw new MentionError('Write a reply');
  const { m, side } = await loadFor(tenantId, id, userId, isAdmin);
  const now = new Date();
  const $set: any = {};
  if (side === 'to') { $set.lastReplyByToAt = now; if (!m.seenAt) $set.seenAt = now; }
  await LeadMention.updateOne({ _id: m._id }, { $push: { replies: { by: oid(userId), text: body.slice(0, 2000), at: now } }, ...(Object.keys($set).length ? { $set } : {}) });
  const me: any = await User.findById(userId).select('firstName lastName email').lean();
  const myName = fullName(me);
  await logOnLead(tenantId, String(m.leadId), userId, `${myName} replied on the tag: ${snippet(body, 400)}`, { mention: 'replied', mentionId: String(m._id) });
  const others = [String(m.fromUser), String(m.toUser)].filter((u) => u !== String(userId));
  for (const u of Array.from(new Set(others))) {
    await tell.send(alertFor(tenantId, u, 'mention_reply', String(m.leadId),
      `💬 ${myName} replied on ${m.leadName || 'a lead'}`, `"${snippet(body)}"`, `${myName} replied on the lead ${m.leadName || ''}: ${snippet(body, 80)}`));
  }
  return shape(await LeadMention.findById(m._id).populate(POP).lean());
}

export async function markDone(tenantId: string, id: string, userId: string, note: string, isAdmin: boolean) {
  const { m } = await loadFor(tenantId, id, userId, isAdmin);
  if (m.status === 'done') return shape(await LeadMention.findById(m._id).populate(POP).lean());
  const now = new Date();
  const text = String(note || '').trim().slice(0, 2000);
  const claimed = await LeadMention.updateOne({ _id: m._id, status: 'open' }, { $set: { status: 'done', doneAt: now, doneBy: oid(userId), doneNote: text, ...(String(m.toUser) === String(userId) && !m.seenAt ? { seenAt: now } : {}) } });
  if (claimed.modifiedCount) {
    const me: any = await User.findById(userId).select('firstName lastName email').lean();
    const myName = fullName(me);
    await logOnLead(tenantId, String(m.leadId), userId, `${myName} marked the tag done${text ? `: ${snippet(text, 400)}` : ''}`, { mention: 'done', mentionId: String(m._id) });
    const others = [String(m.fromUser), String(m.toUser)].filter((u) => u !== String(userId));
    for (const u of Array.from(new Set(others))) {
      await tell.send(alertFor(tenantId, u, 'mention_done', String(m.leadId),
        `✅ ${myName} finished the tag on ${m.leadName || 'a lead'}`, text ? `"${snippet(text)}"` : 'Marked done.',
        `${myName} finished the tag on the lead ${m.leadName || ''}`));
    }
  }
  return shape(await LeadMention.findById(m._id).populate(POP).lean());
}

// ── Reminders (every minute, with the Lead Alerts jobs) ──────────────────────

export async function runMentionReminders(now = new Date()): Promise<{ remind: number; escalate: number }> {
  const out = { remind: 0, escalate: 0 };
  // 1 hour, no reply from the tagged person: remind them once.
  const due: any[] = await LeadMention.find({ status: 'open', lastReplyByToAt: null, remindedAt: null, createdAt: { $lte: new Date(now.getTime() - REMIND_AFTER_MS) } })
    .select('_id').limit(200).lean();
  for (const d of due) {
    const m: any = await LeadMention.findOneAndUpdate({ _id: d._id, remindedAt: null, status: 'open', lastReplyByToAt: null }, { $set: { remindedAt: now } }, { new: true }).populate('fromUser', 'firstName lastName email').populate('toUser', 'firstName lastName email').lean();
    if (!m || !m.toUser || !m.fromUser) continue;
    out.remind++;
    const tid = String(m.tenantId); const lid = String(m.leadId);
    await logOnLead(tid, lid, String(m.fromUser._id), `Reminder sent to ${fullName(m.toUser)} (no reply 1 hour after the tag)`, { mention: 'reminded', mentionId: String(m._id), system: true });
    await tell.send(alertFor(tid, String(m.toUser._id), 'mention_remind', lid,
      `⏰ Not answered yet: ${fullName(m.fromUser)}'s tag on ${m.leadName || 'a lead'}`, `"${snippet(m.text)}" Reply on the lead, or mark it done.`,
      `reminder, ${fullName(m.fromUser)} tagged you on the lead ${m.leadName || ''} an hour ago`));
  }
  // 24 hours and still open: tell the person who tagged, once.
  const old: any[] = await LeadMention.find({ status: 'open', escalatedAt: null, createdAt: { $lte: new Date(now.getTime() - ESCALATE_AFTER_MS) } })
    .select('_id').limit(200).lean();
  for (const d of old) {
    const m: any = await LeadMention.findOneAndUpdate({ _id: d._id, escalatedAt: null, status: 'open' }, { $set: { escalatedAt: now } }, { new: true }).populate('fromUser', 'firstName lastName email').populate('toUser', 'firstName lastName email').lean();
    if (!m || !m.toUser || !m.fromUser) continue;
    out.escalate++;
    const tid = String(m.tenantId); const lid = String(m.leadId);
    await logOnLead(tid, lid, String(m.fromUser._id), `Still open after 24 hours: ${fullName(m.fromUser)} was told`, { mention: 'escalated', mentionId: String(m._id), system: true });
    await tell.send(alertFor(tid, String(m.fromUser._id), 'mention_open', lid,
      `⚠️ ${fullName(m.toUser)} hasn't finished your tag on ${m.leadName || 'a lead'}`, `Tagged 24 hours ago: "${snippet(m.text)}"`,
      `${fullName(m.toUser)} has not finished your tag on the lead ${m.leadName || ''} from 24 hours ago`));
  }
  return out;
}
