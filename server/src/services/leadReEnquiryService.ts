/**
 * A person who is already a lead enquires again: a new ad form, the website, an enquiry form.
 *
 * Until now the second enquiry was filed as a quiet note on the old lead and nobody was told. A lead
 * that was cold or "not interested" a month ago, and is interested now, stayed buried. Now the lead:
 *   - gets a visible "enquired again" entry on its timeline (with the ad, when there is one)
 *   - is raised to hot priority if it was cold or warm
 *   - is flagged (reEnquiryUnseen) until somebody works it, which drives the badge and the filter
 *   - notifies the assigned person (or the institute admins when nobody owns it yet)
 *
 * A lead in a Lost stage that comes back is reopened as CRM automation → "When a Lost lead comes back"
 * says (services/leadComebackService.ts, 2026-12-11; default: back to New Lead with a follow-up due
 * now). Any other stage stays as it is. No second lead is created: one person, one lead, with the
 * whole history in one place.
 *
 * Every channel comes through here: Meta forms, the website, landing pages, enquiry forms, Google
 * Ads, the skill assessment, and WhatsApp (a message counts only when the lead is Lost or was archived,
 * otherwise every reply in a live chat would be "came back").
 *
 * Never throws: recording a repeat enquiry must not make the form submission fail.
 */
import mongoose from 'mongoose';
import { prioritySettings } from './leadPriority/applyPriority';
import Lead from '../models/Lead';
import User from '../models/User';
import { createNotifications } from '../notifications/notificationService';
import { emitToUser } from '../realtime/userSocket';
import { settingsOf, deliver, Alert } from './leadAlertService';
import { handleComeback, daysAgoText, ComebackOutcome } from './leadComebackService';
import LeadStage from '../models/LeadStage';
import { milestoneFromLegacy } from '../config/leadMilestones';

/** Two submissions this close together are the same enquiry (a double tap), not a returning person. */
export const RE_ENQUIRY_QUIET_MS = 10 * 60 * 1000;
const MAX_HISTORY = 20;

export type ReEnquiryChannel = 'meta_form' | 'website' | 'enquiry_form' | 'landing_page' | 'google_ads' | 'chatgpt_ads' | 'whatsapp' | 'assessment';

export interface ReEnquiryInput {
  channel: ReEnquiryChannel;
  note?: string;
  adId?: string; adName?: string; campaignName?: string; formId?: string;
  at?: Date;
  /** Count it only when the lead sits in a Lost stage (a WhatsApp message in a live chat is not "came back"). */
  onlyIfLost?: boolean;
}

const CHANNEL_LABELS: Record<ReEnquiryChannel, string> = {
  meta_form: 'a Meta ad form', website: 'the website', landing_page: 'a landing page', enquiry_form: 'an enquiry form',
  google_ads: 'a Google Ads form', chatgpt_ads: 'a ChatGPT ad', whatsapp: 'WhatsApp', assessment: 'the skill assessment',
};
const channelLabel = (c: ReEnquiryChannel) => CHANNEL_LABELS[c] || 'an enquiry form';

/** Who hears about it: the owner, else the institute admins, so it is never nobody's. */
async function audience(tenantId: string, ownerId: string | null | undefined): Promise<string[]> {
  if (ownerId) return [String(ownerId)];
  const admins = await User.find({ tenantId, role: 'TENANT_ADMIN', isActive: { $ne: false } }).select('_id').limit(10).lean();
  return admins.map((a: any) => String(a._id));
}

/** The alert: through Lead Alerts (popup, push, email, WhatsApp as the admin set them), else bell + popup. */
export const comebackTell = {
  send: async (tenantId: string, userIds: string[], a: Omit<Alert, 'tenantId' | 'userId'>): Promise<void> => {
    const s = await settingsOf(tenantId).catch(() => ({ enabled: false }));
    for (const userId of userIds) {
      const alert: Alert = { ...a, tenantId, userId };
      if (s?.enabled) { await deliver(alert, s).catch((e: any) => console.warn('[lead-reenquiry] alert failed', e?.message)); continue; }
      await createNotifications(tenantId, [userId], 'general', a.title, a.body, a.link).catch(() => undefined);
      emitToUser(userId, 'lead:assigned', { title: a.title, body: a.body, link: a.link, count: 1 });
    }
  },
};

/** What the alert says, given what happened to the lead. */
export function comebackAlert(name: string, leadId: string, how: string, out: ComebackOutcome, description: string): Omit<Alert, 'tenantId' | 'userId'> {
  const lost = out.wasLost;
  if (out.fromSystem) {
    return {
      stage: 'comeback', leadIds: [leadId], link: `/leads/${leadId}`,
      title: `🔁 ${name} enquired again: new lead for you`,
      body: `Was parked with the System counsellor. Enquired again via ${how}${out.toStageName ? `, now in ${out.toStageName}` : ''}. Read the old notes, then call them.`.slice(0, 300),
      waLine: `${name}, who was parked with the System counsellor, enquired again via ${how}`.slice(0, 300),
    };
  }
  const ago = lost?.days !== undefined ? daysAgoText(lost.days) : '';
  if (lost && out.reopened) {
    return {
      stage: 'comeback', leadIds: [leadId], link: `/leads/${leadId}`,
      title: `🔁 ${name} came back: reopened`,
      body: `Was Lost${lost.reason ? ` (${lost.reason})` : ''}${ago ? ` ${ago}` : ''}. Enquired again via ${how}, now in ${out.toStageName}. Call them now.`.slice(0, 300),
      waLine: `${name}, who was marked Lost${ago ? ` ${ago}` : ''}, enquired again via ${how} and is back in ${out.toStageName}`.slice(0, 300),
    };
  }
  if (lost) {
    return {
      stage: 'comeback', leadIds: [leadId], link: `/leads/${leadId}`,
      title: `🔁 ${name} enquired again (still Lost)`,
      body: `Was Lost${lost.reason ? ` (${lost.reason})` : ''}${ago ? ` ${ago}` : ''}. Enquired again via ${how}. Open the lead to reopen it.`.slice(0, 300),
      waLine: `${name}, who was marked Lost${ago ? ` ${ago}` : ''}, enquired again via ${how}`.slice(0, 300),
    };
  }
  return {
    stage: 'reenquiry', leadIds: [leadId], link: `/leads/${leadId}`,
    title: `${name} enquired again`, body: description.replace('🔁 ', '').slice(0, 200),
    waLine: `${name} enquired again via ${how}`.slice(0, 300),
  };
}

/** "after 31 days" / "again today": how long since the last time we heard from them. */
export const gapText = (since: Date | undefined, now: Date): string => {
  if (!since) return '';
  const days = Math.floor((now.getTime() - new Date(since).getTime()) / 86_400_000);
  return days >= 1 ? ` — ${days} day${days === 1 ? '' : 's'} after their last enquiry` : '';
};

/**
 * Leads saved before lastEnquiryAt existed get it once (idempotent, on server start): the latest repeat
 * enquiry, else when the lead came in.
 */
export async function backfillLastEnquiryAt(): Promise<number> {
  const r = await Lead.collection.updateMany({ lastEnquiryAt: { $exists: false } }, [{ $set: { lastEnquiryAt: { $ifNull: ['$lastReEnquiryAt', '$createdAt'] } } }]);
  return r.modifiedCount;
}

export async function recordReEnquiry(tenantId: string, leadId: string | mongoose.Types.ObjectId, input: ReEnquiryInput): Promise<ComebackOutcome | undefined> {
  try {
    const now = input.at || new Date();
    const lead: any = await Lead.findOne({ _id: leadId, tenantId }).select('name assignedTo createdAt lastReEnquiryAt priority createdBy stageId').lean();
    if (!lead) return undefined;
    if (input.onlyIfLost) {
      const st: any = lead.stageId ? await LeadStage.findOne({ _id: lead.stageId, tenantId }).select('milestone category isLostStage').lean() : null;
      if (!st || milestoneFromLegacy(st) !== 'lost') return undefined;
    }
    const last: Date | undefined = lead.lastReEnquiryAt || lead.createdAt;
    if (lead.lastReEnquiryAt && now.getTime() - new Date(lead.lastReEnquiryAt).getTime() < RE_ENQUIRY_QUIET_MS) return undefined;

    const how = channelLabel(input.channel);
    const ad = [input.campaignName, input.adName].filter(Boolean).join(' › ');
    const description = `🔁 Enquired again via ${how}${ad ? ` (${ad})` : ''}${gapText(last, now)}.${input.note ? ` Message: ${input.note}` : ''}`.slice(0, 600);

    await Lead.updateOne({ _id: lead._id }, {
      $inc: { reEnquiryCount: 1 },
      $set: { lastReEnquiryAt: now, lastEnquiryAt: now, reEnquiryUnseen: true },
      $push: {
        activities: { type: 'note', description, createdBy: lead.createdBy, createdAt: now },
        reEnquiries: { $each: [{ at: now, channel: input.channel, adId: input.adId, adName: input.adName, campaignName: input.campaignName, formId: input.formId, note: input.note?.slice(0, 300) }], $slice: -MAX_HISTORY },
      },
    });
    // With Lead Scoring on, priority follows the rules (year, degree, course); a repeat enquiry is
    // shown by the "Enquired again" banner instead. Off: the old behaviour, a repeat makes it Hot.
    if (!(await prioritySettings(tenantId)).active && (lead.priority === 'cold' || lead.priority === 'warm')) {
      await Lead.updateOne({ _id: lead._id, priority: { $in: ['cold', 'warm'] } }, { $set: { priority: 'hot' } });
    }

    // A Lost lead: reopen it (or just flag it) as the institute's settings say.
    const out = await handleComeback(String(tenantId), lead._id, `${how}${ad ? ` (${ad})` : ''}`, now);
    if (out.wasLost || out.enrolled) {
      await Lead.updateOne({ _id: lead._id }, { $set: {
        ...(out.wasLost ? {
          'reEnquiries.$[e].wasLost': true, 'reEnquiries.$[e].lostStage': out.wasLost.stageName,
          'reEnquiries.$[e].lostReason': out.wasLost.reason?.slice(0, 300), 'reEnquiries.$[e].lostAt': out.wasLost.at,
          'reEnquiries.$[e].lostDays': out.wasLost.days, 'reEnquiries.$[e].reopened': !!out.reopened,
          ...(out.toStageName ? { 'reEnquiries.$[e].reopenedTo': out.toStageName } : {}),
        } : {}),
        ...(out.enrolled ? { 'reEnquiries.$[e].enrolled': true } : {}),
      } }, { arrayFilters: [{ 'e.at': now }] });
    }

    // Tell the owner (after any reassignment); with no owner, the institute admins.
    const owner = out.ownerId !== undefined ? out.ownerId : (lead.assignedTo ? String(lead.assignedTo) : null);
    const who = await audience(String(tenantId), owner);
    await comebackTell.send(String(tenantId), who, comebackAlert(lead.name || 'A lead', String(lead._id), how, out, description));
    return out;
  } catch (e: any) {
    console.warn('[lead-reenquiry] could not record the repeat enquiry:', e?.message);
    return undefined;
  }
}
