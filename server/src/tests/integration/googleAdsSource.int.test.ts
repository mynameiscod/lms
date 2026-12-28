/**
 * Google Ads as a lead's source (2026-12-28). A visitor who clicks a Google ad and then fills a website
 * form becomes a "Google Ads" lead; someone who comes any other way stays "Website" (or the page's own
 * source). Covers the three website forms through the real public routes, against a real database.
 */
import express from 'express';
import mongoose from 'mongoose';
import crypto from 'crypto';
import request from 'supertest';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);

import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import WebsiteVerification from '../../models/WebsiteVerification';
import publicLeadRoutes from '../../routes/publicLeadRoutes';
import { isGoogleAdVisit, websiteLeadSource } from '../../services/websiteLeadAttribution';
import { buildLeadFilter } from '../../controllers/leadController';
import { leadDashboard, uniqueCampaigns } from '../../services/leadDashboardService';

const app = express();
app.set('trust proxy', true);
app.use(express.json());
app.use('/api/v1/public', publicLeadRoutes);

const SLUG = 'gads-test';
let T: any;
let ipN = 0; let phoneN = 0;
const freshPhone = () => `97${String(10000000 + ++phoneN).slice(-8)}`;
const post = (path: string, body: any) => request(app).post(`/api/v1/public/${SLUG}/${path}`).set('X-Forwarded-For', `10.9.${Math.floor(++ipN / 250)}.${ipN % 250}`).send(body);
const PAGE = 'https://www.codebegun.com/forward-deployed-ai-engineer';
const GCLID = 'Cj0KCQiArsjZBhCbARIsAleuNomjvTHobvMG_ccZ';

beforeAll(async () => {
  await startMongo();
  const t: any = await Tenant.create({ name: 'GAds', slug: SLUG, domain: 'gads.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  T = t._id;
  await LeadStage.create({ tenantId: T, name: 'New Lead', order: 0, color: '#000000', isActive: true, milestone: 'new', isDefault: true } as any);
});
afterAll(stopMongo);

const leadByPhone = async (p: string) => (await Lead.findOne({ tenantId: T, phone: `+91${p}` }).lean()) as any;

describe('isGoogleAdVisit', () => {
  it('Google click id in the form or the page URL', () => {
    expect(isGoogleAdVisit({ gclid: GCLID })).toBe(true);
    expect(isGoogleAdVisit({ gbraid: '0AAAAA-LQ3o0bx' })).toBe(true);
    expect(isGoogleAdVisit({}, `${PAGE}?gclid=${GCLID}`)).toBe(true);
    expect(isGoogleAdVisit({}, `${PAGE}?wbraid=abc`)).toBe(true);
  });
  it('google + a paid medium in the UTM tags, any case', () => {
    expect(isGoogleAdVisit({ utm_source: 'google', utm_medium: 'cpc' })).toBe(true);
    expect(isGoogleAdVisit({ utm_source: 'Google', utm_medium: 'PPC' })).toBe(true);
    expect(isGoogleAdVisit({}, `${PAGE}?utm_source=google&utm_medium=cpc&utm_campaign=fde_hyderabad`)).toBe(true);
  });
  it('not an ad: typed in, Google search results, other sites, Meta ads', () => {
    expect(isGoogleAdVisit({})).toBe(false);
    expect(isGoogleAdVisit({}, PAGE)).toBe(false);
    expect(isGoogleAdVisit({ utm_source: 'google', utm_medium: 'organic' })).toBe(false);
    expect(isGoogleAdVisit({ utm_source: 'google' })).toBe(false);
    expect(isGoogleAdVisit({ utm_source: 'meta', utm_medium: 'paid_social', fbclid: 'IwAR1' })).toBe(false);
    expect(isGoogleAdVisit({ gclid: '   ' })).toBe(false);
    expect(isGoogleAdVisit({}, 'not a url')).toBe(false);
  });
  it('websiteLeadSource keeps the form\'s own source otherwise', () => {
    expect(websiteLeadSource('apply_page', {})).toBe('apply_page');
    expect(websiteLeadSource('apply_page', { gclid: GCLID })).toBe('google_ads');
  });
});

describe('main website form (website-lead)', () => {
  it('typed-in visit → Website', async () => {
    const p = freshPhone();
    expect((await post('website-lead', { name: 'Asha', phone: p, pageUrl: PAGE })).status).toBe(201);
    expect((await leadByPhone(p)).source).toBe('website');
  });
  it('from a Google ad (UTM tags) → Google Ads, with the campaign kept', async () => {
    const p = freshPhone();
    expect((await post('website-lead', { name: 'Bala', phone: p, pageUrl: PAGE, utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'FDE_Hyderabad' })).status).toBe(201);
    const l = await leadByPhone(p);
    expect(l.source).toBe('google_ads');
    expect(l.utmParams.campaign).toBe('fde_hyderabad');
  });
  it('from a Google ad (only gclid in the page URL) → Google Ads', async () => {
    const p = freshPhone();
    await post('website-lead', { name: 'Chitra', phone: p, pageUrl: `${PAGE}?gclid=${GCLID}` });
    expect((await leadByPhone(p)).source).toBe('google_ads');
  });
  it('a Meta ad to the website stays Website', async () => {
    const p = freshPhone();
    await post('website-lead', { name: 'Deepa', phone: p, pageUrl: PAGE, utm_source: 'meta', utm_medium: 'paid_social', utm_campaign: 'java-dec' });
    expect((await leadByPhone(p)).source).toBe('website');
  });
  it('an existing lead keeps its first source when it comes back from a Google ad', async () => {
    const p = freshPhone();
    await post('website-lead', { name: 'Esha', phone: p, pageUrl: PAGE });
    expect((await post('website-lead', { name: 'Esha', phone: p, pageUrl: PAGE, utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'fde_hyderabad' })).status).toBe(200);
    expect((await leadByPhone(p)).source).toBe('website');
  });
});

describe('landing page form (landing-page-leads)', () => {
  const form = (p: string, over: any = {}) => ({ page: 'apply', name: 'Farah', phone: p, year: '2026', branch: 'CSE / IT', consent: true, honeypot: '', ...over });
  it('no ad → the page\'s own source', async () => {
    const p = freshPhone();
    expect((await post('landing-page-leads', form(p))).status).toBe(201);
    expect((await leadByPhone(p)).source).toBe('apply_page');
  });
  it('from a Google ad → Google Ads', async () => {
    const p = freshPhone();
    expect((await post('landing-page-leads', form(p, { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'apply_search' }))).status).toBe(201);
    expect((await leadByPhone(p)).source).toBe('google_ads');
  });
});

describe('course form (course-lead, FDE)', () => {
  const verified = async (p: string) => {
    const token = crypto.randomBytes(16).toString('hex');
    await WebsiteVerification.create({
      tenantId: String(T), requestId: crypto.randomUUID(), phone: p, verifiedAt: new Date(),
      tokenHash: crypto.createHash('sha256').update(token).digest('hex'), tokenExpiresAt: new Date(Date.now() + 30 * 60_000),
      expiresAt: new Date(Date.now() + 60 * 60_000),
    } as any);
    return token;
  };
  const fde = (p: string, token: string, over: any = {}) => ({
    course: 'fde', name: 'Gopal', email: `g${p}@x.test`, phone: p, degree: 'B.Sc', graduationYear: 2022, designation: 'SDE', verificationToken: token, website: '', pageUrl: PAGE, ...over,
  });
  it('typed-in visit → Website', async () => {
    const p = freshPhone();
    const r = await post('course-lead', fde(p, await verified(p)));
    expect(r.status).toBe(201);
    expect((await leadByPhone(p)).source).toBe('website');
  });
  it('from the Google ad → Google Ads, course and campaign kept, timeline says so', async () => {
    const p = freshPhone();
    const url = `${PAGE}?utm_source=google&utm_medium=cpc&utm_campaign=fde_hyderabad&utm_term=fde%20course%20near%20me&gclid=${GCLID}`;
    const r = await post('course-lead', fde(p, await verified(p), { pageUrl: url, utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'fde_hyderabad', utm_term: 'fde course near me' }));
    expect(r.status).toBe(201);
    const l = await leadByPhone(p);
    expect(l.source).toBe('google_ads');
    expect(l.courseInterest).toContain('FDE – Forward Deployed & Applied AI Engineer');
    expect(l.utmParams.campaign).toBe('fde_hyderabad');
    expect(l.sourceDetails.formId).toBe('fde-callback');
    expect(l.activities[0].description).toMatch(/Google ad/);
  });
  it('saves the campaign name and the Google click id, like the other forms', async () => {
    const p = freshPhone();
    await post('course-lead', fde(p, await verified(p), { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'FDE_Hyderabad', utm_content: 'rsa_1', gclid: GCLID }));
    const l = await leadByPhone(p);
    expect(l.sourceDetails.campaignName).toBe('FDE_Hyderabad');
    expect(l.sourceDetails.adName).toBe('rsa_1');
    expect(l.sourceDetails.clickIds.gclid).toBe(GCLID);
  });
  it('an existing lead with no campaign takes this visit\'s campaign; source stays', async () => {
    const p = freshPhone();
    await post('course-lead', fde(p, await verified(p)));
    expect((await post('course-lead', fde(p, await verified(p), { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'FDE_Hyderabad', gclid: GCLID }))).status).toBe(200);
    const l = await leadByPhone(p);
    expect(l.source).toBe('website');
    expect(l.sourceDetails.campaignName).toBe('FDE_Hyderabad');
    expect(l.sourceDetails.clickIds.gclid).toBe(GCLID);
  });
});

describe('Campaign filter and list', () => {
  it('lists Google campaigns, including leads that only have utm_campaign, once each', async () => {
    const stage: any = await LeadStage.findOne({ tenantId: T });
    // An older course-page lead: campaign only in the (lowercase) utm fields.
    await Lead.create({ tenantId: T, createdBy: new mongoose.Types.ObjectId(), stageId: stage._id, name: 'Old', phone: `+91${freshPhone()}`, source: 'google_ads', utmParams: { campaign: 'fde_hyderabad' } } as any);
    await Lead.create({ tenantId: T, createdBy: new mongoose.Types.ObjectId(), stageId: stage._id, name: 'Utm only', phone: `+91${freshPhone()}`, source: 'google_ads', utmParams: { campaign: 'fde_bangalore' } } as any);
    const d: any = await leadDashboard({ tenantId: String(T), scope: {}, userId: String(new mongoose.Types.ObjectId()) });
    const list: string[] = d.options.campaigns;
    expect(list).toContain('fde_bangalore');
    expect(list.filter((c) => c.toLowerCase() === 'fde_hyderabad')).toHaveLength(1);
  });
  it('picks exactly the chosen campaign, any case, not ones that start with it', async () => {
    const stage: any = await LeadStage.findOne({ tenantId: T });
    await Lead.create({ tenantId: T, createdBy: new mongoose.Types.ObjectId(), stageId: stage._id, name: 'Other', phone: `+91${freshPhone()}`, source: 'google_ads', sourceDetails: { campaignName: 'FDE_Hyderabad_2' } } as any);
    const names = (await Lead.find(buildLeadFilter({ campaign: 'FDE_Hyderabad' }, String(T))).select('name sourceDetails.campaignName utmParams.campaign').lean()) as any[];
    expect(names.length).toBeGreaterThan(0);
    for (const l of names) expect(String(l.sourceDetails?.campaignName || l.utmParams?.campaign).toLowerCase()).toBe('fde_hyderabad');
    expect(names.map((l) => l.name)).toContain('Old');
  });
  it('uniqueCampaigns keeps the newest spelling first', () => {
    expect(uniqueCampaigns(['FDE_Hyderabad', 'java', 'fde_hyderabad ', '', 'Java'])).toEqual(['FDE_Hyderabad', 'java']);
  });
});
