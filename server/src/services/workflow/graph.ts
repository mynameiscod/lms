import crypto from 'crypto';
import { STEP_TYPES, StepType, WfCondition, WfPath, WfStep } from '../../models/Workflow';
import { indexSteps, LIMITS } from './shape';

/**
 * Workflows as boxes and arrows (the canvas builder).
 *
 *   A box (node) is a step plus where each of its outputs goes:
 *     next          the normal output ("then") — for Paths it is "no path matched / else",
 *                   for a question it is "any other answer / no answer"
 *     paths[].next  Paths: where each path goes
 *     optionNext    a question with buttons / a list: where each option goes (keyed by the option)
 *   An output that points nowhere ends the run. Any output may point at any box, also an earlier
 *   one, so a step can run again (loops are bounded by the engine).
 *
 * Old workflows (a tree of steps with branches inside Paths) are never rewritten in the database:
 * flowOf() turns either shape into the same index, keeping every step id, so a person waiting
 * inside a run carries on unaffected.
 */

export interface GPath { id: string; name: string; match: 'all' | 'any'; conditions: WfCondition[]; next?: string | null }
export interface GNode {
  id: string; type: StepType; config: Record<string, any>;
  x?: number; y?: number;
  next?: string | null;
  paths?: GPath[];
  optionNext?: Record<string, string | null>;
}
export interface WfGraph { start: string | null; nodes: GNode[] }

export interface FlowEntry { step: GNode; next: string | null; number: string }
export interface Flow { start: string | null; index: Map<string, FlowEntry>; graph: WfGraph }

const isObj = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: any, max = 200) => (v == null ? '' : String(v)).slice(0, max);
const cleanId = (v: any) => str(v, 40).replace(/[^a-zA-Z0-9_-]/g, '');
const newId = () => crypto.randomBytes(5).toString('hex');
/** A step that pauses the run (a loop through one of these is fine; a loop without one is not). */
export const PAUSES = new Set<string>(['ask_question', 'wait', 'wait_until', 'wait_office', 'run_workflow']);
/** Steps with no way out. */
const ENDS = new Set<string>(['stop', 'handoff']);

/* ── Tree → graph ─────────────────────────────────────────────────────────── */
/** The same journey as the tree: each step's next is what indexSteps would run after it. */
export function treeToGraph(steps: WfStep[]): WfGraph {
  const idx = indexSteps(steps || []);
  const nodes: GNode[] = [];
  for (const [, e] of idx) {
    const s = e.step;
    const node: GNode = { id: s.id, type: s.type, config: s.config || {}, next: ENDS.has(s.type) ? null : e.next };
    if (s.type === 'paths') {
      // A path with no steps goes straight on to what follows the Paths step.
      node.paths = (s.paths || []).map((p) => ({ id: p.id, name: p.name, match: p.match, conditions: p.conditions || [], next: p.steps?.[0]?.id ?? e.next }));
    }
    nodes.push(node);
  }
  return { start: steps?.[0]?.id || null, nodes };
}

/* ── Graph → tree (the canvas was retired, 2026-12-05) ────────────────────── */
export interface TreeConversion {
  steps: WfStep[];
  /** Boxes nothing led to: left out of the tree (the graph is kept as a backup). */
  dropped: { id: string; type: string }[];
  /** Steps the conversion had to add. */
  added: { gotos: number; answerPaths: number; stops: number };
}

/**
 * Boxes and arrows back into steps one under another, keeping every box's id (so people waiting
 * inside a run carry on):
 *   a chain of boxes               → steps in order
 *   Paths whose branches meet again → a Paths step; the shared part goes after it
 *   a question with option arrows  → the question, then a Paths step "by answer" (one path per option)
 *   an arrow to a box placed already (back to the menu, or across to another branch) → "Go back to a step"
 *   a branch that just ended while the others go on → it ends with Stop
 */
export function graphToTree(g: WfGraph): TreeConversion {
  const byId = new Map((g?.nodes || []).map((n) => [n.id, n]));
  const placed = new Set<string>();
  const added = { gotos: 0, answerPaths: 0, stops: 0 };

  // Order of meeting from the start (to pick the earliest place where branches meet).
  const rank = new Map<string, number>();
  const queue = g?.start && byId.has(g.start) ? [g.start] : [];
  while (queue.length) {
    const id = queue.shift()!;
    if (rank.has(id)) continue;
    rank.set(id, rank.size);
    for (const t of outputsOf(byId.get(id)!, false)) if (t && byId.has(t) && !rank.has(t)) queue.push(t);
  }
  const reachMemo = new Map<string, Set<string>>();
  const reach = (from: string): Set<string> => {
    let s = reachMemo.get(from);
    if (s) return s;
    s = new Set<string>();
    const stack = [from];
    while (stack.length) {
      const id = stack.pop()!;
      if (s.has(id) || !byId.has(id)) continue;
      s.add(id);
      for (const t of outputsOf(byId.get(id)!, false)) if (t) stack.push(t);
    }
    reachMemo.set(from, s);
    return s;
  };

  const goto = (targetId: string): WfStep => { added.gotos++; return { id: newId(), type: 'goto', config: { targetId, maxTimes: 20 } }; };
  const stop = (): WfStep => { added.stops++; return { id: newId(), type: 'stop', config: {} }; };

  type Branch = { id: string; name: string; match: 'all' | 'any'; conditions: WfCondition[]; target: string | null };
  const branchesOf = (n: GNode): { list: Branch[]; elseTarget: string | null; elseName: string } | null => {
    const tgt = (v: any) => (v && byId.has(v) ? String(v) : null);
    if (n.type === 'paths') {
      return { list: (n.paths || []).map((p) => ({ id: p.id, name: p.name, match: p.match, conditions: p.conditions || [], target: tgt(p.next) })), elseTarget: tgt(n.next), elseName: 'Everyone else' };
    }
    if (n.type === 'ask_question' && n.optionNext && Object.keys(n.optionNext).length) {
      const key = String(n.config?.key || '');
      const opts = (Array.isArray(n.config?.options) ? n.config.options : []).map((o: any) => String(o || '').trim()).filter(Boolean);
      const list = opts.filter((o: string) => n.optionNext![o]).map((o: string) => ({ id: newId(), name: o.slice(0, 80), match: 'all' as const, conditions: [{ field: `answer.${key}`, op: 'is', value: o }], target: tgt(n.optionNext![o]) }));
      return { list, elseTarget: tgt(n.next), elseName: 'Any other answer' };
    }
    return null;
  };

  /** The earliest box every branch reaches (where they meet again); none = they never meet. */
  const joinOf = (targets: (string | null)[], from: string): string | null => {
    const live = targets.filter((t): t is string => !!t);
    if (!live.length) return null;
    // A box that leads back to the branching box is inside a loop (e.g. a brochure that returns to
    // the menu), not where the branches meet: only used if there is nothing better.
    let best: string | null = null, loopy: string | null = null;
    const earlier = (a: string, b: string | null) => b === null || (rank.get(a) ?? 1e9) < (rank.get(b) ?? 1e9);
    for (const c of reach(live[0])) {
      if (placed.has(c) || !live.every((t) => reach(t).has(c))) continue;
      if (reach(c).has(from)) { if (earlier(c, loopy)) loopy = c; } else if (earlier(c, best)) best = c;
    }
    return best ?? loopy;
  };

  /** Steps from `id` until the join of the branch it is in (`stopAt`). `outer` = joins further out. */
  const emit = (id: string | null, stopAt: string | null, outer: Set<string>): { steps: WfStep[]; ended: 'join' | 'end' | 'jump' | 'stop' } => {
    const out: WfStep[] = [];
    let cur = id;
    while (cur) {
      if (cur === stopAt) return { steps: out, ended: 'join' };
      if (outer.has(cur) || placed.has(cur)) { out.push(goto(cur)); return { steps: out, ended: 'jump' }; }
      const n = byId.get(cur);
      if (!n) break;
      placed.add(cur);
      const step: WfStep = { id: n.id, type: n.type, config: { ...(n.config || {}) } };
      if (ENDS.has(n.type)) { out.push(step); return { steps: out, ended: 'stop' }; }
      const br = branchesOf(n);
      if (!br) { out.push(step); cur = n.next && byId.has(n.next) ? n.next : null; continue; }

      const targets = [...br.list.map((b) => b.target), br.elseTarget];
      const same = new Set(targets).size === 1;
      const join = same ? targets[0] : joinOf(targets, n.id);
      const inner = new Set(outer);
      if (stopAt) inner.add(stopAt);
      const branchSteps = (t: string | null): WfStep[] => {
        if (t === join) return [];
        if (!t) return join ? [stop()] : [];
        const r = emit(t, join, inner);
        return r.ended === 'end' && join ? [...r.steps, stop()] : r.steps;
      };
      const paths: WfPath[] = br.list.map((b) => ({ id: b.id, name: b.name, match: b.match, conditions: b.conditions, steps: branchSteps(b.target) }));
      if (br.elseTarget !== join) paths.push({ id: newId(), name: br.elseName, match: 'all', conditions: [], steps: branchSteps(br.elseTarget) });
      if (n.type === 'paths') {
        out.push({ ...step, paths });
      } else {
        out.push(step);
        if (!same) {
          added.answerPaths++;
          out.push({ id: newId(), type: 'paths', config: {}, paths });
        }
      }
      cur = join;
    }
    return { steps: out, ended: 'end' };
  };

  const steps = g?.start && byId.has(g.start) ? emit(g.start, null, new Set()).steps : [];
  const dropped = (g?.nodes || []).filter((n) => !placed.has(n.id)).map((n) => ({ id: n.id, type: n.type }));
  return { steps, dropped, added };
}

/* ── Cleaning what the canvas sends ───────────────────────────────────────── */
function cleanConditions(raw: any): WfCondition[] {
  return (Array.isArray(raw) ? raw : []).slice(0, LIMITS.conditions)
    .filter((c) => isObj(c) && c.op)
    .map((c) => ({ field: str(c.field, 80), op: str(c.op, 20), value: Array.isArray(c.value) ? c.value.slice(0, 50).map((x: any) => str(x, 200)) : c.value == null ? '' : str(c.value, 500) }));
}

/**
 * Keep known step types, give every box/path a unique id, drop arrows to boxes that do not exist,
 * keep option arrows only for options the question still has. `cleanConfig` is shape.ts's cleaner.
 */
export function cleanGraph(raw: any, cleanConfig: (c: any) => Record<string, any>): WfGraph {
  const list = (isObj(raw) && Array.isArray(raw.nodes) ? raw.nodes : []).filter((n: any) => isObj(n) && STEP_TYPES.includes(n.type)).slice(0, LIMITS.steps);
  const seen = new Set<string>();
  const rename = new Map<string, string>();
  const nodes: GNode[] = list.map((n: any) => {
    let id = cleanId(n.id) || newId();
    if (seen.has(id)) id = newId();
    seen.add(id);
    if (n.id && !rename.has(String(n.id))) rename.set(String(n.id), id);
    const node: GNode = { id, type: n.type, config: cleanConfig(n.config), next: n.next == null ? null : String(n.next) };
    if (Number.isFinite(Number(n.x))) node.x = Math.round(Number(n.x));
    if (Number.isFinite(Number(n.y))) node.y = Math.round(Number(n.y));
    if (n.type === 'paths') {
      node.paths = (Array.isArray(n.paths) ? n.paths : []).slice(0, LIMITS.paths).filter(isObj).map((p: any, i: number) => {
        let pid = cleanId(p.id) || newId();
        if (seen.has(pid)) pid = newId();
        seen.add(pid);
        return { id: pid, name: str(p.name, 80) || `Path ${String.fromCharCode(65 + i)}`, match: p.match === 'any' ? 'any' : 'all', conditions: cleanConditions(p.conditions), next: p.next == null ? null : String(p.next) };
      });
    }
    if (n.type === 'ask_question' && isObj(n.optionNext)) {
      const opts = new Set((Array.isArray(node.config.options) ? node.config.options : []).map((o: any) => String(o || '').trim()).filter(Boolean));
      node.optionNext = {};
      for (const [k, v] of Object.entries(n.optionNext)) if (opts.has(k.trim()) && v != null) node.optionNext[k.trim()] = String(v);
    }
    return node;
  });
  const ids = new Set(nodes.map((n) => n.id));
  const target = (v: any) => { const t = v == null ? null : rename.get(String(v)) || String(v); return t && ids.has(t) ? t : null; };
  for (const n of nodes) {
    n.next = ENDS.has(n.type) ? null : target(n.next);
    n.paths?.forEach((p) => { p.next = target(p.next); });
    if (n.optionNext) for (const k of Object.keys(n.optionNext)) { const t = target(n.optionNext[k]); if (t) n.optionNext[k] = t; else delete n.optionNext[k]; }
    if (n.type === 'goto' && n.config.targetId) n.config.targetId = target(n.config.targetId) || '';
  }
  const start = target(raw?.start) || nodes[0]?.id || null;
  return { start, nodes };
}

/* ── The index the engine runs ────────────────────────────────────────────── */
/** Every arrow out of a box, in display order (for numbering and reachability). */
export function outputsOf(n: GNode, withGoto = true): (string | null | undefined)[] {
  return [
    ...(n.type === 'ask_question' && n.optionNext ? Object.values(n.optionNext) : []),
    ...(n.paths || []).map((p) => p.next),
    n.next,
    ...(withGoto && n.type === 'goto' ? [n.config?.targetId] : []),
  ];
}

/** Boxes numbered 1, 2, 3… in the order a person meets them from the start; unreachable boxes last. */
function numberGraph(g: WfGraph): Map<string, string> {
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const out = new Map<string, string>();
  const queue = g.start && byId.has(g.start) ? [g.start] : [];
  while (queue.length) {
    const id = queue.shift()!;
    if (out.has(id)) continue;
    out.set(id, String(out.size + 1));
    for (const t of outputsOf(byId.get(id)!)) if (t && byId.has(t) && !out.has(t)) queue.push(t);
  }
  for (const n of g.nodes) if (!out.has(n.id)) out.set(n.id, String(out.size + 1));
  return out;
}

/** Either shape → one index. Tree workflows keep their familiar numbers (2A.1…). */
export function flowOf(wf: { steps?: WfStep[]; graph?: WfGraph | null }): Flow {
  const isGraph = !!wf.graph && Array.isArray(wf.graph.nodes) && wf.graph.nodes.length > 0;
  const graph = isGraph ? (wf.graph as WfGraph) : treeToGraph(wf.steps || []);
  const numbers = isGraph ? numberGraph(graph) : new Map(Array.from(indexSteps(wf.steps || [])).map(([id, e]) => [id, e.number]));
  const index = new Map<string, FlowEntry>();
  for (const n of graph.nodes) index.set(n.id, { step: n, next: n.next ?? null, number: numbers.get(n.id) || '?' });
  return { start: graph.start && index.has(graph.start) ? graph.start : null, index, graph };
}

/* ── Checks that only a graph needs ───────────────────────────────────────── */
export interface GraphProblem { stepId?: string; message: string }

/** Boxes nobody can reach, and loops that never pause (they would spin). */
export function graphProblems(flow: Flow): GraphProblem[] {
  const out: GraphProblem[] = [];
  const { index, start } = flow;
  if (!start) return index.size ? [{ message: 'Choose the first step (the one the trigger leads to)' }] : [];
  const seen = new Set<string>();
  const stack = [start];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id) || !index.has(id)) continue;
    seen.add(id);
    for (const t of outputsOf(index.get(id)!.step)) if (t) stack.push(t);
  }
  for (const [id, e] of index) if (!seen.has(id)) out.push({ stepId: id, message: `Step ${e.number}: nothing leads to it — connect an arrow to it or delete it` });

  // A cycle made only of steps that never pause runs forever: find one with a DFS over non-pausing boxes.
  const color = new Map<string, 0 | 1 | 2>();
  const reported = new Set<string>();
  const visit = (id: string) => {
    color.set(id, 1);
    const e = index.get(id)!;
    // "Go back to a step" counts its own repeats, so it is left out here.
    for (const t of outputsOf(e.step, false)) {
      if (!t || !index.has(t) || PAUSES.has(index.get(t)!.step.type)) continue;
      const c = color.get(t) || 0;
      if (c === 1 && !reported.has(t)) { reported.add(t); out.push({ stepId: t, message: `Step ${index.get(t)!.number}: this loop never waits — add a Wait or a question inside it` }); }
      else if (c === 0) visit(t);
    }
    color.set(id, 2);
  };
  for (const [id, e] of index) if (!PAUSES.has(e.step.type) && !color.get(id)) visit(id);
  return out;
}
