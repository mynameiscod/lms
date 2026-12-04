import React, { useMemo } from 'react';
import { WfGraph, Options } from '../../api/workflowApi';
import { STEPS, stepSummary } from './meta';
import { outputs, setOutput, ordered, asStep, reachable, TRIGGER_ID } from './graph';

/**
 * List view of a boxes-and-arrows workflow: every step in number order, each with where its
 * outputs go (a dropdown per output). Same workflow as the canvas, edited either way.
 */
interface Props {
  graph: WfGraph;
  numbers: Record<string, string>;
  options: Options | null;
  problems: Record<string, string[]>;
  selectedId: string | null;
  trigger: { label: string; summary: string; icon: string; app: string };
  onSelect: (id: string | null) => void;
  onChange: (g: WfGraph) => void;
  onAdd: () => void;
}

/** The side panel's "Where it goes": one dropdown per output of the selected box. */
export const OutputsEditor: React.FC<{ graph: WfGraph; nodeId: string; numbers: Record<string, string>; onChange: (g: WfGraph) => void }> = ({ graph, nodeId, numbers, onChange }) => {
  const n = graph.nodes.find(x => x.id === nodeId);
  if (!n) return null;
  const outs = outputs(n);
  if (!outs.length) return null;
  const others = ordered(graph).filter(x => x.id !== nodeId);
  return (
    <div className="wf-field">
      <label>Where it goes</label>
      {outs.map(o => (
        <div className={`wfl-out ${o.kind}`} key={o.handle}>
          <span title={o.label}>{o.label}</span>
          <select className="wf-select wfl-target" aria-label={o.label} value={o.target || ''} onChange={e => onChange(setOutput(graph, nodeId, o.handle, e.target.value || null))}>
            <option value="">End here</option>
            {others.map(x => <option key={x.id} value={x.id}>→ {numbers[x.id]}. {STEPS[x.type].label}</option>)}
          </select>
        </div>
      ))}
      <small>Or drag from a dot under the box on the canvas to any step — also an earlier one, to run it again.</small>
    </div>
  );
};

const GraphList: React.FC<Props> = ({ graph, numbers, options, problems, selectedId, trigger, onSelect, onChange, onAdd }) => {
  const list = useMemo(() => ordered(graph), [graph]);
  const live = useMemo(() => reachable(graph), [graph]);
  const label = (id: string) => {
    const n = graph.nodes.find(x => x.id === id);
    return n ? `${numbers[id]}. ${STEPS[n.type].label}` : '?';
  };
  const Target: React.FC<{ value: string | null; self: string; onPick: (v: string | null) => void; aria: string }> = ({ value, self, onPick, aria }) => (
    <select className="wf-select wfl-target" aria-label={aria} value={value || ''} onClick={e => e.stopPropagation()} onChange={e => onPick(e.target.value || null)}>
      <option value="">End here</option>
      {list.filter(n => n.id !== self).map(n => <option key={n.id} value={n.id}>→ {label(n.id)}</option>)}
    </select>
  );
  return (
    <div className="wfl">
      <div className={`wf-node wfl-card ${selectedId === TRIGGER_ID ? 'sel' : ''}`} onClick={() => onSelect(TRIGGER_ID)}>
        <div className="wf-node-top">
          <i className="fa-solid fa-circle-check wf-check" />
          <span className="wf-app trigger orange"><i className={`fa-solid ${trigger.icon}`} /> {trigger.app}</span>
          <span className="wf-small wf-muted" style={{ marginLeft: 'auto' }}>WHEN</span>
        </div>
        <div className="wf-node-title">{trigger.label}</div>
        <div className="wf-node-sum">{trigger.summary}</div>
        <div className="wfl-outs" onClick={e => e.stopPropagation()}>
          <div className="wfl-out"><span>Starts at</span>
            <select className="wf-select wfl-target" aria-label="First step" value={graph.start || ''} onChange={e => onChange({ ...graph, start: e.target.value || null })}>
              <option value="">Choose…</option>
              {list.map(n => <option key={n.id} value={n.id}>→ {label(n.id)}</option>)}
            </select>
          </div>
        </div>
      </div>
      {list.map(n => {
        const meta = STEPS[n.type];
        const bad = problems[n.id];
        const outs = outputs(n);
        return (
          <div key={n.id} className={`wf-node wfl-card ${selectedId === n.id ? 'sel' : ''} ${bad ? 'bad' : ''} ${live.has(n.id) ? '' : 'faded'}`} onClick={() => onSelect(n.id)} title={bad ? bad.join('\n') : ''}>
            <div className="wf-node-top">
              {bad ? <i className="fa-solid fa-circle-exclamation wf-bang" /> : <i className="fa-solid fa-circle-check wf-check" />}
              <span className={`wf-app ${meta.tone}`}><i className={`fa-solid ${meta.icon}`} /> {meta.app}</span>
              {!live.has(n.id) && <span className="wf-small wf-muted" style={{ marginLeft: 'auto' }}>not connected</span>}
            </div>
            <div className="wf-node-title">{numbers[n.id]}. {meta.label}</div>
            <div className="wf-node-sum">{stepSummary(asStep(n), options, numbers)}</div>
            {outs.length > 0 && (
              <div className="wfl-outs">
                {outs.map(o => (
                  <div className={`wfl-out ${o.kind}`} key={o.handle}>
                    <span title={o.label}>{o.label}</span>
                    <Target value={o.target} self={n.id} aria={`${label(n.id)}: ${o.label}`} onPick={v => onChange(setOutput(graph, n.id, o.handle, v))} />
                  </div>
                ))}
              </div>
            )}
            {n.type === 'goto' && n.config?.targetId && <div className="wf-small wf-muted" style={{ marginTop: 6 }}>Goes back to {label(String(n.config.targetId))} (up to {n.config.maxTimes || 5}×)</div>}
          </div>
        );
      })}
      <button className="wf-btn wfl-add" onClick={onAdd}><i className="fa-solid fa-plus" /> Add a step</button>
    </div>
  );
};

export default GraphList;
