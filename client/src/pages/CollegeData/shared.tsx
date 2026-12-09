import React, { useEffect, useState } from 'react';
import { collegeDataApi, College, Facets, Filter, HOW, ago, LastConnected } from '../../api/collegeDataApi';

export type Perms = { canManage: boolean; canSend: boolean; canExport: boolean };

export const Modal: React.FC<{ title: string; onClose: () => void; wide?: boolean; children: React.ReactNode }> = ({ title, onClose, wide, children }) => (
  <div className="emp-modal-back" onClick={onClose}>
    <div className={`emp-modal ${wide ? 'cd-wide' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
      <h2>{title}</h2>
      {children}
    </div>
  </div>
);

/** "12 days ago · WhatsApp · Diwali wishes · read" */
export const LastLine: React.FC<{ last: LastConnected | null }> = ({ last }) => {
  if (!last) return <span className="emp-muted">Never contacted</span>;
  return (
    <span className="cd-last">
      <b>{ago(last.at)}</b> · {HOW[last.how] || last.how}
      {last.what ? <> · <span className="cd-last-what">{last.what}</span></> : null}
      {last.status ? <span className={`cd-dot ${last.status}`}> {last.status}</span> : null}
    </span>
  );
};

/** Pick many from a list of chips. */
export const Chips: React.FC<{ options: { value: string; label: string; count?: number }[]; value: string[]; onChange: (v: string[]) => void; empty?: string }> = ({ options, value, onChange, empty }) => {
  if (!options.length) return <span className="emp-muted cd-small">{empty || 'None yet'}</span>;
  return (
    <div className="cd-chips">
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button key={o.value} type="button" className={`cd-chip ${on ? 'on' : ''}`} onClick={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])}>
            {o.label}{o.count !== undefined ? <i>{o.count}</i> : null}
          </button>
        );
      })}
    </div>
  );
};

/** Who: college, passout year, branch, source, tag, upload, last contact. Shared by Contacts and Send. */
export const FilterPanel: React.FC<{ value: Filter; onChange: (f: Filter) => void; colleges: College[]; uploads?: { _id: string; label: string; count: number }[] }> = ({ value, onChange, colleges, uploads }) => {
  const [facets, setFacets] = useState<Facets | null>(null);
  const collegeKey = (value.collegeIds || []).join(',');
  useEffect(() => { collegeDataApi.facets(value.collegeIds).then(setFacets).catch(() => undefined); }, [collegeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch: Partial<Filter>) => onChange({ ...value, ...patch });
  const contactMode = value.neverContacted ? 'never' : value.notContactedDays ? String(value.notContactedDays) : '';
  return (
    <div className="cd-filters">
      <div className="cd-filter"><label className="emp-label">College</label>
        <Chips options={colleges.map((c) => ({ value: c._id, label: c.name, count: c.total }))} value={value.collegeIds || []} onChange={(v) => set({ collegeIds: v })} empty="No colleges yet" />
      </div>
      <div className="cd-filter"><label className="emp-label">Passout year</label>
        <Chips options={(facets?.years || []).map((y) => ({ value: String(y.value), label: String(y.value), count: y.count }))} value={(value.passoutYears || []).map(String)} onChange={(v) => set({ passoutYears: v.map(Number) })} />
      </div>
      {!!facets?.branches.length && <div className="cd-filter"><label className="emp-label">Branch</label>
        <Chips options={facets.branches.map((b) => ({ value: b.value, label: b.value, count: b.count }))} value={value.branches || []} onChange={(v) => set({ branches: v })} />
      </div>}
      {!!facets?.sources.length && <div className="cd-filter"><label className="emp-label">Got data from</label>
        <Chips options={facets.sources.map((b) => ({ value: b.value, label: b.value, count: b.count }))} value={value.sources || []} onChange={(v) => set({ sources: v })} />
      </div>}
      {!!facets?.tags.length && <div className="cd-filter"><label className="emp-label">Tags</label>
        <Chips options={facets.tags.map((b) => ({ value: b.value, label: b.value, count: b.count }))} value={value.tags || []} onChange={(v) => set({ tags: v })} />
      </div>}
      {!!uploads?.length && <div className="cd-filter"><label className="emp-label">Upload</label>
        <select className="emp-select" value={(value.importIds || [])[0] || ''} onChange={(e) => set({ importIds: e.target.value ? [e.target.value] : [] })}>
          <option value="">Any upload</option>
          {uploads.map((u) => <option key={u._id} value={u._id}>{u.label} ({u.count})</option>)}
        </select>
      </div>}
      <div className="cd-filter"><label className="emp-label">Last contacted</label>
        <select className="emp-select" value={contactMode} onChange={(e) => {
          const v = e.target.value;
          set({ neverContacted: v === 'never', notContactedDays: v && v !== 'never' ? Number(v) : undefined });
        }}>
          <option value="">Any time</option>
          <option value="never">Never contacted</option>
          <option value="7">Not in the last 7 days</option>
          <option value="30">Not in the last 30 days</option>
          <option value="90">Not in the last 90 days</option>
        </select>
      </div>
    </div>
  );
};

export const hasFilter = (f: Filter) => !!(f.collegeIds?.length || f.passoutYears?.length || f.branches?.length || f.sources?.length || f.tags?.length || f.importIds?.length || f.notContactedDays || f.neverContacted || f.search);
