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
import { numberSteps } from './tree';

// React Flow is ESM-only (Jest cannot load it): a stand-in canvas lists the boxes as buttons.
jest.mock('./Canvas', () => ({
  __esModule: true,
  default: (p: any) => (
    <div data-testid="canvas">
      <button data-node="__trigger" onClick={() => p.onSelect('__trigger')}>{p.trigger.label}</button>
      {p.graph.nodes.map((n: any) => <button key={n.id} data-node={n.id} className={p.problems[n.id] ? 'bad' : ''} onClick={() => p.onSelect(n.id)}>{p.numbers[n.id]}</button>)}
    </div>
  ),
}));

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
const mockGraphWf = {
  ...mockWf, _id: 'w2', name: 'Arrow flow', steps: [], format: 'graph',
  graph: {
    start: 'q',
    nodes: [
      { id: 'q', type: 'ask_question', config: { question: 'Which brochure?', key: 'b', answerType: 'list', options: ['Java', 'Python'] }, optionNext: { Java: 'm1' }, next: null },
      { id: 'm1', type: 'send_media', config: { kind: 'document', url: 'https://x.test/j.pdf' }, next: 'q' },
      { id: 'p', type: 'paths', config: {}, paths: [{ id: 'pa', name: 'Hot', match: 'all', conditions: [], next: null }], next: null },
    ],
  },
  problems: [],
};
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

it('draws every step type, recipe and branch in the list view, and opens each editor', async () => {
  localStorage.setItem('wf.builder.view', 'list');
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
  done();
}, 20000); // opens every card's editor one by one — slow on a busy machine

it('the canvas view shows every box of an older workflow and edits it as boxes and arrows', async () => {
  localStorage.setItem('wf.builder.view', 'canvas');
  mockCurrent.wf = mockWf;
  const { el, done } = await render('/workflows/w1');
  await act(async () => { await new Promise(r => setTimeout(r, 0)); });
  const canvas = el.querySelector('[data-testid=canvas]') as HTMLElement;
  expect(canvas).toBeTruthy();
  const boxes = Array.from(canvas.querySelectorAll('button[data-node]')) as HTMLElement[];
  // trigger + every step of the tree, inner path steps included
  expect(boxes.length).toBe(1 + Object.keys(numberSteps(mockWf.steps as any)).length);
  expect(canvas.querySelectorAll('button.bad').length).toBe(1);
  expect(el.textContent).toContain('Made in the list view');
  for (const b of boxes) await act(async () => { b.click(); });
  // The Paths box lists its paths; a path opens its conditions.
  const pathsBox = boxes.find(b => b.dataset.node === (mockWf.steps as any[]).find(x => x.type === 'paths').id)!;
  await act(async () => { pathsBox.click(); });
  expect(el.textContent).toContain('the Else arrow is taken');
  await act(async () => { (el.querySelector('.wf-path-btn') as HTMLElement).click(); });
  expect(el.textContent).toContain('Go this way when');
  // A normal box shows where it goes.
  await act(async () => { boxes[1].click(); });
  expect(el.textContent).toContain('Where it goes');
  done();
}, 20000);

it('the list view of an arrow workflow shows each step with where each output goes', async () => {
  localStorage.setItem('wf.builder.view', 'list');
  mockCurrent.wf = mockGraphWf;
  const { el, done } = await render('/workflows/w2');
  expect(el.textContent).toContain('Starts at');
  expect(el.textContent).toContain('1. Ask a question');
  expect(el.textContent).toContain('Other / no answer');
  expect(el.textContent).toContain('Else');
  expect(el.textContent).toContain('not connected'); // the Paths box nothing leads to
  const java = Array.from(el.querySelectorAll('select[aria-label]')).find(x => x.getAttribute('aria-label')!.endsWith(': Java')) as HTMLSelectElement;
  expect(java.value).toBe('m1');
  done();
});
