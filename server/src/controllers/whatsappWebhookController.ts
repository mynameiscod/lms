import { Request, Response } from 'express';
import Lead from '../models/Lead';
import LeadStage from '../models/LeadStage';
import User from '../models/User';
import mongoose from 'mongoose';
import { getDecryptedTokens } from './leadSourceConfigController';
import LeadSourceConfig from '../models/LeadSourceConfig';
import { scoreAndAssignLead } from '../services/leadScoringService';
import { prioritySettings } from '../services/leadPriority/applyPriority';
import WhatsAppConversationState, { ConversationStep } from '../models/WhatsAppConversationState';
import QualificationQuestionConfig, { IQualificationQuestion } from '../models/QualificationQuestionConfig';
import { applyStatusWebhook } from '../services/whatsAppTemplateService';
import { applyDeliveryStatuses } from '../services/whatsAppDeliveryService';
import { recordInbound, recordOutbound, applyChatStatuses, isBotPaused } from '../services/whatsAppChatStore';
import { getWhatsAppCredentialCandidates } from '../services/assessmentOtpService';
import { verifyMetaSignature } from '../services/whatsAppWebhookSignature';
import { reviveIfArchived } from '../services/leadArchiveService';
import { recordReEnquiry } from '../services/leadReEnquiryService';
import { extractReferral, applyReferralToLead, lookupAd, adFields, referralActivity, AdReferral } from '../services/whatsAppAdReferralService';
import { linkLeadToCampaign } from './adCampaignController';
import { onInbound, attachLeadToRuns, hasLiveRun, workflowWelcomesNewLeads } from '../services/workflow/engine';
import { quietReason } from '../services/whatsAppReplyContext';
import WhatsAppChatMessage from '../models/WhatsAppChatMessage';
import { queueInbound, drainInbound, QueuedInbound } from '../services/workflow/inboundQueue';
import { controlFor, chatClosed } from '../services/workflow/control';
import { isHrChat } from '../services/workflow/admissionBot';

// ===================== TYPES =====================

interface WhatsAppMessage {
  from: string; // Phone number
  timestamp: string;
  id?: string;
  type: string;
  text?: { body: string };
  referral?: Record<string, unknown>; // present on the first message of a Click-to-WhatsApp ad chat
  interactive?: { button_reply?: { id: string; title: string }; list_reply?: { id: string; title: string } };
}

interface WhatsAppWebhookPayload {
  object: string;
  entry: Array<{
    id: string;
    changes: Array<{
      value: {
        messaging_product: string;
        metadata: { display_phone_number: string; phone_number_id: string };
        contacts?: Array<{ profile: { name: string }; wa_id: string }>;
        messages?: WhatsAppMessage[];
        statuses?: Array<{ id: string; status: string; timestamp: string; recipient_id: string; errors?: Array<{ code?: number; title?: string; message?: string; error_data?: { details?: string } }> }>;
      };
      field: string;
    }>;
  }>;
}

interface DynConversationState {
  phone: string;
  tenantId: string;
  conversationStep: ConversationStep;
  currentQuestionIndex: number;
  answers: Map<string, string>;
  scoreSoFar: number;
  name?: string;
  lastMessageAt: Date;
}

// ===================== PERSISTENT STATE HELPERS =====================

async function getConversationState(phone: string, tenantId: string): Promise<DynConversationState | null> {
  const doc = await WhatsAppConversationState.findOne({ phone, tenantId }).lean() as any;
  if (!doc) return null;
  return {
    phone: doc.phone,
    tenantId: doc.tenantId,
    conversationStep: doc.conversationStep as ConversationStep,
    currentQuestionIndex: doc.currentQuestionIndex ?? 0,
    answers: new Map(Object.entries(doc.answers ?? {})),
    scoreSoFar: doc.scoreSoFar ?? 0,
    name: doc.name,
    lastMessageAt: doc.lastMessageAt,
  };
}

async function setConversationState(state: DynConversationState): Promise<void> {
  await WhatsAppConversationState.findOneAndUpdate(
    { phone: state.phone, tenantId: state.tenantId },
    {
      $set: {
        conversationStep: state.conversationStep,
        currentQuestionIndex: state.currentQuestionIndex,
        answers: Object.fromEntries(state.answers),
        scoreSoFar: state.scoreSoFar,
        name: state.name,
        lastMessageAt: new Date(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    },
    { upsert: true, new: true }
  );
}

async function deleteConversationState(phone: string, tenantId: string): Promise<void> {
  await WhatsAppConversationState.deleteOne({ phone, tenantId });
}

// ===================== LOAD CONFIGURED QUESTIONS FROM DB =====================

const DEFAULT_QUESTIONS: IQualificationQuestion[] = [
  { id: 'q_name', question: "📝 What's your full name?", category: 'personal', answerType: 'text', order: 1, required: true, enabled: true, fieldToUpdate: 'name', scoreImpact: [], skipKeywords: [] },
  { id: 'q_graduation', question: "🎓 What's your year of graduation (or expected year)?", category: 'education', answerType: 'text', order: 2, required: false, enabled: true, fieldToUpdate: 'customFields.yearOfGraduation', scoreImpact: [], skipKeywords: [] },
  { id: 'q_course', question: "📚 Which course are you interested in?\n\n1️⃣ Full Stack Development\n2️⃣ Data Science\n3️⃣ Cloud & DevOps\n4️⃣ Mobile App Development\n5️⃣ Other\n\nReply with a number or course name.", category: 'career', answerType: 'select', options: ['Full Stack Development', 'Data Science', 'Cloud & DevOps', 'Mobile App Development', 'Other'], order: 3, required: false, enabled: true, fieldToUpdate: 'courseInterest', scoreImpact: [{ answerValue: 'Full Stack Development', impact: 5 }, { answerValue: 'Data Science', impact: 5 }], skipKeywords: [] },
  { id: 'q_mode', question: "💻 Would you prefer Online or Offline training?", category: 'technical', answerType: 'select', options: ['Online', 'Offline', 'Either is fine'], order: 4, required: false, enabled: true, fieldToUpdate: 'interests.mode', scoreImpact: [], skipKeywords: [] },
  { id: 'q_timeline', question: "📅 When are you planning to start? (immediately / next month / just exploring)", category: 'timeline', answerType: 'text', order: 5, required: false, enabled: true, fieldToUpdate: 'interests.urgency', scoreImpact: [{ answerValue: 'immediately', impact: 15 }, { answerValue: 'next month', impact: 8 }], skipKeywords: ['exploring'] },
];

export async function loadBotQuestions(tenantId: string) {
  return loadQuestions(tenantId);
}

async function loadQuestions(tenantId: string): Promise<IQualificationQuestion[]> {
  const config = await QualificationQuestionConfig.findOne({
    tenantId: new mongoose.Types.ObjectId(tenantId),
    isActive: true,
  }).lean() as any;
  if (!config?.questions?.length) return DEFAULT_QUESTIONS;
  return (config.questions as IQualificationQuestion[])
    .filter((q) => q.enabled)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .slice(0, config.whatsappSettings?.maxQuestions ?? 5);
}

async function loadQualificationSettings(tenantId: string) {
  const config = await QualificationQuestionConfig.findOne({
    tenantId: new mongoose.Types.ObjectId(tenantId),
    isActive: true,
  }).lean() as any;
  return {
    welcomeMessage: config?.whatsappSettings?.welcomeMessage
      ?? '👋 Hi {{name}}! Thanks for your interest 😊. I have a few quick questions to understand your needs better.',
    completionMessage: config?.whatsappSettings?.completionMessage
      ?? '🎉 Thank you {{name}}! Our counselor will reach you very soon with course details.',
    enabled: config?.whatsappSettings?.enabled !== false,
  };
}

function resolveAnswer(raw: string, q: IQualificationQuestion): string {
  if (!q.options?.length) return raw.trim();
  const lower = raw.toLowerCase().trim();
  const idx = parseInt(lower, 10);
  if (!isNaN(idx) && idx >= 1 && idx <= q.options.length) return q.options[idx - 1];
  const match = q.options.find((o) => o.toLowerCase().includes(lower) || lower.includes(o.toLowerCase().split(' ')[0]));
  return match ?? raw.trim();
}

function calcScore(answer: string, q: IQualificationQuestion): number {
  if (!q.scoreImpact?.length) return 0;
  const ansLower = answer.toLowerCase();
  let best = 0;
  for (const rule of q.scoreImpact) {
    const ruleLower = String(rule.answerValue).toLowerCase();
    if (ruleLower === ansLower || ansLower.includes(ruleLower)) best = Math.max(best, rule.impact);
  }
  return best;
}

async function updateLeadField(phone: string, tenantId: string, fieldPath: string, value: string) {
  try {
    const updateObj: any = {};
    if (fieldPath === 'courseInterest') {
      updateObj['$push'] = { courseInterest: value };
    } else if (fieldPath.startsWith('customFields.')) {
      updateObj['$set'] = { [`customFields.${fieldPath.replace('customFields.', '')}`]: value };
    } else if (fieldPath === 'name') {
      updateObj['$set'] = { name: value };
    } else if (fieldPath === 'interests.mode') {
      const m: Record<string, string> = { online: 'online', offline: 'offline', 'either is fine': 'hybrid', hybrid: 'hybrid' };
      updateObj['$set'] = { 'interests.mode': m[value.toLowerCase()] ?? 'undecided' };
    } else if (fieldPath === 'interests.urgency') {
      const u: Record<string, string> = { immediately: 'immediate', immediate: 'immediate', 'next month': 'soon', soon: 'soon', exploring: 'exploring', 'just exploring': 'exploring' };
      updateObj['$set'] = { 'interests.urgency': u[value.toLowerCase()] ?? 'exploring' };
    } else {
      updateObj['$set'] = { [fieldPath]: value };
    }
    await Lead.findOneAndUpdate(
      { tenantId: new mongoose.Types.ObjectId(tenantId), phone: { $regex: phone.slice(-10), $options: 'i' } },
      updateObj
    );
  } catch (err) {
    console.error('[WA] updateLeadField error:', fieldPath, err);
  }
}

// ===================== TENANT RESOLVER =====================

async function resolveTenantByPhoneNumberId(phoneNumberId: string): Promise<{ tenantId: string; accessToken: string } | null> {
  const tenantConfig = await LeadSourceConfig.findOne({
    'whatsApp.config.phoneNumberId': phoneNumberId,
    'whatsApp.isConnected': true,
  });
  if (tenantConfig) {
    const tokens = await getDecryptedTokens(tenantConfig.tenantId.toString());
    if (tokens?.whatsApp.accessToken) {
      return { tenantId: tenantConfig.tenantId.toString(), accessToken: tokens.whatsApp.accessToken };
    }
  }
  const envTenantId = process.env.DEFAULT_TENANT_ID;
  const envToken = process.env.WHATSAPP_ACCESS_TOKEN;
  if (envTenantId && envToken) return { tenantId: envTenantId, accessToken: envToken };
  return null;
}

// ===================== WEBHOOK VERIFICATION (GET) =====================

export const verifyWebhook = async (req: Request, res: Response) => {
  try {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || 'codebegun_whatsapp_verify';
    if (mode === 'subscribe' && token === VERIFY_TOKEN) {
      res.status(200).send(challenge);
    } else {
      res.status(403).json({ error: 'Verification failed' });
    }
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

// ===================== WEBHOOK HANDLER (POST) =====================

export const handleWebhook = async (req: Request, res: Response) => {
  try {
    // Replies now become chats that staff act on, so a forged "reply" must not get in.
    const sig = verifyMetaSignature((req as any).rawBody, req.headers['x-hub-signature-256'] as string | undefined);
    if (!sig.accept) {
      console.warn('[WA] webhook rejected —', sig.reason);
      return res.status(401).send('invalid signature');
    }
    if (sig.reason) console.warn('[WA] webhook signature:', sig.reason, '(accepted — mode "log")');
    const payload: WhatsAppWebhookPayload = req.body;
    // Always 200 quickly to avoid WA retries
    res.status(200).send('EVENT_RECEIVED');
    processWhatsAppMessage(payload).catch(err => {
      console.error('[WA] processWhatsAppMessage error:', err);
    });
  } catch (error: any) {
    console.error('❌ WhatsApp webhook error:', error);
    res.status(200).send('EVENT_RECEIVED'); // Always 200 to prevent retries
  }
};

// ===================== MESSAGE PROCESSOR =====================

async function processWhatsAppMessage(payload: WhatsAppWebhookPayload) {
  console.log('🔄 Processing WhatsApp payload, object:', payload.object);
  if (payload.object !== 'whatsapp_business_account') {
    console.log('⚠️ Ignoring non-WhatsApp payload:', payload.object);
    return;
  }

  for (const entry of payload.entry) {
    for (const change of entry.changes) {
      const value = change.value;
      
      console.log('📨 Change field:', change.field, 'Messages:', value.messages?.length || 0, 'Statuses:', value.statuses?.length || 0);

      // Template review results — keep the WhatsApp Templates page's status current.
      if (['message_template_status_update', 'template_category_update', 'message_template_quality_update'].includes(change.field)) {
        await applyStatusWebhook(change.field, value as any).catch((e) => console.error('[WA] template status update failed:', e?.message));
        continue;
      }

      // Delivery reports (sent / delivered / read / failed) — applied to the delivery log by wamid.
      if (value.statuses && value.statuses.length > 0) {
        for (const st of value.statuses as any[]) {
          const err = st.errors?.[0];
          console.log('📊 Status update:', st.status, 'for', st.recipient_id,
            st.status === 'failed' ? `— code ${err?.code ?? '?'}: ${err?.title || err?.message || 'no reason given'}` : '');
        }
        await applyDeliveryStatuses(value.statuses as any)
          .catch((e) => console.error('[WA] delivery status update failed:', e?.message));
        await applyChatStatuses(value.statuses as any)
          .catch((e) => console.error('[WA] chat status update failed:', e?.message));
        continue;
      }

      if (!value.messages?.length) {
        continue;
      }

      const tenantInfo = await resolveTenantByPhoneNumberId(value.metadata.phone_number_id);
      if (!tenantInfo) {
        console.error(`[WA] Cannot resolve tenant for phoneNumberId: ${value.metadata.phone_number_id}`);
        continue;
      }

      // Meta batches several messages into one call — every one of them is kept, in order.
      for (const message of value.messages) {
        const contact = value.contacts?.find((c) => c.wa_id === message.from) || value.contacts?.[0];
        const phoneNumber = message.from;
        const senderName = contact?.profile?.name || 'Unknown';

        // Into the conversation first (photos/PDFs/voice notes too), so nothing a person sends is lost.
        const stored = await recordInbound(tenantInfo.tenantId, message, contact?.profile?.name, tenantInfo.accessToken)
          .catch((e) => { console.error('[WA] could not store inbound message:', e?.message); return undefined; });
        if (stored === null) continue; // Meta re-delivered a message we already have

        // Tapped a Click-to-WhatsApp ad: keep which ad on the lead (creating the lead if this is a new person).
        const referral = extractReferral(message);
        if (referral) await keepAdOnLead(phoneNumber, senderName, tenantInfo.tenantId, referral).catch((e) => console.error('[WA] could not record ad referral:', e?.message));

        const messageText = stored?.botText ?? ((message.type === 'text' && message.text?.body) || message.interactive?.button_reply?.title || message.interactive?.list_reply?.title || '');
        if (!messageText) continue;

        const q = { text: messageText, name: senderName, from: phoneNumber, phoneNumberId: value.metadata.phone_number_id, referral: !!referral };
        if (stored?.doc?._id) {
          // Saved first, answered after — one at a time per number (services/workflow/inboundQueue.ts).
          await queueInbound(stored.doc._id, q);
          await drainInbound(tenantInfo.tenantId, phoneNumber).catch((e) => console.error('[WA] inbound queue failed:', e?.message));
        } else {
          // The message could not be saved: still answer it now.
          await routeInbound(tenantInfo, q);
        }
      }
    }
  }
}

// ===================== DYNAMIC CONVERSATION HANDLER =====================

/**
 * One incoming text: workflows first (answers to a question, STOP/START, keyword and out-of-office
 * replies), then the old qualification bot — unless a person or a workflow already has the chat.
 */
async function routeInbound(tenantInfo: { tenantId: string; accessToken: string }, q: QueuedInbound) {
  const { text: messageText, name, from: phoneNumber, phoneNumberId, referral } = q;
  const senderName = name || 'Unknown';
  // A reply to a hiring / wishes / update message, or from a student or placement candidate who is
  // not a lead: kept in the inbox for a person. No bot, no workflows, no new lead. (An ad click is sales.)
  if (!referral) {
    const quiet = await quietReason(tenantInfo.tenantId, phoneNumber).catch(() => null);
    if (quiet) return;
  }

  // Conversation control: all automation paused for the institute — the lead still gets the note.
  const control = await controlFor(tenantInfo.tenantId);
  if (control.enabled && control.paused) {
    await appendMessageToLead(phoneNumber, messageText, tenantInfo.tenantId);
    return;
  }

  const botPaused = await isBotPaused(tenantInfo.tenantId, phoneNumber);
  const wf = await onInbound(tenantInfo.tenantId, phoneNumber, senderName, messageText, { botPaused });
  if (wf.handled) {
    // Someone asking for a job AT the institute is kept in the HR list, never made an admission lead.
    if (await isHrChat(tenantInfo.tenantId, phoneNumber)) return;
    const lead = await ensureLeadExists(phoneNumber, senderName, tenantInfo.tenantId, 'warm');
    if (lead?._id) await attachLeadToRuns(tenantInfo.tenantId, phoneNumber, lead._id);
    await appendMessageToLead(phoneNumber, messageText, tenantInfo.tenantId);
    return;
  }

  // A person on our side has taken over this chat, a workflow is mid-conversation with them, or
  // automation is stopped for the chat — the old bot stays quiet, the lead still gets the note.
  if (botPaused || await hasLiveRun(tenantInfo.tenantId, phoneNumber) || await chatClosed(tenantInfo.tenantId, phoneNumber)) {
    await appendMessageToLead(phoneNumber, messageText, tenantInfo.tenantId);
    return;
  }

  await handleConversation(phoneNumber, senderName, messageText, phoneNumberId, tenantInfo);
}

/** The inbound queue's routing (it stores what the webhook knew about the message). */
export async function routeQueuedInbound(m: any): Promise<void> {
  const b = m?.bot || {};
  if (!b.text || !b.phoneNumberId) return;
  const tenantInfo = await resolveTenantByPhoneNumberId(b.phoneNumberId);
  if (!tenantInfo || String(tenantInfo.tenantId) !== String(m.tenantId)) return;
  await routeInbound(tenantInfo, { text: b.text, name: b.name, from: b.from || m.phone, phoneNumberId: b.phoneNumberId, referral: !!b.referral });
}

async function handleConversation(
  phoneNumber: string,
  senderName: string,
  messageText: string,
  phoneNumberId: string,
  tenantInfo: { tenantId: string; accessToken: string }
) {
  const { tenantId, accessToken } = tenantInfo;
  const questions = await loadQuestions(tenantId);
  const settings = await loadQualificationSettings(tenantId);

  if (!settings.enabled) {
    await appendMessageToLead(phoneNumber, messageText, tenantId);
    return;
  }

  let state = await getConversationState(phoneNumber, tenantId);

  // Already qualified — just log. The "we'll get back" note goes at most once a day, not after every message.
  if (state?.conversationStep === 'qualified') {
    await appendMessageToLead(phoneNumber, messageText, tenantId);
    const recent = await WhatsAppChatMessage.exists({ tenantId: new mongoose.Types.ObjectId(tenantId), phone: phoneNumber, direction: 'out', createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } });
    // A workflow looks after new WhatsApp leads now — it says what to say, the old note stays quiet.
    if (!recent && !(await workflowWelcomesNewLeads(tenantId))) await sendWhatsAppMessage(phoneNumberId, phoneNumber, `Thanks for your message! Our team will get back to you soon. 🙂`, accessToken);
    return;
  }

  // New conversation
  if (!state || state.conversationStep === 'initial') {
    // A "New lead arrives" workflow does the welcome and questions now — the old bot must not ask them too.
    if (await workflowWelcomesNewLeads(tenantId)) {
      await ensureLeadExists(phoneNumber, senderName, tenantId, 'warm');
      await appendMessageToLead(phoneNumber, messageText, tenantId);
      return;
    }
    const firstName = senderName.split(' ')[0];
    const welcome = settings.welcomeMessage.replace('{{name}}', firstName);
    await sendWhatsAppMessage(phoneNumberId, phoneNumber, welcome, accessToken);

    // Ensure lead record exists immediately
    await ensureLeadExists(phoneNumber, senderName, tenantId, 'warm');

    if (!questions.length) {
      await sendWhatsAppMessage(phoneNumberId, phoneNumber, settings.completionMessage.replace('{{name}}', firstName), accessToken);
      return;
    }

    await sendWhatsAppMessage(phoneNumberId, phoneNumber, questions[0].question, accessToken);
    state = { phone: phoneNumber, tenantId, conversationStep: 'in_progress', currentQuestionIndex: 0, answers: new Map(), scoreSoFar: 0, name: senderName, lastMessageAt: new Date() };
    await setConversationState(state);
    return;
  }

  // In-progress — process answer
  if (state.conversationStep === 'in_progress') {
    const qIdx = state.currentQuestionIndex;
    if (qIdx >= questions.length) {
      await finalizeQualification(phoneNumber, phoneNumberId, state, tenantId, accessToken, settings, questions);
      return;
    }

    const currentQ = questions[qIdx];
    const answer = resolveAnswer(messageText, currentQ);
    state.answers.set(currentQ.id, answer);
    state.scoreSoFar += calcScore(answer, currentQ);

    if (currentQ.fieldToUpdate) {
      await updateLeadField(phoneNumber, tenantId, currentQ.fieldToUpdate, answer);
    }

    state.currentQuestionIndex = qIdx + 1;
    await setConversationState(state);

    if (state.currentQuestionIndex >= questions.length) {
      await finalizeQualification(phoneNumber, phoneNumberId, state, tenantId, accessToken, settings, questions);
    } else {
      await sendWhatsAppMessage(phoneNumberId, phoneNumber, questions[state.currentQuestionIndex].question, accessToken);
    }
  }
}

async function keepAdOnLead(phone: string, name: string, tenantId: string, referral: AdReferral) {
  const tid = new mongoose.Types.ObjectId(tenantId);
  const existing = await Lead.findOne({ tenantId: tid, phone: { $regex: phone.slice(-10), $options: 'i' } }).select('_id').lean();
  if (existing) { await applyReferralToLead(tenantId, existing._id, referral); return; }
  await ensureLeadExists(phone, name, tenantId, 'warm', referral);
}

// ===================== ENSURE LEAD EXISTS =====================

/** Make (or find) the CRM lead for a WhatsApp number — also used by the inbox's "Turn into a lead". */
export async function leadFromWhatsApp(phone: string, name: string, tenantId: string) {
  return ensureLeadExists(phone, name, tenantId, 'warm');
}

async function ensureLeadExists(phone: string, name: string, tenantId: string, priority: 'hot' | 'warm' | 'cold', referral?: AdReferral) {
  try {
    const existing = await Lead.findOne({
      tenantId: new mongoose.Types.ObjectId(tenantId),
      phone: { $regex: phone.slice(-10), $options: 'i' },
    });
    if (existing) {
      const wasArchived = !!existing.archivedAt;
      if (wasArchived) await reviveIfArchived(existing._id, 'messaged on WhatsApp');
      existing.archivedAt = null; existing.whatsappStatus = 'replied'; await existing.save();
      // A message counts as "came back" only from a Lost or archived lead (not every reply in a live chat).
      await recordReEnquiry(tenantId, existing._id, { channel: 'whatsapp', onlyIfLost: !wasArchived, ...(referral?.adId ? { adId: referral.adId } : {}) });
      return existing;
    }

    const initialStage = await LeadStage.findOne({ tenantId: new mongoose.Types.ObjectId(tenantId) }).sort({ order: 1 });
    const adminUser = await User.findOne({ tenantId: new mongoose.Types.ObjectId(tenantId), role: { $in: ['TENANT_ADMIN', 'SUPER_ADMIN', 'MANAGER'] } }).select('_id').lean();
    const adminId = adminUser?._id || new mongoose.Types.ObjectId(tenantId);
    const names = referral ? await lookupAd(tenantId, referral.adId) : {};
    const ad = referral ? adFields(referral, names) : null;
    const lead = await Lead.create({
      tenantId: new mongoose.Types.ObjectId(tenantId),
      name: name || 'WhatsApp User',
      phone,
      ...(ad ? { sourceDetails: ad.sourceDetails, utmParams: ad.utmParams } : {}),
      source: 'whatsapp',
      priority,
      stageId: initialStage?._id,
      whatsappStatus: 'replied',
      createdBy: adminId,
      activities: [{ type: 'whatsapp', description: 'Lead created from WhatsApp conversation.', createdAt: new Date(), createdBy: adminId }, ...(referral ? [referralActivity(referral, names, adminId)] : [])],
    });
    if (names.campaignName) linkLeadToCampaign(lead._id as mongoose.Types.ObjectId, { source: 'facebook', campaign: names.campaignName }, new mongoose.Types.ObjectId(tenantId)).catch(() => {});
    scoreAndAssignLead(lead, new mongoose.Types.ObjectId(tenantId)).catch(console.error);
    return lead;
  } catch (err) {
    console.error('[WA] ensureLeadExists error:', err);
    return null;
  }
}

async function appendMessageToLead(phone: string, message: string, tenantId: string) {
  await Lead.findOneAndUpdate(
    { tenantId: new mongoose.Types.ObjectId(tenantId), phone: { $regex: phone.slice(-10), $options: 'i' } },
    { $push: { activities: { type: 'whatsapp', description: `WhatsApp: ${message.substring(0, 500)}`, createdAt: new Date(), createdBy: new mongoose.Types.ObjectId(tenantId) } }, $set: { whatsappStatus: 'replied' } }
  );
}

async function finalizeQualification(
  phone: string, phoneNumberId: string, state: DynConversationState,
  tenantId: string, accessToken: string,
  settings: { completionMessage: string }, questions: IQualificationQuestion[]
) {
  const firstName = (state.name ?? 'there').split(' ')[0];
  await sendWhatsAppMessage(phoneNumberId, phone, settings.completionMessage.replace('{{name}}', firstName), accessToken);

  const answerLines: string[] = [];
  questions.forEach((q) => { const a = state.answers.get(q.id); if (a) answerLines.push(`${q.question.split('\n')[0]}: ${a}`); });

  const lead = await Lead.findOne({ tenantId: new mongoose.Types.ObjectId(tenantId), phone: { $regex: phone.slice(-10), $options: 'i' } });
  if (lead) {
    lead.score = (lead.score ?? 0) + state.scoreSoFar;
    lead.whatsappEngagement = { status: 'completed', questionsAsked: questions.length, questionsAnswered: state.answers.size, conversationSummary: answerLines.join(' | '), lastMessageSentAt: new Date() };
    lead.activities.push({ type: 'whatsapp', description: `WhatsApp qualification completed. ${answerLines.join('; ')}`, createdAt: new Date(), createdBy: new mongoose.Types.ObjectId(tenantId) });
    await lead.save();
    scoreAndAssignLead(lead, new mongoose.Types.ObjectId(tenantId)).catch(console.error);
  }

  state.conversationStep = 'qualified';
  await setConversationState(state);
}

// ===================== SEND WHATSAPP MESSAGE =====================

async function sendWhatsAppMessage(phoneNumberId: string, to: string, message: string, accessToken?: string) {
  try {
    const token = accessToken || process.env.WHATSAPP_ACCESS_TOKEN;
    if (!token) {
      console.log('[WA] No access token configured. Message would be:', message);
      return;
    }
    const response = await fetch(
      `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: message } }),
      }
    );
    if (!response.ok) { console.error('[WA] API error:', await response.text()); return; }
    // The bot's question shows in the conversation too, so staff see what the person is answering.
    const sent: any = await response.json().catch(() => null);
    const tenant = await resolveTenantByPhoneNumberId(phoneNumberId).catch(() => null);
    if (tenant) await recordOutbound(tenant.tenantId, to, { body: message, wamid: sent?.messages?.[0]?.id, ok: true, source: 'bot' });
  } catch (error) {
    console.error('[WA] sendWhatsAppMessage error:', error);
  }
}

// ===================== MARK COLD LEADS (CRON HOOK) =====================

export const markColdLeads = async (req: Request, res: Response) => {
  try {
    const COLD_THRESHOLD_HOURS = 24;
    const cutoffTime = new Date(Date.now() - COLD_THRESHOLD_HOURS * 60 * 60 * 1000);
    const staleStates = await WhatsAppConversationState.find({
      lastMessageAt: { $lt: cutoffTime },
      conversationStep: { $nin: ['qualified'] },
    }).lean() as any[];

    for (const doc of staleStates) {
      // With Lead Scoring on, priority follows the rules: a chat that went quiet is noted, not made Cold.
      const rulesOn = (await prioritySettings(doc.tenantId)).active;
      await Lead.findOneAndUpdate(
        { tenantId: doc.tenantId, phone: { $regex: doc.phone.slice(-10), $options: 'i' } },
        {
          $push: { activities: { type: 'whatsapp', description: `WhatsApp qualification abandoned — no response after ${COLD_THRESHOLD_HOURS}h.${rulesOn ? '' : ' Marked cold.'}`, createdAt: new Date(), createdBy: new mongoose.Types.ObjectId(doc.tenantId) } },
          $set: { ...(rulesOn ? {} : { priority: 'cold' }), 'whatsappEngagement.status': 'no_response' },
        }
      );
      await deleteConversationState(doc.phone, doc.tenantId);
    }

    res.json({ success: true, message: `Processed ${staleStates.length} stale conversations`, data: { processed: staleStates.length } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ===================== MANUAL SEND MESSAGE =====================

export const sendManualMessage = async (req: Request, res: Response) => {
  try {
    const { phoneNumber, message } = req.body;
    // The institute's own WhatsApp number (the platform's only for the platform owner).
    const creds = (await getWhatsAppCredentialCandidates(String((req as any).tenantId)))[0];
    if (!creds) return res.status(400).json({ success: false, message: 'WhatsApp is not connected for this institute (Lead Sources → WhatsApp).' });
    await sendWhatsAppMessage(creds.phoneNumberId, phoneNumber, message, creds.accessToken);
    res.json({ success: true, message: 'Message sent' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ===================== SEND BULK MESSAGES =====================

export const sendBulkColdLeadMessages = async (req: Request, res: Response) => {
  try {
    const { tenantId } = req as any;
    const { message, leadIds } = req.body;
    if (!message) return res.status(400).json({ success: false, message: 'Message is required' });
    const creds = (await getWhatsAppCredentialCandidates(String(tenantId)))[0];
    if (!creds) return res.status(400).json({ success: false, message: 'WhatsApp is not connected for this institute (Lead Sources → WhatsApp).' });
    const query: any = { tenantId, archivedAt: null };
    if (leadIds?.length) query._id = { $in: leadIds.map((id: string) => new mongoose.Types.ObjectId(id)) };
    const leads = await Lead.find(query).select('phone name');
    let sent = 0;
    for (const lead of leads) {
      if (lead.phone) {
        const firstName = lead.name?.split(' ')[0] || 'there';
        await sendWhatsAppMessage(creds.phoneNumberId, lead.phone, message.replace('{{name}}', firstName).replace('{name}', firstName), creds.accessToken);
        sent++;
        await new Promise((r) => setTimeout(r, 100));
      }
    }

    res.json({ 
      success: true, 
      message: `Sent messages to ${sent} leads`,
      data: { sent, total: leads.length }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
