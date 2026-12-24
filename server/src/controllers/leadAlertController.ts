import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../types';
import { permissionsOf } from '../middleware/roleGuard';
import User from '../models/User';
import WhatsAppTemplate from '../models/WhatsAppTemplate';
import WhatsAppMessageLog from '../models/WhatsAppMessageLog';
import { LeadAlertSetting, LeadAlertPerson, PushDevice, LeadAlertLog } from '../models/LeadAlert';
import { listCounsellors, isCounsellor } from '../services/leadCounsellorService';
import { SalesTeam } from '../models/SalesTeam';
import { templateShape } from '../services/whatsAppTemplateService';
import { normalizeLeadPhone } from '../utils/leadPhone';
import { istRange } from '../utils/istTime';
import * as alerts from '../services/leadAlertService';
import { followUpsOf } from '../services/leadFollowUpAlertService';

/**
 * /lead-alerts — Lead Alerts over HTTP. The rules are in services/leadAlertService.ts.
 *   Admin (super admin, or manage_lead_alerts — an institute admin has it by default):
 *     GET/PUT /settings, PUT /people/:userId, GET /log, POST /test
 *   Anyone on staff, for themselves: GET /me, POST /push, DELETE /push
 */

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const tid = (req: AuthenticatedRequest) => String(req.tenantId || (req.user as any)?.tenantId);
const fail = (res: Response, code: number, message: string) => res.status(code).json({ success: false, message });

async function isAlertAdmin(req: AuthenticatedRequest): Promise<boolean> {
  const u: any = req.user;
  if (!u) return false;
  if (u.role === 'SUPER_ADMIN') return true;
  return (await permissionsOf(u)).includes('manage_lead_alerts');
}
const admin = (fn: (req: AuthenticatedRequest, res: Response) => Promise<any>) => async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!(await isAlertAdmin(req))) return fail(res, 403, 'Only an admin with the Lead Alerts permission can do this.');
    await fn(req, res);
  } catch (e: any) {
    console.error('[lead-alerts]', e);
    fail(res, 500, e?.message || 'Something went wrong');
  }
};
const self = (fn: (req: AuthenticatedRequest, res: Response) => Promise<any>) => async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user || req.user.role === 'STUDENT') return fail(res, 403, 'Staff only');
    await fn(req, res);
  } catch (e: any) {
    console.error('[lead-alerts]', e);
    fail(res, 500, e?.message || 'Something went wrong');
  }
};

const HHMM = /^([01]?\d|2[0-3]):[0-5]\d$/;
const int = (v: any, lo: number, hi: number, dflt: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

/** What the settings screen shows. */
async function screen(tenantId: string) {
  const [s, templates, counsellors, usage] = await Promise.all([
    alerts.settingsOf(tenantId),
    WhatsAppTemplate.find({ tenantId: oid(tenantId), category: { $ne: 'AUTHENTICATION' } }).select('name language category status body buttons header').sort({ name: 1 }).lean(),
    listCounsellors(tenantId),
    alerts.whatsAppUsage(tenantId),
  ]);
  const ids = counsellors.map((c: any) => oid(c._id));
  const [users, people, devices]: any[] = await Promise.all([
    User.find({ _id: { $in: ids } }).select('phone').lean(),
    LeadAlertPerson.find({ tenantId: oid(tenantId), userId: { $in: ids } }).lean(),
    PushDevice.aggregate([{ $match: { userId: { $in: ids } } }, { $group: { _id: '$userId', n: { $sum: 1 } } }]),
  ]);
  const phoneOf = new Map(users.map((u: any) => [String(u._id), u.phone || '']));
  const personOf = new Map(people.map((p: any) => [String(p.userId), p]));
  const devicesOf = new Map(devices.map((d: any) => [String(d._id), d.n]));
  return {
    settings: { ...s, followUps: followUpsOf(s) },
    usage: { ...usage, limit: s.whatsapp?.monthlyLimit ?? 0, month: alerts.monthStart().toISOString() },
    templates: templates.map((t: any) => {
      const sh = templateShape(t);
      return { _id: String(t._id), name: t.name, language: t.language, category: t.category, status: t.status, body: t.body, variables: sh.bodyVarCount, urlButton: sh.urlButtonIndex >= 0 };
    }),
    counsellors: counsellors.map((c: any) => {
      const p: any = personOf.get(c._id);
      return {
        _id: c._id, name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email, email: c.email, roleName: c.roleName,
        profilePhone: phoneOf.get(c._id) || '', whatsapp: p?.whatsapp || '', whatsappOff: !!p?.whatsappOff,
        devices: devicesOf.get(c._id) || 0,
      };
    }),
  };
}

export const getSettings = admin(async (req, res) => {
  res.json({ success: true, data: await screen(tid(req)) });
});

export const saveSettings = admin(async (req, res) => {
  const b = req.body || {};
  const t = tid(req);
  const cur: any = await alerts.settingsOf(t);
  const ch = b.channels || {};
  const wa = b.whatsapp || {};
  const es = b.escalation || {};
  const q = b.quiet || {};
  const next: any = {
    enabled: !!b.enabled,
    channels: { sound: !!ch.sound, push: !!ch.push, email: !!ch.email, whatsapp: !!ch.whatsapp },
    whatsapp: {
      templateId: wa.templateId && mongoose.isValidObjectId(wa.templateId) ? oid(wa.templateId) : null,
      monthlyLimit: int(wa.monthlyLimit, 0, 1_000_000, 1000),
      onEscalations: !!wa.onEscalations,
      pricePerMessage: Math.min(100, Math.max(0, Math.round((Number(wa.pricePerMessage) || 0) * 1000) / 1000)),
    },
    escalation: {
      remindOn: !!es.remindOn, remindAfterMin: int(es.remindAfterMin, 5, 1440, 30),
      managerOn: !!es.managerOn, managerAfterMin: int(es.managerAfterMin, 5, 1440, 60),
      reassignOn: !!es.reassignOn,
    },
    quiet: { on: !!q.on, start: HHMM.test(q.start) ? q.start : '21:00', end: HHMM.test(q.end) ? q.end : '08:00' },
    replies: { on: b.replies && typeof b.replies === 'object' ? b.replies.on !== false : cur.replies?.on !== false },
    updatedBy: oid(req.user!.id),
  };
  // Follow-up alerts: missing from older screens = keep what is saved.
  const prevFu = followUpsOf(cur);
  const f = b.followUps && typeof b.followUps === 'object' ? b.followUps : prevFu;
  next.followUps = {
    on: !!f.on,
    soonOn: !!f.soonOn, soonMin: int(f.soonMin, 5, 120, 15),
    overdueOn: !!f.overdueOn, overdueAfterMin: int(f.overdueAfterMin, 0, 1440, 15),
    morningOn: !!f.morningOn, morningAt: HHMM.test(f.morningAt) ? f.morningAt : '09:30',
    managerOn: !!f.managerOn, managerAfterMin: int(f.managerAfterMin, 15, 1440, 60),
    push: !!f.push, email: !!f.email, whatsapp: !!f.whatsapp,
    // Switched on now (or never stamped): follow-ups missed before this moment are never alerted.
    onAt: f.on && (!prevFu.on || !prevFu.onAt) ? new Date() : prevFu.onAt,
  };
  if (next.followUps.managerOn && next.followUps.overdueOn && next.followUps.managerAfterMin <= next.followUps.overdueAfterMin) {
    return fail(res, 400, 'Tell the manager later than the overdue alert: the manager time must be more minutes than the overdue time.');
  }
  if (next.escalation.remindOn && next.escalation.managerOn && next.escalation.managerAfterMin <= next.escalation.remindAfterMin) {
    return fail(res, 400, 'Tell the manager later than the reminder: the manager time must be more minutes than the reminder time.');
  }
  if (next.quiet.on && next.quiet.start === next.quiet.end) return fail(res, 400, 'Quiet hours need a different start and end time.');
  if (next.channels.whatsapp || next.followUps.whatsapp) {
    if (!next.whatsapp.templateId) return fail(res, 400, 'Pick the WhatsApp template first (it must be approved by Meta).');
    const tpl: any = await WhatsAppTemplate.findOne({ _id: next.whatsapp.templateId, tenantId: oid(t) }).select('status name').lean();
    if (!tpl) return fail(res, 400, 'That WhatsApp template no longer exists.');
    if (tpl.status !== 'APPROVED') return fail(res, 400, `Template "${tpl.name}" is ${tpl.status}. Only an approved template can send.`);
  }
  // The moment it is switched on: escalations only look at leads assigned from now, never old ones.
  if (next.enabled && !cur.enabled) next.enabledAt = new Date();
  await LeadAlertSetting.updateOne({ tenantId: oid(t) }, { $set: next, $setOnInsert: { tenantId: oid(t) } }, { upsert: true, runValidators: true });
  res.json({ success: true, message: next.enabled ? 'Saved. Lead alerts are ON.' : 'Saved. Lead alerts are OFF.', data: await screen(t) });
});

export const savePerson = admin(async (req, res) => {
  const t = tid(req);
  const userId = String(req.params.userId);
  if (!mongoose.isValidObjectId(userId)) return fail(res, 400, 'Bad person');
  const u: any = await User.findOne({ _id: userId, tenantId: oid(t) }).select('_id').lean();
  if (!u) return fail(res, 404, 'Person not found');
  const set: any = {};
  if (req.body?.whatsapp !== undefined) {
    const raw = String(req.body.whatsapp || '').trim();
    if (raw) {
      const n = normalizeLeadPhone(raw);
      if (!n.ok) return fail(res, 400, `"${raw}" is not a mobile number we can message. Use 10 digits, or +country code.`);
      set.whatsapp = n.phone;
    } else set.whatsapp = '';
  }
  if (req.body?.whatsappOff !== undefined) set.whatsappOff = !!req.body.whatsappOff;
  await LeadAlertPerson.updateOne({ tenantId: oid(t), userId: oid(userId) }, { $set: set }, { upsert: true });
  res.json({ success: true, data: await LeadAlertPerson.findOne({ tenantId: oid(t), userId: oid(userId) }).lean() });
});

const STAGE_LABEL: Record<string, string> = {
  assigned: 'New lead', remind: 'Reminder', manager: 'Manager alert', summary: 'After quiet hours', test: 'Test', limit: 'Limit reached', reply: 'WhatsApp reply',
  fu_soon: 'Follow-up due soon', fu_overdue: 'Follow-up overdue', fu_manager: 'Overdue, manager told', fu_morning: 'Morning follow-ups',
};

export const getLog = admin(async (req, res) => {
  const t = tid(req);
  const { start, end, fromDay, toDay } = istRange(String(req.query.from || ''), String(req.query.to || ''));
  const q: any = { tenantId: oid(t), createdAt: { $gte: start, $lte: end } };
  if (req.query.userId && mongoose.isValidObjectId(String(req.query.userId))) q.userId = oid(req.query.userId);
  if (['inapp', 'push', 'email', 'whatsapp'].includes(String(req.query.channel))) q.channel = String(req.query.channel);
  if (['sent', 'failed', 'held', 'skipped', 'released'].includes(String(req.query.status))) q.status = String(req.query.status);
  if (STAGE_LABEL[String(req.query.stage)]) q.stage = String(req.query.stage);
  const page = int(req.query.page, 1, 10_000, 1);
  const limit = 50;
  const [rows, total, counts]: any[] = await Promise.all([
    LeadAlertLog.find(q).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    LeadAlertLog.countDocuments(q),
    LeadAlertLog.aggregate([{ $match: q }, { $group: { _id: { channel: '$channel', status: '$status' }, n: { $sum: 1 }, cost: { $sum: '$cost' } } }]),
  ]);
  const users: any[] = await User.find({ _id: { $in: Array.from(new Set(rows.map((r: any) => String(r.userId)))) } }).select('firstName lastName email').lean();
  const nameOf = new Map(users.map((u) => [String(u._id), `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email]));
  const wamids = rows.map((r: any) => r.wamid).filter(Boolean);
  const wa: any[] = wamids.length ? await WhatsAppMessageLog.find({ wamid: { $in: wamids } }).select('wamid status').lean() : [];
  const waStatus = new Map(wa.map((w) => [w.wamid, w.status]));
  res.json({
    success: true,
    data: {
      from: fromDay, to: toDay, page, pages: Math.max(1, Math.ceil(total / limit)), total,
      counts: counts.map((c: any) => ({ channel: c._id.channel, status: c._id.status, n: c.n, cost: Math.round(c.cost * 100) / 100 })),
      rows: rows.map((r: any) => ({
        _id: String(r._id), at: r.createdAt, person: nameOf.get(String(r.userId)) || 'Removed user', userId: String(r.userId),
        stage: r.stage, stageLabel: STAGE_LABEL[r.stage] || r.stage, channel: r.channel, status: r.status,
        delivery: r.wamid ? waStatus.get(r.wamid) || 'accepted' : undefined,
        title: r.title, link: r.link, to: r.to, error: r.error, cost: r.cost || 0, releasedAt: r.releasedAt,
      })),
    },
  });
});

/** The admin tries it on themselves: every channel that is switched on, now (master switch and quiet hours ignored). */
export const sendTest = admin(async (req, res) => {
  const t = tid(req);
  const s = await alerts.settingsOf(t);
  const a: alerts.Alert = {
    tenantId: t, userId: String(req.user!.id), stage: 'test', leadIds: [],
    title: '📞 Test: new lead assigned', body: 'This is how a lead alert reaches you. Nothing was assigned.', link: '/follow-up-queue',
    waLine: 'this is a test lead alert, nothing was assigned',
  };
  const since = new Date();
  await alerts.deliver(a, s, new Date(), { test: true });
  const rows: any[] = await LeadAlertLog.find({ tenantId: oid(t), userId: oid(req.user!.id), stage: 'test', createdAt: { $gte: new Date(since.getTime() - 1000) } }).lean();
  res.json({ success: true, data: rows.map((r) => ({ channel: r.channel, status: r.status, error: r.error, to: r.to })) });
});

// ── For the signed-in person ────────────────────────────────────────────────

export const me = self(async (req, res) => {
  const t = tid(req);
  const s = await alerts.settingsOf(t);
  const uid = String(req.user!.id);
  const [keys, devices, counsellor, manager] = await Promise.all([
    alerts.vapidKeys(), PushDevice.countDocuments({ userId: oid(uid) }),
    isCounsellor(t, uid), SalesTeam.exists({ tenantId: oid(t), managerId: oid(uid), active: true }),
  ]);
  res.json({
    success: true,
    // `counsellor`: someone who gets lead alerts (can be assigned leads, or manages a sales team), so is asked to allow push.
    data: { enabled: !!s.enabled, sound: !!s.enabled && !!s.channels?.sound, push: !!s.enabled && !!s.channels?.push, publicKey: keys.publicKey, devices, counsellor: counsellor || !!manager },
  });
});

export const subscribe = self(async (req, res) => {
  const { endpoint, keys, device } = req.body || {};
  if (!/^https:\/\//i.test(String(endpoint || '')) || !keys?.p256dh || !keys?.auth) return fail(res, 400, 'Bad subscription');
  await PushDevice.updateOne(
    { endpoint: String(endpoint) },
    { $set: { tenantId: oid(tid(req)), userId: oid(req.user!.id), p256dh: String(keys.p256dh), auth: String(keys.auth), device: String(device || '').slice(0, 120), failures: 0 } },
    { upsert: true },
  );
  res.json({ success: true, data: { devices: await PushDevice.countDocuments({ userId: oid(req.user!.id) }) } });
});

export const unsubscribe = self(async (req, res) => {
  const endpoint = String(req.body?.endpoint || '');
  if (endpoint) await PushDevice.deleteOne({ endpoint, userId: oid(req.user!.id) });
  res.json({ success: true });
});
