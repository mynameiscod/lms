import mongoose from 'mongoose';
import dotenv from 'dotenv';
import WhatsAppThread from '../models/WhatsAppThread';
import Lead from '../models/Lead';
import { phoneCandidates } from '../utils/leadPhone';
import { linkThread } from '../services/whatsAppChatInbox';

/**
 * Tie every WhatsApp chat to its lead (2026-12-29). Until now a chat looked for its lead again only
 * every 6 hours, so a lead created just after the first message showed "Not in CRM / Nobody yet" in
 * the inbox and its replies alerted every counsellor. New chats are tied at once now; this fixes the
 * ones already there. Chats whose lead changed (an older lead for the same number) are re-tied too.
 *
 *   node dist/scripts/relinkWhatsAppChats.js                dry run: how many chats would change, a sample
 *   node dist/scripts/relinkWhatsAppChats.js --apply        tie them
 *   --tenant=<id>                                           one institute only
 *
 * Running it again changes nothing.
 */
dotenv.config();

(async () => {
  const apply = process.argv.includes('--apply');
  const tenant = (process.argv.find((a) => a.startsWith('--tenant=')) || '').split('=')[1];
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || '');
  console.log(`\nWHATSAPP CHATS → THEIR LEADS\n${apply ? 'APPLYING' : 'DRY RUN — pass --apply to write'}${tenant ? ` · tenant ${tenant}` : ''}\n`);

  const filter: any = tenant ? { tenantId: new mongoose.Types.ObjectId(tenant) } : {};
  const cursor = WhatsAppThread.find(filter).select('tenantId phone links contactName').lean().cursor();
  let looked = 0; let change = 0; let noLeadYet = 0;
  const sample: string[] = [];
  for await (const t of cursor as any) {
    looked++;
    const forms = phoneCandidates(t.phone);
    if (String(t.phone).replace(/\D/g, '').length < 10 || !forms.length) continue;
    const lead: any = await Lead.findOne({ tenantId: t.tenantId, phone: { $in: forms } }).sort({ createdAt: -1 }).select('name assignedTo').lean();
    if (!lead) { if (!t.links?.leadId) noLeadYet++; continue; }
    if (t.links?.leadId && String(t.links.leadId) === String(lead._id)) continue;
    change++;
    if (sample.length < 15) sample.push(`  · +${t.phone}  ${t.contactName || ''} → lead "${lead.name}"${lead.assignedTo ? '' : ' (no counsellor yet)'}${t.links?.leadId ? ' (was another lead)' : ''}`);
    if (apply) await linkThread(String(t.tenantId), t.phone);
  }
  console.log(`Looked at ${looked} chats. ${change} ${apply ? 'tied' : 'would be tied'} to their lead; ${noLeadYet} have no lead (not in CRM).`);
  sample.forEach((l) => console.log(l));
  if (change > sample.length) console.log(`  … and ${change - sample.length} more`);
  if (!apply && change) console.log('\nNothing written. Run again with --apply.');
  await mongoose.disconnect();
})().catch(async (e) => { console.error(e); await mongoose.disconnect().catch(() => undefined); process.exit(1); });
