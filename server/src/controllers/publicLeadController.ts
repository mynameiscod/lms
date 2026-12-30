import { phoneTail } from '../utils/leadPhone';
import { linkVisitorToLead } from '../services/websiteTracking/link';
import { recordReEnquiry } from '../services/leadReEnquiryService';
import { websiteTrackingFrom, browserEventId } from '../services/metaWebsiteTracking';
import { recordWebsiteEnquiry } from '../services/metaCrmEventService';
import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Tenant from '../models/Tenant';
import Lead from '../models/Lead';
import LeadFormConfig from '../models/LeadFormConfig';
import LeadStage from '../models/LeadStage';
import * as placement from '../services/placementProgramService';
import { applyPriority } from '../services/leadPriority/applyPriority';
import { courseNamesForLead } from '../services/leadCourseCodes';
import { websiteAdFieldsFrom, isTestEnquiry, WebsiteAdFields, websiteLeadSource, withUrlTags, websiteVia } from '../services/websiteLeadAttribution';
import { linkLeadToCampaign } from './adCampaignController';

// Rate limiting map (simple in-memory)
const submitCounts = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 10; // max 10 submissions per IP per minute

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = submitCounts.get(ip);
  if (!entry || now > entry.resetAt) {
    submitCounts.set(ip, { count: 1, resetAt: now + 60000 });
    return true;
  }
  if (entry.count >= RATE_LIMIT) return false;
  entry.count++;
  return true;
}

/**
 * A known lead enquiring again from the website: keep this enquiry's leadEventId (so a retry of it is
 * ignored) and fill in only the ad details and profile answers the lead does not have yet.
 */
export function repeatEnquiryFill(existing: any, ad: WebsiteAdFields): Record<string, any> | null {
  const set: Record<string, any> = {};
  const sd = existing.sourceDetails || {};
  if (ad.utm.campaign && !sd.campaignName && !existing.utmParams?.campaign) {
    set['sourceDetails.campaignName'] = ad.utm.campaign;
    if (ad.utm.content && !sd.adName) set['sourceDetails.adName'] = ad.utm.content;
    for (const [k, v] of Object.entries(ad.utm)) if (v) set[`utmParams.${k}`] = v.toLowerCase();
  }
  for (const [k, v] of Object.entries(ad.clickIds)) if (v && !sd.clickIds?.[k]) set[`sourceDetails.clickIds.${k}`] = v;
  const cf = existing.customFields;
  const has = (k: string) => { const v = cf?.get ? cf.get(k) : cf?.[k]; return v !== undefined && v !== null && String(v).trim() !== ''; };
  if (ad.degree && !has('degree')) set['customFields.degree'] = ad.degree;
  if (ad.graduationYear && !has('graduationYear')) set['customFields.graduationYear'] = String(ad.graduationYear);
  const update: Record<string, any> = {};
  if (Object.keys(set).length) update.$set = set;
  if (ad.leadEventId) update.$addToSet = { leadEventIds: ad.leadEventId };
  return Object.keys(update).length ? update : null;
}

// POST /api/v1/public/:tenantSlug/website-lead
// Simple dedicated endpoint for website contact/enquiry forms.
// Always creates a HOT lead with source = website. No form config required.
export const submitWebsiteLead = async (req: Request, res: Response) => {
  try {
    const { tenantSlug } = req.params;
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';

    if (!checkRateLimit(clientIp)) {
      return res.status(429).json({ success: false, message: 'Too many requests. Please try again later.' });
    }

    const tenant = await Tenant.findOne({ slug: tenantSlug, isActive: true });
    if (!tenant) {
      return res.status(404).json({ success: false, message: 'Invalid form endpoint.' });
    }

    const { name, phone, mobile, email, courseInterest, course, message, notes, visitorId, sessionId } = req.body;
    // Ad details (UTMs, click ids, degree / year, leadEventId) — services/websiteLeadAttribution.ts.
    // Ad tags the form left out are read from the page address (?utm_campaign=…&gclid=…).
    const ad = websiteAdFieldsFrom(withUrlTags(req.body, req.body?.pageUrl, req.headers.referer));

    // Test mode: the same checks, nothing saved, and what we read back so the website can see it.
    if (isTestEnquiry(req.body)) {
      const hasName = !!String(name || '').trim();
      const hasContact = !!String(phone || mobile || '').replace(/[^\d+]/g, '') || !!String(email || '').trim();
      if (!hasName) return res.status(400).json({ success: false, test: true, message: 'Name is required.' });
      if (!hasContact) return res.status(400).json({ success: false, test: true, message: 'Phone number or email is required.' });
      // Meta browser ids + consent exactly as a real enquiry would store them (null = not stored).
      const web = websiteTrackingFrom(req);
      const b = req.body || {};
      const sent = (v: unknown) => String(v ?? '').trim() !== '';
      const warnings: string[] = [];
      if (sent(b.fbp) && !web?.fbp) warnings.push('fbp was sent but is not in the _fbp cookie format (fb.1.<time>.<number>), so it would not be stored.');
      if (sent(b.fbc) && web?.fbc !== String(b.fbc).trim()) {
        warnings.push(web?.fbc
          ? 'fbc was sent but is not in the _fbc cookie format (fb.1.<time>.<fbclid>); it would be built from fbclid instead.'
          : 'fbc was sent but is not in the _fbc cookie format (fb.1.<time>.<fbclid>), so it would not be stored.');
      }
      if (sent(b.adConsent) && web?.adConsent === undefined) warnings.push('adConsent was sent but is not true / false, so it would not be stored.');
      return res.status(200).json({
        success: true, test: true, message: 'Test enquiry checked. Nothing was saved.',
        received: {
          campaign: ad.utm.campaign || 'website', utm: ad.utm, clickIds: ad.clickIds,
          degree: ad.degree || null, graduationYear: ad.graduationYear ?? null, leadEventId: ad.leadEventId || null,
          fbp: web?.fbp || null, fbc: web?.fbc || null, adConsent: web?.adConsent ?? null,
        },
        ...(warnings.length ? { warnings } : {}),
      });
    }

    // The placements-2026 page posts here too, but those registrations belong to the Placement
    // Program only — no CRM lead. Same endpoint so the website needs no change.
    if ((courseInterest || course) === placement.WEBSITE_PLACEMENT_INTEREST) {
      let landingPage = '';
      try { landingPage = req.headers.referer ? new URL(String(req.headers.referer)).pathname : ''; } catch { /* no referer path */ }
      try {
        const r = await placement.register(String(tenant._id), placement.fromWebsiteForm(req.body, landingPage), { source: 'website' });
        return res.status(r.returning ? 200 : 201).json({
          success: true, message: 'Thank you! We will contact you on WhatsApp.',
          isExisting: r.returning, portalToken: r.portalToken,
        });
      } catch (e: any) {
        if (e instanceof placement.PlacementError) return res.status(e.status).json({ success: false, message: e.message });
        throw e;
      }
    }

    const contactPhone = (phone || mobile || '').toString().replace(/[^\d+]/g, '');
    const contactName  = (name || '').toString().trim().substring(0, 200);
    const contactEmail = (email || '').toString().trim().substring(0, 200);
    const course_interest = courseInterest || course || '';

    if (!contactName) {
      return res.status(400).json({ success: false, message: 'Name is required.' });
    }
    if (!contactPhone && !contactEmail) {
      return res.status(400).json({ success: false, message: 'Phone number or email is required.' });
    }

    // The same enquiry sent twice (the visitor pressed "Try again"): already handled, do nothing more —
    // no second lead, no second "came back" entry or alert.
    if (ad.leadEventId && await Lead.exists({ tenantId: tenant._id, leadEventIds: ad.leadEventId })) {
      return res.status(200).json({ success: true, message: 'Thank you! We will contact you shortly.', isExisting: true, duplicate: true });
    }

    // Duplicate check by phone, then email
    const dupQuery: any[] = [];
    // Same person whatever format the number was saved in.
    if (contactPhone && phoneTail(contactPhone).length === 10) dupQuery.push({ tenantId: tenant._id, phone: { $regex: `${phoneTail(contactPhone)}$` } });
    else if (contactPhone) dupQuery.push({ tenantId: tenant._id, phone: contactPhone });
    if (contactEmail) dupQuery.push({ tenantId: tenant._id, email: contactEmail });

    const existing = dupQuery.length ? await Lead.findOne({ $or: dupQuery }) : null;
    const adminId  = (tenant as any).adminId;
    // Meta browser ids + ad consent, when the website sends them (docs/integration/website-meta-tracking-spec.md).
    const webTracking = websiteTrackingFrom(req);
    const noteText = message || notes || '';
    // Course codes become course names, and the old shared `generative_ai` code is told apart by
    // the page the form was on (see services/leadCourseCodes.ts).
    const courses = await courseNamesForLead(String(tenant._id), course_interest, {
      pageUrl: webTracking?.pageUrl || (req.body?.pageUrl ? String(req.body.pageUrl) : '') || String(req.headers.referer || ''),
      message: String(noteText || ''),
    });

    if (existing) {
      // Un-archive with a targeted update. A full save() re-validates the lead's whole history, and
      // an old timeline entry without `createdBy` made every repeat enquiry for that lead fail with a 500.
      if (existing.archivedAt) {
        await Lead.updateOne({ _id: existing._id }, { $set: { archivedAt: null }, $unset: { archivedBy: 1, archiveReason: 1, archiveRunId: 1 } });
      }
      // A repeat enquiry about another course adds that course, so the lead is counted under it too.
      if (courses.length) await Lead.updateOne({ _id: existing._id }, { $addToSet: { courseInterest: { $each: courses } } });
      // Ad details fill only what the lead does not have yet: its first campaign stays its campaign
      // (this enquiry's campaign goes in the "came back" history below).
      const fill = repeatEnquiryFill(existing, ad);
      if (fill) await Lead.updateOne({ _id: existing._id }, fill);
      // Timeline entry, hot priority, flag and a notification to the owner (see leadReEnquiryService).
      await recordReEnquiry(String(tenant._id), existing._id, { channel: 'website', campaignName: ad.utm.campaign, note: noteText ? String(noteText).slice(0, 300) : undefined });
      await applyPriority(existing._id, tenant._id);
      await recordWebsiteEnquiry(String(tenant._id), existing._id, webTracking, { isNew: false });
      // Website visits: this device's visits join the lead too (one lead, many devices).
      await linkVisitorToLead(tenant._id, existing._id, visitorId, sessionId);
      return res.status(200).json({ success: true, message: 'Thank you! We will contact you shortly.', isExisting: true });
    }

    // Find default stage — fall back to first stage if none marked default
    const defaultStage = await LeadStage.findOne({ tenantId: tenant._id, isDefault: true })
      || await LeadStage.findOne({ tenantId: tenant._id });

    if (!defaultStage) {
      console.error('[website-lead] No lead stage found for tenant', tenantSlug);
      return res.status(500).json({ success: false, message: 'Lead pipeline not configured. Please contact support.' });
    }

    const lead = new Lead({
      tenantId:  tenant._id,
      createdBy: adminId,
      name:      contactName,
      phone:     contactPhone || undefined,
      email:     contactEmail || undefined,
      // Came from a ChatGPT / Google ad → "ChatGPT Ads" / "Google Ads"; otherwise "Website" (a free ChatGPT visit is noted as via ChatGPT).
      source:    websiteLeadSource('website', req.body, req.body?.pageUrl, req.headers.referer),
      sourceDetails: {
        platform: 'website', referrerUrl: req.headers.referer || '', ...(webTracking ? { metaWeb: webTracking } : {}),
        ...websiteVia(req.body, req.body?.pageUrl, req.headers.referer),
        // utm_campaign is the lead's Campaign (as for Meta lead-form leads); none = plain "website".
        ...(ad.utm.campaign ? { campaignName: ad.utm.campaign } : {}),
        ...(ad.utm.content ? { adName: ad.utm.content } : {}),
        ...(Object.keys(ad.clickIds).length ? { clickIds: ad.clickIds } : {}),
        ...(ad.leadEventId ? { leadEventId: ad.leadEventId } : {}),
      },
      ...(ad.leadEventId ? { leadEventIds: [ad.leadEventId] } : {}),
      // Same keys as course-lead, so the priority rules read the degree and year.
      ...(ad.degree || ad.graduationYear ? { customFields: new Map(Object.entries({
        ...(ad.degree ? { degree: ad.degree } : {}),
        ...(ad.graduationYear ? { graduationYear: String(ad.graduationYear) } : {}),
      })) } : {}),
      priority:  'hot',
      stageId:   defaultStage._id,
      courseInterest: courses,
      activities: [{
        type:        'created',
        description: `New lead from the website.${noteText ? ' Message: ' + noteText : ''}`,
        createdBy:   adminId,
        createdAt:   new Date(),
      }],
      utmParams: ad.utm,
    });

    await lead.save();
    await linkLeadToCampaign(lead._id as any, ad.utm, tenant._id as any);
    await recordWebsiteEnquiry(String(tenant._id), lead._id, webTracking, { isNew: true, browserId: browserEventId(req.body) });
    // Priority by the rules (year, degree, course); a website enquiry with none of them yet is Warm.
    await applyPriority(lead._id, tenant._id);
    // Website visits (only sent when the visitor accepted tracking): earlier and later visits show on the lead.
    await linkVisitorToLead(tenant._id, lead._id, visitorId, sessionId);

    return res.status(201).json({ success: true, message: 'Thank you! We will contact you shortly.', isExisting: false });
  } catch (error) {
    console.error('[website-lead]', error);
    return res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
  }
};

// GET /api/v1/public/form/:tenantSlug — Get form fields for embedding
export const getPublicFormConfig = async (req: Request, res: Response) => {
  try {
    const { tenantSlug } = req.params;

    const tenant = await Tenant.findOne({ slug: tenantSlug, isActive: true });
    if (!tenant) {
      return res.status(404).json({ error: 'Form not found' });
    }

    const config = await LeadFormConfig.findOne({ tenantId: tenant._id });
    if (!config) {
      return res.status(404).json({ error: 'Form not configured' });
    }

    // Return only enabled fields that are visible in forms
    const fields = config.fields
      .filter((f: any) => f.enabled)
      .sort((a: any, b: any) => a.order - b.order)
      .map((f: any) => ({
        fieldKey: f.fieldKey,
        label: f.label,
        type: f.type,
        required: f.required,
        options: f.options || [],
        placeholder: f.placeholder || '',
        helpText: f.helpText || '',
      }));

    const sources = config.sources || [];

    return res.json({
      tenantName: tenant.name,
      fields,
      sources,
    });
  } catch (error) {
    console.error('Error getting public form config:', error);
    return res.status(500).json({ error: 'Something went wrong' });
  }
};

// POST /api/v1/public/form/:tenantSlug — Submit lead from external form
export const submitPublicLeadForm = async (req: Request, res: Response) => {
  try {
    const { tenantSlug } = req.params;
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';

    // Rate limiting
    if (!checkRateLimit(clientIp)) {
      return res.status(429).json({ error: 'Too many submissions. Please try again later.' });
    }

    const tenant = await Tenant.findOne({ slug: tenantSlug, isActive: true });
    if (!tenant) {
      return res.status(404).json({ error: 'Form not found' });
    }

    const config = await LeadFormConfig.findOne({ tenantId: tenant._id });
    const enabledFields = config?.fields?.filter((f: any) => f.enabled) || [];

    // Validate required fields
    for (const field of enabledFields) {
      if (field.required && !req.body[field.fieldKey]) {
        return res.status(400).json({ error: `${field.label} is required` });
      }
    }

    // Extract standard fields
    const { name, phone, email, source, courseInterest, notes, priority, ...customFieldValues } = req.body;

    if (!name || !phone) {
      return res.status(400).json({ error: 'Name and phone are required' });
    }

    // Sanitize phone (remove non-digits except +)
    const sanitizedPhone = phone.replace(/[^\d+]/g, '');

    // Check for duplicate by phone number
    const existingLead = await Lead.findOne({
      tenantId: tenant._id,
      phone: phoneTail(sanitizedPhone).length === 10 ? { $regex: `${phoneTail(sanitizedPhone)}$` } : sanitizedPhone,
    });

    const webTracking = websiteTrackingFrom(req);

    if (existingLead) {
      // Update existing lead with new activity
      await recordReEnquiry(String(tenant._id), existingLead._id, { channel: 'enquiry_form', note: notes ? String(notes).slice(0, 300) : undefined });
      await recordWebsiteEnquiry(String(tenant._id), existingLead._id, webTracking, { isNew: false });

      return res.status(200).json({
        success: true,
        message: 'Thank you! We already have your details and will contact you soon.',
        isExisting: true,
      });
    }

    // Get default stage
    const defaultStage = await LeadStage.findOne({
      tenantId: tenant._id,
      isDefault: true,
    });

    // Build custom fields
    const customFields: Record<string, any> = {};
    for (const field of enabledFields) {
      if (!field.isBuiltIn && customFieldValues[field.fieldKey] !== undefined) {
        customFields[field.fieldKey] = customFieldValues[field.fieldKey];
      }
    }

    // Create lead
    const lead = new Lead({
      tenantId: tenant._id,
      name: String(name).trim().substring(0, 200),
      phone: sanitizedPhone,
      email: email ? String(email).trim().substring(0, 200) : undefined,
      source: source || 'website',
      sourceDetails: {
        platform: 'website',
        referrerUrl: req.headers.referer || '',
        ...(webTracking ? { metaWeb: webTracking } : {}),
      },
      priority: priority || 'cold',
      stageId: defaultStage?._id,
      courseInterest: courseInterest ? (Array.isArray(courseInterest) ? courseInterest : [courseInterest]) : [],
      customFields,
      activities: [{
        type: 'form_submission',
        description: `Lead submitted via website form.${notes ? ' Notes: ' + notes : ''}`,
        performedBy: (tenant as any).adminId,
        createdAt: new Date(),
      }],
      utmParams: {
        source: req.body.utm_source,
        medium: req.body.utm_medium,
        campaign: req.body.utm_campaign,
        content: req.body.utm_content,
        term: req.body.utm_term,
      },
    });

    await lead.save();
    await recordWebsiteEnquiry(String(tenant._id), lead._id, webTracking, { isNew: true, browserId: browserEventId(req.body) });

    return res.status(201).json({
      success: true,
      message: 'Thank you! We will contact you soon.',
      isExisting: false,
    });
  } catch (error) {
    console.error('Error submitting public lead form:', error);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
};
