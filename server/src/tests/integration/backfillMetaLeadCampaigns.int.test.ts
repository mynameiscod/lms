/**
 * Meta leads without a campaign (2026-12-23): ask Meta again per submission; fill only empty
 * fields; fall back to the ad's own campaign; dry run writes nothing; a second run changes nothing.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(120_000);

const graph: Record<string, any> = {};
jest.mock('../../controllers/metaLeadAdsController', () => ({
  graphGet: jest.fn(async (path: string) => {
    if (graph[path] instanceof Error) throw graph[path];
    return graph[path] || {};
  }),
}));
jest.mock('../../controllers/leadSourceConfigController', () => ({
  getDecryptedTokens: jest.fn(async () => ({ metaAds: { pageAccessToken: 'page-token' } })),
}));

import Lead from '../../models/Lead';
import LeadSourceConfig from '../../models/LeadSourceConfig';
import { backfillMetaLeadCampaigns } from '../../scripts/backfillMetaLeadCampaigns';

describe('backfill Meta lead campaigns', () => {
  const tenantId = new mongoose.Types.ObjectId();
  const ins = (f: Record<string, any>) => Lead.collection.insertOne({ tenantId, archivedAt: null, source: 'meta_form', createdAt: new Date(), activities: [], ...f } as any);
  const get = async (name: string) => (await Lead.findOne({ name }).lean()) as any;

  beforeAll(async () => {
    await startMongo();
    await LeadSourceConfig.collection.insertOne({ tenantId, metaAds: { isConnected: true, config: {} } } as any);
    graph['sub-1'] = { ad_id: 'ad-1', ad_name: 'Reel 1', adset_id: 'as-1', adset_name: 'AP 18-25', campaign_id: 'c-1', campaign_name: 'Instagram Boost' };
    graph['sub-2'] = { ad_id: 'ad-2' }; // an ad, but no campaign on the submission
    graph['ad-2'] = { name: 'Story', adset: { id: 'as-2', name: 'TS' }, campaign: { id: 'c-2', name: 'DA Ad Campaign' } };
    graph['sub-3'] = {};               // Meta still sends nothing
    graph['sub-4'] = new Error('Meta API: Unsupported get request (code 100)');
    await ins({ name: 'Full', metaSubmissionIds: ['sub-1'], sourceDetails: { platform: 'meta', adName: 'Kept name' }, utmParams: { campaign: '' } });
    await ins({ name: 'ViaAd', metaSubmissionIds: ['sub-2'], sourceDetails: { platform: 'meta' } });
    await ins({ name: 'Nothing', metaSubmissionIds: ['sub-3'], sourceDetails: { platform: 'meta' } });
    await ins({ name: 'Error', metaSubmissionIds: ['sub-4'], sourceDetails: { platform: 'meta' } });
    await ins({ name: 'HasOne', metaSubmissionIds: ['sub-1'], sourceDetails: { platform: 'meta', campaignName: 'Already' } });
    await ins({ name: 'Old', metaSubmissionIds: ['sub-1'], sourceDetails: { platform: 'meta' }, createdAt: new Date(Date.now() - 200 * 86_400_000) });
  });
  afterAll(stopMongo);

  it('dry run reports and writes nothing', async () => {
    const lines: string[] = [];
    const r = await backfillMetaLeadCampaigns({ log: (s) => lines.push(s) });
    expect(r).toEqual({ leads: 4, filled: 2, noDetails: 1, failed: 1 });
    expect((await get('Full')).sourceDetails.campaignName).toBeUndefined();
    expect(lines.join('\n')).toContain('Unsupported get request');
  });

  it('--apply fills only empty fields, and falls back to the ad', async () => {
    await backfillMetaLeadCampaigns({ apply: true, log: () => undefined });
    const full = await get('Full');
    expect(full.sourceDetails).toMatchObject({ campaignName: 'Instagram Boost', metaCampaignId: 'c-1', adId: 'ad-1', adName: 'Kept name', adSetName: 'AP 18-25', metaAdSetId: 'as-1' });
    expect(full.utmParams.campaign.toLowerCase()).toBe('instagram boost'); // the model stores UTM values in lower case
    expect((await get('ViaAd')).sourceDetails).toMatchObject({ campaignName: 'DA Ad Campaign', adId: 'ad-2', adName: 'Story', adSetName: 'TS' });
    expect((await get('Nothing')).sourceDetails.campaignName).toBeUndefined();
    expect((await get('HasOne')).sourceDetails.campaignName).toBe('Already');
    expect((await get('Old')).sourceDetails.campaignName).toBeUndefined(); // outside --days
  });

  it('a second run changes nothing', async () => {
    const r = await backfillMetaLeadCampaigns({ apply: true, log: () => undefined });
    expect(r).toEqual({ leads: 2, filled: 0, noDetails: 1, failed: 1 });
  });
});
