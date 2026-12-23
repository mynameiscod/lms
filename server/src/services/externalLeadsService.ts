import mongoose from 'mongoose';
import Lead from '../models/Lead';
import LeadStage from '../models/LeadStage';
import LeadReason from '../models/LeadReason';
import User from '../models/User';
import { IApiClient } from '../models/ApiClient';
import { PbError } from './problemBankService';

/**
 * Read-only leads feed for ad-attribution tools (e.g. Puppy) — GET /api/v1/external/leads.
 *
 * It answers one question: which campaign / ad set / ad did each lead come from, and how far did
 * it get. So it carries attribution, the current stage and the milestone dates, and NOTHING that
 * identifies a person — no name, phone, email, notes, chats or call recordings. The one name it
 * carries is the counsellor's (staff, first and last name only), so a tool can compare counsellors. A key needs the
 * `leads:read` scope, which is never granted by default.
 */

const MAX_RANGE_DAYS = 400;
const DEFAULT_LIMIT = 5000;
const MAX_LIMIT = 10000;
const PAID = new Set(['deposit_paid', 'full_paid']);

/** `2026-12-01` = that whole day in IST; anything else must be a full ISO timestamp. */
function parseDate(raw: unknown, name: string, endOfDay: boolean): Date | undefined {
  const s = String(raw ?? '').trim();
  if (!s) return undefined;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s)
    ? new Date(`${s}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}+05:30`)
    : new Date(s);
  if (Number.isNaN(d.getTime())) throw new PbError(`"${name}" must be a date like 2026-12-01 or an ISO timestamp.`, 400);
  return d;
}

const iso = (d?: Date | null) => (d ? new Date(d).toISOString() : null);

/** The first call anyone made to the lead: the earliest call recorded for any owner, past or current. */
function firstCall(l: any): Date | null {
  const all = [l.telecallerMetrics?.firstCallAt, l.assignment?.firstCallAt, ...((l.assignment?.previousAssignees || []).map((p: any) => p.firstCallAt))]
    .filter(Boolean).map((d: any) => new Date(d).getTime()).filter((t) => !Number.isNaN(t));
  return all.length ? new Date(Math.min(...all)) : null;
}

export async function listLeads(client: IApiClient, q: Record<string, any>) {
  if (!mongoose.isValidObjectId(client.tenantId)) throw new PbError('This key is not linked to an institute.', 403);

  const to = parseDate(q.to, 'to', true) || new Date();
  const from = parseDate(q.from, 'from', false) || new Date(to.getTime() - 90 * 864e5);
  if (from > to) throw new PbError('"from" must be before "to".', 400);
  if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * 864e5) throw new PbError(`The date range can be at most ${MAX_RANGE_DAYS} days.`, 400);

  const by = String(q.by || 'created');
  if (!['created', 'updated'].includes(by)) throw new PbError('"by" must be "created" or "updated".', 400);
  const dateField = by === 'updated' ? 'updatedAt' : 'createdAt';

  const limit = Math.min(Math.max(parseInt(String(q.limit), 10) || DEFAULT_LIMIT, 1), MAX_LIMIT);
  const page = Math.max(parseInt(String(q.page), 10) || 1, 1);

  const tenantId = new mongoose.Types.ObjectId(String(client.tenantId));
  // Archived leads are included: archiving only hides old leads from the working list, and they
  // still say which ads produced customers.
  const filter = { tenantId, [dateField]: { $gte: from, $lte: to } };

  const [total, leads, stages] = await Promise.all([
    Lead.countDocuments(filter),
    Lead.find(filter)
      .select('source sourceDetails utmParams stageId stageEnteredAt reasonId lostReason milestones paymentStatus assignedTo assignment.firstCallAt assignment.previousAssignees.firstCallAt telecallerMetrics.firstCallAt metaSubmissionIds customFields.gclid createdAt updatedAt')
      .sort({ [dateField]: 1, _id: 1 })
      .skip((page - 1) * limit).limit(limit).lean(),
    LeadStage.find({ tenantId }).select('name category milestone isLostStage').lean(),
  ]);
  const stageById = new Map(stages.map((s: any) => [String(s._id), s]));
  const idsOf = (k: string) => [...new Set(leads.map((l: any) => l[k]).filter(Boolean).map(String))];
  const [users, reasons] = await Promise.all([
    User.find({ _id: { $in: idsOf('assignedTo') } }).select('firstName lastName').lean(),
    LeadReason.find({ _id: { $in: idsOf('reasonId') }, tenantId }).select('name').lean(),
  ]);
  const userName = new Map(users.map((u: any) => [String(u._id), [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || null]));
  const reasonName = new Map(reasons.map((r: any) => [String(r._id), r.name]));

  const data = leads.map((l: any) => {
    const sd = l.sourceDetails || {};
    const utm = l.utmParams || {};
    const m = l.milestones || {};
    const st: any = stageById.get(String(l.stageId)) || null;
    const enrolled = !!m.enrolledAt || st?.milestone === 'enrolled' || st?.category === 'converted';
    const lost = !!st && (st.isLostStage || st.category === 'lost' || st.milestone === 'lost');
    const gclid = l.customFields instanceof Map ? l.customFields.get('gclid') : l.customFields?.gclid;
    return {
      id: String(l._id),
      createdAt: iso(l.createdAt),
      updatedAt: iso(l.updatedAt),
      source: l.source || null,
      platform: sd.platform || null,
      campaignId: sd.metaCampaignId || null,
      campaignName: sd.campaignName || utm.campaign || null,
      adSetId: sd.metaAdSetId || sd.adSetId || null,
      adSetName: sd.adSetName || null,
      adId: sd.adId || null,
      adName: sd.adName || null,
      formId: sd.formId || null,
      utmSource: utm.source || null,
      utmMedium: utm.medium || null,
      utmCampaign: utm.campaign || null,
      utmContent: utm.content || null,
      utmTerm: utm.term || null,
      stage: st?.name || null,
      stageMilestone: st?.milestone || null,
      isCustomer: enrolled || PAID.has(l.paymentStatus),
      paymentStatus: l.paymentStatus || null,
      contactedAt: iso(m.contactingAt),
      connectedAt: iso(m.connectedAt),
      qualifiedAt: iso(m.qualifiedAt),
      demoAt: iso(m.demoAt),
      demoAttendedAt: iso(m.demoAttendedAt),
      seatReservedAt: iso(m.seatReservedAt),
      enrolledAt: iso(m.enrolledAt),
      lostAt: iso(m.lostAt),
      stageUpdatedAt: iso(l.stageEnteredAt),
      counselorName: l.assignedTo ? userName.get(String(l.assignedTo)) || null : null,
      firstCallAt: iso(firstCall(l)),
      // Only for a lead that is lost now; a reopened lead keeps no stale reason.
      lostReason: lost ? (l.reasonId && reasonName.get(String(l.reasonId))) || l.lostReason || null : null,
      metaLeadId: (l.metaSubmissionIds || [])[0] || null,
      gclid: gclid ? String(gclid) : null,
    };
  });

  return {
    data,
    range: { from: from.toISOString(), to: to.toISOString(), by },
    page, limit, total, hasMore: page * limit < total,
  };
}
