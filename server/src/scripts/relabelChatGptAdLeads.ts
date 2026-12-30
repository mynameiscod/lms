import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Lead from '../models/Lead';
import { isChatGptAdVisit, cameViaChatGpt, CHATGPT_ADS_SOURCE } from '../services/websiteLeadAttribution';

/**
 * Website-form leads that came from ChatGPT, saved before 2026-12-30 (the same rules new leads now
 * follow, services/websiteLeadAttribution):
 *   - from a ChatGPT AD (ChatGPT's click id oppref, or utm chatgpt/openai + a paid medium)
 *     → source "ChatGPT Ads", and its utm_campaign becomes its Campaign when it had none;
 *   - a FREE visit from a ChatGPT answer (utm_source=chatgpt.com) → keeps its source, gets "via ChatGPT".
 *
 * Only leads whose source is a website form ("website" or a landing page "…_page") are looked at.
 * Each relabelled lead gets a timeline note.
 *
 *   node dist/scripts/relabelChatGptAdLeads.js                 dry run: counts and a sample
 *   node dist/scripts/relabelChatGptAdLeads.js --apply         write
 *   --tenant=<id>   one institute only     --days=<n>   only leads created in the last n days
 */
dotenv.config();

const TRACE = /[?&](oppref|utm_source=(chatgpt|openai|chat\.openai))/i;

(async () => {
  const apply = process.argv.includes('--apply');
  const arg = (k: string) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1];
  const tenant = arg('tenant');
  const days = Number(arg('days')) || 0;
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || '');
  console.log(`\nWEBSITE LEADS FROM CHATGPT\n${apply ? 'APPLYING' : 'DRY RUN — pass --apply to write'}${tenant ? ` · tenant ${tenant}` : ''}${days ? ` · last ${days} days` : ''}\n`);

  const filter: any = { source: { $in: ['website', /_page$/] } };
  if (tenant) filter.tenantId = new mongoose.Types.ObjectId(tenant);
  if (days) filter.createdAt = { $gte: new Date(Date.now() - days * 86_400_000) };
  filter.$or = [
    { 'utmParams.source': /chatgpt|openai/i },
    { 'sourceDetails.clickIds.oppref': { $exists: true } },
    { 'sourceDetails.landingPage': TRACE }, { 'sourceDetails.referrerUrl': TRACE }, { 'sourceDetails.metaWeb.pageUrl': TRACE },
  ];

  const rows: any[] = await Lead.find(filter).select('name source createdAt utmParams sourceDetails.campaignName sourceDetails.via sourceDetails.clickIds sourceDetails.landingPage sourceDetails.referrerUrl sourceDetails.metaWeb.pageUrl').lean();
  const args = (l: any): [any, ...unknown[]] => {
    const u = l.utmParams || {};
    return [{ utm_source: u.source, utm_medium: u.medium, ...(l.sourceDetails?.clickIds || {}) }, l.sourceDetails?.landingPage, l.sourceDetails?.referrerUrl, l.sourceDetails?.metaWeb?.pageUrl];
  };
  const ads = rows.filter((l) => isChatGptAdVisit(...args(l)));
  const free = rows.filter((l) => l.sourceDetails?.via !== 'chatgpt' && cameViaChatGpt(...args(l)));

  console.log(`Looked at ${rows.length} website-form leads with a ChatGPT trace.`);
  console.log(`  ${ads.length} came from a ChatGPT ad → source "ChatGPT Ads"`);
  console.log(`  ${free.length} came from a free ChatGPT answer → note "via ChatGPT"`);
  for (const l of ads.slice(0, 15)) console.log(`  · ad   ${new Date(l.createdAt).toISOString().slice(0, 10)}  ${l.name}  (${l.source}, campaign ${l.utmParams?.campaign || '—'})`);
  for (const l of free.slice(0, 10)) console.log(`  · free ${new Date(l.createdAt).toISOString().slice(0, 10)}  ${l.name}  (${l.source})`);

  if (apply && (ads.length || free.length)) {
    const now = new Date();
    const ops: any[] = [
      ...ads.map((l) => ({
        updateOne: {
          filter: { _id: l._id, source: l.source },
          update: {
            $set: { source: CHATGPT_ADS_SOURCE, ...(!l.sourceDetails?.campaignName && l.utmParams?.campaign ? { 'sourceDetails.campaignName': l.utmParams.campaign } : {}) },
            $push: { activities: { type: 'note', description: `Source changed from "${l.source}" to "ChatGPT Ads": this enquiry came from a ChatGPT ad.`, createdAt: now } },
          },
        },
      })),
      ...free.map((l) => ({ updateOne: { filter: { _id: l._id }, update: { $set: { 'sourceDetails.via': 'chatgpt' } } } })),
    ];
    const res = await Lead.bulkWrite(ops);
    console.log(`\nUpdated ${res.modifiedCount} leads.`);
  } else if (!apply) {
    console.log('\nNothing written. Run again with --apply to change these leads.');
  }
  await mongoose.disconnect();
})().catch(async (e) => { console.error(e); await mongoose.disconnect().catch(() => undefined); process.exit(1); });
