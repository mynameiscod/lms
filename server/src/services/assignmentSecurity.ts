import { AssignmentType, IAssignmentSecurity } from '../models/Assignment';

/**
 * Test security for the coding and web workspaces: tab-switch warnings, paste blocking, protecting the
 * task text and full screen.
 *
 * Assignments saved before these settings existed keep what they had: a coding (or SQL) workspace always
 * blocked paste and a web workspace never did, and nothing else was enforced.
 */
export function defaultSecurity(type?: string): IAssignmentSecurity {
  return {
    tabSwitch: { enabled: false, maxWarnings: 3, autoSubmit: false },
    blockCopyPaste: type !== AssignmentType.WEB,
    blockCopyTask: false,
    requireFullScreen: false,
  };
}

/** The form's security settings, cleaned. Undefined when the form sent none. */
export function cleanSecurity(input: unknown): IAssignmentSecurity | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const s = input as any;
  const tab = s.tabSwitch && typeof s.tabSwitch === 'object' ? s.tabSwitch : {};
  const max = Math.floor(Number(tab.maxWarnings));
  return {
    tabSwitch: {
      enabled: !!tab.enabled,
      maxWarnings: Number.isFinite(max) ? Math.min(50, Math.max(1, max)) : 3,
      autoSubmit: !!tab.autoSubmit,
    },
    blockCopyPaste: s.blockCopyPaste === undefined ? true : !!s.blockCopyPaste,
    blockCopyTask: !!s.blockCopyTask,
    requireFullScreen: !!s.requireFullScreen,
  };
}

/** The rules that apply to an assignment now, whether or not it was saved with them. */
export function securityOf(a: { type?: string; settings?: { security?: any } | null } | null | undefined): IAssignmentSecurity {
  return cleanSecurity(a?.settings?.security) || defaultSecurity(a?.type);
}
