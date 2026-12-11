/**
 * Separate course codes for the three AI courses (2026-12-11).
 *
 * The website sent `generative_ai` for Artificial Intelligence, Generative AI Developer and the new
 * Agentic AI, so the CRM mixed them. Leads now store the course NAME; the old code is told apart by
 * the page the enquiry came from, then the message. These tests pin that, the website-lead endpoint,
 * the old-lead backfill, the Agentic AI script, and that the reports see three separate courses.
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo } from './mongoHarness';
import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import { WebsiteCourse } from '../../models/WebsiteBatch';
import { submitWebsiteLead } from '../../controllers/publicLeadController';
import { courseNamesForLead, forgetCourseNames, pathOf } from '../../services/leadCourseCodes';
import { separateLeadCourses } from '../../services/leadCourseBackfill';
import { addAgenticAiCourse } from '../../scripts/addAgenticAiCourse';
import { admissionsReport } from '../../services/admissionsReportService';
import { leadDashboard } from '../../services/leadDashboardService';
import { offeredCourseNames } from '../../services/leadPriority/applyPriority';

jest.setTimeout(240_000);

const app = express();
app.use(express.json());
app.post('/public/:tenantSlug/website-lead', submitWebsiteLead);

let tid: mongoose.Types.ObjectId; let T: string; let adminId: mongoose.Types.ObjectId; let stageId: any;

/** Phone numbers are stored normalised (+91…), so find by the last ten digits. */
const byPhone = (p: string): Promise<any> => Lead.findOne({ tenantId: tid, phone: { $regex: `${p}$` } }).lean() as any;

const course = (key: string, name: string, site?: { title?: string; pageUrl?: string }) =>
  WebsiteCourse.create({ tenantId: T, key, name, active: true, ...(site ? { site: { published: true, ...site } } : {}) } as any);

beforeAll(async () => {
  await startMongo();
  adminId = new mongoose.Types.ObjectId();
  tid = (await Tenant.create({ name: 'CodeBegun', slug: 'cb-courses', domain: 'cb-courses.test', isActive: true, adminId } as any))._id as any;
  T = String(tid);
  stageId = (await LeadStage.create({ tenantId: tid, name: 'New', isDefault: true, order: 1 } as any))._id;
  // As production has them: the AI-ML course keeps the generative_ai key, with its page title.
  await course('java_full_stack', 'Java Full Stack with AI', { title: 'Java Full Stack with AI', pageUrl: '/courses/java-full-stack' });
  await course('generative_ai', 'Generative AI / AI-ML', { title: 'Artificial Intelligence', pageUrl: '/courses/ai-ml' });
  await course('generative_ai_developer', 'Generative AI Developer', { title: 'Generative AI Developer', pageUrl: '/generative-ai-course' });
});
afterAll(stopMongo);
beforeEach(() => forgetCourseNames());

describe('course codes → names', () => {
  it('files each new code under its own course', async () => {
    expect(await courseNamesForLead(T, 'artificial_intelligence')).toEqual(['Artificial Intelligence']);
    expect(await courseNamesForLead(T, 'generative_ai_developer')).toEqual(['Generative AI Developer']);
    // Before the course exists on the platform: still its proper name, not a raw code.
    expect(await courseNamesForLead(T, 'agentic_ai')).toEqual(['Agentic AI']);
    expect(await courseNamesForLead(T, 'java_full_stack')).toEqual(['Java Full Stack with AI']);
  });

  it('tells the old generative_ai code apart by the page the form was on', async () => {
    expect(await courseNamesForLead(T, 'generative_ai', { pageUrl: 'https://www.codebegun.com/generative-ai-course?utm_source=x' })).toEqual(['Generative AI Developer']);
    expect(await courseNamesForLead(T, 'generative_ai', { pageUrl: 'https://www.codebegun.com/courses/ai-ml/' })).toEqual(['Artificial Intelligence']);
    // Agentic AI has no page URL on the platform yet: the page name still gives it away.
    expect(await courseNamesForLead(T, 'generative_ai', { pageUrl: 'https://www.codebegun.com/agentic-ai-course' })).toEqual(['Agentic AI']);
  });

  it('then by the message, and with neither it means Artificial Intelligence', async () => {
    const home = 'https://www.codebegun.com/';
    expect(await courseNamesForLead(T, 'generative_ai', { pageUrl: home, message: 'Interested in the Agentic AI course' })).toEqual(['Agentic AI']);
    expect(await courseNamesForLead(T, 'generative_ai', { pageUrl: home, message: 'Course: Generative AI Developer' })).toEqual(['Generative AI Developer']);
    expect(await courseNamesForLead(T, 'generative_ai', { pageUrl: home, message: 'call me' })).toEqual(['Artificial Intelligence']);
  });

  it('never moves the old code to a non-AI course because of the page', async () => {
    // A popup on the Java page where someone picked the AI course.
    expect(await courseNamesForLead(T, 'generative_ai', { pageUrl: '/courses/java-full-stack' })).toEqual(['Artificial Intelligence']);
  });

  it('a lead with no course, sent from a course page, is filed under that course', async () => {
    expect(await courseNamesForLead(T, '', { pageUrl: 'https://www.codebegun.com/courses/java-full-stack' })).toEqual(['Java Full Stack with AI']);
    expect(await courseNamesForLead(T, '', { pageUrl: 'https://www.codebegun.com/' })).toEqual([]);
    expect(await courseNamesForLead(T, undefined)).toEqual([]);
  });

  it('keeps names someone typed, makes unknown codes readable, and drops repeats', async () => {
    expect(await courseNamesForLead(T, 'Data Science')).toEqual(['Data Science']);
    expect(await courseNamesForLead(T, 'sap_fico')).toEqual(['SAP Fico']);
    expect(await courseNamesForLead(T, ['generative_ai', 'artificial_intelligence', 'agentic_ai'], { pageUrl: '/courses/ai-ml' }))
      .toEqual(['Artificial Intelligence', 'Agentic AI']);
  });

  it('reads page paths the same however they are written', () => {
    expect(pathOf('https://www.codebegun.com/Agentic-AI-Course/?x=1')).toBe('/agentic-ai-course');
    expect(pathOf('/courses/ai-ml')).toBe('/courses/ai-ml');
    expect(pathOf('')).toBe('');
  });

  it('a name a lead is filed under always counts as an offered course for priority', async () => {
    const { names } = await offeredCourseNames(T, []);
    expect(names).toEqual(expect.arrayContaining(['Artificial Intelligence', 'Generative AI Developer']));
  });
});

describe('the website-lead endpoint', () => {
  it('stores the course name, using the page the website sends', async () => {
    const r = await request(app).post('/public/cb-courses/website-lead')
      .send({ name: 'Anil', phone: '9100000001', courseInterest: 'generative_ai', pageUrl: 'https://www.codebegun.com/agentic-ai-course', consent: { ads: false } });
    expect(r.status).toBe(201);
    const lead: any = await byPhone('9100000001');
    expect(lead.courseInterest).toEqual(['Agentic AI']);
  });

  it('falls back to the referrer when no page is sent', async () => {
    await request(app).post('/public/cb-courses/website-lead').set('Referer', 'https://www.codebegun.com/generative-ai-course')
      .send({ name: 'Bhanu', phone: '9100000002', courseInterest: 'generative_ai' });
    expect(((await byPhone('9100000002')) as any).courseInterest).toEqual(['Generative AI Developer']);
  });

  it('a repeat enquiry about another course adds that course', async () => {
    await request(app).post('/public/cb-courses/website-lead').send({ name: 'Chitra', phone: '9100000003', courseInterest: 'artificial_intelligence' });
    const again = await request(app).post('/public/cb-courses/website-lead').send({ name: 'Chitra', phone: '9100000003', courseInterest: 'agentic_ai' });
    expect(again.status).toBe(200);
    expect(((await byPhone('9100000003')) as any).courseInterest).toEqual(['Artificial Intelligence', 'Agentic AI']);
  });
});

describe('the reports see three separate courses', () => {
  it('in the dashboard course filter and the admissions report', async () => {
    const now = new Date(); const from = new Date(now.getTime() - 86_400_000);
    const d: any = await leadDashboard({ tenantId: T, scope: {}, userId: String(adminId), from, to: new Date(now.getTime() + 60_000) } as any);
    expect(d.options.courses).toEqual(expect.arrayContaining(['Agentic AI', 'Artificial Intelligence', 'Generative AI Developer']));
    expect(d.options.courses).not.toContain('generative_ai');

    const cohort = async (c: string) => ((await admissionsReport({ tenantId: T, from, to: new Date(now.getTime() + 60_000), scope: {}, course: c })) as any).cohort;
    // Anil (Agentic AI) and Chitra (both); Bhanu alone in Generative AI Developer.
    expect(await cohort('Agentic AI')).toBe(2);
    expect(await cohort('Generative AI Developer')).toBe(1);
    expect(await cohort('Artificial Intelligence')).toBe(1);
  });
});

describe('old leads', () => {
  const raw = () => mongoose.connection.db!.collection('leads');
  const old = (name: string, phone: string, courseInterest: string[], extra: any = {}) => raw().insertOne({
    tenantId: tid, name, phone, courseInterest, stageId, createdBy: adminId, source: 'website', archivedAt: null, ...extra,
  });

  beforeAll(async () => {
    await old('Old Page', '9200000001', ['generative_ai'], { sourceDetails: { referrerUrl: 'https://www.codebegun.com/generative-ai-course' } });
    await old('Old Meta Page', '9200000002', ['generative_ai'], { sourceDetails: { metaWeb: { pageUrl: 'https://www.codebegun.com/agentic-ai-course' } } });
    await old('Old Message', '9200000003', ['generative_ai'], { activities: [{ type: 'created', description: 'New lead from the website. Message: I want Agentic AI' }] });
    await old('Old Nothing', '9200000004', ['generative_ai']);
    await old('Old Java', '9200000005', ['java_full_stack', 'Java']);
    await old('Typed', '9200000006', ['Data Science']);
    // A CRM setting that still names a code.
    await mongoose.connection.db!.collection('leadassignmentconfigs').updateOne({ tenantId: tid }, { $set: { rules: [{ courses: ['generative_ai'] }] } }, { upsert: true });
  });

  it('the dry run reports what would change, and changes nothing', async () => {
    const r = await separateLeadCourses(T);
    expect(r.legacy).toEqual({ page: 2, message: 1, fallback: 1 });
    expect(r.renamed.generative_ai).toEqual({ 'Generative AI Developer': 1, 'Agentic AI': 2, 'Artificial Intelligence': 1 });
    expect(r.renamed.java_full_stack).toEqual({ 'Java Full Stack with AI': 1 });
    expect(r.changed).toBe(5);
    expect(r.settings).toEqual([expect.objectContaining({ collection: 'leadassignmentconfigs', codes: ['generative_ai'] })]);
    expect((await raw().findOne({ phone: '9200000004' }))!.courseInterest).toEqual(['generative_ai']);
  });

  it('--apply files them under names, keeps typed names, and is safe to run again', async () => {
    await separateLeadCourses(T, { apply: true });
    const ci = async (phone: string) => (await raw().findOne({ phone }))!.courseInterest;
    expect(await ci('9200000001')).toEqual(['Generative AI Developer']);
    expect(await ci('9200000002')).toEqual(['Agentic AI']);
    expect(await ci('9200000003')).toEqual(['Agentic AI']);
    expect(await ci('9200000004')).toEqual(['Artificial Intelligence']);
    expect(await ci('9200000005')).toEqual(['Java Full Stack with AI', 'Java']);
    expect(await ci('9200000006')).toEqual(['Data Science']);
    expect((await separateLeadCourses(T, { apply: true })).changed).toBe(0);
  });
});

describe('the Agentic AI course', () => {
  it('is added as a draft with the website team\'s details, once', async () => {
    expect(await addAgenticAiCourse(T, false)).toBe('would_create');
    expect(await WebsiteCourse.exists({ tenantId: T, key: 'agentic_ai' })).toBeNull();
    expect(await addAgenticAiCourse(T, true)).toBe('created');
    const c: any = await WebsiteCourse.findOne({ tenantId: T, key: 'agentic_ai' }).lean();
    expect(c.name).toBe('Agentic AI');
    expect(c.site).toMatchObject({ published: false, title: 'Agentic AI', fee: '₹49,999', duration: '145 Days', mode: 'Online & Offline', seatsText: 'Only 27 / Batch', pageUrl: '/agentic-ai-course', brochureUrl: '' });
    expect(await addAgenticAiCourse(T, true)).toBe('already_set');
  });

  it('then its own page decides the old code', async () => {
    forgetCourseNames();
    expect(await courseNamesForLead(T, 'generative_ai', { pageUrl: '/agentic-ai-course' })).toEqual(['Agentic AI']);
  });
});
