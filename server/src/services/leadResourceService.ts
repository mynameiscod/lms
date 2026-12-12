/**
 * One-click "Send" on a lead (2026-12-08): course brochures, PDFs such as the placement showcase,
 * the office location and the social links, over WhatsApp.
 *
 * What a counsellor can send:
 *   - brochure:<courseKey>  each active course's brochure (Website Content → Courses)
 *   - <item key>            the institute's own list (Leads → Send Resources): PDFs, links, location
 *
 * How it goes (Meta's rules decide):
 *   - The lead wrote to us in the last 24 hours → free messages: each PDF as a file, the links as
 *     one text message.
 *   - Otherwise → approved templates: LEAD_RESOURCE_PDF (a PDF header; one message per PDF) and
 *     LEAD_RESOURCE_LINKS (the links on one line).
 *   - Whatever WhatsApp could not send comes back with a ready message, so the counsellor can send
 *     it from their own WhatsApp (wa.me) instead.
 * Every send is noted on the lead's timeline.
 */
import mongoose from 'mongoose';
import Lead from '../models/Lead';
import WhatsAppTemplate from '../models/WhatsAppTemplate';
import WhatsAppThread from '../models/WhatsAppThread';
import { WebsiteBrochure } from '../models/WebsiteBrochure';
import { WebsiteCourse } from '../models/WebsiteBatch';
import { LeadResourceSettings, IResourceItem } from '../models/LeadResourceSettings';
import * as settings from './settingsService';
import { getPurpose } from '../config/whatsappTemplatePurposes';
import { getWhatsAppCredentialCandidates, waPost, normalizeTo } from './assessmentOtpService';
import { sendTemplateTo } from './whatsAppTemplateService';
import { recordSend, explainWaError } from './whatsAppDeliveryService';
import { recordOutbound } from './whatsAppChatStore';
import { windowOf } from './whatsAppChatService';
import { saveBrochure } from './websiteBrochureService';

export const PDF_PURPOSE = 'LEAD_RESOURCE_PDF';
export const LINKS_PURPOSE = 'LEAD_RESOURCE_LINKS';

export class ResourceError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));

/** The list a new institute starts with: the slots, no links (each institute fills in its own). */
export const DEFAULT_ITEMS: IResourceItem[] = [
  { key: 'placement', kind: 'pdf', label: 'Placements', url: '', icon: 'bi-trophy', enabled: true },
  { key: 'location', kind: 'location', label: 'Location', url: '', address: '', icon: 'bi-geo-alt', enabled: true },
  // Demo class slots (2026-12-12): each a time and its Meet / Zoom link. Add, change or delete them on Send Resources.
  { key: 'demo', kind: 'demo', label: 'Demo class', url: '', time: '15:00', icon: 'bi-camera-video', enabled: true },
  { key: 'demo_2', kind: 'demo', label: 'Demo class', url: '', time: '18:30', icon: 'bi-camera-video', enabled: true },
  { key: 'instagram', kind: 'link', label: 'Instagram', url: '', icon: 'bi-instagram', enabled: true },
  { key: 'youtube', kind: 'link', label: 'YouTube', url: '', icon: 'bi-youtube', enabled: true },
  { key: 'linkedin', kind: 'link', label: 'LinkedIn', url: '', icon: 'bi-linkedin', enabled: true },
  { key: 'website', kind: 'link', label: 'Website', url: '', icon: 'bi-globe', enabled: false },
];

export interface Resource {
  key: string;
  kind: 'pdf' | 'link' | 'location' | 'brochure' | 'demo';
  label: string;
  url: string;
  fileName?: string;
  address?: string;
  /** demo only: "15:00" */
  time?: string;
  icon: string;
  /** brochure only */
  course?: string;
}

const firstName = (name: string) => String(name || '').trim().split(/\s+/)[0] || 'there';
const httpsOk = (u: string) => /^https:\/\//i.test(String(u || ''));
/** A PDF link WhatsApp can fetch: https (a local http link is let through on a developer's machine). */
const pdfLinkOk = (u: string) => httpsOk(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(String(u || ''));
const norm = (s: any) => ` ${String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

// ── Demo class slots ─────────────────────────────────────────────────────────

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
/** "15:00" → "3:00 PM"; anything else → ''. */
export function fmtTime(t?: string) {
  const m = TIME_RE.exec(String(t || ''));
  if (!m) return '';
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}
/** The clock face nearest the time: 15:00 → 🕒, 18:30 → 🕡. */
export function clockFor(t?: string) {
  const m = TIME_RE.exec(String(t || ''));
  if (!m) return '🎥';
  let h = Number(m[1]) % 12; const min = Number(m[2]);
  let half = min >= 15 && min < 45;
  if (min >= 45) { h = (h + 1) % 12; half = false; }
  const hour = h || 12; // 1…12
  return String.fromCodePoint((half ? 0x1F55C : 0x1F550) + hour - 1);
}
/** A slot's name as counsellors and the timeline see it: "Demo class 3:00 PM". */
const demoLabel = (i: { label: string; time?: string }) => [i.label, fmtTime(i.time)].filter(Boolean).join(' ');
const byTime = (a: Resource, b: Resource) => String(a.time || '99').localeCompare(String(b.time || '99'));

/** Lists saved before demo slots existed held the demo as a plain link: read it as a slot. */
function upgrade(items: IResourceItem[]): IResourceItem[] {
  return items.map((i) => (i.key === 'demo' && i.kind === 'link' ? { ...i, kind: 'demo' as const, time: i.time || '' } : i));
}

/** The saved settings, or the starting list. */
export async function getSettings(tenantId: string) {
  const doc: any = await LeadResourceSettings.findOne({ tenantId: oid(tenantId) }).lean();
  return { items: upgrade((doc?.items?.length ? doc.items : DEFAULT_ITEMS) as IResourceItem[]), brochures: doc ? doc.brochures !== false : true, saved: !!doc };
}

/** Course brochures from Website Content → Courses (active courses with a brochure). */
export async function courseBrochures(tenantId: string): Promise<Resource[]> {
  const rows: any[] = await WebsiteCourse.find({ tenantId: String(tenantId), active: { $ne: false } }).select('key name site.title site.brochureUrl').sort({ order: 1, name: 1 }).lean();
  return rows.filter((c) => c.site?.brochureUrl).map((c) => ({
    key: `brochure:${c.key}`, kind: 'brochure' as const, label: `${c.name} brochure`, course: c.name, url: c.site.brochureUrl,
    fileName: `${String(c.name).replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')}-Brochure.pdf`, icon: 'bi-file-earmark-pdf',
  }));
}

/** Everything a counsellor can send right now (switched on and filled in). */
export async function availableResources(tenantId: string): Promise<{ brochures: Resource[]; items: Resource[] }> {
  const s = await getSettings(tenantId);
  const items: Resource[] = s.items
    .filter((i) => i.enabled && (i.url || (i.kind === 'location' && i.address)))
    .map((i) => ({
      key: i.key, kind: i.kind, label: i.kind === 'demo' ? demoLabel(i) : i.label, url: i.url, fileName: i.fileName, address: i.address,
      ...(i.kind === 'demo' ? { time: i.time || '' } : {}),
      icon: i.icon || (i.kind === 'pdf' ? 'bi-file-earmark-pdf' : i.kind === 'location' ? 'bi-geo-alt' : i.kind === 'demo' ? 'bi-camera-video' : 'bi-link-45deg'),
    }));
  return { brochures: s.brochures ? await courseBrochures(tenantId) : [], items };
}

/** The brochure that matches the course the lead asked about, if any. */
export function suggestedBrochure(lead: any, brochures: Resource[]): string | null {
  const wants = (lead?.courseInterest || []).map(norm).filter((x: string) => x.trim());
  if (!wants.length) return null;
  const words = (s: string) => s.trim().split(' ').filter((w) => w.length > 1 && !['with', 'and', 'ai', 'the', 'course'].includes(w));
  for (const w of wants) {
    for (const b of brochures) {
      const name = norm(b.course);
      if (name.includes(w) || w.includes(name)) return b.key;
    }
  }
  // "Java Full Stack" ↔ "Java Full Stack with AI": every meaningful word of the enquiry is in the course name.
  for (const w of wants) {
    const ws = words(w);
    const hit = ws.length && brochures.find((b) => ws.every((x) => norm(b.course).includes(` ${x} `)));
    if (hit) return hit.key;
  }
  return null;
}

function templateFor(tenantId: string, purposeKey: string) {
  const p = getPurpose(purposeKey)!;
  const name = settings.getStr(p.settingsKey, '', tenantId);
  if (!name) return Promise.resolve(null);
  const language = settings.getStr(`${p.settingsKey}_LANG`, 'en', tenantId) || 'en';
  return WhatsAppTemplate.findOne({ tenantId, name, language, status: 'APPROVED' }).lean() as Promise<any>;
}

/** What WhatsApp can do for this institute and lead: connected? templates? reply window open? */
export async function channelFor(tenantId: string, phone: string) {
  const to = normalizeTo(String(phone || ''));
  const [creds, thread, pdfT, linksT] = await Promise.all([
    getWhatsAppCredentialCandidates(tenantId),
    to.length >= 12 ? WhatsAppThread.findOne({ tenantId: oid(tenantId), phone: to }).select('lastInboundAt').lean() : null,
    templateFor(tenantId, PDF_PURPOSE), templateFor(tenantId, LINKS_PURPOSE),
  ]);
  const win = windowOf((thread as any)?.lastInboundAt);
  return { to, connected: creds.length > 0, creds, windowOpen: win.open, windowClosesAt: win.closesAt, pdfTemplate: pdfT, linksTemplate: linksT };
}

/** "Instagram: https://… · Location: 102, SM Reddy Complex… https://maps…" — one line, as a template variable must be. */
export function linksLine(list: Resource[]) {
  const demos = list.filter((r) => r.kind === 'demo').sort(byTime);
  const rest = list.filter((r) => r.kind !== 'demo');
  const parts = rest.map((r) => (r.kind === 'location' ? `${r.label}: ${[r.address, r.url].filter(Boolean).join(' ')}` : `${r.label}: ${r.url}`));
  if (demos.length) parts.unshift(`Free live demo class – ${demos.map((r) => `${fmtTime(r.time) || r.label} : ${r.url}`).join(' · ')}`);
  return parts.join(' · ');
}

/** The message for the counsellor's own WhatsApp, when ours could not send something. */
export function shareText(leadName: string, list: Resource[], institute = 'CodeBegun') {
  const demos = list.filter((r) => r.kind === 'demo').sort(byTime);
  const lines = list.filter((r) => r.kind !== 'demo').map((r) => {
    if (r.kind === 'location') return `📍 ${r.label}: ${[r.address, r.url].filter(Boolean).join('\n')}`;
    if (r.kind === 'pdf' || r.kind === 'brochure') return `📄 ${r.label}: ${r.url}`;
    return `🔗 ${r.label}: ${r.url}`;
  });
  // Demo slots (owner's wording, 2026-12-12): "Hi Vamshi, join our free live demo class:\n🕒 3:00 PM : https://meet…"
  if (demos.length) {
    const head = `Hi ${firstName(leadName)}, join our free live demo class:\n${demos.map((r) => `${clockFor(r.time)} ${fmtTime(r.time) || r.label} : ${r.url}`).join('\n')}`;
    return lines.length ? `${head}\n\nMore details from ${institute}:\n${lines.join('\n')}` : head;
  }
  return `Hi ${firstName(leadName)}, here are the details from ${institute}:\n\n${lines.join('\n')}`;
}

export interface SendOutcome { key: string; label: string; ok: boolean; via?: 'whatsapp' | 'template' | 'duplicate'; error?: string }

/**
 * A tap that lands two or three times (double click, slow network, two tabs) must not send the
 * lead the same PDF three times (owner report 2026-12-08). The same item to the same lead within
 * a minute is skipped and reported as already sent — unless the counsellor chose "Send again".
 * Kept in memory: one live API process serves at a time (blue/green), and a restart only forgets a minute.
 */
const REPEAT_MS = 60_000;
const recent = new Map<string, number>();
function claimFresh(leadId: string, list: Resource[], again: boolean): { fresh: Resource[]; dupes: Resource[] } {
  const now = Date.now();
  if (recent.size > 5000) for (const [k, t] of recent) if (t < now - REPEAT_MS) recent.delete(k);
  const dupes = again ? [] : list.filter((r) => (recent.get(`${leadId}:${r.key}`) || 0) > now - REPEAT_MS);
  const fresh = list.filter((r) => !dupes.includes(r));
  for (const r of fresh) recent.set(`${leadId}:${r.key}`, now); // claimed before sending, so a second request in flight sees it
  return { fresh, dupes };
}
/** Tests: start each case with no memory of earlier sends. */
export function forgetRecentSends() { recent.clear(); }

/**
 * Send the chosen resources to one lead. Never throws for a single failed item: each comes back
 * with its own result, and whatever failed is in `fallbackText` for the counsellor's own WhatsApp.
 */
export async function sendResources(tenantId: string, userId: string, leadId: string, keys: string[], opts: { again?: boolean } = {}) {
  if (!mongoose.isValidObjectId(leadId)) throw new ResourceError('Lead not found', 404);
  const lead: any = await Lead.findOne({ _id: oid(leadId), tenantId: oid(tenantId) }).select('name phone courseInterest').lean();
  if (!lead) throw new ResourceError('Lead not found', 404);
  const wanted = [...new Set((Array.isArray(keys) ? keys : []).map(String))].slice(0, 20);
  if (!wanted.length) throw new ResourceError('Choose what to send.');
  const { brochures, items } = await availableResources(tenantId);
  const all = new Map([...brochures, ...items].map((r) => [r.key, r]));
  const picked = wanted.map((k) => all.get(k)).filter(Boolean) as Resource[];
  if (!picked.length) throw new ResourceError('Those resources are not set up any more. Refresh and try again.');
  const { fresh: chosen, dupes } = claimFresh(String(lead._id), picked, !!opts.again);

  const ch = await channelFor(tenantId, lead.phone);
  const results: SendOutcome[] = [];
  const failed: Resource[] = [];
  const fail = (r: Resource, error: string) => { results.push({ key: r.key, label: r.label, ok: false, error }); failed.push(r); };
  const pdfs = chosen.filter((r) => r.kind === 'pdf' || r.kind === 'brochure');
  const links = chosen.filter((r) => r.kind === 'link' || r.kind === 'location' || r.kind === 'demo');

  if (!ch.connected || ch.to.length < 12) {
    for (const r of chosen) fail(r, !ch.connected ? 'WhatsApp is not connected for this institute.' : 'The lead\'s phone number cannot be used on WhatsApp.');
  } else if (ch.windowOpen) {
    // Free messages inside the 24-hour window: each PDF as a file, then the links together.
    for (const r of pdfs) {
      if (!httpsOk(r.url)) { fail(r, 'The PDF link is not a public https link.'); continue; }
      const res = await postEach(ch.creds, { messaging_product: 'whatsapp', to: ch.to, type: 'document', document: { link: r.url, filename: r.fileName || `${r.label}.pdf`, caption: r.label } });
      await recordSend({ tenantId, to: ch.to, templateName: '(lead resource)', source: 'test', sentBy: userId, result: res });
      await recordOutbound(tenantId, ch.to, { kind: 'document', body: r.label, wamid: res.messageId, ok: res.ok, error: res.error, sentBy: userId, source: 'chat', media: { mime: 'application/pdf', fileName: r.fileName || `${r.label}.pdf` } } as any);
      if (res.ok) results.push({ key: r.key, label: r.label, ok: true, via: 'whatsapp' }); else fail(r, explainWaError(res.errorCode, res.error));
    }
    if (links.length) {
      const body = shareText(lead.name, links);
      const res = await postEach(ch.creds, { messaging_product: 'whatsapp', to: ch.to, type: 'text', text: { body, preview_url: true } });
      await recordSend({ tenantId, to: ch.to, templateName: '(lead resource)', source: 'test', sentBy: userId, result: res });
      await recordOutbound(tenantId, ch.to, { body, wamid: res.messageId, ok: res.ok, error: res.error, sentBy: userId, source: 'chat' } as any);
      for (const r of links) { if (res.ok) results.push({ key: r.key, label: r.label, ok: true, via: 'whatsapp' }); else fail(r, explainWaError(res.errorCode, res.error)); }
    }
  } else {
    // Outside the window: approved templates only.
    for (const r of pdfs) {
      if (!ch.pdfTemplate) { fail(r, 'No approved template for PDFs yet (WhatsApp Templates → Where used → "CRM — send a PDF to a lead").'); continue; }
      if (!httpsOk(r.url)) { fail(r, 'The PDF link is not a public https link.'); continue; }
      const res = await sendTemplateTo(tenantId, ch.pdfTemplate, ch.to, { body: [firstName(lead.name), r.label], headerDocumentUrl: r.url, headerFileName: r.fileName || `${r.label}.pdf`, log: { source: 'system', sentBy: userId } });
      if (res.ok) results.push({ key: r.key, label: r.label, ok: true, via: 'template' }); else fail(r, explainWaError(res.errorCode, res.error));
    }
    if (links.length) {
      if (!ch.linksTemplate) for (const r of links) fail(r, 'No approved template for links yet (WhatsApp Templates → Where used → "CRM — send links to a lead").');
      else {
        const res = await sendTemplateTo(tenantId, ch.linksTemplate, ch.to, { body: [firstName(lead.name), linksLine(links)], log: { source: 'system', sentBy: userId } });
        for (const r of links) { if (res.ok) results.push({ key: r.key, label: r.label, ok: true, via: 'template' }); else fail(r, explainWaError(res.errorCode, res.error)); }
      }
    }
  }

  // A failed item may be tried again straight away.
  for (const r of failed) recent.delete(`${lead._id}:${r.key}`);
  for (const r of dupes) results.push({ key: r.key, label: r.label, ok: true, via: 'duplicate' });

  // On the timeline: what went, and what the counsellor still has to send themselves.
  const sent = results.filter((r) => r.ok && r.via !== 'duplicate');
  if (sent.length) {
    await Lead.updateOne({ _id: lead._id }, {
      $push: { activities: { type: 'whatsapp', description: `Sent on WhatsApp: ${sent.map((r) => r.label).join(', ')}`.slice(0, 600), createdBy: oid(userId), createdAt: new Date(), metadata: { resources: sent.map((r) => r.key), via: sent[0].via } } },
      $set: { lastContactedAt: new Date() },
    });
  }
  const order = new Map(wanted.map((k, i) => [k, i]));
  results.sort((a, b) => (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0));
  return {
    results, sent: sent.length, failed: failed.length, skipped: dupes.length,
    fallbackText: failed.length ? shareText(lead.name, failed) : '',
    phone: ch.to,
  };
}

async function postEach(creds: any[], payload: any) {
  let res: { ok: boolean; error?: string; errorCode?: number; messageId?: string } = { ok: false, error: 'send failed' };
  for (const c of creds) { res = await waPost(c, payload); if (res.ok) break; }
  return res;
}

/** Note on the timeline that the counsellor sent things from their own WhatsApp. */
export async function noteManualSend(tenantId: string, userId: string, leadId: string, labels: string[]) {
  if (!mongoose.isValidObjectId(leadId) || !labels.length) return;
  await Lead.updateOne({ _id: oid(leadId), tenantId: oid(tenantId) }, {
    $push: { activities: { type: 'whatsapp', description: `Sent from own WhatsApp: ${labels.join(', ')}`.slice(0, 600), createdBy: oid(userId), createdAt: new Date(), metadata: { manual: true } } },
  });
}

// ── Settings (admin) ─────────────────────────────────────────────────────────

const KEY_RE = /^[a-z][a-z0-9_]{1,39}$/;

export async function saveSettings(tenantId: string, userId: string, input: any) {
  const raw = Array.isArray(input?.items) ? input.items : [];
  if (raw.length > 30) throw new ResourceError('At most 30 resources.');
  const seen = new Set<string>();
  const items: IResourceItem[] = raw.map((i: any, n: number) => {
    const key = String(i?.key || '').trim().toLowerCase();
    if (!KEY_RE.test(key)) throw new ResourceError(`Resource ${n + 1}: the key is not valid.`);
    if (seen.has(key)) throw new ResourceError(`"${key}" is listed twice.`);
    seen.add(key);
    const kind = ['pdf', 'link', 'location', 'demo'].includes(i?.kind) ? i.kind : null;
    if (!kind) throw new ResourceError(`Resource ${n + 1}: choose PDF, link, location or demo class.`);
    const label = String(i?.label || '').trim().slice(0, 60) || (kind === 'demo' ? 'Demo class' : '');
    if (!label) throw new ResourceError(`Resource ${n + 1}: give it a name.`);
    const time = kind === 'demo' ? String(i?.time || '').trim() : '';
    if (kind === 'demo' && !TIME_RE.test(time)) throw new ResourceError(`${label}: choose the demo time.`);
    const url = String(i?.url || '').trim().slice(0, 600);
    if (url && !/^https?:\/\/\S+$/i.test(url)) throw new ResourceError(`${label}: the link must start with https://`);
    if (kind === 'pdf' && url && !pdfLinkOk(url)) throw new ResourceError(`${label}: WhatsApp needs an https link to the PDF.`);
    return {
      key, kind, label, url,
      fileName: kind === 'pdf' ? String(i?.fileName || '').trim().replace(/[^\w.\- ]+/g, '').slice(0, 120) || undefined : undefined,
      address: kind === 'location' ? String(i?.address || '').trim().replace(/\s+/g, ' ').slice(0, 300) : undefined,
      time: kind === 'demo' ? time : undefined,
      icon: /^bi-[a-z0-9-]{1,30}$/.test(String(i?.icon || '')) ? i.icon : undefined,
      enabled: i?.enabled !== false,
    };
  });
  // PDFs we stored stay as long as they are on this list (websiteBrochureService cleans up the rest).
  const ours = items.filter((i) => i.kind === 'pdf').map((i) => /\/brochures\/([^/?#]+)$/.exec(i.url)?.[1]).filter(Boolean) as string[];
  if (ours.length) await WebsiteBrochure.updateMany({ tenantId, fileName: { $in: ours } }, { $set: { usedAt: new Date(), replacedAt: null } });
  const before = await getSettings(tenantId);
  const gone = before.items.filter((i) => i.kind === 'pdf').map((i) => /\/brochures\/([^/?#]+)$/.exec(i.url)?.[1]).filter((f) => f && !ours.includes(f)) as string[];
  if (gone.length) await WebsiteBrochure.updateMany({ tenantId, fileName: { $in: gone }, courseKey: /^res_/ }, { $set: { replacedAt: new Date() } });
  await LeadResourceSettings.findOneAndUpdate(
    { tenantId: oid(tenantId) },
    { $set: { items, brochures: input?.brochures !== false, updatedBy: mongoose.isValidObjectId(userId) ? oid(userId) : undefined } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  return getSettings(tenantId);
}

/** Upload a PDF for a resource: stored like a course brochure, with a public link Meta can fetch. */
export async function uploadPdf(tenantId: string, slug: string, base: string, userId: string, key: string, file: { buffer: Buffer; originalname: string }) {
  const k = String(key || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30) || 'file';
  const row: any = await saveBrochure(tenantId, `res_${k}`, file.buffer, file.originalname, userId);
  return { url: `${base}/api/v1/public/${encodeURIComponent(slug)}/brochures/${row.fileName}`, fileName: String(file.originalname || 'document.pdf').replace(/[^\w.\- ]+/g, '').slice(0, 120), bytes: row.bytes };
}

/** Whether the templates are in place, for the settings page. */
export async function templateStatus(tenantId: string) {
  const [creds, pdfT, linksT] = await Promise.all([getWhatsAppCredentialCandidates(tenantId), templateFor(tenantId, PDF_PURPOSE), templateFor(tenantId, LINKS_PURPOSE)]);
  return { connected: creds.length > 0, pdfTemplate: pdfT?.name || null, linksTemplate: linksT?.name || null };
}

