/**
 * WhatsApp template drafts (2026-12-19): "Save as draft" keeps a template in the LMS only; a submit
 * that our checks or Meta refuse is kept as a draft with the reason (nothing typed is lost); a draft
 * can be submitted later, deleted without touching Meta, and is never sendable or assignable.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';
import WhatsAppTemplate from '../../models/WhatsAppTemplate';
import LeadSourceConfig from '../../models/LeadSourceConfig';
import * as svc from '../../services/whatsAppTemplateService';
import { WA_TEMPLATE_PURPOSES } from '../../config/whatsappTemplatePurposes';

jest.mock('../../services/assessmentOtpService', () => ({
  ...jest.requireActual('../../services/assessmentOtpService'),
  getWhatsAppCredentialCandidates: async () => [{ accessToken: 'test-token' }],
}));

const tenantId = new mongoose.Types.ObjectId().toString();
const userId = new mongoose.Types.ObjectId().toString();
const good = { name: 'class_reminder', language: 'en', category: 'UTILITY', body: 'Hi {{1}}, your class starts today.', bodyExamples: ['Asha'] } as any;

let metaAnswer: { status: number; body: any } = { status: 200, body: { id: 'meta-1', status: 'PENDING', category: 'UTILITY' } };
const calls: { method: string; url: string }[] = [];
const realFetch = global.fetch;

beforeAll(async () => {
  await startMongo();
  (global as any).fetch = jest.fn(async (url: string, init: any) => {
    calls.push({ method: init?.method || 'GET', url: String(url) });
    return { ok: metaAnswer.status < 400, status: metaAnswer.status, text: async () => JSON.stringify(metaAnswer.body) } as any;
  });
});
afterAll(async () => { (global as any).fetch = realFetch; await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  calls.length = 0;
  metaAnswer = { status: 200, body: { id: 'meta-1', status: 'PENDING', category: 'UTILITY' } };
  await LeadSourceConfig.create({ tenantId: new mongoose.Types.ObjectId(tenantId), whatsApp: { config: { businessAccountId: 'waba-1' } } } as any);
});

describe('WhatsApp template drafts', () => {
  it('Save as draft keeps it here only: nothing goes to Meta, and half-done content is fine', async () => {
    const d: any = await svc.saveDraft(tenantId, userId, { name: 'half_done', language: 'en', category: 'UTILITY', body: '' } as any);
    expect(d.status).toBe('DRAFT');
    expect(d.metaId).toBeUndefined();
    expect(calls).toHaveLength(0);
    // Saving again updates the same draft (and may rename it).
    const again: any = await svc.saveDraft(tenantId, userId, { ...good, name: 'half_done_v2' }, String(d._id));
    expect(String(again._id)).toBe(String(d._id));
    expect(again.name).toBe('half_done_v2');
    expect(await WhatsAppTemplate.countDocuments({ tenantId })).toBe(1);
  });

  it('a draft needs a proper name, and the name must not clash with another template', async () => {
    await expect(svc.saveDraft(tenantId, userId, { ...good, name: 'Bad Name' })).rejects.toThrow(/lowercase/);
    await svc.createTemplate(tenantId, userId, good);
    await expect(svc.saveDraft(tenantId, userId, good)).rejects.toThrow(/already exists/);
  });

  it('a submit our checks refuse is kept as a draft with the reason', async () => {
    const bad = { ...good, name: 'starts_with_var', body: '{{1}} is your class' };
    const err: any = await svc.createTemplate(tenantId, userId, bad).catch((e) => e);
    expect(err.code).toBe('SAVED_AS_DRAFT');
    expect(err.message).toMatch(/Saved as a draft/);
    expect(err.draft.status).toBe('DRAFT');
    expect(err.draft.draftError).toMatch(/starts or ends with a variable/);
    expect(err.draft.body).toBe('{{1}} is your class');
    expect(calls).toHaveLength(0);
  });

  it('a submit Meta refuses is kept as a draft with Meta\'s reason', async () => {
    metaAnswer = { status: 400, body: { error: { message: 'Template name is already in use', code: 100 } } };
    const err: any = await svc.createTemplate(tenantId, userId, good).catch((e) => e);
    expect(err.code).toBe('SAVED_AS_DRAFT');
    const kept: any = await WhatsAppTemplate.findOne({ tenantId, name: 'class_reminder' }).lean();
    expect(kept.status).toBe('DRAFT');
    expect(kept.draftError).toMatch(/already in use/);
  });

  it('submitting a draft sends it to Meta and the draft becomes that template (no duplicate)', async () => {
    const d: any = await svc.saveDraft(tenantId, userId, good);
    const sent: any = await svc.createTemplate(tenantId, userId, await svc.getDraft(tenantId, String(d._id)), String(d._id));
    expect(sent.status).toBe('PENDING');
    expect(sent.metaId).toBe('meta-1');
    expect(sent.draftError).toBeUndefined();
    expect(String(sent._id)).toBe(String(d._id));
    expect(await WhatsAppTemplate.countDocuments({ tenantId })).toBe(1);
    expect(calls.filter((c) => c.method === 'POST' && /message_templates/.test(c.url))).toHaveLength(1);
  });

  it('a draft submitted under a new name does not leave the old draft behind', async () => {
    const d: any = await svc.saveDraft(tenantId, userId, { ...good, name: 'old_name' });
    await svc.updateTemplate(tenantId, String(d._id), { ...good, name: 'new_name' }, userId);
    const all = await WhatsAppTemplate.find({ tenantId }).lean();
    expect(all.map((t: any) => t.name)).toEqual(['new_name']);
  });

  it('deleting a draft never calls Meta', async () => {
    const d: any = await svc.saveDraft(tenantId, userId, good);
    await svc.deleteTemplate(tenantId, String(d._id));
    expect(await WhatsAppTemplate.countDocuments({ tenantId })).toBe(0);
    expect(calls).toHaveLength(0);
  });

  it('a draft cannot be submitted twice, and is not offered as sendable', async () => {
    const d: any = await svc.saveDraft(tenantId, userId, good);
    await svc.createTemplate(tenantId, userId, good, String(d._id));
    await expect(svc.getDraft(tenantId, String(d._id))).rejects.toThrow(/already on Meta/);
    const d2: any = await svc.saveDraft(tenantId, userId, { ...good, name: 'not_ready' });
    await expect(svc.sendTest(tenantId, String(d2._id), '919876543210', ['Asha'])).rejects.toThrow(/DRAFT/);
    await expect(svc.assignPurpose(tenantId, userId, WA_TEMPLATE_PURPOSES[0].key, String(d2._id))).rejects.toThrow(/DRAFT/);
  });
});
