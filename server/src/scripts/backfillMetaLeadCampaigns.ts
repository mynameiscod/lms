import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Lead from '../models/Lead';
import LeadSourceConfig from '../models/LeadSourceConfig';
import { initSettings, getCredential } from '../services/settingsService';
import { getDecryptedTokens } from '../controllers/leadSourceConfigController';
import { graphGet } from '../controllers/metaLeadAdsController';

/**
 * Meta form leads that came in without a campaign (2026-12-23). Meta only sends the ad, ad set and
 * campaign when the token's user can see the ad account; leads from an ad account the business had
 * not yet been given arrived with none. The 5-minute Meta sync never fixes them, because it skips a
 * submission it has already imported. This asks Meta again, lead by lead.
 *
 *   node dist/scripts/backfillMetaLeadCampaigns.js                    report only, nothing written
 *   node dist/scripts/backfillMetaLeadCampaigns.js --apply            fill them in
 *   ... --days=90 (default 90, Meta keeps lead data about 90 days)   ... --tenant=<id>
 *
 * Only empty fields are filled (campaign, ad set, ad, their ids, UTM campaign); nothing is overwritten.
 * Running it again changes nothing. Leads Meta still sends no ad details for are listed with the reason.
 */

dotenv.config();

const FIELDS = 'ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const empty = (v: any) => v === undefined || v === null || String(v).trim() === '';

async function ask(path: string, tokens: string[], params: Record<string, string>): Promise<{ data: any; error: string }> {
  let error = '';
  for (const t of tokens) {
    try { return { data: await graphGet(path, t, params), error: '' }; } catch (e: any) { error = String(e?.message || e).slice(0, 160); }
  }
  return { data: null, error };
}

export async function backfillMetaLeadCampaigns(opts: { apply?: boolean; tenant?: string; days?: number; log?: (s: string) => void } = {}) {
  const { apply = false, tenant, days = 90 } = opts;
  const log = opts.log || ((s: string) => console.log(s));
  log(`\nMETA LEADS WITHOUT A CAMPAIGN (last ${days} days)\n${apply ? 'APPLYING' : 'DRY RUN — pass --apply to write'}${tenant ? ` · tenant ${tenant}` : ''}\n`);

  const configs: any[] = await LeadSourceConfig.find({ 'metaAds.isConnected': true, ...(tenant ? { tenantId: new mongoose.Types.ObjectId(tenant) } : {}) }).select('tenantId').lean();
  const totals = { leads: 0, filled: 0, noDetails: 0, failed: 0 };
  for (const c of configs) {
    const tenantId = String(c.tenantId);
    const tok = (await getDecryptedTokens(tenantId))?.metaAds;
    const tokens = [tok?.pageAccessToken || '', getCredential('META_ADS_ACCESS_TOKEN', tenantId).trim()].filter(Boolean);
    if (!tokens.length) { log(`Tenant ${tenantId}: no Meta token saved, skipped.`); continue; }

    const leads: any[] = await Lead.find({
      tenantId: c.tenantId,
      createdAt: { $gte: new Date(Date.now() - days * 86_400_000) },
      'metaSubmissionIds.0': { $exists: true },
      $or: [{ 'sourceDetails.campaignName': null }, { 'sourceDetails.campaignName': '' }],
    }).select('name metaSubmissionIds sourceDetails utmParams').lean();
    log(`Tenant ${tenantId}: ${leads.length} Meta leads with no campaign`);
    totals.leads += leads.length;

    const byCampaign = new Map<string, number>();
    const unresolved: string[] = [];
    for (const l of leads) {
      const sd = l.sourceDetails || {};
      let got: any = {};
      let error = '';
      // The newest submission first: the one most likely to still be on Meta.
      for (const sid of [...(l.metaSubmissionIds || [])].reverse()) {
        const r = await ask(String(sid), tokens, { fields: FIELDS });
        await sleep(120);
        if (r.data?.campaign_name || r.data?.ad_id) { got = r.data; break; }
        error = r.error || error;
      }
      // An ad but no campaign: ask the ad itself.
      const adId = got.ad_id || sd.adId;
      if (!got.campaign_name && adId) {
        const r = await ask(String(adId), tokens, { fields: 'name,adset{id,name},campaign{id,name}' });
        await sleep(120);
        if (r.data?.campaign?.name) {
          got = { ...got, ad_id: adId, ad_name: got.ad_name || r.data.name, adset_id: got.adset_id || r.data.adset?.id, adset_name: got.adset_name || r.data.adset?.name, campaign_id: r.data.campaign.id, campaign_name: r.data.campaign.name };
        } else error = r.error || error;
      }
      if (!got.campaign_name) {
        if (error) totals.failed++; else totals.noDetails++;
        unresolved.push(`${String(l._id)}  ${l.name || ''}  — ${error || 'Meta sent no ad details'}`);
        continue;
      }
      const $set: Record<string, any> = { 'sourceDetails.campaignName': got.campaign_name };
      if (empty(sd.metaCampaignId) && got.campaign_id) $set['sourceDetails.metaCampaignId'] = String(got.campaign_id);
      if (empty(sd.adId) && got.ad_id) $set['sourceDetails.adId'] = String(got.ad_id);
      if (empty(sd.adName) && got.ad_name) $set['sourceDetails.adName'] = got.ad_name;
      if (empty(sd.adSetName) && got.adset_name) $set['sourceDetails.adSetName'] = got.adset_name;
      if (empty(sd.metaAdSetId) && got.adset_id) $set['sourceDetails.metaAdSetId'] = String(got.adset_id);
      if (empty(l.utmParams?.campaign)) $set['utmParams.campaign'] = got.campaign_name;
      if (apply) {
        await Lead.updateOne({ _id: l._id, $or: [{ 'sourceDetails.campaignName': null }, { 'sourceDetails.campaignName': '' }] }, { $set });
      }
      totals.filled++;
      byCampaign.set(got.campaign_name, (byCampaign.get(got.campaign_name) || 0) + 1);
    }
    if (byCampaign.size) {
      log(`\n  ${apply ? 'Filled' : 'Would fill'}, by campaign:`);
      for (const [name, n] of [...byCampaign.entries()].sort((a, b) => b[1] - a[1])) log(`    ${String(n).padStart(4)}  ${name}`);
    }
    if (unresolved.length) {
      log(`\n  Still no campaign (${unresolved.length}):`);
      for (const u of unresolved.slice(0, 40)) log(`    ${u}`);
      if (unresolved.length > 40) log(`    … and ${unresolved.length - 40} more`);
    }
    log('');
  }
  log(`Total: ${totals.leads} leads · ${apply ? 'filled' : 'would fill'} ${totals.filled} · Meta sent no ad details ${totals.noDetails} · errors ${totals.failed}`);
  if (!apply) log('Nothing written (dry run).');
  return totals;
}

if (require.main === module) {
  (async () => {
    await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || '');
    await initSettings();
    const arg = (k: string) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1] || undefined;
    await backfillMetaLeadCampaigns({
      apply: process.argv.includes('--apply'),
      tenant: arg('tenant'),
      days: arg('days') ? Math.max(1, Math.min(365, Number(arg('days')) || 90)) : 90,
    });
    await mongoose.disconnect();
  })().catch(async (e) => { console.error(e); await mongoose.disconnect().catch(() => undefined); process.exit(1); });
}
