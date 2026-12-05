import { Step, StepType, TriggerType, Path, Options, Workflow } from '../../api/workflowApi';

/* The catalogue the builder draws from: triggers, steps, placeholders, condition fields, recipes. */

export const uid = () => Math.random().toString(36).slice(2, 10);

export const TRIGGERS: Record<TriggerType, { label: string; icon: string; app: string; what: string }> = {
  lead_created: { label: 'New lead arrives', icon: 'fa-user-plus', app: 'Leads', what: 'Any new lead — Meta, website, Google Ads, sheet, WhatsApp, manual. Filter by source, and by office hours (e.g. only leads that arrive after hours).' },
  stage_changed: { label: 'Lead moves to a stage', icon: 'fa-stairs', app: 'Leads', what: 'A counsellor (or the AI call) moves a lead into one of the stages — or sub-stages, e.g. Contacted → Call not answered — you pick.' },
  message_received: { label: 'WhatsApp message received', icon: 'fa-comment-dots', app: 'WhatsApp', what: 'Any message, or only messages containing your keywords. Can be limited to outside office hours.' },
  demo_booked: { label: 'Demo booked', icon: 'fa-calendar-check', app: 'Demos', what: 'A demo or campus visit is booked (or moved). Use "Wait until demo time" steps for reminders.' },
  demo_outcome: { label: 'Demo attended / no-show', icon: 'fa-user-check', app: 'Demos', what: 'A counsellor marks a demo Attended, No-show or Cancelled.' },
  call_result: { label: 'AI call result', icon: 'fa-phone-volume', app: 'Outpero', what: 'The AI call (Outpero) reports how the call went.' },
  manual: { label: 'Only when tested or started by another workflow', icon: 'fa-hand-pointer', app: 'Manual', what: 'Starts only from "Test run" or from a "Run another workflow" step. Use it for parts you reuse in several workflows.' },
};

export interface StepMeta { label: string; icon: string; app: string; tone: string; group: string; what: string }
export const STEPS: Record<StepType, StepMeta> = {
  send_message: { label: 'Send message', icon: 'fa-comment', app: 'WhatsApp', tone: 'green', group: 'WhatsApp', what: 'Free text. Only reaches people who messaged in the last 24 hours (Meta rule) — add a fallback template for everyone else.' },
  send_template: { label: 'Send template', icon: 'fa-file-lines', app: 'WhatsApp', tone: 'green', group: 'WhatsApp', what: 'An approved WhatsApp template. Works any time, also for brand-new leads.' },
  send_media: { label: 'Send file / brochure', icon: 'fa-file-pdf', app: 'WhatsApp', tone: 'green', group: 'WhatsApp', what: 'A PDF or image from a public link (inside the 24-hour window).' },
  ask_question: { label: 'Ask a question', icon: 'fa-circle-question', app: 'WhatsApp', tone: 'green', group: 'WhatsApp', what: 'Buttons, a list or free text. Waits for the answer and can save it on the lead.' },
  ai_reply: { label: 'AI reply', icon: 'fa-wand-magic-sparkles', app: 'AI', tone: 'violet', group: 'WhatsApp', what: 'Answers their message from your knowledge sheet. Hands over to a person when it is not sure.' },
  wait: { label: 'Wait', icon: 'fa-hourglass-half', app: 'Delay', tone: 'amber', group: 'Timing', what: 'Minutes, hours or days.' },
  wait_until: { label: 'Wait until demo time', icon: 'fa-clock', app: 'Delay', tone: 'amber', group: 'Timing', what: 'e.g. 1 day before the demo, 10 minutes before, 1 hour after.' },
  wait_office: { label: 'Wait until office opens', icon: 'fa-business-time', app: 'Delay', tone: 'amber', group: 'Timing', what: 'Holds until your office hours start (skips Sundays and holidays). Goes straight on if the office is already open.' },
  paths: { label: 'Paths (if / else)', icon: 'fa-code-branch', app: 'Paths', tone: 'orange', group: 'Logic', what: 'Split into branches by answers, source, stage, course, office hours…' },
  goto: { label: 'Go back to a step', icon: 'fa-rotate-left', app: 'Logic', tone: 'orange', group: 'Logic', what: 'Jump back to an earlier step, e.g. show the brochure menu again after sending a PDF. Has a limit so it never loops forever.' },
  run_workflow: { label: 'Run another workflow', icon: 'fa-diagram-project', app: 'Logic', tone: 'orange', group: 'Logic', what: 'Starts one of your other workflows for this person — wait until it finishes, or carry on straight away. Changes to that workflow apply here too.' },
  stop: { label: 'Stop', icon: 'fa-circle-stop', app: 'Logic', tone: 'grey', group: 'Logic', what: 'End the workflow here.' },
  admission_bot: { label: 'Admission bot (rules)', icon: 'fa-robot', app: 'Bot', tone: 'violet', group: 'WhatsApp', what: 'Answers their message with your keywords and answers (English, Telugu, Tanglish — no AI), asks for the details you still need, and says when to hand over: “handover”, “hr” or “limit” in {{answer.bot_outcome}}.' },
  welcome_check: { label: 'Welcome check (once per lead)', icon: 'fa-user-shield', app: 'Leads', tone: 'blue', group: 'Lead', what: 'Goes on only for a lead that should get the welcome: a valid number, not opted out, not a duplicate, not welcomed before, no counsellor on the chat. Records the welcome on the lead.' },
  wait_reply: { label: 'Wait for their reply', icon: 'fa-reply', app: 'WhatsApp', tone: 'green', group: 'WhatsApp', what: 'Waits until they reply — any message, or a tap on your template’s button (e.g. “Send me the brochures”). Their reply opens WhatsApp’s 24-hour window, so files and free text can follow.' },
  update_lead: { label: 'Update lead', icon: 'fa-pen-to-square', app: 'Leads', tone: 'blue', group: 'Lead', what: 'Change stage or priority, set a field, add a note.' },
  assign: { label: 'Assign lead', icon: 'fa-user-check', app: 'Leads', tone: 'blue', group: 'Lead', what: 'Round robin / rules from Lead Assignment, or one person.' },
  follow_up: { label: 'Create follow-up', icon: 'fa-calendar-plus', app: 'Leads', tone: 'blue', group: 'Lead', what: 'A task in the counsellor\'s follow-up queue.' },
  notify: { label: 'Notify staff', icon: 'fa-bell', app: 'Team', tone: 'sky', group: 'Team', what: 'A bell notification for the owner, admins or chosen people.' },
  handoff: { label: 'Hand over to a person', icon: 'fa-headset', app: 'Team', tone: 'sky', group: 'Team', what: 'Pauses the bot for this chat, tells the counsellor, and ends the workflow.' },
  webhook: { label: 'Send to webhook', icon: 'fa-plug', app: 'Webhook', tone: 'grey', group: 'Other', what: 'POST the lead and answers to another system.' },
};
export const STEP_GROUPS = ['WhatsApp', 'Timing', 'Logic', 'Lead', 'Team', 'Other'];

export function newStep(type: StepType): Step {
  const id = uid();
  switch (type) {
    case 'send_message': return { id, type, config: { text: '' } };
    case 'send_template': return { id, type, config: { templateId: '', values: [] } };
    case 'send_media': return { id, type, config: { kind: 'document', url: '', caption: '' } };
    case 'ask_question': return { id, type, config: { question: '', key: '', answerType: 'buttons', options: ['', ''], timeoutHours: 24, onTimeout: 'continue', saveTo: '' } };
    case 'ai_reply': return { id, type, config: { knowledge: '', instructions: '', handoffMessage: 'Let me connect you with our counsellor — they will reply shortly. 🙂', pauseBot: true } };
    case 'wait': return { id, type, config: { amount: 1, unit: 'days', officeHoursOnly: false } };
    case 'wait_until': return { id, type, config: { offsetMinutes: -60 } };
    case 'wait_office': return { id, type, config: { afterMinutes: 0 } };
    case 'paths': return { id, type, config: {}, paths: [newPath('Path A', true), newPath('Everyone else', false)] };
    case 'update_lead': return { id, type, config: { stageId: '', priority: '', note: '' } };
    case 'assign': return { id, type, config: { mode: 'auto' } };
    case 'follow_up': return { id, type, config: { title: 'Call {{first_name}}', inHours: 2, type: 'call', priority: 'medium' } };
    case 'notify': return { id, type, config: { to: 'owner', message: '' } };
    case 'handoff': return { id, type, config: { to: 'owner', message: '' } };
    case 'webhook': return { id, type, config: { url: '' } };
    case 'goto': return { id, type, config: { targetId: '', maxTimes: 5 } };
    case 'run_workflow': return { id, type, config: { workflowId: '', mode: 'wait' } };
    case 'welcome_check': return { id, type, config: { skipDuplicates: true } };
    case 'admission_bot': return { id, type, config: {} };
    case 'wait_reply': return { id, type, config: { buttons: [], timeoutHours: 72, onTimeout: 'continue' } };
    default: return { id, type, config: {} };
  }
}
export function newPath(name: string, withCondition: boolean): Path {
  return { id: uid(), name, match: 'all', conditions: withCondition ? [{ field: '', op: 'is', value: '' }] : [], steps: [] };
}

/* ── Placeholders ─────────────────────────────────────────────────────── */
export const BASE_VARS: { key: string; label: string }[] = [
  { key: 'first_name', label: 'First name' }, { key: 'name', label: 'Full name' }, { key: 'phone', label: 'Phone' },
  { key: 'course', label: 'Course' }, { key: 'counsellor', label: 'Counsellor' }, { key: 'counsellor_phone', label: 'Counsellor phone' },
  { key: 'institute', label: 'Institute' }, { key: 'next_opening', label: 'When we open' }, { key: 'message', label: 'Their message' },
  { key: 'stage_name', label: 'Stage' }, { key: 'sub_stage_name', label: 'Sub-stage' },
];
export const DEMO_VARS = [
  { key: 'demo_time', label: 'Demo date & time' }, { key: 'demo_date', label: 'Demo date' }, { key: 'demo_clock', label: 'Demo time' }, { key: 'demo_link', label: 'Demo link' },
];

/** Every ask_question key in the workflow (for {{answer.x}} and conditions). */
export function answerKeys(steps: Step[]): string[] {
  const out: string[] = [];
  const walk = (list: Step[]) => list.forEach(s => {
    if ((s.type === 'ask_question' || s.type === 'wait_reply') && s.config.key) out.push(String(s.config.key));
    if (s.type === 'admission_bot') out.push('bot_outcome', 'bot_reason');
    (s.paths || []).forEach(p => walk(p.steps));
  });
  walk(steps);
  return Array.from(new Set(out));
}

/* ── Condition fields ─────────────────────────────────────────────────── */
export type FieldKind = 'text' | 'number' | 'stage' | 'substage' | 'source' | 'priority' | 'yesno' | 'outcome' | 'demo' | 'user' | 'course';
export interface FieldDef { key: string; label: string; group: string; kind: FieldKind }
export function conditionFields(steps: Step[], custom: string[] = []): FieldDef[] {
  return [
    ...answerKeys(steps).map(k => ({ key: `answer.${k}`, label: `Answer: ${k}`, group: 'Answers', kind: 'text' as FieldKind })),
    { key: 'lead.source', label: 'Source', group: 'Lead', kind: 'source' },
    { key: 'lead.stage', label: 'Stage', group: 'Lead', kind: 'stage' },
    { key: 'lead.sub_stage', label: 'Sub-stage', group: 'Lead', kind: 'substage' },
    { key: 'lead.priority', label: 'Priority', group: 'Lead', kind: 'priority' },
    { key: 'lead.course', label: 'Course interest', group: 'Lead', kind: 'course' },
    { key: 'lead.passout_year', label: 'Passout year', group: 'Lead', kind: 'number' },
    { key: 'lead.owner', label: 'Counsellor', group: 'Lead', kind: 'user' },
    { key: 'lead.email', label: 'Email', group: 'Lead', kind: 'text' },
    { key: 'lead.language', label: 'Language', group: 'Lead', kind: 'text' },
    ...custom.map(k => ({ key: `custom.${k}`, label: `Field: ${k}`, group: 'Lead', kind: 'text' as FieldKind })),
    { key: 'message.text', label: 'Their last message', group: 'WhatsApp', kind: 'text' },
    { key: 'office.open', label: 'Office is open now', group: 'Time', kind: 'yesno' },
    { key: 'demo.status', label: 'Demo status', group: 'Demo', kind: 'demo' },
    { key: 'call.outcome', label: 'AI call outcome', group: 'AI call', kind: 'outcome' },
  ];
}
export const OPS: Record<string, string> = {
  is: 'is', is_not: 'is not', contains: 'contains', not_contains: 'does not contain', starts_with: 'starts with',
  gt: 'is more than', gte: 'is at least', lt: 'is less than', lte: 'is at most', empty: 'is empty', not_empty: 'is not empty',
};
export const opsFor = (kind: FieldKind): string[] => {
  if (kind === 'number') return ['is', 'is_not', 'gt', 'gte', 'lt', 'lte', 'empty', 'not_empty'];
  if (['stage', 'substage', 'source', 'priority', 'yesno', 'outcome', 'demo', 'user'].includes(kind)) return ['is', 'is_not', 'empty', 'not_empty'];
  return ['is', 'is_not', 'contains', 'not_contains', 'starts_with', 'empty', 'not_empty'];
};

export const PRIORITIES = ['hot', 'warm', 'cold'];
export const CALL_OUTCOMES: Record<string, string> = {
  interested: 'Interested', callback: 'Call back later', demo: 'Wants a demo', no_answer: 'No answer',
  not_interested: 'Not interested', wrong_number: 'Wrong number', opt_out: 'Asked not to be called', needs_review: 'Needs review',
};
export const DEMO_OUTCOMES: Record<string, string> = { completed: 'Attended', no_show: 'No-show', cancelled: 'Cancelled' };
export const MEETING_TYPES: Record<string, string> = { online_demo: 'Online demo', campus_visit: 'Campus visit' };
export const SAVE_TO: Record<string, string> = { '': "Don't save on the lead", name: 'Name', email: 'Email', course: 'Course interest', passout_year: 'Passout year' };

/* ── One-line summaries for the cards ─────────────────────────────────── */
const cut = (s: any, n = 60) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
export const offsetText = (m: number) => {
  const a = Math.abs(m);
  const t = a % 1440 === 0 ? `${a / 1440} day${a === 1440 ? '' : 's'}` : a % 60 === 0 ? `${a / 60} hour${a === 60 ? '' : 's'}` : `${a} min`;
  return m === 0 ? 'at demo time' : `${t} ${m < 0 ? 'before' : 'after'} the demo`;
};

export function stepSummary(s: Step, o: Options | null, numbers: Record<string, string> = {}): string {
  const c = s.config || {};
  switch (s.type) {
    case 'send_message': return c.text ? `“${cut(c.text)}”` : 'Write the message';
    case 'send_template': return o?.templates.find(t => t._id === c.templateId)?.name || 'Choose a template';
    case 'send_media':
      if (c.source === 'all_courses') return 'Every course’s brochure (Website Content)';
      if (c.source === 'course') return c.courseKey ? `Brochure: ${o?.brochures?.find(b => b.key === c.courseKey)?.name || c.courseKey}` : 'Choose the course';
      return c.url ? cut(c.fileName || c.url, 50) : 'Add the file link';
    case 'welcome_check': return 'Only eligible leads, never twice';
    case 'admission_bot': return 'Answers with your keywords; result in {{answer.bot_outcome}}';
    case 'wait_reply': {
      const btns: string[] = (c.buttons || []).filter(Boolean);
      return btns.length ? `Until they tap ${btns.map(b => `“${b}”`).join(' or ')} · up to ${c.timeoutHours || 72} h` : `Until they reply · up to ${c.timeoutHours || 72} h`;
    }
    case 'ask_question': return c.question ? `“${cut(c.question, 50)}”${c.key ? ` → ${c.key}` : ''}` : 'Write the question';
    case 'ai_reply': return c.knowledge ? 'Answers from your knowledge sheet' : 'Add the knowledge sheet';
    case 'wait': return `Wait ${c.amount || '?'} ${c.unit || 'hours'}${c.officeHoursOnly ? ' (office hours)' : ''}`;
    case 'wait_until': return offsetText(Number(c.offsetMinutes) || 0);
    case 'wait_office': return Number(c.afterMinutes) > 0 ? `Until ${c.afterMinutes} min after the office opens` : 'Until the office opens';
    case 'paths': return `${(s.paths || []).length} paths`;
    case 'update_lead': {
      const bits = [c.stageId && `stage → ${o?.stages.find(x => x._id === c.stageId)?.name || '?'}`, c.subStageId && `sub-stage → ${o?.subStages?.find(x => x._id === c.subStageId)?.name || '?'}`, c.priority && `priority → ${c.priority}`, c.field && `${c.field} → ${cut(c.value, 20)}`, c.note && 'add note'].filter(Boolean);
      return bits.length ? bits.join(', ') : 'Choose what to change';
    }
    case 'assign': return c.mode === 'user' ? `To ${o?.users.find(u => u._id === c.userId)?.name || 'someone'}` : 'Using Lead Assignment (round robin / rules)';
    case 'follow_up': return `${cut(c.title, 40)} · in ${c.inHours || 0} h`;
    case 'notify': return c.message ? `“${cut(c.message, 50)}”` : 'Write the notification';
    case 'handoff': return 'Pause bot · tell the counsellor';
    case 'webhook': return c.url ? cut(c.url, 50) : 'Add the https link';
    case 'goto': return c.targetId ? `Back to step ${numbers[c.targetId] || '?'} · up to ${c.maxTimes || 5} times` : 'Choose the step to go back to';
    case 'run_workflow': return c.workflowId ? `${c.workflowName ? `“${cut(c.workflowName, 40)}”` : 'Another workflow'} · ${c.mode === 'continue' ? 'carry on straight away' : 'wait until it finishes'}` : 'Choose the workflow to run';
    case 'stop': return 'End of workflow';
    default: return '';
  }
}

/** "outside office hours" / "during office hours" / "any time": the trigger's When, shown on every trigger card. */
export const whenText = (c: Record<string, any>) => (c?.officeHours === 'outside' ? 'outside office hours' : c?.officeHours === 'inside' ? 'during office hours' : 'any time');

export function triggerSummary(t: Workflow['trigger'], o: Options | null): string {
  const base = triggerWhat(t, o);
  return t.type === 'manual' ? base : `${base} · ${whenText(t.config || {})}`;
}

function triggerWhat(t: Workflow['trigger'], o: Options | null): string {
  const c = t.config || {};
  const list = (v: any) => (Array.isArray(v) ? v : []);
  switch (t.type) {
    case 'lead_created': return list(c.sources).length ? `From ${list(c.sources).join(', ')}` : 'From any source';
    case 'stage_changed': return list(c.stageIds).length ? `To ${list(c.stageIds).map((id: string) => {
      const name = o?.stages.find(s => s._id === id)?.name || '?';
      const subs = list((c.subStages || {})[id]).map((x: string) => o?.subStages?.find(y => y._id === x)?.name || '?');
      return subs.length ? `${name} → ${subs.join(' / ')}` : name;
    }).join(', ')}` : 'Choose stages';
    case 'message_received':
      return c.match === 'keywords' ? (list(c.keywords).length ? `Contains ${list(c.keywords).slice(0, 4).map((k: string) => `“${k}”`).join(', ')}` : 'Add keywords') : 'Any message';
    case 'demo_booked': return list(c.meetingTypes).length ? list(c.meetingTypes).map((x: string) => MEETING_TYPES[x] || x).join(', ') : 'Demos and campus visits';
    case 'demo_outcome': return list(c.outcomes).length ? list(c.outcomes).map((x: string) => DEMO_OUTCOMES[x] || x).join(', ') : 'Any outcome';
    case 'call_result': return list(c.outcomes).length ? list(c.outcomes).map((x: string) => CALL_OUTCOMES[x] || x).join(', ') : 'Any outcome';
    default: return TRIGGERS[t.type]?.what || '';
  }
}

export const DEFAULT_SETTINGS: Workflow['settings'] = { sendWindow: 'any', allowReentry: false, cooldownMinutes: 0, stopOnReply: false, runWhenHumanTakenOver: false, stopStageIds: [], stopSubStageIds: [] };

/* ── Recipes ──────────────────────────────────────────────────────────── */
/** `build` gets the institute's stages, sub-stages and templates so a recipe can pre-fill them (it may be null). */
export interface Recipe { key: string; icon: string; tone: string; title: string; what: string; build: (o?: Options | null) => Partial<Workflow> }

/** How the "Create New Workflow" window groups and labels the recipes, plus the short line on Quick Start tiles. */
export const RECIPE_LOOK: Record<string, { tag: string; short: string; section: 'recommended' | 'engage' | 'advanced'; words: string[] }> = {
  admission_bot: { tag: 'Bot', short: 'Rule-based admission bot: answers, collects details, hands over', section: 'recommended', words: ['bot', 'admission', 'enquiry', 'chatbot', 'keyword', 'telugu', 'tanglish', 'answer', 'fees', 'placement', 'no ai', 'rule'] },
  welcome_brochures: { tag: 'Welcome', short: 'Welcome template → all course brochures, once per lead', section: 'recommended', words: ['welcome', 'brochure', 'brochures', 'new lead', 'all courses', 'catalogue', 'send me the brochures', 'once'] },
  afterhours: { tag: 'After Hours', short: 'New lead at night: reply, then call when we open', section: 'recommended', words: ['after hours', 'after office', 'night', 'late', 'counsellor not available', 'no counsellor', 'new lead at night', 'weekend lead', 'holiday lead'] },
  cna: { tag: 'Sub-stage', short: 'Call not answered → CNA template', section: 'recommended', words: ['cna', 'call not answered', 'not answered', 'no answer', 'not picked', 'did not pick', 'sub stage', 'substage', 'contacted', 'rnr', 'busy'] },
  menu: { tag: 'Brochures', short: 'Course menu → send the PDF they pick', section: 'engage', words: ['pdf', 'brochure menu', 'menu', 'pick a course', 'one at a time', 'go back', 'again', 'another pdf', 'syllabus pdf'] },
  ooo: { tag: 'Auto Reply', short: 'Auto reply outside office hours', section: 'recommended', words: ['office', 'closed', 'holiday', 'weekend', 'sunday', 'reply when closed'] },
  welcome: { tag: 'Lead Nurture', short: 'Welcome, qualify and assign', section: 'recommended', words: ['new lead', 'welcome', 'qualify', 'question', 'ask', 'assign', 'arrive'] },
  faq: { tag: 'FAQ / Info', short: 'Reply to fee, course, timing etc.', section: 'recommended', words: ['fee', 'keyword', 'faq', 'price', 'syllabus', 'location', 'timing', 'course detail'] },
  demo: { tag: 'Reminders', short: 'Remind before the demo', section: 'engage', words: ['remind', 'demo booked', 'before the demo', 'meet link', 'confirmation'] },
  noshow: { tag: 'Recovery', short: 'Rebook missed demos', section: 'engage', words: ['no-show', 'no show', 'missed', 'rebook', 'did not come', "didn't come"] },
  attended: { tag: 'Post Demo', short: 'Thank-you + brochure after the demo', section: 'engage', words: ['attended', 'after the demo', 'brochure', 'thank'] },
  ai: { tag: 'AI Powered', short: 'Answer any question with AI', section: 'advanced', words: ['ai', 'answer', 'any question', 'chatbot', 'bot', 'knowledge'] },
  nurture: { tag: 'Sequence', short: 'Template now, again after 3 days', section: 'advanced', words: ['follow up', 'follow-up', 'sequence', 'after 3 days', 'days', 'stage', 'drip', 'no reply'] },
};

/** "follow up after 3 days" → the recipe whose words match best (null when nothing matches). */
export function suggestRecipe(goal: string): string | null {
  const g = goal.toLowerCase();
  let best: string | null = null, score = 0;
  for (const [key, look] of Object.entries(RECIPE_LOOK)) {
    const n = look.words.filter(w => g.includes(w)).reduce((a, w) => a + w.length, 0);
    if (n > score) { score = n; best = key; }
  }
  return best;
}
const s = (type: StepType, config: Record<string, any>, extra: Partial<Step> = {}): Step => ({ ...newStep(type), config: { ...newStep(type).config, ...config }, ...extra });

export const RECIPES: Recipe[] = [
  {
    key: 'admission_bot', icon: 'fa-robot', tone: 'violet', title: 'Admission bot (rule-based, no AI)',
    what: 'Answers WhatsApp enquiries with your keywords (English, Telugu, Tanglish): courses, fees, syllabus, duration, timings, online/offline, placement (by graduation year), demo, location. Collects course, year, qualification and mode, then hands over to a counsellor with a follow-up. Job enquiries for your institute go to HR.',
    build: () => {
      const outcome = (v: string) => ({ field: 'answer.bot_outcome', op: 'is', value: v });
      return {
        name: 'Admission bot',
        description: 'Rule-based admission enquiries: answers, collects details, then a counsellor takes over. Keywords and answers: Workflows → Admission bot.',
        trigger: { type: 'message_received', config: { match: 'any' } },
        settings: { ...DEFAULT_SETTINGS, allowReentry: true, cooldownMinutes: 0, maxMessages: 8 },
        steps: [
          s('admission_bot', {}),
          s('paths', {}, {
            paths: [
              { id: uid(), name: 'Over to a counsellor', match: 'any', conditions: [outcome('handover'), outcome('limit')], steps: [
                s('assign', { mode: 'auto' }),
                s('follow_up', { title: 'Call {{first_name}} — {{answer.bot_reason}}', inHours: 1, type: 'call', priority: 'high' }),
                s('handoff', { to: 'owner', message: 'Thank you for contacting CodeBegun!\n\nOur admission counsellor will call you shortly and explain the course details, fees, batch timings, placement support and admission process in detail.\n\nWe look forward to connecting with you!' }),
              ] },
              { id: uid(), name: 'HR enquiry', match: 'all', conditions: [outcome('hr')], steps: [s('stop', {})] },
            ],
          }),
        ],
      };
    },
  },
  {
    key: 'welcome_brochures', icon: 'fa-file-pdf', tone: 'green', title: 'New lead: welcome + course brochures',
    what: 'Once per lead: the welcome template with a “Send me the brochures” button; when they tap it, every course brochure from Website Content goes out. Then their replies go to your admission bot.',
    build: (o) => {
      const tpl = (o?.templates || []).find(t => t.status === 'APPROVED' && /welcome/i.test(t.name));
      return {
        name: 'Welcome & course brochures',
        description: 'Every eligible new lead gets the welcome template once; a tap on its button sends all course brochures.',
        trigger: { type: 'lead_created', config: {} },
        settings: { ...DEFAULT_SETTINGS, maxMessages: 8 },
        steps: [
          s('welcome_check', { skipDuplicates: true }),
          s('send_template', tpl ? { templateId: tpl._id, values: Array.from({ length: tpl.variables }, () => '{{first_name}}') } : {}),
          s('wait_reply', { buttons: ['Send me the brochures'], timeoutHours: 72, onTimeout: 'stop', key: 'brochure_tap' }),
          s('send_media', { kind: 'document', source: 'all_courses', url: '', caption: '{{course}}' }),
          s('send_message', { text: 'Here are our course brochures, {{first_name}} 👆 Our admission team will call you shortly. Any questions meanwhile? Just reply here.' }),
        ],
      };
    },
  },
  {
    key: 'afterhours', icon: 'fa-moon', tone: 'indigo', title: 'After-hours lead',
    what: 'A lead arrives when the office is closed: reply at once on WhatsApp, ask the best time to call, then at opening assign a counsellor, add a call task and tell them.',
    build: () => ({
      name: 'After-hours lead',
      description: 'Leads that arrive outside office hours get an instant reply, and a counsellor is lined up for when the office opens.',
      trigger: { type: 'lead_created', config: { officeHours: 'outside' } },
      settings: { ...DEFAULT_SETTINGS },
      steps: [
        s('send_template', {}),
        s('ask_question', { question: 'Thanks {{first_name}}! When is the best time for our counsellor to call you?', key: 'call_time', answerType: 'buttons', options: ['Morning', 'Afternoon', 'Evening'], timeoutHours: 12, onTimeout: 'continue' }),
        s('wait_office', { afterMinutes: 0 }),
        s('assign', { mode: 'auto' }),
        s('follow_up', { title: 'Call {{first_name}} (after-hours lead) · best time: {{answer.call_time}}', inHours: 0.5, type: 'call', priority: 'high' }),
        s('notify', { to: 'owner', message: '🌙 {{name}} came in after office hours. Please call them first thing — best time: {{answer.call_time}}.' }),
      ],
    }),
  },
  {
    key: 'ooo', icon: 'fa-moon', tone: 'violet', title: 'Out-of-office reply',
    what: 'Outside office hours, reply once: “We are closed, we will reply {{next_opening}}.”',
    build: () => ({
      name: 'Out-of-office reply',
      trigger: { type: 'message_received', config: { match: 'any', officeHours: 'outside' } },
      settings: { ...DEFAULT_SETTINGS, allowReentry: true, cooldownMinutes: 720, runWhenHumanTakenOver: true },
      steps: [s('send_message', { text: 'Hi {{first_name}}, thanks for your message! 🙏 Our office is closed right now. Our team will reply {{next_opening}}.' })],
    }),
  },
  {
    key: 'welcome', icon: 'fa-hand-sparkles', tone: 'green', title: 'New lead: welcome + questions',
    what: 'Welcome template → ask key qualification questions → assign follow-up.',
    build: () => {
      const year = s('ask_question', { question: 'Which year did you (or will you) pass out?', key: 'passout_year', answerType: 'list', options: ['2023 or before', '2024', '2025', '2026', '2027 or later'], saveTo: 'passout_year', listButton: 'Choose year' });
      const course = s('ask_question', { question: 'Which course are you interested in?', key: 'course', answerType: 'buttons', options: ['Java Full Stack', 'Python Full Stack', 'Testing'], saveTo: 'course' });
      const status = s('ask_question', { question: 'Are you currently studying or working?', key: 'status', answerType: 'buttons', options: ['Studying', 'Working', 'Looking for job'] });
      const paths = s('paths', {}, { paths: [
        { id: uid(), name: 'Ready to join', match: 'any', conditions: [{ field: 'answer.status', op: 'is', value: 'Looking for job' }, { field: 'answer.passout_year', op: 'is', value: '2025' }], steps: [s('update_lead', { priority: 'hot', note: 'WhatsApp answers: {{answer.passout_year}}, {{answer.course}}, {{answer.status}}' })] },
        { id: uid(), name: 'Everyone else', match: 'all', conditions: [], steps: [s('update_lead', { priority: 'warm', note: 'WhatsApp answers: {{answer.passout_year}}, {{answer.course}}, {{answer.status}}' })] },
      ] });
      return {
        name: 'New lead: welcome + questions',
        trigger: { type: 'lead_created', config: { sources: [] } },
        settings: { ...DEFAULT_SETTINGS },
        steps: [
          s('send_template', { templateId: '', values: ['{{first_name}}'] }),
          year, course, status, paths,
          s('assign', { mode: 'auto' }),
          s('send_message', { text: 'Thank you {{first_name}}! 🙌 {{counsellor}} from our team will call you shortly.' }),
          s('follow_up', { title: 'Call {{first_name}} — answered WhatsApp questions', inHours: 1, priority: 'high' }),
        ],
      };
    },
  },
  {
    key: 'faq', icon: 'fa-comments', tone: 'blue', title: 'Keyword reply (FAQ)',
    what: 'When a message mentions “fee” or “fees”, reply with your fee details. Copy it for location, timings, syllabus…',
    build: () => ({
      name: 'Reply: fees',
      trigger: { type: 'message_received', config: { match: 'keywords', keywords: ['fee', 'fees', 'price', 'cost'], matchMode: 'contains', officeHours: 'any' } },
      settings: { ...DEFAULT_SETTINGS, allowReentry: true, cooldownMinutes: 60 },
      steps: [s('send_message', { text: 'Hi {{first_name}}! Our course fee is ₹____ (EMI available). Shall I ask a counsellor to call you with the details?' })],
    }),
  },
  {
    key: 'demo', icon: 'fa-calendar-check', tone: 'amber', title: 'Demo reminders',
    what: 'When a demo is booked: send confirmation, reminders at 1 day, 2 hours and 10 minutes before (with Meet link).',
    build: () => ({
      name: 'Demo reminders',
      trigger: { type: 'demo_booked', config: { meetingTypes: ['online_demo', 'campus_visit'] } },
      settings: { ...DEFAULT_SETTINGS },
      steps: [
        s('send_template', { templateId: '', values: ['{{first_name}}', '{{demo_time}}'] }),
        s('wait_until', { offsetMinutes: -1440 }),
        s('send_template', { templateId: '', values: ['{{first_name}}', '{{demo_time}}'] }),
        s('wait_until', { offsetMinutes: -120 }),
        s('send_template', { templateId: '', values: ['{{first_name}}', '{{demo_clock}}', '{{demo_link}}'] }),
        s('wait_until', { offsetMinutes: -10 }),
        s('send_message', { text: 'Starting in 10 minutes, {{first_name}}! Join here: {{demo_link}}' }),
      ],
    }),
  },
  {
    key: 'noshow', icon: 'fa-user-clock', tone: 'red', title: 'Demo no-show follow-up',
    what: 'If a lead misses the demo: send “Sorry we missed you” → rebook and a high-priority call task.',
    build: () => ({
      name: 'Demo no-show follow-up',
      trigger: { type: 'demo_outcome', config: { outcomes: ['no_show'] } },
      settings: { ...DEFAULT_SETTINGS, allowReentry: true },
      steps: [
        s('send_template', { templateId: '', values: ['{{first_name}}'] }),
        s('follow_up', { title: 'Missed the demo — call {{first_name}} to rebook', inHours: 2, priority: 'high' }),
        s('wait', { amount: 2, unit: 'days' }),
        s('paths', {}, { paths: [
          { id: uid(), name: 'Still no new demo', match: 'all', conditions: [{ field: 'demo.status', op: 'is', value: 'no_show' }], steps: [s('notify', { to: 'owner', message: '{{name}} missed the demo 2 days ago and has not rebooked.' })] },
        ] }),
      ],
    }),
  },
  {
    key: 'attended', icon: 'fa-graduation-cap', tone: 'green', title: 'After the demo (attended)',
    what: 'Send thank-you + brochure, then follow-up call next day.',
    build: () => ({
      name: 'After the demo',
      trigger: { type: 'demo_outcome', config: { outcomes: ['completed'] } },
      settings: { ...DEFAULT_SETTINGS, allowReentry: true },
      steps: [
        s('send_message', { text: 'Thank you for attending the demo, {{first_name}}! 🙌 Here is the course brochure.', fallbackTemplateId: '' }),
        s('send_media', { kind: 'document', url: '', caption: 'Course brochure', fileName: 'Brochure.pdf' }),
        s('follow_up', { title: 'Post-demo call: {{first_name}}', inHours: 20, priority: 'high' }),
      ],
    }),
  },
  {
    key: 'ai', icon: 'fa-wand-magic-sparkles', tone: 'violet', title: 'AI assistant',
    what: 'Answers any WhatsApp question from your knowledge sheet; hands over to a counsellor when unsure.',
    build: () => ({
      name: 'AI assistant',
      trigger: { type: 'message_received', config: { match: 'any', officeHours: 'any' } },
      settings: { ...DEFAULT_SETTINGS, allowReentry: true },
      steps: [s('ai_reply', { knowledge: 'Courses: …\nFees: …\nBatch timings: …\nDuration: …\nPlacement support: …\nAddress / Google Maps: …\nDemo booking: …' })],
    }),
  },
  {
    key: 'nurture', icon: 'fa-seedling', tone: 'green', title: 'Follow-up sequence',
    what: 'Lead moved to a stage → template next day → another after 3 days. Stops as soon as they reply.',
    build: () => ({
      name: 'Follow-up sequence',
      trigger: { type: 'stage_changed', config: { stageIds: [] } },
      settings: { ...DEFAULT_SETTINGS, stopOnReply: true },
      steps: [
        s('wait', { amount: 1, unit: 'days', officeHoursOnly: true }),
        s('send_template', { templateId: '', values: ['{{first_name}}'] }),
        s('wait', { amount: 3, unit: 'days', officeHoursOnly: true }),
        s('send_template', { templateId: '', values: ['{{first_name}}'] }),
        s('follow_up', { title: 'No reply to follow-ups — call {{first_name}}', inHours: 0 }),
      ],
    }),
  },
];

const CNA_SUB = /not\s*answer|no\s*answer|cna|not\s*pick|didn.?t\s*pick|rnr|ringing/i;
const CNA_TPL = /cna|not.?answer|no.?answer|not.?pick|missed.?call/i;
/** The CNA template's first placeholder is the name; any others start empty for the admin to fill. */
const fillValues = (o: Options | null | undefined, templateId: string) => {
  const n = o?.templates.find(t => t._id === templateId)?.variables || 0;
  return Array.from({ length: n }, (_, i) => (i === 0 ? '{{first_name}}' : ''));
};
const BROCHURES = ['Java Full Stack', 'Python Full Stack', 'Data Analytics', 'Data Science'];

const LATE_RECIPES: Recipe[] = [
  {
    key: 'cna', icon: 'fa-phone-slash', tone: 'red', title: 'Call not answered (CNA)',
    what: 'A counsellor sets Contacted → Call not answered: send your CNA template at once. If the lead is still “not answered” a day later, a call-again task goes to the counsellor.',
    build: (o) => {
      const stage = o?.stages.find(x => x.isActive && /contact/i.test(x.name));
      const subs = (o?.subStages || []).filter(x => x.isActive && stage && x.stageId === stage._id);
      const cna = subs.find(x => CNA_SUB.test(x.name));
      const ok = (o?.templates || []).filter(t => String(t.status).toUpperCase() === 'APPROVED');
      const tpl = ok.find(t => CNA_TPL.test(t.name)) || null;
      return {
        name: 'Call not answered (CNA)',
        description: 'Sends the CNA template when a counsellor marks a call as not answered, and lines up a second call the next day.',
        trigger: { type: 'stage_changed', config: { stageIds: stage ? [stage._id] : [], ...(stage && cna ? { subStages: { [stage._id]: [cna._id] } } : {}) } },
        settings: { ...DEFAULT_SETTINGS, allowReentry: true, cooldownMinutes: 720 },
        steps: [
          s('send_template', { templateId: tpl?._id || '', values: tpl ? fillValues(o, tpl._id) : ['{{first_name}}'] }),
          s('wait', { amount: 1, unit: 'days', officeHoursOnly: true }),
          s('paths', {}, { paths: [
            { id: uid(), name: 'Still not answered', match: 'all', conditions: [{ field: 'lead.sub_stage', op: 'is', value: cna?._id || '' }], steps: [
              s('follow_up', { title: 'Call {{first_name}} again — did not answer yesterday', inHours: 0, type: 'call', priority: 'high' }),
            ] },
          ] }),
        ],
      };
    },
  },
  {
    key: 'menu', icon: 'fa-file-pdf', tone: 'green', title: 'Brochure menu',
    what: 'They ask for a brochure: show a course list, send the PDF they pick, then show the list again so they can pick another — until they say that\'s all.',
    build: () => {
      const ask = s('ask_question', { question: 'Which course brochure would you like, {{first_name}}? 📄', key: 'brochure', answerType: 'list', options: [...BROCHURES, "That's all, thanks"], listButton: 'Choose course', timeoutHours: 24, onTimeout: 'stop', acceptOther: false });
      return {
        name: 'Brochure menu',
        description: 'Sends one course brochure at a time and offers the menu again after each one.',
        trigger: { type: 'message_received', config: { match: 'keywords', keywords: ['brochure', 'pdf', 'syllabus'], matchMode: 'contains', officeHours: 'any' } },
        settings: { ...DEFAULT_SETTINGS, allowReentry: true, cooldownMinutes: 60 },
        steps: [
          ask,
          s('paths', {}, { paths: [
            ...BROCHURES.map(c => ({ id: uid(), name: c, match: 'all' as const, conditions: [{ field: 'answer.brochure', op: 'is', value: c }], steps: [
              s('send_media', { kind: 'document', url: '', fileName: `${c} Brochure.pdf`, caption: `${c} — course brochure` }),
              s('goto', { targetId: ask.id, maxTimes: 5 }),
            ] })),
            { id: uid(), name: 'Done / anything else', match: 'all' as const, conditions: [], steps: [
              s('send_message', { text: 'Thank you {{first_name}}! 🙌 A counsellor will call you to help you choose.' }),
            ] },
          ] }),
        ],
      };
    },
  },
];
RECIPES.splice(1, 0, LATE_RECIPES[0]);
RECIPES.push(LATE_RECIPES[1]);
