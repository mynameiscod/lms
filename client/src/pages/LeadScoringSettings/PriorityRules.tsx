import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { leadScoringApi } from '../../api';

/**
 * The priority rules (2026-12-07): one fixed decision, not points. The years and extra course names
 * are settings; the degree rules are fixed (server: services/leadPriority/priorityRules.ts).
 */
export interface PriorityRuleSettings { hotYears: number[]; warmYears: number[]; courseNames: string[] }
export const DEFAULT_RULES: PriorityRuleSettings = { hotYears: [2026, 2027], warmYears: [2025], courseNames: [] };

const Chip: React.FC<{ p: 'hot' | 'warm' | 'cold' }> = ({ p }) => (
  <span className={`lsp-chip ${p}`}><i className={`fa-solid ${p === 'hot' ? 'fa-fire' : p === 'warm' ? 'fa-temperature-half' : 'fa-snowflake'}`} aria-hidden="true" /> {p === 'hot' ? 'Hot' : p === 'warm' ? 'Warm' : 'Cold'}</span>
);

/** A small list editor: type and press Enter (or Add); × removes. */
const ListInput: React.FC<{ values: string[]; onChange: (v: string[]) => void; placeholder: string; numeric?: boolean; label: string }> = ({ values, onChange, placeholder, numeric, label }) => {
  const [draft, setDraft] = useState('');
  const add = () => {
    const parts = draft.split(',').map(x => x.trim()).filter(Boolean)
      .filter(x => !numeric || (/^\d{4}$/.test(x) && Number(x) > 1990 && Number(x) < 2100));
    const next = [...values];
    for (const x of parts) if (!next.some(v => v.toLowerCase() === x.toLowerCase())) next.push(x);
    onChange(numeric ? next.map(Number).sort((a, b) => a - b).map(String) : next);
    setDraft('');
  };
  return (
    <div className="lsp-list">
      {values.map(v => (
        <span key={v} className="lsp-tag">{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter(x => x !== v))}>×</button></span>
      ))}
      <input
        aria-label={label} value={draft} placeholder={placeholder} inputMode={numeric ? 'numeric' : undefined}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
        onBlur={() => draft.trim() && add()}
      />
    </div>
  );
};

const PriorityRules: React.FC<{
  rules: PriorityRuleSettings;
  onChange: (r: PriorityRuleSettings) => void;
  offeredCourses: { key: string; name: string }[];
}> = ({ rules, onChange, offeredCourses }) => {
  const [t, setT] = useState({ passoutYear: '', qualification: '', course: '' });
  const [result, setResult] = useState<{ priority: 'hot' | 'warm' | 'cold'; reason: string } | null>(null);
  const [trying, setTrying] = useState(false);
  const hot = rules.hotYears.join(' or ') || '—';
  const warm = rules.warmYears.join(' or ') || '—';
  const allYears = [...rules.hotYears, ...rules.warmYears].sort((a, b) => a - b).join(', ') || '—';

  const tryIt = async () => {
    setTrying(true);
    try {
      const r: any = await leadScoringApi.tryRules({ ...t, rules });
      setResult(r?.data || null);
    } catch { setResult(null); } finally { setTrying(false); }
  };

  return (
    <div className="ls-section">
      <div className="ls-card">
        <div className="ls-card-header">
          <h3>How priority is decided</h3>
          <p>Every lead gets exactly one of Hot, Warm or Cold. It is decided again whenever the passout year, qualification or course changes.</p>
        </div>
        <div className="lsp-table-wrap">
          <table className="lsp-table">
            <thead><tr><th>Passout year</th><th>Degree</th><th>Course they asked about</th><th>Priority</th></tr></thead>
            <tbody>
              <tr><td data-label="Passout year">{hot}</td><td data-label="Degree">Computer degree*</td><td data-label="Course">One we offer, or none mentioned</td><td data-label="Priority"><Chip p="hot" /></td></tr>
              <tr><td data-label="Passout year">{hot}</td><td data-label="Degree">Computer degree*</td><td data-label="Course">One we don't offer</td><td data-label="Priority"><Chip p="warm" /></td></tr>
              <tr><td data-label="Passout year">{warm}</td><td data-label="Degree">Computer degree*</td><td data-label="Course">Any</td><td data-label="Priority"><Chip p="warm" /></td></tr>
              <tr><td data-label="Passout year">{allYears} (or not known)</td><td data-label="Degree">ECE, EEE, Mech, Civil or B.Com</td><td data-label="Course">Any</td><td data-label="Priority"><Chip p="warm" /></td></tr>
              <tr><td data-label="Passout year">Not known yet</td><td data-label="Degree">or not known yet</td><td data-label="Course">Any</td><td data-label="Priority"><Chip p="warm" /></td></tr>
              <tr><td data-label="Passout year">Any other year</td><td data-label="Degree">or any other degree</td><td data-label="Course">Any</td><td data-label="Priority"><Chip p="cold" /></td></tr>
            </tbody>
          </table>
        </div>
        <p className="lsp-note">
          * <strong>Computer degree</strong>: B.Tech, B.E or M.Tech in CSE, IT, Computer Science, AI / ML, Data Science or Cyber Security
          (a B.Tech with no branch given counts too); MCA; BCA; B.Sc Computers (incl. MPCs).
          B.Tech, B.E or M.Tech in ECE, EEE, Mech or Civil, and B.Com, are Warm; other degrees and branches are Cold.
          A plain "B.Sc" or "Degree" counts as not known yet. A priority a counsellor sets by hand is kept until they set it back to Automatic.
        </p>
      </div>

      <div className="lsp-grid">
        <div className="ls-card">
          <div className="ls-card-header"><h3>Passout years</h3><p>Change these each year.</p></div>
          <label className="lsp-label"><Chip p="hot" /> years</label>
          <ListInput label="Hot passout years" numeric values={rules.hotYears.map(String)} placeholder="Add a year, e.g. 2028"
            onChange={v => onChange({ ...rules, hotYears: v.map(Number), warmYears: rules.warmYears.filter(y => !v.map(Number).includes(y)) })} />
          <label className="lsp-label"><Chip p="warm" /> years</label>
          <ListInput label="Warm passout years" numeric values={rules.warmYears.map(String)} placeholder="Add a year"
            onChange={v => onChange({ ...rules, warmYears: v.map(Number).filter(y => !rules.hotYears.includes(y)) })} />
          {!rules.hotYears.length && <p className="lsp-warn">Add at least one Hot year before saving.</p>}
        </div>

        <div className="ls-card">
          <div className="ls-card-header"><h3>Our courses</h3><p>A lead asking about one of these counts as "a course we offer".</p></div>
          <div className="lsp-courses">
            {offeredCourses.length ? offeredCourses.map(c => <span key={c.key} className="lsp-course">{c.name}</span>)
              : <span className="lsp-muted">No courses yet.</span>}
          </div>
          <p className="lsp-muted lsp-small">From <Link to="/website-content">Website Content → Courses</Link> (active courses).</p>
          <label className="lsp-label">Other names that mean one of our courses</label>
          <ListInput label="Other course names" values={rules.courseNames} placeholder="e.g. full stack, power bi — press Enter"
            onChange={v => onChange({ ...rules, courseNames: v })} />
        </div>
      </div>

      <div className="ls-card">
        <div className="ls-card-header"><h3>Try it</h3><p>See which priority a lead with these details gets, with the settings above (before you save).</p></div>
        <div className="lsp-try">
          <input aria-label="Passout year" placeholder="Passout year, e.g. 2026" value={t.passoutYear} onChange={e => setT({ ...t, passoutYear: e.target.value })} />
          <input aria-label="Qualification" placeholder="Qualification, e.g. B.Tech CSE" value={t.qualification} onChange={e => setT({ ...t, qualification: e.target.value })} />
          <input aria-label="Course" placeholder="Course asked about (optional)" value={t.course} onChange={e => setT({ ...t, course: e.target.value })} />
          <button type="button" className="ls-btn ls-btn-primary" onClick={tryIt} disabled={trying}>{trying ? 'Checking…' : 'Check'}</button>
        </div>
        {result && <div className="lsp-result"><Chip p={result.priority} /><span>{result.reason}</span></div>}
      </div>
    </div>
  );
};

export default PriorityRules;
