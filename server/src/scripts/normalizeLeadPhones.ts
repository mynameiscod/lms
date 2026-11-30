import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Lead from '../models/Lead';
import { normalizeLeadPhone, phoneTail } from '../utils/leadPhone';

/**
 * Put every saved lead number in one format (2026-11-30): +91XXXXXXXXXX for an Indian mobile.
 *
 *   node dist/scripts/normalizeLeadPhones.js            report: what each format becomes, nothing written
 *   node dist/scripts/normalizeLeadPhones.js --apply    convert them
 *   ... --tenant=<id>                                   one institute only
 *
 * New and edited leads get the format automatically (models/Lead.ts); this fixes the ones saved before.
 * A number that cannot be read is NOT changed — it is listed and flagged "check number" on the lead.
 * Leads that turn out to share a number are listed so a person can merge them; nothing is merged here.
 * Running it again changes nothing.
 */

dotenv.config();

const shape = (raw: string): string => {
  const t = String(raw || '').trim();
  const d = t.replace(/\D/g, '');
  const spaced = /[\s()-]/.test(t) ? ' (with spaces/dashes)' : '';
  if (/^\+91\d{10}$/.test(t)) return '+91 + 10 digits (already right)';
  if (/^\d{10}$/.test(t)) return '10 digits';
  if (t.startsWith('+')) return `+${d.slice(0, 2)}… (${d.length} digits)${spaced}`;
  if (d.length === 12 && d.startsWith('91')) return `91 + 10 digits${spaced}`;
  if (d.length === 11 && d.startsWith('0')) return `0 + 10 digits${spaced}`;
  if (d.length === 11 && d.startsWith('1')) return `1 + 10 digits${spaced}`;
  if (d.length === 10) return `10 digits${spaced}`;
  return `other (${d.length} digits)`;
};

(async () => {
  const apply = process.argv.includes('--apply');
  const tenantArg = (process.argv.find((a) => a.startsWith('--tenant=')) || '').split('=')[1];
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || '');
  console.log(`\nLEAD PHONE NUMBERS → +91XXXXXXXXXX\n${apply ? 'APPLYING' : 'DRY RUN — pass --apply to write'}${tenantArg ? ` · tenant ${tenantArg}` : ''}\n`);

  const q: any = tenantArg ? { tenantId: new mongoose.Types.ObjectId(tenantArg) } : {};
  const cursor = Lead.collection.find(q, { projection: { phone: 1, tenantId: 1, name: 1, phoneCheck: 1 } });
  const formats = new Map<string, number>();
  const unreadable: { id: string; name: string; phone: string }[] = [];
  const byTail = new Map<string, { id: string; name: string; phone: string }[]>();
  let total = 0, change = 0, flag = 0, written = 0;
  let ops: any[] = [];
  const flush = async () => { if (apply && ops.length) { await Lead.collection.bulkWrite(ops, { ordered: false }); written += ops.length; } ops = []; };

  for await (const l of cursor as any) {
    total++;
    const raw = String(l.phone ?? '');
    formats.set(shape(raw), (formats.get(shape(raw)) || 0) + 1);
    const n = normalizeLeadPhone(raw);
    if (n.kind === 'empty') continue;
    if (!n.ok) { flag++; if (unreadable.length < 200) unreadable.push({ id: String(l._id), name: l.name, phone: raw }); }
    const set: any = {};
    if (n.phone !== raw) set.phone = n.phone;
    if (!!l.phoneCheck !== !n.ok) set.phoneCheck = !n.ok;
    if (Object.keys(set).length) {
      if (set.phone) change++;
      ops.push({ updateOne: { filter: { _id: l._id }, update: { $set: set } } });
      if (ops.length >= 500) await flush();
    }
    if (n.ok && n.kind === 'india') {
      const key = `${l.tenantId}|${phoneTail(n.phone)}`;
      const g = byTail.get(key) || [];
      g.push({ id: String(l._id), name: l.name, phone: raw });
      byTail.set(key, g);
    }
  }
  await flush();

  console.log(`  leads checked: ${total}`);
  console.log('  formats found:');
  [...formats.entries()].sort((a, b) => b[1] - a[1]).forEach(([k, v]) => console.log(`    ${String(v).padStart(7)}  ${k}`));
  console.log(`\n  ${apply ? 'CONVERTED' : 'WOULD CONVERT'}: ${change} number(s)${apply ? ` (${written} lead(s) written)` : ''}`);
  console.log(`  could not read, flagged "check number": ${flag}`);
  unreadable.slice(0, 50).forEach((u) => console.log(`    ${u.id}  ${String(u.name || '').slice(0, 30).padEnd(30)}  "${u.phone}"`));
  if (unreadable.length > 50) console.log(`    … and ${flag - 50} more (filter leads by "Check number" to see them all)`);

  const dupes = [...byTail.values()].filter((g) => g.length > 1);
  console.log(`\n  numbers shared by more than one lead (same person saved twice?): ${dupes.length}`);
  dupes.slice(0, 30).forEach((g) => console.log(`    ${phoneTail(g[0].phone)}: ${g.map((x) => `${String(x.name || '').slice(0, 20)} [${x.id}] "${x.phone}"`).join('  |  ')}`));
  if (dupes.length > 30) console.log(`    … and ${dupes.length - 30} more`);
  await mongoose.disconnect();
})().catch(async (e) => {
  console.error('ERR', e?.message || e);
  try { await mongoose.disconnect(); } catch { /* closing */ }
  process.exit(1);
});
