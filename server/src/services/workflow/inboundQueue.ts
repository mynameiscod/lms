import mongoose from 'mongoose';
import WhatsAppChatMessage from '../../models/WhatsAppChatMessage';
import WhatsAppThread from '../../models/WhatsAppThread';
import { normalizeTo } from '../assessmentOtpService';
import { busySending, controlFor } from './control';

/**
 * Incoming WhatsApp messages wait in the database until the bots / workflows have dealt with them
 * (2026-12-05). The webhook saves the message, marks it pending and drains this number's queue:
 *   - one number is handled by one process at a time (a lock on its thread), oldest message first,
 *     so a burst of messages is answered in order and never twice;
 *   - with conversation control on, a number a workflow is still sending to (the welcome and its
 *     brochures) waits; the sweeper picks it up as soon as that run is done;
 *   - after a restart the sweeper finds what was still pending, so no message is lost.
 * The routing itself (workflows first, then the old bot) lives in the webhook controller.
 */

const oid = (id: any) => new mongoose.Types.ObjectId(String(id));
const LOCK_MS = 60_000;
/** Older than this and still not handled: dropped (an answer a day late would be odd). */
const EXPIRE_MS = 24 * 3600_000;

export interface QueuedInbound { text: string; name?: string; from: string; phoneNumberId: string; referral?: boolean }
type Router = (m: any) => Promise<void>;
let router: Router | null = null;
/** The controller hands over its routing function (lazy, so this file does not import the controller). */
export async function getRouter(): Promise<Router> {
  if (!router) router = (await import('../../controllers/whatsappWebhookController')).routeQueuedInbound;
  return router!;
}
/** Tests set their own routing. */
export const setRouter = (r: Router | null) => { router = r; };

export async function queueInbound(messageId: any, q: QueuedInbound): Promise<void> {
  await WhatsAppChatMessage.updateOne({ _id: messageId }, { $set: { bot: { status: 'pending', ...q, tries: 0, at: new Date() } } });
}

async function lock(tenantId: string, phone: string): Promise<boolean> {
  const now = new Date();
  const r = await WhatsAppThread.updateOne(
    { tenantId: oid(tenantId), phone, $or: [{ inboundLockUntil: null }, { inboundLockUntil: { $exists: false } }, { inboundLockUntil: { $lt: now } }] },
    { $set: { inboundLockUntil: new Date(now.getTime() + LOCK_MS) } },
  );
  return r.modifiedCount === 1;
}
const unlock = (tenantId: string, phone: string) => WhatsAppThread.updateOne({ tenantId: oid(tenantId), phone }, { $set: { inboundLockUntil: null } });

/** Handle this number's pending messages, oldest first. Returns how many were handled. */
export async function drainInbound(tenantId: string, rawPhone: string): Promise<number> {
  const phone = normalizeTo(rawPhone);
  if (!(await lock(tenantId, phone))) return 0; // another process is on it; the sweeper re-checks
  let done = 0;
  try {
    const route = await getRouter();
    for (let i = 0; i < 20; i++) {
      const m: any = await WhatsAppChatMessage.findOne({ tenantId: oid(tenantId), phone, direction: 'in', 'bot.status': 'pending' }).sort({ createdAt: 1, _id: 1 }).lean();
      if (!m) break;
      if (Date.now() - new Date(m.createdAt).getTime() > EXPIRE_MS) {
        await WhatsAppChatMessage.updateOne({ _id: m._id }, { $set: { 'bot.status': 'expired' } });
        continue;
      }
      // A workflow is still sending to them (e.g. the welcome's brochures): wait until it is done.
      if ((await controlFor(tenantId)).enabled && await busySending(tenantId, phone)) break;
      const claimed = await WhatsAppChatMessage.updateOne({ _id: m._id, 'bot.status': 'pending' }, { $set: { 'bot.status': 'processing', 'bot.at': new Date() }, $inc: { 'bot.tries': 1 } });
      if (!claimed.modifiedCount) continue;
      await WhatsAppThread.updateOne({ tenantId: oid(tenantId), phone }, { $set: { inboundLockUntil: new Date(Date.now() + LOCK_MS) } });
      try {
        await route(m);
      } catch (e: any) {
        console.error('[WA] could not handle an incoming message', String(m._id), e?.message);
      }
      await WhatsAppChatMessage.updateOne({ _id: m._id }, { $set: { 'bot.status': 'done' } });
      done++;
    }
  } finally {
    await unlock(tenantId, phone);
  }
  return done;
}

/**
 * The sweeper (every few seconds): numbers with pending messages are drained; a message stuck in
 * "processing" (the server stopped mid-way) is tried once more.
 */
export async function sweepInbound(limit = 50): Promise<number> {
  const stuckBefore = new Date(Date.now() - 5 * 60_000);
  await WhatsAppChatMessage.updateMany({ 'bot.status': 'processing', 'bot.at': { $lt: stuckBefore }, 'bot.tries': { $lt: 2 } }, { $set: { 'bot.status': 'pending' } });
  await WhatsAppChatMessage.updateMany({ 'bot.status': 'processing', 'bot.at': { $lt: stuckBefore }, 'bot.tries': { $gte: 2 } }, { $set: { 'bot.status': 'done' } });
  const rows = await WhatsAppChatMessage.aggregate([
    { $match: { 'bot.status': 'pending' } },
    { $group: { _id: { t: '$tenantId', p: '$phone' } } },
    { $limit: limit },
  ]);
  let n = 0;
  for (const r of rows) n += await drainInbound(String(r._id.t), r._id.p);
  return n;
}
