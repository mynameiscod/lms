/**
 * The admission bot's brain (2026-12-05): no AI, keywords only. Pure — no database — so every rule
 * is testable on its own. admissionBot.ts loads the settings, the course facts and the memory,
 * calls planTurn() for each message, and saves / sends what it returns.
 *
 *   detect()    what a message is about (intents), and the details in it (course, year, mode…)
 *   planTurn()  one turn: answer what can be answered (all in one message), ask for the next
 *               missing detail, or hand over — within the limits
 */

export const INTENT_KEYS = [
  'greeting', 'courses', 'fees', 'syllabus', 'duration', 'timings', 'mode', 'placement', 'demo', 'location',
  'counsellor', 'negotiate', 'hr_job', 'job_general',
] as const;
export type IntentKey = typeof INTENT_KEYS[number];
/** Questions the bot answers from the facts. */
export const FAQ_INTENTS: IntentKey[] = ['courses', 'fees', 'syllabus', 'duration', 'timings', 'mode', 'placement', 'demo', 'location'];
/** Answers that need to know which course. */
const NEEDS_COURSE: IntentKey[] = ['fees', 'syllabus', 'duration'];
export const DETAIL_KEYS = ['course', 'gradYear', 'qualification', 'mode', 'name'] as const;
export type DetailKey = typeof DETAIL_KEYS[number];

export interface BotIntent { key: IntentKey; label: string; keywords: string[]; response: string }
export interface BotCourse { key: string; name: string; keywords: string[] }
export interface BotMessages {
  greeting: string; clarify: string; jobsClarify: string; hr: string;
  placementEligible: string; placementLimited: string; askName: string; askCourse: string;
  askQualification: string; askYear: string; askMode: string; noFact: string;
}
export interface BotConfig {
  cutoffYear: number; maxQuestions: number; maxFaq: number;
  collect: Record<DetailKey, boolean>;
  intents: BotIntent[];
  courses: BotCourse[];
  messages: BotMessages;
  menu: { courses: string; placement: string; hr: string; counsellor: string; training: string };
}
export interface CourseFacts { key: string; name: string; fee?: string; duration?: string; mode?: string; syllabus?: string[]; seats?: string }

/* ── Defaults (an admin changes every word in Workflows → Admission bot) ──────── */
export const DEFAULT_MENU = { courses: 'Courses & fees', placement: 'Placement support', hr: 'Job at CodeBegun', counsellor: 'Talk to a counsellor', training: 'Training + placement' };

export const DEFAULT_INTENTS: BotIntent[] = [
  { key: 'greeting', label: 'Greeting', keywords: ['hi', 'hii', 'hello', 'hey', 'hai', 'namaste', 'namaskaram', 'good morning', 'good evening', 'నమస్కారం', 'హాయ్', 'హలో'], response: '' },
  { key: 'courses', label: 'Courses', keywords: ['course', 'courses', 'training', 'program', 'programme', 'details', 'information', 'info', 'join', 'admission', 'kosam', 'nerchukovali', 'cheyali', 'కోర్సు', 'కోర్సులు', 'ట్రైనింగ్', 'వివరాలు', DEFAULT_MENU.courses.toLowerCase()],
    response: 'We offer these courses:\n{{course_list}}' },
  { key: 'fees', label: 'Fees', keywords: ['fee', 'fees', 'cost', 'price', 'amount', 'charges', 'how much', 'entha', 'enta', 'kattali', 'pay', 'ఫీజు', 'ఎంత', 'రుసుము'],
    response: 'The {{course}} fee is {{fee}}.' },
  { key: 'syllabus', label: 'Syllabus', keywords: ['syllabus', 'curriculum', 'topics', 'modules', 'content', 'what will i learn', 'em nerpistaru', 'emi nerpistaru', 'సిలబస్', 'టాపిక్స్'],
    response: '{{course}} covers: {{syllabus}}.' },
  { key: 'duration', label: 'Duration', keywords: ['duration', 'how long', 'how many days', 'how many months', 'months', 'days', 'enni rojulu', 'enni nelalu', 'ఎన్ని రోజులు', 'ఎన్ని నెలలు', 'వ్యవధి'],
    response: '{{course}} runs for {{duration}}, with 6 real-world projects and small batches of 27 students.' },
  { key: 'timings', label: 'Batch timings', keywords: ['timing', 'timings', 'batch time', 'batch timings', 'schedule', 'morning batch', 'evening batch', 'weekend', 'class time', 'samayam', 'eppudu', 'టైమింగ్స్', 'సమయం'],
    response: 'We run morning, evening and weekend batches. Our counsellor will share the current batch dates and timings that fit you.' },
  { key: 'mode', label: 'Online / offline', keywords: ['online', 'offline', 'classroom', 'mode', 'hybrid', 'direct class', 'ఆన్‌లైన్', 'ఆఫ్‌లైన్', 'ఆన్లైన్'],
    response: 'You can learn online or offline (classroom training at our Madhapur, Hyderabad centre).' },
  { key: 'placement', label: 'Placement', keywords: ['placement', 'placements', 'interview', 'interviews', 'package', 'salary', 'lpa', 'placed', 'guarantee', 'placement support', DEFAULT_MENU.placement.toLowerCase(), DEFAULT_MENU.training.toLowerCase(), 'ప్లేస్‌మెంట్'],
    response: '' },
  { key: 'demo', label: 'Demo class', keywords: ['demo', 'demo class', 'free class', 'trial', 'trial class', 'sample class', 'డెమో'],
    response: 'Yes — you can attend a free demo class. Our counsellor will book a slot that suits you.' },
  { key: 'location', label: 'Location', keywords: ['location', 'address', 'where', 'located', 'branch', 'office', 'map', 'directions', 'ekkada', 'ఎక్కడ', 'అడ్రస్', 'చిరునామా'],
    response: 'CodeBegun, Plot No.4, Flat No.102, SM Reddy Complex, Madhapur, Hyderabad, Telangana 500081. Phone: +91 63010 99587.' },
  { key: 'counsellor', label: 'Talk to a counsellor', keywords: ['call me', 'call', 'callback', 'call back', 'talk', 'speak', 'counsellor', 'counselor', 'human', 'real person', 'phone number', 'contact number', 'maatladali', 'matladali', 'కాల్', 'మాట్లాడాలి', DEFAULT_MENU.counsellor.toLowerCase()], response: '' },
  { key: 'negotiate', label: 'Discounts / negotiation', keywords: ['discount', 'any offer', 'special offer', 'concession', 'reduce', 'reduction', 'less fee', 'reduce the fee', 'scholarship', 'emi', 'installment', 'instalment', 'takkuva', 'తగ్గింపు', 'డిస్కౌంట్'], response: '' },
  { key: 'hr_job', label: 'Job at CodeBegun', keywords: ['job at codebegun', 'work at codebegun', 'work with codebegun', 'vacancy', 'vacancies', 'hiring', 'openings', 'opening', 'are you hiring', 'trainer job', 'trainer post', 'apply for job', 'career at codebegun', 'join your company', 'join your team', 'send my resume', 'job opening', DEFAULT_MENU.hr.toLowerCase()], response: '' },
  { key: 'job_general', label: 'Job (unclear)', keywords: ['job', 'jobs', 'naukri', 'udyogam', 'need job', 'looking for job', 'job kavali', 'ఉద్యోగం', 'జాబ్'], response: '' },
];

const COURSE_WORDS: Record<string, string[]> = {
  java_full_stack: ['java', 'java full stack', 'jfs', 'spring', 'spring boot', 'జావా'],
  python_full_stack: ['python', 'python full stack', 'pfs', 'django', 'పైథాన్'],
  data_science: ['data science', 'datascience', 'data scientist', 'machine learning', 'ml', 'deep learning'],
  data_analytics: ['data analytics', 'data analyst', 'analytics', 'power bi', 'excel', 'tableau'],
  generative_ai: ['generative ai', 'gen ai', 'genai', 'llm', 'artificial intelligence', 'ai course'],
  generative_ai_developer: ['generative ai developer', 'gen ai developer', 'ai developer'],
  agentic_ai: ['agentic ai', 'agentic', 'ai agents', 'ai agent'],
  fde: ['fde', 'forward deployed', 'forward deployed engineer', 'forward deployed engineering'],
};
export const defaultCourseKeywords = (key: string, name: string) => Array.from(new Set([...(COURSE_WORDS[key] || []), name.toLowerCase()]));

export const DEFAULT_MESSAGES: BotMessages = {
  greeting: 'Hi{{name_part}}! Welcome to CodeBegun. 👋\n\nThank you for contacting us. We provide industry-oriented software training to help students build their technical skills and career opportunities.\n\nHow can we help you today?',
  clarify: 'Sorry, I didn’t get that. Please choose one of these:',
  jobsClarify: 'Are you looking for training with placement support, or for a job at CodeBegun?',
  hr: 'Thank you for your interest in working with CodeBegun! 🙏 Our HR team will contact you. You can also email your resume to hr@codebegun.com.',
  placementEligible: 'Since you graduate in {{year}}, you are eligible for Training + Placement Support. We provide placement support with a minimum of 5+ interviews — the maximum is in your hands: until you get the right job, we keep providing placement opportunities. (Placement support depends on completing the course and its assessments.)',
  placementLimited: 'Training is fully available for you. For graduates before {{cutoff}}, placement support is limited and there are fewer job opportunities than for recent graduates, so we cannot promise the same placement support. Our counsellor can guide you on the best path.',
  askName: 'May I know your name?',
  askCourse: 'Which course are you interested in?',
  askQualification: 'What is your qualification? (e.g. B.Tech, B.Sc, MCA, Degree)',
  askYear: 'Which year did you (or will you) graduate?',
  askMode: 'Do you prefer online or offline (classroom) training?',
  noFact: 'Our counsellor will share the exact {{what}} for {{course}} on the call.',
};

/* ── Reading a message ───────────────────────────────────────────────────── */
export const norm = (s: string) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const LATIN = /^[a-z0-9 ]+$/;
/** A keyword is in the text: whole words for latin words (a 4+ letter word may be the start: "placements"), anywhere for Telugu. */
export function hasKeyword(text: string, kw: string): boolean {
  const t = ` ${norm(text)} `;
  const k = norm(kw);
  if (!k) return false;
  if (!LATIN.test(k)) return t.includes(k);
  if (t.includes(` ${k} `)) return true;
  return k.length >= 4 && !k.includes(' ') && new RegExp(` ${k}[a-z]{0,3} `).test(t);
}

const QUALIFICATIONS: [RegExp, string][] = [
  [/\bb\s?\.?\s?tech\b|\bbtech\b/, 'B.Tech'], [/\bm\s?\.?\s?tech\b|\bmtech\b/, 'M.Tech'], [/\bb\s?\.?\s?e\b(?!\w)/, 'B.E'],
  [/\bmca\b/, 'MCA'], [/\bbca\b/, 'BCA'], [/\bb\s?\.?\s?sc\b|\bbsc\b/, 'B.Sc'], [/\bm\s?\.?\s?sc\b|\bmsc\b/, 'M.Sc'],
  [/\bb\s?\.?\s?com\b|\bbcom\b/, 'B.Com'], [/\bmba\b/, 'MBA'], [/\bbba\b/, 'BBA'], [/\bdiploma\b/, 'Diploma'],
  [/\bdegree\b/, 'Degree'], [/\binter(mediate)?\b|\b12th\b/, 'Intermediate'], [/\bb\s?\.?\s?a\b(?!\w)/, 'B.A'], [/\bpg\b|\bpost graduat/, 'Post-graduate'],
];

export interface Detected {
  intents: Set<IntentKey>;
  course?: string; gradYear?: number; mode?: 'Online' | 'Offline'; qualification?: string;
}
export function detect(text: string, cfg: BotConfig, now = new Date()): Detected {
  const d: Detected = { intents: new Set() };
  for (const it of cfg.intents) if (it.keywords.some((k) => hasKeyword(text, k))) d.intents.add(it.key);
  // A job at CodeBegun is not "a job" in general.
  if (d.intents.has('hr_job')) d.intents.delete('job_general');
  // The longest matching course name wins ("generative ai developer" over "generative ai").
  let best = 0;
  for (const c of cfg.courses) for (const k of c.keywords) if (norm(k).length > best && hasKeyword(text, k)) { best = norm(k).length; d.course = c.key; }
  const t = norm(text);
  const y = /\b(19[89]\d|20[0-4]\d)\b/.exec(t);
  if (y) d.gradYear = Number(y[1]);
  else {
    // "final year" / "3rd year": the year they finish (an academic year ends around June).
    const base = now.getFullYear() + (now.getMonth() >= 6 ? 1 : 0);
    if (/\bfinal year\b|\b4th year\b|\bfourth year\b|\blast year of\b/.test(t)) d.gradYear = base;
    else if (/\b3rd year\b|\bthird year\b/.test(t)) d.gradYear = base + 1;
    else if (/\b2nd year\b|\bsecond year\b/.test(t)) d.gradYear = base + 2;
  }
  if (/\boffline\b|\bclassroom\b|\bdirect\b|ఆఫ్‌లైన్/.test(t)) d.mode = 'Offline';
  else if (/\bonline\b|ఆన్‌లైన్|ఆన్లైన్/.test(t)) d.mode = 'Online';
  for (const [re, label] of QUALIFICATIONS) if (re.test(t)) { d.qualification = label; break; }
  return d;
}

/* ── The memory one conversation keeps ───────────────────────────────────── */
export interface BotMemory {
  name?: string; course?: string; gradYear?: number; qualification?: string; mode?: string;
  awaiting?: DetailKey | 'jobs' | null;
  pending: IntentKey[];
  answered: string[];
  questions: number; faqCount: number; unclear: number; turns: number;
  intents: IntentKey[];
}
export const freshMemory = (): BotMemory => ({ pending: [], answered: [], questions: 0, faqCount: 0, unclear: 0, turns: 0, intents: [], awaiting: null });

export type Outcome = 'continue' | 'handover' | 'hr';
export interface BotMessage { kind: 'text' | 'list' | 'buttons'; text: string; options?: string[]; button?: string }
export interface TurnResult { messages: BotMessage[]; memory: BotMemory; outcome: Outcome; reason: string; learned: Partial<Record<DetailKey, string | number>> }

const fill = (t: string, v: Record<string, string | number | undefined>) => t.replace(/\{\{(\w+)\}\}/g, (_, k) => (v[k] == null ? '' : String(v[k])));

/**
 * One message from the student → what the bot says and does. `known` = what the lead already has,
 * so the bot never asks for it again.
 */
export function planTurn(input: { text: string; memory: BotMemory; cfg: BotConfig; facts: CourseFacts[]; known: Partial<Record<DetailKey, string | number>>; now?: Date }): TurnResult {
  const { text, cfg, facts } = input;
  const now = input.now || new Date();
  const m: BotMemory = { ...freshMemory(), ...input.memory, pending: [...(input.memory.pending || [])], answered: [...(input.memory.answered || [])], intents: [...(input.memory.intents || [])] };
  m.turns++;
  const d = detect(text, cfg, now);
  const learned: TurnResult['learned'] = {};
  const factsOf = (key?: string) => facts.find((f) => f.key === key);
  const courseName = (key?: string) => factsOf(key)?.name || cfg.courses.find((c) => c.key === key)?.name || '';
  const value = (k: DetailKey) => (m as any)[k] ?? input.known[k];
  const set = (k: DetailKey, v: string | number) => { (m as any)[k] = v; learned[k] = v; };
  m.intents = Array.from(new Set([...m.intents, ...Array.from(d.intents)])).slice(-30);

  // 1. Details: the answer to the question asked, and anything else they mentioned.
  const awaiting = m.awaiting;
  m.awaiting = null;
  const onlyDetail = !Array.from(d.intents).some((i) => i !== 'greeting');
  if (d.course) set('course', d.course);
  else if (awaiting === 'course') {
    const n = Number(norm(text));
    const list = coursesForMenu(cfg, facts);
    if (Number.isInteger(n) && n >= 1 && n <= list.length) set('course', list[n - 1].key);
  }
  if (d.gradYear) set('gradYear', d.gradYear);
  if (d.mode) set('mode', d.mode);
  if (d.qualification) set('qualification', d.qualification);
  else if (awaiting === 'qualification' && onlyDetail && norm(text).length >= 2 && norm(text).length <= 40) set('qualification', String(text).trim().slice(0, 40));
  if (awaiting === 'name' && onlyDetail && !d.course) {
    const nm = String(text).trim().replace(/^(my name is|i am|im|this is|naa peru|na peru)\s+/i, '');
    if (/^[\p{L} .'-]{2,40}$/u.test(nm) && nm.split(/\s+/).length <= 4) set('name', nm.replace(/\b\p{L}/gu, (c) => c.toUpperCase()));
  }
  const gotAnswer = !!awaiting && awaiting !== 'jobs' && (learned as any)[awaiting] != null;
  // "Offline" in answer to "online or offline?" is an answer, not a question about modes.
  if (gotAnswer && awaiting === 'mode') d.intents.delete('mode');

  // 2. A job at CodeBegun → HR. "A job" alone → ask which they mean.
  if (d.intents.has('hr_job') && !d.intents.has('placement')) return { messages: [{ kind: 'text', text: cfg.messages.hr }], memory: m, outcome: 'hr', reason: 'Asked about a job at CodeBegun', learned };
  if (d.intents.has('job_general') && !d.intents.has('placement') && !d.intents.has('courses')) {
    if (awaiting === 'jobs') return { messages: [], memory: m, outcome: 'handover', reason: 'Job enquiry still unclear', learned };
    m.awaiting = 'jobs';
    return { messages: [{ kind: 'buttons', text: cfg.messages.jobsClarify, options: [cfg.menu.training, cfg.menu.hr] }], memory: m, outcome: 'continue', reason: 'Asked: training or a job at CodeBegun?', learned };
  }

  // 3. They want a person, or to bargain.
  if (d.intents.has('negotiate')) return { messages: [], memory: m, outcome: 'handover', reason: 'Asked about discounts / fee negotiation', learned };
  if (d.intents.has('counsellor')) return { messages: [], memory: m, outcome: 'handover', reason: 'Asked to talk to a counsellor', learned };

  // 4. Answers — everything answerable in one message, nothing twice.
  const wanted: IntentKey[] = Array.from(new Set([...m.pending, ...FAQ_INTENTS.filter((i) => d.intents.has(i))]));
  const course = value('course') as string | undefined;
  const year = value('gradYear') as number | undefined;
  const answers: string[] = [];
  const stillPending: IntentKey[] = [];
  let repeats = 0;
  let need: DetailKey | null = null;
  for (const it of wanted) {
    if (NEEDS_COURSE.includes(it) && !course) { stillPending.push(it); need = need || 'course'; continue; }
    if (it === 'placement' && !year) { stillPending.push(it); need = need || 'gradYear'; continue; }
    const key = `${it}:${NEEDS_COURSE.includes(it) || it === 'placement' ? course || year || '' : ''}`;
    if (m.answered.includes(key)) { repeats++; continue; }
    const a = answerFor(it, { cfg, facts: factsOf(course), courseName: courseName(course), year, allCourses: coursesForMenu(cfg, facts), specific: !!d.course });
    if (a) { answers.push(a); m.answered.push(key); }
  }
  m.pending = stillPending;
  if (answers.length) {
    m.faqCount++;
    if (m.faqCount > cfg.maxFaq) return { messages: [], memory: m, outcome: 'handover', reason: `More than ${cfg.maxFaq} questions — a counsellor explains the rest`, learned };
  }
  if (!answers.length && repeats && !need && !gotAnswer) return { messages: [], memory: m, outcome: 'handover', reason: 'Asked the same again — a counsellor explains in detail', learned };

  // 5. The next missing detail (never one the lead already has), within the question limit.
  // Order: course, graduation year, qualification, mode, then name.
  if (!need) need = DETAIL_KEYS.find((k) => cfg.collect[k] && value(k) == null) || null;
  const messages: BotMessage[] = [];
  const answerText = answers.join('\n\n');
  const asked = need && m.questions < cfg.maxQuestions ? need : null;
  const firstName = String(value('name') || '').split(/\s+/)[0];

  // Nothing to answer, nothing learned, nothing waiting on a detail: greet (first time) or ask them to choose.
  if (!answers.length && !gotAnswer && !Object.keys(learned).length && !stillPending.length) {
    if (m.turns === 1 || (d.intents.has('greeting') && m.turns <= 2)) {
      return { messages: [{ kind: 'list', text: fill(cfg.messages.greeting, { name_part: firstName ? ` ${firstName}` : '' }), options: [cfg.menu.courses, cfg.menu.placement, cfg.menu.hr, cfg.menu.counsellor], button: 'Choose' }], memory: m, outcome: 'continue', reason: 'Greeted', learned };
    }
    m.unclear++;
    if (m.unclear >= 2) return { messages: [], memory: m, outcome: 'handover', reason: 'Could not understand the message twice', learned };
    return { messages: [{ kind: 'list', text: cfg.messages.clarify, options: [cfg.menu.courses, cfg.menu.placement, cfg.menu.hr, cfg.menu.counsellor], button: 'Choose' }], memory: m, outcome: 'continue', reason: 'Not understood — asked to choose', learned };
  }

  if (asked) {
    m.awaiting = asked;
    m.questions++;
    if (asked === 'course') {
      const list = coursesForMenu(cfg, facts);
      const q = cfg.messages.askCourse;
      messages.push(list.length <= 10
        ? { kind: 'list', text: answerText ? `${answerText}\n\n${q}` : q, options: list.map((c) => menuLabel(c.name)), button: 'Courses' }
        : { kind: 'text', text: `${answerText ? `${answerText}\n\n` : ''}${q}\n${list.map((c, i) => `${i + 1}. ${c.name}`).join('\n')}` });
    } else if (asked === 'mode') {
      messages.push({ kind: 'buttons', text: answerText ? `${answerText}\n\n${cfg.messages.askMode}` : cfg.messages.askMode, options: ['Online', 'Offline'] });
    } else {
      const q = asked === 'gradYear' ? cfg.messages.askYear : asked === 'qualification' ? cfg.messages.askQualification : cfg.messages.askName;
      messages.push({ kind: 'text', text: answerText ? `${answerText}\n\n${q}` : q });
    }
    return { messages, memory: m, outcome: 'continue', reason: answers.length ? `Answered ${answers.length}, asked for ${asked}` : `Asked for ${asked}`, learned };
  }

  if (answerText) messages.push({ kind: 'text', text: answerText });
  // Everything needed is known (or no questions are left): over to a counsellor.
  const missing = DETAIL_KEYS.filter((k) => cfg.collect[k] && value(k) == null);
  if (!missing.length || m.questions >= cfg.maxQuestions) {
    return { messages, memory: m, outcome: 'handover', reason: missing.length ? 'Question limit reached — over to a counsellor' : 'Details collected and questions answered', learned };
  }
  return { messages, memory: m, outcome: 'continue', reason: answers.length ? `Answered ${answers.length}` : 'Noted their details', learned };
}

/** A list row shows 24 characters: "Python Full Stack with AI" → "Python Full Stack". */
export function menuLabel(name: string): string {
  if (name.length <= 24) return name;
  const short = name.replace(/\s+(with|&)\s+AI$/i, '').replace(/\s*\([^)]*\)\s*$/, '');
  return (short.length <= 24 ? short : `${short.slice(0, 23).trim()}…`);
}

function coursesForMenu(cfg: BotConfig, facts: CourseFacts[]): { key: string; name: string }[] {
  const byKey = new Map(facts.map((f) => [f.key, f.name]));
  return cfg.courses.map((c) => ({ key: c.key, name: byKey.get(c.key) || c.name })).slice(0, 10);
}

function answerFor(it: IntentKey, x: { cfg: BotConfig; facts?: CourseFacts; courseName: string; year?: number; allCourses: { name: string }[]; specific?: boolean }): string {
  const r = x.cfg.intents.find((i) => i.key === it)?.response || '';
  const f = x.facts;
  const noFact = (what: string) => fill(x.cfg.messages.noFact, { what, course: x.courseName });
  switch (it) {
    case 'placement':
      return x.year && x.year >= x.cfg.cutoffYear ? fill(x.cfg.messages.placementEligible, { year: x.year, cutoff: x.cfg.cutoffYear }) : fill(x.cfg.messages.placementLimited, { year: x.year, cutoff: x.cfg.cutoffYear });
    case 'fees': return f?.fee ? fill(r, { course: x.courseName, fee: f.fee }) : noFact('fee');
    case 'duration': return f?.duration ? fill(r, { course: x.courseName, duration: f.duration }) : noFact('duration');
    case 'syllabus': return f?.syllabus?.length ? fill(r, { course: x.courseName, syllabus: f.syllabus.slice(0, 12).join(', ') }) : noFact('syllabus');
    case 'courses':
      // "Data science course details": about that course; "which courses?": the list.
      if (x.specific && f) {
        const bits = [f.duration && `${f.duration}`, f.fee && `fee ${f.fee}`, f.syllabus?.length && `covers ${f.syllabus.slice(0, 8).join(', ')}`].filter(Boolean);
        return `${x.courseName}${bits.length ? `: ${bits.join(' · ')}` : ''}. 6 real-world projects, small batches of 27, online or offline.`;
      }
      return fill(r, { course_list: x.allCourses.map((c, i) => `${i + 1}. ${c.name}`).join('\n') });
    default: return fill(r, { course: x.courseName });
  }
}
