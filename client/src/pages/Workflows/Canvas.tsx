import React, { useCallback, useEffect, useMemo } from 'react';
import {
  ReactFlow, ReactFlowProvider, Background, Controls, MiniMap, Handle, Position, MarkerType,
  useNodesState, useEdgesState, useReactFlow, Node, Edge, NodeProps, Connection, OnConnectEnd, OnNodesChange, OnEdgesChange, OnNodeDrag,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { WfGraph, GNode, Options } from '../../api/workflowApi';
import { STEPS, stepSummary } from './meta';
import { outputs, setOutput, removeNodes, asStep, reachable, Output, NODE_W, TRIGGER_ID, widthOf } from './graph';
import './canvas.css';

/**
 * The Figma-style builder: boxes you drag anywhere, arrows you draw from a box's output dot to any
 * box (also an earlier one). Dropping an arrow on empty canvas offers a new step there.
 * Lazy-loaded by Builder (React Flow is only needed on this page).
 */

export interface CanvasProps {
  graph: WfGraph;
  trigger: { label: string; icon: string; app: string; summary: string };
  numbers: Record<string, string>;
  options: Options | null;
  problems: Record<string, string[]>;
  selectedId: string | null;
  /** A test run being watched: the box it is on, and the boxes it went through. */
  run?: { currentId?: string | null; doneIds: string[] } | null;
  readOnly?: boolean;
  onSelect: (id: string | null) => void;
  onChange: (g: WfGraph) => void;
  /** An arrow dropped on empty canvas (or "+ Add step"): open the step picker for a box at `pos`. */
  onAddAt: (from: { nodeId: string; handle: string } | null, pos: { x: number; y: number }) => void;
}

type StepData = {
  node: GNode; number: string; summary: string; problems?: string[];
  sel: boolean; running: boolean; done: boolean; faded: boolean; outs: Output[]; readOnly: boolean;
};
type TriggerData = { label: string; icon: string; app: string; summary: string; sel: boolean; readOnly: boolean };

const StepNode: React.FC<NodeProps<Node<StepData>>> = ({ data }) => {
  const { node, number, summary, problems, sel, running, done, faded, outs, readOnly } = data;
  const meta = STEPS[node.type];
  const many = outs.length > 1;
  return (
    <div className={`wfc-node ${sel ? 'sel' : ''} ${problems ? 'bad' : ''} ${running ? 'running' : ''} ${done ? 'done' : ''} ${faded ? 'faded' : ''}`} style={{ width: widthOf(node) }} title={problems ? problems.join('\n') : ''}>
      <Handle type="target" position={Position.Top} className="wfc-in" isConnectable={!readOnly} />
      <div className="wfc-top">
        {problems ? <i className="fa-solid fa-circle-exclamation wfc-bang" /> : <i className="fa-solid fa-circle-check wfc-check" />}
        <span className={`wf-app ${meta.tone}`}><i className={`fa-solid ${meta.icon}`} /> {meta.app}</span>
        {running && <span className="wfc-live">● now</span>}
      </div>
      <div className="wfc-title">{number}. {meta.label}</div>
      <div className="wfc-sum">{summary}</div>
      {many && (
        <div className="wfc-outs">
          {outs.map(o => (
            <div key={o.handle} className={`wfc-out ${o.kind} ${o.target ? 'on' : ''}`} title={o.target ? `${o.label} → connected` : `${o.label}: drag from the dot to a step`}>
              <span>{o.label}</span>
              <Handle type="source" position={Position.Bottom} id={o.handle} className="wfc-dot" isConnectable={!readOnly} />
            </div>
          ))}
        </div>
      )}
      {outs.length === 1 && <Handle type="source" position={Position.Bottom} id={outs[0].handle} className="wfc-dot single" isConnectable={!readOnly} />}
    </div>
  );
};

const TriggerNode: React.FC<NodeProps<Node<TriggerData>>> = ({ data }) => (
  <div className={`wfc-node trigger ${data.sel ? 'sel' : ''}`} style={{ width: NODE_W }}>
    <div className="wfc-top">
      <i className="fa-solid fa-circle-check wfc-check" />
      <span className="wf-app trigger orange"><i className={`fa-solid ${data.icon}`} /> {data.app}</span>
      <span className="wfc-when">WHEN</span>
    </div>
    <div className="wfc-title">{data.label}</div>
    <div className="wfc-sum">{data.summary}</div>
    <Handle type="source" position={Position.Bottom} id="start" className="wfc-dot single" isConnectable={!data.readOnly} />
  </div>
);

const NODE_TYPES = { step: StepNode, trigger: TriggerNode };
const ARROW = { type: MarkerType.ArrowClosed, width: 18, height: 18 };

const Inner: React.FC<CanvasProps> = ({ graph, trigger, numbers, options, problems, selectedId, run, readOnly = false, onSelect, onChange, onAddAt }) => {
  const flow = useReactFlow();
  const live = useMemo(() => reachable(graph), [graph]);
  const done = useMemo(() => new Set(run?.doneIds || []), [run]);

  const build = useCallback((): Node[] => {
    const start = graph.nodes.find(n => n.id === graph.start);
    const t: Node<TriggerData> = {
      id: TRIGGER_ID, type: 'trigger', position: { x: start?.x ?? 0, y: (start?.y ?? 0) - 170 },
      data: { ...trigger, sel: selectedId === TRIGGER_ID, readOnly }, draggable: false, deletable: false, selected: selectedId === TRIGGER_ID,
    };
    return [t, ...graph.nodes.map((n): Node<StepData> => ({
      id: n.id, type: 'step', position: { x: n.x ?? 0, y: n.y ?? 0 }, selected: selectedId === n.id, deletable: !readOnly,
      data: {
        node: n, number: numbers[n.id] || '?', summary: stepSummary(asStep(n), options, numbers), problems: problems[n.id],
        sel: selectedId === n.id, running: run?.currentId === n.id, done: done.has(n.id) && run?.currentId !== n.id, faded: !live.has(n.id), outs: outputs(n), readOnly,
      },
    }))];
  }, [graph, trigger, numbers, options, problems, selectedId, run, done, live, readOnly]);

  const buildEdges = useCallback((): Edge[] => {
    const out: Edge[] = [];
    if (graph.start) out.push({ id: `${TRIGGER_ID}::start`, source: TRIGGER_ID, sourceHandle: 'start', target: graph.start, markerEnd: ARROW, className: 'wfc-edge start', deletable: !readOnly });
    graph.nodes.forEach(n => {
      outputs(n).forEach(o => {
        if (!o.target) return;
        const walked = done.has(n.id) && (done.has(o.target) || run?.currentId === o.target);
        out.push({ id: `${n.id}::${o.handle}`, source: n.id, sourceHandle: o.handle, target: o.target, markerEnd: ARROW, className: `wfc-edge ${o.kind} ${walked ? 'walked' : ''}`, deletable: !readOnly, type: 'smoothstep' });
      });
      if (n.type === 'goto' && n.config?.targetId) {
        out.push({ id: `goto::${n.id}`, source: n.id, sourceHandle: 'next', target: String(n.config.targetId), markerEnd: ARROW, className: 'wfc-edge goto', deletable: false, selectable: false, type: 'smoothstep', label: `back · up to ${n.config.maxTimes || 5}×` });
      }
    });
    return out;
  }, [graph, done, run, readOnly]);

  const [nodes, setNodes, onNodesChangeBase] = useNodesState<Node>(build());
  const [edges, setEdges, onEdgesChangeBase] = useEdgesState<Edge>(buildEdges());
  useEffect(() => { setNodes(build()); }, [build, setNodes]);
  useEffect(() => { setEdges(buildEdges()); }, [buildEdges, setEdges]);

  // Removing boxes / arrows (Delete key or the edge's x) changes the workflow; the rest is view state.
  const onNodesChange: OnNodesChange<Node> = useCallback(changes => {
    const removed: string[] = [];
    // Selection is the Builder's (selectedId); removals go to the workflow; the rest (drag, size) is view state.
    for (const c of Array.from(changes)) {
      if (c.type === 'remove') { if (c.id !== TRIGGER_ID) removed.push(c.id); changes.remove(c); } else if (c.type === 'select') changes.remove(c);
    }
    if (removed.length) { onChange(removeNodes(graph, removed)); if (selectedId && removed.includes(selectedId)) onSelect(null); }
    if (!changes.isEmpty()) onNodesChangeBase(changes);
  }, [graph, onChange, onNodesChangeBase, onSelect, selectedId]);

  const onEdgesChange: OnEdgesChange<Edge> = useCallback(changes => {
    let g = graph;
    let touched = false;
    for (const c of Array.from(changes)) {
      if (c.type !== 'remove') continue;
      changes.remove(c);
      const [src, handle] = c.id.split('::');
      if (src === 'goto') continue;
      touched = true;
      g = src === TRIGGER_ID ? { ...g, start: null } : setOutput(g, src, handle, null);
    }
    if (touched) onChange(g);
    if (!changes.isEmpty()) onEdgesChangeBase(changes);
  }, [graph, onChange, onEdgesChangeBase]);

  const onConnect = useCallback((c: Connection) => {
    if (!c.source || !c.target || c.target === TRIGGER_ID) return;
    if (c.source === TRIGGER_ID) onChange({ ...graph, start: c.target });
    else onChange(setOutput(graph, c.source, c.sourceHandle || 'next', c.target));
  }, [graph, onChange]);

  // An arrow let go on a box (anywhere on it, not only its top dot) connects to it; let go on empty
  // canvas, it puts a new step there, already connected.
  const onConnectEnd: OnConnectEnd = useCallback((event, state) => {
    if (readOnly || state.isValid || !state.fromNode) return;
    const p = 'changedTouches' in event ? event.changedTouches[0] : (event as MouseEvent);
    const from = { nodeId: state.fromNode.id, handle: state.fromHandle?.id || 'next' };
    const onBox = document.elementFromPoint(p.clientX, p.clientY)?.closest('.react-flow__node')?.getAttribute('data-id');
    if (onBox) {
      if (onBox !== TRIGGER_ID && onBox !== from.nodeId) onConnect({ source: from.nodeId, sourceHandle: from.handle, target: onBox, targetHandle: null });
      return;
    }
    const pos = flow.screenToFlowPosition({ x: p.clientX, y: p.clientY });
    onAddAt(from, { x: pos.x - NODE_W / 2, y: pos.y });
  }, [flow, onAddAt, onConnect, readOnly]);

  const onNodeDragStop: OnNodeDrag<Node> = useCallback((_e, _n, moved) => {
    const at = new Map(moved.filter(m => m.id !== TRIGGER_ID).map(m => [m.id, m.position]));
    if (!at.size) return;
    onChange({ ...graph, nodes: graph.nodes.map(n => (at.has(n.id) ? { ...n, x: Math.round(at.get(n.id)!.x), y: Math.round(at.get(n.id)!.y) } : n)) });
  }, [graph, onChange]);

  return (
    <ReactFlow
      nodes={nodes} edges={edges} nodeTypes={NODE_TYPES}
      onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect} onConnectEnd={onConnectEnd}
      onNodeDragStop={onNodeDragStop}
      onNodeClick={(_e, n) => onSelect(n.id)} onPaneClick={() => onSelect(null)}
      isValidConnection={c => c.target !== TRIGGER_ID && c.source !== c.target}
      nodesDraggable={!readOnly} nodesConnectable={!readOnly} elementsSelectable connectOnClick={false} connectionRadius={28}
      deleteKeyCode={readOnly ? null : ['Delete', 'Backspace']}
      fitView fitViewOptions={{ padding: 0.2, maxZoom: 1 }} minZoom={0.2} maxZoom={1.6}
      proOptions={{ hideAttribution: true }}
      defaultEdgeOptions={{ type: 'smoothstep' }}
    >
      <Background gap={18} size={1.2} color="#CBD5E1" />
      <Controls showInteractive={false} position="bottom-left" />
      <MiniMap pannable zoomable position="bottom-right" nodeStrokeWidth={2} nodeColor={n => (n.id === TRIGGER_ID ? '#FDBA74' : (n.data as any)?.running ? '#22C55E' : '#C7D2FE')} />
    </ReactFlow>
  );
};

/** The canvas. Fills its parent; the parent must have a height. */
const Canvas: React.FC<CanvasProps> = props => (
  <div className="wfc-wrap">
    <ReactFlowProvider><Inner {...props} /></ReactFlowProvider>
  </div>
);

export default Canvas;
