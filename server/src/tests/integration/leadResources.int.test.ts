/**
 * One-click Send on a lead (2026-12-08): what can be sent, the brochure that matches the lead's
 * course, and how it goes — free messages inside the 24-hour window, approved templates outside
 * it, and a ready message for the counsellor's own WhatsApp when neither works.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(180_000);

const posts: any[] = [];
let waOk = true;
let sent = 0;
jest.mock('../../services/assessmentOtpService', () => {
  const actual = jest.requireActual('../../services/assessmentOtpService');
  return {
    ...actual,
    getWhatsAppCredentialCandidates: jest.fn(async (t: string) => (String(t) === (global as any).__noWaTenant ? [] : [{ phoneNumberId: 'pn', accessToken: 'tok' }])),
    waPost: jest.fn(async (_c: any, payload: any) => { posts.push(payload); return waOk ? { ok: true, messageId: `wamid.${++sent}` } : { ok: false, error: 'boom', errorCode: 131000 }; }),
  };
});

import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import WhatsAppTemplate from '../../models/WhatsAppTemplate';
import WhatsAppThread from '../../models/WhatsAppThread';
import { WebsiteCourse } from '../../models/WebsiteBatch';
import * as settings from '../../services/settingsService';
import * as svc from '../../services/leadResourceService';
import { checkCompatibility } from '../../services/whatsAppTemplateService';
import { getPurpose } from '../../config/whatsappTemplatePurposes';

let t: string; let other: string; let user: string; let stageId: any;
const BROCHURE = 'https://platform.codebegun.com/api/v1/public/cb/brochures/java_full_stack-a1b2c3.pdf';
const PLACEMENT = 'https://platform.codebegun.com/api/v1/public/cb/brochures/res_placement-d4e5f6.pdf';

const newLead = (name: string, phone: string, courseInterest: string[] = []) =>
  Lead.create({ tenantId: t, stageId, createdBy: user, name, phone, source: 'facebook', courseInterest, activities: [] } as any);

beforeAll(async () => {
  await startMongo();
  user = String(new mongoose.Types.ObjectId());
  t = String((await Tenant.create({ name: 'CB', slug: 'cb', domain: 'cb.test', isActive: true, adminId: user } as any))._id);
  other = String((await Tenant.create({ name: 'Other', slug: 'oth', domain: 'oth.test', isActive: true, adminId: user } as any))._id);
  (global as any).__noWaTenant = other;
  stageId = (await LeadStage.create({ tenantId: t, name: 'New', isDefault: true, order: 1 } as any))._id;
  await WebsiteCourse.create({ tenantId: t, key: 'java_full_stack', name: 'Java Full Stack with AI', active: true, site: { brochureUrl: BROCHURE } } as any);
  await WebsiteCourse.create({ tenantId: t, key: 'python_full_stack', name: 'Python Full Stack with AI', active: true, site: { brochureUrl: '' } } as any);
  await svc.saveSettings(t, user, { brochures: true, items: [
    { key: 'placement', kind: 'pdf', label: 'Placements', url: PLACEMENT, fileName: 'CodeBegun-Placements.pdf' },
    { key: 'location', kind: 'location', label: 'Location', url: 'https://maps.app.goo.gl/x', address: '102, SM Reddy Complex, Madhapur' },
    { key: 'instagram', kind: 'link', label: 'Instagram', url: 'https://www.instagram.com/codebegun/' },
    { key: 'youtube', kind: 'link', label: 'YouTube', url: '' }, // not filled in → not offered
    { key: 'linkedin', kind: 'link', label: 'LinkedIn', url: 'https://www.linkedin.com/company/x/', enabled: false },
  ] });
});
afterAll(stopMongo);
beforeEach(() => { posts.length = 0; waOk = true; svc.forgetRecentSends(); });

describe('what can be sent', () => {
  it('brochures from Website Content (only courses with one), and the filled-in, switched-on items', async () => {
    const r = await svc.availableResources(t);
    expect(r.brochures.map((b) => b.key)).toEqual(['brochure:java_full_stack']);
    expect(r.items.map((i) => i.key)).toEqual(['placement', 'location', 'instagram']);
  });
  it('a new institute starts with the empty slots, so nothing is offered until filled in', async () => {
    expect((await svc.getSettings(other)).items.map((i) => i.key)).toEqual(['placement', 'location', 'demo', 'demo_2', 'instagram', 'youtube', 'linkedin', 'website']);
    expect((await svc.availableResources(other)).items).toEqual([]);
  });
  it('the brochure for the course the lead asked about, however it was written', async () => {
    const { brochures } = await svc.availableResources(t);
    expect(svc.suggestedBrochure({ courseInterest: ['Java Full Stack'] }, brochures)).toBe('brochure:java_full_stack');
    expect(svc.suggestedBrochure({ courseInterest: ['java full stack with ai'] }, brochures)).toBe('brochure:java_full_stack');
    expect(svc.suggestedBrochure({ courseInterest: ['Data Analytics'] }, brochures)).toBeNull();
    expect(svc.suggestedBrochure({}, brochures)).toBeNull();
  });
  it('settings refuse a PDF on http and a bad link', async () => {
    await expect(svc.saveSettings(t, user, { items: [{ key: 'pdf1', kind: 'pdf', label: 'P', url: 'http://x.test/a.pdf' }] })).rejects.toThrow(/https/);
    await expect(svc.saveSettings(t, user, { items: [{ key: 'ig', kind: 'link', label: 'IG', url: 'instagram' }] })).rejects.toThrow(/https/);
  });
});

describe('sending', () => {
  it('no templates and no reply window: nothing goes, and the counsellor gets a ready message for their own WhatsApp', async () => {
    const l = await newLead('Ravi Kumar', '9876500001', ['Java Full Stack']);
    const r = await svc.sendResources(t, user, String(l._id), ['brochure:java_full_stack', 'instagram']);
    expect(r.sent).toBe(0);
    expect(r.results.every((x) => !x.ok && /No approved template/.test(x.error!))).toBe(true);
    expect(r.fallbackText).toContain('Hi Ravi');
    expect(r.fallbackText).toContain(BROCHURE);
    expect(r.fallbackText).toContain('https://www.instagram.com/codebegun/');
    expect(posts).toHaveLength(0);
  });

  it('inside the 24-hour window: each PDF as a file, the links together in one text — free messages', async () => {
    const l = await newLead('Sita', '9876500002');
    await WhatsAppThread.create({ tenantId: t, phone: '919876500002', lastInboundAt: new Date(Date.now() - 3600_000) } as any);
    const r = await svc.sendResources(t, user, String(l._id), ['placement', 'location', 'instagram']);
    expect(r.sent).toBe(3);
    expect(posts.map((p) => p.type)).toEqual(['document', 'text']);
    expect(posts[0].document).toMatchObject({ link: PLACEMENT, filename: 'CodeBegun-Placements.pdf' });
    expect(posts[1].text.body).toContain('102, SM Reddy Complex, Madhapur');
    expect(posts[1].text.body).toContain('https://www.instagram.com/codebegun/');
    const saved: any = await Lead.findById(l._id).lean();
    expect(saved.activities.at(-1).description).toBe('Sent on WhatsApp: Placements, Location, Instagram');
  });

  it('outside the window, with approved templates: one PDF template per PDF (the chosen PDF attached), one links template', async () => {
    await WhatsAppTemplate.create({ tenantId: t, name: 'lead_resource_pdf', language: 'en', category: 'UTILITY', status: 'APPROVED',
      header: { format: 'DOCUMENT', documentUrl: PLACEMENT, fileName: 'sample.pdf' }, body: 'Hi {{1}}, here is the {{2}} from CodeBegun.', bodyExamples: ['Ravi', 'brochure'] } as any);
    await WhatsAppTemplate.create({ tenantId: t, name: 'lead_resource_links', language: 'en', category: 'UTILITY', status: 'APPROVED',
      header: { format: 'NONE' }, body: 'Hi {{1}}, here are the details: {{2}}.', bodyExamples: ['Ravi', 'Instagram: https://…'] } as any);
    await settings.setMany([
      { key: 'WHATSAPP_TEMPLATE_LEAD_RESOURCE_PDF', value: 'lead_resource_pdf' }, { key: 'WHATSAPP_TEMPLATE_LEAD_RESOURCE_PDF_LANG', value: 'en' },
      { key: 'WHATSAPP_TEMPLATE_LEAD_RESOURCE_LINKS', value: 'lead_resource_links' }, { key: 'WHATSAPP_TEMPLATE_LEAD_RESOURCE_LINKS_LANG', value: 'en' },
    ], undefined, t);
    const l = await newLead('Ravi Kumar', '9876500003', ['Java Full Stack']);
    const r = await svc.sendResources(t, user, String(l._id), ['brochure:java_full_stack', 'placement', 'location', 'instagram']);
    expect(r.sent).toBe(4);
    expect(r.results.every((x) => x.via === 'template')).toBe(true);
    expect(posts.map((p) => p.template.name)).toEqual(['lead_resource_pdf', 'lead_resource_pdf', 'lead_resource_links']);
    const header = (p: any) => p.template.components.find((c: any) => c.type === 'header').parameters[0].document;
    expect(header(posts[0])).toMatchObject({ link: BROCHURE, filename: 'Java-Full-Stack-with-AI-Brochure.pdf' });
    expect(header(posts[1])).toMatchObject({ link: PLACEMENT });
    const body = (p: any) => p.template.components.find((c: any) => c.type === 'body').parameters.map((x: any) => x.text);
    expect(body(posts[0])).toEqual(['Ravi', 'Java Full Stack with AI brochure']);
    expect(body(posts[2])[1]).toBe('Location: 102, SM Reddy Complex, Madhapur https://maps.app.goo.gl/x · Instagram: https://www.instagram.com/codebegun/');
  });

  it('WhatsApp refusing: the item fails with the reason and lands in the fallback message; nothing goes on the timeline', async () => {
    waOk = false;
    const l = await newLead('Asha', '9876500004');
    const r = await svc.sendResources(t, user, String(l._id), ['instagram']);
    expect(r).toMatchObject({ sent: 0, failed: 1 });
    expect(r.fallbackText).toContain('Instagram');
    expect(((await Lead.findById(l._id).lean()) as any).activities).toHaveLength(0);
  });

  it('a tap that lands three times sends once; "Send again" sends again; a failed item can be retried at once', async () => {
    const l = await newLead('Kavya', '9876500009');
    await WhatsAppThread.create({ tenantId: t, phone: '919876500009', lastInboundAt: new Date(Date.now() - 3600_000) } as any);
    const [a, b, c] = await Promise.all([1, 2, 3].map(() => svc.sendResources(t, user, String(l._id), ['placement'])));
    expect(posts).toHaveLength(1);
    expect([a, b, c].map((r) => r.results[0].via).sort()).toEqual(['duplicate', 'duplicate', 'whatsapp']);
    expect([a, b, c].map((r) => r.sent).sort()).toEqual([0, 0, 1]);
    const timeline = ((await Lead.findById(l._id).lean()) as any).activities.filter((x: any) => /Sent on WhatsApp/.test(x.description));
    expect(timeline).toHaveLength(1);
    // Mixed: the repeat is skipped, the new item goes.
    const mixed = await svc.sendResources(t, user, String(l._id), ['placement', 'instagram']);
    expect(mixed.results.map((x) => [x.key, x.via])).toEqual([['placement', 'duplicate'], ['instagram', 'whatsapp']]);
    expect(posts).toHaveLength(2);
    // The counsellor's deliberate "Send again".
    const again = await svc.sendResources(t, user, String(l._id), ['placement'], { again: true });
    expect(again.sent).toBe(1);
    expect(posts).toHaveLength(3);
    // A failure is not remembered as sent.
    waOk = false;
    expect((await svc.sendResources(t, user, String(l._id), ['location'])).failed).toBe(1);
    waOk = true;
    expect((await svc.sendResources(t, user, String(l._id), ['location'])).sent).toBe(1);
  });

  it('refuses an unknown resource, and a lead of another institute', async () => {
    const l = await newLead('X', '9876500005');
    await expect(svc.sendResources(t, user, String(l._id), ['youtube'])).rejects.toThrow(/not set up/);
    await expect(svc.sendResources(other, user, String(l._id), ['instagram'])).rejects.toThrow(/Lead not found/);
  });
});

it('the PDF use only accepts a template with a PDF header', () => {
  const p = getPurpose('LEAD_RESOURCE_PDF')!;
  expect(checkCompatibility({ status: 'APPROVED', category: 'UTILITY', header: { format: 'NONE' }, body: 'Hi {{1}} {{2}}', buttons: [] }, p).errors.join(' ')).toMatch(/DOCUMENT/);
  expect(checkCompatibility({ status: 'APPROVED', category: 'UTILITY', header: { format: 'DOCUMENT', documentUrl: PLACEMENT }, body: 'Hi {{1}} {{2}}', buttons: [] }, p).ok).toBe(true);
});

describe('demo class slots (2026-12-12)', () => {
  let d: string;
  const MEET = 'https://meet.google.com/tjd-tgbd-fgt';
  beforeAll(async () => {
    d = String((await Tenant.create({ name: 'Demo', slug: 'dmo', domain: 'dmo.test', isActive: true, adminId: user } as any))._id);
    await LeadStage.create({ tenantId: d, name: 'New', isDefault: true, order: 1 } as any);
  });

  it('a new institute starts with a 3:00 PM and a 6:30 PM slot', async () => {
    const demos = (await svc.getSettings(d)).items.filter((i) => i.kind === 'demo');
    expect(demos.map((i) => i.time)).toEqual(['15:00', '18:30']);
  });

  it('a slot needs a time; the time is kept and shown in the name', async () => {
    await expect(svc.saveSettings(d, user, { items: [{ key: 'demo', kind: 'demo', label: 'Demo class', url: MEET }] })).rejects.toThrow(/demo time/);
    await expect(svc.saveSettings(d, user, { items: [{ key: 'demo', kind: 'demo', label: 'Demo class', url: MEET, time: '25:00' }] })).rejects.toThrow(/demo time/);
    await svc.saveSettings(d, user, { items: [
      { key: 'demo_2', kind: 'demo', label: '', url: MEET, time: '18:30' },
      { key: 'demo', kind: 'demo', label: 'Demo class', url: MEET, time: '15:00' },
      { key: 'demo_3', kind: 'demo', label: 'Demo class', url: MEET, time: '11:00', enabled: false },
    ] });
    const r = await svc.availableResources(d);
    expect(r.items.map((i) => [i.key, i.label, i.time])).toEqual([['demo_2', 'Demo class 6:30 PM', '18:30'], ['demo', 'Demo class 3:00 PM', '15:00']]);
  });

  it('the message is the owner wording: one line per slot, earliest first, no days', async () => {
    const { items } = await svc.availableResources(d);
    expect(svc.shareText('Vamshi Krishna', items)).toBe(`Hi Vamshi, join our free live demo class:
🕒 3:00 PM : ${MEET}
🕡 6:30 PM : ${MEET}`);
    expect(svc.linksLine(items)).toBe(`Free live demo class – 3:00 PM : ${MEET} · 6:30 PM : ${MEET}`);
    const ig = { key: 'instagram', kind: 'link' as const, label: 'Instagram', url: 'https://www.instagram.com/codebegun/', icon: 'bi-instagram' };
    expect(svc.shareText('Vamshi', [ig, items[1]])).toBe(`Hi Vamshi, join our free live demo class:
🕒 3:00 PM : ${MEET}

More details from CodeBegun:
🔗 Instagram: https://www.instagram.com/codebegun/`);
  });

  it('inside the 24-hour window the slots go as one text, and the timeline names the times', async () => {
    const l = await Lead.create({ tenantId: d, stageId: (await LeadStage.findOne({ tenantId: d }))!._id, createdBy: user, name: 'Vamshi', phone: '9876500077', source: 'facebook', activities: [] } as any);
    await WhatsAppThread.create({ tenantId: d, phone: '919876500077', lastInboundAt: new Date(Date.now() - 3600_000) } as any);
    const r = await svc.sendResources(d, user, String(l._id), ['demo', 'demo_2']);
    expect(r.sent).toBe(2);
    expect(posts).toHaveLength(1);
    expect(posts[0].text.body).toBe(`Hi Vamshi, join our free live demo class:
🕒 3:00 PM : ${MEET}
🕡 6:30 PM : ${MEET}`);
    const saved: any = await Lead.findById(l._id).lean();
    expect(saved.activities.at(-1).description).toBe('Sent on WhatsApp: Demo class 3:00 PM, Demo class 6:30 PM');
  });

  it('a list saved before slots existed: the demo link is read as a slot', async () => {
    const { LeadResourceSettings } = await import('../../models/LeadResourceSettings');
    await LeadResourceSettings.collection.updateOne({ tenantId: new mongoose.Types.ObjectId(d) }, { $set: { items: [{ key: 'demo', kind: 'link', label: 'Demo class', url: MEET, enabled: true }] } });
    const s = await svc.getSettings(d);
    expect(s.items[0]).toMatchObject({ key: 'demo', kind: 'demo', time: '' });
    expect(svc.shareText('Ravi', (await svc.availableResources(d)).items)).toBe(`Hi Ravi, join our free live demo class:
🎥 Demo class : ${MEET}`);
  });

  it('clock faces', () => {
    expect(['09:00', '11:00', '12:00', '00:30', '18:30', '15:50'].map(svc.clockFor)).toEqual(['🕘', '🕚', '🕛', '🕧', '🕡', '🕓']);
  });
});
