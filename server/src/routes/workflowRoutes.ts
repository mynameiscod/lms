import express, { Response } from 'express';
import mongoose from 'mongoose';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import { AuthenticatedRequest } from '../types';
import { Workflow, WorkflowRun, WorkflowSettings, WEEKDAYS } from '../models/Workflow';
import LeadStage from '../models/LeadStage';
import LeadSubStage from '../models/LeadSubStage';
import Lead from '../models/Lead';
import User from '../models/User';
import WhatsAppTemplate from '../models/WhatsAppTemplate';
import { cleanSteps, cleanTrigger, workflowProblems, treeOf } from '../services/workflow/shape';
import { flowOf } from '../services/workflow/graph';
import { fire, stopRuns, execute, forgetOfficeHours, officeHoursFor, stopForTakeover } from '../services/workflow/engine';
import { isOpen, nextOpening, describeOpening, validTimezone } from '../services/workflow/officeHours';
import { leadFilterOptions } from '../services/whatsAppTemplateService';
import { templateShape } from '../services/whatsAppTemplateShape';
import { getOldBots, setOldBots, SOURCE_LABELS } from '../services/workflow/oldBots';
import { windowOpen } from '../services/workflow/whatsapp';
import { controlFor, forgetControl, ownerOf, resumeChat } from '../services/workflow/control';
import WhatsAppThread from '../models/WhatsAppThread';
import { WebsiteCourse } from '../models/WebsiteBatch';
import { HrEnquiry } from '../models/AdmissionBot';
import { costReport, ratesFor } from '../services/workflow/costReport';
import { botSettingsView, saveBotSettings, botConfigFor, resetBotConversation } from '../services/workflow/admissionBot';
import { planTurn, freshMemory, detect } from '../services/workflow/admissionBotRules';
import { normalizeTo } from '../services/assessmentOtpService';
import { accessOfUser } from '../services/leadAccess';

/** Workflow Builder — mounted at /workflows. Admin only (manage_leads). */
const router = express.Router();
/**
 * Lead access "Only these campaigns" (an outside agency, services/leadAccess.ts): they see every
 * workflow, but create and change only their own, which run only for their leads (campaignLimit).
 * The institute-wide switches (bot, control, settings, costs, HR enquiries) are not theirs to touch.
 */
const isLimited = (req: AuthenticatedRequest) => !!(req as any).leadCampaignLimited;
const agencyGate = (req: AuthenticatedRequest, res: Response, next: () => void) => {
  if (!isLimited(req)) return next();
  const p = String(req.path || '');
  const instituteWide = /^\/(old-bots|settings|control|admission-bot)(\/|$)/.test(p) && req.method !== 'GET';
  if (instituteWide || p.startsWith('/hr-enquiries') || p.startsWith('/costs')) {
    return res.status(403).json({ success: false, code: 'LEAD_ACCESS', message: 'Your access covers your own leads and workflows only.' });
  }
  next();
};
const guard = [authMiddleware, tenantResolver, roleGuard(['manage_leads']), agencyGate];

async function limitOf(req: AuthenticatedRequest) {
  const u: any = await User.findById(req.user!.id).select('leadDataScope leadCampaigns customRoleId').lean();
  const a = await accessOfUser(u);
  return { by: new mongoose.Types.ObjectId(String(req.user!.id)), campaigns: a.campaigns || [], prefixes: a.prefixes || [] };
}
/** A campaign-limited person changes only the workflows they made. */
function mustOwn(req: AuthenticatedRequest, w: any) {
  if (isLimited(req) && String(w?.campaignLimit?.by || '') !== String(req.user!.id)) {
    throw bad('This workflow belongs to the institute — you can change only workflows you made.', 403);
  }
}
const tid = (req: AuthenticatedRequest) => new mongoose.Types.ObjectId(String(req.tenantId));
const fail = (res: Response, e: any, status = 500) => res.status(e?.status || status).json({ success: false, message: e?.message || 'Something went wrong' });
const bad = (message: string, status = 400) => Object.assign(new Error(message), { status });

function cleanSettings(raw: any) {
  const s = raw || {};
  return {
    sendWindow: s.sendWindow === 'office_hours' ? 'office_hours' : 'any',
    allowReentry: !!s.allowReentry,
    cooldownMinutes: Math.min(525600, Math.max(0, Math.round(Number(s.cooldownMinutes) || 0))),
    stopOnReply: !!s.stopOnReply,
    runWhenHumanTakenOver: !!s.runWhenHumanTakenOver,
    stopStageIds: (Array.isArray(s.stopStageIds) ? s.stopStageIds : []).filter((x: any) => mongoose.isValidObjectId(x)).map(String).slice(0, 30),
    stopSubStageIds: (Array.isArray(s.stopSubStageIds) ? s.stopSubStageIds : []).filter((x: any) => mongoose.isValidObjectId(x)).map(String).slice(0, 60),
    maxMessages: Math.min(100, Math.max(0, Math.round(Number(s.maxMessages) || 0))),
  };
}

const summary = (w: any, live: Record<string, number>) => ({
  _id: String(w._id), name: w.name, description: w.description, status: w.status, trigger: w.trigger,
  stepCount: flowOf(w).index.size, stats: w.stats, liveRuns: live[String(w._id)] || 0,
  updatedAt: w.updatedAt, activatedAt: w.activatedAt,
  limited: !!w.campaignLimit?.by,
});

/* ── Lists for the builder's dropdowns ─────────────────────────────────── */
router.get('/options', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const t = tid(req);
    const [filters, templates, users, courses, siteCourses] = await Promise.all([
      leadFilterOptions(String(t)),
      WhatsAppTemplate.find({ tenantId: t }).select('name language category status body header buttons').sort({ name: 1 }).lean(),
      User.find({ tenantId: t, role: { $in: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'MANAGER', 'INSTRUCTOR'] }, isActive: { $ne: false } }).select('firstName lastName email role').sort({ firstName: 1 }).limit(300).lean(),
      Lead.distinct('courseInterest', { tenantId: t }),
      WebsiteCourse.find({ tenantId: t }).sort({ order: 1, name: 1 }).select('key name site.title site.published site.brochureUrl').lean(),
    ]);
    const allStages = await LeadStage.find({ tenantId: t }).select('name order isActive').sort({ order: 1 }).lean();
    const allSubStages = await LeadSubStage.find({ tenantId: t }).select('name stageId order isActive').sort({ order: 1 }).lean();
    res.json({ success: true, data: {
      stages: allStages.map((s: any) => ({ _id: String(s._id), name: s.name, isActive: s.isActive !== false })),
      subStages: allSubStages.map((s: any) => ({ _id: String(s._id), name: s.name, stageId: String(s.stageId), isActive: s.isActive !== false })),
      sources: filters.sources.map((s) => s.source),
      templates: templates.map((x: any) => {
        const shape = templateShape(x);
        return { _id: String(x._id), name: x.name, language: x.language, category: x.category, status: x.status, body: x.body, variables: shape.bodyVarCount, hasUrlButton: shape.urlButtonIndex >= 0, headerFormat: shape.headerFormat, fileName: x.header?.fileName || '', hasDocument: !!x.header?.documentUrl };
      }),
      users: users.map((u: any) => ({ _id: String(u._id), name: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email, role: u.role })),
      courses: (courses as any[]).filter(Boolean).map(String).slice(0, 100),
      // Website Content → Courses, for "Send file / brochure": which have a brochure link.
      brochures: (siteCourses as any[]).map((x) => ({ key: x.key, name: x.site?.title || x.name, published: !!x.site?.published, url: x.site?.brochureUrl || '' })),
    } });
  } catch (e) { fail(res, e); }
});

/* ── Old automatic messages (qualification bot, source welcomes, stage drip) ── */
router.get('/old-bots', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: { ...(await getOldBots(String(req.tenantId))), sourceLabels: SOURCE_LABELS } }); } catch (e) { fail(res, e); }
});

router.put('/old-bots', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const b = req.body || {};
    const patch: { qualification?: boolean; welcome?: boolean; drip?: boolean } = {};
    if (typeof b.qualification === 'boolean') patch.qualification = b.qualification;
    if (b.welcome === false) patch.welcome = false;
    if (typeof b.drip === 'boolean') patch.drip = b.drip;
    res.json({ success: true, data: { ...(await setOldBots(String(req.tenantId), patch)), sourceLabels: SOURCE_LABELS } });
  } catch (e) { fail(res, e); }
});

/* ── Office hours ──────────────────────────────────────────────────────── */
router.get('/settings', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const oh = await officeHoursFor(String(req.tenantId));
    const now = new Date();
    res.json({ success: true, data: { ...oh, openNow: isOpen(now, oh), nextOpening: describeOpening(nextOpening(now, oh), now, oh.timezone) } });
  } catch (e) { fail(res, e); }
});

router.put('/settings', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const b = req.body || {};
    const timezone = validTimezone(String(b.timezone || '')) ? String(b.timezone) : 'Asia/Kolkata';
    const time = (v: any, d: string) => (/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(v || '')) ? String(v).padStart(5, '0') : d);
    const days: any = {};
    for (const d of WEEKDAYS) {
      const x = b.days?.[d] || {};
      days[d] = { open: !!x.open, start: time(x.start, '09:30'), end: time(x.end, '18:30') };
      if (days[d].open && days[d].end <= days[d].start) throw bad(`${d.toUpperCase()}: closing time must be after opening time`);
    }
    const holidays = (Array.isArray(b.holidays) ? b.holidays : [])
      .filter((h: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(h?.date || '')))
      .map((h: any) => ({ date: String(h.date), name: String(h.name || '').slice(0, 80) })).slice(0, 100);
    await WorkflowSettings.updateOne({ tenantId: tid(req) }, { $set: { timezone, days, holidays, enabled: b.enabled !== false, updatedBy: req.user!.id } }, { upsert: true });
    forgetOfficeHours(String(req.tenantId));
    const oh = await officeHoursFor(String(req.tenantId));
    const now = new Date();
    res.json({ success: true, data: { ...oh, openNow: isOpen(now, oh), nextOpening: describeOpening(nextOpening(now, oh), now, oh.timezone) } });
  } catch (e) { fail(res, e); }
});

/* ── Conversation control (services/workflow/control.ts) ───────────────── */
router.get('/control', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: await controlFor(String(req.tenantId)) }); } catch (e) { fail(res, e); }
});

router.put('/control', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const b = req.body || {};
    const cur = await controlFor(String(req.tenantId));
    const control = {
      enabled: typeof b.enabled === 'boolean' ? b.enabled : cur.enabled,
      paused: typeof b.paused === 'boolean' ? b.paused : cur.paused,
      maxPerEnquiry: b.maxPerEnquiry != null ? Math.min(100, Math.max(1, Math.round(Number(b.maxPerEnquiry) || 8))) : cur.maxPerEnquiry,
      enquiryResetDays: b.enquiryResetDays != null ? Math.min(90, Math.max(1, Math.round(Number(b.enquiryResetDays) || 7))) : cur.enquiryResetDays,
    };
    await WorkflowSettings.updateOne({ tenantId: tid(req) }, { $set: { control, updatedBy: req.user!.id } }, { upsert: true });
    forgetControl(String(req.tenantId));
    res.json({ success: true, data: control });
  } catch (e) { fail(res, e); }
});

/**
 * Chats automation touched lately (or that a person holds / that are stopped), each with its
 * owner: the workflow talking to them, a counsellor, stopped (limit reached), opted out…
 */
router.get('/conversations', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const t = tid(req);
    const control = await controlFor(String(req.tenantId));
    const since = new Date(Date.now() - 14 * 86400000);
    const rows: any[] = await WhatsAppThread.find({
      tenantId: t,
      $or: [{ 'automation.lastSentAt': { $gte: since } }, { 'automation.stoppedAt': { $ne: null } }, { 'automation.runId': { $ne: null } }, { botPaused: true, lastMessageAt: { $gte: since } }],
    }).sort({ lastMessageAt: -1 }).limit(Math.min(200, Number(req.query.limit) || 100))
      .select('phone contactName links lastMessageAt lastPreview botPaused automationOptOutAt automation').lean();
    const data = [];
    for (const r of rows) {
      const o = await ownerOf(r, control);
      const fresh = !r.automation?.lastSentAt || Date.now() - new Date(r.automation.lastSentAt).getTime() > control.enquiryResetDays * 86400000;
      data.push({
        phone: r.phone, name: r.links?.leadName || r.contactName || '', leadId: r.links?.leadId ? String(r.links.leadId) : null,
        owner: o.state, workflowName: o.workflowName || r.automation?.workflowName || '',
        sent: fresh ? 0 : Number(r.automation?.sent || 0), limit: control.maxPerEnquiry,
        stoppedReason: r.automation?.stoppedAt ? r.automation.stoppedReason || '' : '',
        lastMessageAt: r.lastMessageAt, lastPreview: r.lastPreview || '',
      });
    }
    res.json({ success: true, data });
  } catch (e) { fail(res, e); }
});

router.post('/conversations/:phone/handover', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const phone = String(req.params.phone || '');
    if (phone.replace(/\D/g, '').length < 10) throw bad('Unknown number');
    const me: any = await User.findById(req.user!.id).select('firstName lastName').lean();
    const who = [me?.firstName, me?.lastName].filter(Boolean).join(' ') || 'An admin';
    await WhatsAppThread.updateOne({ tenantId: tid(req), phone: normalizeTo(phone) }, { $set: { botPaused: true } }, { upsert: true });
    const stopped = await stopForTakeover(String(req.tenantId), phone, who);
    res.json({ success: true, data: { stopped } });
  } catch (e) { fail(res, e); }
});

router.post('/conversations/:phone/resume', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const phone = String(req.params.phone || '');
    if (phone.replace(/\D/g, '').length < 10) throw bad('Unknown number');
    await resumeChat(String(req.tenantId), phone);
    await resetBotConversation(String(req.tenantId), phone);
    res.json({ success: true });
  } catch (e) { fail(res, e); }
});

/* ── Admission bot (services/workflow/admissionBot.ts) ─────────────────── */
router.get('/admission-bot', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: await botSettingsView(String(req.tenantId)) }); } catch (e) { fail(res, e); }
});

router.put('/admission-bot', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: await saveBotSettings(String(req.tenantId), req.user!.id, req.body || {}) }); } catch (e) { fail(res, e); }
});

/** Try a message against the bot's rules without sending anything (the settings page's "Try it"). */
router.post('/admission-bot/try', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { cfg, facts } = await botConfigFor(String(req.tenantId));
    const turns = (Array.isArray(req.body?.messages) ? req.body.messages : [req.body?.text]).map((x: any) => String(x || '')).filter(Boolean).slice(0, 12);
    let memory = freshMemory();
    const out = [];
    for (const text of turns) {
      const r = planTurn({ text, memory, cfg, facts, known: {} });
      out.push({ text, messages: r.messages, outcome: r.outcome, reason: r.reason, intents: Array.from(detect(text, cfg).intents), learned: r.learned });
      memory = r.memory;
      if (r.outcome !== 'continue') break;
    }
    res.json({ success: true, data: out });
  } catch (e) { fail(res, e); }
});

/* ── Costs & usage (services/workflow/costReport.ts) ───────────────────── */
router.get('/costs', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
    const to = new Date();
    const from = new Date(to.getTime() - days * 86400000);
    res.json({ success: true, data: { days, ...(await costReport(String(req.tenantId), from, to)) } });
  } catch (e) { fail(res, e); }
});

router.put('/costs/rates', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const b = req.body || {};
    const rate = (v: any, d: number) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 10000) / 10000 : d; };
    const cur = await ratesFor(String(req.tenantId));
    const costRates = { marketing: rate(b.marketing, cur.marketing), utility: rate(b.utility, cur.utility), authentication: rate(b.authentication, cur.authentication), service: rate(b.service, cur.service) };
    await WorkflowSettings.updateOne({ tenantId: tid(req) }, { $set: { costRates, updatedBy: req.user!.id } }, { upsert: true });
    res.json({ success: true, data: costRates });
  } catch (e) { fail(res, e); }
});

/* ── HR enquiries: job enquiries for the institute, kept apart from admission leads ── */
router.get('/hr-enquiries', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const q: any = { tenantId: tid(req) };
    if (['new', 'contacted', 'closed'].includes(String(req.query.status || ''))) q.status = String(req.query.status);
    const rows: any[] = await HrEnquiry.find(q).sort({ createdAt: -1 }).limit(300).lean();
    res.json({ success: true, data: rows.map((r) => ({ _id: String(r._id), phone: r.phone, name: r.name || '', message: r.message, status: r.status, note: r.note || '', createdAt: r.createdAt, updatedAt: r.updatedAt })) });
  } catch (e) { fail(res, e); }
});

router.patch('/hr-enquiries/:id', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw bad('Not found', 404);
    const set: any = { updatedBy: req.user!.id };
    if (['new', 'contacted', 'closed'].includes(String(req.body?.status || ''))) set.status = String(req.body.status);
    if (typeof req.body?.note === 'string') set.note = req.body.note.slice(0, 1000);
    const r = await HrEnquiry.findOneAndUpdate({ _id: req.params.id, tenantId: tid(req) }, { $set: set }, { new: true }).lean();
    if (!r) throw bad('Not found', 404);
    res.json({ success: true });
  } catch (e) { fail(res, e); }
});

/* ── Runs (all workflows) ──────────────────────────────────────────────── */
const sinceOf = (days: any) => { const n = Number(days); return n > 0 && n <= 3650 ? new Date(Date.now() - n * 86400000) : null; };

/** Counts for the Runs tab cards. In progress = everyone inside right now; the rest within the period. */
router.get('/runs/summary', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const base: any = { tenantId: tid(req) };
    if (mongoose.isValidObjectId(req.query.workflowId)) base.workflowId = new mongoose.Types.ObjectId(String(req.query.workflowId));
    const since = sinceOf(req.query.days);
    const ended: any = since ? { ...base, createdAt: { $gte: since } } : base;
    const [live, byStatus] = await Promise.all([
      WorkflowRun.countDocuments({ ...base, status: { $in: ['running', 'waiting'] } }),
      WorkflowRun.aggregate([{ $match: { ...ended, status: { $in: ['completed', 'stopped', 'failed'] } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    ]);
    const n = (s: string) => byStatus.find((x: any) => x._id === s)?.n || 0;
    const out = { live, completed: n('completed'), stopped: n('stopped'), failed: n('failed') };
    res.json({ success: true, data: { ...out, total: out.live + out.completed + out.stopped + out.failed } });
  } catch (e) { fail(res, e); }
});

router.get('/runs', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const q: any = { tenantId: tid(req) };
    if (mongoose.isValidObjectId(req.query.workflowId)) q.workflowId = new mongoose.Types.ObjectId(String(req.query.workflowId));
    if (mongoose.isValidObjectId(req.query.leadId)) q.leadId = new mongoose.Types.ObjectId(String(req.query.leadId));
    const st = String(req.query.status || '');
    if (st === 'live') q.status = { $in: ['running', 'waiting'] };
    else if (['completed', 'stopped', 'failed'].includes(st)) q.status = st;
    // "Last N days" — but someone still inside a workflow is shown however long ago they started.
    const since = sinceOf(req.query.days);
    if (since && st !== 'live') q.createdAt = { $gte: since };
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const rows = await WorkflowRun.find(q).sort({ createdAt: -1 }).limit(limit)
      .populate('leadId', 'name phone').populate('workflowId', 'name steps graph').lean();
    res.json({ success: true, data: rows.map((r: any) => {
      const idx = r.workflowId?._id ? flowOf(r.workflowId).index : new Map();
      const at = r.stepId ? idx.get(r.stepId) : null;
      return {
        _id: String(r._id), workflowId: String(r.workflowId?._id || r.workflowId), workflowName: r.workflowId?.name || '(deleted)',
        lead: r.leadId ? { _id: String(r.leadId._id), name: r.leadId.name, phone: r.leadId.phone } : null,
        phone: r.phone, status: r.status, waitingFor: r.waitingFor, resumeAt: r.resumeAt,
        currentStep: at ? { id: r.stepId, number: at.number, type: at.step.type } : null,
        answers: r.vars?.answers || {}, test: !!r.vars?.test,
        log: r.log || [], endReason: r.endReason, createdAt: r.createdAt, endedAt: r.endedAt,
      };
    }) });
  } catch (e) { fail(res, e); }
});

router.post('/runs/:runId/stop', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!mongoose.isValidObjectId(req.params.runId)) throw bad('Run not found', 404);
    const me: any = await User.findById(req.user!.id).select('firstName lastName').lean();
    const by = [me?.firstName, me?.lastName].filter(Boolean).join(' ') || 'an admin';
    const n = await stopRuns({ _id: new mongoose.Types.ObjectId(req.params.runId), tenantId: tid(req) }, `Stopped by ${by}`);
    if (!n) throw bad('That run has already ended', 409);
    res.json({ success: true });
  } catch (e) { fail(res, e); }
});

/* ── Workflows ─────────────────────────────────────────────────────────── */
router.get('/', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const t = tid(req);
    const [rows, live] = await Promise.all([
      Workflow.find({ tenantId: t }).sort({ status: 1, updatedAt: -1 }).lean(),
      WorkflowRun.aggregate([{ $match: { tenantId: t, status: { $in: ['running', 'waiting'] } } }, { $group: { _id: '$workflowId', n: { $sum: 1 } } }]),
    ]);
    const liveMap = Object.fromEntries(live.map((x: any) => [String(x._id), x.n]));
    res.json({ success: true, data: rows.map((w) => summary(w, liveMap)) });
  } catch (e) { fail(res, e); }
});

router.get('/:id', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw bad('Workflow not found', 404);
    const w: any = await Workflow.findOne({ _id: req.params.id, tenantId: tid(req) }).lean();
    if (!w) throw bad('Workflow not found', 404);
    const live = await WorkflowRun.countDocuments({ workflowId: w._id, status: { $in: ['running', 'waiting'] } });
    // The builder edits steps (a tree). A workflow still saved from the retired canvas is shown as
    // steps here (same ids); saving it stores them, and the boxes and arrows are kept as a backup.
    const { steps, conversion } = treeOf(w);
    const { graph, graphBackup, ...rest } = w;
    res.json({ success: true, data: {
      ...rest, steps, _id: String(w._id), liveRuns: live, problems: workflowProblems({ ...w, steps, graph: null }),
      ...(conversion ? { converted: { dropped: conversion.dropped, added: conversion.added } } : {}),
    } });
  } catch (e) { fail(res, e); }
});

async function save(req: AuthenticatedRequest, id: string | null) {
  const b = req.body || {};
  const name = String(b.name || '').trim().slice(0, 120);
  if (!name) throw bad('Give the workflow a name');
  // Steps only (the canvas is retired). Saving a workflow that still had boxes and arrows keeps them as a backup.
  const doc: Record<string, any> = {
    name, description: String(b.description || '').trim().slice(0, 500),
    trigger: cleanTrigger(b.trigger), settings: cleanSettings(b.settings),
    steps: cleanSteps(b.steps), graph: null,
    updatedBy: req.user!.id,
  };
  if (isLimited(req)) doc.campaignLimit = await limitOf(req);
  if (!id) {
    const w = await Workflow.create({ ...doc, tenantId: tid(req), status: 'draft', createdBy: req.user!.id });
    return w.toObject();
  }
  const existing: any = await Workflow.findOne({ _id: id, tenantId: tid(req) }).lean();
  if (!existing) throw bad('Workflow not found', 404);
  mustOwn(req, existing);
  if (existing.graph?.nodes?.length) doc.graphBackup = { ...existing.graph, convertedAt: new Date() };
  // A live workflow must stay valid: an edit that breaks it is refused, not half-applied.
  if (existing.status === 'active') {
    const problems = workflowProblems({ ...doc, _id: existing._id } as any);
    if (problems.length) throw bad(`This workflow is switched on, so it must stay complete. ${problems[0].message}`);
  }
  return Workflow.findOneAndUpdate({ _id: id, tenantId: tid(req) }, { $set: doc }, { new: true }).lean();
}

router.post('/', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const w: any = await save(req, null);
    res.status(201).json({ success: true, data: { ...w, _id: String(w._id), problems: workflowProblems(w) } });
  } catch (e) { fail(res, e); }
});

router.put('/:id', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw bad('Workflow not found', 404);
    const w: any = await save(req, req.params.id);
    res.json({ success: true, data: { ...w, _id: String(w._id), problems: workflowProblems(w) } });
  } catch (e) { fail(res, e); }
});

/** Switch on / pause / back to draft. Switching on checks the workflow is complete. */
router.post('/:id/status', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw bad('Workflow not found', 404);
    const status = String(req.body?.status || '');
    if (!['active', 'paused', 'draft'].includes(status)) throw bad('Unknown status');
    const w: any = await Workflow.findOne({ _id: req.params.id, tenantId: tid(req) }).lean();
    if (!w) throw bad('Workflow not found', 404);
    mustOwn(req, w);
    if (status === 'active') {
      const problems = workflowProblems(w);
      if (problems.length) return res.status(400).json({ success: false, message: `Fix ${problems.length === 1 ? 'this' : `these ${problems.length} things`} first: ${problems.map((p) => p.message).join(' · ')}`, problems });
    }
    await Workflow.updateOne({ _id: w._id }, { $set: { status, ...(status === 'active' ? { activatedAt: new Date() } : {}) } });
    // Back to draft ends the people still inside it; pausing only holds them.
    if (status === 'draft') await stopRuns({ workflowId: w._id }, 'The workflow was switched off');
    if (status === 'active' && w.status === 'paused') {
      // Paused runs continue now rather than at their 15-minute recheck.
      await WorkflowRun.updateMany({ workflowId: w._id, status: 'waiting', waitingFor: 'time', resumeAt: { $gt: new Date() }, phase: null }, { $set: { resumeAt: new Date() } });
    }
    res.json({ success: true, data: { status } });
  } catch (e) { fail(res, e); }
});

router.post('/:id/duplicate', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw bad('Workflow not found', 404);
    const w: any = await Workflow.findOne({ _id: req.params.id, tenantId: tid(req) }).lean();
    if (!w) throw bad('Workflow not found', 404);
    const copy = await Workflow.create({
      tenantId: w.tenantId, name: `${w.name} (copy)`.slice(0, 120), description: w.description, status: 'draft',
      trigger: w.trigger, steps: treeOf(w).steps, graph: null, settings: w.settings, createdBy: req.user!.id, updatedBy: req.user!.id,
      // A copy made by an agency is theirs (their leads only); an agency workflow copied by anyone stays limited.
      campaignLimit: isLimited(req) ? await limitOf(req) : (w.campaignLimit || null),
    });
    res.status(201).json({ success: true, data: { _id: String(copy._id) } });
  } catch (e) { fail(res, e); }
});

router.delete('/:id', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw bad('Workflow not found', 404);
    const found: any = await Workflow.findOne({ _id: req.params.id, tenantId: tid(req) }).select('campaignLimit').lean();
    if (!found) throw bad('Workflow not found', 404);
    mustOwn(req, found);
    const w: any = await Workflow.findOneAndDelete({ _id: req.params.id, tenantId: tid(req) });
    if (!w) throw bad('Workflow not found', 404);
    await stopRuns({ workflowId: w._id }, 'The workflow was deleted');
    res.json({ success: true });
  } catch (e) { fail(res, e); }
});

/**
 * Test run: put one lead through this workflow now (also a draft). Real messages are sent, so the
 * builder suggests a test lead with your own number.
 */
/**
 * Run a switched-on workflow once more for one lead — e.g. "Send the welcome again" after a wrong
 * number was fixed. Past "once per person"; the lead's welcome record from this workflow is cleared.
 */
router.post('/:id/run-again', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(req.body?.leadId)) throw bad('Workflow or lead not found', 404);
    const w: any = await Workflow.findOne({ _id: req.params.id, tenantId: tid(req) }).lean();
    if (!w) throw bad('Workflow not found', 404);
    mustOwn(req, w);
    if (w.status !== 'active') throw bad('Switch the workflow on first (or use Test run)');
    const lead: any = await Lead.findOne({ _id: req.body.leadId, tenantId: tid(req) }).select('_id phone welcome').lean();
    if (!lead) throw bad('Lead not found', 404);
    const live = await WorkflowRun.exists({ workflowId: w._id, leadId: lead._id, status: { $in: ['running', 'waiting'] }, phase: { $ne: 'menu' } });
    if (live) throw bad('This lead is still inside the workflow — stop that run first', 409);
    if (lead.welcome && String(lead.welcome.workflowId || '') === String(w._id)) await Lead.updateOne({ _id: lead._id }, { $unset: { welcome: 1 } });
    const n = await fire({ tenantId: String(req.tenantId), type: w.trigger.type, workflowId: String(w._id), leadId: lead._id, again: true });
    if (!n) throw bad('It could not start for this lead (check the lead has a phone number)');
    const run: any = await WorkflowRun.findOne({ workflowId: w._id, leadId: lead._id }).sort({ createdAt: -1 }).select('_id status').lean();
    res.json({ success: true, data: { runId: String(run?._id || ''), status: run?.status } });
  } catch (e) { fail(res, e); }
});

router.post('/:id/test', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw bad('Workflow not found', 404);
    const w: any = await Workflow.findOne({ _id: req.params.id, tenantId: tid(req) }).lean();
    if (!w) throw bad('Workflow not found', 404);
    mustOwn(req, w);
    if (!flowOf(w).start) throw bad('Add a step first');
    const leadId = String(req.body?.leadId || '');
    if (!mongoose.isValidObjectId(leadId)) throw bad('Choose a lead to test with');
    const lead: any = await Lead.findOne({ _id: leadId, tenantId: tid(req) }).select('phone name source stageId subStageId').lean();
    if (!lead) throw bad('Lead not found', 404);
    // An older test still waiting would also take this tester's replies (double messages) — end it.
    await stopRuns({ tenantId: tid(req), leadId: lead._id, 'vars.test': true }, 'A new test run was started');
    const n = await fire({
      tenantId: String(req.tenantId), type: w.trigger.type, workflowId: String(w._id), test: true, fastWaits: req.body?.fastWaits !== false,
      leadId, phone: lead.phone, data: await testTriggerData(w, lead, String(req.body?.message || '').slice(0, 500)),
    });
    if (!n) throw bad('Could not start the test run');
    const run: any = await WorkflowRun.findOne({ workflowId: w._id, leadId: lead._id }).sort({ createdAt: -1 }).lean();
    res.json({ success: true, data: { runId: String(run?._id || ''), status: run?.status, log: run?.log || [] } });
  } catch (e) { fail(res, e); }
});

/**
 * What the trigger would have said, so a test takes the same paths as the real thing: the lead's
 * source, stage and sub-stage, the first outcome the trigger listens for, the pretend message.
 */
async function testTriggerData(w: any, lead: any, text: string): Promise<Record<string, any>> {
  const c = w.trigger?.config || {};
  const first = (v: any) => (Array.isArray(v) && v.length ? String(v[0]) : undefined);
  const stage: any = lead.stageId ? await LeadStage.findById(lead.stageId).select('name').lean() : null;
  return {
    name: lead.name, text, source: lead.source || '',
    stageId: lead.stageId ? String(lead.stageId) : undefined, stageName: stage?.name, subStageId: lead.subStageId ? String(lead.subStageId) : undefined,
    outcome: first(c.outcomes), meetingType: first(c.meetingTypes),
  };
}

/** One run, for the test panel to follow live. */
router.get('/runs/:runId', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!mongoose.isValidObjectId(req.params.runId)) throw bad('Run not found', 404);
    const r: any = await WorkflowRun.findOne({ _id: req.params.runId, tenantId: tid(req) }).populate('workflowId', 'steps graph').lean();
    if (!r) throw bad('Run not found', 404);
    const at = r.stepId && r.workflowId?._id ? flowOf(r.workflowId).index.get(r.stepId) : null;
    res.json({ success: true, data: {
      _id: String(r._id), status: r.status, waitingFor: r.waitingFor, phase: r.phase, resumeAt: r.resumeAt,
      currentStep: at ? { id: r.stepId, number: at.number, type: at.step.type } : null,
      answers: r.vars?.answers || {}, log: r.log || [], endReason: r.endReason,
    } });
  } catch (e) { fail(res, e); }
});

/** Lead search for the test-run picker. */
router.get('/lookup/leads', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const s = String(req.query.q || '').trim().slice(0, 60);
    if (s.length < 2) return res.json({ success: true, data: [] });
    const esc = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rows = await Lead.find({ tenantId: tid(req), archivedAt: null, $or: [{ name: new RegExp(esc, 'i') }, { phone: new RegExp(esc.replace(/\D/g, '') || esc) }, { email: new RegExp(esc, 'i') }] })
      .select('name phone email').sort({ createdAt: -1 }).limit(10).lean();
    // Free text only reaches someone who messaged in the last 24 hours — the test panel warns before it runs.
    const open = await Promise.all(rows.map((l: any) => (l.phone ? windowOpen(String(req.tenantId), l.phone).catch(() => false) : false)));
    res.json({ success: true, data: rows.map((l: any, i) => ({ _id: String(l._id), name: l.name, phone: l.phone, email: l.email, windowOpen: open[i] })) });
  } catch (e) { fail(res, e); }
});

// Re-run a stuck run immediately (used by tests and the Runs view's "Continue now").
router.post('/runs/:runId/continue', ...guard, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!mongoose.isValidObjectId(req.params.runId)) throw bad('Run not found', 404);
    const claimed = await WorkflowRun.findOneAndUpdate({ _id: req.params.runId, tenantId: tid(req), status: 'waiting', waitingFor: { $in: ['time', 'child'] } }, { $set: { status: 'running', lockedAt: new Date() } });
    if (!claimed) throw bad('Only a run that is waiting on a timer (or on another workflow) can be continued now', 409);
    await execute(claimed._id, { reason: 'time' });
    res.json({ success: true });
  } catch (e) { fail(res, e); }
});

export default router;
