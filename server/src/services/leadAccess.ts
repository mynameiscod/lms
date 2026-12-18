/**
 * LEAD ACCESS — which leads a person sees, set on their ROLE (Roles screen → "Lead access"), or on the
 * person to override it. 2026-12-18.
 *
 *   default    as before this existed: Full Lead Management → all leads, Assign Leads → their team's,
 *              otherwise their own. Every role and user without a setting stays exactly like this
 *              (BDMs keep seeing their own leads, managers their team's).
 *   all / team / own   the same three, chosen explicitly.
 *   campaigns  ONLY leads from chosen campaigns — for an outside agency running ads. Whatever
 *              permissions the role has (view, edit, export, reports, WhatsApp inbox, broadcasts,
 *              workflows ...) then work on those leads only. Leads the person created, or that were
 *              given to them, are included too.
 *
 * A campaign is picked by key: Meta's campaign id (a renamed campaign keeps matching), or
 * "name:<campaign name>" for website/UTM campaigns. A name PREFIX ("CB-Agency-") covers every
 * campaign whose name starts with it, including ones made later. No campaigns and no prefixes = no
 * campaign leads, never all of them.
 *
 * HOW "ONLY THESE LEADS" IS ENFORCED. Only ~11 of the ~125 files that read leads applied a lead
 * filter, so a campaign-limited request is also filtered where the data is read:
 * authMiddleware runs the request inside runWithLeadScope(); leadScopePlugin (on Lead and every
 * collection that points at a lead: follow-ups, WhatsApp threads and messages, calls, meetings ...)
 * adds the filter to every query and aggregate made during that request. A screen nobody updated
 * still cannot return another lead. Work the system does for everyone (assignment, workflows,
 * lead hooks) runs through runUnscoped(). Nothing changes for anyone else: the context is only set
 * for campaign-limited people.
 */
import { AsyncLocalStorage } from 'async_hooks';
import mongoose from 'mongoose';
import type { LeadAccessMode } from '../models/Role';

export const NAME_KEY = 'name:';
const MAX_CAMPAIGNS = 300;
const MAX_PREFIXES = 20;

export class LeadAccessError extends Error { constructor(message: string, public status = 400) { super(message); } }

export interface CampaignPick { campaigns?: { key: string; name: string }[]; prefixes?: string[] }
export interface ResolvedAccess extends CampaignPick { mode: Exclude<LeadAccessMode, 'default'> | 'default' }

const oid = (v: any) => (v instanceof mongoose.Types.ObjectId ? v : new mongoose.Types.ObjectId(String(v)));
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const exactI = (s: string) => new RegExp(`^${esc(s)}$`, 'i');

/* ── Campaigns ─────────────────────────────────────────────────────────────────────────────── */

/** Clean what the admin sent: known shapes only, trimmed, de-duplicated, capped. */
export function normalizeCampaignPick(b: any): Required<CampaignPick> {
  const seen = new Set<string>();
  const campaigns: { key: string; name: string }[] = [];
  for (const c of Array.isArray(b?.campaigns) ? b.campaigns : []) {
    const key = String(c?.key || '').trim().slice(0, 300);
    const name = String(c?.name || '').trim().slice(0, 300);
    if (!key || seen.has(key) || (key.startsWith(NAME_KEY) && key.length <= NAME_KEY.length)) continue;
    seen.add(key);
    campaigns.push({ key, name: name || key.replace(NAME_KEY, '') });
  }
  if (campaigns.length > MAX_CAMPAIGNS) throw new LeadAccessError(`At most ${MAX_CAMPAIGNS} campaigns.`);
  const prefixes = Array.from(new Set((Array.isArray(b?.prefixes) ? b.prefixes : [])
    .map((p: any) => String(p || '').trim().slice(0, 120)).filter((p: string) => p.length > 0))) as string[];
  if (prefixes.some((p) => p.length < 3)) throw new LeadAccessError('A campaign name prefix needs at least 3 characters, so it cannot match every campaign.');
  if (prefixes.length > MAX_PREFIXES) throw new LeadAccessError(`At most ${MAX_PREFIXES} name prefixes.`);
  return { campaigns, prefixes };
}

/** Role / user setting from the admin: a mode, plus campaigns when the mode is 'campaigns'. */
export function normalizeLeadAccess(b: any): { mode: LeadAccessMode; campaigns: { key: string; name: string }[]; prefixes: string[] } {
  const mode = (['default', 'all', 'team', 'own', 'campaigns'] as const).find((m) => m === b?.mode) || 'default';
  if (mode !== 'campaigns') return { mode, campaigns: [], prefixes: [] };
  return { mode, ...normalizeCampaignPick(b) };
}

/** The leads of these campaigns, as a MongoDB filter. Empty = matches nothing. */
export function campaignFilter(pick: CampaignPick | null | undefined): Record<string, any> {
  const ors: any[] = [];
  const ids: string[] = [];
  const names: string[] = [];
  for (const c of pick?.campaigns || []) {
    if (c.key.startsWith(NAME_KEY)) names.push(c.key.slice(NAME_KEY.length));
    else { ids.push(c.key); if (c.name) names.push(c.name); }
  }
  if (ids.length) ors.push({ 'sourceDetails.metaCampaignId': { $in: ids } });
  for (const n of Array.from(new Set(names))) {
    // A lead that came in before from elsewhere but answered one of these ads (a repeat enquiry) counts too.
    ors.push({ 'sourceDetails.campaignName': exactI(n) }, { 'utmParams.campaign': n.toLowerCase() }, { 'reEnquiries.campaignName': exactI(n) });
  }
  for (const p of pick?.prefixes || []) {
    const rx = new RegExp(`^${esc(p)}`, 'i');
    ors.push({ 'sourceDetails.campaignName': rx }, { 'utmParams.campaign': rx }, { 'reEnquiries.campaignName': rx });
  }
  return ors.length ? { $or: ors } : { _id: { $in: [] } };
}

/** What a campaign-limited person sees: their campaigns' leads, plus leads they created or were given. */
export function campaignScopeFilter(userId: string, pick: CampaignPick | null | undefined): Record<string, any> {
  const me = oid(userId);
  return { $or: [campaignFilter(pick), { createdBy: me }, { assignedTo: me }] };
}

export interface CampaignOption { key: string; name: string; platform: string; leads: number; lastAt?: Date | string; status?: string; createdAt?: string }

/**
 * The picker: every campaign — those leads came from (with lead counts) AND every campaign in the
 * institute's Meta ad account, also new ones without leads yet, so access can be given the day a
 * campaign starts. Meta campaigns group by id (one row even after a rename: the latest name).
 * Newest first. `meta` says whether the ad account list could be read (the rest works without it).
 */
export async function campaignOptions(tenantId: string, q?: string, fresh = false): Promise<{ rows: CampaignOption[]; meta: { ok: boolean; message?: string; campaigns?: number } }> {
  const Lead = mongoose.model('Lead');
  const fromLeads: any[] = await runUnscoped(() => Lead.aggregate([
    { $match: { tenantId: oid(tenantId), $or: [{ 'sourceDetails.metaCampaignId': { $nin: [null, ''] } }, { 'sourceDetails.campaignName': { $nin: [null, ''] } }, { 'utmParams.campaign': { $nin: [null, ''] } }] } },
    { $project: {
      createdAt: 1,
      key: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$sourceDetails.metaCampaignId', ''] } }, 0] }, '$sourceDetails.metaCampaignId',
        { $concat: [NAME_KEY, { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$sourceDetails.campaignName', ''] } }, 0] }, '$sourceDetails.campaignName', '$utmParams.campaign'] }] }] },
      name: { $ifNull: ['$sourceDetails.campaignName', '$utmParams.campaign'] },
      platform: { $ifNull: ['$sourceDetails.platform', '$source'] },
    } },
    { $sort: { createdAt: 1 } },
    { $group: { _id: '$key', name: { $last: '$name' }, platform: { $last: '$platform' }, leads: { $sum: 1 }, lastAt: { $max: '$createdAt' } } },
    { $sort: { lastAt: -1 } },
    { $limit: 2000 },
  ]).allowDiskUse(true));
  const byKey = new Map<string, CampaignOption>();
  for (const r of fromLeads) {
    byKey.set(String(r._id), { key: String(r._id), name: r.name || String(r._id).replace(NAME_KEY, ''), platform: r.platform || '', leads: r.leads, lastAt: r.lastAt });
  }

  let meta: { ok: boolean; message?: string; campaigns?: number } = { ok: false };
  try {
    const { listAdAccountCampaigns } = await import('./metaAdSpendService');
    const list = await listAdAccountCampaigns(tenantId, fresh);
    for (const c of list) {
      const have = byKey.get(c.id);
      // Meta's own name is the current one (a renamed campaign shows its new name).
      if (have) Object.assign(have, { name: c.name, status: c.status, createdAt: c.createdAt, platform: have.platform || 'meta' });
      else byKey.set(c.id, { key: c.id, name: c.name, platform: 'meta', leads: 0, status: c.status, createdAt: c.createdAt });
    }
    meta = { ok: true, campaigns: list.length };
  } catch (e: any) {
    meta = { ok: false, message: String(e?.message || 'Could not read the Meta ad account') };
  }

  const when = (c: CampaignOption) => Math.max(c.lastAt ? new Date(c.lastAt).getTime() : 0, c.createdAt ? new Date(c.createdAt).getTime() : 0);
  const needle = String(q || '').trim().toLowerCase();
  const rows = Array.from(byKey.values())
    .filter((r) => !needle || r.name.toLowerCase().includes(needle) || r.key.toLowerCase().includes(needle))
    .sort((a, b) => when(b) - when(a));
  return { rows, meta };
}

/** How many leads a campaign setting shows, before saving. */
export async function previewCount(tenantId: string, body: any): Promise<number> {
  const pick = normalizeCampaignPick(body);
  const Lead = mongoose.model('Lead');
  return runUnscoped(() => Lead.countDocuments({ $and: [{ tenantId: oid(tenantId) }, campaignFilter(pick)] }));
}

/* ── Whose access is what ──────────────────────────────────────────────────────────────────── */

const roleCache = new Map<string, { at: number; access: ResolvedAccess | null }>();
const ROLE_TTL = 30_000;
export const forgetRoleAccess = (roleId?: string) => { if (roleId) roleCache.delete(String(roleId)); else roleCache.clear(); };

async function roleAccess(roleId: any): Promise<ResolvedAccess | null> {
  if (!roleId) return null;
  const k = String(roleId);
  const hit = roleCache.get(k);
  if (hit && Date.now() - hit.at < ROLE_TTL) return hit.access;
  const r: any = await mongoose.model('Role').findById(k).select('leadAccess').lean();
  const a = r?.leadAccess?.mode && r.leadAccess.mode !== 'default' ? { mode: r.leadAccess.mode, campaigns: r.leadAccess.campaigns || [], prefixes: r.leadAccess.prefixes || [] } : null;
  roleCache.set(k, { at: Date.now(), access: a });
  return a;
}

/**
 * A person's lead access: their own setting first, then their custom role's, else 'default'
 * (the old inference from permissions, done by middleware/leadScope.ts).
 */
export async function accessOfUser(u: { leadDataScope?: string; leadCampaigns?: CampaignPick; customRoleId?: any } | null): Promise<ResolvedAccess> {
  if (!u) return { mode: 'default' };
  const role = await roleAccess(u.customRoleId);
  if (u.leadDataScope === 'CAMPAIGNS') {
    const own = u.leadCampaigns;
    const has = !!(own?.campaigns?.length || own?.prefixes?.length);
    return { mode: 'campaigns', campaigns: has ? own!.campaigns || [] : role?.campaigns || [], prefixes: has ? own!.prefixes || [] : role?.prefixes || [] };
  }
  if (u.leadDataScope === 'ALL') return { mode: 'all' };
  if (u.leadDataScope === 'TEAM') return { mode: 'team' };
  if (u.leadDataScope === 'OWN') return { mode: 'own' };
  return role || { mode: 'default' };
}

/* ── The per-request filter ────────────────────────────────────────────────────────────────── */

interface ScopeCtx {
  tenantId: string;
  userId: string;
  filter: Record<string, any>;
  ids?: Promise<mongoose.Types.ObjectId[]>;
  phones?: Promise<string[]>;
}
const store = new AsyncLocalStorage<ScopeCtx | undefined>();

/** Runs a campaign-limited person's request with the lead filter on. */
export function runWithLeadScope<T>(ctx: { tenantId: string; userId: string; pick: CampaignPick }, fn: () => T): T {
  return store.run({ tenantId: String(ctx.tenantId), userId: String(ctx.userId), filter: campaignScopeFilter(ctx.userId, ctx.pick) }, fn);
}

/** Work the system does for everyone (assignment, workflows, hooks): never filtered by who triggered it. */
export function runUnscoped<T>(fn: () => T): T {
  // A mongoose query or aggregate runs when awaited, not when built: run it here, outside the filter.
  const call = (): T => {
    const r: any = fn();
    return r && typeof r.exec === 'function' && typeof r.then === 'function' ? r.exec() : r;
  };
  return store.getStore() ? store.exit(call) : call();
}

export const leadScopeActive = () => !!store.getStore();
export const currentLeadScope = () => store.getStore();

/** The ids of the leads this request may see (computed once per request). */
export function allowedLeadIds(ctx: ScopeCtx): Promise<mongoose.Types.ObjectId[]> {
  if (!ctx.ids) {
    ctx.ids = runUnscoped(() => mongoose.model('Lead').find({ $and: [{ tenantId: oid(ctx.tenantId) }, ctx.filter] }).distinct('_id')) as Promise<mongoose.Types.ObjectId[]>;
  }
  return ctx.ids;
}

/** Their WhatsApp numbers: the chats linked to those leads, and the leads' own numbers as WhatsApp writes them. */
export function allowedPhones(ctx: ScopeCtx): Promise<string[]> {
  if (!ctx.phones) {
    ctx.phones = (async () => {
      const ids = await allowedLeadIds(ctx);
      return runUnscoped(async () => {
        const [threads, leads] = await Promise.all([
          mongoose.model('WhatsAppThread').find({ tenantId: oid(ctx.tenantId), 'links.leadId': { $in: ids } }).distinct('phone') as Promise<string[]>,
          mongoose.model('Lead').find({ _id: { $in: ids } }).select('phone').lean() as Promise<any[]>,
        ]);
        const out = new Set<string>(threads.map(String));
        for (const l of leads) {
          const d = String(l.phone || '').replace(/\D/g, '');
          if (!d) continue;
          out.add(d);
          if (d.length === 10) out.add(`91${d}`);
        }
        return Array.from(out);
      });
    })();
  }
  return ctx.phones;
}

const QUERY_OPS = ['find', 'findOne', 'countDocuments', 'distinct', 'findOneAndUpdate', 'findOneAndDelete', 'findOneAndReplace',
  'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'replaceOne'] as const;

/**
 * Filters a collection for campaign-limited requests.
 *   { lead: true }            the Lead collection itself
 *   { path: 'leadId' }        a collection that points at a lead
 *   { phonePath: 'phone' }    a WhatsApp collection keyed by phone number
 *   { mine: 'createdBy' }     only what the person made themselves (e.g. WhatsApp broadcasts)
 *   { none: true }            shows such a person nothing (e.g. bulk reassign runs, which list many leads)
 */
export function leadScopePlugin(schema: mongoose.Schema, opts: { lead?: boolean; path?: string; phonePath?: string; mine?: string; none?: boolean }) {
  const cond = async (ctx: ScopeCtx): Promise<Record<string, any>> => {
    if (opts.none) return { _id: { $in: [] } };
    if (opts.mine) return { [opts.mine]: oid(ctx.userId) };
    if (opts.lead) return ctx.filter;
    if (opts.path) return { [opts.path]: { $in: await allowedLeadIds(ctx) } };
    if (opts.phonePath) return { [opts.phonePath]: { $in: await allowedPhones(ctx) } };
    return {};
  };
  schema.pre(QUERY_OPS as any, { document: false, query: true } as any, async function (this: any) {
    const ctx = store.getStore();
    if (!ctx) return;
    this.and([await cond(ctx)]);
  });
  schema.pre('aggregate', async function (this: any) {
    const ctx = store.getStore();
    if (!ctx) return;
    this.pipeline().unshift({ $match: await cond(ctx) });
  });
}
