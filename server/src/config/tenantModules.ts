/**
 * The modules a SaaS (super) admin switches on or off per institute.
 *
 * The first 16 are the original set, stored with `default: true`. The rest were added on
 * 2026-10-09 for features that had no switch at all (WhatsApp, Placement Program, Problem Bank…).
 * Until an institute's admin saves a value for one of them it INHERITS its parent module — so
 * CodeBegun (every original module on) keeps everything, and an institute created with every
 * module off gets none of the new ones. No data migration needed.
 */

import { CP_API_PREFIXES, CP_API_BASES, CP_FEATURE_KEYS } from './careerPilotFeatures';
import { CRM_API_PREFIXES, CRM_FEATURE_KEYS } from './crmFeatures';

export const ORIGINAL_MODULES = [
  'courses', 'attendance', 'quizzes', 'assignments', 'classRecordings', 'codeAssessments', 'mockInterviews',
  'placement', 'leads', 'marketing', 'feeManagement', 'thinkingLab', 'speakingPractice', 'resourceLibrary',
  'careerPilot', 'aiCommunicationLab',
] as const;

/** New module → the original module it follows until set explicitly. */
export const MODULE_PARENT = {
  skillAssessment: 'leads',
  whatsapp: 'leads',
  learningPlans: 'courses',
  certificates: 'courses',
  weeklyReports: 'courses',
  placementProgram: 'placement',
  interviewHub: 'placement',
  liveClasses: 'classRecordings',
  problemBank: 'codeAssessments',
  practicePass: 'codeAssessments',
  codeVisualizer: 'codeAssessments',
  techBattles: 'codeAssessments',
  hackathons: 'codeAssessments',
  // CareerPilot, one feature at a time (config/careerPilotFeatures.ts). Each follows careerPilot until set.
  cpMembers: 'careerPilot',
  cpSetup: 'careerPilot',
  cpPathways: 'careerPilot',
  cpCareerMap: 'careerPilot',
  cpAssessment: 'careerPilot',
  cpContent: 'careerPilot',
  cpRoadmap: 'careerPilot',
  cpPractice: 'careerPilot',
  cpRewards: 'careerPilot',
  // Leads / CRM, one feature at a time (crmFeatures.ts). Each follows leads until the platform administrator sets it.
  crmPipeline: 'leads',
  crmReports: 'leads',
  crmSalesTeams: 'leads',
  crmLeadReport: 'leads',
  crmAutomation: 'leads',
  crmSources: 'leads',
  crmCalling: 'leads',
  crmSalesContent: 'leads',
  crmArchive: 'leads',
  crmDemoBooking: 'leads',
  crmWebsiteAnalytics: 'leads',
} as const;

/**
 * The institute-admin menu: people, roles, batches, notifications, and the admin tools. Until 2026-10-17 these
 * had no switch and every institute admin saw them. Now the platform administrator switches each one on. An
 * institute that already exists keeps them (a value never saved reads as ON); a NEW institute is created with
 * every module off (authService.registerOrganizationFull), so it starts with nothing.
 */
export const ADMIN_MODULES = [
  'userManagement', 'rolesManagement', 'batchManagement', 'notifications', 'concerns', 'employees', 'expenses',
  'aiSpend', 'apiLogs', 'integrations', 'branding', 'studentFeatures',
] as const;

export type ModuleKey = typeof ORIGINAL_MODULES[number] | keyof typeof MODULE_PARENT | typeof ADMIN_MODULES[number];
export const ALL_MODULES: ModuleKey[] = [...ORIGINAL_MODULES, ...(Object.keys(MODULE_PARENT) as (keyof typeof MODULE_PARENT)[]), ...ADMIN_MODULES];

/** The modules an institute really has: stored values, new ones falling back to their parent. */
export function effectiveModules(stored: Record<string, unknown> | null | undefined): Record<ModuleKey, boolean> {
  const raw = (stored || {}) as Record<string, unknown>;
  const out = {} as Record<ModuleKey, boolean>;
  for (const k of ORIGINAL_MODULES) out[k] = raw[k] !== false; // schema default is true
  for (const [k, parent] of Object.entries(MODULE_PARENT) as [keyof typeof MODULE_PARENT, ModuleKey][]) {
    out[k] = typeof raw[k] === 'boolean' ? (raw[k] as boolean) : out[parent];
  }
  // A CareerPilot feature is part of CareerPilot: never on while CareerPilot itself is off.
  for (const k of CP_FEATURE_KEYS) out[k as ModuleKey] = out.careerPilot && out[k as ModuleKey];
  // A CRM feature is part of the CRM: never on while Leads / CRM itself is off.
  for (const k of CRM_FEATURE_KEYS) out[k as ModuleKey] = out.leads && out[k as ModuleKey];
  // The Lead Report lists team members' leads: nothing to show without Sales Teams.
  (out as any).crmLeadReport = (out as any).crmLeadReport && (out as any).crmSalesTeams;
  // Book a demo opens a public page, so it is on only once the platform administrator switches it on.
  (out as any).crmDemoBooking = out.leads && raw.crmDemoBooking === true;
  for (const k of ADMIN_MODULES) out[k] = typeof raw[k] === 'boolean' ? (raw[k] as boolean) : true;
  return out;
}

/**
 * API path prefix → module. Anything not listed is core and always on: login, users, roles,
 * batches, dashboard, notifications, payments, settings, public pages and webhooks.
 * Longest prefix wins.
 */
export const API_MODULE_PREFIXES: [string, ModuleKey][] = [
  ['/courses', 'courses'], ['/subjects', 'courses'], ['/chapters', 'courses'], ['/enrollments', 'courses'],
  ['/content', 'courses'], ['/progress', 'courses'], ['/topics', 'courses'], ['/sub-topics', 'courses'],
  ['/attendance', 'attendance'], ['/leave-requests', 'attendance'],
  ['/quizzes', 'quizzes'], ['/questions', 'quizzes'], ['/public-quizzes', 'quizzes'],
  ['/assignments', 'assignments'],
  ['/code-snippets', 'codeAssessments'], ['/coding-practice', 'codeAssessments'], ['/playground', 'codeAssessments'],
  ['/interview-questions', 'mockInterviews'], ['/interview-module', 'mockInterviews'], ['/scheduled-interviews', 'mockInterviews'],
  ['/college/placement', 'placement'], ['/college/alumni', 'placement'], ['/college/crt', 'placement'], ['/placement-partners', 'placement'],
  ['/leads', 'leads'], ['/lead-stages', 'leads'], ['/lead-pipeline', 'leads'], ['/lead-views', 'leads'], ['/lead-reports', 'leads'], ['/lead-dispositions', 'leads'], ['/lead-form-config', 'leads'],
  ['/stage-history', 'leads'], ['/follow-ups', 'leads'], ['/lead-priority', 'leads'], ['/qualification', 'leads'],
  ['/sales-content', 'leads'], ['/lead-ai', 'leads'], ['/lost-reasons', 'leads'],
  ['/lead-scoring', 'leads'], ['/lead-assignment', 'leads'],
  ['/whatsapp-drip-config', 'leads'], ['/meetings', 'leads'], ['/sales-call-recordings', 'leads'], ['/ai-calls', 'leads'],
  ['/lead-archive', 'leads'],
  ['/seat-reservations', 'feeManagement'], ['/fees', 'feeManagement'],
  ['/thinking-lab', 'thinkingLab'], ['/drills', 'thinkingLab'],
  ['/speaking', 'speakingPractice'],
  ['/resources', 'resourceLibrary'],
  ['/communication', 'aiCommunicationLab'],
  ['/projects', 'careerPilot'], ['/job-applications', 'careerPilot'], ['/ai-mentor', 'careerPilot'],
  ['/resume', 'careerPilot'], ['/career-profile', 'careerPilot'],
  ['/assessment-items', 'skillAssessment'], ['/assessment-candidates', 'skillAssessment'],
  ['/whatsapp-chat', 'whatsapp'], ['/whatsapp-templates', 'whatsapp'],
  ['/learning-library', 'learningPlans'], ['/curricula', 'learningPlans'], ['/adaptive', 'learningPlans'],
  ['/enrollment-plans', 'learningPlans'], ['/batch-offerings', 'learningPlans'],
  ['/concept-lessons', 'learningPlans'], ['/interactive-lessons', 'learningPlans'],
  ['/certificates', 'certificates'],
  ['/weekly-reports', 'weeklyReports'],
  ['/placement-program', 'placementProgram'],
  ['/interview-hub', 'interviewHub'], ['/question-books', 'interviewHub'],
  ['/hms-classes', 'liveClasses'], ['/live-classes', 'liveClasses'], ['/recording-logs', 'liveClasses'],
  ['/problem-bank', 'problemBank'],
  ['/practice-pass', 'practicePass'],
  ['/visualizer', 'codeVisualizer'],
  ['/battles', 'techBattles'],
  ['/hackathons', 'hackathons'], ['/hackathon-exams', 'hackathons'],
  // CareerPilot: the whole product follows its module; each feature has its own switch on top (longest prefix wins)
  ...CP_API_BASES.map((b): [string, ModuleKey] => [b, 'careerPilot']),
  ...(CP_API_PREFIXES as [string, ModuleKey][]),
  // CRM features with an API of their own (each is off whenever leads is off); the rest of /leads… stays under leads
  ...(CRM_API_PREFIXES as [string, ModuleKey][]),
  ['/employees', 'employees'], ['/employee-portal', 'employees'], ['/employee-activity', 'employees'],
  ['/employee-expenses', 'expenses'], ['/incentives', 'employees'], ['/college-data', 'leads'], ['/company-expenses', 'expenses'],
  ['/ai-usage', 'aiSpend'], ['/admin/logs', 'apiLogs'], ['/tenant-integrations', 'integrations'], ['/concerns', 'concerns'],
].sort((a, b) => b[0].length - a[0].length) as [string, ModuleKey][];

/** Which module an API path belongs to (path relative to /api/v1), or null for core. */
export function moduleForApiPath(path: string): ModuleKey | null {
  for (const [prefix, key] of API_MODULE_PREFIXES) {
    if (path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`)) return key;
  }
  return null;
}
