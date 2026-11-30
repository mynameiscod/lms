import React from 'react';
import { AssignmentSecurity } from '../../api/assignmentApi';
import { DEFAULT_SECURITY } from './workspaceSecurity';

/** What a new assignment starts with. Web assignments now block outside paste too (the Design tab's copy buttons still paste). */
export const securityDefaultsFor = (): AssignmentSecurity => ({ ...DEFAULT_SECURITY, tabSwitch: { ...DEFAULT_SECURITY.tabSwitch } });

/** An assignment saved before these settings existed: what its workspace actually did. */
export const securityFromSaved = (saved: AssignmentSecurity | undefined, isWeb: boolean): AssignmentSecurity => saved
  ? { ...DEFAULT_SECURITY, ...saved, tabSwitch: { ...DEFAULT_SECURITY.tabSwitch, ...(saved.tabSwitch || {}) } }
  : { ...DEFAULT_SECURITY, tabSwitch: { ...DEFAULT_SECURITY.tabSwitch }, blockCopyPaste: !isWeb };

const Row: React.FC<{ on: boolean; onChange: (v: boolean) => void; label: string; hint: string; children?: React.ReactNode }> = ({ on, onChange, label, hint, children }) => (
  <div className={`asec-row${on ? ' on' : ''}`}>
    <div className="asec-main">
      <div className="asec-text">
        <div className="asec-label">{label}</div>
        <div className="asec-hint">{hint}</div>
      </div>
      <label className="asec-switch">
        <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} aria-label={label} />
        <span aria-hidden><i /></span>
      </label>
    </div>
    {on && children ? <div className="asec-extra">{children}</div> : null}
  </div>
);

/**
 * Test security for the coding and web workspaces, the same rules quizzes and pool exams have:
 * tab-switch warnings (optionally submitting the work), paste blocking, protecting the task text and
 * full screen.
 */
const SecuritySettings: React.FC<{ value: AssignmentSecurity; onChange: (v: AssignmentSecurity) => void; isWeb: boolean }> = ({ value, onChange, isWeb }) => {
  const set = (patch: Partial<AssignmentSecurity>) => onChange({ ...value, ...patch });
  const tab = value.tabSwitch;
  return (
    <div className="asec">
      <h4 className="asec-title"><i className="bi bi-shield-lock" aria-hidden /> Test security</h4>
      <p className="asec-sub">Applies while the student works in the {isWeb ? 'web' : 'coding'} workspace.</p>
      <Row on={tab.enabled} onChange={v => set({ tabSwitch: { ...tab, enabled: v } })}
        label="Warn when the student leaves the tab"
        hint="Each time the student switches tab or window, they see a warning. The count is shown to you on their submission.">
        <div className="asec-inline">
          <label>
            Warnings allowed
            <input type="number" className="form-control" min={1} max={50} value={tab.maxWarnings}
              onChange={e => set({ tabSwitch: { ...tab, maxWarnings: Math.min(50, Math.max(1, Math.floor(Number(e.target.value) || 1))) } })} />
          </label>
          <label className="asec-check">
            <input type="checkbox" checked={tab.autoSubmit} onChange={e => set({ tabSwitch: { ...tab, autoSubmit: e.target.checked } })} />
            Submit the work automatically if they leave again after the last warning
          </label>
        </div>
      </Row>
      <Row on={value.blockCopyPaste} onChange={v => set({ blockCopyPaste: v })}
        label="Block pasting from outside"
        hint={isWeb
          ? 'Code cannot be pasted in from other sites or apps. Links, colours and fonts copied from the Design tab, and the student\'s own code, still paste.'
          : 'Code cannot be pasted into the editor. Students type their solution.'} />
      <Row on={value.blockCopyTask} onChange={v => set({ blockCopyTask: v })}
        label="Stop the task text being copied"
        hint="The description and steps cannot be selected, copied or right-clicked (so they cannot be pasted into an AI tool)." />
      <Row on={value.requireFullScreen} onChange={v => set({ requireFullScreen: v })}
        label="Require full screen"
        hint="The workspace asks for full screen and asks again if the student leaves it. iPhones cannot go full screen and are not blocked." />
    </div>
  );
};

export default SecuritySettings;
