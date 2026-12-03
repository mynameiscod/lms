import mongoose from 'mongoose';
import { WorkflowSettings } from '../../models/Workflow';
import { OfficeHours, DEFAULT_OFFICE_HOURS } from './officeHours';

/**
 * The office hours an institute SAVED (Workflows → Office hours), or null.
 *
 * Deliberately not the defaults: the engine falls back to Mon–Sat 9:30–6:30 for its own decisions, but
 * counsellor timers (first-contact task, "no call yet" note, speed to call) only bend around office
 * hours an institute actually set and left switched on — an institute that never opened that screen
 * keeps exactly the numbers it had. Its own small module so lead services can use it without loading
 * the workflow engine.
 */
const cache = new Map<string, { at: number; v: OfficeHours | null }>();

export async function savedOfficeHours(tenantId: string): Promise<OfficeHours | null> {
  if (!tenantId || !mongoose.isValidObjectId(tenantId)) return null;
  const hit = cache.get(tenantId);
  if (hit && Date.now() - hit.at < 60_000) return hit.v;
  const s: any = await WorkflowSettings.findOne({ tenantId: new mongoose.Types.ObjectId(tenantId) }).lean();
  const v: OfficeHours | null = s && s.enabled !== false
    ? { timezone: s.timezone || 'Asia/Kolkata', days: s.days || DEFAULT_OFFICE_HOURS.days, holidays: s.holidays || [], enabled: true }
    : null;
  cache.set(tenantId, { at: Date.now(), v });
  return v;
}

export const forgetSavedOfficeHours = (tenantId?: string) => { if (tenantId) cache.delete(tenantId); else cache.clear(); };
