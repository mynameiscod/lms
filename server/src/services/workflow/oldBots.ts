/**
 * The automatic WhatsApp messages that came before the Workflow Builder ("old bots"):
 *   - qualification bot  — answers every new WhatsApp chat with a welcome + questions, then
 *                          "Thanks for your message! Our team will get back to you soon".
 *   - source welcomes    — a welcome message when a lead arrives from a lead source.
 *   - stage drip         — timed messages after a lead enters a stage.
 *
 * Switching one off only flips its existing switch; nothing is deleted, and it can be
 * switched back on from the same box (or from its old settings page).
 */
import mongoose from 'mongoose';
import QualificationQuestionConfig from '../../models/QualificationQuestionConfig';
import LeadSourceConfig from '../../models/LeadSourceConfig';
import WhatsAppDripConfig, { DEFAULT_DRIP_SEQUENCES } from '../../models/WhatsAppDripConfig';

const oid = (id: string) => new mongoose.Types.ObjectId(id);

export const SOURCE_KEYS = ['metaAds', 'whatsApp', 'websiteForm', 'googleSheet', 'walkin', 'referral', 'googleAds'] as const;
export const SOURCE_LABELS: Record<string, string> = {
  metaAds: 'Meta ads', whatsApp: 'WhatsApp', websiteForm: 'Website form', googleSheet: 'Google Sheet',
  walkin: 'Walk-in', referral: 'Referral', googleAds: 'Google ads',
};

export interface OldBots {
  qualification: boolean;
  welcomeSources: string[];      // source keys that still send their own welcome
  drip: boolean;
  dripStages: string[];          // stage names the drip sends to
}

/** Is the old WhatsApp qualification bot switched on for the institute? (No config = on, with defaults.) */
export async function qualificationBotOn(tenantId: string): Promise<boolean> {
  const q: any = await QualificationQuestionConfig.findOne({ tenantId: oid(tenantId), isActive: true }).select('whatsappSettings').lean();
  return q?.whatsappSettings?.enabled !== false;
}

export async function getOldBots(tenantId: string): Promise<OldBots> {
  const [q, src, drip]: any[] = await Promise.all([
    QualificationQuestionConfig.findOne({ tenantId: oid(tenantId), isActive: true }).select('whatsappSettings').lean(),
    LeadSourceConfig.findOne({ tenantId: oid(tenantId) }).lean(),
    WhatsAppDripConfig.findOne({ tenantId: oid(tenantId) }).select('isActive sequences').lean(),
  ]);
  const welcomeSources = SOURCE_KEYS.filter((k) => !!src?.[k]?.autoActions?.sendWhatsAppWelcome);
  // No drip config at all = the built-in default sequences run (see whatsAppDripService).
  const sequences: any[] = drip ? (drip.isActive === false ? [] : (drip.sequences?.length ? drip.sequences : DEFAULT_DRIP_SEQUENCES)) : DEFAULT_DRIP_SEQUENCES;
  const live = sequences.filter((s) => s.enabled !== false && (s.messages || []).some((m: any) => m.enabled !== false));
  return {
    qualification: q?.whatsappSettings?.enabled !== false,
    welcomeSources,
    drip: live.length > 0,
    dripStages: live.map((s) => String(s.stageName)),
  };
}

export async function setOldBots(tenantId: string, patch: { qualification?: boolean; welcome?: boolean; drip?: boolean }): Promise<OldBots> {
  const tid = oid(tenantId);
  if (typeof patch.qualification === 'boolean') {
    const active = await QualificationQuestionConfig.findOne({ tenantId: tid, isActive: true }).select('_id').lean();
    if (active) await QualificationQuestionConfig.updateOne({ _id: (active as any)._id }, { $set: { 'whatsappSettings.enabled': patch.qualification } });
    else if (!patch.qualification) {
      // No active config means the bot runs on defaults; an inactive one is re-used rather than duplicated (tenantId is unique).
      await QualificationQuestionConfig.updateOne({ tenantId: tid }, { $set: { 'whatsappSettings.enabled': false, isActive: true } }, { upsert: true });
    }
  }
  if (patch.welcome === false) {
    const $set: Record<string, boolean> = {};
    for (const k of SOURCE_KEYS) $set[`${k}.autoActions.sendWhatsAppWelcome`] = false;
    await LeadSourceConfig.updateOne({ tenantId: tid }, { $set });
  }
  if (typeof patch.drip === 'boolean') {
    const has = await WhatsAppDripConfig.exists({ tenantId: tid });
    if (has) await WhatsAppDripConfig.updateOne({ tenantId: tid }, { $set: { isActive: patch.drip } });
    else if (!patch.drip) await WhatsAppDripConfig.create({ tenantId: tid, sequences: DEFAULT_DRIP_SEQUENCES, isActive: false });
  }
  return getOldBots(tenantId);
}
