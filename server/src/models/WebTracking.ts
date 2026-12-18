import mongoose, { Schema, Document } from 'mongoose';
import { leadScopePlugin } from '../services/leadAccess';

/**
 * Website visitor tracking (spec "Website Visitor Tracking — LMS Spec", 5 Dec 2026).
 *
 *   web_visitors  one per browser (visitorId); leadId once that visitor enquires
 *   web_sessions  one per visit (sessionId)
 *   web_events    one per event (eventId, unique — a repeat is a duplicate, not an error)
 *
 * The spec's tables, in MongoDB: no monthly partitions; retention instead by `expireAt` and a TTL
 * index — data not linked to a lead goes 13 months after it was last seen; linking a visitor to a
 * lead removes `expireAt` from all of its data, so it stays as long as the lead. Data sent with the
 * test key (no staging server) is marked `test` and goes after 7 days, never in a report.
 */

export interface IWebVisitor extends Document {
  tenantId: mongoose.Types.ObjectId;
  visitorId: string;
  leadId?: mongoose.Types.ObjectId | null;
  firstSeenAt: Date; lastSeenAt: Date;
  firstSource?: string; firstUtmCampaign?: string;
  sessionCount: number; pageViewCount: number; eventCount: number;
  deviceType?: string; city?: string; region?: string; country?: string;
  consentVersion?: string;
  /** Events in the current clock hour (more than 500 → the visitor is treated as a bot). */
  hourBucket?: string; hourEvents?: number;
  test?: boolean;
  expireAt?: Date | null;
}
const WebVisitorSchema = new Schema<IWebVisitor>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  visitorId: { type: String, required: true, maxlength: 64 },
  leadId: { type: Schema.Types.ObjectId, ref: 'Lead', default: null },
  firstSeenAt: Date, lastSeenAt: Date,
  firstSource: String, firstUtmCampaign: String,
  sessionCount: { type: Number, default: 0 }, pageViewCount: { type: Number, default: 0 }, eventCount: { type: Number, default: 0 },
  deviceType: String, city: String, region: String, country: String,
  consentVersion: String,
  hourBucket: String, hourEvents: { type: Number, default: 0 },
  test: { type: Boolean, default: false },
  expireAt: { type: Date, default: null },
}, { timestamps: true, collection: 'web_visitors' });
WebVisitorSchema.index({ tenantId: 1, visitorId: 1 }, { unique: true });
WebVisitorSchema.index({ tenantId: 1, leadId: 1 }, { partialFilterExpression: { leadId: { $type: 'objectId' } } });
WebVisitorSchema.index({ tenantId: 1, lastSeenAt: -1 });
WebVisitorSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });
// Campaign-limited people see only their leads' rows (services/leadAccess.ts).
WebVisitorSchema.plugin(leadScopePlugin, { path: 'leadId' });
export const WebVisitor = mongoose.model<IWebVisitor>('WebVisitor', WebVisitorSchema);

export interface IWebSession extends Document {
  tenantId: mongoose.Types.ObjectId;
  sessionId: string; visitorId: string;
  leadId?: mongoose.Types.ObjectId | null;
  startedAt: Date; endedAt: Date;
  landingPage?: string; exitPage?: string;
  /** Readable source, set from session_start ('Instagram ad', 'Google', 'Direct'). */
  source?: string;
  referrer?: string; utmSource?: string; utmMedium?: string; utmCampaign?: string; utmTerm?: string; utmContent?: string; gclid?: string; fbclid?: string;
  deviceType?: string; os?: string; browser?: string; screen?: string; lang?: string; city?: string; region?: string; country?: string;
  pageViews: number; clicks: number; activeSeconds: number; events: number;
  converted: boolean;
  test?: boolean;
  expireAt?: Date | null;
}
const WebSessionSchema = new Schema<IWebSession>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  sessionId: { type: String, required: true, maxlength: 64 },
  visitorId: { type: String, required: true, maxlength: 64 },
  leadId: { type: Schema.Types.ObjectId, ref: 'Lead', default: null },
  startedAt: Date, endedAt: Date,
  landingPage: String, exitPage: String, source: String,
  referrer: String, utmSource: String, utmMedium: String, utmCampaign: String, utmTerm: String, utmContent: String, gclid: String, fbclid: String,
  deviceType: String, os: String, browser: String, screen: String, lang: String, city: String, region: String, country: String,
  pageViews: { type: Number, default: 0 }, clicks: { type: Number, default: 0 }, activeSeconds: { type: Number, default: 0 }, events: { type: Number, default: 0 },
  converted: { type: Boolean, default: false },
  test: { type: Boolean, default: false },
  expireAt: { type: Date, default: null },
}, { timestamps: true, collection: 'web_sessions' });
WebSessionSchema.index({ tenantId: 1, sessionId: 1 }, { unique: true });
WebSessionSchema.index({ tenantId: 1, visitorId: 1, startedAt: -1 });
WebSessionSchema.index({ tenantId: 1, startedAt: -1 });
WebSessionSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });
// Campaign-limited people see only their leads' rows (services/leadAccess.ts).
WebSessionSchema.plugin(leadScopePlugin, { path: 'leadId' });
export const WebSession = mongoose.model<IWebSession>('WebSession', WebSessionSchema);

export const WEB_EVENT_TYPES = [
  'session_start', 'page_view', 'click', 'scroll', 'page_leave', 'form_start', 'form_submit',
  'whatsapp_click', 'call_click', 'download', 'web_vitals', 'js_error',
] as const;
export type WebEventType = typeof WEB_EVENT_TYPES[number];

export interface IWebEvent extends Document {
  tenantId: mongoose.Types.ObjectId;
  eventId: string; sessionId: string; visitorId: string;
  type: WebEventType;
  path: string;
  ts: Date; receivedAt: Date;
  props: Record<string, any>;
  deviceType?: string;
  test?: boolean;
  expireAt?: Date | null;
}
const WebEventSchema = new Schema<IWebEvent>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  eventId: { type: String, required: true, maxlength: 64 },
  sessionId: { type: String, required: true, maxlength: 64 },
  visitorId: { type: String, required: true, maxlength: 64 },
  type: { type: String, enum: WEB_EVENT_TYPES, required: true },
  path: { type: String, maxlength: 300, default: '/' },
  ts: { type: Date, required: true },
  receivedAt: { type: Date, required: true },
  props: { type: Schema.Types.Mixed, default: {} },
  deviceType: String,
  test: { type: Boolean, default: false },
  expireAt: { type: Date, default: null },
}, { collection: 'web_events', minimize: false });
WebEventSchema.index({ tenantId: 1, eventId: 1 }, { unique: true });
WebEventSchema.index({ tenantId: 1, sessionId: 1, ts: 1 });
WebEventSchema.index({ tenantId: 1, visitorId: 1, ts: 1 });
WebEventSchema.index({ tenantId: 1, type: 1, ts: -1 });
WebEventSchema.index({ tenantId: 1, path: 1, ts: -1 });
WebEventSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });
export const WebEvent = mongoose.model<IWebEvent>('WebEvent', WebEventSchema);

/**
 * web_clicks_daily: the popular-clicks roll-up (spec). One row per IST day, page and button.
 * Rebuilt every 15 minutes for today and yesterday from web_events (services/websiteTracking/rollup.ts);
 * test-key data never counts. `element` is the button's elementId, else its text, else the click kind.
 */
export interface IWebClickDaily extends Document {
  tenantId: mongoose.Types.ObjectId;
  day: string; path: string; element: string; kind: string;
  label: string; clicks: number; uniqueVisitors: number; leadsAfter: number;
  updatedAt: Date;
}
const WebClickDailySchema = new Schema<IWebClickDaily>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  day: { type: String, required: true },
  path: { type: String, required: true, maxlength: 300 },
  element: { type: String, required: true, maxlength: 120 },
  kind: { type: String, default: 'click' },
  label: { type: String, default: '', maxlength: 80 },
  clicks: { type: Number, default: 0 },
  uniqueVisitors: { type: Number, default: 0 },
  leadsAfter: { type: Number, default: 0 },
}, { timestamps: true, collection: 'web_clicks_daily' });
WebClickDailySchema.index({ tenantId: 1, day: 1, path: 1, element: 1 }, { unique: true });
WebClickDailySchema.index({ tenantId: 1, path: 1, day: 1 });
export const WebClickDaily = mongoose.model<IWebClickDaily>('WebClickDaily', WebClickDailySchema);

/**
 * web_perf_daily: the performance roll-up (spec). One row per IST day, page and device, rebuilt every
 * hour for today and yesterday from web_vitals / js_error events (services/websiteTracking/performance.ts).
 * path '*' = the whole site, deviceType '*' = every device. p75 = 75th percentile (nearest rank), ms
 * except CLS. goodPct = page views whose LCP, INP and CLS (those measured) were all "good".
 */
export interface IWebPerfDaily extends Document {
  tenantId: mongoose.Types.ObjectId;
  day: string; path: string; deviceType: string;
  samples: number; lcpP75?: number | null; inpP75?: number | null; clsP75?: number | null; fcpP75?: number | null; ttfbP75?: number | null; loadP75?: number | null;
  goodPct: number; jsErrors: number;
}
const WebPerfDailySchema = new Schema<IWebPerfDaily>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  day: { type: String, required: true }, path: { type: String, required: true, maxlength: 300 }, deviceType: { type: String, required: true },
  samples: { type: Number, default: 0 },
  lcpP75: Number, inpP75: Number, clsP75: Number, fcpP75: Number, ttfbP75: Number, loadP75: Number,
  goodPct: { type: Number, default: 0 }, jsErrors: { type: Number, default: 0 },
}, { timestamps: true, collection: 'web_perf_daily' });
WebPerfDailySchema.index({ tenantId: 1, day: 1, path: 1, deviceType: 1 }, { unique: true });
export const WebPerfDaily = mongoose.model<IWebPerfDaily>('WebPerfDaily', WebPerfDailySchema);

/** Performance alerts (spec): a page's LCP p75 over 4 s, or JS errors 3× the day before. One per day, kind and page. */
export interface IWebPerfAlert extends Document {
  tenantId: mongoose.Types.ObjectId;
  day: string; kind: 'slow_lcp' | 'js_errors'; path: string; test: boolean;
  value: number; previous?: number; samples?: number; message: string; notified: number;
  createdAt: Date;
}
const WebPerfAlertSchema = new Schema<IWebPerfAlert>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  day: { type: String, required: true }, kind: { type: String, enum: ['slow_lcp', 'js_errors'], required: true },
  path: { type: String, default: '*' }, test: { type: Boolean, default: false },
  value: Number, previous: Number, samples: Number, message: String, notified: { type: Number, default: 0 },
}, { timestamps: true, collection: 'web_perf_alerts' });
WebPerfAlertSchema.index({ tenantId: 1, day: 1, kind: 1, path: 1, test: 1 }, { unique: true });
WebPerfAlertSchema.index({ tenantId: 1, createdAt: -1 });
export const WebPerfAlert = mongoose.model<IWebPerfAlert>('WebPerfAlert', WebPerfAlertSchema);

/** Heatmap backgrounds: a full-page screenshot per page and device, uploaded by staff (no staging site to capture). */
export interface IWebHeatmapShot extends Document {
  tenantId: mongoose.Types.ObjectId;
  path: string; deviceType: string; file: string; mime: string; size: number;
  uploadedBy?: mongoose.Types.ObjectId; createdAt: Date; updatedAt: Date;
}
const WebHeatmapShotSchema = new Schema<IWebHeatmapShot>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  path: { type: String, required: true, maxlength: 300 }, deviceType: { type: String, required: true },
  file: { type: String, required: true }, mime: String, size: Number,
  uploadedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true, collection: 'web_heatmap_shots' });
WebHeatmapShotSchema.index({ tenantId: 1, path: 1, deviceType: 1 }, { unique: true });
export const WebHeatmapShot = mongoose.model<IWebHeatmapShot>('WebHeatmapShot', WebHeatmapShotSchema);
