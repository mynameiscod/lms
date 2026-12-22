import mongoose from 'mongoose';
import SalesPlaybook, { SalesPlaybookVersion, ISalesPlaybookContent } from '../models/SalesPlaybook';
import SalesCallRecording from '../models/SalesCallRecording';
import { aiComplete } from './aiGateway';

/**
 * The institute's sales playbook: what the call coach judges calls against.
 * See docs/design/sales-call-coach.md.
 */

export class PlaybookError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const oid = (id: string) => new mongoose.Types.ObjectId(id);

/** What a new institute starts with. Generic on purpose: no fees or offers, those are the admin's to write. */
export const STARTER_PLAYBOOK: ISalesPlaybookContent = {
  about: '',
  courses: [],
  offers: [],
  steps: [
    { name: 'Greet and give the reason', detail: 'Say your name, CodeBegun, and why you are calling (the form they filled, the demo, etc.). Use the student\'s name.' },
    { name: 'Confirm background', detail: 'Qualification, passing year, what they are doing now.' },
    { name: 'Find their goal', detail: 'What job or change they want, and by when. Ask before you explain anything.' },
    { name: 'Link the course to the goal', detail: 'Explain only the course that fits their goal, in their words.' },
    { name: 'Handle concerns', detail: 'Let them finish, acknowledge, then answer with the playbook answer.' },
    { name: 'Fix the next step', detail: 'A concrete next step with a day and time: demo, visit, call back, payment.' },
  ],
  objections: [
    { objection: 'Fees are high', answer: 'Acknowledge it. Talk about the job outcome and what is included first, then the EMI option. A discount only if the playbook offer allows it, never on the first ask.', avoid: 'Asking "how much can you pay?" straight away.' },
    { objection: 'I will think and tell you', answer: 'Ask what they are unsure about, answer that one thing, then fix a call-back time.', avoid: 'Ending the call with no next step.' },
    { objection: 'I need to ask my parents', answer: 'Offer to speak to the parent or invite them to the demo/visit together. Fix a time.', avoid: 'Pressuring the student to decide alone.' },
    { objection: 'I am comparing other institutes', answer: 'Ask which ones and what matters most to them, then show how we meet that.', avoid: 'Speaking badly about other institutes.' },
    { objection: 'Will I get a job?', answer: 'Explain the placement support process and real outcomes we are allowed to quote.', avoid: 'Promising a job or a salary.' },
    { objection: 'I have no time (college / job)', answer: 'Explain the batch timings and the flexible options that fit their day.', avoid: '' },
  ],
  neverSay: ['100% placement guarantee', 'A specific salary or company they will surely get'],
  tone: ['Use the student\'s name', 'Speak in the language the student uses', 'Let the student finish before answering'],
};

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const list = (v: unknown, max = 40) => (Array.isArray(v) ? v.slice(0, max) : []);

/** Keep only the fields we store, trimmed; drop empty rows. */
export function sanitizeContent(b: any): ISalesPlaybookContent {
  return {
    about: clean(b?.about, 3000),
    courses: list(b?.courses).map((c: any) => ({ name: clean(c?.name, 120), duration: clean(c?.duration, 80), fee: clean(c?.fee, 120), emi: clean(c?.emi, 200), suits: clean(c?.suits, 300) })).filter((c) => c.name),
    offers: list(b?.offers).map((o: any) => {
      const d = o?.validUntil ? new Date(o.validUntil) : null;
      return { text: clean(o?.text, 400), validUntil: d && !isNaN(d.getTime()) ? d : null };
    }).filter((o) => o.text),
    steps: list(b?.steps, 15).map((s: any) => ({ name: clean(s?.name, 120), detail: clean(s?.detail, 400) })).filter((s) => s.name),
    objections: list(b?.objections, 30).map((o: any) => ({ objection: clean(o?.objection, 200), answer: clean(o?.answer, 800), avoid: clean(o?.avoid, 300) })).filter((o) => o.objection && o.answer),
    neverSay: list(b?.neverSay).map((x) => clean(x, 200)).filter(Boolean),
    tone: list(b?.tone).map((x) => clean(x, 200)).filter(Boolean),
  };
}

/** The playbook for an institute; the starter content (version 0, not saved) when there is none yet. */
export async function getPlaybook(tenantId: string): Promise<any> {
  const pb: any = await SalesPlaybook.findOne({ tenantId: oid(tenantId) }).lean();
  if (pb) return pb;
  return { tenantId, version: 0, coachEnabled: false, ...STARTER_PLAYBOOK, isStarter: true };
}

export async function savePlaybook(tenantId: string, body: any, userId: string): Promise<any> {
  const content = sanitizeContent(body);
  if (!content.steps.length) throw new PlaybookError('Add at least one call step.');
  const cur: any = await SalesPlaybook.findOne({ tenantId: oid(tenantId) }).select('version').lean();
  const version = (cur?.version || 0) + 1;
  const pb = await SalesPlaybook.findOneAndUpdate(
    { tenantId: oid(tenantId) },
    { $set: { ...content, version, updatedBy: oid(userId) } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();
  await SalesPlaybookVersion.create({ tenantId: oid(tenantId), version, ...content, savedBy: oid(userId) });
  return pb;
}

/** Switch the v2 coach on or off. It needs a saved playbook first. */
export async function setCoachEnabled(tenantId: string, on: boolean, userId: string): Promise<any> {
  const pb: any = await SalesPlaybook.findOne({ tenantId: oid(tenantId) }).select('version').lean();
  if (on && !pb?.version) throw new PlaybookError('Save the playbook first, then switch the coach on.');
  if (!pb) return getPlaybook(tenantId);
  return SalesPlaybook.findOneAndUpdate({ tenantId: oid(tenantId) }, { $set: { coachEnabled: !!on, updatedBy: oid(userId) } }, { new: true }).lean();
}

/** Offers still valid today. */
export const activeOffers = (pb: any, now = new Date()) =>
  (pb?.offers || []).filter((o: any) => !o.validUntil || new Date(o.validUntil).getTime() >= now.getTime() - 86_400_000);

/** The playbook as plain text for the coach prompt. */
export function playbookText(pb: any, now = new Date()): string {
  const out: string[] = [];
  if (pb.about) out.push(`ABOUT US\n${pb.about}`);
  if (pb.courses?.length) out.push('COURSES\n' + pb.courses.map((c: any) => `- ${c.name}${c.duration ? ` | duration: ${c.duration}` : ''}${c.fee ? ` | fee: ${c.fee}` : ''}${c.emi ? ` | EMI: ${c.emi}` : ''}${c.suits ? ` | suits: ${c.suits}` : ''}`).join('\n'));
  const offers = activeOffers(pb, now);
  out.push('CURRENT OFFERS\n' + (offers.length ? offers.map((o: any) => `- ${o.text}${o.validUntil ? ` (valid until ${new Date(o.validUntil).toISOString().slice(0, 10)})` : ''}`).join('\n') : '- none (do not suggest any offer or discount)'));
  if (pb.steps?.length) out.push('CALL STEPS (in order)\n' + pb.steps.map((s: any, i: number) => `${i + 1}. ${s.name}${s.detail ? ` — ${s.detail}` : ''}`).join('\n'));
  if (pb.objections?.length) out.push('OBJECTIONS\n' + pb.objections.map((o: any) => `- "${o.objection}" → answer: ${o.answer}${o.avoid ? ` | avoid: ${o.avoid}` : ''}`).join('\n'));
  if (pb.neverSay?.length) out.push('NEVER SAY / PROMISE\n' + pb.neverSay.map((x: string) => `- ${x}`).join('\n'));
  if (pb.tone?.length) out.push('TONE\n' + pb.tone.map((x: string) => `- ${x}`).join('\n'));
  return out.join('\n\n');
}

/** Words the speech-to-text should spell right: our name and course names. */
export function vocabularyHint(pb: any): string {
  const names = (pb?.courses || []).map((c: any) => c.name).filter(Boolean);
  return ['CodeBegun', ...names].join(', ').slice(0, 600);
}

/**
 * Draft objection rows from the last analysed calls. Returns a draft only: the admin edits and
 * saves it. Uses the summaries and transcripts already stored, so no audio is re-processed.
 */
export async function suggestObjections(tenantId: string): Promise<{ objection: string; answer: string; avoid: string; seen: number }[]> {
  const calls: any[] = await SalesCallRecording.find({ tenantId: oid(tenantId), status: 'processed' })
    .sort({ createdAt: -1 }).limit(200).select('analysis.summary analysis.objectionsRaised analysis.transcript').lean();
  if (calls.length < 5) throw new PlaybookError('Not enough analysed calls yet (need at least 5).');
  const lines = calls.map((c, i) => {
    const a = c.analysis || {};
    const raised = (a.objectionsRaised || []).join('; ');
    return `${i + 1}. ${clean(a.summary, 300)}${raised ? ` [concerns: ${raised}]` : ''}${!a.summary ? ` ${clean(a.transcript, 300)}` : ''}`;
  }).join('\n').slice(0, 60_000);
  const raw = await aiComplete({
    tenantId, module: 'sales_coach', prefer: 'anthropic', maxTokens: 2500,
    system: 'You help a software-training institute in India (CodeBegun) write its sales playbook. Read summaries of real counselling calls and list the concerns students raise most often. Output ONLY raw JSON.',
    user: `Call summaries:\n${lines}\n\nReturn JSON: {"objections":[{"objection":"the concern in the student's words, short","seen":<how many calls raised it>,"answer":"a good way for the counsellor to respond, without inventing fees, offers or promises","avoid":"what counsellors did in these calls that did not work, if visible"}]}\nUp to 10, most common first.`,
  });
  try {
    const j = JSON.parse(String(raw).replace(/^```(?:json)?/i, '').replace(/```\s*$/i, '').trim());
    return list(j.objections, 10).map((o: any) => ({ objection: clean(o?.objection, 200), answer: clean(o?.answer, 800), avoid: clean(o?.avoid, 300), seen: Number(o?.seen) || 0 })).filter((o) => o.objection);
  } catch {
    throw new PlaybookError('The AI answer could not be read. Try again.', 502);
  }
}
