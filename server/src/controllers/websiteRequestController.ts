import { Request, Response } from 'express';
import Tenant from '../models/Tenant';
import User from '../models/User';
import { AuthenticatedRequest } from '../types';
import { consume, rateLimitKey, POLICIES } from '../middleware/rateLimit';
import * as svc from '../services/websiteRequestService';
import { WebsiteRequestKind } from '../models/WebsiteRequest';

/**
 * Website Requests: the two public forms and the LMS page (services/websiteRequestService.ts).
 * Replies to the website follow the shape the website team asked for; "message" is shown to visitors.
 */

const THANKS = 'Thanks! We received your details.';

/* ── Public: POST /api/v1/public/:tenantSlug/{job-applications, hiring-requests,
      internship-applications, campus2career-enquiries, project-enquiries} ─────────────────────── */

type Policy = 'websiteJobApply' | 'websiteHireRequest' | 'websiteInternshipApply' | 'websiteCampus2CareerEnquiry' | 'websiteProjectEnquiry';
const publicSubmit = (kind: WebsiteRequestKind, policy: Policy) => async (req: Request, res: Response) => {
  try {
    // Every try counts, good or bad: 5 per hour from one address, for each form.
    const limit = consume(rateLimitKey(req, policy), POLICIES[policy]);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      return res.status(429).json({ success: false, message: 'Please try again in a few minutes.', code: 'rate_limited' });
    }
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    // Hidden "website" field: people never fill it, bots do. Pretend success and store nothing.
    if (String(b.website ?? '').trim()) return res.status(201).json({ success: true, message: THANKS, data: { id: 'ok' } });

    const tenant: any = await Tenant.findOne({ slug: String(req.params.tenantSlug || '').toLowerCase(), isActive: true }).select('_id').lean();
    if (!tenant) return res.status(404).json({ success: false, message: 'This form is not available.', code: 'not_found' });
    const tenantId = String(tenant._id);

    // Test mode for the website team: every check runs, nothing is saved, nobody is alerted.
    if (b.test === true || b.test === 'true') {
      const { errors } = svc.VALIDATE[kind](b);
      if (Object.keys(errors).length) return invalid(res, errors);
      return res.status(201).json({ success: true, message: THANKS, data: { id: 'test', test: true } });
    }

    const r = await svc.submit(tenantId, kind, b);
    if (r.isNew) setImmediate(() => { svc.alertNew(tenantId, r.id); });
    return res.status(201).json({ success: true, message: THANKS, data: { id: r.id } });
  } catch (e: any) {
    if (e instanceof svc.WebsiteRequestError && e.fields) return invalid(res, e.fields);
    console.error(`[website-requests] ${kind} submit failed:`, e?.message);   // no form values in the log
    return res.status(500).json({ success: false, message: 'Something went wrong.', code: 'server_error' });
  }
};

const invalid = (res: Response, fields: Record<string, string>) =>
  res.status(400).json({ success: false, message: 'Please check the form.', code: 'validation_error', data: { fields } });

export const submitJobApplication = publicSubmit('join_team', 'websiteJobApply');
export const submitHiringRequest = publicSubmit('hire', 'websiteHireRequest');
// The student forms (2026-12-09): 20 an hour per address each — students of one college share a network.
export const submitInternshipApplication = publicSubmit('internship', 'websiteInternshipApply');
export const submitCampus2CareerEnquiry = publicSubmit('campus2career', 'websiteCampus2CareerEnquiry');
export const submitProjectEnquiry = publicSubmit('project', 'websiteProjectEnquiry');

/* ── LMS page: /api/v1/website-requests ─────────────────────────────────────────────────────── */

const fail = (res: Response, e: any) => {
  if (e instanceof svc.WebsiteRequestError) {
    return res.status(e.status).json({ success: false, message: e.message, ...(e.fields ? { data: { fields: e.fields } } : {}), ...(e.existingId ? { existingId: e.existingId } : {}) });
  }
  console.error('[website-requests]', e?.message);
  return res.status(500).json({ success: false, message: 'Something went wrong.' });
};

async function actorOf(req: AuthenticatedRequest) {
  const u: any = await User.findById(req.user!.id).select('firstName lastName email').lean();
  return { id: String(req.user!.id), name: `${u?.firstName || ''} ${u?.lastName || ''}`.trim() || u?.email || 'Staff' };
}

const filters = (q: any): svc.ListFilters => ({
  status: q.status ? String(q.status) : undefined, role: q.role ? String(q.role) : undefined,
  experience: q.experience ? String(q.experience) : undefined, assignedTo: q.assignedTo ? String(q.assignedTo) : undefined,
  from: q.from ? String(q.from) : undefined, to: q.to ? String(q.to) : undefined, q: q.q ? String(q.q) : undefined,
  page: Number(q.page) || 1,
});

/** What this person may open, the New counts, and the fixed lists for the filters. */
export const getMeta = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const kinds = await svc.kindsFor(req.user! as any);
    if (!kinds.length) return res.status(403).json({ success: false, message: 'You do not have access to Website Requests.' });
    const [counts, settings] = await Promise.all([svc.counts(req.tenantId!, kinds), svc.getSettings(req.tenantId!, kinds)]);
    const statuses = Object.fromEntries(kinds.map((k) => [k, svc.STATUSES[k].map((s) => ({ value: s, label: svc.STATUS_LABEL[s] }))]));
    res.json({ success: true, data: { kinds, counts, settings, statuses, roles: svc.ROLES, experience: svc.EXPERIENCE } });
  } catch (e) { fail(res, e); }
};

export const getPeople = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const kind = await svc.assertKind(req.user! as any, req.query.kind);
    const people = await svc.peopleFor(req.tenantId!, kind);
    res.json({ success: true, data: people.map(({ _id, name }) => ({ _id, name })) });
  } catch (e) { fail(res, e); }
};

export const listRequests = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const kind = await svc.assertKind(req.user! as any, req.query.kind);
    res.json({ success: true, data: await svc.list(req.tenantId!, kind, filters(req.query)) });
  } catch (e) { fail(res, e); }
};

export const exportCsv = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const kind = await svc.assertKind(req.user! as any, req.query.kind);
    const body = await svc.csv(req.tenantId!, kind, filters(req.query));
    const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    const file: Record<WebsiteRequestKind, string> = { join_team: 'join-our-team', hire: 'hire-from-us', internship: 'internship', campus2career: 'campus2career', project: 'academic-projects' };
    res.setHeader('Content-Disposition', `attachment; filename="${file[kind]}-${day}.csv"`);
    res.send(body);
  } catch (e) { fail(res, e); }
};

/** Load one entry, then check the person may open entries of its kind. */
async function loadAllowed(req: AuthenticatedRequest) {
  const d = await svc.detail(req.tenantId!, String(req.params.id));
  await svc.assertKind(req.user! as any, d.kind);
  return d;
}

export const getRequest = async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ success: true, data: await svc.detailView(await loadAllowed(req)) }); } catch (e) { fail(res, e); }
};

export const patchRequest = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const d = await loadAllowed(req);
    await svc.update(req.tenantId!, d, await actorOf(req), req.body || {});
    res.json({ success: true, message: 'Saved', data: await svc.detailView(await svc.detail(req.tenantId!, String(d._id))) });
  } catch (e) { fail(res, e); }
};

/** POST /website-requests  { kind, name, phone, ... } — an Internship / Campus2Career / Project entry typed in by staff. */
export const createRequest = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const kind = await svc.assertKind(req.user! as any, req.body?.kind);
    const r = await svc.createManual(req.tenantId!, kind, await actorOf(req), req.body || {});
    res.status(201).json({ success: true, message: 'Added', data: await svc.detailView(await svc.detail(req.tenantId!, r.id)) });
  } catch (e) { fail(res, e); }
};

/** GET /website-requests/suggestions?kind= — courses, years, colleges… already used on this tab. */
export const getSuggestions = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const kind = await svc.assertKind(req.user! as any, req.query.kind);
    res.json({ success: true, data: await svc.suggestions(req.tenantId!, kind) });
  } catch (e) { fail(res, e); }
};

export const postNote = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const d = await loadAllowed(req);
    await svc.addNote(req.tenantId!, d, await actorOf(req), req.body?.text);
    res.status(201).json({ success: true, message: 'Note added', data: await svc.detailView(await svc.detail(req.tenantId!, String(d._id))) });
  } catch (e) { fail(res, e); }
};

export const putSettings = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const kinds = await svc.kindsFor(req.user! as any);
    res.json({ success: true, message: 'Saved', data: await svc.saveSettings(req.tenantId!, kinds, await actorOf(req), req.body || {}) });
  } catch (e) { fail(res, e); }
};
