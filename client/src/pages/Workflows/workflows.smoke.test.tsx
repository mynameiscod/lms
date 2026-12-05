/**
 * Smoke test: the Workflows list, Runs, Office hours and the builder canvas render with realistic
 * data (every recipe, every step type, nested paths) without crashing.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import WorkflowsPage from './index';
import Builder from './Builder';
import { RECIPES, newStep, STEPS, suggestRecipe, triggerSummary } from './meta';
import { StepType } from '../../api/workflowApi';

jest.mock('axios', () => ({ __esModule: true, default: { create: () => ({ interceptors: { request: { use: () => 0 } } }) } }));

const mockOptions = {
  stages: [{ _id: 's1', name: 'New', isActive: true }, { _id: 's2', name: 'Interested', isActive: true }, { _id: 's3', name: 'Contacted', isActive: true }],
  subStages: [{ _id: 'ss1', name: 'Call not answered', stageId: 's3', isActive: true }, { _id: 'ss2', name: 'Busy', stageId: 's3', isActive: true }],
  sources: ['meta_form', 'website'],
  templates: [{ _id: 't1', name: 'welcome_1', language: 'en', category: 'UTILITY', status: 'APPROVED', body: 'Hi {{1}}, welcome!', variables: 1, hasUrlButton: false },
    { _id: 't2', name: 'cna_followup', language: 'en', category: 'MARKETING', status: 'APPROVED', body: 'Hi {{1}}, we tried calling you', variables: 1, hasUrlButton: false }],
  users: [{ _id: 'u1', name: 'Asha K', role: 'TENANT_ADMIN' }],
  courses: ['Java Full Stack'],
};
// Every step type once, plus every recipe's steps, inside a paths branch too.
const allSteps = (Object.keys(STEPS) as StepType[]).filter(t => t !== 'stop').map(t => newStep(t));
const recipeSteps = RECIPES.flatMap(r => r.build().steps || []);
const paths = newStep('paths');
paths.paths![0].steps = [newStep('send_message'), newStep('wait')];
paths.paths![0].conditions = [{ field: 'lead.stage', op: 'is', value: 's1' }];
const mockWf = {
  _id: 'w1', name: 'Welcome flow', status: 'active', trigger: { type: 'lead_created', config: { sources: ['meta_form'] } },
  steps: [...allSteps, ...recipeSteps, paths, newStep('stop')],
  settings: { sendWindow: 'any', allowReentry: false, cooldownMinutes: 0, stopOnReply: false, runWhenHumanTakenOver: false, stopStageIds: [] },
  stats: { started: 3, completed: 1, stopped: 0, failed: 0 }, liveRuns: 2, problems: [{ stepId: allSteps[0].id, message: 'Step 1: Type the message' }],
};
/** What GET /:id returns in the current test. */
const mockCurrent: { wf: any } = { wf: mockWf };
const mockRun = {
  _id: 'r1', workflowId: 'w1', workflowName: 'Welcome flow', lead: { _id: 'l1', name: 'Ravi', phone: '919000000001' }, status: 'waiting', waitingFor: 'reply',
  resumeAt: '2030-01-01T00:00:00Z', currentStep: { id: 'x', number: '2', type: 'ask_question' }, answers: { year: '2025' }, test: false,
  log: [{ at: '2026-11-17T00:00:00Z', ok: true, note: 'Started' }], createdAt: '2026-11-17T00:00:00Z',
};

jest.mock('../../api/workflowApi', () => ({
  workflowApi: {
    list: async () => [{ _id: 'w1', name: 'Welcome flow', status: 'active', trigger: { type: 'message_received', config: { match: 'keywords', keywords: ['fee'] } }, stepCount: 3, stats: { started: 3, completed: 1, stopped: 0, failed: 0 }, liveRuns: 2, updatedAt: '2026-11-17' }],
    get: async () => mockCurrent.wf,
    options: async () => mockOptions,
    runs: async () => [mockRun],
    oldBots: async () => ({ qualification: true, welcomeSources: ['websiteForm'], drip: false, dripStages: [], sourceLabels: { websiteForm: 'Website form' } }),
    runsSummary: async () => ({ live: 2, completed: 5, stopped: 1, failed: 0, total: 8 }),
    control: async () => ({ enabled: true, paused: false, maxPerEnquiry: 8, enquiryResetDays: 7 }),
    botSettings: async () => ({
      cutoffYear: 2026, maxQuestions: 4, maxFaq: 3, collect: { course: true, gradYear: true, qualification: true, mode: true, name: true },
      menu: { courses: 'Courses & fees', placement: 'Placement support', hr: 'Job at CodeBegun', counsellor: 'Talk to a counsellor', training: 'Training + placement' },
      messages: { greeting: 'Hi! Welcome to CodeBegun.', placementEligible: 'minimum of 5+ interviews' },
      intents: [{ key: 'fees', label: 'Fees', keywords: ['fee', 'fees', 'ఫీజు'], response: 'The {{course}} fee is {{fee}}.', answers: true }, { key: 'hr_job', label: 'Job at CodeBegun', keywords: ['vacancy'], response: '', answers: false }],
      courses: [{ key: 'java_full_stack', name: 'Java Full Stack with AI', fee: '₹35,000', duration: '145 Days', enabled: true, keywords: [], builtIn: ['java', 'jfs'] }],
      hrUserIds: [], defaults: { messages: {}, intents: [] },
    }),
    costs: async () => ({
      days: 30, rates: { marketing: 0.86, utility: 0.13, authentication: 0.13, service: 0 },
      whatsapp: {
        total: 861.5, messages: 2400, estimated: 12, conversations: 980, perLead: 0.86, perConversation: 0.88,
        byCategory: [
          { category: 'marketing', rate: 0.86, messages: 1000, billable: 1000, estimated: 12, cost: 860 },
          { category: 'utility', rate: 0.13, messages: 50, billable: 10, estimated: 0, cost: 1.3 },
          { category: 'authentication', rate: 0.13, messages: 0, billable: 0, estimated: 0, cost: 0 },
          { category: 'service', rate: 0, messages: 1350, billable: 0, estimated: 0, cost: 0 },
        ],
        bySender: [{ sender: 'Workflows & bot', messages: 2200, cost: 861.3 }, { sender: 'Staff replies', messages: 200, cost: 0 }],
        automation: { messages: 2200, cost: 861.3, perEnquiry: 5.4 },
      },
      infrastructure: { note: 'Workflows run on your existing server — no extra cost of their own.' },
      enquiries: { whatsapp: 700, botConversations: 410, newLeads: 1000, hr: 6 },
      handover: { total: 320, reasons: [{ reason: 'Details collected and questions answered', n: 200 }, { reason: 'Asked to talk to a counsellor', n: 120 }] },
      welcome: { started: 1000, completed: 640, stopped: 300, waiting: 60, templates: 990, brochures: 3800 },
      followUps: { total: 320, completed: 250, open: 50, overdue: 20, missed: 0, cancelled: 0 },
      courses: { bot: [{ course: 'Java Full Stack with AI', n: 150 }, { course: 'Data Science with AI', n: 90 }], leads: [] },
      conversions: { enrolled: 42, rate: 4.2, costPerEnrolment: 20.51 },
    }),
    hrEnquiries: async () => [{ _id: 'h1', phone: '919000000009', name: 'Sunil', message: 'Are you hiring trainers?', status: 'new', note: '', createdAt: '2026-12-05T10:00:00Z', updatedAt: '2026-12-05T10:00:00Z' }],
    conversations: async () => [
      { phone: '919000000001', name: 'Ravi', leadId: 'l1', owner: 'WORKFLOW', workflowName: 'Admission bot', sent: 3, limit: 8, stoppedReason: '', lastMessageAt: '2026-12-05T10:00:00Z', lastPreview: 'What are the fees?' },
      { phone: '919000000002', name: 'Meena', leadId: null, owner: 'BOT_STOPPED', workflowName: '', sent: 8, limit: 8, stoppedReason: 'reached 8 automatic messages', lastMessageAt: '2026-12-05T09:00:00Z', lastPreview: 'ok' },
    ],
    settings: async () => ({ timezone: 'Asia/Kolkata', days: Object.fromEntries(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map(d => [d, { open: d !== 'sun', start: '09:30', end: '18:30' }])), holidays: [{ date: '2026-12-25', name: 'Christmas' }], openNow: false, nextOpening: 'tomorrow at 9:30 AM' }),
  },
}));

async function render(path: string) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/workflows" element={<WorkflowsPage />} />
          <Route path="/workflows/:id" element={<Builder />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  await act(async () => { await new Promise(r => setTimeout(r, 0)); });
  return { el, done: () => { act(() => root.unmount()); el.remove(); } };
}

it('lists workflows with their trigger', async () => {
  const { el, done } = await render('/workflows');
  expect(el.textContent).toContain('Welcome flow');
  expect(el.textContent).toContain('WhatsApp message received');
  expect(el.textContent).toContain('“fee”');
  // Cards, quick start and the table.
  expect(el.textContent).toContain('Total Workflows');
  expect(el.textContent).toContain('Quick Start Templates');
  expect(el.textContent).toContain('New lead at night: reply, then call when we open');
  expect(el.textContent).toContain('Your Workflows');
  // The old automatic messages, with a way to switch them off.
  expect(el.textContent).toContain('Old automatic messages');
  expect(el.textContent).toContain('WhatsApp qualification bot');
  expect(el.textContent).toContain('new leads from Website form');
  expect(el.textContent).toContain('Switch all off');
  expect(el.textContent).toContain('Call not answered → CNA template');
  done();
});

it('the CNA recipe picks Contacted → Call not answered and the CNA template it finds', () => {
  const w = RECIPES.find(r => r.key === 'cna')!.build(mockOptions as any);
  expect(w.trigger).toEqual({ type: 'stage_changed', config: { stageIds: ['s3'], subStages: { s3: ['ss1'] } } });
  expect(w.steps![0].config).toMatchObject({ templateId: 't2', values: ['{{first_name}}'] });
  expect(triggerSummary(w.trigger!, mockOptions as any)).toContain('Contacted → Call not answered');
  const menu = RECIPES.find(r => r.key === 'menu')!.build();
  const gotos = menu.steps![1].paths!.flatMap(p => p.steps).filter(x => x.type === 'goto');
  expect(gotos).toHaveLength(4);
  expect(gotos.every(g => g.config.targetId === menu.steps![0].id)).toBe(true);
});

it('opens Create New Workflow with every recipe grouped, and suggests one from a goal', async () => {
  const { el, done } = await render('/workflows');
  const btn = Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes('New workflow')) as HTMLElement;
  await act(async () => { btn.click(); });
  const dlg = document.querySelector('[role=dialog]') as HTMLElement;
  expect(dlg.textContent).toContain('Create New Workflow');
  for (const t of ['Recommended for You', 'Follow-ups & Engagement', 'Advanced & Custom']) expect(dlg.textContent).toContain(t);
  for (const r of RECIPES) expect(dlg.textContent).toContain(r.title);
  expect(dlg.textContent).toContain('Start from scratch');
  expect(suggestRecipe('follow up after 3 days')).toBe('nurture');
  expect(suggestRecipe('remind people before the demo')).toBe('demo');
  expect(suggestRecipe('reply when we are closed at night')).toBe('ooo');
  expect(suggestRecipe('zzz')).toBeNull();
  done();
});

it('shows runs and office hours', async () => {
  let r = await render('/workflows?tab=runs');
  expect(r.el.textContent).toContain('Ravi');
  expect(r.el.textContent).toContain('waiting for their reply');
  expect(r.el.textContent).toContain('Total Runs');
  expect(r.el.textContent).toContain('Last 7 days');
  r.done();
  r = await render('/workflows?tab=hours');
  expect(r.el.textContent).toContain('opens tomorrow at 9:30 AM');
  expect(r.el.textContent).toContain('Christmas');
  expect(r.el.textContent).toContain('Mon – Sat');
  expect(r.el.textContent).toContain('09:30 – 18:30');
  expect(r.el.textContent).toContain('Out-of-Office Auto Reply');
  expect(r.el.textContent).toContain('Enable Office Hours');
  r.done();
});

it('draws every step type, recipe and branch, and opens each editor', async () => {
  mockCurrent.wf = mockWf;
  const { el, done } = await render('/workflows/w1');
  expect(el.textContent).toContain('New lead arrives');
  for (const t of Object.keys(STEPS)) expect(el.textContent).toContain(STEPS[t as StepType].label);
  expect(el.textContent).toContain('A. Path A');
  expect(el.querySelectorAll('.wf-node.bad').length).toBe(1);
  // Open every card's editor.
  const cards = Array.from(el.querySelectorAll('.wf-node')) as HTMLElement[];
  for (const c of cards) await act(async () => { c.click(); });
  // And a path's conditions.
  await act(async () => { (el.querySelector('.wf-path-head') as HTMLElement).click(); });
  expect(el.textContent).toContain('Go this way when');
  expect(el.textContent).toContain('All paths join here');
  expect(el.textContent).toContain("Don't continue after this path");
  expect(el.textContent).not.toContain('Canvas');
  done();
}, 20000); // opens every card's editor one by one — slow on a busy machine

it('the Conversations tab shows conversation control and who holds each chat', async () => {
  const r = await render('/workflows?tab=conversations');
  expect(r.el.textContent).toContain('Conversation control');
  expect(r.el.textContent).toContain('Automatic messages per enquiry');
  expect(r.el.textContent).toContain('Pause everything');
  expect(r.el.textContent).toContain('Admission bot');
  expect(r.el.textContent).toContain('3 of 8');
  expect(r.el.textContent).toContain('reached 8 automatic messages');
  expect(r.el.textContent).toContain('Resume bot');
  r.done();
});

it('the Costs & usage tab', async () => {
  const r = await render('/workflows?tab=costs');
  for (const t of ['WhatsApp charges', '₹861.5', 'Cost per new lead', 'Marketing', '12 estimated', 'Who sent them', 'Tapped and got the brochures', 'Overdue', 'Why the bot handed over', 'Java Full Stack with AI', 'Infrastructure', '4.2% of new leads']) expect(r.el.textContent).toContain(t);
  r.done();
});

it('the Admission bot and HR enquiries tabs', async () => {
  let r = await render('/workflows?tab=bot');
  expect(r.el.textContent).toContain('Placement cutoff year');
  expect(r.el.textContent).toContain('What it understands and answers');
  expect(r.el.textContent).toContain('fee, fees, ఫీజు');
  expect(r.el.textContent).toContain('Java Full Stack with AI');
  expect(r.el.textContent).toContain('Try it');
  r.done();
  r = await render('/workflows?tab=hr');
  expect(r.el.textContent).toContain('HR enquiries');
  expect(r.el.textContent).toContain('Are you hiring trainers?');
  r.done();
});

it('a workflow made on the old canvas opens as steps, says so, and can be saved', async () => {
  mockCurrent.wf = { ...mockWf, _id: 'w2', name: 'Arrow flow', converted: { dropped: [{ id: 'x', type: 'notify' }], added: { gotos: 2, answerPaths: 1, stops: 0 } } };
  const { el, done } = await render('/workflows/w2');
  expect(el.textContent).toContain('made on the old canvas');
  expect(el.textContent).toContain('“by answer” Paths step');
  expect(el.textContent).toContain('1 step that nothing led to was left out');
  expect(el.textContent).toContain('Unsaved changes');
  const save = Array.from(el.querySelectorAll('button')).find(b => b.textContent === 'Save') as HTMLButtonElement;
  expect(save.disabled).toBe(false);
  done();
});

