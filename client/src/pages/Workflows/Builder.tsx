import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { workflowApi, Workflow, WorkflowRow, Options, Step, StepType, Problem, RunDetail, TestLead, WfGraph } from '../../api/workflowApi';
import { TRIGGERS, STEPS, STEP_GROUPS, newStep, newPath, stepSummary, triggerSummary, uid, DEFAULT_SETTINGS } from './meta';
import { insertStep, removeStep, updateStep, moveStep, updatePath, movePath, findStep, numberSteps, cloneStep, copySteps } from './tree';
import { TriggerEditor, SettingsEditor, StepEditor, PathEditor } from './editors';
import Runs from './Runs';
import GraphList, { OutputsEditor } from './GraphList';
import './workflows.css';
import { layout, treeToGraph, numberGraph, setOutput, removeNodes, asStep, asSteps, fromStep, nodeFromStep, copyGraph, outputs, TRIGGER_ID } from './graph';

/** The canvas (React Flow) loads only when it is shown. */
const Canvas = React.lazy(() => import('./Canvas'));
type View = 'canvas' | 'list';
const VIEW_KEY = 'wf.builder.view';
/** Phones: the canvas can be looked at and tapped, not dragged (fingers pan it). */
function useNarrow(max = 768) {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth <= max);
  useEffect(() => { const f = () => setNarrow(window.innerWidth <= max); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, [max]);
  return narrow;
}

/**
 * Workflow Builder canvas — trigger at the top, steps below with a + between every two, a Paths
 * step fans out into side-by-side branches. Click a card to edit it in the panel on the right.
 */
type Sel = { kind: 'trigger' } | { kind: 'settings' } | { kind: 'step'; id: string } | { kind: 'path'; stepId: string; pathId: string } | null;
type Loc = { pathId: string | null; index: number };

const Menu: React.FC<{ items: { label: string; icon: string; onClick: () => void; danger?: boolean; disabled?: boolean }[] }> = ({ items }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  return (
    <div ref={ref} onClick={e => e.stopPropagation()} style={{ marginLeft: 'auto' }}>
      <button className="wf-kebab" aria-label="Actions" onClick={() => setOpen(o => !o)}><i className="fa-solid fa-ellipsis-vertical" /></button>
      {open && (
        <div className="wf-menu">
          {items.map(it => <button key={it.label} className={it.danger ? 'danger' : ''} disabled={it.disabled} onClick={() => { setOpen(false); it.onClick(); }}><i className={`fa-solid ${it.icon}`} style={{ width: 14 }} /> {it.label}</button>)}
        </div>
      )}
    </div>
  );
};

const Builder: React.FC = () => {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [wf, setWf] = useState<Workflow | null>(null);
  const [options, setOptions] = useState<Options | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [problems, setProblems] = useState<Problem[]>([]);
  const [sel, setSel] = useState<Sel>({ kind: 'trigger' });
  const [picker, setPicker] = useState<Loc | null>(null);
  /** The picker's second view: copy the steps of another workflow in here. */
  const [copyFrom, setCopyFrom] = useState<WorkflowRow[] | null>(null);
  const [zoom, setZoom] = useState(1);
  const [showRuns, setShowRuns] = useState(false);
  const [showTest, setShowTest] = useState(false);
  // The last view picked; first time, phones start in the list (the whole canvas is tiny on a phone).
  const [view, setViewState] = useState<View>(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === 'list' || saved === 'canvas') return saved;
    return typeof window !== 'undefined' && window.innerWidth <= 768 ? 'list' : 'canvas';
  });
  const setView = (v: View) => { setViewState(v); localStorage.setItem(VIEW_KEY, v); };
  /** The step picker opened from the canvas: where the new box goes, and which output leads to it. */
  const [canvasAdd, setCanvasAdd] = useState<{ from: { nodeId: string; handle: string } | null; pos: { x: number; y: number } } | null>(null);
  /** A test run being watched on the canvas. */
  const [runView, setRunView] = useState<RunDetail | null>(null);
  const narrow = useNarrow();

  useEffect(() => {
    workflowApi.get(id).then(w => { setWf({ ...w, settings: { ...DEFAULT_SETTINGS, ...(w.settings || {}) } }); setProblems(w.problems || []); }).catch(e => setErr(e.message));
    workflowApi.options().then(setOptions).catch(() => setOptions({ stages: [], sources: [], templates: [], users: [], courses: [] }));
  }, [id]);
  useEffect(() => { if (!ok) return undefined; const t = setTimeout(() => setOk(''), 3500); return () => clearTimeout(t); }, [ok]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const change = (patch: Partial<Workflow>) => { setWf(w => (w ? { ...w, ...patch } : w)); setDirty(true); };
  const setSteps = (fn: (s: Step[]) => Step[]) => { setWf(w => (w ? { ...w, steps: fn(w.steps) } : w)); setDirty(true); };
  /** Change the boxes and arrows. An older (tree) workflow becomes a graph on its first change here. */
  const setGraph = (fn: (g: WfGraph) => WfGraph) => {
    setWf(w => {
      if (!w) return w;
      const base = w.format === 'graph' && w.graph ? layout(w.graph, true) : layout(treeToGraph(w.steps));
      return { ...w, format: 'graph', graph: fn(base) };
    });
    setDirty(true);
  };

  const save = useCallback(async (): Promise<boolean> => {
    if (!wf) return false;
    setSaving(true); setErr('');
    try {
      // A canvas (graph) workflow keeps its boxes and arrows: this view edits only name, trigger and settings.
      const shape = wf.format === 'graph' && wf.graph ? { graph: wf.graph } : { steps: wf.steps };
      const r = await workflowApi.save(wf._id, { name: wf.name, description: wf.description, trigger: wf.trigger, ...shape, settings: wf.settings });
      setWf(w => (w ? { ...w, ...r, settings: { ...DEFAULT_SETTINGS, ...r.settings } } : w));
      setProblems(r.problems || []);
      setDirty(false);
      setOk('Saved');
      return true;
    } catch (e: any) { setErr(e.message); return false; } finally { setSaving(false); }
  }, [wf]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [save]);

  const setStatus = async (status: Workflow['status']) => {
    if (!wf) return;
    if (status === 'draft' && wf.liveRuns && !window.confirm(`Switch off? ${wf.liveRuns} ${wf.liveRuns === 1 ? 'person is' : 'people are'} still in this workflow — their runs will end. (Pause keeps them waiting instead.)`)) return;
    if (dirty && !(await save())) return;
    setErr('');
    try {
      await workflowApi.setStatus(wf._id, status);
      setWf(w => (w ? { ...w, status } : w));
      setOk(status === 'active' ? 'Switched on — it now runs by itself.' : status === 'paused' ? 'Paused — people inside wait until you resume.' : 'Switched off.');
    } catch (e: any) {
      setErr(e.message);
      if (e.problems) setProblems(e.problems);
    }
  };

  const isGraph = wf?.format === 'graph' && !!wf?.graph;
  const g: WfGraph = useMemo(() => (isGraph ? layout(wf!.graph!, true) : layout(treeToGraph(wf?.steps || []))), [isGraph, wf?.graph, wf?.steps]); // eslint-disable-line react-hooks/exhaustive-deps
  const numbers = useMemo(() => (isGraph ? numberGraph(g) : numberSteps(wf?.steps || [])), [isGraph, g, wf?.steps]);
  const canvasRun = useMemo(() => (runView ? {
    currentId: ['running', 'waiting'].includes(runView.status) ? runView.currentStep?.id || null : null,
    doneIds: runView.log.map(l => l.stepId).filter((x): x is string => !!x),
  } : null), [runView]);
  const problemsByStep = useMemo(() => {
    const m: Record<string, string[]> = {};
    problems.forEach(p => { if (p.stepId) (m[p.stepId] = m[p.stepId] || []).push(p.message.replace(/^Step [^:]+: /, '')); });
    return m;
  }, [problems]);

  if (err && !wf) return <div className="wf-page"><div className="wf-err">{err}</div><button className="wf-btn" onClick={() => navigate('/workflows')}>Back</button></div>;
  if (!wf) return <div className="wf-page wf-muted">Loading…</div>;

  /** Steps are edited as boxes and arrows on the canvas, and in the list once the workflow is a graph. */
  const graphMode = isGraph || view === 'canvas';
  const closePicker = () => { setPicker(null); setCopyFrom(null); setCanvasAdd(null); };
  const connect = (gr: WfGraph, from: { nodeId: string; handle: string } | null, id: string | null): WfGraph =>
    !from || !id ? gr : from.nodeId === TRIGGER_ID ? { ...gr, start: id } : setOutput(gr, from.nodeId, from.handle, id);
  /** "+ Add step" on the canvas / list: below the selected box (joined to its free output), else at the bottom. */
  const addBelow = () => {
    const selNodeNow = sel?.kind === 'step' ? g.nodes.find(n => n.id === sel.id) : undefined;
    const free = selNodeNow ? outputs(selNodeNow).find(o => !o.target) : undefined;
    const lowest = g.nodes.reduce((m, n) => Math.max(m, (n.y || 0) + 150), 0);
    const pos = selNodeNow ? { x: selNodeNow.x || 0, y: (selNodeNow.y || 0) + 200 } : { x: g.nodes.length ? Math.min(...g.nodes.map(n => n.x || 0)) : -132, y: g.nodes.length ? lowest + 40 : 0 };
    setCanvasAdd({ from: selNodeNow && free ? { nodeId: selNodeNow.id, handle: free.handle } : !g.start ? { nodeId: TRIGGER_ID, handle: 'start' } : null, pos });
  };
  const openCopy = () => { setCopyFrom([]); workflowApi.list().then(l => setCopyFrom(l.filter(x => x._id !== wf._id))).catch(e => { setErr(e.message); setCopyFrom(null); }); };
  const copyIn = async (src: WorkflowRow) => {
    if (canvasAdd) {
      try {
        const full = await workflowApi.get(src._id);
        const srcGraph = full.format === 'graph' && full.graph ? full.graph : treeToGraph(full.steps || []);
        const { nodes, first } = copyGraph(srcGraph, uid, canvasAdd.pos);
        if (!nodes.length) { setErr(`“${src.name}” has no steps to copy`); return; }
        const at = canvasAdd;
        setGraph(gr => connect({ ...gr, nodes: [...gr.nodes, ...nodes], start: gr.start ?? first }, at.from, first));
        if (first) setSel({ kind: 'step', id: first });
        setOk(`Copied ${nodes.length} step${nodes.length === 1 ? '' : 's'} from “${src.name}” — they are yours to change now`);
        closePicker();
      } catch (e: any) { setErr(e.message); }
      return;
    }
    if (!picker) return;
    try {
      const full = await workflowApi.get(src._id);
      const copied = copySteps(full.steps || [], uid);
      if (!copied.length) { setErr(`“${src.name}” has no steps to copy`); return; }
      setSteps(st => copied.reduce((acc, step, i) => insertStep(acc, picker.pathId, picker.index + i, step), st));
      setSel({ kind: 'step', id: copied[0].id });
      setOk(`Copied ${copied.length} step${copied.length === 1 ? '' : 's'} from “${src.name}” — they are yours to change now`);
      closePicker();
    } catch (e: any) { setErr(e.message); }
  };

  const pick = (type: StepType) => {
    if (canvasAdd) {
      const node = nodeFromStep(newStep(type), canvasAdd.pos);
      const at = canvasAdd;
      setGraph(gr => connect({ ...gr, nodes: [...gr.nodes, node], start: gr.start ?? node.id }, at.from, node.id));
      setSel({ kind: 'step', id: node.id });
      closePicker();
      return;
    }
    if (!picker) return;
    const s = newStep(type);
    setSteps(st => insertStep(st, picker.pathId, picker.index, s));
    setSel({ kind: 'step', id: s.id });
    setPicker(null);
  };

  const Plus: React.FC<{ loc: Loc }> = ({ loc }) => (
    <div className="wf-conn"><button className="wf-plus" title="Add a step here" onClick={() => setPicker(loc)}><i className="fa-solid fa-plus" /></button></div>
  );

  const renderList = (list: Step[], pathId: string | null, continues: boolean): React.ReactNode => (
    <>
      <Plus loc={{ pathId, index: 0 }} />
      {list.map((s, i) => {
        const meta = STEPS[s.type];
        const bad = problemsByStep[s.id];
        const isSel = sel?.kind === 'step' && sel.id === s.id;
        const after = i < list.length - 1 || continues;
        return (
          <React.Fragment key={s.id}>
            <div className={`wf-node ${isSel ? 'sel' : ''} ${bad ? 'bad' : ''}`} onClick={() => setSel({ kind: 'step', id: s.id })} title={bad ? bad.join('\n') : ''}>
              <div className="wf-node-top">
                {bad ? <i className="fa-solid fa-circle-exclamation wf-bang" /> : <i className="fa-solid fa-circle-check wf-check" />}
                <span className={`wf-app ${meta.tone}`}><i className={`fa-solid ${meta.icon}`} /> {meta.app}</span>
                <Menu items={[
                  { label: 'Move up', icon: 'fa-arrow-up', disabled: i === 0, onClick: () => setSteps(st => moveStep(st, s.id, -1)) },
                  { label: 'Move down', icon: 'fa-arrow-down', disabled: i === list.length - 1, onClick: () => setSteps(st => moveStep(st, s.id, 1)) },
                  { label: 'Duplicate', icon: 'fa-copy', onClick: () => setSteps(st => insertStep(st, pathId, i + 1, cloneStep(s, uid))) },
                  { label: 'Delete', icon: 'fa-trash', danger: true, onClick: () => { if (s.type !== 'paths' || window.confirm('Delete this Paths step and every step inside its paths?')) { setSteps(st => removeStep(st, s.id)); setSel(null); } } },
                ]} />
              </div>
              <div className="wf-node-title">{numbers[s.id]}. {meta.label}</div>
              <div className="wf-node-sum">{stepSummary(s, options, numbers)}</div>
            </div>
            {s.type === 'paths' ? (
              <>
                <div className="wf-conn" style={{ height: 22 }} />
                <div className="wf-branches">
                  {(s.paths || []).map((p, pi) => {
                    const pathSel = sel?.kind === 'path' && sel.pathId === p.id;
                    const cond = p.conditions.length ? `${p.conditions.length} condition${p.conditions.length > 1 ? 's' : ''}` : 'everyone else';
                    const pBad = (problemsByStep[s.id] || []).some(m => m.includes(`"${p.name}"`));
                    return (
                      <div className="wf-branch" key={p.id}>
                        <div className="wf-branch-stem" />
                        <div className={`wf-path-head ${pathSel ? 'sel' : ''} ${pBad ? 'bad' : ''}`} onClick={() => setSel({ kind: 'path', stepId: s.id, pathId: p.id })}>
                          <span>{String.fromCharCode(65 + pi)}. {p.name}</span><small>· {cond}</small>
                          <Menu items={[
                            { label: 'Move left', icon: 'fa-arrow-left', disabled: pi === 0, onClick: () => setSteps(st => movePath(st, s.id, p.id, -1)) },
                            { label: 'Move right', icon: 'fa-arrow-right', disabled: pi === (s.paths || []).length - 1, onClick: () => setSteps(st => movePath(st, s.id, p.id, 1)) },
                            { label: 'Delete path', icon: 'fa-trash', danger: true, disabled: (s.paths || []).length <= 1, onClick: () => { setSteps(st => updateStep(st, s.id, x => ({ ...x, paths: (x.paths || []).filter(y => y.id !== p.id) }))); setSel({ kind: 'step', id: s.id }); } },
                          ]} />
                        </div>
                        {renderList(p.steps, p.id, after)}
                      </div>
                    );
                  })}
                  {(s.paths || []).length < 8 && (
                    <button className="wf-btn sm wf-addpath" onClick={() => {
                      const ps = s.paths || [];
                      const np = newPath(`Path ${String.fromCharCode(65 + ps.length)}`, true);
                      // New paths go before a trailing "everyone else" path so it stays last.
                      const lastIsElse = ps.length && !ps[ps.length - 1].conditions.length;
                      setSteps(st => updateStep(st, s.id, x => ({ ...x, paths: lastIsElse ? [...ps.slice(0, -1), np, ps[ps.length - 1]] : [...ps, np] })));
                      setSel({ kind: 'path', stepId: s.id, pathId: np.id });
                    }}><i className="fa-solid fa-plus" /> Add path</button>
                  )}
                </div>
                {/* Where the paths meet again: steps added here run for everyone, whichever path they took. */}
                <div className="wf-join" title="Steps below run for everyone, whichever path they took (unless a path ends with Stop)">
                  <span><i className="fa-solid fa-code-merge" /> All paths join here</span>
                </div>
                <Plus loc={{ pathId, index: i + 1 }} />
                {i === list.length - 1 && <span className="wf-end">{continues ? 'then continues after the paths' : 'End'}</span>}
              </>
            ) : (
              s.type !== 'stop' && <Plus loc={{ pathId, index: i + 1 }} />
            )}
          </React.Fragment>
        );
      })}
      {(!list.length || list[list.length - 1].type !== 'paths') && (
        <span className={`wf-end ${pathId && !(list.length && list[list.length - 1].type === 'stop') ? 'joins' : ''}`}>
          {list.length && list[list.length - 1].type === 'stop' ? 'Stops here' : pathId ? '↓ joins below' : continues ? 'then continues after the paths' : 'End'}
        </span>
      )}
    </>
  );

  const selStep = !graphMode && sel?.kind === 'step' ? findStep(wf.steps, sel.id) : null;
  const selPathStep = !graphMode && sel?.kind === 'path' ? findStep(wf.steps, sel.stepId) : null;
  const selPath = !graphMode && sel?.kind === 'path' ? selPathStep?.paths?.find(p => p.id === sel.pathId) : null;
  // Graph mode: the selected box / path.
  const selNode = graphMode && sel?.kind === 'step' ? g.nodes.find(n => n.id === sel.id) || null : null;
  const gPathNode = graphMode && sel?.kind === 'path' ? g.nodes.find(n => n.id === sel.stepId) || null : null;
  const gPath = gPathNode && sel?.kind === 'path' ? gPathNode.paths?.find(p => p.id === sel.pathId) || null : null;
  const graphWf = graphMode ? { ...wf, steps: asSteps(g) } : wf;
  const updateNode = (id: string, fn: (n: WfGraph['nodes'][number]) => WfGraph['nodes'][number]) => setGraph(gr => ({ ...gr, nodes: gr.nodes.map(n => (n.id === id ? fn(n) : n)) }));
  const selectOnCanvas = (id: string | null) => setSel(id === TRIGGER_ID ? { kind: 'trigger' } : id ? { kind: 'step', id } : null);
  const selectedCanvasId = sel?.kind === 'trigger' ? TRIGGER_ID : sel?.kind === 'step' ? sel.id : sel?.kind === 'path' ? sel.stepId : null;
  const trigInfo = { label: TRIGGERS[wf.trigger.type].label, icon: TRIGGERS[wf.trigger.type].icon, app: TRIGGERS[wf.trigger.type].app, summary: triggerSummary(wf.trigger, options) };
  const trig = TRIGGERS[wf.trigger.type];

  return (
    <div className="wf-page">
      <div className="wf-builder">
        <div className="wf-bar">
          <button className="wf-btn ghost" onClick={() => { if (!dirty || window.confirm('Leave without saving?')) navigate('/workflows'); }}><i className="fa-solid fa-arrow-left" /></button>
          <input className="wf-title" value={wf.name} onChange={e => change({ name: e.target.value })} aria-label="Workflow name" />
          <span className={`wf-pill ${wf.status}`}>{wf.status === 'active' ? '● On' : wf.status === 'paused' ? 'Paused' : 'Draft'}</span>
          {dirty && <span className="wf-unsaved">Unsaved changes</span>}
          {ok && <span className="wf-small" style={{ color: '#16A34A' }}>{ok}</span>}
          <span className="wf-spacer" />
          <div className="wf-seg" role="group" aria-label="View">
            <button className={view === 'canvas' ? 'on' : ''} onClick={() => setView('canvas')}><i className="fa-solid fa-diagram-project" /> Canvas</button>
            <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}><i className="fa-solid fa-list" /> List</button>
          </div>
          <button className="wf-btn" onClick={() => setSel({ kind: 'settings' })}><i className="fa-solid fa-gear" /> Settings</button>
          <button className="wf-btn" onClick={() => setShowRuns(true)}><i className="fa-solid fa-list-check" /> Runs{wf.liveRuns ? ` (${wf.liveRuns})` : ''}</button>
          <button className="wf-btn" onClick={async () => { if (dirty && !(await save())) return; setShowTest(true); }}><i className="fa-solid fa-play" /> Test run</button>
          <button className="wf-btn" disabled={saving || !dirty} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
          {wf.status === 'draft' && <button className="wf-btn green" onClick={() => setStatus('active')}><i className="fa-solid fa-power-off" /> Switch on</button>}
          {wf.status === 'active' && <button className="wf-btn" onClick={() => setStatus('paused')}><i className="fa-solid fa-pause" /> Pause</button>}
          {wf.status === 'paused' && <button className="wf-btn green" onClick={() => setStatus('active')}><i className="fa-solid fa-play" /> Resume</button>}
          {wf.status !== 'draft' && <button className="wf-btn danger" onClick={() => setStatus('draft')}>Switch off</button>}
        </div>
        {err && <div className="wf-err" style={{ margin: '8px 16px 0' }}>{err}</div>}

        <div className="wf-body">
          {view === 'canvas' ? (
            <div className="wf-canvas flow">
              <Suspense fallback={<div className="wf-muted" style={{ padding: 24 }}>Loading the canvas…</div>}>
                <Canvas graph={g} trigger={trigInfo} numbers={numbers} options={options} problems={problemsByStep} selectedId={selectedCanvasId}
                  run={canvasRun} readOnly={narrow} onSelect={selectOnCanvas} onChange={gr => setGraph(() => gr)}
                  onAddAt={(from, pos) => setCanvasAdd({ from, pos })} />
              </Suspense>
              <div className="wf-flow-tools">
                {!narrow && <button className="wf-btn sm primary" onClick={addBelow}><i className="fa-solid fa-plus" /> Add step</button>}
                {!narrow && <button className="wf-btn sm" onClick={() => setGraph(gr => layout(gr))} title="Arrange the boxes neatly from top to bottom"><i className="fa-solid fa-wand-magic-sparkles" /> Tidy up</button>}
              </div>
              {!isGraph && wf.steps.length > 0 && !narrow && <div className="wf-flow-note"><i className="fa-solid fa-circle-info" /> Made in the list view. Moving, connecting or editing here saves it with arrows (the List view then shows each step with where it goes).</div>}
              {narrow && <div className="wf-flow-note"><i className="fa-solid fa-hand-pointer" /> Tap a step to edit it. To move steps or draw arrows, use a computer — or the List view.</div>}
            </div>
          ) : isGraph ? (
            <div className="wf-canvas" onClick={e => { if (e.target === e.currentTarget) setSel(null); }}>
              <GraphList graph={g} numbers={numbers} options={options} problems={problemsByStep} selectedId={selectedCanvasId} trigger={trigInfo}
                onSelect={selectOnCanvas} onChange={gr => setGraph(() => gr)} onAdd={addBelow} />
            </div>
          ) : (
          <div className="wf-canvas" onClick={e => { if (e.target === e.currentTarget) setSel(null); }}>
            <div className="wf-canvas-inner" style={{ zoom } as any} onClick={e => { if (e.target === e.currentTarget) setSel(null); }}>
              <div className={`wf-node ${sel?.kind === 'trigger' ? 'sel' : ''}`} onClick={() => setSel({ kind: 'trigger' })}>
                <div className="wf-node-top">
                  <i className="fa-solid fa-circle-check wf-check" />
                  <span className="wf-app trigger orange"><i className={`fa-solid ${trig.icon}`} /> {trig.app}</span>
                  <span className="wf-small wf-muted" style={{ marginLeft: 'auto' }}>WHEN</span>
                </div>
                <div className="wf-node-title">{trig.label}</div>
                <div className="wf-node-sum">{triggerSummary(wf.trigger, options)}</div>
              </div>
              {renderList(wf.steps, null, false)}
            </div>
            <div className="wf-zoom">
              <button onClick={() => setZoom(z => Math.max(0.4, +(z - 0.1).toFixed(2)))} aria-label="Zoom out"><i className="fa-solid fa-minus" /></button>
              <span>{Math.round(zoom * 100)}%</span>
              <button onClick={() => setZoom(z => Math.min(1.5, +(z + 0.1).toFixed(2)))} aria-label="Zoom in"><i className="fa-solid fa-plus" /></button>
              <button onClick={() => setZoom(1)} aria-label="Reset zoom"><i className="fa-solid fa-expand" /></button>
            </div>
          </div>
          )}

          <aside className={`wf-panel ${sel ? '' : 'empty'}`}>
            {sel?.kind === 'trigger' && (
              <>
                <div className="wf-panel-head"><span className="wf-ico orange"><i className={`fa-solid ${trig.icon}`} /></span><div><h3>Trigger</h3><p>What starts this workflow.</p></div><button className="wf-x" style={{ marginLeft: 'auto' }} onClick={() => setSel(null)}><i className="fa-solid fa-xmark" /></button></div>
                <div className="wf-panel-body"><TriggerEditor wf={wf} options={options} onChange={t => change({ trigger: t })} /></div>
              </>
            )}
            {sel?.kind === 'settings' && (
              <>
                <div className="wf-panel-head"><span className="wf-ico indigo"><i className="fa-solid fa-gear" /></span><div><h3>Workflow settings</h3><p>Who can enter, when messages go out, when it stops.</p></div><button className="wf-x" style={{ marginLeft: 'auto' }} onClick={() => setSel(null)}><i className="fa-solid fa-xmark" /></button></div>
                <div className="wf-panel-body"><SettingsEditor wf={wf} options={options} onChange={change} /></div>
              </>
            )}
            {selStep && (
              <>
                <div className="wf-panel-head">
                  <span className={`wf-ico ${STEPS[selStep.type].tone}`}><i className={`fa-solid ${STEPS[selStep.type].icon}`} /></span>
                  <div><h3>{numbers[selStep.id]}. {STEPS[selStep.type].label}</h3><p>{STEPS[selStep.type].what}</p></div>
                  <button className="wf-x" style={{ marginLeft: 'auto' }} onClick={() => setSel(null)}><i className="fa-solid fa-xmark" /></button>
                </div>
                <div className="wf-panel-body">
                  {problemsByStep[selStep.id] && <div className="wf-err">{problemsByStep[selStep.id].map(m => <div key={m}>{m}</div>)}</div>}
                  <StepEditor key={selStep.id} step={selStep} wf={wf} options={options} onChange={ns => setSteps(st => updateStep(st, selStep.id, () => ns))} />
                  <hr style={{ border: 0, borderTop: '1px solid #F1F5F9', margin: '18px 0 12px' }} />
                  <button className="wf-btn sm danger" onClick={() => { setSteps(st => removeStep(st, selStep.id)); setSel(null); }}><i className="fa-solid fa-trash" /> Delete step</button>
                </div>
              </>
            )}
            {selNode && (
              <>
                <div className="wf-panel-head">
                  <span className={`wf-ico ${STEPS[selNode.type].tone}`}><i className={`fa-solid ${STEPS[selNode.type].icon}`} /></span>
                  <div><h3>{numbers[selNode.id]}. {STEPS[selNode.type].label}</h3><p>{STEPS[selNode.type].what}</p></div>
                  <button className="wf-x" style={{ marginLeft: 'auto' }} onClick={() => setSel(null)}><i className="fa-solid fa-xmark" /></button>
                </div>
                <div className="wf-panel-body">
                  {problemsByStep[selNode.id] && <div className="wf-err">{problemsByStep[selNode.id].map(m => <div key={m}>{m}</div>)}</div>}
                  {selNode.type === 'paths' ? (
                    <div className="wf-field">
                      <label>Paths</label>
                      {(selNode.paths || []).map((p, i) => (
                        <div className="wf-opt-row" key={p.id}>
                          <span className="n">{String.fromCharCode(65 + i)}.</span>
                          <button type="button" className="wf-btn sm wf-path-btn" onClick={() => setSel({ kind: 'path', stepId: selNode.id, pathId: p.id })}>
                            <b>{p.name}</b><small>{p.conditions.length ? `${p.conditions.length} condition${p.conditions.length > 1 ? 's' : ''}` : 'everyone else'}</small><i className="fa-solid fa-chevron-right" />
                          </button>
                          <button type="button" className="wf-x" aria-label={`Delete ${p.name}`} disabled={(selNode.paths || []).length <= 1} onClick={() => updateNode(selNode.id, n => ({ ...n, paths: (n.paths || []).filter(x => x.id !== p.id) }))}><i className="fa-solid fa-xmark" /></button>
                        </div>
                      ))}
                      {(selNode.paths || []).length < 8 && <button type="button" className="wf-btn sm" onClick={() => { const np = newPath(`Path ${String.fromCharCode(65 + (selNode.paths || []).length)}`, true); updateNode(selNode.id, n => ({ ...n, paths: [...(n.paths || []), { id: np.id, name: np.name, match: np.match, conditions: np.conditions, next: null }] })); setSel({ kind: 'path', stepId: selNode.id, pathId: np.id }); }}><i className="fa-solid fa-plus" /> Path</button>}
                      <small>Checked top to bottom; the first path that matches is taken. If none matches, the <b>Else</b> arrow is taken.</small>
                    </div>
                  ) : (
                    <StepEditor key={selNode.id} step={asStep(selNode)} wf={graphWf} options={options} onChange={ns => updateNode(selNode.id, n => fromStep(n, ns))} />
                  )}
                  <OutputsEditor graph={g} nodeId={selNode.id} numbers={numbers} onChange={gr => setGraph(() => gr)} />
                  {g.start !== selNode.id && <button type="button" className="wf-link" onClick={() => setGraph(gr => ({ ...gr, start: selNode.id }))}><i className="fa-solid fa-flag" /> Make this the first step</button>}
                  <hr style={{ border: 0, borderTop: '1px solid #F1F5F9', margin: '18px 0 12px' }} />
                  <button className="wf-btn sm danger" onClick={() => { setGraph(gr => removeNodes(gr, [selNode.id])); setSel(null); }}><i className="fa-solid fa-trash" /> Delete step</button>
                </div>
              </>
            )}
            {gPath && gPathNode && (
              <>
                <div className="wf-panel-head">
                  <button className="wf-x" aria-label="Back to the Paths step" onClick={() => setSel({ kind: 'step', id: gPathNode.id })}><i className="fa-solid fa-arrow-left" /></button>
                  <div style={{ marginLeft: 6 }}><h3>Path: {gPath.name}</h3><p>Who takes this path's arrow.</p></div>
                  <button className="wf-x" style={{ marginLeft: 'auto' }} onClick={() => setSel(null)}><i className="fa-solid fa-xmark" /></button>
                </div>
                <div className="wf-panel-body">
                  <PathEditor key={gPath.id} path={{ ...gPath, steps: [] }} steps={asSteps(g)} options={options} isLast={(gPathNode.paths || []).slice(-1)[0]?.id === gPath.id}
                    onChange={np => updateNode(gPathNode.id, n => ({ ...n, paths: (n.paths || []).map(p => (p.id === gPath.id ? { ...p, name: np.name, match: np.match, conditions: np.conditions } : p)) }))} />
                </div>
              </>
            )}
            {selPath && selPathStep && (
              <>
                <div className="wf-panel-head"><span className="wf-ico orange"><i className="fa-solid fa-code-branch" /></span><div><h3>Path: {selPath.name}</h3><p>Who goes down this branch.</p></div><button className="wf-x" style={{ marginLeft: 'auto' }} onClick={() => setSel(null)}><i className="fa-solid fa-xmark" /></button></div>
                <div className="wf-panel-body">
                  <PathEditor key={selPath.id} path={selPath} steps={wf.steps} options={options} isLast={(selPathStep.paths || []).slice(-1)[0]?.id === selPath.id}
                    onChange={np => setSteps(st => updatePath(st, selPathStep.id, selPath.id, () => np))} />
                </div>
              </>
            )}
            {!sel && (
              <>
                <div className="wf-panel-head"><span className="wf-ico indigo"><i className="fa-solid fa-diagram-project" /></span><div><h3>{wf.name}</h3><p>Click a card to edit it. Click the WHEN card to choose what starts it and when (any time or office hours). Press + to add a step.</p></div></div>
                <div className="wf-panel-body">
                  {problems.length ? (
                    <div className="wf-warn">
                      <b>Before switching on, fix:</b>
                      <ul className="wf-problems">{problems.map((p, i) => <li key={i} onClick={() => p.stepId && setSel({ kind: 'step', id: p.stepId })}>{p.message}</li>)}</ul>
                      {dirty && <div style={{ marginTop: 6 }}>Save to check again.</div>}
                    </div>
                  ) : <div className="wf-ok">Everything needed is filled in{dirty ? ' (save to confirm)' : ''}.</div>}
                  {wf.stats && <p className="wf-small wf-muted">Started {wf.stats.started} · completed {wf.stats.completed} · stopped {wf.stats.stopped} · failed {wf.stats.failed}</p>}
                  {graphMode
                    ? <div className="wf-info"><b>How it runs.</b> Each person follows the arrows from the WHEN box. Drag from a dot under a box to any step to connect it — a question gets one dot per option, Paths one per path plus Else. Let go on empty space to add a new step there. Select an arrow or box and press Delete to remove it. “Ask a question” and “Wait” steps pause only that person; editing a live workflow is fine.</div>
                    : <div className="wf-info"><b>How it runs.</b> Each person goes through the steps top to bottom. “Ask a question” and “Wait” steps pause only that person. Editing a live workflow is fine: people continue from the step they are on.</div>}
                </div>
              </>
            )}
          </aside>
        </div>
      </div>

      {(picker || canvasAdd) && copyFrom && (
        <div className="wf-overlay" onClick={closePicker}>
          <div className="wf-modal narrow" onClick={e => e.stopPropagation()}>
            <div className="wf-modal-head">
              <button className="wf-x" aria-label="Back" onClick={() => setCopyFrom(null)}><i className="fa-solid fa-arrow-left" /></button>
              <h3 style={{ marginLeft: 6 }}>Copy steps from…</h3>
              <button className="wf-x" style={{ marginLeft: 'auto' }} onClick={closePicker}><i className="fa-solid fa-xmark" /></button>
            </div>
            <div className="wf-modal-body">
              <div className="wf-info">All its steps are copied in here. After that they are separate — changing one workflow does not change the other. (To keep them linked, use the “Run another workflow” step instead.)</div>
              {!copyFrom.length && <div className="wf-muted" style={{ padding: '10px 0' }}>Loading…</div>}
              {copyFrom.map(w => (
                <button key={w._id} className="wf-pick" style={{ width: '100%', marginTop: 8 }} onClick={() => copyIn(w)} disabled={!w.stepCount}>
                  <span className="wf-ico indigo"><i className="fa-solid fa-diagram-project" /></span>
                  <span><b>{w.name}</b><small>{w.stepCount} step{w.stepCount === 1 ? '' : 's'} · {w.status === 'active' ? 'On' : w.status === 'paused' ? 'Paused' : 'Draft'}</small></span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {(picker || canvasAdd) && !copyFrom && (
        <div className="wf-overlay" onClick={closePicker}>
          <div className="wf-modal" onClick={e => e.stopPropagation()}>
            <div className="wf-modal-head"><h3>Add a step</h3><button className="wf-x" onClick={closePicker}><i className="fa-solid fa-xmark" /></button></div>
            <div className="wf-modal-body">
              <div className="wf-picker-group">
                <h4>From another workflow</h4>
                <div className="wf-picker-grid">
                  <button className="wf-pick" onClick={openCopy}>
                    <span className="wf-ico indigo"><i className="fa-regular fa-copy" /></span>
                    <span><b>Copy steps from another workflow</b><small>Paste all of its steps in here, then change them as you like.</small></span>
                  </button>
                  <button className="wf-pick" onClick={() => pick('run_workflow' as StepType)}>
                    <span className={`wf-ico ${STEPS.run_workflow.tone}`}><i className={`fa-solid ${STEPS.run_workflow.icon}`} /></span>
                    <span><b>{STEPS.run_workflow.label}</b><small>Linked: it runs that workflow as it is, so later changes to it apply here too.</small></span>
                  </button>
                </div>
              </div>
              {STEP_GROUPS.map(g => (
                <div className="wf-picker-group" key={g}>
                  <h4>{g}</h4>
                  <div className="wf-picker-grid">
                    {(Object.keys(STEPS) as StepType[]).filter(t => STEPS[t].group === g && t !== 'run_workflow').map(t => (
                      <button key={t} className="wf-pick" onClick={() => pick(t)}>
                        <span className={`wf-ico ${STEPS[t].tone}`}><i className={`fa-solid ${STEPS[t].icon}`} /></span>
                        <span><b>{STEPS[t].label}</b><small>{STEPS[t].what}</small></span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {showRuns && (
        <div className="wf-overlay" onClick={() => setShowRuns(false)}>
          <div className="wf-modal" style={{ maxWidth: 980 }} onClick={e => e.stopPropagation()}>
            <div className="wf-modal-head"><h3>Runs — {wf.name}</h3><button className="wf-x" onClick={() => setShowRuns(false)}><i className="fa-solid fa-xmark" /></button></div>
            <div className="wf-modal-body"><Runs workflowId={wf._id} compact /></div>
          </div>
        </div>
      )}

      {showTest && <TestRun wf={wf} docked={view === 'canvas' && !narrow} onRun={setRunView} onClose={() => { setShowTest(false); setRunView(null); }} />}
    </div>
  );
};

/** Put one lead through the workflow now (real messages), and follow it live. */
const LIVE = ['running', 'waiting'];
const TestRun: React.FC<{ wf: Workflow; onClose: () => void; docked?: boolean; onRun?: (r: RunDetail | null) => void }> = ({ wf, onClose, docked, onRun }) => {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<TestLead[]>([]);
  const [lead, setLead] = useState<TestLead | null>(null);
  const [message, setMessage] = useState('');
  const [fastWaits, setFastWaits] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [runId, setRunId] = useState('');
  const [run, setRun] = useState<RunDetail | null>(null);
  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return undefined; }
    const t = setTimeout(() => workflowApi.findLeads(q.trim()).then(setFound).catch(() => setFound([])), 300);
    return () => clearTimeout(t);
  }, [q]);
  // Follow the run while it is going (every 2 s); stop once it has ended.
  useEffect(() => {
    if (!runId) return undefined;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const r = await workflowApi.run(runId);
        if (!alive) return;
        setRun(r);
        onRun?.(r);
        if (LIVE.includes(r.status)) timer = setTimeout(tick, 2000);
      } catch { if (alive) timer = setTimeout(tick, 4000); }
    };
    tick();
    return () => { alive = false; clearTimeout(timer); };
  }, [runId]); // eslint-disable-line react-hooks/exhaustive-deps
  const start = async () => {
    if (!lead) return;
    setBusy(true); setErr(''); setRun(null); setRunId('');
    try {
      const r = await workflowApi.test(wf._id, lead._id, message, fastWaits);
      setRun({ _id: r.runId, status: r.status as RunDetail['status'], log: r.log, answers: {}, currentStep: null });
      setRunId(r.runId);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const skipWait = async () => {
    if (!runId) return;
    try { await workflowApi.continueRun(runId); setRun(await workflowApi.run(runId)); } catch (e: any) { setErr(e.message); }
  };
  const stop = async () => {
    if (!runId) return;
    try { await workflowApi.stopRun(runId); setRun(await workflowApi.run(runId)); } catch (e: any) { setErr(e.message); }
  };
  const status = run ? (
    run.status === 'waiting' && run.phase === 'menu' ? { text: 'List open — tap another option on WhatsApp', cls: '' }
      : run.status === 'waiting' && run.waitingFor === 'child' ? { text: `Waiting for another workflow to finish${run.currentStep ? ` (step ${run.currentStep.number})` : ''}`, cls: '' }
      : run.status === 'waiting' && run.waitingFor === 'reply' ? { text: `Waiting for a reply on WhatsApp${run.currentStep ? ` (step ${run.currentStep.number})` : ''}`, cls: '' }
        : run.status === 'waiting' ? { text: `Waiting${run.currentStep ? ` at step ${run.currentStep.number}` : ''}`, cls: '' }
          : run.status === 'running' ? { text: 'Running…', cls: '' }
            : run.status === 'completed' ? { text: 'Finished', cls: 'done' }
              : { text: run.status === 'failed' ? 'Failed' : 'Stopped', cls: 'bad' }
  ) : null;
  const usesFreeText = JSON.stringify(wf.steps).match(/"type":"(send_message|send_media|ask_question|ai_reply)"/);
  return (
    <div className={docked ? 'wf-dock' : 'wf-overlay'} onClick={docked ? undefined : onClose}>
      <div className="wf-modal narrow" onClick={e => e.stopPropagation()}>
        <div className="wf-modal-head"><h3>Test run{docked && run ? <small className="wf-muted" style={{ fontWeight: 400, marginLeft: 8 }}>the step it is on lights up green</small> : null}</h3><button className="wf-x" onClick={onClose}><i className="fa-solid fa-xmark" /></button></div>
        <div className="wf-modal-body">
          <div className="wf-warn">This really runs the steps for the lead you pick — messages are sent and the lead is updated. Create a test lead with your own WhatsApp number to try it safely. Works for drafts too.</div>
          {!lead ? (
            <div className="wf-field">
              <label>Lead</label>
              <input className="wf-input" autoFocus placeholder="Search name, phone or email" value={q} onChange={e => setQ(e.target.value)} />
              {found.map(l => <button key={l._id} className="wf-pick" style={{ width: '100%', marginTop: 6 }} onClick={() => setLead(l)}><span><b>{l.name}</b><small>{l.phone}</small></span></button>)}
            </div>
          ) : (
            <div className="wf-row" style={{ marginBottom: 12 }}><b>{lead.name}</b><span className="wf-muted">{lead.phone}</span><button className="wf-btn sm" onClick={() => { setLead(null); setRun(null); setRunId(''); }}>Change</button></div>
          )}
          {lead && lead.windowOpen === false && usesFreeText && (
            <div className="wf-warn">
              <b>{lead.name} has not messaged you in the last 24 hours.</b> WhatsApp blocks normal messages, files and questions until they do, so the welcome would be skipped.
              Send “hi” from {lead.phone} to your WhatsApp number first, or give the first message a fallback template.
            </div>
          )}
          {wf.trigger.type === 'message_received' && (
            <div className="wf-field"><label>Pretend they sent</label><input className="wf-input" value={message} onChange={e => setMessage(e.target.value)} placeholder="What are the fees?" /></div>
          )}
          <label className="wf-check-row"><input type="checkbox" checked={fastWaits} onChange={e => setFastWaits(e.target.checked)} /><span>Shorten waits<small>Every wait lasts a few seconds, so you can watch the whole flow now. Questions still wait for your reply.</small></span></label>
          {err && <div className="wf-err">{err}</div>}
          {run && status && (
            <>
              <div className="wf-test-status">
                <span className={`pill ${status.cls}`}>{status.text}</span>
                {run.status === 'waiting' && (run.waitingFor === 'time' || run.waitingFor === 'child') && <button className="wf-btn sm" onClick={skipWait}><i className="fa-solid fa-forward" /> Skip wait</button>}
                {LIVE.includes(run.status) && <button className="wf-btn sm" onClick={stop}>Stop</button>}
              </div>
              <ul className="wf-log">{run.log.map((l, i) => <li key={i} className={l.ok ? '' : 'bad'}><time>{new Date(l.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</time>{l.note}</li>)}</ul>
              {run.endReason && !LIVE.includes(run.status) && <small className="wf-hint">{run.endReason}</small>}
            </>
          )}
        </div>
        <div className="wf-modal-foot">
          <button className="wf-btn" onClick={onClose}>Close</button>
          <button className="wf-btn primary" disabled={!lead || busy} onClick={start}>{busy ? 'Starting…' : run ? 'Run again' : 'Run now'}</button>
        </div>
      </div>
    </div>
  );
};

export default Builder;
