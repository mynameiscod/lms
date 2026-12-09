/**
 * OpenAI Ads PR C — Website & Advertising Funnel and a lead's journey
 * (services/websiteTracking/adFunnel.ts). Real database; events go in through the real ingest.
 *
 * Covers: session ↔ lead association, funnel aggregation, abandonment (observation window),
 * OTP rate, channel and course rows, date / course / channel filtering, revenue from converted
 * students' fees, test data excluded, tenant isolation, the lead journey (no click references,
 * delivery details only for those allowed).
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);

import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import Fee from '../../models/Fee';
import AdConversion from '../../models/AdConversion';
import { ingestBatch } from '../../services/websiteTracking/ingest';
import { linkVisitorToLead } from '../../services/websiteTracking/link';
import { adFunnel, leadJourney } from '../../services/websiteTracking/adFunnel';

let T: any, OTHER: any, stage: any;
let n = 0;
const id = (p: string) => `${p}_${++n}`;
const now = new Date();
const minsAgo = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();
const day = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);

/** One session through the real ingest. */
async function visit(tenant: any, o: { visitor: string; session: string; channel: 'chatgpt_ads' | 'google_ads' | 'direct'; course?: string; steps: string[]; startMin?: number; device?: string; test?: boolean }) {
  const start = o.startMin ?? 120;
  const sp: any = o.channel === 'chatgpt_ads' ? { utm_source: 'chatgpt', utm_medium: 'paid', utm_campaign: 'java-dec', hasOppref: true }
    : o.channel === 'google_ads' ? { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'brand' } : {};
  const events: any[] = [{ eventId: id('e'), type: 'session_start', ts: minsAgo(start), path: '/courses/java-full-stack', props: sp }];
  o.steps.forEach((ty, i) => events.push({ eventId: id('e'), type: ty, ts: minsAgo(start - 1 - i), path: '/courses/java-full-stack', props: o.course ? { course: o.course, formId: 'course' } : {} }));
  const r = await ingestBatch(String(tenant), {
    visitorId: o.visitor, sessionId: o.session, consent: { analytics: true, version: '1' },
    device: { type: o.device || 'mobile', os: 'Android', browser: 'Chrome' }, events,
  }, { test: !!o.test });
  expect(r.status).toBe(202);
}

async function websiteLead(tenant: any, o: { channel: string; course?: string; qualified?: boolean; enrolled?: boolean; fee?: number; visitor?: string; createdAgoMin?: number }) {
  const created = new Date(now.getTime() - (o.createdAgoMin ?? 60) * 60_000);
  const studentId = o.fee ? new mongoose.Types.ObjectId() : undefined;
  const lead: any = await Lead.create({
    tenantId: tenant, createdBy: new mongoose.Types.ObjectId(), name: id('L'), phone: `9${String(100000000 + n).slice(-9)}`, source: 'website', stageId: stage._id,
    attribution: { channel: o.channel, form: 'course', courseKey: o.course, consent: { adMeasurement: true }, enquiryAt: created, lastTouch: { campaign: o.channel === 'chatgpt_ads' ? 'java-dec' : 'brand', landingUrl: 'https://www.codebegun.com/courses/java-full-stack' } },
    milestones: { ...(o.qualified ? { qualifiedAt: created } : {}), ...(o.enrolled ? { enrolledAt: created } : {}) },
    ...(studentId ? { convertedStudentId: studentId } : {}),
  } as any);
  await Lead.collection.updateOne({ _id: lead._id }, { $set: { createdAt: created } });
  if (studentId) await Fee.collection.insertOne({ tenantId: tenant, studentId, totalAmount: 50000, paidAmount: o.fee, status: 'partial', payments: [], installments: [] } as any);
  if (o.visitor) await linkVisitorToLead(tenant, lead._id, o.visitor);
  return lead;
}

beforeAll(async () => { await startMongo(); });
afterAll(async () => { await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  const t: any = await Tenant.create({ name: 'A', slug: 'a-funnel', domain: 'a.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  const o: any = await Tenant.create({ name: 'B', slug: 'b-funnel', domain: 'b.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  T = t._id; OTHER = o._id;
  stage = await LeadStage.create({ tenantId: T, name: 'New', order: 0, color: '#000000', isActive: true, milestone: 'new', isDefault: true } as any);

  // ChatGPT ad: 3 visitors. v1 enquires (OTP ok), v2 abandons the form, v3 only views.
  await visit(T, { visitor: 'v1', session: 's1', channel: 'chatgpt_ads', course: 'java', steps: ['content_view', 'form_start', 'otp_request', 'otp_verify', 'form_submit'] });
  await visit(T, { visitor: 'v2', session: 's2', channel: 'chatgpt_ads', course: 'java', steps: ['form_start', 'otp_request', 'otp_fail'] });
  await visit(T, { visitor: 'v3', session: 's3', channel: 'chatgpt_ads', course: 'java', steps: ['page_view'] });
  // Google ad: 1 visitor, a technical failure; and one who started a form 5 minutes ago (still inside the window).
  await visit(T, { visitor: 'v4', session: 's4', channel: 'google_ads', course: 'python', steps: ['form_start', 'form_error'], device: 'desktop' });
  await visit(T, { visitor: 'v5', session: 's5', channel: 'google_ads', course: 'python', steps: ['form_start'], startMin: 6, device: 'desktop' });
  // Test data and another institute never count.
  await visit(T, { visitor: 'vt', session: 'st', channel: 'chatgpt_ads', course: 'java', steps: ['form_start', 'form_submit'], test: true });
  await visit(OTHER, { visitor: 'vo', session: 'so', channel: 'chatgpt_ads', course: 'java', steps: ['form_start', 'form_submit'] });

  await websiteLead(T, { channel: 'chatgpt_ads', course: 'java', qualified: true, enrolled: true, fee: 30000, visitor: 'v1' });
  await websiteLead(T, { channel: 'google_ads', course: 'python', qualified: true });
  await websiteLead(OTHER, { channel: 'chatgpt_ads', course: 'java', enrolled: true, fee: 99999 });
  // A manual lead is not a website enquiry.
  await Lead.create({ tenantId: T, createdBy: new mongoose.Types.ObjectId(), name: 'Manual', phone: '9000000099', source: 'manual', stageId: stage._id } as any);
});

describe('the funnel', () => {
  it('counts website stages from sessions and CRM stages from website leads', async () => {
    const f = await adFunnel(String(T), { from: day(now), to: day(now) }, now);
    expect(f.kpis).toMatchObject({
      sessions: 5, visitors: 5, formStarts: 4, otpRequested: 2, otpVerified: 1, otpFailed: 1, otpVerificationRate: 50,
      submissions: 1, technicalFailures: 1, leads: 2, qualified: 2, admissions: 1, revenue: 30000,
    });
    // Abandoned: s2 and s4 (s5 started 5 min ago, inside the 30-minute window) of 3 observable starts.
    expect(f.kpis.abandoned).toBe(2);
    expect(f.kpis.abandonmentRate).toBe(66.7);
    expect(f.kpis.visitorToLeadRate).toBe(40);
    expect(f.kpis.leadToAdmissionRate).toBe(50);
    expect(f.stages.map((s: any) => [s.key, s.count])).toEqual([
      ['visitors', 5], ['engaged', 5], ['form_starts', 4], ['submissions', 1], ['leads', 2], ['qualified', 2], ['admissions', 1],
    ]);
    expect(f.stages[3]).toMatchObject({ fromPrevious: 25, dropOff: 3 });
  });

  it('a shorter observation window counts the recent start as abandoned too', async () => {
    const f = await adFunnel(String(T), { from: day(now), to: day(now), abandonMinutes: 5 }, now);
    expect(f.kpis.abandoned).toBe(3);
  });

  it('rows per channel and per course', async () => {
    const f = await adFunnel(String(T), { from: day(now), to: day(now) }, now);
    const chat: any = f.channels.find((c: any) => c.key === 'chatgpt_ads');
    expect(chat).toMatchObject({ label: 'ChatGPT Ads', sessions: 3, visitors: 3, formStarts: 2, leads: 1, admissions: 1, revenue: 30000 });
    expect(f.channels.find((c: any) => c.key === 'google_ads')).toMatchObject({ sessions: 2, leads: 1, qualified: 1, revenue: 0 });
    const java: any = f.courses.find((c: any) => c.key === 'java');
    expect(java).toMatchObject({ visitors: 3, formStarts: 2, leads: 1, admissions: 1, revenue: 30000, conversionRate: 33.3, dropOffRate: 50 });
  });

  it('filters by channel, course and device', async () => {
    const byChannel = await adFunnel(String(T), { from: day(now), to: day(now), channel: 'google_ads' }, now);
    expect(byChannel.kpis).toMatchObject({ sessions: 2, leads: 1, admissions: 0 });
    const byCourse = await adFunnel(String(T), { from: day(now), to: day(now), course: 'java' }, now);
    expect(byCourse.kpis).toMatchObject({ sessions: 3, leads: 1, revenue: 30000 });
    const desktop = await adFunnel(String(T), { from: day(now), to: day(now), device: 'desktop' }, now);
    expect(desktop.kpis.sessions).toBe(2);
  });

  it('filters by date: nothing in a range before the data', async () => {
    const past = new Date(now.getTime() - 40 * 86_400_000);
    const f = await adFunnel(String(T), { from: day(past), to: day(past) }, now);
    expect(f.kpis).toMatchObject({ sessions: 0, leads: 0, revenue: 0 });
  });

  it('never claims spend it does not have', async () => {
    const f = await adFunnel(String(T), {}, now);
    expect(JSON.stringify(f.kpis)).not.toMatch(/cpl|roas|spend/i);
  });
});

describe('a lead’s journey', () => {
  it('timeline of visits, enquiry, conversion and first contact — delivery details only when allowed', async () => {
    const lead: any = await Lead.findOne({ tenantId: T, 'attribution.channel': 'chatgpt_ads' }).lean();
    await Lead.updateOne({ _id: lead._id }, { $push: { activities: { type: 'call', description: 'Called', createdBy: new mongoose.Types.ObjectId(), createdAt: new Date() } } });
    await AdConversion.create({ tenantId: T, leadId: lead._id, provider: 'openai', eventType: 'lead_created', eventId: `cb-lead-${lead._id}-lead_created`, eventTime: lead.createdAt, status: 'delivered', attempts: 2, deliveredAt: new Date(), lastError: '' } as any);

    const j: any = await leadJourney(String(T), String(lead._id), { canSeeDelivery: false });
    expect(j.acquisition).toMatchObject({ channel: 'chatgpt_ads', channelLabel: 'ChatGPT Ads', platform: 'OpenAI (ChatGPT)', campaign: 'java-dec', adConsent: true });
    expect(j.conversion).toEqual({ status: 'delivered', at: expect.any(Date), validateOnly: false });
    const kinds = j.timeline.map((t: any) => t.kind);
    for (const k of ['visit', 'content_view', 'form_start', 'otp_verify', 'form_submit', 'lead_created', 'conversion', 'contacted']) expect(kinds).toContain(k);
    expect(j.firstVisitAt).toBeTruthy();

    const admin: any = await leadJourney(String(T), String(lead._id), { canSeeDelivery: true });
    expect(admin.conversion.attempts).toBe(2);
  });

  it('another institute cannot read it', async () => {
    const lead: any = await Lead.findOne({ tenantId: T, 'attribution.channel': 'chatgpt_ads' }).lean();
    expect(await leadJourney(String(OTHER), String(lead._id), { canSeeDelivery: true })).toBeNull();
  });
});
