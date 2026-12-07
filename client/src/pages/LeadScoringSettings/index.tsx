import React, { useState, useEffect, useCallback } from 'react';
import { leadScoringApi, leadFormConfigApi } from '../../api';
import './LeadScoringSettings.css';
import PriorityRules, { DEFAULT_RULES, PriorityRuleSettings } from './PriorityRules';

interface ScoringRule {
  field: string;
  operator: string;
  value: string;
  points: number;
  label: string;
}

interface QualificationRule {
  field: string;
  operator: string;
  value: string;
  label: string;
  required: boolean;
}

interface AssignmentCondition {
  field: string;
  operator: string;
  value: string;
}

interface AssignmentRule {
  name: string;
  conditions: AssignmentCondition[];
  assignToMembers: string[];
  currentIndex: number;
}

interface TeamMember {
  _id: string;
  firstName: string;
  lastName: string;
  email: string;
}

interface Config {
  isActive: boolean;
  scoringRules: ScoringRule[];
  hotThreshold: number;
  warmThreshold: number;
  qualificationRules: QualificationRule[];
  assignmentMode: 'none' | 'round_robin' | 'rule_based';
  roundRobinMembers: string[];
  assignmentRules: AssignmentRule[];
  fallbackMembers: string[];
  priorityRules: PriorityRuleSettings;
}

interface RescoreSummary { checked: number; changed: number; manual: number; moves: Record<string, number>; after: { hot: number; warm: number; cold: number }; active: boolean }

const OPERATORS = [
  { value: 'equals', label: 'Equals' },
  { value: 'not_equals', label: 'Not Equals' },
  { value: 'contains', label: 'Contains' },
  { value: 'not_contains', label: 'Does Not Contain' },
  { value: 'greater_than', label: 'Greater Than' },
  { value: 'less_than', label: 'Less Than' },
  { value: 'greater_equal', label: '>= (Greater or Equal)' },
  { value: 'less_equal', label: '<= (Less or Equal)' },
  { value: 'not_empty', label: 'Is Not Empty' },
  { value: 'is_empty', label: 'Is Empty' },
  { value: 'in', label: 'In (comma-separated)' },
];

const STANDARD_FIELDS = [
  { value: 'name', label: 'Lead Name' },
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
  { value: 'source', label: 'Source' },
  { value: 'courseInterest', label: 'Course Interest' },
  { value: 'notes', label: 'Notes' },
  { value: 'platform', label: 'Platform' },
  { value: 'location', label: 'Location' },
  { value: 'mode', label: 'Mode (Online/Offline)' },
  { value: 'priority', label: 'Current Priority' },
  { value: 'score', label: 'Current Score' },
];

const NO_VALUE_OPERATORS = ['not_empty', 'is_empty'];

const defaultConfig: Config = {
  isActive: false,
  scoringRules: [],
  hotThreshold: 12,
  warmThreshold: 8,
  qualificationRules: [],
  assignmentMode: 'none',
  roundRobinMembers: [],
  assignmentRules: [],
  fallbackMembers: [],
  priorityRules: DEFAULT_RULES,
};

const LeadScoringSettings: React.FC = () => {
  const [config, setConfig] = useState<Config>(defaultConfig);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [activeTab, setActiveTab] = useState<'scoring' | 'qualification'>('scoring');
  const [offeredCourses, setOfferedCourses] = useState<{ key: string; name: string }[]>([]);
  const [preview, setPreview] = useState<RescoreSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rescoring, setRescoring] = useState(false);
  const [alert, setAlert] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [customFieldInputs, setCustomFieldInputs] = useState<Record<string, string>>({});
  const [customFieldOptions, setCustomFieldOptions] = useState<{value:string;label:string}[]>([]);

  const showAlert = useCallback((type: 'success' | 'error', message: string) => {
    setAlert({ type, message });
    setTimeout(() => setAlert(null), 4000);
  }, []);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [configRes, membersRes] = await Promise.all([
          leadScoringApi.getConfig(),
          leadScoringApi.getTeamMembers()
        ]);
        if (configRes.success && configRes.data) {
          const d = configRes.data;
          setConfig({
            isActive: d.isActive || false,
            scoringRules: d.scoringRules || [],
            hotThreshold: d.hotThreshold ?? 12,
            warmThreshold: d.warmThreshold ?? 8,
            qualificationRules: d.qualificationRules || [],
            assignmentMode: d.assignmentMode || 'none',
            roundRobinMembers: (d.roundRobinMembers || []).map((m: any) => m._id || m),
            assignmentRules: (d.assignmentRules || []).map((r: any) => ({
              ...r,
              assignToMembers: (r.assignToMembers || []).map((m: any) => m._id || m)
            })),
            fallbackMembers: (d.fallbackMembers || []).map((m: any) => m._id || m),
            priorityRules: d.priorityRules || DEFAULT_RULES,
          });
          setOfferedCourses(d.offeredCourses || []);
        }
        if (membersRes.success) {
          setTeamMembers(membersRes.data || []);
        }
        // Load custom fields from form config
        try {
          const formRes = await leadFormConfigApi.getConfig();
          if (formRes.data?.fields) {
            const builtInKeys = STANDARD_FIELDS.map(f => f.value);
            const cFields = (formRes.data.fields as any[])
              .filter((f: any) => !f.isBuiltIn && f.enabled && !builtInKeys.includes(f.fieldKey))
              .map((f: any) => ({ value: `custom:${f.fieldKey}`, label: `🏷️ ${f.label} (custom)` }));
            setCustomFieldOptions(cFields);
          }
        } catch(_) {}
      } catch (err: any) {
        showAlert('error', 'Failed to load configuration');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [showAlert]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await leadScoringApi.updateConfig(config);
      if (res.success) {
        showAlert('success', 'Configuration saved successfully!');
      } else {
        showAlert('error', res.message || 'Failed to save');
      }
    } catch (err: any) {
      showAlert('error', err.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  // Re-score: first a preview (nothing written), then Apply.
  const handleRescore = async (apply: boolean) => {
    setRescoring(true);
    try {
      const res = await leadScoringApi.rescoreAll(apply);
      if (!res.success) { showAlert('error', res.message || 'Re-scoring failed'); return; }
      if (apply) { setPreview(null); showAlert('success', res.message || 'All leads re-scored'); }
      else setPreview(res.data?.summary || null);
    } catch (err: any) {
      showAlert('error', err.message || 'Re-scoring failed');
    } finally {
      setRescoring(false);
    }
  };

  // ─── Field Selector Component ───
  const FieldSelector: React.FC<{
    value: string;
    onChange: (val: string) => void;
    id: string;
  }> = ({ value, onChange, id }) => {
    const isKnownCustom = customFieldOptions.some(f => f.value === value);
    const isManualCustom = value.startsWith('custom:') && !isKnownCustom;
    const customKey = isManualCustom ? value.replace('custom:', '') : '';

    return (
      <div className="ls-field-selector">
        <select
          value={isManualCustom ? '__custom__' : value}
          onChange={e => {
            if (e.target.value === '__custom__') {
              onChange(`custom:${customFieldInputs[id] || ''}`);
            } else {
              onChange(e.target.value);
            }
          }}
        >
          <option value="">-- Select Field --</option>
          {STANDARD_FIELDS.map(f => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
          {customFieldOptions.length > 0 && (
            <optgroup label="Custom Fields">
              {customFieldOptions.map(f => (
                <option key={f.value} value={f.value}>{f.label}</option>
              ))}
            </optgroup>
          )}
          <option value="__custom__">📦 Custom Field...</option>
        </select>
        {(isManualCustom || value === '__custom__') && (
          <input
            type="text"
            placeholder="custom field key"
            className="ls-custom-key-input"
            value={customKey || customFieldInputs[id] || ''}
            onChange={e => {
              setCustomFieldInputs(prev => ({ ...prev, [id]: e.target.value }));
              onChange(`custom:${e.target.value}`);
            }}
          />
        )}
      </div>
    );
  };

  // ─── Qualification Rules ───
  const addQualificationRule = () => {
    setConfig(prev => ({
      ...prev,
      qualificationRules: [...prev.qualificationRules, { field: '', operator: 'not_empty', value: '', label: '', required: true }]
    }));
  };

  const updateQualificationRule = (index: number, updates: Partial<QualificationRule>) => {
    setConfig(prev => ({
      ...prev,
      qualificationRules: prev.qualificationRules.map((r, i) => i === index ? { ...r, ...updates } : r)
    }));
  };

  const removeQualificationRule = (index: number) => {
    setConfig(prev => ({
      ...prev,
      qualificationRules: prev.qualificationRules.filter((_, i) => i !== index)
    }));
  };

  // ─── Render ───
  if (loading) {
    return (
      <div className="ls-page">
        <div className="ls-loading">Loading configuration...</div>
      </div>
    );
  }

  return (
    <div className="ls-page">
      {alert && (
        <div className={`ls-alert ls-alert-${alert.type}`}>
          {alert.message}
        </div>
      )}

      <div className="ls-header">
        <div>
          <h1>Lead Scoring</h1>
          <p className="ls-subtitle">Hot, Warm or Cold for every lead, from its passout year, degree and course</p>
        </div>
        <div className="ls-header-actions">
          <label className="ls-toggle-label">
            <input
              type="checkbox"
              checked={config.isActive}
              onChange={e => setConfig(prev => ({ ...prev, isActive: e.target.checked }))}
            />
            <span className="ls-toggle-slider"></span>
            <span>{config.isActive ? 'Active' : 'Inactive'}</span>
          </label>
          <button className="ls-btn ls-btn-secondary" onClick={() => handleRescore(false)} disabled={rescoring} title="Shows what would change first">
            <i className="fa-solid fa-rotate"></i>
            {rescoring && !preview ? 'Checking…' : 'Re-score All Leads'}
          </button>
          <button className="ls-btn ls-btn-primary" onClick={handleSave} disabled={saving}>
            <i className="fa-solid fa-floppy-disk"></i>
            {saving ? 'Saving...' : 'Save Configuration'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="ls-tabs">
        <button className={`ls-tab ${activeTab === 'scoring' ? 'active' : ''}`} onClick={() => setActiveTab('scoring')}>
          <i className="fa-solid fa-fire"></i> Priority Rules
        </button>
        <button className={`ls-tab ${activeTab === 'qualification' ? 'active' : ''}`} onClick={() => setActiveTab('qualification')}>
          <i className="fa-solid fa-clipboard-check"></i> Qualification
        </button>
      </div>

      {preview && (
        <div className="lsp-preview" role="dialog" aria-label="Re-score preview">
          <div className="lsp-preview-head">
            <h3>Re-score all leads?</h3>
            <button className="ls-btn-icon" aria-label="Close" onClick={() => setPreview(null)}>×</button>
          </div>
          {!preview.active ? <p>Lead Scoring is switched off, so nothing would change. Switch it on and save first.</p> : (
            <>
              <p><strong>{preview.changed}</strong> of {preview.checked} open leads would change priority{preview.manual ? <> · {preview.manual} set by hand are left alone</> : null}. Nothing has changed yet.</p>
              <div className="lsp-moves">
                {Object.entries(preview.moves).sort((x, y) => y[1] - x[1]).map(([k, n]) => (
                  <span key={k} className="lsp-move"><b>{n}</b> {k.replace('→', ' → ')}</span>
                ))}
              </div>
              <p className="lsp-muted">After: {preview.after.hot} Hot · {preview.after.warm} Warm · {preview.after.cold} Cold</p>
              <div className="lsp-preview-actions">
                <button className="ls-btn ls-btn-secondary" onClick={() => setPreview(null)}>Cancel</button>
                <button className="ls-btn ls-btn-primary" disabled={rescoring || !preview.changed} onClick={() => handleRescore(true)}>{rescoring ? 'Applying…' : `Apply to ${preview.changed} leads`}</button>
              </div>
            </>
          )}
        </div>
      )}

      {/* ═══════ PRIORITY RULES TAB ═══════ */}
      {activeTab === 'scoring' && (
        <PriorityRules rules={config.priorityRules} offeredCourses={offeredCourses}
          onChange={r => setConfig(prev => ({ ...prev, priorityRules: r }))} />
      )}

      {/* ═══════ QUALIFICATION TAB ═══════ */}
      {activeTab === 'qualification' && (
        <div className="ls-section">
          <div className="ls-card">
            <div className="ls-card-header">
              <h3>Qualification Criteria</h3>
              <p>Define rules that determine if a lead is eligible. Required rules must all pass.</p>
              <button className="ls-btn ls-btn-small" onClick={addQualificationRule}>
                <i className="fa-solid fa-plus"></i> Add Criterion
              </button>
            </div>

            {config.qualificationRules.length === 0 ? (
              <div className="ls-empty">No qualification criteria. All leads will be marked as "needs_review".</div>
            ) : (
              <div className="ls-rules-list">
                {config.qualificationRules.map((rule, idx) => (
                  <div key={idx} className="ls-rule-row">
                    <input
                      type="text"
                      placeholder="Label (e.g. Has phone)"
                      value={rule.label}
                      onChange={e => updateQualificationRule(idx, { label: e.target.value })}
                      className="ls-input ls-label-input"
                    />
                    <FieldSelector
                      value={rule.field}
                      onChange={val => updateQualificationRule(idx, { field: val })}
                      id={`qr-${idx}`}
                    />
                    <select
                      value={rule.operator}
                      onChange={e => updateQualificationRule(idx, { operator: e.target.value })}
                      className="ls-select"
                    >
                      {OPERATORS.map(op => (
                        <option key={op.value} value={op.value}>{op.label}</option>
                      ))}
                    </select>
                    {!NO_VALUE_OPERATORS.includes(rule.operator) && (
                      <input
                        type="text"
                        placeholder="Value"
                        value={rule.value}
                        onChange={e => updateQualificationRule(idx, { value: e.target.value })}
                        className="ls-input ls-value-input"
                      />
                    )}
                    <label className="ls-required-toggle">
                      <input
                        type="checkbox"
                        checked={rule.required}
                        onChange={e => updateQualificationRule(idx, { required: e.target.checked })}
                      />
                      <span className={`ls-required-badge ${rule.required ? 'required' : 'optional'}`}>
                        {rule.required ? 'Required' : 'Optional'}
                      </span>
                    </label>
                    <button className="ls-btn-icon ls-btn-danger" onClick={() => removeQualificationRule(idx)} title="Remove">
                      <i className="fa-solid fa-trash"></i>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Assignment moved to Lead Assignment (one setting for all sources, 2026-11-09). */}
      <p className="ls-subtitle" style={{ marginTop: 12 }}>Who gets new leads is set on <a href="/lead-assignment-settings">Lead Assignment</a>.</p>
    </div>
  );
};

export default LeadScoringSettings;
