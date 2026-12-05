/**
 * Website visitor tracking, phase 2: visits ↔ leads.
 *
 * - `linkVisitorToLead` runs when `website-lead` carries a `visitorId`. The visitor (web_visitors) is
 *   the source of truth: one lead can have many visitors (devices); a visitor belongs to one lead
 *   (the latest enquiry wins). Linked data loses its expiry — it is kept as long as the lead.
 * - `visitsForLead` builds the lead page's "Website visits" panel from the raw sessions and events.
 * - `deleteVisitorData` / `deleteLeadVisitorData` answer delete requests (and lead deletion).
 */
import mongoose from 'mongoose';
import Lead from '../../models/Lead';
import { WebVisitor, WebSession, WebEvent } from '../../models/WebTracking';
import { sourceOf } from './ingest';

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
/** The tracker's ids: 1–64 safe characters. Anything else is ignored (the lead still saves). */
export const cleanTrackingId = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  return s.length >= 1 && s.length <= 64 && /^[A-Za-z0-9_.:-]+$/.test(s) ? s : '';
};

/**
 * Link a visitor (and the enquiry's session) to a lead. Never throws — a tracking problem must not
 * lose an enquiry. A visitorId the LMS has not seen yet still gets a visitor row holding the link,
 * so the events that arrive later land on the lead too.
 */
export async function linkVisitorToLead(tenantId: any, leadId: any, rawVisitorId: unknown, rawSessionId?: unknown): Promise<boolean> {
  const visitorId = cleanTrackingId(rawVisitorId);
  if (!visitorId) return false;
  const sessionId = cleanTrackingId(rawSessionId);
  try {
    const t = oid(tenantId); const l = oid(leadId);
    await Lead.updateOne({ _id: l, tenantId: t }, { $set: { visitorId } });
    // Real data is kept with the lead; test-key data still goes after its 7 days.
    await WebVisitor.updateOne(
      { tenantId: t, visitorId },
      { $set: { leadId: l }, $setOnInsert: { test: false, sessionCount: 0, pageViewCount: 0, eventCount: 0 } },
      { upsert: true },
    );
    await WebVisitor.updateOne({ tenantId: t, visitorId, test: { $ne: true } }, { $unset: { expireAt: 1 } });
    await WebSession.updateMany({ tenantId: t, visitorId }, { $set: { leadId: l } });
    await WebSession.updateMany({ tenantId: t, visitorId, test: { $ne: true } }, { $unset: { expireAt: 1 } });
    await WebEvent.updateMany({ tenantId: t, visitorId, test: { $ne: true }, expireAt: { $ne: null } }, { $unset: { expireAt: 1 } });
    if (sessionId) await WebSession.updateOne({ tenantId: t, sessionId, visitorId }, { $set: { converted: true } });
    return true;
  } catch (e) {
    console.error('[website-tracking] link failed', e);
    return false;
  }
}

/** Duplicate leads merged into one: their visitors follow the lead that stays. */
export async function moveVisitorsToLead(tenantId: any, fromLeadIds: any[], toLeadId: any): Promise<void> {
  const t = oid(tenantId); const from = fromLeadIds.map(oid); const to = oid(toLeadId);
  await WebVisitor.updateMany({ tenantId: t, leadId: { $in: from } }, { $set: { leadId: to } });
  await WebSession.updateMany({ tenantId: t, leadId: { $in: from } }, { $set: { leadId: to } });
}

/* ── Delete requests ───────────────────────────────────────────────────────── */
export interface DeleteCounts { visitors: number; sessions: number; events: number }

export async function deleteVisitorData(tenantId: any, rawVisitorIds: unknown[]): Promise<DeleteCounts> {
  const t = oid(tenantId);
  const ids = rawVisitorIds.map(cleanTrackingId).filter(Boolean);
  if (!ids.length) return { visitors: 0, sessions: 0, events: 0 };
  const [e, s, v] = await Promise.all([
    WebEvent.deleteMany({ tenantId: t, visitorId: { $in: ids } }),
    WebSession.deleteMany({ tenantId: t, visitorId: { $in: ids } }),
    WebVisitor.deleteMany({ tenantId: t, visitorId: { $in: ids } }),
  ]);
  await Lead.updateMany({ tenantId: t, visitorId: { $in: ids } }, { $unset: { visitorId: 1 } });
  return { visitors: v.deletedCount || 0, sessions: s.deletedCount || 0, events: e.deletedCount || 0 };
}

/** Everything tracked for a lead: every visitor linked to it, plus the one saved on the lead. */
export async function deleteLeadVisitorData(tenantId: any, leadId: any, leadVisitorId?: string): Promise<DeleteCounts> {
  const t = oid(tenantId);
  const linked = (await WebVisitor.find({ tenantId: t, leadId: oid(leadId) }).select('visitorId').lean()).map((v: any) => v.visitorId);
  const ids = [...new Set([...linked, ...(leadVisitorId ? [leadVisitorId] : [])])];
  return deleteVisitorData(tenantId, ids);
}

/* ── The lead page's panel ─────────────────────────────────────────────────── */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const NAMED: [RegExp, string][] = [
  [/(^|\.)google\./, 'Google'], [/(^|\.)bing\./, 'Bing'], [/instagram/, 'Instagram'], [/(^|\.)(facebook|fb)\./, 'Facebook'],
  [/youtube|youtu\.be/, 'YouTube'], [/linkedin|lnkd\.in/, 'LinkedIn'], [/(^|\.)t\.co$|twitter|x\.com/, 'X (Twitter)'],
  [/whatsapp|wa\.me/, 'WhatsApp'], [/chatgpt|openai/, 'ChatGPT'], [/duckduckgo/, 'DuckDuckGo'],
];
const PAID = /^(cpc|ppc|paid|paid[_-]?social|ads?|display|cpm|sponsored)$/i;

/** "Instagram ad", "Google", "Direct" — what a counsellor reads in the timeline. */
export function sourceLabel(s: { utmSource?: string; utmMedium?: string; gclid?: string; fbclid?: string; referrer?: string }): string {
  const utm = String(s.utmSource || '').trim().toLowerCase();
  if (utm) {
    const named = NAMED.find(([re]) => re.test(`${utm}.`) || re.test(utm));
    const base = named ? named[1] : cap(utm.replace(/[_-]+/g, ' '));
    const short = { ig: 'Instagram', fb: 'Facebook', yt: 'YouTube' }[utm];
    return `${short || base}${PAID.test(String(s.utmMedium || '')) ? ' ad' : ''}`;
  }
  if (s.gclid) return 'Google ad';
  if (s.fbclid) return 'Facebook';
  const src = sourceOf({ referrer: s.referrer || '' });
  if (src === 'direct') return 'Direct';
  const named = NAMED.find(([re]) => re.test(src));
  return named ? named[1] : src;
}

const COURSE_PAGE = /(^|\/)(courses?|programs?|fees?)(\/|$)|full-stack|data-(science|analytics)|genai|java|python/i;
const CLICK_TYPES = ['click', 'whatsapp_click', 'call_click', 'download'];
const MAX_SESSIONS = 50;

export interface VisitPage { path: string; title?: string; views: number; seconds: number }
export interface VisitSession {
  sessionId: string; visitorId: string; startedAt: Date; endedAt?: Date; source: string; campaign?: string;
  landingPage?: string; pages: VisitPage[]; clicks: string[]; activeSeconds: number; deviceType?: string; city?: string;
  converted: boolean; test: boolean;
}
export interface LeadVisits {
  linked: boolean; visitors: number; sessions: VisitSession[]; totalSessions: number;
  summary: string; topInterest: VisitPage[]; hot: boolean; lastVisitAt?: Date; firstSource?: string; firstCampaign?: string;
}

const days = (a: Date, b: Date) => Math.max(1, Math.ceil((b.getTime() - a.getTime()) / 86_400_000));
const pageName = (p: VisitPage) => p.title || p.path;

export async function visitsForLead(tenantId: any, leadId: any, now = new Date()): Promise<LeadVisits> {
  const t = oid(tenantId);
  const lead: any = await Lead.findOne({ _id: oid(leadId), tenantId: t }).select('visitorId createdAt').lean();
  const visitorRows: any[] = await WebVisitor.find({ tenantId: t, leadId: oid(leadId) }).select('visitorId firstSource firstUtmCampaign firstSeenAt').lean();
  const visitorIds = [...new Set([...visitorRows.map((v) => v.visitorId), ...(lead?.visitorId ? [lead.visitorId] : [])])];
  const empty: LeadVisits = { linked: visitorIds.length > 0, visitors: visitorIds.length, sessions: [], totalSessions: 0, summary: '', topInterest: [], hot: false };
  if (!visitorIds.length) return empty;

  const sessionFilter = { tenantId: t, visitorId: { $in: visitorIds } };
  const [rows, totalSessions] = await Promise.all([
    WebSession.find(sessionFilter).sort({ startedAt: -1 }).limit(MAX_SESSIONS).lean(),
    WebSession.countDocuments(sessionFilter),
  ]);
  if (!rows.length) return empty;
  const events: any[] = await WebEvent.find({ tenantId: t, sessionId: { $in: rows.map((s: any) => s.sessionId) }, type: { $in: ['page_view', 'page_leave', ...CLICK_TYPES] } })
    .select('sessionId type path ts props.title props.label props.activeSeconds props.file').sort({ ts: 1 }).limit(20_000).lean();

  const bySession = new Map<string, any[]>();
  for (const e of events) { const a = bySession.get(e.sessionId) || []; a.push(e); bySession.set(e.sessionId, a); }
  const allPages = new Map<string, VisitPage>();
  const sessions: VisitSession[] = rows.map((s: any) => {
    const pages = new Map<string, VisitPage>();
    const clicks: string[] = [];
    for (const e of bySession.get(s.sessionId) || []) {
      const page: VisitPage = pages.get(e.path) || { path: e.path, views: 0, seconds: 0 };
      const all: VisitPage = allPages.get(e.path) || { path: e.path, views: 0, seconds: 0 };
      if (e.type === 'page_view') { page.views += 1; all.views += 1; if (e.props?.title) { page.title = e.props.title; all.title = e.props.title; } }
      if (e.type === 'page_leave') { const n = Number(e.props?.activeSeconds) || 0; page.seconds += n; all.seconds += n; }
      if (CLICK_TYPES.includes(e.type)) {
        const label = e.type === 'whatsapp_click' ? 'WhatsApp' : e.type === 'call_click' ? 'Call' : e.type === 'download' ? `Download${e.props?.file ? `: ${String(e.props.file).split('/').pop()}` : ''}` : String(e.props?.label || '').trim();
        if (label && !clicks.includes(label)) clicks.push(label);
      }
      if (e.type === 'page_view' || e.type === 'page_leave') { pages.set(e.path, page); allPages.set(e.path, all); }
    }
    return {
      sessionId: s.sessionId, visitorId: s.visitorId, startedAt: s.startedAt, endedAt: s.endedAt,
      source: sourceLabel(s), campaign: s.utmCampaign || undefined, landingPage: s.landingPage,
      pages: [...pages.values()], clicks: clicks.slice(0, 12), activeSeconds: s.activeSeconds || 0,
      deviceType: s.deviceType, city: s.city, converted: !!s.converted, test: !!s.test,
    };
  });

  // Summary: "5 visits in 9 days · viewed Java fees 3 times · came from Instagram ad Dec-Java".
  const first = sessions[sessions.length - 1]; const last = sessions[0];
  const parts = [`${totalSessions} visit${totalSessions === 1 ? '' : 's'}${totalSessions > 1 ? ` in ${days(first.startedAt, last.endedAt || last.startedAt)} day${days(first.startedAt, last.endedAt || last.startedAt) === 1 ? '' : 's'}` : ''}`];
  const mostViewed = [...allPages.values()].sort((a, b) => b.views - a.views)[0];
  if (mostViewed && mostViewed.views > 1) parts.push(`viewed ${pageName(mostViewed)} ${mostViewed.views} times`);
  parts.push(`came from ${first.source}${first.campaign ? ` "${first.campaign}"` : ''}`);

  const pagesByTime = [...allPages.values()].filter((p) => p.seconds > 0 || p.views > 0)
    .sort((a, b) => b.seconds - a.seconds || b.views - a.views);
  const coursePages = pagesByTime.filter((p) => COURSE_PAGE.test(p.path));
  const topInterest = (coursePages.length ? coursePages : pagesByTime).slice(0, 3);

  // Hot: back on the site within the last 24 hours, in a visit other than the one that enquired.
  const dayAgo = now.getTime() - 86_400_000;
  const hot = sessions.some((s) => (s.endedAt || s.startedAt).getTime() >= dayAgo && !s.converted
    && (!lead?.createdAt || s.startedAt.getTime() > new Date(lead.createdAt).getTime()));

  return {
    linked: true, visitors: visitorIds.length, sessions, totalSessions, summary: parts.join(' · '), topInterest, hot,
    lastVisitAt: last.endedAt || last.startedAt, firstSource: first.source, firstCampaign: first.campaign,
  };
}
