import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Tenant from '../models/Tenant';
import { getSettings, saveSettings, DEFAULT_ITEMS } from '../services/leadResourceService';

/**
 * Fills in CodeBegun's links on Leads → Send Resources (2026-12-08): the office location, the demo
 * class Meet link and the social links from codebegun.com. Only empty slots are filled — a link
 * someone already typed is kept. A slot the list does not have yet (Demo class, added after the
 * list was first saved) is added. The placement PDF is uploaded on the page itself.
 *
 * Demo class slots (2026-12-12): the one demo link becomes the 3:00 PM slot, and a 6:30 PM slot with
 * the same link is added. A time someone already set is kept.
 *
 *   node dist/scripts/seedLeadResources.js --tenant=<id>            show what would change
 *   node dist/scripts/seedLeadResources.js --tenant=<id> --apply    save it
 */
dotenv.config();

const CODEBEGUN: Record<string, { url: string; address?: string }> = {
  location: { url: 'https://maps.app.goo.gl/iv65x7VPQWjdM1jE6', address: 'Plot No.4, Flat No.102, SM Reddy Complex, Madhapur, Hyderabad, Telangana 500081' },
  demo: { url: 'https://meet.google.com/tjd-tgbd-fgt' },
  demo_2: { url: 'https://meet.google.com/tjd-tgbd-fgt' },
  instagram: { url: 'https://www.instagram.com/codebegun/' },
  youtube: { url: 'https://www.youtube.com/@CodeBegun' },
  linkedin: { url: 'https://www.linkedin.com/company/codbegun/' },
  website: { url: 'https://www.codebegun.com/' },
};

(async () => {
  const apply = process.argv.includes('--apply');
  const tenantId = (process.argv.find((a) => a.startsWith('--tenant=')) || '').split('=')[1];
  if (!tenantId || !mongoose.isValidObjectId(tenantId)) { console.error('Pass --tenant=<institute id>'); process.exit(1); }
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || '');
  const t: any = await Tenant.findById(tenantId).select('name slug').lean();
  if (!t) { console.error('No institute with that id.'); process.exit(1); }

  const s = await getSettings(tenantId);
  let changes = 0;
  const items = s.items.map((i) => {
    const want = CODEBEGUN[i.key];
    if (!want) return i;
    const next = { ...i };
    if (!i.url) { next.url = want.url; changes++; console.log(`  ${i.label}: ${want.url}`); }
    if (i.kind === 'location' && !i.address && want.address) { next.address = want.address; changes++; console.log(`  ${i.label} address: ${want.address}`); }
    if (i.key === 'website' && !i.url) next.enabled = true;
    if (i.kind === 'demo' && !i.time) {
      const d = DEFAULT_ITEMS.find((x) => x.key === i.key);
      if (d?.time) { next.time = d.time; changes++; console.log(`  ${i.label} time: ${d.time}`); }
    }
    return next;
  });
  // Slots added to the defaults after this list was saved: put them in, right after Location
  // (a second demo slot right after the first).
  for (const d of DEFAULT_ITEMS) {
    const want = CODEBEGUN[d.key];
    if (!want || items.some((i) => i.key === d.key)) continue;
    const after = d.kind === 'demo' ? items.map((i) => i.kind).lastIndexOf('demo') : -1;
    const at = after >= 0 ? after : items.findIndex((i) => i.key === 'location');
    items.splice(at >= 0 ? at + 1 : items.length, 0, { ...d, url: want.url, ...(want.address ? { address: want.address } : {}) });
    changes++; console.log(`  + ${d.label}: ${want.url}`);
  }
  console.log(`\n${t.name} (${t.slug}): ${changes} empty field${changes === 1 ? '' : 's'} to fill${apply ? '' : ' — DRY RUN, pass --apply to save'}`);
  if (apply && changes) { await saveSettings(tenantId, '', { items, brochures: s.brochures }); console.log('Saved.'); }
  await mongoose.disconnect();
})().catch(async (e) => { console.error(e); await mongoose.disconnect().catch(() => undefined); process.exit(1); });
