/**
 * ChatGPT as a lead's source (2026-12-30). A visitor who clicks an ad in ChatGPT and then fills a website
 * form becomes a "ChatGPT Ads" lead. A visitor who followed a link in a ChatGPT ANSWER (free, ChatGPT adds
 * utm_source=chatgpt.com) keeps the normal source and is noted "via ChatGPT". Real public routes, real DB.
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
import { isChatGptAdVisit, cameViaChatGpt, websiteLeadSource } from '../../services/websiteLeadAttribution';
import { sameSources } from '../../controllers/adCampaignController';
import { leadDashboard } from '../../services/leadDashboardService';

const app = express();
app.set('trust proxy', true);
app.use(express.json());
app.use('/api/v1/public', publicLeadRoutes);

const SLUG = 'cgpt-test';
let T: any;
let ipN = 0; let phoneN = 0;
const freshPhone = () => `96${String(10000000 + ++phoneN).slice(-8)}`;
const post = (path: string, body: any) => request(app).post(`/api/v1/public/${SLUG}/${path}`).set('X-Forwarded-For', `10.8.${Math.floor(++ipN / 250)}.${ipN % 250}`).send(body);
const PAGE = 'https://www.codebegun.com/java-full-stack';
const AD = { utm_source: 'chatgpt', utm_medium: 'cpc', utm_campaign: 'java_chatgpt' };

beforeAll(async () => {
  await startMongo();
  const t: any = await Tenant.create({ name: 'CGPT', slug: SLUG, domain: 'cgpt.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  T = t._id;
  await LeadStage.create({ tenantId: T, name: 'New Lead', order: 0, color: '#000000', isActive: true, milestone: 'new', isDefault: true } as any);
});
afterAll(stopMongo);

const leadByPhone = async (p: string) => (await Lead.findOne({ tenantId: T, phone: `+91${p}` }).lean()) as any;

describe('telling a ChatGPT ad from a free ChatGPT visit', () => {
  it('ad: ChatGPT click id, or chatgpt/openai + a paid medium, in the form or the page URL', () => {
    expect(isChatGptAdVisit({ oppref: 'abc123' })).toBe(true);
    expect(isChatGptAdVisit({}, `${PAGE}?oppref=abc123`)).toBe(true);
    expect(isChatGptAdVisit(AD)).toBe(true);
    expect(isChatGptAdVisit({ utm_source: 'OpenAI', utm_medium: 'paid' })).toBe(true);
    expect(isChatGptAdVisit({}, `${PAGE}?utm_source=chatgpt&utm_medium=cpc&utm_campaign=x`)).toBe(true);
  });
  it('not an ad: a link in a ChatGPT answer, a Google ad, typed in', () => {
    expect(isChatGptAdVisit({ utm_source: 'chatgpt.com' })).toBe(false);
    expect(isChatGptAdVisit({}, `${PAGE}?utm_source=chatgpt.com`)).toBe(false);
    expect(isChatGptAdVisit({ utm_source: 'google', utm_medium: 'cpc' })).toBe(false);
    expect(isChatGptAdVisit({}, PAGE)).toBe(false);
    expect(isChatGptAdVisit({ oppref: '  ' })).toBe(false);
  });
  it('free ChatGPT visit: utm_source=chatgpt.com or a chatgpt.com referrer; never for an ad', () => {
    expect(cameViaChatGpt({ utm_source: 'chatgpt.com' })).toBe(true);
    expect(cameViaChatGpt({}, `${PAGE}?utm_source=chatgpt.com`)).toBe(true);
    expect(cameViaChatGpt({ referrer: 'https://chatgpt.com/' })).toBe(true);
    expect(cameViaChatGpt(AD)).toBe(false);
    expect(cameViaChatGpt({ referrer: 'https://www.google.com/' })).toBe(false);
    expect(cameViaChatGpt({})).toBe(false);
  });
  it('the source a new website lead gets', () => {
    expect(websiteLeadSource('website', AD)).toBe('chatgpt_ads');
    expect(websiteLeadSource('website', { utm_source: 'chatgpt.com' })).toBe('website');
    expect(websiteLeadSource('apply_page', { utm_source: 'google', utm_medium: 'cpc' })).toBe('google_ads');
    // Both click ids present: the utm_source decides.
    expect(websiteLeadSource('website', { utm_source: 'google', utm_medium: 'cpc', gclid: 'g1', oppref: 'o1' })).toBe('google_ads');
    expect(websiteLeadSource('website', { utm_source: 'chatgpt', utm_medium: 'cpc', gclid: 'g1', oppref: 'o1' })).toBe('chatgpt_ads');
  });
  it('chatgpt / openai tag variants count as one source', () => {
    expect(sameSources('chatgpt')).toEqual(expect.arrayContaining(['chatgpt', 'openai', 'chatgpt_ads']));
  });
});

describe('main website form (website-lead)', () => {
  it('from a ChatGPT ad → ChatGPT Ads, campaign and click id kept', async () => {
    const p = freshPhone();
    expect((await post('website-lead', { name: 'Asha', phone: p, pageUrl: `${PAGE}?oppref=opp_1`, ...AD })).status).toBe(201);
    const l = await leadByPhone(p);
    expect(l.source).toBe('chatgpt_ads');
    expect(l.sourceDetails.campaignName).toBe('java_chatgpt');
    expect(l.sourceDetails.clickIds?.oppref).toBe('opp_1');
    expect(l.sourceDetails.via).toBeUndefined();
  });
  it('from a ChatGPT answer → Website, noted via ChatGPT', async () => {
    const p = freshPhone();
    expect((await post('website-lead', { name: 'Ravi', phone: p, pageUrl: `${PAGE}?utm_source=chatgpt.com` })).status).toBe(201);
    const l = await leadByPhone(p);
    expect(l.source).toBe('website');
    expect(l.sourceDetails.via).toBe('chatgpt');
  });
  it('typed in → Website, no note', async () => {
    const p = freshPhone();
    expect((await post('website-lead', { name: 'Kiran', phone: p, pageUrl: PAGE })).status).toBe(201);
    const l = await leadByPhone(p);
    expect(l.source).toBe('website');
    expect(l.sourceDetails.via).toBeUndefined();
  });
});

describe('landing page form (landing-page-leads)', () => {
  const form = (p: string, over: any = {}) => ({ page: 'apply', name: 'Farah', phone: p, year: '2026', branch: 'CSE / IT', consent: true, honeypot: '', ...over });
  it('from a ChatGPT ad → ChatGPT Ads', async () => {
    const p = freshPhone();
    expect((await post('landing-page-leads', form(p, AD))).status).toBe(201);
    expect((await leadByPhone(p)).source).toBe('chatgpt_ads');
  });
  it('from a ChatGPT answer → the page\'s own source, via ChatGPT', async () => {
    const p = freshPhone();
    expect((await post('landing-page-leads', form(p, { utm_source: 'chatgpt.com' }))).status).toBe(201);
    const l = await leadByPhone(p);
    expect(l.source).toBe('apply_page');
    expect(l.sourceDetails.via).toBe('chatgpt');
  });
});

describe('course form (course-lead)', () => {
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
  it('from a ChatGPT ad → ChatGPT Ads, timeline says so', async () => {
    const p = freshPhone();
    expect((await post('course-lead', fde(p, await verified(p), AD))).status).toBe(201);
    const l = await leadByPhone(p);
    expect(l.source).toBe('chatgpt_ads');
    expect(l.activities.some((a: any) => /ChatGPT ad/.test(a.description))).toBe(true);
  });
  it('from a ChatGPT answer → Website, via ChatGPT', async () => {
    const p = freshPhone();
    expect((await post('course-lead', fde(p, await verified(p), { pageUrl: `${PAGE}?utm_source=chatgpt.com` }))).status).toBe(201);
    const l = await leadByPhone(p);
    expect(l.source).toBe('website');
    expect(l.sourceDetails.via).toBe('chatgpt');
  });
});

describe('Leads dashboard', () => {
  it('the ChatGPT campaign is in the Campaign filter', async () => {
    const d: any = await leadDashboard({ tenantId: String(T), scope: {}, userId: String(new mongoose.Types.ObjectId()) });
    expect(d.options.campaigns).toContain('java_chatgpt');
  });
});
