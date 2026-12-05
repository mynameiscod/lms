import { branchByAnswer, answerPathsAfter, numberSteps } from './tree';
import { Step } from '../../api/workflowApi';

let n = 0;
const uid = () => `id${++n}`;
const question = (options: string[]): Step => ({ id: 'q', type: 'ask_question', config: { question: 'Which course?', key: 'course', answerType: 'list', options } });

it('makes a Paths step right after the question with one path per option', () => {
  const steps: Step[] = [question(['Java', 'Python', '']), { id: 'thanks', type: 'send_message', config: { text: 'Thanks' } }];
  const r = branchByAnswer(steps, 'q', uid);
  expect(r.steps.map(s => s.type)).toEqual(['ask_question', 'paths', 'send_message']);
  const ps = r.steps[1].paths!;
  expect(ps.map(p => p.name)).toEqual(['Java', 'Python']);
  expect(ps[0].conditions).toEqual([{ field: 'answer.course', op: 'is', value: 'Java' }]);
  expect(r.pathsId).toBe(r.steps[1].id);
  expect(answerPathsAfter(r.steps, 'q')!.id).toBe(r.pathsId);
});

it('run again after adding an option: only the new option gets a path, built paths stay, "everyone else" stays last', () => {
  const first = branchByAnswer([question(['Java', 'Python'])], 'q', uid).steps;
  // Build something inside Java's path, and add an "everyone else" path.
  const built: Step[] = first.map(s => (s.type === 'paths' ? {
    ...s,
    paths: [
      { ...s.paths![0], steps: [{ id: 'pdf', type: 'send_media', config: { url: 'https://x.test/j.pdf' } }] },
      s.paths![1],
      { id: 'else', name: 'Everyone else', match: 'all', conditions: [], steps: [] },
    ],
  } : s));
  const withNew = built.map(s => (s.id === 'q' ? { ...s, config: { ...s.config, options: ['Java', 'Python', 'Testing'] } } : s));
  const r = branchByAnswer(withNew, 'q', uid);
  const ps = r.steps[1].paths!;
  expect(ps.map(p => p.name)).toEqual(['Java', 'Python', 'Testing', 'Everyone else']);
  expect(ps[0].steps[0].id).toBe('pdf');
  // Nothing new: unchanged.
  expect(branchByAnswer(r.steps, 'q', uid).steps).toBe(r.steps);
});

it('works for a question inside a branch, and numbers the new steps', () => {
  const steps: Step[] = [{ id: 'p', type: 'paths', config: {}, paths: [{ id: 'pa', name: 'A', match: 'all', conditions: [], steps: [question(['Yes', 'No'])] }] }];
  const r = branchByAnswer(steps, 'q', uid);
  const inner = r.steps[0].paths![0].steps;
  expect(inner.map(s => s.type)).toEqual(['ask_question', 'paths']);
  expect(numberSteps(r.steps)[inner[1].id]).toBe('1A.2');
});
