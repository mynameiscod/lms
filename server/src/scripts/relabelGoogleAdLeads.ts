import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Lead from '../models/Lead';
import { isGoogleAdVisit, GOOGLE_ADS_SOURCE } from '../services/websiteLeadAttribution';

/**
 * Website-form leads that came from a Google ad, labelled "Website" before 2026-12-28, become
 * "Google Ads" — the same rule new leads now follow (services/websiteLeadAttribution.isGoogleAdVisit):
 * Google's click id on the lead, or utm google + a paid medium, or either in the saved page URL.
 *
 * Only leads whose source is a website form ("website" or a landing page "…_page") are looked at;
 * Meta, WhatsApp, walk-in and every other source is left alone. Each changed lead gets a timeline note, and
 * its utm_campaign becomes its Campaign when it had none (so it shows in the Campaign filter).
 *
 *   node dist/scripts/relabelGoogleAdLeads.js                 dry run: counts and a sample
 *   node dist/scripts/relabelGoogleAdLeads.js --apply         write
 *   --tenant=<id>   one institute only     --days=<n>   only leads created in the last n days
 */
dotenv.config();

(async () => {
  const apply = process.argv.includes('--apply');
  const arg = (k: string) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1];
  const tenant = arg('tenant');
  const days = Number(arg('days')) || 0;
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || '');
  console.log(`\nWEBSITE LEADS FROM GOOGLE ADS → source "Google Ads"\n${apply ? 'APPLYING' : 'DRY RUN — pass --apply to write'}${tenant ? ` · tenant ${tenant}` : ''}${days ? ` · last ${days} days` : ''}\n`);

  const filter: any = { source: { $in: ['website', /_page$/] } };
  if (tenant) filter.tenantId = new mongoose.Types.ObjectId(tenant);
  if (days) filter.createdAt = { $gte: new Date(Date.now() - days * 86_400_000) };
  // Something Google-looking has to be on the lead at all; the exact rule runs below.
  filter.$or = [
    { 'utmParams.source': /google|adwords/i },
    { 'sourceDetails.clickIds.gclid': { $exists: true } }, { 'sourceDetails.clickIds.gbraid': { $exists: true } }, { 'sourceDetails.clickIds.wbraid': { $exists: true } },
    { 'sourceDetails.landingPage': /[?&](gclid|gbraid|wbraid|utm_source=google)/i },
    { 'sourceDetails.referrerUrl': /[?&](gclid|gbraid|wbraid|utm_source=google)/i },
    { 'sourceDetails.metaWeb.pageUrl': /[?&](gclid|gbraid|wbraid|utm_source=google)/i },
  ];

  const rows: any[] = await Lead.find(filter).select('name source createdAt utmParams sourceDetails.campaignName sourceDetails.clickIds sourceDetails.landingPage sourceDetails.referrerUrl sourceDetails.metaWeb.pageUrl').lean();
  const hits = rows.filter((l) => {
    const u = l.utmParams || {};
    const body = { utm_source: u.source, utm_medium: u.medium, ...(l.sourceDetails?.clickIds || {}) };
    return isGoogleAdVisit(body, l.sourceDetails?.landingPage, l.sourceDetails?.referrerUrl, l.sourceDetails?.metaWeb?.pageUrl);
  });

  const bySource: Record<string, number> = {};
  for (const l of hits) bySource[l.source] = (bySource[l.source] || 0) + 1;
  console.log(`Looked at ${rows.length} website-form leads with a Google trace; ${hits.length} came from a Google ad.`);
  for (const [s, n] of Object.entries(bySource)) console.log(`  ${s} → google_ads: ${n}`);
  for (const l of hits.slice(0, 15)) console.log(`  · ${new Date(l.createdAt).toISOString().slice(0, 10)}  ${l.name}  (${l.source}, campaign ${l.utmParams?.campaign || '—'})`);
  if (hits.length > 15) console.log(`  … and ${hits.length - 15} more`);

  if (apply && hits.length) {
    const now = new Date();
    const res = await Lead.bulkWrite(hits.map((l) => ({
      updateOne: {
        filter: { _id: l._id, source: l.source },
        update: {
          // The Campaign filter and Leads Analysis read campaignName first; older course-page leads had only utm.
          $set: { source: GOOGLE_ADS_SOURCE, ...(!l.sourceDetails?.campaignName && l.utmParams?.campaign ? { 'sourceDetails.campaignName': l.utmParams.campaign } : {}) },
          $push: { activities: { type: 'note', description: `Source changed from "${l.source}" to "Google Ads": this enquiry came from a Google ad.`, createdAt: now } },
        },
      },
    })) as any);
    console.log(`\nUpdated ${res.modifiedCount} leads.`);
  } else if (!apply) {
    console.log('\nNothing written. Run again with --apply to change these leads.');
  }
  await mongoose.disconnect();
})().catch(async (e) => { console.error(e); await mongoose.disconnect().catch(() => undefined); process.exit(1); });
