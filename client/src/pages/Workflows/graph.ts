import { GNode, GPath, WfGraph, Step, StepType } from '../../api/workflowApi';

/*
 * Boxes and arrows on the client (server: services/workflow/graph.ts). Pure helpers for the canvas
 * and the list view of a graph workflow: numbering, layout, outputs and editing arrows.
 */

/** Steps with no way out. */
export const ENDS: StepType[] = ['stop', 'handoff'];
/** Steps that pause the person (a loop through one of them is fine). */
export const PAUSES: StepType[] = ['ask_question', 'wait', 'wait_until', 'wait_office', 'run_workflow'];

export const NODE_W = 264;
/** The WHEN box on the canvas (not a step: its arrow sets the first step). */
export const TRIGGER_ID = '__trigger';
const GAP_X = 56, GAP_Y = 96, BASE_H = 104, OUTS_H = 34;

/** One output of a box: its handle id, its label, where it goes. */
export interface Output { handle: string; label: string; target: string | null; kind: 'next' | 'path' | 'option' }

export const optionsOf = (n: GNode): string[] =>
  n.type === 'ask_question' && n.config?.answerType !== 'text'
    ? (Array.isArray(n.config?.options) ? n.config.options : []).map((o: any) => String(o || '').trim()).filter(Boolean)
    : [];

/** Every output of a box, in the order shown under it. */
export function outputs(n: GNode): Output[] {
  if (ENDS.includes(n.type)) return [];
  const out: Output[] = [];
  if (n.type === 'paths') {
    (n.paths || []).forEach(p => out.push({ handle: `p:${p.id}`, label: p.name, target: p.next ?? null, kind: 'path' }));
    out.push({ handle: 'next', label: 'Else', target: n.next ?? null, kind: 'next' });
    return out;
  }
  const opts = optionsOf(n);
  if (opts.length) {
    opts.forEach((o, i) => out.push({ handle: `o:${i}`, label: o, target: n.optionNext?.[o] ?? null, kind: 'option' }));
    out.push({ handle: 'next', label: 'Other / no answer', target: n.next ?? null, kind: 'next' });
    return out;
  }
  out.push({ handle: 'next', label: n.type === 'goto' ? 'After the limit' : 'Then', target: n.next ?? null, kind: 'next' });
  return out;
}

/** Point one output of a box at `target` (null = end there). */
export function setOutput(g: WfGraph, nodeId: string, handle: string, target: string | null): WfGraph {
  return {
    ...g,
    nodes: g.nodes.map(n => {
      if (n.id !== nodeId) return n;
      if (handle === 'next') return { ...n, next: target };
      if (handle.startsWith('p:')) return { ...n, paths: (n.paths || []).map(p => (p.id === handle.slice(2) ? { ...p, next: target } : p)) };
      if (handle.startsWith('o:')) {
        const opt = optionsOf(n)[Number(handle.slice(2))];
        if (!opt) return n;
        const optionNext = { ...(n.optionNext || {}) };
        if (target) optionNext[opt] = target; else delete optionNext[opt];
        return { ...n, optionNext };
      }
      return n;
    }),
  };
}

/** Remove boxes and every arrow into them. The first step moves on to what the removed one led to. */
export function removeNodes(g: WfGraph, ids: string[]): WfGraph {
  const gone = new Set(ids);
  const clear = (t?: string | null) => (t && gone.has(t) ? null : t ?? null);
  const byId = new Map(g.nodes.map(n => [n.id, n]));
  let start = g.start;
  for (let i = 0; start && gone.has(start) && i < g.nodes.length; i++) start = byId.get(start)?.next ?? null;
  return {
    start: start && !gone.has(start) ? start : g.nodes.find(n => !gone.has(n.id))?.id ?? null,
    nodes: g.nodes.filter(n => !gone.has(n.id)).map(n => ({
      ...n,
      next: clear(n.next),
      paths: n.paths?.map(p => ({ ...p, next: clear(p.next) })),
      optionNext: n.optionNext ? Object.fromEntries(Object.entries(n.optionNext).filter(([, t]) => t && !gone.has(t))) : undefined,
      config: n.type === 'goto' && gone.has(n.config?.targetId) ? { ...n.config, targetId: '' } : n.config,
    })),
  };
}

/** A question's options were renamed / reordered: keep each option's arrow with it (by position). */
export function keepOptionArrows(before: GNode, after: GNode): GNode {
  const was = optionsOf(before), now = optionsOf(after);
  if (!before.optionNext || (was.join('\u0000') === now.join('\u0000'))) return after;
  const optionNext: Record<string, string | null> = {};
  now.forEach((o, i) => {
    const t = before.optionNext?.[o] ?? (was[i] !== undefined ? before.optionNext?.[was[i]] : undefined);
    if (t) optionNext[o] = t;
  });
  return { ...after, optionNext };
}

/** Numbers 1, 2, 3… in the order a person meets the boxes from the start (same as the server). */
export function numberGraph(g: WfGraph): Record<string, string> {
  const byId = new Map(g.nodes.map(n => [n.id, n]));
  const out: Record<string, string> = {};
  let k = 0;
  const queue = g.start && byId.has(g.start) ? [g.start] : [];
  while (queue.length) {
    const id = queue.shift()!;
    if (out[id]) continue;
    out[id] = String(++k);
    const n = byId.get(id)!;
    const ts = [...(n.type === 'ask_question' && n.optionNext ? Object.values(n.optionNext) : []), ...(n.paths || []).map(p => p.next), n.next, ...(n.type === 'goto' ? [n.config?.targetId] : [])];
    ts.forEach(t => { if (t && byId.has(t) && !out[t]) queue.push(t); });
  }
  g.nodes.forEach(n => { if (!out[n.id]) out[n.id] = String(++k); });
  return out;
}

/** Boxes in number order (for the list view and the editors). */
export function ordered(g: WfGraph): GNode[] {
  const nums = numberGraph(g);
  return [...g.nodes].sort((a, b) => Number(nums[a.id]) - Number(nums[b.id]));
}

const heightOf = (n: GNode) => BASE_H + (outputs(n).length > 1 ? OUTS_H : 0);
/** Boxes with many outputs are wider, so each option / path label stays readable. */
export const widthOf = (n: GNode) => { const k = outputs(n).length; return k > 2 ? Math.max(NODE_W, k * 92) : NODE_W; };

/**
 * Lay boxes out top to bottom: each box one row below the first box that leads to it (breadth
 * first from the start), boxes of a row side by side and centred. `onlyMissing` keeps boxes that
 * already have a place where they are.
 */
export function layout(g: WfGraph, onlyMissing = false): WfGraph {
  if (onlyMissing && g.nodes.every(n => Number.isFinite(n.x) && Number.isFinite(n.y))) return g;
  const byId = new Map(g.nodes.map(n => [n.id, n]));
  const depth = new Map<string, number>();
  const queue: string[] = [];
  if (g.start && byId.has(g.start)) { depth.set(g.start, 0); queue.push(g.start); }
  while (queue.length) {
    const id = queue.shift()!;
    const d = depth.get(id)!;
    outputs(byId.get(id)!).forEach(o => { if (o.target && byId.has(o.target) && !depth.has(o.target)) { depth.set(o.target, d + 1); queue.push(o.target); } });
  }
  let maxD = Math.max(-1, ...Array.from(depth.values()));
  g.nodes.forEach(n => { if (!depth.has(n.id)) depth.set(n.id, ++maxD); });
  const rows = new Map<number, GNode[]>();
  g.nodes.forEach(n => { const d = depth.get(n.id)!; rows.set(d, [...(rows.get(d) || []), n]); });
  const pos = new Map<string, { x: number; y: number }>();
  let y = 0;
  Array.from(rows.keys()).sort((a, b) => a - b).forEach(d => {
    const row = rows.get(d)!;
    const width = row.reduce((w, n) => w + widthOf(n), 0) + (row.length - 1) * GAP_X;
    let x = -width / 2;
    row.forEach(n => { pos.set(n.id, { x: Math.round(x), y }); x += widthOf(n) + GAP_X; });
    y += Math.max(...row.map(heightOf)) + GAP_Y;
  });
  return {
    ...g,
    nodes: g.nodes.map(n => (onlyMissing && Number.isFinite(n.x) && Number.isFinite(n.y) ? n : { ...n, ...pos.get(n.id)! })),
  };
}

/** The boxes as Step[] (paths without inner steps) so the step editors can be reused. */
export function asSteps(g: WfGraph): Step[] {
  return ordered(g).map(n => ({ id: n.id, type: n.type, config: n.config, ...(n.paths ? { paths: n.paths.map(p => ({ ...p, steps: [] })) } : {}) }));
}
export const asStep = (n: GNode): Step => ({ id: n.id, type: n.type, config: n.config, ...(n.paths ? { paths: n.paths.map(p => ({ ...p, steps: [] })) } : {}) });

/** A step from the editor back onto its box (config, path names/conditions), keeping its arrows. */
export function fromStep(n: GNode, s: Step): GNode {
  const paths: GPath[] | undefined = s.paths ? s.paths.map(p => ({ id: p.id, name: p.name, match: p.match, conditions: p.conditions, next: n.paths?.find(x => x.id === p.id)?.next ?? null })) : n.paths;
  return keepOptionArrows(n, { ...n, config: s.config, paths });
}

/**
 * Another workflow's boxes copied in with new ids (arrows inside the copy kept), placed with their
 * top-left box at `at`. Returns the copy and its first box.
 */
export function copyGraph(src: WfGraph, uid: () => string, at: { x: number; y: number }): { nodes: GNode[]; first: string | null } {
  const laid = layout(src, true);
  const ids = new Map(laid.nodes.map(n => [n.id, uid()]));
  const map = (t?: string | null) => (t ? ids.get(t) ?? null : null);
  const minX = Math.min(...laid.nodes.map(n => n.x || 0)), minY = Math.min(...laid.nodes.map(n => n.y || 0));
  const nodes = laid.nodes.map(n => ({
    ...n,
    id: ids.get(n.id)!,
    x: Math.round((n.x || 0) - minX + at.x), y: Math.round((n.y || 0) - minY + at.y),
    config: JSON.parse(JSON.stringify(n.type === 'goto' ? { ...n.config, targetId: map(n.config?.targetId) || '' } : n.config || {})),
    next: map(n.next),
    paths: n.paths?.map(p => ({ ...p, id: uid(), conditions: JSON.parse(JSON.stringify(p.conditions)), next: map(p.next) })),
    optionNext: n.optionNext ? Object.fromEntries(Object.entries(n.optionNext).map(([k, t]) => [k, map(t)]).filter(([, t]) => t)) : undefined,
  }));
  return { nodes, first: map(laid.start) };
}

/** Is this box reachable from the start? (Unreachable boxes are shown faded.) */
export function reachable(g: WfGraph): Set<string> {
  const byId = new Map(g.nodes.map(n => [n.id, n]));
  const seen = new Set<string>();
  const stack = g.start ? [g.start] : [];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id) || !byId.has(id)) continue;
    seen.add(id);
    const n = byId.get(id)!;
    outputs(n).forEach(o => o.target && stack.push(o.target));
    if (n.type === 'goto' && n.config?.targetId) stack.push(n.config.targetId);
  }
  return seen;
}

/** An older (tree) workflow as boxes and arrows — the same journey and ids as the server's treeToGraph. */
export function treeToGraph(steps: Step[]): WfGraph {
  const nodes: GNode[] = [];
  const walk = (list: Step[], after: string | null) => list.forEach((s, i) => {
    const next = i + 1 < list.length ? list[i + 1].id : after;
    const node: GNode = { id: s.id, type: s.type, config: s.config || {}, next: ENDS.includes(s.type) ? null : next };
    if (s.type === 'paths') node.paths = (s.paths || []).map(p => ({ id: p.id, name: p.name, match: p.match, conditions: p.conditions || [], next: p.steps?.[0]?.id ?? next }));
    nodes.push(node);
    if (s.type === 'paths') (s.paths || []).forEach(p => walk(p.steps || [], next));
  });
  walk(steps || [], null);
  return { start: steps?.[0]?.id ?? null, nodes };
}

/** A new box from the step catalogue (paths get arrows instead of inner steps). */
export function nodeFromStep(s: Step, at: { x: number; y: number }): GNode {
  return { id: s.id, type: s.type, config: s.config, next: null, x: Math.round(at.x), y: Math.round(at.y), ...(s.paths ? { paths: s.paths.map(p => ({ id: p.id, name: p.name, match: p.match, conditions: p.conditions, next: null })) } : {}) };
}
