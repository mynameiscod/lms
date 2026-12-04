import { layout, numberGraph, outputs, setOutput, removeNodes, keepOptionArrows, treeToGraph, copyGraph, reachable } from './graph';
import { WfGraph } from '../../api/workflowApi';
import { newStep } from './meta';

const g: WfGraph = {
  start: 'q',
  nodes: [
    { id: 'q', type: 'ask_question', config: { question: 'Q', key: 'k', answerType: 'buttons', options: ['Yes', 'No'] }, optionNext: { Yes: 'a' }, next: 'b' },
    { id: 'a', type: 'send_message', config: { text: 'A' }, next: 'q' },
    { id: 'b', type: 'paths', config: {}, paths: [{ id: 'p1', name: 'Hot', match: 'all', conditions: [], next: 'a' }], next: null },
    { id: 'z', type: 'stop', config: {} },
  ],
};

it('lists outputs: one per option plus Other, one per path plus Else, none for Stop', () => {
  expect(outputs(g.nodes[0]).map(o => [o.label, o.target])).toEqual([['Yes', 'a'], ['No', null], ['Other / no answer', 'b']]);
  expect(outputs(g.nodes[2]).map(o => [o.label, o.target])).toEqual([['Hot', 'a'], ['Else', null]]);
  expect(outputs(g.nodes[3])).toEqual([]);
});

it('sets and clears arrows', () => {
  let x = setOutput(g, 'q', 'o:1', 'z');
  expect(x.nodes[0].optionNext).toEqual({ Yes: 'a', No: 'z' });
  x = setOutput(x, 'q', 'o:0', null);
  expect(x.nodes[0].optionNext).toEqual({ No: 'z' });
  x = setOutput(x, 'b', 'p:p1', null);
  expect(x.nodes[2].paths![0].next).toBeNull();
  x = setOutput(x, 'b', 'next', 'z');
  expect(x.nodes[2].next).toBe('z');
});

it('removing a box removes the arrows into it and moves the start on', () => {
  const x = removeNodes(g, ['q']);
  expect(x.start).toBe('b');
  expect(x.nodes.find(n => n.id === 'a')!.next).toBeNull();
  const y = removeNodes(g, ['a']);
  expect(y.nodes[0].optionNext).toEqual({});
  expect(y.nodes.find(n => n.id === 'b')!.paths![0].next).toBeNull();
});

it('renaming an option keeps its arrow', () => {
  const before = g.nodes[0];
  const after = keepOptionArrows(before, { ...before, config: { ...before.config, options: ['Yes please', 'No'] } });
  expect(after.optionNext).toEqual({ 'Yes please': 'a' });
});

it('numbers from the start and lays every box out without overlap', () => {
  expect(numberGraph(g)).toEqual({ q: '1', a: '2', b: '3', z: '4' });
  const l = layout(g);
  const spots = l.nodes.map(n => `${n.x},${n.y}`);
  expect(new Set(spots).size).toBe(4);
  expect(l.nodes.find(n => n.id === 'q')!.y).toBe(0);
  expect(reachable(g).has('z')).toBe(false);
});

it('turns a tree into the same journey and copies a graph with new ids', () => {
  const p = newStep('paths');
  const inner = newStep('send_message');
  p.paths![0].steps = [inner];
  const tail = newStep('wait');
  const t = treeToGraph([p, tail]);
  const byId = Object.fromEntries(t.nodes.map(n => [n.id, n]));
  expect(byId[p.id].paths!.map(x => x.next)).toEqual([inner.id, tail.id]);
  expect(byId[p.id].next).toBe(tail.id);
  expect(byId[inner.id].next).toBe(tail.id);
  let n = 0;
  const c = copyGraph(g, () => `n${++n}`, { x: 100, y: 200 });
  expect(c.nodes.map(x => x.id)).toEqual(['n1', 'n2', 'n3', 'n4']);
  expect(c.first).toBe('n1');
  expect(c.nodes[0].optionNext).toEqual({ Yes: 'n2' });
  expect(Math.min(...c.nodes.map(x => x.x!))).toBe(100);
});
