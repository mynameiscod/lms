/**
 * The "System" counsellor (owner decision 2026-12-18).
 *
 * Some leads nobody should work — e.g. people only "Looking for placements". They are handed to a
 * per-institute account named "System" so they leave every counsellor's list and follow-up queue:
 *  - by hand: pick "System" in any assign dialog;
 *  - automatically: a sub-stage with "Hand to System counsellor" switched on (Pipeline settings).
 *
 * The account cannot log in (isActive false), so the reports, round robin and alerts that already
 * skip switched-off people skip it too. Handing a lead over closes its open follow-ups. When such a
 * lead enquires again it goes to a real counsellor as a fresh lead (leadComebackService).
 */
import crypto from 'crypto';
import mongoose from 'mongoose';
import User from '../models/User';
import Lead from '../models/Lead';
import { closeOpenFollowUps } from './leadFollowUpService';

export const SYSTEM_FIRST_NAME = 'System';
export const SYSTEM_LAST_NAME = 'Counsellor';
export const SYSTEM_NOTE = 'Closed: the lead was handed to the System counsellor';

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const cache = new Map<string, string>();

/** The institute's System counsellor id, created the first time it is needed. */
export async function systemCounsellorId(tenantId: string): Promise<string> {
  const key = String(tenantId);
  const hit = cache.get(key);
  if (hit) return hit;
  let u: any = await User.findOne({ tenantId: oid(key), isSystemUser: true }).select('_id').lean();
  if (!u) {
    try {
      u = await User.create({
        tenantId: oid(key), isSystemUser: true, isActive: false,
        firstName: SYSTEM_FIRST_NAME, lastName: SYSTEM_LAST_NAME, role: 'STAFF',
        email: `system-counsellor-${key}@system.invalid`,
        password: crypto.randomBytes(32).toString('hex'),
      });
    } catch (e: any) {
      // Two requests raced to create it: use the one that won.
      u = await User.findOne({ tenantId: oid(key), isSystemUser: true }).select('_id').lean();
      if (!u) throw e;
    }
  }
  const id = String(u._id);
  cache.set(key, id);
  return id;
}

/** Is this user the institute's System counsellor? */
export async function isSystemCounsellor(tenantId: string, userId: any): Promise<boolean> {
  if (!userId || !mongoose.Types.ObjectId.isValid(String(userId))) return false;
  const known = cache.get(String(tenantId));
  if (known) return known === String(userId);
  return !!(await User.exists({ _id: oid(userId), tenantId: oid(tenantId), isSystemUser: true }));
}

/** Leads just given to System: no next call, open follow-ups closed. */
export async function afterHandedToSystem(tenantId: string, leadIds: any[]): Promise<void> {
  if (!leadIds.length) return;
  await Lead.updateMany({ _id: { $in: leadIds.map(oid) }, tenantId: oid(tenantId) }, { $set: { nextFollowUp: null } });
  for (const id of leadIds) {
    await closeOpenFollowUps(tenantId, id, null, SYSTEM_NOTE).catch((e: any) => console.error('[system-counsellor] closing follow-ups failed:', e?.message));
  }
}

/** For tests. */
export function forgetSystemCounsellors() { cache.clear(); }
