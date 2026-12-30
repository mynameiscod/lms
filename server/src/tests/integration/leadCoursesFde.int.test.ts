/**
 * feature/lead-courses-fde — dated course asks, main courses, FDE always goes to one person,
 * and website leads filed under the campaigns added on the Campaigns page. Real database.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);
jest.mock('../../services/settingsService', () => ({
  getStr: (_k: string, fallback = '') => fallback,
  getNum: (_k: string, fallback: number) => fallback,
  setMany: jest.fn(),
}));

import Lead from '../../models/Lead';
import User from '../../models/User';
import AdCampaign from '../../models/AdCampaign';
import { WebsiteCourse } from '../../models/WebsiteBatch';
import { assignLead, saveAssignmentConfig, routeCourseAsk } from '../../services/leadAssignmentService';
import { mainCourseNames } from '../../services/leadCourseCodes';
import { withUrlTags } from '../../services/websiteLeadAttribution';
import { linkLeadToCampaign, linkExistingLeads, sameSources } from '../../controllers/adCampaignController';

const T = new mongoose.Types.ObjectId();
const STAGE = new mongoose.Types.ObjectId();
const TID = String(T);
let A = '', B = '', SIVA = '';

const mkUser = async (email: string, role: string) => String((await User.collection.insertOne({ tenantId: T, email, firstName: email.split('@')[0], role, isActive: true } as any)).insertedId);
const phone = () => String(9000000000 + Math.floor(Math.random() * 99999999));
const lead = async (over: any = {}) => {
  const l: any = await Lead.create({ tenantId: T, name: 'Ravi', phone: phone(), source: 'meta_form', courseInterest: [], stageId: STAGE, createdBy: A, assignedTo: A, ...over } as any);
  await Lead.updateOne({ _id: l._id }, { $set: { assignedTo: null, 'assignment.assignedTo': null } });
  return String(l._id);
};
const get = async (id: string) => (await Lead.findById(id).lean()) as any;
const FDE_RULE = () => ({ name: 'FDE', enabled: true, sources: [], courses: ['FDE', 'Forward Deployed'], members: [SIVA], always: true });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => { await startMongo(); });
afterAll(async () => { await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  A = await mkUser('kavitha@x.in', 'TENANT_ADMIN');
  B = await mkUser('ameesha@x.in', 'TENANT_ADMIN');
  SIVA = await mkUser('siva@x.in', 'SUPER_ADMIN');
});

describe('course asks', () => {
  it('a new lead dates its course, a re-enquiry adds the next one with its own time', async () => {
    const id = await lead({ courseInterest: ['Data Analyst'] });
    const first = await get(id);
    expect(first.courseAsks.map((a: any) => a.name)).toEqual(['Data Analyst']);
    await wait(20);
    await Lead.updateOne({ _id: id }, { $addToSet: { courseInterest: { $each: ['Java Full Stack with AI'] } } });
    const after = await get(id);
    expect(after.courseInterest).toEqual(['Data Analyst', 'Java Full Stack with AI']);
    expect(after.courseAsks.map((a: any) => a.name)).toEqual(['Data Analyst', 'Java Full Stack with AI']);
    expect(new Date(after.courseAsks[1].at).getTime()).toBeGreaterThan(new Date(after.courseAsks[0].at).getTime());
  });

  it('main courses are the active website courses, in their order, by their page title', async () => {
    await WebsiteCourse.create([
      { tenantId: TID, key: 'java_fs', name: 'Java FS', order: 2, site: { title: 'Java Full Stack with AI' } },
      { tenantId: TID, key: 'fde', name: 'Forward Deployed Engineer', order: 1 },
      { tenantId: TID, key: 'old', name: 'Old course', order: 0, active: false },
    ] as any);
    expect(await mainCourseNames(TID)).toEqual(['Forward Deployed Engineer', 'Java Full Stack with AI']);
  });
});

describe('FDE always goes to one person', () => {
  it('a new FDE lead goes to the rule person even when they are not in the rotation; others never get them', async () => {
    await saveAssignmentConfig(TID, { mode: 'rules', members: [{ userId: A }, { userId: B }], rules: [FDE_RULE()] }, A);
    expect(await assignLead(TID, await lead({ courseInterest: ['Forward Deployed Engineer'] }))).toBe(SIVA);
    const others = [];
    for (let i = 0; i < 4; i++) others.push(await assignLead(TID, await lead({ courseInterest: ['Java Full Stack with AI'] })));
    expect(others).toEqual([A, B, A, B]);
  });

  it('"always" ignores leave and the daily limit', async () => {
    await saveAssignmentConfig(TID, { mode: 'rules', members: [{ userId: A }, { userId: SIVA, available: false, maxPerDay: 0 }], rules: [FDE_RULE()] }, A);
    expect(await assignLead(TID, await lead({ courseInterest: ['FDE'] }))).toBe(SIVA);
    expect(await assignLead(TID, await lead({ courseInterest: ['FDE'] }))).toBe(SIVA);
  });

  it('without "always", a rule person on leave is skipped (falls back to the rotation)', async () => {
    await saveAssignmentConfig(TID, { mode: 'rules', members: [{ userId: A }, { userId: SIVA, available: false }], rules: [{ ...FDE_RULE(), always: false }] }, A);
    expect(await assignLead(TID, await lead({ courseInterest: ['FDE'] }))).toBe(A);
  });

  it('a lead that already has a counsellor moves to the rule person when it asks again for FDE', async () => {
    await saveAssignmentConfig(TID, { mode: 'rules', members: [{ userId: A }, { userId: B }], rules: [FDE_RULE()] }, A);
    const id = await lead({ courseInterest: ['Data Analyst'] });
    expect(await assignLead(TID, id)).toBe(A);
    expect(await routeCourseAsk(id, ['Java Full Stack with AI'])).toBeNull(); // not FDE: stays
    expect(String((await get(id)).assignedTo)).toBe(A);
    expect(await routeCourseAsk(id, ['FDE - Forward Deployed Engineer'])).toBe(SIVA);
    const moved = await get(id);
    expect(String(moved.assignedTo)).toBe(SIVA);
    expect(moved.assignment.previousAssignees.map((p: any) => String(p.userId))).toEqual([A]);
    expect(moved.activities.some((x: any) => /Moved by rule "FDE"/.test(x.description))).toBe(true);
  });

  it('the re-enquiry write itself triggers the move', async () => {
    await saveAssignmentConfig(TID, { mode: 'rules', members: [{ userId: A }], rules: [FDE_RULE()] }, A);
    const id = await lead({ courseInterest: ['Data Analyst'] });
    await assignLead(TID, id);
    await Lead.updateOne({ _id: id }, { $addToSet: { courseInterest: { $each: ['FDE'] } } });
    for (let i = 0; i < 50 && String((await get(id)).assignedTo) !== SIVA; i++) await wait(100);
    expect(String((await get(id)).assignedTo)).toBe(SIVA);
  });

  it('nothing moves in round robin mode', async () => {
    await saveAssignmentConfig(TID, { mode: 'round_robin', members: [{ userId: A }], rules: [FDE_RULE()] }, A);
    const id = await lead({ courseInterest: ['Data Analyst'] });
    await assignLead(TID, id);
    expect(await routeCourseAsk(id, ['FDE'])).toBeNull();
  });
});

describe('campaigns page linking', () => {
  it('utm tags come from the page URL when the form did not send them; the form value wins', () => {
    const b = withUrlTags({ utm_source: 'google' }, 'https://codebegun.com/java?utm_source=facebook&utm_campaign=Java_Search&gclid=abc');
    expect(b.utm_source).toBe('google');
    expect(b.utm_campaign).toBe('Java_Search');
    expect(b.gclid).toBe('abc');
  });

  it('google variants count as the same source', () => {
    expect(sameSources('google')).toEqual(expect.arrayContaining(['google', 'google_ads']));
  });

  it('a new lead is filed under its campaign; one added later picks up the earlier leads', async () => {
    const c: any = await AdCampaign.create({ tenantId: T, name: 'Java search', platform: 'Google', objective: 'leads', budget: 1000, startDate: new Date(), utmSource: 'google', utmMedium: 'cpc', utmCampaign: 'java_search', status: 'active', createdBy: A } as any);
    const id = await lead({ source: 'google_ads', utmParams: { source: 'google', campaign: 'Java_Search' } });
    await linkLeadToCampaign(new mongoose.Types.ObjectId(id), { source: 'google', campaign: 'Java_Search' }, T);
    expect(String((await get(id)).campaignId)).toBe(String(c._id));

    const early = await lead({ source: 'google_ads', utmParams: { source: 'google_ads', campaign: 'fde_search' } });
    const other = await lead({ source: 'google_ads', utmParams: { source: 'google', campaign: 'fde_search_2' } });
    const c2: any = await AdCampaign.create({ tenantId: T, name: 'FDE search', platform: 'Google', objective: 'leads', budget: 1000, startDate: new Date(), utmSource: 'google', utmMedium: 'cpc', utmCampaign: 'fde_search', status: 'active', createdBy: A } as any);
    const r = await linkExistingLeads(c2);
    expect(r).toMatchObject({ linked: 1, leads: 1 });
    expect(String((await get(early)).campaignId)).toBe(String(c2._id));
    expect((await get(other)).campaignId || null).toBeNull();
  });
});
