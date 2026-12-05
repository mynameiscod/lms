import { Step, Path } from '../../api/workflowApi';

/* Immutable edits of the step tree. A list is addressed by the id of the path that holds it (null = top level). */

/** Apply `fn` to every list in the tree (top level and inside every path), returning a new tree. */
function mapLists(list: Step[], fn: (list: Step[], pathId: string | null) => Step[], pathId: string | null = null): Step[] {
  return fn(list, pathId).map(s => (s.paths ? { ...s, paths: s.paths.map(p => ({ ...p, steps: mapLists(p.steps, fn, p.id) })) } : s));
}

export const insertStep = (steps: Step[], pathId: string | null, index: number, step: Step) =>
  mapLists(steps, (list, pid) => (pid === pathId ? [...list.slice(0, index), step, ...list.slice(index)] : list));

export const removeStep = (steps: Step[], id: string) => mapLists(steps, list => list.filter(s => s.id !== id));

export const updateStep = (steps: Step[], id: string, fn: (s: Step) => Step) => mapLists(steps, list => list.map(s => (s.id === id ? fn(s) : s)));

export const moveStep = (steps: Step[], id: string, dir: -1 | 1) => mapLists(steps, list => {
  const i = list.findIndex(s => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
});

export const updatePath = (steps: Step[], stepId: string, pathId: string, fn: (p: Path) => Path) =>
  updateStep(steps, stepId, s => ({ ...s, paths: (s.paths || []).map(p => (p.id === pathId ? fn(p) : p)) }));

export const movePath = (steps: Step[], stepId: string, pathId: string, dir: -1 | 1) => updateStep(steps, stepId, s => {
  const ps = [...(s.paths || [])];
  const i = ps.findIndex(p => p.id === pathId), j = i + dir;
  if (i < 0 || j < 0 || j >= ps.length) return s;
  [ps[i], ps[j]] = [ps[j], ps[i]];
  return { ...s, paths: ps };
});

export function findStep(steps: Step[], id: string): Step | null {
  for (const s of steps) {
    if (s.id === id) return s;
    for (const p of s.paths || []) { const f = findStep(p.steps, id); if (f) return f; }
  }
  return null;
}

/** "1", "2", "3A.1" … the numbers the server uses in its messages. */
export function numberSteps(steps: Step[]): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (list: Step[], prefix: string) => list.forEach((s, i) => {
    const n = `${prefix}${i + 1}`;
    out[s.id] = n;
    (s.paths || []).forEach((p, pi) => walk(p.steps, `${n}${String.fromCharCode(65 + pi)}.`));
  });
  walk(steps, '');
  return out;
}

/** The Paths step right after a question that branches on its answer ("by answer"), if any. */
export function answerPathsAfter(steps: Step[], questionId: string): Step | null {
  let found: Step | null = null;
  mapLists(steps, list => {
    const i = list.findIndex(s => s.id === questionId);
    const nx = i >= 0 ? list[i + 1] : undefined;
    const key = i >= 0 ? String(list[i].config?.key || '') : '';
    if (nx?.type === 'paths' && key && (nx.paths || []).some(p => p.conditions.some(c => c.field === `answer.${key}`))) found = nx;
    return list;
  });
  return found;
}

/**
 * "Make a path for each option": a Paths step right after the question with one path per option
 * (answer is that option). Run again after adding options, it adds paths only for the new ones and
 * leaves the paths already built alone. Returns the tree and the Paths step's id.
 */
export function branchByAnswer(steps: Step[], questionId: string, uid: () => string): { steps: Step[]; pathsId: string | null } {
  const q = findStep(steps, questionId);
  const key = String(q?.config?.key || '');
  if (!q || q.type !== 'ask_question' || !key) return { steps, pathsId: null };
  const options: string[] = (q.config.options || []).map((o: string) => String(o || '').trim()).filter(Boolean);
  const pathFor = (o: string): Path => ({ id: uid(), name: o.slice(0, 80), match: 'all', conditions: [{ field: `answer.${key}`, op: 'is', value: o }], steps: [] });
  const existing = answerPathsAfter(steps, questionId);
  if (existing) {
    const has = new Set((existing.paths || []).flatMap(p => p.conditions.filter(c => c.field === `answer.${key}` && c.op === 'is').map(c => String(c.value))));
    const add = options.filter(o => !has.has(o)).map(pathFor);
    if (!add.length) return { steps, pathsId: existing.id };
    // New paths go before a trailing "everyone else" path, so it stays last.
    return {
      steps: updateStep(steps, existing.id, s => {
        const ps = s.paths || [];
        const lastIsElse = ps.length > 0 && !ps[ps.length - 1].conditions.length;
        return { ...s, paths: lastIsElse ? [...ps.slice(0, -1), ...add, ps[ps.length - 1]] : [...ps, ...add] };
      }),
      pathsId: existing.id,
    };
  }
  const paths: Step = { id: uid(), type: 'paths', config: {}, paths: options.map(pathFor) };
  return {
    steps: mapLists(steps, list => {
      const i = list.findIndex(s => s.id === questionId);
      return i < 0 ? list : [...list.slice(0, i + 1), paths, ...list.slice(i + 1)];
    }),
    pathsId: paths.id,
  };
}

/** A copy of a step with fresh ids (also inside its paths). */
/**
 * Copy another workflow's steps in: every step and path gets a new id, and "Go back to a step"
 * targets inside the copy point at the copied steps (a target outside the copy is cleared).
 */
export function copySteps(steps: Step[], uid: () => string): Step[] {
  const ids = new Map<string, string>();
  const copy = (s: Step): Step => {
    const id = uid();
    ids.set(s.id, id);
    return { ...s, id, config: JSON.parse(JSON.stringify(s.config || {})), paths: s.paths?.map(p => ({ ...p, id: uid(), conditions: JSON.parse(JSON.stringify(p.conditions)), steps: p.steps.map(copy) })) };
  };
  const out = steps.map(copy);
  const fix = (list: Step[]) => list.forEach(s => {
    if (s.type === 'goto') s.config.targetId = ids.get(String(s.config.targetId || '')) || '';
    (s.paths || []).forEach(p => fix(p.steps));
  });
  fix(out);
  return out;
}

export function cloneStep(s: Step, uid: () => string): Step {
  return { ...s, id: uid(), config: JSON.parse(JSON.stringify(s.config || {})), paths: s.paths?.map(p => ({ ...p, id: uid(), conditions: JSON.parse(JSON.stringify(p.conditions)), steps: p.steps.map(x => cloneStep(x, uid)) })) };
}
