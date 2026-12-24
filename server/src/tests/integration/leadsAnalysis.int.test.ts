/**
 * Leads Analysis: one main lost reason per lead, education groups, campaign rows, one campaign's
 * full report, spend only for people allowed to see it, and who may open it at all.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);
jest.mock('../../services/settingsService', () => ({
  getStr: (_k: string, f = '') => f, getNum: (_k: string, f: number) => f, getCredential: () => '', setMany: jest.fn(),
}));

import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import AdSpendDaily from '../../models/AdSpendDaily';
import { campaignList, campaignReport, lossGroupOf, educationOf, NO_CAMPAIGN } from '../../services/leadsAnalysisService';
import { permissionsOf, ROLE_PERMISSIONS, SUPER_ADMIN_GRANTED } from '../../middleware/roleGuard';
import { reEnquiryAdFields } from '../../controllers/metaLeadAdsController';

const T = new mongoose.Types.ObjectId();
const U = new mongoose.Types.ObjectId();

beforeAll(async () => { await startMongo(); });
afterAll(async () => { await stopMongo(); });
beforeEach(async () => { await clearCollections(); });

describe('one main lost reason', () => {
  it.each([
    ['Wrong number / invalid contact', 'unreachable_wrong'],
    ['Blocked our number / marked spam', 'unreachable_wrong'],
    ['Not reachable (switched off, out of service)', 'unreachable_off'],
    ['No response after multiple attempts', 'unreachable_noanswer'],
    ['Tried Multiple Times - Lead is not picking the call, So we are moving lead to Lost by Our Automation System', 'unreachable_noanswer'],
    ['Fee too high', 'fee'],
    ['Needs EMI but not eligible', 'fee'],
    ['Joined competitor', 'joined'],
    ['Opted for college program', 'joined'],
    ['Not ready now - will consider later', 'timing'],
    ['Batch timing not suitable', 'timing'],
    ['Location not suitable', 'location'],
    ['Training mode not available', 'location'],
    ['Placement guarantee concern', 'course'],
    ['Duplicate lead', 'invalid'],
    ['Test/fake lead', 'invalid'],
    ['still studying 2nd year', 'eligibility'],
    ['Other reason', 'unclear'],
  ])('%s → %s', (text, group) => { expect(lossGroupOf(text)).toBe(group); });

  it('falls back to the category, then to unclear', () => {
    expect(lossGroupOf('', 'financial')).toBe('fee');
    expect(lossGroupOf(null, 'contact')).toBe('unreachable_noanswer');
    expect(lossGroupOf(undefined, undefined)).toBe('unclear');
  });
});

describe('education from the form answers', () => {
  it.each([
    [{ qualification: 'B.Tech CSE' }, 'btech'],
    [{ highest_qualification: 'MCA' }, 'computer'],
    [{ education: 'BCA' }, 'computer'],
    [{ qualification: 'Diploma in ECE' }, 'diploma'],
    [{ qualification: 'Intermediate (MPC)' }, 'inter'],
    [{ qualification: '10th' }, 'tenth'],
    [{ degree: 'B.Com' }, 'degree'],
    [{ degree: 'MBA' }, 'pg'],
    [{ city: 'Hyderabad' }, 'unknown'],
    [{}, 'unknown'],
  ])('%j → %s', (cf, group) => { expect(educationOf(cf)).toBe(group); });
});

async function seed() {
  const open = await LeadStage.create({ tenantId: T, name: 'Contacting', order: 0, color: '#000000', milestone: 'contacting' } as any);
  const lost = await LeadStage.create({ tenantId: T, name: 'Lost', order: 1, color: '#000000', milestone: 'lost' } as any);
  const now = new Date();
  const ms = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, now]));
  const mk = (extra: any) => Lead.create({
    tenantId: T, name: 'x', phone: String(Math.random()).slice(2, 12), stageId: open._id, createdBy: U, courseInterest: [],
    sourceDetails: { campaignName: 'Java Oct', metaCampaignId: 'c1', adId: 'a1', adName: 'Reel 1' }, ...extra,
  } as any);
  await mk({ customFields: { qualification: 'B.Tech CSE', passout_year: '2025', city: 'Hyderabad' }, milestones: ms(['contactingAt', 'connectedAt', 'qualifiedAt', 'seatReservedAt', 'enrolledAt']) });
  await mk({ customFields: { qualification: 'B.Tech ECE', city: 'hyderabad' }, milestones: ms(['contactingAt', 'connectedAt']) });
  await mk({ customFields: { qualification: '10th' }, milestones: ms(['contactingAt', 'lostAt']), stageId: lost._id, lostReason: 'Wrong number / invalid contact' });
  await mk({ customFields: { qualification: 'Inter' }, milestones: ms(['contactingAt', 'lostAt']), stageId: lost._id, lostReason: 'Fee too high' });
  // Same campaign from the website (utm only, different case) is the same row.
  await mk({ sourceDetails: {}, utmParams: { campaign: 'java oct' }, milestones: {} });
  // Another campaign and a lead with no campaign.
  await mk({ sourceDetails: { campaignName: 'Python Nov', metaCampaignId: 'c2' } });
  await mk({ sourceDetails: {} });
  const istToday = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  await AdSpendDaily.create({ tenantId: T, day: istToday, date: now, campaignId: 'c1', campaignName: 'Java Oct', adId: 'a1', adName: 'Reel 1', spend: 1000, impressions: 1, clicks: 1, currency: 'INR' } as any);
}
const range = () => ({ tenantId: String(T), from: new Date(Date.now() - 86_400_000), to: new Date(Date.now() + 60_000), scope: {} });

it('lists campaigns by name (Meta + website as one), No campaign last, spend only when allowed', async () => {
  await seed();
  const withSpend: any = await campaignList({ ...range(), showSpend: true });
  expect(withSpend.campaigns.map((c: any) => [c.name, c.leads])).toEqual([['Java Oct', 5], ['Python Nov', 1], ['No campaign', 1]]);
  const java = withSpend.campaigns[0];
  expect(java).toMatchObject({ connected: 2, connectedPct: 40, lost: 2, lostPct: 40, seatReserved: 1, enrolled: 1, open: 2, spend: 1000, costPerLead: 200, costPerAdmission: 1000 });

  const noSpend: any = await campaignList({ ...range(), showSpend: false });
  const row = noSpend.campaigns[0];
  expect(row).not.toHaveProperty('spend');
  expect(row).not.toHaveProperty('costPerLead');
  expect(JSON.stringify(noSpend)).not.toMatch(/"spend"|costPer/);
});

it("builds one campaign's full report", async () => {
  await seed();
  const r: any = await campaignReport({ ...range(), key: 'n:java oct', showSpend: true });
  expect(r.name).toBe('Java Oct');
  expect(r.totals).toMatchObject({ leads: 5, contacted: 4, connected: 2, seatReserved: 1, enrolled: 1, lost: 2, open: 2, lostPct: 40 });
  expect(r.lossReasons.map((x: any) => [x.key, x.count])).toEqual(expect.arrayContaining([['unreachable_wrong', 1], ['fee', 1]]));
  expect(r.reasonTexts).toEqual(expect.arrayContaining([{ text: 'Fee too high', group: "Fee / can't afford", count: 1 }]));
  const edu = Object.fromEntries(r.education.map((e: any) => [e.key, e]));
  expect(edu.btech).toMatchObject({ leads: 2, connected: 2, enrolled: 1 });
  expect(edu.tenth).toMatchObject({ leads: 1, lost: 1, topLostReason: 'Unreachable · wrong number' });
  expect(edu.unknown.leads).toBe(1);
  expect(r.location[0]).toMatchObject({ label: 'Hyderabad', leads: 2 }); // case ignored
  expect(r.ads[0]).toMatchObject({ label: 'Reel 1', leads: 4, spend: 1000 });
  expect(r.cost).toMatchObject({ spend: 1000, costPerLead: 200, costPerSeat: 1000 });
  expect(r.previous).toMatchObject({ leads: 0 });

  const hidden: any = await campaignReport({ ...range(), key: 'n:java oct', showSpend: false });
  expect(hidden).not.toHaveProperty('cost');
  expect(JSON.stringify(hidden)).not.toMatch(/"spend"|costPer/);

  const none: any = await campaignReport({ ...range(), key: NO_CAMPAIGN, showSpend: true });
  expect(none.totals.leads).toBe(1);
});

describe('leads that came back through another campaign', () => {
  const DAY = 86_400_000; const ago = (d: number) => new Date(Date.now() - d * DAY);
  const istDay = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  async function seedReturns() {
    const open = await LeadStage.create({ tenantId: T, name: 'Contacting', order: 0, color: '#000000', milestone: 'contacting' } as any);
    const mk = async (createdAt: Date, extra: any) => {
      const l: any = await Lead.create({ tenantId: T, name: 'x', phone: String(Math.random()).slice(2, 12), stageId: open._id, createdBy: U, courseInterest: [], ...extra } as any);
      await Lead.collection.updateOne({ _id: l._id }, { $set: { createdAt, lastEnquiryAt: extra.lastEnquiryAt || createdAt } });
    };
    // A new lead from GetNos.
    await mk(ago(2), { sourceDetails: { campaignName: 'GetNos', metaCampaignId: 'g1', adId: 'gA', adName: 'GN Reel' }, utmParams: { campaign: 'GetNos' } });
    // From May (came through DA), filled the GetNos form 3 days ago: the old code renamed it but kept DA's id.
    await mk(ago(200), { sourceDetails: { campaignName: 'GetNos', metaCampaignId: 'd1' }, utmParams: { campaign: 'DA' }, reEnquiryCount: 1,
      reEnquiries: [{ at: ago(3), channel: 'meta_form', campaignName: 'GetNos', adId: 'gA', adName: 'GN Reel' }], lastEnquiryAt: ago(3) });
    // An older return saved without the campaign on the repeat.
    await mk(ago(100), { sourceDetails: { campaignName: 'GetNos', metaCampaignId: 'd1' }, reEnquiryCount: 1, reEnquiries: [{ at: ago(4), channel: 'meta_form' }], lastEnquiryAt: ago(4) });
    // Came through DA 5 days ago and back through GetNos yesterday: one lead for each.
    await mk(ago(5), { sourceDetails: { campaignName: 'GetNos', metaCampaignId: 'd1' }, utmParams: { campaign: 'DA' }, reEnquiryCount: 1,
      reEnquiries: [{ at: ago(1), channel: 'meta_form', campaignName: 'GetNos' }], lastEnquiryAt: ago(1) });
    const spend = (d: Date, campaignId: string, campaignName: string, adId: string, amount: number) => AdSpendDaily.create({ tenantId: T, day: istDay(d), date: d, campaignId, campaignName, adId, adName: adId, spend: amount, impressions: 1, clicks: 1, currency: 'INR' } as any);
    await spend(ago(10), 'g1', 'GetNos', 'gA', 300);
    await spend(ago(2), 'g1', 'GetNos', 'gA', 200);
    await spend(ago(2), 'd1', 'DA', 'dA', 2000);
  }
  const last15 = () => ({ tenantId: String(T), from: ago(15), to: new Date(Date.now() + 60_000), scope: {} });

  it('counts them as came back, adds only this campaign\'s spend, and starts on the first spend day', async () => {
    await seedReturns();
    const r: any = await campaignReport({ ...last15(), key: 'n:getnos', showSpend: true });
    expect(r.totals).toMatchObject({ leads: 4, newLeads: 1, cameBack: 3 });
    expect(r.cost.spend).toBe(500); // not + DA's 2000
    expect(istDay(new Date(r.startedAt))).toBe(istDay(ago(10)));
    expect(r.ads.find((a: any) => a.label === 'GN Reel')).toMatchObject({ leads: 2, spend: 500 });

    const list: any = await campaignList({ ...last15(), showSpend: true });
    const by = Object.fromEntries(list.campaigns.map((c: any) => [c.name, c]));
    expect(by.GetNos).toMatchObject({ leads: 4, newLeads: 1, cameBack: 3, spend: 500 });
    expect(by.DA).toMatchObject({ leads: 1, newLeads: 1, cameBack: 0, spend: 2000 });
    expect(list.total.leads).toBe(4);
  });

  it('counts the May lead under the campaign it first came from, in May', async () => {
    await seedReturns();
    const may = { tenantId: String(T), from: ago(201), to: ago(199), scope: {} };
    const list: any = await campaignList({ ...may, showSpend: false });
    expect(list.campaigns.map((c: any) => [c.key, c.leads])).toEqual([['n:da', 1]]);
    const r: any = await campaignReport({ ...may, key: 'n:getnos', showSpend: false });
    expect(r.totals.leads).toBe(0);
  });

  it('a returning Meta lead takes the new ad and campaign id with the name', () => {
    expect(reEnquiryAdFields({ id: '1', created_time: '', field_data: [], campaign_id: 'g1', campaign_name: 'GetNos', ad_id: 'gA', ad_name: 'GN Reel', adset_id: 's1', adset_name: 'Set' }))
      .toEqual({ 'sourceDetails.metaCampaignId': 'g1', 'sourceDetails.metaAdSetId': 's1', 'sourceDetails.adId': 'gA', 'sourceDetails.adName': 'GN Reel', 'sourceDetails.adSetName': 'Set' });
  });
});

it('System Admin has it by default; other roles only when a super admin gives it', async () => {
  const keys = ['view_leads_analysis', 'export_leads_analysis', 'view_leads_analysis_spend'];
  expect(await permissionsOf({ role: 'SUPER_ADMIN' })).toEqual(expect.arrayContaining(keys));
  expect(ROLE_PERMISSIONS.TENANT_ADMIN).toEqual(expect.arrayContaining(keys));
  for (const role of Object.keys(ROLE_PERMISSIONS).filter((r) => r !== 'SUPER_ADMIN' && r !== 'TENANT_ADMIN')) {
    for (const k of keys) expect(ROLE_PERMISSIONS[role]).not.toContain(k);
  }
  expect(SUPER_ADMIN_GRANTED).toEqual(expect.arrayContaining(keys));
});
