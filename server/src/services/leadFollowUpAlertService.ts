import mongoose from 'mongoose';
import Lead from '../models/Lead';
import LeadStage from '../models/LeadStage';
import User from '../models/User';
import { SalesTeam } from '../models/SalesTeam';
import { LeadAlertMark, AlertStage } from '../models/LeadAlert';
import { milestoneFromLegacy } from '../config/leadMilestones';
import { Alert, LeadBrief, deliver, inQuietHours, settingsOf } from './leadAlertService';
import { savedOfficeHours } from './workflow/officeHoursStore';
import { dayWindow, localParts } from './workflow/officeHours';
import { istDay, istMinuteOfDay } from '../utils/istTime';

/**
 * FOLLOW-UP ALERTS (2026-12-24) — the lead's owner is told about their follow-ups:
 *
 *   Due soon   the follow-up is in the next N minutes (default 15)
 *   Overdue    the follow-up time passed N minutes ago (default 15) and nobody moved it
 *   Manager    still overdue after N minutes (default 60, off by default): the owner's sales-team manager
 *   Morning    once a working day at the set time: "N overdue, M due today"
 *
 * Bell + popup always (with sound if the sound switch is on); push / email / WhatsApp by the
 * follow-up switches (push on, email and WhatsApp off by default). Runs whatever the master
 * switch says. Nothing goes out in quiet hours: overdue ones are picked up when they end.
 *
 * Each follow-up time is alerted once per stage (LeadAlertMark keyed on the follow-up time), so a
 * follow-up moved to a new time is alerted again at its new time. Only open leads (not Lost /
 * Enrolled), only real owners (not the system counsellor or an inactive user), and only follow-ups
 * of the last 12 hours — older ones are in the morning list, not a flood of popups.
 */

const LOOKBACK_MS = 12 * 3_600_000;
const MORNING_WINDOW_MIN = 180;
const MAX_LIST = 3;

export const FOLLOWUP_DEFAULTS = {
  on: true,
  soonOn: true, soonMin: 15,
  overdueOn: true, overdueAfterMin: 15,
  morningOn: true, morningAt: '09:30',
  managerOn: false, managerAfterMin: 60,
  push: true, email: false, whatsapp: false,
};
export type FollowUpSettings = typeof FOLLOWUP_DEFAULTS & { onAt?: Date };

/** Settings saved before follow-up alerts existed have no `followUps`: the defaults apply. */
export const followUpsOf = (s: any): FollowUpSettings => ({ ...FOLLOWUP_DEFAULTS, ...(s?.followUps || {}) });

const toMin = (hhmm: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  return m ? Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2])) : -1;
};
const clock = (d: Date) => new Date(d).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
const ago = (d: Date, now: Date) => {
  const m = Math.max(1, Math.round((now.getTime() - new Date(d).getTime()) / 60_000));
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const h = Math.round(m / 60);
  return `${h} hour${h === 1 ? '' : 's'} ago`;
};
const names = (ls: { name: string }[]) => {
  const shown = ls.slice(0, MAX_LIST).map((l) => l.name).join(', ');
  return ls.length > MAX_LIST ? `${shown} and ${ls.length - MAX_LIST} more` : shown;
};

interface FuBrief extends LeadBrief { dueAt: Date }
const fuBrief = (l: any): FuBrief => ({ _id: String(l._id), name: l.name || 'Lead', course: (l.courseInterest || [])[0] || '', dueAt: l.nextFollowUp });

// ── What each alert says ────────────────────────────────────────────────────

export function soonAlert(tenantId: string, userId: string, ls: FuBrief[], now: Date): Alert {
  const one = ls.length === 1; const l = ls[0];
  const inMin = Math.max(1, Math.round((new Date(l.dueAt).getTime() - now.getTime()) / 60_000));
  return {
    tenantId, userId, stage: 'fu_soon', leadIds: ls.map((x) => x._id),
    title: one ? `⏰ Follow-up in ${inMin} min: ${l.name}` : `⏰ ${ls.length} follow-ups due soon`,
    body: one ? `Due at ${clock(l.dueAt)}${l.course ? ` · ${l.course}` : ''}. Call them and log it on the lead.` : `${names(ls)}. Call them and log each one.`,
    link: one ? `/leads/${l._id}` : '/follow-up-queue',
    waLine: one ? `your follow-up with ${l.name} is due at ${clock(l.dueAt)}` : `${ls.length} follow-ups are due soon (${names(ls)})`,
  };
}

export function overdueAlert(tenantId: string, userId: string, ls: FuBrief[], now: Date): Alert {
  const one = ls.length === 1; const l = ls[0];
  return {
    tenantId, userId, stage: 'fu_overdue', leadIds: ls.map((x) => x._id),
    title: one ? `🔴 Follow-up overdue: ${l.name}` : `🔴 ${ls.length} follow-ups overdue`,
    body: one
      ? `It was due at ${clock(l.dueAt)} (${ago(l.dueAt, now)}). Call now and log it, or set a new follow-up date.`
      : `${names(ls)}. Call them now, or set new follow-up dates.`,
    link: one ? `/leads/${l._id}` : '/follow-up-queue',
    waLine: one ? `your follow-up with ${l.name} is overdue, it was due at ${clock(l.dueAt)}` : `${ls.length} of your follow-ups are overdue (${names(ls)})`,
  };
}

export function fuManagerAlert(tenantId: string, managerId: string, ls: (FuBrief & { ownerName: string })[], now: Date): Alert {
  const one = ls.length === 1; const l = ls[0];
  const byOwner = new Map<string, string[]>();
  for (const x of ls) byOwner.set(x.ownerName, [...(byOwner.get(x.ownerName) || []), x.name]);
  const list = Array.from(byOwner.entries()).map(([o, n]) => `${o}: ${n.slice(0, MAX_LIST).join(', ')}${n.length > MAX_LIST ? ` +${n.length - MAX_LIST}` : ''}`).join(' · ');
  return {
    tenantId, userId: managerId, stage: 'fu_manager', leadIds: ls.map((x) => x._id),
    title: one ? `⚠️ ${l.ownerName}'s follow-up with ${l.name} is overdue` : `⚠️ ${ls.length} follow-ups overdue in your team`,
    body: one ? `It was due at ${clock(l.dueAt)} (${ago(l.dueAt, now)}) and is still not done.` : `${list}. Still not done.`,
    link: one ? `/leads/${l._id}` : '/my-team',
    waLine: one ? `${l.ownerName}'s follow-up with ${l.name} is overdue since ${clock(l.dueAt)}` : `${ls.length} follow-ups in your team are overdue (${list})`,
  };
}

export function morningAlert(tenantId: string, userId: string, overdue: number, dueToday: number): Alert {
  const parts = [dueToday ? `${dueToday} due today` : '', overdue ? `${overdue} overdue` : ''].filter(Boolean).join(', ');
  return {
    tenantId, userId, stage: 'fu_morning', leadIds: [],
    title: `🌅 Your follow-ups today: ${parts}`,
    body: overdue ? 'Open your follow-up queue and start with the overdue ones.' : 'Open your follow-up queue to see them in order.',
    link: '/follow-up-queue',
    waLine: `you have ${parts} follow-up${overdue + dueToday === 1 ? '' : 's'}`,
  };
}

// ── The job ─────────────────────────────────────────────────────────────────

/** Once only per lead + follow-up time + stage, across runs and API instances. */
async function claim(leadId: any, at: Date, stage: AlertStage): Promise<boolean> {
  try { await LeadAlertMark.create({ leadId, assignedAt: at, stage }); return true; } catch (e: any) { if (e?.code === 11000) return false; throw e; }
}

/** The institute's settings with the follow-up channel switches in place of the assignment ones. */
const fuDelivery = (s: any, fu: FollowUpSettings) => ({
  ...s, channels: { sound: s?.channels?.sound !== false, push: !!fu.push, email: !!fu.email, whatsapp: !!fu.whatsapp },
});

const fullName = (u: any) => `${u?.firstName || ''} ${u?.lastName || ''}`.trim() || 'Someone';

export async function runFollowUpAlertsFor(tenantId: string, now = new Date()) {
  const out = { soon: 0, overdue: 0, manager: 0, morning: 0 };
  const s = await settingsOf(tenantId);
  const fu = followUpsOf(s);
  if (!fu.on || inQuietHours(s, now)) return out;
  const tid = new mongoose.Types.ObjectId(String(tenantId));
  const send = fuDelivery(s, fu);

  const [stages, notReal] = await Promise.all([
    LeadStage.find({ tenantId: tid }).select('milestone category isLostStage').lean(),
    User.find({ tenantId: tid, $or: [{ isSystemUser: true }, { isActive: false }] }).distinct('_id'),
  ]);
  const closed = stages.filter((x: any) => ['lost', 'enrolled'].includes(milestoneFromLegacy(x) as string)).map((x: any) => x._id);
  const open: any = { tenantId: tid, archivedAt: null, assignedTo: { $nin: [null, ...notReal] }, stageId: { $nin: closed } };
  const floor = Math.max(now.getTime() - LOOKBACK_MS, fu.onAt ? new Date(fu.onAt).getTime() : 0);
  const pick = 'name courseInterest assignedTo nextFollowUp';

  const byOwner = async (rows: any[], stage: AlertStage) => {
    const m = new Map<string, FuBrief[]>();
    for (const l of rows) {
      if (!(await claim(l._id, l.nextFollowUp, stage))) continue;
      m.set(String(l.assignedTo), [...(m.get(String(l.assignedTo)) || []), fuBrief(l)]);
    }
    return m;
  };

  if (fu.soonOn) {
    const rows = await Lead.find({ ...open, nextFollowUp: { $gt: now, $lte: new Date(now.getTime() + fu.soonMin * 60_000) } })
      .select(pick).sort({ nextFollowUp: 1 }).limit(500).lean();
    for (const [owner, ls] of await byOwner(rows, 'fu_soon')) { await deliver(soonAlert(String(tenantId), owner, ls, now), send, now); out.soon++; }
  }

  if (fu.overdueOn) {
    const upper = now.getTime() - fu.overdueAfterMin * 60_000;
    if (upper >= floor) {
      const rows = await Lead.find({ ...open, nextFollowUp: { $gte: new Date(floor), $lte: new Date(upper) } })
        .select(pick).sort({ nextFollowUp: 1 }).limit(500).lean();
      for (const [owner, ls] of await byOwner(rows, 'fu_overdue')) { await deliver(overdueAlert(String(tenantId), owner, ls, now), send, now); out.overdue++; }
    }
  }

  if (fu.managerOn) {
    const upper = now.getTime() - fu.managerAfterMin * 60_000;
    if (upper >= floor) {
      const rows = await Lead.find({ ...open, nextFollowUp: { $gte: new Date(floor), $lte: new Date(upper) } })
        .select(pick).sort({ nextFollowUp: 1 }).limit(500).lean();
      const due: any[] = [];
      for (const l of rows) if (await claim(l._id, l.nextFollowUp, 'fu_manager')) due.push(l);
      if (due.length) {
        const owners = Array.from(new Set(due.map((l) => String(l.assignedTo))));
        const [teams, people]: any[] = await Promise.all([
          SalesTeam.find({ tenantId: tid, active: true, memberIds: { $in: owners.map((o) => new mongoose.Types.ObjectId(o)) } }).select('managerId memberIds').lean(),
          User.find({ _id: { $in: owners } }).select('firstName lastName').lean(),
        ]);
        const nameOf = new Map<string, string>(people.map((u: any) => [String(u._id), fullName(u)]));
        const managerOf = new Map<string, string>();
        for (const t of teams) for (const mm of t.memberIds || []) managerOf.set(String(mm), String(t.managerId));
        const byManager = new Map<string, (FuBrief & { ownerName: string })[]>();
        for (const l of due) {
          const mgr = managerOf.get(String(l.assignedTo));
          // No team manager, or the owner is the manager: nobody else to tell.
          if (!mgr || mgr === String(l.assignedTo)) continue;
          byManager.set(mgr, [...(byManager.get(mgr) || []), { ...fuBrief(l), ownerName: nameOf.get(String(l.assignedTo)) || 'Someone' }]);
        }
        for (const [mgr, ls] of byManager) { await deliver(fuManagerAlert(String(tenantId), mgr, ls, now), send, now); out.manager++; }
      }
    }
  }

  if (fu.morningOn) {
    const at = toMin(fu.morningAt);
    const m = istMinuteOfDay(now);
    let workingDay = true;
    const oh = await savedOfficeHours(String(tenantId));
    if (oh) { const p = localParts(now, oh.timezone); workingDay = !!dayWindow(oh, p.y, p.m, p.d); }
    if (at >= 0 && m >= at && m < at + MORNING_WINDOW_MIN && workingDay) {
      const day = istDay(now);
      const dayStart = new Date(`${day}T00:00:00+05:30`);
      const tomorrow = new Date(dayStart.getTime() + 86_400_000);
      const rows: any[] = await Lead.aggregate([
        { $match: { ...open, nextFollowUp: { $lt: tomorrow } } },
        { $group: { _id: '$assignedTo', overdue: { $sum: { $cond: [{ $lt: ['$nextFollowUp', now] }, 1, 0] } }, due: { $sum: { $cond: [{ $gte: ['$nextFollowUp', now] }, 1, 0] } } } },
      ]);
      for (const r of rows) {
        if (!r._id || !(r.overdue + r.due)) continue;
        if (!(await claim(r._id, dayStart, 'fu_morning'))) continue;
        await deliver(morningAlert(String(tenantId), String(r._id), r.overdue, r.due), send, now);
        out.morning++;
      }
    }
  }
  return out;
}

/** Every institute with a lead pipeline. Called once a minute from runLeadAlertJobs. */
export async function runFollowUpAlerts(now = new Date()): Promise<void> {
  const tenants: any[] = await LeadStage.distinct('tenantId');
  for (const t of tenants) {
    try { await runFollowUpAlertsFor(String(t), now); } catch (e: any) { console.error('[lead-alerts] follow-up alerts failed', String(t), e?.message); }
  }
}
