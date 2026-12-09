import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  DataCollege, CollegeContact, CollegeImport, CollegeDataConfig, CollegeCampaign,
  CampaignFilter, ImportMethod, ITouch, TouchKind,
} from '../models/CollegeData';
import Lead from '../models/Lead';
import LeadStage from '../models/LeadStage';
import User from '../models/User';
import WhatsAppMessageLog from '../models/WhatsAppMessageLog';
import WhatsAppThread from '../models/WhatsAppThread';

/**
 * College Data: colleges, their students' contacts, uploads, contact history, convert to lead, settings
 * and API keys. Sending lives in collegeCampaignService.ts. Design: docs/design/college-data.md.
 */

export class CollegeDataError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export interface Actor { id: string; name: string }

const oid = (id: any) => new mongoose.Types.ObjectId(String(id));
const isId = (id: any) => mongoose.isValidObjectId(id);
const oids = (ids?: any[]) => (ids || []).filter(isId).map(oid);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const clip = (s: any, n: number) => String(s ?? '').trim().slice(0, n);
const DAY = 86_400_000;
export const TOUCH_KEEP = 50;

/* ═════════════════════════ Cleaning ═════════════════════════ */

/** WhatsApp form of a phone number (Indian numbers get 91), or '' when it is not a usable mobile number. */
export function cleanPhone(raw: any): string {
  let d = String(raw ?? '').replace(/\.0+$/, '').replace(/[^\d]/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) return /^[6-9]/.test(d) ? `91${d}` : '';
  if (d.length === 12 && d.startsWith('91')) return /^[6-9]/.test(d.slice(2)) ? d : '';
  if (d.length >= 11 && d.length <= 15 && !d.startsWith('91')) return d; // another country, already with its code
  return '';
}
export const phoneKeyOf = (phone: string) => String(phone || '').replace(/\D/g, '').slice(-10);
/** Matches a stored phone ending in these 10 digits, even with spaces or dashes in it ("+91 98480 12345"). */
export const tailRx = (key: string) => new RegExp(`${key.split('').join('\\D*')}\\D*$`);
export const collegeKey = (name: string) => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function cleanYear(raw: any): number | undefined {
  const m = String(raw ?? '').match(/(19|20)\d\d/);
  if (!m) return undefined;
  const y = Number(m[0]);
  return y >= 1990 && y <= 2040 ? y : undefined;
}
const cleanEmail = (raw: any) => {
  const e = String(raw ?? '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 200 ? e : undefined;
};
const cleanTags = (raw: any): string[] => {
  const list = Array.isArray(raw) ? raw : String(raw ?? '').split(/[,;|]/);
  return [...new Set(list.map((x) => clip(x, 40)).filter(Boolean))].slice(0, 20);
};

/* ═════════════════════════ Settings ═════════════════════════ */

export async function getConfig(tenantId: string) {
  const c = await CollegeDataConfig.findOneAndUpdate(
    { tenantId: oid(tenantId) }, { $setOnInsert: { tenantId: oid(tenantId) } }, { upsert: true, new: true },
  );
  return c!;
}
export async function settingsView(tenantId: string) {
  const c = await getConfig(tenantId);
  return {
    dailyLimit: c.dailyLimit, quietDays: c.quietDays, firstBatch: c.firstBatch,
    apiKeys: c.apiKeys.map((k: any) => ({ _id: k._id, name: k.name, prefix: k.prefix, source: k.source, collegeId: k.collegeId, createdAt: k.createdAt, lastUsedAt: k.lastUsedAt, revokedAt: k.revokedAt, byName: k.byName })),
    exports: c.exports.slice(-20).reverse(),
  };
}
export async function saveSettings(tenantId: string, body: any) {
  const num = (v: any, min: number, max: number, name: string) => {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n) || n < min || n > max) throw new CollegeDataError(`${name} must be between ${min} and ${max}.`);
    return n;
  };
  const set: any = {};
  if (body.dailyLimit !== undefined) set.dailyLimit = num(body.dailyLimit, 1, 100000, 'Daily limit');
  if (body.quietDays !== undefined) set.quietDays = num(body.quietDays, 0, 365, 'Quiet days');
  if (body.firstBatch !== undefined) set.firstBatch = num(body.firstBatch, 0, 100000, 'First batch');
  await getConfig(tenantId);
  await CollegeDataConfig.updateOne({ tenantId: oid(tenantId) }, { $set: set });
  return settingsView(tenantId);
}

/* ── API keys ── */
const hashKey = (raw: string) => crypto.createHash('sha256').update(raw).digest('hex');
export async function createApiKey(tenantId: string, actor: Actor, body: any) {
  const name = clip(body.name, 80);
  if (!name) throw new CollegeDataError('Give the key a name (who will use it).');
  const raw = `cdk_${crypto.randomBytes(24).toString('hex')}`;
  const collegeId = isId(body.collegeId) ? oid(body.collegeId) : undefined;
  if (collegeId && !(await DataCollege.exists({ _id: collegeId, tenantId: oid(tenantId) }))) throw new CollegeDataError('College not found.', 404);
  await getConfig(tenantId);
  await CollegeDataConfig.updateOne({ tenantId: oid(tenantId) }, { $push: { apiKeys: {
    name, hash: hashKey(raw), prefix: raw.slice(0, 12), source: clip(body.source, 120) || name, collegeId, createdAt: new Date(), byName: actor.name,
  } } });
  return { key: raw, view: await settingsView(tenantId) };
}
export async function revokeApiKey(tenantId: string, keyId: string) {
  if (!isId(keyId)) throw new CollegeDataError('Key not found.', 404);
  const r = await CollegeDataConfig.updateOne({ tenantId: oid(tenantId), 'apiKeys._id': oid(keyId) }, { $set: { 'apiKeys.$.revokedAt': new Date() } });
  if (!r.matchedCount) throw new CollegeDataError('Key not found.', 404);
  return settingsView(tenantId);
}
/** The institute and key behind an X-Api-Key header, or null. */
export async function apiKeyLookup(raw: string) {
  if (!/^cdk_[a-f0-9]{48}$/.test(String(raw || ''))) return null;
  const hash = hashKey(raw);
  const c: any = await CollegeDataConfig.findOne({ apiKeys: { $elemMatch: { hash, revokedAt: null } } }).select('tenantId apiKeys').lean();
  if (!c) return null;
  const key = c.apiKeys.find((k: any) => k.hash === hash);
  await CollegeDataConfig.updateOne({ _id: c._id, 'apiKeys.hash': hash }, { $set: { 'apiKeys.$.lastUsedAt': new Date() } });
  return { tenantId: String(c.tenantId), key };
}

/* ═════════════════════════ Colleges ═════════════════════════ */

const COLLEGE_FIELDS = ['name', 'city', 'state', 'university', 'type', 'tpoName', 'tpoPhone', 'tpoEmail', 'notes'];

export async function findOrCreateCollege(tenantId: string, name: string, actorId?: string) {
  const clean = clip(name, 200);
  const key = collegeKey(clean);
  if (!key) return null;
  const c = await DataCollege.findOneAndUpdate(
    { tenantId: oid(tenantId), nameKey: key },
    { $setOnInsert: { tenantId: oid(tenantId), name: clean, nameKey: key, archived: false, ...(actorId && isId(actorId) ? { createdBy: oid(actorId) } : {}) } },
    { upsert: true, new: true },
  ).lean();
  return c as any;
}

export async function listColleges(tenantId: string, opts: { archived?: boolean } = {}) {
  const t = oid(tenantId);
  const colleges = await DataCollege.find({ tenantId: t, archived: !!opts.archived }).sort({ name: 1 }).lean();
  const now = Date.now();
  const stats = await CollegeContact.aggregate([
    { $match: { tenantId: t } },
    { $group: {
      _id: '$collegeId',
      total: { $sum: 1 },
      optedOut: { $sum: { $cond: [{ $ifNull: ['$optedOut.at', false] }, 1, 0] } },
      messaged: { $sum: { $cond: [{ $ifNull: ['$lastWhatsAppAt', false] }, 1, 0] } },
      contacted30: { $sum: { $cond: [{ $gte: ['$lastContactAt', new Date(now - 30 * DAY)] }, 1, 0] } },
      converted: { $sum: { $cond: [{ $ifNull: ['$leadId', false] }, 1, 0] } },
      replied: { $sum: { $cond: [{ $in: ['reply', { $ifNull: ['$touches.kind', []] }] }, 1, 0] } },
      years: { $addToSet: '$passoutYear' },
      lastAdded: { $max: '$createdAt' },
    } },
  ]);
  const by = new Map(stats.map((s: any) => [String(s._id), s]));
  return colleges.map((c: any) => {
    const s: any = by.get(String(c._id)) || {};
    return {
      ...c, total: s.total || 0, optedOut: s.optedOut || 0, messaged: s.messaged || 0, contacted30: s.contacted30 || 0,
      converted: s.converted || 0, replied: s.replied || 0, years: (s.years || []).filter(Boolean).sort(), lastAdded: s.lastAdded,
    };
  });
}

export async function saveCollege(tenantId: string, actor: Actor, id: string | null, body: any) {
  const set: any = {};
  for (const f of COLLEGE_FIELDS) if (body[f] !== undefined) set[f] = clip(body[f], f === 'notes' ? 2000 : 200);
  if (body.archived !== undefined) set.archived = !!body.archived;
  if (set.tpoEmail && !cleanEmail(set.tpoEmail)) throw new CollegeDataError('The placement officer email does not look right.');
  if (set.name !== undefined) {
    if (!set.name) throw new CollegeDataError('College name is required.');
    set.nameKey = collegeKey(set.name);
    const clash: any = await DataCollege.findOne({ tenantId: oid(tenantId), nameKey: set.nameKey }).select('_id').lean();
    if (clash && String(clash._id) !== String(id)) throw new CollegeDataError('A college with this name already exists.', 409);
  }
  if (!id) {
    if (!set.name) throw new CollegeDataError('College name is required.');
    return DataCollege.create({ tenantId: oid(tenantId), ...set, createdBy: isId(actor.id) ? oid(actor.id) : undefined });
  }
  if (!isId(id)) throw new CollegeDataError('College not found.', 404);
  const c = await DataCollege.findOneAndUpdate({ _id: oid(id), tenantId: oid(tenantId) }, { $set: set }, { new: true });
  if (!c) throw new CollegeDataError('College not found.', 404);
  return c;
}

export async function deleteCollege(tenantId: string, id: string) {
  if (!isId(id)) throw new CollegeDataError('College not found.', 404);
  const n = await CollegeContact.countDocuments({ tenantId: oid(tenantId), collegeId: oid(id) });
  if (n) throw new CollegeDataError(`This college still has ${n} contact(s). Move or delete them first, or archive the college instead.`, 409);
  const r = await DataCollege.deleteOne({ _id: oid(id), tenantId: oid(tenantId) });
  if (!r.deletedCount) throw new CollegeDataError('College not found.', 404);
  return { deleted: true };
}

/** Move every contact of one college into another, then remove the first (same college typed two ways). */
export async function mergeCollege(tenantId: string, fromId: string, intoId: string) {
  if (!isId(fromId) || !isId(intoId) || fromId === intoId) throw new CollegeDataError('Pick two different colleges.');
  const t = oid(tenantId);
  const [from, into] = await Promise.all([DataCollege.findOne({ _id: oid(fromId), tenantId: t }), DataCollege.findOne({ _id: oid(intoId), tenantId: t })]);
  if (!from || !into) throw new CollegeDataError('College not found.', 404);
  const r = await CollegeContact.updateMany({ tenantId: t, collegeId: from._id }, { $set: { collegeId: into._id } });
  await DataCollege.deleteOne({ _id: from._id });
  return { moved: r.modifiedCount, into: into.name };
}

/* ═════════════════════════ Importing ═════════════════════════ */

export interface ImportRow {
  name?: any; phone?: any; email?: any; branch?: any; passoutYear?: any; college?: any; tags?: any;
  extra?: Record<string, any>;
}
export interface ImportChunk {
  importId?: string;
  method: ImportMethod;
  source: string;
  collegeId?: string;
  fileName?: string;
  rows: ImportRow[];
  /** Row number of rows[0] in the whole file (1-based), for the rejected list. */
  firstRow?: number;
  done?: boolean;
  apiKeyName?: string;
}
export const MAX_CHUNK = 2000;

export async function importChunk(tenantId: string, actor: Actor | null, chunk: ImportChunk) {
  const t = oid(tenantId);
  if (!['excel', 'paste', 'json', 'api'].includes(chunk.method)) throw new CollegeDataError('Unknown import method.');
  const source = clip(chunk.source, 200);
  if (!source) throw new CollegeDataError('Say where this data came from (for example "TPO – ABC College" or "Job fair Dec 2026").');
  const rows = Array.isArray(chunk.rows) ? chunk.rows : [];
  if (rows.length > MAX_CHUNK) throw new CollegeDataError(`At most ${MAX_CHUNK} rows per request.`);

  let defaultCollege: any = null;
  if (chunk.collegeId) {
    if (!isId(chunk.collegeId)) throw new CollegeDataError('College not found.', 404);
    defaultCollege = await DataCollege.findOne({ _id: oid(chunk.collegeId), tenantId: t }).lean();
    if (!defaultCollege) throw new CollegeDataError('College not found.', 404);
  }

  let imp: any;
  if (chunk.importId) {
    if (!isId(chunk.importId)) throw new CollegeDataError('Upload not found.', 404);
    imp = await CollegeImport.findOne({ _id: oid(chunk.importId), tenantId: t });
    if (!imp) throw new CollegeDataError('Upload not found.', 404);
    if (imp.status !== 'open') throw new CollegeDataError('This upload is already finished.', 409);
  } else {
    imp = await CollegeImport.create({
      tenantId: t, method: chunk.method, source, collegeId: defaultCollege?._id, fileName: clip(chunk.fileName, 300) || undefined,
      createdBy: actor && isId(actor.id) ? oid(actor.id) : undefined, byName: actor?.name, apiKeyName: chunk.apiKeyName,
    });
  }

  const counts = { total: 0, added: 0, updated: 0, duplicates: 0, rejected: 0 };
  const rejected: { row: number; reason: string; data: string }[] = [];
  const reject = (i: number, reason: string, r: any) => {
    counts.rejected++;
    rejected.push({ row: (chunk.firstRow || 1) + i, reason, data: clip(JSON.stringify(r), 300) });
  };

  // Colleges named in the rows, created on first sight.
  const collegeByKey = new Map<string, any>();
  for (const r of rows) {
    const key = collegeKey(r?.college);
    if (key && !collegeByKey.has(key)) collegeByKey.set(key, await findOrCreateCollege(tenantId, String(r.college), actor?.id));
  }

  type Clean = { i: number; doc: any };
  const clean: Clean[] = [];
  const seen = new Set<string>();
  rows.forEach((r, i) => {
    counts.total++;
    if (!r || typeof r !== 'object') return reject(i, 'Not a row', r);
    const phone = cleanPhone(r.phone);
    if (!phone) return reject(i, r.phone ? 'Phone number is not a valid mobile number' : 'No phone number', r);
    const key = phoneKeyOf(phone);
    if (seen.has(key)) { counts.duplicates++; return undefined; }
    seen.add(key);
    const college = collegeByKey.get(collegeKey(r.college)) || defaultCollege;
    if (!college) return reject(i, 'No college (pick one for the upload, or add a College column)', r);
    const extra: Record<string, string> = {};
    if (r.extra && typeof r.extra === 'object') {
      for (const [k, v] of Object.entries(r.extra).slice(0, 30)) { const kk = clip(k, 60).replace(/[.$]/g, '_'); if (kk && v !== '' && v != null) extra[kk] = clip(v, 300); }
    }
    clean.push({ i, doc: {
      name: clip(r.name, 160), phone, phoneKey: key, email: cleanEmail(r.email), branch: clip(r.branch, 120) || undefined,
      passoutYear: cleanYear(r.passoutYear), collegeId: college._id, tags: cleanTags(r.tags), extra: Object.keys(extra).length ? extra : undefined,
    } });
    return undefined;
  });

  const now = new Date();
  const existing = await CollegeContact.find({ tenantId: t, phoneKey: { $in: clean.map((c) => c.doc.phoneKey) } })
    .select('phoneKey name email branch passoutYear sources').lean();
  const byKey = new Map(existing.map((e: any) => [e.phoneKey, e]));

  const inserts: any[] = [];
  const updates: any[] = [];
  for (const { doc } of clean) {
    const srcEntry = { source, importId: imp._id, collegeId: doc.collegeId, at: now };
    const old: any = byKey.get(doc.phoneKey);
    if (!old) {
      inserts.push({ tenantId: t, ...doc, sources: [srcEntry], firstImportId: imp._id, touches: [] });
      continue;
    }
    if ((old.sources || []).some((s: any) => String(s.importId) === String(imp._id))) { counts.duplicates++; continue; }
    // Fill what is missing; never overwrite what someone already has.
    const set: any = {};
    if (!old.name && doc.name) set.name = doc.name;
    if (!old.email && doc.email) set.email = doc.email;
    if (!old.branch && doc.branch) set.branch = doc.branch;
    if (!old.passoutYear && doc.passoutYear) set.passoutYear = doc.passoutYear;
    updates.push({ updateOne: {
      filter: { _id: old._id },
      update: { ...(Object.keys(set).length ? { $set: set } : {}), $push: { sources: { $each: [srcEntry], $slice: -20 } }, ...(doc.tags.length ? { $addToSet: { tags: { $each: doc.tags } } } : {}) },
    } });
  }
  if (inserts.length) {
    try {
      const r = await CollegeContact.insertMany(inserts, { ordered: false });
      counts.added += r.length;
    } catch (e: any) {
      // Another upload added some of these numbers a moment ago: count what went in, treat the rest as updates.
      const ok = e?.insertedDocs?.length ?? e?.result?.insertedCount ?? e?.result?.nInserted ?? 0;
      counts.added += ok;
      const dupes = (e?.writeErrors || []).filter((w: any) => (w.code ?? w.err?.code) === 11000).length;
      counts.updated += dupes;
      if (!dupes) throw e;
    }
  }
  if (updates.length) {
    await CollegeContact.bulkWrite(updates, { ordered: false });
    counts.updated += updates.length;
  }

  const room = Math.max(0, 500 - (imp.rejected?.length || 0));
  await CollegeImport.updateOne({ _id: imp._id }, {
    $inc: Object.fromEntries(Object.entries(counts).map(([k, v]) => [`counts.${k}`, v])),
    ...(rejected.length && room ? { $push: { rejected: { $each: rejected.slice(0, room) } } } : {}),
    ...(chunk.done ? { $set: { status: 'done' } } : {}),
  });
  const after: any = await CollegeImport.findById(imp._id).select('-rejected').lean();
  return { importId: String(imp._id), chunk: counts, totals: after.counts, status: after.status };
}

export async function finishImport(tenantId: string, importId: string) {
  if (!isId(importId)) throw new CollegeDataError('Upload not found.', 404);
  await CollegeImport.updateOne({ _id: oid(importId), tenantId: oid(tenantId), status: 'open' }, { $set: { status: 'done' } });
  return CollegeImport.findOne({ _id: oid(importId), tenantId: oid(tenantId) }).lean();
}

export async function listImports(tenantId: string) {
  const rows: any[] = await CollegeImport.find({ tenantId: oid(tenantId) }).select('-rejected').sort({ createdAt: -1 }).limit(200).lean();
  const names = new Map((await DataCollege.find({ _id: { $in: rows.map((r) => r.collegeId).filter(Boolean) } }).select('name').lean()).map((c: any) => [String(c._id), c.name]));
  return rows.map((r) => ({ ...r, collegeName: r.collegeId ? names.get(String(r.collegeId)) || '' : '' }));
}
export async function getImport(tenantId: string, id: string) {
  if (!isId(id)) throw new CollegeDataError('Upload not found.', 404);
  const r = await CollegeImport.findOne({ _id: oid(id), tenantId: oid(tenantId) }).lean();
  if (!r) throw new CollegeDataError('Upload not found.', 404);
  return r;
}

/**
 * Undo an upload. Contacts it created are deleted, unless something has happened to them since (messaged,
 * converted, edited, or also brought in by another upload) — those stay, minus this upload's source entry.
 */
export async function undoImport(tenantId: string, id: string) {
  const t = oid(tenantId);
  const imp: any = await getImport(tenantId, id);
  if (imp.status === 'undone') throw new CollegeDataError('This upload was already undone.', 409);
  const del = await CollegeContact.deleteMany({
    tenantId: t, firstImportId: imp._id, 'touches.0': { $exists: false }, leadId: null, editedAt: null, 'sources.1': { $exists: false },
  });
  const kept = await CollegeContact.updateMany({ tenantId: t, 'sources.importId': imp._id }, { $pull: { sources: { importId: imp._id } } });
  await CollegeImport.updateOne({ _id: imp._id }, { $set: { status: 'undone', undoneAt: new Date(), undoneCount: del.deletedCount, keptCount: kept.modifiedCount } });
  return { deleted: del.deletedCount, kept: kept.modifiedCount };
}

/** Rows of the first sheet of an uploaded Excel / CSV file, for column matching on screen. */
export async function parseSheet(buf: Buffer, fileName: string, sheet?: string) {
  const XLSX = await import('xlsx');
  let wb: any;
  try { wb = XLSX.read(buf, { type: 'buffer', cellDates: false, raw: false }); } catch { throw new CollegeDataError('Could not read this file. Save it as .xlsx or .csv and try again.'); }
  const names: string[] = wb.SheetNames || [];
  if (!names.length) throw new CollegeDataError('The file has no sheets.');
  const pick = sheet && names.includes(sheet) ? sheet : names[0];
  const grid: any[][] = XLSX.utils.sheet_to_json(wb.Sheets[pick], { header: 1, raw: false, defval: '', blankrows: false });
  const nonEmpty = grid.filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));
  if (!nonEmpty.length) throw new CollegeDataError('That sheet is empty.');
  const width = Math.min(60, Math.max(...nonEmpty.slice(0, 50).map((r) => r.length)));
  const headers = Array.from({ length: width }, (_, i) => clip(nonEmpty[0][i], 80) || `Column ${i + 1}`);
  const rows = nonEmpty.slice(1, 50_001).map((r) => Array.from({ length: width }, (_, i) => clip(r[i], 300)));
  return { fileName, sheets: names, sheet: pick, headers, rows, truncated: nonEmpty.length - 1 > 50_000 };
}

/* ═════════════════════════ Contacts ═════════════════════════ */

export interface ContactQuery extends CampaignFilter {
  status?: 'active' | 'opted_out' | 'converted' | 'all';
  page?: number; limit?: number; sort?: string;
}

export function contactMatch(tenantId: string, f: ContactQuery = {}) {
  const q: any = { tenantId: oid(tenantId) };
  if (f.collegeIds?.length) q.collegeId = { $in: oids(f.collegeIds) };
  const years = (f.passoutYears || []).map(Number).filter((y) => y > 1900);
  if (years.length) q.passoutYear = { $in: years };
  if (f.branches?.length) q.branch = { $in: f.branches.map(String) };
  if (f.sources?.length) q['sources.source'] = { $in: f.sources.map(String) };
  if (f.tags?.length) q.tags = { $in: f.tags.map(String) };
  if (f.importIds?.length) q['sources.importId'] = { $in: oids(f.importIds) };
  if (f.neverContacted) q.lastContactAt = null;
  else if (Number(f.notContactedDays) > 0) q.$or = [{ lastContactAt: null }, { lastContactAt: { $lt: new Date(Date.now() - Number(f.notContactedDays) * DAY) } }];
  if (f.status === 'opted_out') q['optedOut.at'] = { $ne: null };
  else if (f.status === 'converted') q.leadId = { $ne: null };
  else if (f.status !== 'all') q['optedOut.at'] = null;
  const s = String(f.search || '').trim();
  if (s) {
    const rx = new RegExp(esc(s.slice(0, 60)), 'i');
    const digits = s.replace(/\D/g, '');
    const or: any[] = [{ name: rx }, { email: rx }];
    if (digits.length >= 4) or.push({ phoneKey: new RegExp(esc(digits.slice(-10))) });
    q.$and = [...(q.$and || []), { $or: or }];
  }
  return q;
}

/** Last connected, from every place we hear about it: this module's history, any WhatsApp sent, a reply, a lead's last contact. */
async function lastConnected(tenantId: string, rows: any[]) {
  const t = oid(tenantId);
  const phones = rows.map((r) => r.phone);
  const keys = rows.map((r) => r.phoneKey);
  const [logs, threads, leads, students] = await Promise.all([
    WhatsAppMessageLog.aggregate([
      { $match: { tenantId: t, to: { $in: phones }, status: { $ne: 'failed' } } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: '$to', at: { $first: '$createdAt' }, templateName: { $first: '$templateName' }, status: { $first: '$status' } } },
    ]),
    WhatsAppThread.find({ tenantId: t, phone: { $in: phones } }).select('phone lastInboundAt').lean(),
    keys.length ? Lead.find({ tenantId: t, archivedAt: null, $or: keys.map((k) => ({ phone: tailRx(k) })) }).select('phone name lastContactedAt stageId assignedTo').populate('stageId', 'name').populate('assignedTo', 'firstName lastName').lean() : [],
    keys.length ? User.find({ tenantId: t, role: 'STUDENT', $or: keys.map((k) => ({ phone: tailRx(k) })) }).select('phone firstName lastName batchId').lean() : [],
  ]);
  const logBy = new Map(logs.map((l: any) => [l._id, l]));
  const inBy = new Map((threads as any[]).map((x) => [x.phone, x.lastInboundAt]));
  const leadBy = new Map((leads as any[]).map((l) => [phoneKeyOf(l.phone), l]));
  const stuBy = new Map((students as any[]).map((s) => [phoneKeyOf(s.phone), s]));
  return rows.map((r) => {
    const cands: { at: Date; how: string; what: string; status?: string }[] = [];
    if (r.lastContactAt) cands.push({ at: r.lastContactAt, how: r.lastContactKind || 'note', what: r.lastContactText || '' });
    const l: any = logBy.get(r.phone);
    if (l) cands.push({ at: l.at, how: 'whatsapp', what: l.templateName, status: l.status });
    const inAt = inBy.get(r.phone);
    if (inAt) cands.push({ at: inAt, how: 'reply', what: 'They messaged us on WhatsApp' });
    const lead: any = leadBy.get(r.phoneKey);
    if (lead?.lastContactedAt) cands.push({ at: lead.lastContactedAt, how: 'lead', what: 'Contacted as a lead (CRM)' });
    cands.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
    const stu: any = stuBy.get(r.phoneKey);
    return {
      ...r,
      last: cands[0] || null,
      lead: lead ? { _id: lead._id, name: lead.name, stage: lead.stageId?.name || '', owner: [lead.assignedTo?.firstName, lead.assignedTo?.lastName].filter(Boolean).join(' ') } : null,
      student: stu ? { _id: stu._id, name: [stu.firstName, stu.lastName].filter(Boolean).join(' ') } : null,
    };
  });
}

export async function listContacts(tenantId: string, f: ContactQuery) {
  const limit = Math.min(100, Math.max(1, Number(f.limit) || 50));
  const page = Math.max(1, Number(f.page) || 1);
  const q = contactMatch(tenantId, f);
  const sorts: Record<string, any> = {
    recent: { createdAt: -1 }, name: { name: 1 }, year: { passoutYear: -1, name: 1 },
    contacted: { lastContactAt: -1 }, stale: { lastContactAt: 1, createdAt: 1 },
  };
  const [rows, total] = await Promise.all([
    CollegeContact.find(q).select('-touches -sources -extra').sort(sorts[String(f.sort)] || sorts.recent).skip((page - 1) * limit).limit(limit).lean(),
    CollegeContact.countDocuments(q),
  ]);
  const names = new Map((await DataCollege.find({ _id: { $in: [...new Set(rows.map((r: any) => String(r.collegeId)))].map(oid) } }).select('name').lean()).map((c: any) => [String(c._id), c.name]));
  const shaped = await lastConnected(tenantId, rows.map((r: any) => ({ ...r, collegeName: names.get(String(r.collegeId)) || '' })));
  return { rows: shaped, total, page, limit };
}

/** The choices the filters offer, with counts (within the picked colleges, if any). */
export async function facets(tenantId: string, collegeIds?: string[]) {
  const match: any = { tenantId: oid(tenantId) };
  if (collegeIds?.length) match.collegeId = { $in: oids(collegeIds) };
  const [r] = await CollegeContact.aggregate([
    { $match: match },
    { $facet: {
      years: [{ $match: { passoutYear: { $ne: null } } }, { $group: { _id: '$passoutYear', n: { $sum: 1 } } }, { $sort: { _id: -1 } }],
      branches: [{ $match: { branch: { $nin: [null, ''] } } }, { $group: { _id: '$branch', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 100 }],
      sources: [{ $unwind: '$sources' }, { $group: { _id: { c: '$_id', s: '$sources.source' } } }, { $group: { _id: '$_id.s', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 100 }],
      tags: [{ $unwind: '$tags' }, { $group: { _id: '$tags', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 100 }],
    } },
  ]);
  const opt = (a: any[]) => (a || []).map((x) => ({ value: x._id, count: x.n }));
  return { years: opt(r?.years), branches: opt(r?.branches), sources: opt(r?.sources), tags: opt(r?.tags) };
}

async function contactOr404(tenantId: string, id: string) {
  if (!isId(id)) throw new CollegeDataError('Contact not found.', 404);
  const c = await CollegeContact.findOne({ _id: oid(id), tenantId: oid(tenantId) });
  if (!c) throw new CollegeDataError('Contact not found.', 404);
  return c;
}

export async function getContact(tenantId: string, id: string) {
  const c: any = (await contactOr404(tenantId, id)).toObject();
  const college: any = await DataCollege.findById(c.collegeId).select('name').lean();
  // Delivery status for WhatsApp entries, and WhatsApp sent from elsewhere (other broadcasts) merged in.
  const logs: any[] = await WhatsAppMessageLog.find({ tenantId: oid(tenantId), to: c.phone }).sort({ createdAt: -1 }).limit(30).select('wamid templateName status createdAt errorTitle source').lean();
  const statusBy = new Map(logs.filter((l) => l.wamid).map((l) => [l.wamid, l]));
  const known = new Set((c.touches || []).map((x: any) => x.wamid).filter(Boolean));
  const history = [
    ...(c.touches || []).map((x: any) => ({ ...x, status: x.wamid ? statusBy.get(x.wamid)?.status : x.ok === false ? 'failed' : undefined })),
    ...logs.filter((l) => !l.wamid || !known.has(l.wamid)).map((l) => ({ at: l.createdAt, kind: 'whatsapp', text: `${l.templateName}${l.source === 'broadcast' ? ' (another WhatsApp send)' : ''}`, status: l.status, error: l.errorTitle, outside: true })),
  ].sort((a: any, b: any) => new Date(b.at).getTime() - new Date(a.at).getTime());
  const [shaped] = await lastConnected(tenantId, [{ ...c, collegeName: college?.name || '' }]);
  const importNames = new Map((await CollegeImport.find({ _id: { $in: (c.sources || []).map((s: any) => s.importId).filter(Boolean) } }).select('fileName method').lean()).map((i: any) => [String(i._id), i.fileName || i.method]));
  return { ...shaped, history, sources: (c.sources || []).map((s: any) => ({ ...s, importName: importNames.get(String(s.importId)) || '' })) };
}

export async function updateContact(tenantId: string, id: string, body: any) {
  const c = await contactOr404(tenantId, id);
  if (body.name !== undefined) c.name = clip(body.name, 160);
  if (body.email !== undefined) c.email = body.email ? cleanEmail(body.email) : undefined;
  if (body.email && !c.email) throw new CollegeDataError('That email does not look right.');
  if (body.branch !== undefined) c.branch = clip(body.branch, 120) || undefined;
  if (body.passoutYear !== undefined) c.passoutYear = body.passoutYear === '' || body.passoutYear == null ? undefined : cleanYear(body.passoutYear);
  if (body.tags !== undefined) c.tags = cleanTags(body.tags);
  if (body.collegeId !== undefined) {
    if (!isId(body.collegeId) || !(await DataCollege.exists({ _id: oid(body.collegeId), tenantId: oid(tenantId) }))) throw new CollegeDataError('College not found.', 404);
    c.collegeId = oid(body.collegeId);
  }
  if (body.phone !== undefined) {
    const phone = cleanPhone(body.phone);
    if (!phone) throw new CollegeDataError('That phone number is not a valid mobile number.');
    const key = phoneKeyOf(phone);
    const clash: any = await CollegeContact.findOne({ tenantId: oid(tenantId), phoneKey: key }).select('_id').lean();
    if (clash && String(clash._id) !== String(c._id)) throw new CollegeDataError('Another contact already has this number.', 409);
    c.phone = phone; c.phoneKey = key;
  }
  c.editedAt = new Date();
  await c.save();
  return getContact(tenantId, id);
}

export async function deleteContacts(tenantId: string, ids: string[]) {
  const r = await CollegeContact.deleteMany({ tenantId: oid(tenantId), _id: { $in: oids(ids) } });
  return { deleted: r.deletedCount };
}

/** Add a history entry and keep the "last contact" summary in step. */
export async function addTouch(contactFilter: any, touch: ITouch) {
  await CollegeContact.updateOne(contactFilter, {
    $push: { touches: { $each: [touch], $slice: -TOUCH_KEEP } },
    $set: {
      lastContactAt: touch.at, lastContactKind: touch.kind, lastContactText: clip(touch.text, 200),
      ...(touch.kind === 'whatsapp' && touch.ok !== false ? { lastWhatsAppAt: touch.at } : {}),
    },
  });
}

const MANUAL_KINDS: TouchKind[] = ['call', 'visit', 'note'];
export async function logTouch(tenantId: string, actor: Actor, id: string, body: any) {
  const c = await contactOr404(tenantId, id);
  const kind = String(body.kind) as TouchKind;
  if (!MANUAL_KINDS.includes(kind)) throw new CollegeDataError('Pick call, visit or note.');
  const text = clip(body.text, 500);
  if (!text) throw new CollegeDataError('Write what happened.');
  const at = body.at ? new Date(body.at) : new Date();
  if (Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 60_000) throw new CollegeDataError('The date cannot be in the future.');
  await addTouch({ _id: c._id }, { at, kind, text, by: isId(actor.id) ? oid(actor.id) : undefined, byName: actor.name });
  return getContact(tenantId, id);
}

export async function setOptOut(tenantId: string, actor: Actor, ids: string[], optedOut: boolean, reason?: string) {
  const t = oid(tenantId);
  const now = new Date();
  const list = oids(ids);
  if (!list.length) throw new CollegeDataError('Pick at least one contact.');
  const text = optedOut ? `Opted out${reason ? `: ${clip(reason, 200)}` : ''} (by ${actor.name})` : `Opt-out removed (by ${actor.name})`;
  const r = await CollegeContact.updateMany(
    { tenantId: t, _id: { $in: list } },
    {
      ...(optedOut ? { $set: { optedOut: { at: now, reason: clip(reason, 200) || 'Marked by staff' } } } : { $unset: { optedOut: 1 } }),
      $push: { touches: { $each: [{ at: now, kind: optedOut ? 'opt_out' : 'opt_in', text, by: isId(actor.id) ? oid(actor.id) : undefined, byName: actor.name }], $slice: -TOUCH_KEEP } },
    },
  );
  return { updated: r.modifiedCount };
}

/** Add tags to (or take them off) many contacts at once. */
export async function bulkTags(tenantId: string, ids: string[], add: any, remove: any) {
  const a = cleanTags(add); const rm = cleanTags(remove);
  const q = { tenantId: oid(tenantId), _id: { $in: oids(ids) } };
  if (a.length) await CollegeContact.updateMany(q, { $addToSet: { tags: { $each: a } }, $set: { editedAt: new Date() } });
  if (rm.length) await CollegeContact.updateMany(q, { $pull: { tags: { $in: rm } }, $set: { editedAt: new Date() } });
  return { updated: oids(ids).length };
}

/* ── Convert to lead ── */
async function firstStageId(t: mongoose.Types.ObjectId) {
  let s: any = await LeadStage.findOne({ tenantId: t, $or: [{ name: /new/i }, { order: 1 }] } as any).sort({ order: 1 }).select('_id').lean();
  if (!s) s = await LeadStage.findOne({ tenantId: t }).sort({ order: 1 }).select('_id').lean();
  return s?._id as mongoose.Types.ObjectId | undefined;
}

export async function convertToLead(tenantId: string, actor: Actor, id: string, body: any = {}) {
  const t = oid(tenantId);
  const c = await contactOr404(tenantId, id);
  if (c.leadId && await Lead.exists({ _id: c.leadId })) throw new CollegeDataError('This contact is already a lead.', 409);
  const college: any = await DataCollege.findById(c.collegeId).select('name').lean();
  const existing: any = await Lead.findOne({ tenantId: t, archivedAt: null, phone: tailRx(c.phoneKey) }).select('_id name').lean();
  let leadId: mongoose.Types.ObjectId;
  let linked = false;
  const note = `🎓 From College Data: ${college?.name || 'college'}${c.passoutYear ? ` · ${c.passoutYear} passout` : ''}${c.branch ? ` · ${c.branch}` : ''}${body.note ? ` — ${clip(body.note, 300)}` : ''} (converted by ${actor.name})`;
  const createdBy = isId(actor.id) ? oid(actor.id) : new mongoose.Types.ObjectId();
  if (existing) {
    leadId = existing._id; linked = true;
    await Lead.updateOne({ _id: existing._id }, { $push: { activities: { type: 'note', description: note, createdBy, createdAt: new Date(), metadata: { source: 'college_data', contactId: c._id } } } } as any);
  } else {
    const stageId = await firstStageId(t);
    if (!stageId) throw new CollegeDataError('Set up lead stages first (CRM settings) — a lead needs a stage.', 409);
    const course = clip(body.course, 120);
    const lead = await Lead.create({
      tenantId: t, name: c.name || `College contact ${c.phoneKey.slice(-4)}`, phone: c.phoneKey, email: c.email, source: 'college_data',
      stageId, priority: 'warm', createdBy, courseInterest: course ? [course] : [],
      customFields: { college: college?.name || '', passout_year: c.passoutYear ? String(c.passoutYear) : '', branch: c.branch || '' },
      activities: [{ type: 'created', description: note, createdBy, createdAt: new Date(), metadata: { source: 'college_data', contactId: c._id } }],
    } as any);
    leadId = lead._id as mongoose.Types.ObjectId;
  }
  c.leadId = leadId;
  await c.save();
  await addTouch({ _id: c._id }, { at: new Date(), kind: 'converted', text: linked ? 'Linked to the existing lead with this number' : 'Converted to a lead', by: isId(actor.id) ? oid(actor.id) : undefined, byName: actor.name });
  return { leadId: String(leadId), linked };
}

/* ── Export ── */
const csvCell = (v: any) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export async function exportCsv(tenantId: string, actor: Actor, f: ContactQuery) {
  const q = contactMatch(tenantId, f);
  const rows: any[] = await CollegeContact.find(q).select('-touches -extra').sort({ collegeId: 1, name: 1 }).limit(100_000).lean();
  const names = new Map((await DataCollege.find({ tenantId: oid(tenantId) }).select('name').lean()).map((c: any) => [String(c._id), c.name]));
  const head = ['Name', 'Phone', 'Email', 'College', 'Branch', 'Passout year', 'Tags', 'Sources', 'Added on', 'Last contacted', 'How', 'What', 'Opted out', 'Lead'];
  const lines = [head.join(',')];
  const d = (x: any) => (x ? new Date(x).toISOString().slice(0, 10) : '');
  for (const r of rows) {
    lines.push([
      r.name, r.phone, r.email, names.get(String(r.collegeId)), r.branch, r.passoutYear, (r.tags || []).join('; '),
      [...new Set((r.sources || []).map((s: any) => s.source))].join('; '), d(r.createdAt), d(r.lastContactAt), r.lastContactKind, r.lastContactText,
      r.optedOut?.at ? d(r.optedOut.at) : '', r.leadId ? 'yes' : '',
    ].map(csvCell).join(','));
  }
  await getConfig(tenantId);
  await CollegeDataConfig.updateOne({ tenantId: oid(tenantId) }, { $push: { exports: { $each: [{ at: new Date(), byName: actor.name, count: rows.length, filter: clip(JSON.stringify(f), 400) }], $slice: -200 } } });
  return '﻿' + lines.join('\r\n');
}

/* ── Reports ── */
export async function collegeReport(tenantId: string) {
  const t = oid(tenantId);
  const colleges = await listColleges(tenantId);
  // Who later joined: a student with the same number.
  const studentPhones: string[] = await User.distinct('phone', { tenantId: t, role: 'STUDENT', phone: { $nin: [null, ''] } });
  const keys = [...new Set(studentPhones.map((p) => phoneKeyOf(String(p))).filter((k) => k.length === 10))];
  const joined = keys.length ? await CollegeContact.aggregate([
    { $match: { tenantId: t, phoneKey: { $in: keys } } }, { $group: { _id: '$collegeId', n: { $sum: 1 } } },
  ]) : [];
  const joinedBy = new Map(joined.map((j: any) => [String(j._id), j.n]));
  return colleges.map((c: any) => ({
    _id: c._id, name: c.name, city: c.city, total: c.total, optedOut: c.optedOut, messaged: c.messaged, replied: c.replied,
    contacted30: c.contacted30, converted: c.converted, joined: joinedBy.get(String(c._id)) || 0, years: c.years,
  }));
}

export async function overview(tenantId: string) {
  const t = oid(tenantId);
  const [colleges, contacts, optedOut, converted, contacted30, never, imports] = await Promise.all([
    DataCollege.countDocuments({ tenantId: t, archived: false }),
    CollegeContact.countDocuments({ tenantId: t }),
    CollegeContact.countDocuments({ tenantId: t, 'optedOut.at': { $ne: null } }),
    CollegeContact.countDocuments({ tenantId: t, leadId: { $ne: null } }),
    CollegeContact.countDocuments({ tenantId: t, lastContactAt: { $gte: new Date(Date.now() - 30 * DAY) } }),
    CollegeContact.countDocuments({ tenantId: t, lastContactAt: null }),
    CollegeImport.countDocuments({ tenantId: t }),
  ]);
  return { colleges, contacts, optedOut, converted, contacted30, never, imports };
}

/* ═════════════════════════ Replies from WhatsApp ═════════════════════════ */

const STOP_RX = /^\s*(stop|unsubscribe|stop all|opt ?out|remove me)\s*[.!]*\s*$/i;

/** Called for every incoming WhatsApp message (whatsAppChatStore). Records the reply; STOP opts out. Never throws. */
export async function onInboundWhatsApp(tenantId: string, phone: string, body: string) {
  try {
    const key = phoneKeyOf(phone);
    if (key.length !== 10 || !isId(tenantId)) return;
    const c: any = await CollegeContact.findOne({ tenantId: oid(tenantId), phoneKey: key }).select('_id optedOut').lean();
    if (!c) return;
    const now = new Date();
    if (STOP_RX.test(String(body || ''))) {
      await CollegeContact.updateOne({ _id: c._id }, { $set: { optedOut: { at: now, reason: 'Replied STOP on WhatsApp' } } });
      await addTouch({ _id: c._id }, { at: now, kind: 'opt_out', text: 'Replied STOP on WhatsApp — opted out' });
      return;
    }
    await addTouch({ _id: c._id }, { at: now, kind: 'reply', text: clip(body, 200) || 'Sent a message' });
  } catch (e: any) {
    console.warn('[college-data] inbound hook failed', e?.message);
  }
}
