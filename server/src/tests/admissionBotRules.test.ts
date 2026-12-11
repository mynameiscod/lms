/**
 * The admission bot's rules (services/workflow/admissionBotRules.ts): no AI, keywords only.
 * Each test is a short WhatsApp conversation.
 */
import {
  BotConfig, BotMemory, CourseFacts, DEFAULT_INTENTS, DEFAULT_MENU, DEFAULT_MESSAGES, DetailKey, freshMemory, planTurn, detect, defaultCourseKeywords,
} from '../services/workflow/admissionBotRules';

const FACTS: CourseFacts[] = [
  { key: 'java_full_stack', name: 'Java Full Stack with AI', fee: '₹35,000', duration: '145 Days', syllabus: ['HTML & CSS', 'JavaScript', 'React JS', 'Core Java', 'Spring Boot'] },
  { key: 'python_full_stack', name: 'Python Full Stack with AI', fee: '', duration: '145 Days', syllabus: [] },
  { key: 'data_science', name: 'Data Science with AI', fee: '₹40,000', duration: '145 Days', syllabus: ['Python', 'SQL', 'Machine Learning'] },
  { key: 'generative_ai_developer', name: 'Generative AI Developer', fee: '₹45,000', duration: '120 Days', syllabus: [] },
  { key: 'generative_ai', name: 'Artificial Intelligence', fee: '₹30,000', duration: '90 Days', syllabus: [] },
];
const cfg = (patch: Partial<BotConfig> = {}): BotConfig => ({
  cutoffYear: 2026, maxQuestions: 4, maxFaq: 3,
  collect: { course: true, gradYear: true, qualification: true, mode: true, name: true },
  intents: DEFAULT_INTENTS.map((i) => ({ ...i, keywords: [...i.keywords, ...(i.key === 'courses' ? [DEFAULT_MENU.courses.toLowerCase()] : [])] })),
  courses: FACTS.map((f) => ({ key: f.key, name: f.name, keywords: defaultCourseKeywords(f.key, f.name) })),
  messages: DEFAULT_MESSAGES, menu: DEFAULT_MENU, ...patch,
});
const NOW = new Date('2026-12-05T10:00:00Z');

/** Plays a conversation; returns every turn. */
function chat(lines: string[], o: { c?: BotConfig; known?: Partial<Record<DetailKey, string | number>> } = {}) {
  let memory: BotMemory = freshMemory();
  return lines.map((text) => {
    const r = planTurn({ text, memory, cfg: o.c || cfg(), facts: FACTS, known: o.known || {}, now: NOW });
    memory = r.memory;
    return r;
  });
}
const say = (r: { messages: { text: string }[] }) => r.messages.map((m) => m.text).join(' || ');

describe('Reading a message', () => {
  it('English, Telugu and Tanglish', () => {
    expect(Array.from(detect('What is the fee for Java?', cfg()).intents)).toEqual(['fees']);
    expect(detect('What is the fee for Java?', cfg()).course).toBe('java_full_stack');
    expect(detect('python fees entha', cfg()).intents.has('fees')).toBe(true);
    expect(detect('ఫీజు ఎంత', cfg()).intents.has('fees')).toBe(true);
    expect(detect('క్లాసులు ఎక్కడ', cfg()).intents.has('location')).toBe(true);
    expect(detect('naa peru Ravi, B.Tech 2025 pass out, offline kavali', cfg())).toMatchObject({ gradYear: 2025, qualification: 'B.Tech', mode: 'Offline' });
    expect(detect('I am in final year', cfg(), NOW).gradYear).toBe(2027);
    expect(detect('generative ai developer course', cfg()).course).toBe('generative_ai_developer'); // the longest name wins
    expect(detect('Do you offer data science?', cfg()).intents.has('negotiate')).toBe(false);
    expect(detect('job guarantee undha', cfg()).intents.has('placement')).toBe(true);
  });
});

describe('Conversations', () => {
  it('hi → the welcome menu', () => {
    const [r] = chat(['hi']);
    expect(r.messages[0]).toMatchObject({ kind: 'list', options: ['Courses & fees', 'Placement support', 'Job at CodeBegun', 'Talk to a counsellor'] });
    expect(r.messages[0].text).toMatch(/Welcome to CodeBegun/);
    expect(r.outcome).toBe('continue');
  });

  it('the fee without a course: asks which, then answers it and asks the next detail in the same message', () => {
    const [a, b] = chat(['what is the fee?', 'Java Full Stack with AI']);
    expect(a.messages[0]).toMatchObject({ kind: 'list' });
    expect(a.messages[0].text).toMatch(/Which course/);
    expect(b.messages).toHaveLength(1);
    expect(say(b)).toMatch(/The Java Full Stack with AI fee is ₹35,000\.\n\nWhich year did you/);
    expect(b.learned.course).toBe('java_full_stack');
  });

  it('remembers the course: "what about duration?" later uses it; a fact it does not have goes to the counsellor', () => {
    const t = chat(['python full stack fees', '2026', 'how long is it?']);
    expect(say(t[0])).toMatch(/Our counsellor will share the exact fee for Python Full Stack with AI/);
    expect(say(t[2])).toMatch(/Python Full Stack with AI runs for 145 Days/);
  });

  it('placement needs the graduation year: 2026 and later → eligible (5+ interviews), before → limited', () => {
    const late = chat(['placements?', '2026']);
    expect(say(late[0])).toMatch(/Which year did you/);
    expect(say(late[1])).toMatch(/eligible for Training \+ Placement Support.*minimum of 5\+ interviews.*until you get the right job/s);
    const early = chat(['placement support undha', 'I passed out in 2024']);
    expect(say(early[1])).toMatch(/placement support is limited/);
    expect(say(early[1])).not.toMatch(/5\+ interviews/);
    expect(say(chat(['placements?'], { c: cfg({ cutoffYear: 2024 }), known: { gradYear: 2024 } })[0])).toMatch(/eligible/);
  });

  it('a job AT CodeBegun → HR; "a job" alone → asks which', () => {
    expect(chat(['Are you hiring trainers? vacancy?'])[0].outcome).toBe('hr');
    const [a, b] = chat(['I need a job', 'Job at CodeBegun']);
    expect(a.messages[0]).toMatchObject({ kind: 'buttons', options: ['Training + placement', 'Job at CodeBegun'] });
    expect(b.outcome).toBe('hr');
    const [, c] = chat(['need job', 'Training + placement']);
    expect(say(c)).toMatch(/Which year did you/);
  });

  it('a call, a discount → straight to a counsellor', () => {
    expect(chat(['please call me'])[0]).toMatchObject({ outcome: 'handover', messages: [] });
    expect(chat(['java fee? any discount?'])[0].outcome).toBe('handover');
    expect(chat(['ఫీజు తగ్గింపు ఉందా'])[0].outcome).toBe('handover');
  });

  it('never the same answer twice: asking again goes to a counsellor', () => {
    const t = chat(['java fees', '2026', 'java fees?']);
    expect(t[2].outcome).toBe('handover');
    expect(t[2].reason).toMatch(/same again/);
  });

  it('several questions in one message → one combined answer', () => {
    const [r] = chat(['java fees and syllabus and where is the institute'], { known: { gradYear: 2026, qualification: 'B.Tech', mode: 'Online', name: 'Ravi' } });
    expect(r.messages).toHaveLength(1);
    expect(say(r)).toMatch(/₹35,000[\s\S]*covers: HTML & CSS[\s\S]*Madhapur/);
  });

  it('never asks what the lead already has; with everything known and answered → over to a counsellor', () => {
    const known = { course: 'java_full_stack', gradYear: 2026, qualification: 'B.Tech', mode: 'Offline', name: 'Ravi' };
    const [r] = chat(['fees?'], { known });
    expect(say(r)).toBe('The Java Full Stack with AI fee is ₹35,000.');
    expect(r.outcome).toBe('handover');
    expect(r.reason).toMatch(/Details collected/);
  });

  it('limits: at most N questions, at most N answers', () => {
    const t = chat(['java fees', '2026', 'B.Tech', 'online', 'Ravi Kumar'], { c: cfg({ maxQuestions: 2 }) });
    expect(t.slice(0, 3).map((x) => x.outcome)).toEqual(['continue', 'continue', 'handover']);
    expect(t[2].reason).toMatch(/Question limit/);
    const f = chat(['java fees', 'syllabus?', 'duration?', 'demo class?'], { c: cfg({ maxQuestions: 0 }) });
    expect(f[3].outcome).toBe('handover');
    expect(f[3].reason).toMatch(/More than 3 questions/);
  });

  it('collects the details one at a time, in order, and learns each', () => {
    const t = chat(['data science course details', '2027', 'B.Sc computers', 'Offline', 'my name is meena']);
    expect(t.map((x) => x.learned)).toEqual([{ course: 'data_science' }, { gradYear: 2027 }, { qualification: 'B.Sc' }, { mode: 'Offline' }, { name: 'Meena' }]);
    expect(say(t[0])).toMatch(/^Data Science with AI: 145 Days · fee ₹40,000 · covers Python, SQL, Machine Learning\./);
    expect(say(t[3])).toBe('May I know your name?'); // "Offline" was an answer, not a question
    expect(t[4].outcome).toBe('handover');
  });

  it('not understood twice → a counsellor', () => {
    const t = chat(['hello', 'asdf qwer', 'zzzz']);
    expect(t[1].messages[0].text).toMatch(/didn’t get that/);
    expect(t[2].outcome).toBe('handover');
  });
});

describe('Agentic AI (2026-12-11)', () => {
  const withAgentic = cfg({ courses: [...FACTS, { key: 'agentic_ai', name: 'Agentic AI', fee: '₹49,999', duration: '145 Days', syllabus: [] }]
    .map((f) => ({ key: f.key, name: f.name, keywords: defaultCourseKeywords(f.key, f.name) })) });
  it('is its own course in chat, not Artificial Intelligence or Generative AI Developer', () => {
    expect(detect('agentic ai course details', withAgentic).course).toBe('agentic_ai');
    expect(detect('I want to learn AI agents', withAgentic).course).toBe('agentic_ai');
    expect(detect('generative ai developer course', withAgentic).course).toBe('generative_ai_developer');
    expect(detect('artificial intelligence course', withAgentic).course).toBe('generative_ai');
  });
});
