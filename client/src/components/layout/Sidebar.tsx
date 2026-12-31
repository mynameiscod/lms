import { useEmployeeStatus } from '../../hooks/useEmployeeStatus';
import { salesTeamApi } from '../../api/salesTeamApi';
import React, { useState, useEffect, useRef } from 'react';
import { useTenant } from '../../contexts/TenantContext';
import { moduleForPath } from '../../config/tenantModules';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useStudentFeatures, StudentFeatures } from '../../contexts/StudentFeaturesContext';
import { useTenantModules, TenantModules } from '../../contexts/TenantModulesContext';
import { useBatchModules } from '../../contexts/BatchModulesContext';
import { StudentFeatureKey } from '../../config/studentFeatureCatalog';
import visualizerApi from '../../api/visualizerApi';
import { thinkingLabApi } from '../../api/thinkingLabApi';
import { useLmsDemo, isDemoUser, demoFeaturesOn } from '../lmsDemo/DemoShell';
import { useProfileGate, profileGateOpenPath } from '../../contexts/ProfileGateContext';
import './Sidebar.css';

/**
 * Pages taken out of the menu on request (2026-10-10). They still open from a direct link, and
 * nothing behind them changed — /leads/analytics in particular also feeds the stage counts on All
 * Leads. Delete a line to put that page back in the menu.
 */
const HIDDEN_FROM_MENU = new Set<string>([
  '/lead-manager-board',
  '/follow-ups',
  '/leads/analytics',
  '/sales-content',
  '/lead-priority-settings',
  '/qualification-settings',
]);

/**
 * Permissions that no built-in role holds by default — someone has to tick them on the Roles
 * screen (the support ones, and the ones only a super admin can give). Holding one opens its menu
 * item for any base role.
 */
const GIVEN_ONLY_PERMISSIONS = new Set([
  'support_agent', 'support_manager',
  'manage_job_openings', 'manage_thinking_bank', 'manage_demo_accounts', 'manage_skill_catalogue', 'view_member_activity',
  'manage_careerpilot_limits', 'manage_lms_demo', 'manage_question_books',
  'view_leads_analysis', 'view_counsellor_report',
]);

interface MenuItem {
  label: string;
  path?: string;
  roles: string[];
  icon?: string;
  submenu?: MenuItem[];
  featureKey?: keyof StudentFeatures;
  moduleKey?: keyof TenantModules;
  permissions?: string[]; // If set, user needs at least one of these permissions
  /** Shown to a student only when the Code Visualizer has been assigned to them. */
  needsVisualizerGrant?: boolean;
  /** Shown only to a login that is linked to an employee record (the employee portal). */
  needsEmployee?: boolean;
  /** Also shown to anyone who has people reporting to them, whatever their permissions. */
  orTeam?: boolean;
  /** Sales Teams: shown only to a team's manager / a team member (decided by the server, /sales-teams/me). */
  needsSales?: 'manager' | 'member' | 'any';
}

/** The demo student's menu entries: the same labels, paths and icons a real student sees. */
const DEMO_MENU: Record<string, { label: string; path: string; icon: string }> = {
  thinkingLab:      { label: 'Thinking Lab', path: '/thinking-lab', icon: 'fa-solid fa-brain' },
  communicationLab: { label: 'AI Communication Lab', path: '/ai-communication-lab', icon: 'fa-solid fa-comment-dots' },
  codingPractice:   { label: 'Coding Practice', path: '/practice-library', icon: 'fa-solid fa-laptop-code' },
  quizzes:          { label: 'My Quizzes', path: '/quizzes', icon: 'fa-solid fa-list-check' },
  assignments:      { label: 'My Assignments', path: '/assignments', icon: 'fa-solid fa-file-lines' },
  questionBooks:    { label: 'Interview Question Books', path: '/question-books', icon: 'fa-solid fa-book-open' },
  mockInterview:    { label: 'My Interviews', path: '/student/interviews', icon: 'fa-solid fa-microphone-lines' },
  playground:       { label: 'Code Playground', path: '/playground', icon: 'fa-solid fa-code' },
  visualizer:       { label: 'Code Visualizer', path: '/visualizer', icon: 'fa-solid fa-microscope' },
  aiMentor:         { label: 'AI Mentor', path: '/ai-mentor', icon: 'fa-solid fa-compass' },
  resumeBuilder:    { label: 'Resume Builder', path: '/resume-builder', icon: 'fa-solid fa-file-lines' },
};

const Sidebar: React.FC<{ mobileOpen?: boolean; onMobileClose?: () => void }> = ({ mobileOpen, onMobileClose }) => {
  const employee = useEmployeeStatus();
  const [isOpen, setIsOpen] = useState(true);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    attendance: false,
    quizzes: false,
    assignments: false,
    'code snippets': false,
    leads: false,
    marketing: false,
    'learning hub': false,
    'mock interviews': false,
    'fee management': false,
    'learning plans': false
  });
  const location = useLocation();
  const { user } = useAuth();
  const { blocked: profileBlocked, gate: profileGate } = useProfileGate();
  const { me: demoMe } = useLmsDemo();
  const { isFeatureEnabled } = useStudentFeatures();
  const { isModuleEnabled } = useTenantModules();
  // An institute with its own brand shows its own logo (CodeBegun's otherwise).
  const { tenant: tenantBrand } = useTenant();
  const ownLogo = tenantBrand?.branding?.hideCodeBegunBranding && (tenantBrand as any)?.logo ? String((tenantBrand as any).logo) : '';
  const { isBatchFeatureEnabled } = useBatchModules();
  const activeRef = useRef<HTMLAnchorElement | null>(null);
  /* The Code Visualizer is assigned per student, so the menu asks the server rather than guessing. */
  const [vzAllowed, setVzAllowed] = useState(false);
  useEffect(() => {
    if (user?.role !== 'STUDENT') return;
    let alive = true;
    visualizerApi.access().then(a => alive && setVzAllowed(!!a.allowed)).catch(() => alive && setVzAllowed(false));
    return () => { alive = false; };
  }, [user?.role]);

  /* An LMS student sees the Thinking Lab only once their batch has a daily lab track; until then it stays hidden. */
  const [labAssigned, setLabAssigned] = useState(true);
  useEffect(() => {
    if (user?.role !== 'STUDENT') return;
    let alive = true;
    thinkingLabApi.assigned().then(a => alive && setLabAssigned(!!a.assigned)).catch(() => alive && setLabAssigned(true));
    return () => { alive = false; };
  }, [user?.role, (user as any)?.batchId]);

  /* Sales Teams: My Team for a team's manager, My Day for a member (the server knows who is which). */
  const [sales, setSales] = useState({ manager: false, member: false, any: false });
  useEffect(() => {
    if (!user || user.role === 'STUDENT') return;
    let alive = true;
    salesTeamApi.me().then(m => alive && setSales({ manager: m.managerOf.length > 0, member: !!m.memberOf, any: m.isAdmin || m.managerOf.length > 0 || !!m.memberOf })).catch(() => {});
    return () => { alive = false; };
  }, [user?.role, (user as any)?.id]);

  const isActive = (path?: string) => path ? location.pathname === path : false;

  /* Which staff menu headings are open or closed (see renderAdminSection). Per person, this browser. */
  const navKey = `cb:nav-sections:${(user as any)?.id || (user as any)?._id || 'me'}`;
  const [navSections, setNavSections] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem(navKey) || '{}') || {}; } catch { return {}; }
  });
  useEffect(() => {
    try { setNavSections(JSON.parse(localStorage.getItem(navKey) || '{}') || {}); } catch { setNavSections({}); }
  }, [navKey]);
  const saveNavSections = (v: Record<string, boolean>) => { try { localStorage.setItem(navKey, JSON.stringify(v)); } catch { /* private window: works until reload */ } };

  // Keep the active item in view: expand the group that holds the current route,
  // then scroll the highlighted link into the centre of the (scrollbar-less) nav
  // so the user always sees where they are and can navigate from there.
  useEffect(() => {
    const grp = menuItems.find(m => m.submenu?.some(s => s.path === location.pathname));
    if (grp) {
      const key = grp.label.toLowerCase();
      setExpandedGroups(prev => (prev[key] ? prev : { ...prev, [key]: true }));
    }
    const id = window.setTimeout(() => {
      activeRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 80);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  const toggleGroup = (group: string) => {
    setExpandedGroups(prev => ({
      ...prev,
      [group]: !prev[group]
    }));
  };

  const menuItems: MenuItem[] = [
    { label: 'Dashboard', path: '/dashboard', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR', 'STUDENT', 'ATTENDANCE_ADMIN'], icon: 'fa-solid fa-gauge-high', featureKey: 'dashboard', permissions: ['view_analytics', 'view_reports', 'view_courses', 'view_attendance'] },
    { label: 'Fee Details', path: '/student/fee-details', roles: ['STUDENT'], icon: 'fa-solid fa-wallet', featureKey: 'feeDetails' as keyof StudentFeatures, permissions: ['enroll_courses', 'view_courses'] },
    { label: 'Users', path: '/users', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-users', permissions: ['manage_tenant_users'] },
    { label: 'Fees', path: '/fees', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-money-bill-wave', permissions: ['view_fees', 'manage_billing'] },
    // LMS Refer & Earn (CareerPilot has its own coin referral; the CareerPilot nav does not list this).
    { label: 'Refer & Earn', path: '/refer-and-earn', roles: ['STUDENT'], icon: 'fa-solid fa-gift', featureKey: 'referEarn' as keyof StudentFeatures },
    { label: 'Referrals', path: '/admin/referrals', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-handshake-angle', permissions: ['manage_referrals'] },
    { label: 'Roles', path: '/roles', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-user-shield', permissions: ['manage_roles'] },
    { label: 'Batches', path: '/batches', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-layer-group', permissions: ['manage_tenant_courses'] },
    { label: 'Skill Assessment', path: '/assessment-admin', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-clipboard-question', permissions: ['manage_skill_assessment', 'create_quiz', 'edit_quiz'] },
    { label: 'Assessment Candidates', path: '/assessment-candidates', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-user-group', permissions: ['manage_skill_assessment', 'create_quiz', 'edit_quiz', 'manage_leads'] },
    { label: 'Concerns', path: '/admin/concerns', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR', 'STAFF'], icon: 'fa-solid fa-circle-question', permissions: ['manage_concerns', 'view_reports', 'manage_leads', 'view_courses'] },
    {
      label: 'Attendance',
      roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR', 'STUDENT', 'ATTENDANCE_ADMIN'],
      icon: 'fa-solid fa-clipboard-check',
      featureKey: 'attendance',
      moduleKey: 'attendance',
      permissions: ['mark_attendance', 'view_attendance'],
      submenu: [
        { label: 'Mark Attendance', path: '/attendance', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'ATTENDANCE_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-check-double', permissions: ['mark_attendance'] },
        { label: 'QR Check-in Screen', path: '/attendance/qr-screen', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'ATTENDANCE_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-qrcode', permissions: ['mark_attendance'] },
        { label: 'My Attendance', path: '/my-attendance', roles: ['INSTRUCTOR', 'STUDENT', 'ATTENDANCE_ADMIN'], icon: 'fa-solid fa-calendar-check', permissions: ['view_attendance'] },
        { label: 'Reports', path: '/attendance-reports', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'ATTENDANCE_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-chart-pie', permissions: ['view_reports'] },
        { label: 'Student Rules', path: '/student-rules', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-scale-balanced', permissions: ['manage_student_rules', 'manage_tenant_settings', 'manage_tenant'] },
        { label: 'Terms & Agreements', path: '/agreements', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-file-signature', permissions: ['manage_agreements', 'manage_student_rules', 'manage_tenant_settings', 'manage_tenant'] },
      ]
    },
    {
      label: 'Quizzes',
      roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'],
      icon: 'fa-solid fa-clipboard-question',
      featureKey: 'quizzes',
      moduleKey: 'quizzes',
      permissions: ['create_quiz', 'edit_quiz', 'view_quiz'],
      submenu: [
        { label: 'My Quizzes', path: '/quizzes', roles: ['INSTRUCTOR', 'STUDENT'], icon: 'fa-solid fa-list-check', permissions: ['view_quiz'] },
        { label: 'Manage Quizzes', path: '/quiz-management', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-sliders', permissions: ['create_quiz', 'edit_quiz'] },
        { label: 'All Registrations', path: '/registrations', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-users', permissions: ['create_quiz', 'edit_quiz'] },
        { label: 'Question Bank', path: '/question-bank', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-database', permissions: ['create_question', 'edit_question'] },
        { label: 'Quiz Reports', path: '/quiz-reports', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-chart-line', permissions: ['view_reports'] },
      ]
    },
    {
      label: 'Assignments',
      roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'],
      icon: 'fa-solid fa-file-pen',
      featureKey: 'assignments',
      moduleKey: 'assignments',
      permissions: ['manage_assignments', 'submit_assignments', 'view_grades'],
      submenu: [
        { label: 'My Assignments', path: '/assignments', roles: ['STUDENT'], icon: 'fa-solid fa-file-lines', featureKey: 'assignments' as keyof StudentFeatures, permissions: ['submit_assignments', 'view_grades'] },
        { label: 'Manage Assignments', path: '/admin/assignments', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-folder-open', permissions: ['manage_assignments'] },
        { label: 'Question Pools', path: '/admin/assignments/pools', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-layer-group', permissions: ['manage_assignments'] },
        { label: 'Assignment Reports', path: '/admin/assignments/reports', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-chart-column', permissions: ['view_reports', 'grade_assignments'] },
      ]
    },
    {
      label: 'Code Snippets',
      roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'],
      icon: 'fa-solid fa-code',
      featureKey: 'codingSnippets',
      moduleKey: 'codeAssessments',
      permissions: ['manage_snippets', 'grade_snippets', 'view_snippets'],
      submenu: [
        { label: 'My Assessments', path: '/coding-snippets', roles: ['STUDENT'], icon: 'fa-solid fa-terminal', featureKey: 'codingSnippets' as keyof StudentFeatures, permissions: ['view_snippets'] },
        { label: 'Manage Assessments', path: '/admin/coding-snippets', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-gears', permissions: ['manage_snippets'] },
        { label: 'Grade Submissions', path: '/admin/coding-snippets/grade', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-star-half-stroke', permissions: ['manage_snippets', 'grade_snippets'] },
      ]
    },
    // ── Student learning section: journey → do → review ──────────────────────
    { label: 'My Learning Plan', path: '/my-learning', roles: ['STUDENT'], icon: 'fa-solid fa-graduation-cap', featureKey: 'learningPlan' as keyof StudentFeatures, permissions: ['enroll_courses', 'view_courses'] },
    { label: 'My Tasks',         path: '/my-tasks',     roles: ['STUDENT'], icon: 'fa-solid fa-list-check',     featureKey: 'myTasks' as keyof StudentFeatures, permissions: ['enroll_courses', 'view_courses'] },
    // "My Work" = review past quizzes/assignments/code + grades (the gradebook).
    {
      label: 'My Work',
      roles: ['STUDENT'],
      icon: 'fa-solid fa-folder-open',
      permissions: ['view_quiz', 'view_grades', 'view_snippets'],
      submenu: [
        { label: 'My Quizzes',     path: '/quizzes',         roles: ['STUDENT'], icon: 'fa-solid fa-list-check',  featureKey: 'quizzes' as keyof StudentFeatures, permissions: ['view_quiz'] },
        { label: 'My Assignments', path: '/assignments',     roles: ['STUDENT'], icon: 'fa-solid fa-file-lines',  featureKey: 'assignments' as keyof StudentFeatures, permissions: ['submit_assignments', 'view_grades'] },
        { label: 'My Code Practice', path: '/coding-snippets', roles: ['STUDENT'], icon: 'fa-solid fa-terminal',  featureKey: 'codingSnippets' as keyof StudentFeatures, permissions: ['view_snippets'] },
      ],
    },
    // Student Reports & Student Profiles merged into the unified Student Detail page — click a student in Users.
    { label: 'Drives',             path: '/drives',                    roles: ['STUDENT'], icon: 'fa-solid fa-briefcase', featureKey: 'drives' as keyof StudentFeatures },
    { label: 'Notifications',      path: '/notifications',             roles: ['STUDENT', 'TENANT_ADMIN', 'SUPER_ADMIN', 'INSTRUCTOR', 'STAFF'], icon: 'fa-solid fa-bell', permissions: [] },
    {
      label: 'Drives',
      roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR', 'STAFF'],
      icon: 'fa-solid fa-briefcase',
      permissions: ['manage_placement_program', 'manage_interview_hub', 'manage_placement', 'manage_tenant', 'manage_tenant_users', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_passport', 'manage_sheet_sync'],
      submenu: [
        { label: 'Placement Drives',      path: '/drives/manage',               roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-briefcase', permissions: ['manage_placement', 'manage_tenant'] },
        { label: 'Google Sheets Sync',    path: '/drives/sheets-sync',          roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-table', permissions: ['manage_sheet_sync', 'manage_placement'] },
        { label: 'Placement Program',     path: '/admin/placement-program',     roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'], icon: 'fa-solid fa-user-check', permissions: ['manage_placement_program', 'manage_placement', 'manage_tenant'] },
        { label: 'My Placement Interviews', path: '/placement-program/my-interviews', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-video', permissions: [] },
        { label: 'Interview Experiences', path: '/admin/interview-experiences', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR', 'STAFF'], icon: 'fa-solid fa-comments', permissions: ['manage_interview_hub', 'manage_placement', 'manage_tenant_users', 'manage_tenant', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_passport'] },
        { label: 'Drive Analytics',       path: '/drives/analytics',            roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-chart-pie', permissions: ['manage_placement', 'manage_tenant'] },
      ]
    },
    { label: 'Certificates',    path: '/admin/certificates',                  roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-award',    permissions: ['manage_certificates', 'manage_tenant_settings', 'manage_tenant', 'create_courses', 'edit_courses'] },
    // The free LMS demo: a super admin, or any role a super admin gave manage_lms_demo.
    { label: 'LMS Demo', path: '/admin/lms-demo', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR', 'STAFF'], icon: 'fa-solid fa-gift', permissions: ['manage_lms_demo'] },
    {
      label: 'Learning Plans',
      roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'],
      icon: 'fa-solid fa-calendar-days',
      permissions: ['manage_learning_plans', 'create_courses', 'edit_courses', 'manage_own_courses'],
      submenu: [
        { label: 'Content Library',    path: '/learning-library',    roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-book',          permissions: ['manage_learning_plans', 'create_courses', 'edit_courses', 'manage_own_courses'] },
        { label: 'Curriculum Builder', path: '/curriculum-builder',  roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-sitemap',       permissions: ['manage_learning_plans', 'create_courses', 'edit_courses', 'manage_own_courses'] },
        { label: 'Enrollments',        path: '/enrollment-plans',    roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-user-graduate',  permissions: ['manage_learning_plans', 'create_courses', 'edit_courses', 'manage_own_courses'] },
        { label: 'Batch Offerings',    path: '/batch-offerings',     roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-calendar-days',  permissions: ['manage_learning_plans', 'create_courses', 'edit_courses', 'manage_own_courses'] },
      ]
    },
    { label: 'Weekly Reports', path: '/weekly-reports', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-chart-line', permissions: ['view_reports', 'view_analytics', 'manage_tenant'] },
    { label: 'Branding', path: '/admin/branding', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-palette', permissions: ['manage_tenant_settings', 'manage_tenant'] },
    { label: 'Integrations', path: '/admin/integrations', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-plug', permissions: ['manage_tenant_settings', 'manage_tenant'] },
    { label: 'Student Features', path: '/student-features', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-toggle-on', permissions: ['manage_tenant_settings', 'manage_tenant'] },
    { label: 'API Logs', path: '/admin/logs', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'], icon: 'fa-solid fa-bug', permissions: ['view_activity_logs', 'manage_tenant_settings', 'manage_tenant', 'view_reports'] },
    { label: 'Recording Diagnostics', path: '/admin/recording-diagnostics', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-clapperboard', permissions: ['manage_live_classes', 'manage_tenant_users', 'manage_tenant', 'create_courses', 'edit_courses', 'manage_own_courses'] },
    { label: 'Tenant Management', path: '/super-admin/tenants', roles: ['SUPER_ADMIN'], icon: 'fa-solid fa-building', permissions: ['manage_tenants'] },
    { label: 'WhatsApp Inbox', path: '/whatsapp-inbox', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR', 'STAFF'], icon: 'fa-solid fa-comments', permissions: ['chat_whatsapp'] },
    { label: 'WhatsApp Templates', path: '/admin/whatsapp-templates', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-brands fa-whatsapp', permissions: ['manage_whatsapp_templates', 'manage_tenant_settings', 'manage_tenant'] },
    { label: 'Platform Settings', path: '/admin/platform-settings', roles: ['SUPER_ADMIN'], icon: 'fa-solid fa-key', permissions: ['manage_tenants'] },
    // ── Tech Battles (public competitions) ──
    { label: 'Tech Battles', path: '/admin/battles', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR', 'STAFF'], icon: 'fa-solid fa-trophy', permissions: ['manage_battles', 'view_battles'] },
    // ── Hackathons (public team registrations, with a fee) ──
    { label: 'Hackathons', path: '/admin/hackathons', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR', 'STAFF'], icon: 'fa-solid fa-laptop-code', permissions: ['manage_hackathons', 'view_hackathons'] },
    { label: 'Event APIs', path: '/event-apis', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-calendar-plus', permissions: ['manage_event_apis'] },
    // What the public website shows (its own WEBSITE heading and its own permission group, 2026-12-01).
    { label: 'Website Batches', path: '/website-batches', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-calendar-plus', permissions: ['manage_website_batches'] },
    { label: 'Website Requests', path: '/website-requests', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-inbox', permissions: ['view_job_applications', 'view_hiring_requests', 'view_internship_requests', 'view_campus2career_requests', 'view_project_requests'] },
    { label: 'Website Analytics', path: '/website-analytics', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-chart-line', permissions: ['view_website_analytics', 'view_website_performance'] },
    { label: 'Website Content', path: '/website-content', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-globe', permissions: ['manage_website_content'] },
    // ── CareerPilot (separate product) ──
    { label: 'CareerPilot Config', path: '/admin/passport/config', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-sliders', permissions: ['manage_passport', 'manage_passport_setup'] },
    { label: 'CareerPilot Members', path: '/admin/passport/students', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'], icon: 'fa-solid fa-id-card-clip', permissions: ['view_passport_members', 'manage_passport', 'manage_passport_members'] },
    { label: 'CareerPilot Trials', path: '/admin/passport/trial-plans', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'], icon: 'fa-solid fa-hourglass-half', permissions: ['manage_passport', 'manage_passport_members'] },
    { label: 'CareerPilot Limits', path: '/admin/passport/limits', roles: ['SUPER_ADMIN'], icon: 'fa-solid fa-gauge-high', permissions: ['manage_careerpilot_limits'] },
    { label: 'CareerPilot Demo Plans', path: '/admin/passport/demo-plans', roles: ['SUPER_ADMIN'], icon: 'fa-solid fa-person-chalkboard', permissions: ['manage_demo_accounts'] },
    { label: 'CareerPilot Job Openings', path: '/admin/passport/job-openings', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-briefcase', permissions: ['manage_job_openings'] },
    /* FIVE ENTRIES WERE REMOVED FROM HERE, NOT FIVE SCREENS.
       CareerPilot Missions, Learning Studio, Concept Bank, Career Stage Tagging and Paper
       Designer each write to a store nothing reads any more: missions need an ACTIVE
       CareerRoadmap and there are none, Concept Bank and Learning Studio feed that same dead
       path, and the other two edit the legacy PassportAssessment that the personalised
       assessment replaced. They opened, they looked like they worked, and an afternoon spent
       in any of them changed nothing a student saw.
       The ROUTES are left in place, so anyone who needs the legacy data can still reach them
       by URL. Their replacements are Content Builder, Skills by Stage and Assessment Shape. */
    { label: 'Assessment Coverage', path: '/admin/passport/assessment-coverage', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-table-cells', permissions: ['manage_passport', 'manage_passport_assessment'] },
    { label: 'Content Builder', path: '/admin/passport/content-builder', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-layer-group', permissions: ['manage_passport', 'manage_passport_content'] },
    { label: 'Orientation', path: '/admin/passport/orientation', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-flag-checkered', permissions: ['manage_passport', 'manage_passport_content'] },
    { label: 'Mega Curriculum', path: '/admin/passport/mega-curriculum', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-calendar-days', permissions: ['manage_passport', 'manage_passport_content'] },
    { label: 'XP & Rewards', path: '/admin/passport/xp-rewards', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-gift', permissions: ['manage_passport', 'manage_passport_setup'] },
    { label: 'CareerPilot Coins', path: '/admin/passport/coins', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-coins', permissions: ['manage_passport', 'manage_passport_setup'] },
    { label: 'CareerPilot Journey', path: '/admin/passport/journey', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-route', permissions: ['view_passport_funnel', 'manage_passport_members'] },
    { label: 'CareerPilot Drop-off', path: '/admin/passport/funnel', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-chart-line', permissions: ['view_passport_funnel', 'manage_passport_members'] },
    { label: 'CareerPilot Career Roles', path: '/admin/passport/career-roles', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-briefcase', permissions: ['manage_passport', 'manage_passport_career_map'] },
    { label: 'CareerPilot Skill Graph', path: '/admin/passport/skills', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-diagram-project', permissions: ['manage_passport', 'manage_passport_career_map'] },
    { label: 'CareerPilot Role Blueprint', path: '/admin/passport/role-blueprints', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-clipboard-list', permissions: ['manage_passport', 'manage_passport_career_map'] },
    { label: 'Stage Curriculum', path: '/admin/passport/stage-curriculum', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-sitemap', permissions: ['manage_passport', 'manage_passport_career_map'] },
    { label: 'Skills by Stage', path: '/admin/passport/stage-skills', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-layer-group', permissions: ['manage_passport', 'manage_passport_career_map'] },
    { label: 'Activity', path: '/admin/passport/activity', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-shoe-prints', permissions: ['manage_passport', 'manage_passport_members'] },
    { label: 'CareerPilot Skill Evidence', path: '/admin/passport/skill-evidence', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-link', permissions: ['manage_passport', 'manage_passport_career_map'] },
    { label: 'CareerPilot Assessment Preview', path: '/admin/passport/assessment-preview', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-wand-magic-sparkles', permissions: ['manage_passport', 'manage_passport_assessment'] },
    { label: 'CareerPilot Assessment Shape', path: '/admin/passport/assessment-shape', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-ruler-combined', permissions: ['manage_passport', 'manage_passport_assessment'] },
    { label: 'CareerPilot Question Drafting', path: '/admin/passport/question-drafts', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-wand-sparkles', permissions: ['manage_passport', 'manage_passport_assessment'] },
    { label: 'CareerPilot Question Bank', path: '/admin/passport/question-bank', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-list-check', permissions: ['manage_passport', 'manage_passport_assessment'] },
    { label: 'CareerPilot Roadmap V2', path: '/admin/passport/roadmap-v2', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-route', permissions: ['manage_passport', 'manage_passport_content'] },
    { label: 'CareerPilot Career Tracks', path: '/admin/passport/career-tracks', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-layer-group', permissions: ['manage_passport', 'manage_passport_content'] },
    { label: 'CareerPilot Help & Support', path: '/admin/support', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'], icon: 'fa-solid fa-life-ring', permissions: ['support_agent', 'support_manager', 'manage_tenant', 'manage_tenant_users'] },
    { label: 'CareerPilot News', path: '/admin/passport/news', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-newspaper', permissions: ['manage_passport', 'manage_passport_setup'] },
    { label: 'Company Questions', path: '/admin/passport/companies', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-building', permissions: ['manage_passport', 'manage_passport_content'] },
    /* Career Stage Tagging and Paper Designer stay removed — see the note above. Master still
       had them because that branch predates the removal, not because it disagreed. AI Spend
       keeps master's new `view_ai_spend` grant, which is the point of its Roles work. */
    { label: 'AI Spend', path: '/admin/ai-spend', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-indian-rupee-sign', permissions: ['view_ai_spend', 'manage_tenant_settings', 'manage_tenant'] },
    { label: 'Interview Q&A Bank', path: '/interview-question-bank', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-briefcase', moduleKey: 'mockInterviews', permissions: ['manage_interviews'] },
    { label: 'Scheduled Interviews', path: '/scheduled-interviews', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-calendar-check', permissions: ['assign_interviews', 'manage_tenant_users', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_tenant'] },
    { label: 'My Interviews', path: '/my-interviews', roles: ['STUDENT'], icon: 'fa-solid fa-microphone-lines', featureKey: 'scheduledInterviews' as keyof StudentFeatures, permissions: ['enroll_courses', 'view_courses'] },
    { label: 'Interview Experiences', path: '/interview-experiences', roles: ['STUDENT'], icon: 'fa-solid fa-comments', featureKey: 'interviewExperiences' as keyof StudentFeatures },
    { label: 'Interview Question Books', path: '/question-books', roles: ['STUDENT'], icon: 'fa-solid fa-book-open', featureKey: 'questionBooks' as keyof StudentFeatures },
    { label: 'Question Books', path: '/admin/question-books', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR', 'STAFF'], icon: 'fa-solid fa-book-open', permissions: ['manage_question_books', 'manage_interview_hub', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_tenant', 'manage_tenant_users', 'manage_interviews'] },
    { label: 'Apply Leave', path: '/my-leave', roles: ['STUDENT'], icon: 'fa-solid fa-calendar-xmark', moduleKey: 'attendance', featureKey: 'applyLeave' as keyof StudentFeatures, permissions: ['enroll_courses', 'view_courses'] },
    { label: 'Code Playground', path: '/playground', roles: ['STUDENT', 'SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-code', moduleKey: 'codeAssessments', featureKey: 'codePlayground' as keyof StudentFeatures, permissions: ['enroll_courses', 'view_courses', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_tenant'] },
    { label: 'Project Builder', path: '/project-builder', roles: ['STUDENT', 'SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-rocket', moduleKey: 'careerPilot', featureKey: 'projectBuilder' as keyof StudentFeatures, permissions: ['enroll_courses', 'view_courses', 'submit_assignments', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_tenant'] },
    { label: 'Job Tracker', path: '/job-tracker', roles: ['STUDENT', 'SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-briefcase', moduleKey: 'careerPilot', featureKey: 'jobTracker' as keyof StudentFeatures, permissions: ['enroll_courses', 'view_courses', 'submit_assignments', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_tenant'] },
    { label: 'AI Mentor', path: '/ai-mentor', roles: ['STUDENT', 'SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-compass', moduleKey: 'careerPilot', featureKey: 'aiMentor' as keyof StudentFeatures, permissions: ['enroll_courses', 'view_courses', 'submit_assignments', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_tenant'] },
    { label: 'Project Library', path: '/resource-library', roles: ['STUDENT', 'SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-folder-open', moduleKey: 'resourceLibrary', featureKey: 'resourceLibrary' as keyof StudentFeatures, permissions: ['enroll_courses', 'view_courses', 'submit_assignments', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_tenant'] },
    // Speaking Practice + Speaking Tasks (the old speaking module) are off the menu (2026-11-28): the AI
    // Communication Lab replaced them. Their routes and data stay, so nothing recorded is lost.
    { label: 'Live Classes', path: '/hms-classes', roles: ['STUDENT', 'SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-video', featureKey: 'liveClasses' as keyof StudentFeatures, permissions: ['manage_live_classes', 'enroll_courses', 'view_courses', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_tenant'] },
    { label: 'AI Communication Lab', path: '/ai-communication-lab', roles: ['STUDENT', 'SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-comment-dots', moduleKey: 'aiCommunicationLab', featureKey: 'aiCommunicationLab' as keyof StudentFeatures, permissions: ['use_communication_lab', 'manage_communication_lab'] },
    { label: 'Communication Lab — Manage', path: '/admin/communication-lab', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-headset', moduleKey: 'aiCommunicationLab', permissions: ['manage_communication_lab', 'view_communication_progress', 'add_communication_questions'] },
    { label: 'Code Visualizer', path: '/visualizer', roles: ['STUDENT', 'SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-microscope', needsVisualizerGrant: true, featureKey: 'codeVisualizer' as keyof StudentFeatures, permissions: ['enroll_courses', 'view_courses', 'submit_assignments', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_tenant'] },
    { label: 'My Project', path: '/my-project', roles: ['STUDENT'], icon: 'fa-solid fa-rocket', moduleKey: 'assignments', featureKey: 'myProject' as keyof StudentFeatures, permissions: ['enroll_courses', 'view_courses', 'submit_assignments'] },
    { label: 'My Practice', path: '/my-practice', roles: ['STUDENT'], icon: 'fa-solid fa-fire', featureKey: 'myPractice' as keyof StudentFeatures, permissions: ['enroll_courses', 'view_courses', 'submit_assignments'] },
    { label: 'Employee Portal', path: '/employee', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR', 'STAFF'], icon: 'fa-solid fa-id-badge', needsEmployee: true },
    { label: 'Employees', path: '/employees', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-people-group', permissions: ['view_employees', 'manage_employees'] },
    { label: 'HR Letters', path: '/employees/letters', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-file-signature', moduleKey: 'employees', permissions: ['manage_hr_letters', 'approve_hr_letters'] },
    { label: 'College Data', path: '/college-data', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'], icon: 'fa-solid fa-building-columns', moduleKey: 'leads', permissions: ['view_college_data', 'manage_college_data', 'send_college_messages', 'export_college_data'] },
    { label: 'Sales Incentives', path: '/employees/incentives', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-trophy', moduleKey: 'employees', permissions: ['manage_incentives', 'approve_incentives'] },
    { label: 'Employee Activity', path: '/employee-activity', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-list-check', permissions: ['review_employee_activity', 'manage_employees'], orTeam: true },
    { label: 'Expenses', path: '/expenses', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-receipt', permissions: ['view_expenses', 'approve_expenses', 'manage_expenses'], orTeam: true },
    { label: 'Project Studio', path: '/admin/project-studio', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR', 'STAFF'], icon: 'fa-solid fa-diagram-project', moduleKey: 'assignments', permissions: ['manage_project_studio', 'manage_tenant', 'create_courses', 'edit_courses', 'manage_own_courses'] },
    { label: 'Practice Pass', path: '/practice-pass', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR', 'STAFF'], icon: 'fa-solid fa-fire', permissions: ['manage_practice_pass', 'manage_tenant_users', 'manage_tenant', 'create_courses', 'edit_courses', 'manage_own_courses'] },
    { label: 'Coding Practice', path: '/coding-practice', roles: ['STUDENT'], icon: 'fa-solid fa-laptop-code', featureKey: 'codingPractice' as keyof StudentFeatures, permissions: ['enroll_courses', 'view_courses', 'submit_assignments'] },
    { label: 'Problem Bundles', path: '/problem-bundles', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-boxes-stacked', permissions: ['manage_problem_bank', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_tenant'] },
    { label: 'Problem Bank', path: '/problem-bank', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-code', permissions: ['manage_problem_bank', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_tenant'] },
    /* Only for a role that holds the Thinking Lab bank and not the coding bank — everyone else reaches it as a Problem Bank tab. */
    { label: 'Thinking Lab Questions', path: '/problem-bank/thinking', roles: ['TENANT_ADMIN', 'INSTRUCTOR', 'STAFF'], icon: 'fa-solid fa-lightbulb', permissions: ['manage_thinking_bank', 'add_thinking_bank_questions'] },
    { label: 'Code Visualizer — Manage', path: '/admin/visualizer', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-sliders', permissions: ['manage_visualizer', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_tenant'] },
    { label: 'Thinking Lab', path: '/thinking-lab', roles: ['STUDENT'], icon: 'fa-solid fa-brain', moduleKey: 'thinkingLab', featureKey: 'thinkingLab' as keyof StudentFeatures, permissions: ['enroll_courses', 'view_courses', 'submit_assignments'] },
    { label: 'Daily Lab Tracks', path: '/lab-tracks', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-calendar-days', moduleKey: 'thinkingLab', permissions: ['manage_thinking_lab', 'manage_communication_lab', 'manage_tenant'] },
    { label: 'Resource Library', path: '/admin/resources', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-box-archive', moduleKey: 'resourceLibrary', permissions: ['manage_resources', 'create_courses', 'edit_courses', 'manage_own_courses', 'manage_tenant'] },
    { label: 'Leave Requests', path: '/admin/leave-requests', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-calendar-xmark', moduleKey: 'attendance', permissions: ['manage_leave_requests', 'manage_tenant_users', 'manage_tenant', 'create_courses', 'edit_courses', 'manage_own_courses'] },
    { label: 'Resume Builder', path: '/resume-builder', roles: ['STUDENT', 'SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-file-lines', featureKey: 'resumeBuilder' as keyof StudentFeatures, permissions: ['enroll_courses', 'submit_assignments', 'manage_tenant_users', 'manage_tenant', 'create_courses', 'edit_courses', 'manage_own_courses'] },
    { label: 'Career Profile', path: '/career-profile', roles: ['STUDENT'], icon: 'fa-solid fa-id-badge', moduleKey: 'careerPilot', featureKey: 'careerProfile' as keyof StudentFeatures, permissions: ['enroll_courses', 'view_courses'] },
    { label: 'Career Profiles', path: '/admin/career-profiles', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-id-badge', moduleKey: 'careerPilot', permissions: ['manage_career_pilot', 'manage_tenant_users', 'manage_tenant', 'create_courses', 'edit_courses', 'manage_own_courses'] },
    { label: 'Placement Desk', path: '/placement-desk', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-briefcase', permissions: ['manage_placement_desk', 'view_placement_desk', 'manage_tenant'] },
    { label: 'Talent Pool', path: '/talent-pool', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-people-group', permissions: ['manage_talent_pool', 'view_talent_pool'] },
    { label: 'Placement Partnership', path: '/admin/placement-partnership', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'], icon: 'fa-solid fa-handshake', permissions: ['manage_placement_partners', 'manage_leads', 'manage_tenant'] },
    {
      label: 'AI Interviews',
      roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'],
      icon: 'fa-solid fa-robot',
      featureKey: 'mockInterviews',
      moduleKey: 'mockInterviews',
      permissions: ['manage_interview_templates', 'assign_interviews', 'evaluate_interviews', 'manage_interviews'],
      submenu: [
        { label: 'Templates', path: '/admin/interviews/templates', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-layer-group', permissions: ['manage_interview_templates'] },
        { label: 'Question Bank', path: '/admin/interviews/question-bank', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-database', permissions: ['manage_interview_templates'] },
        { label: 'Assignments', path: '/admin/interviews/assignments', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-user-plus', permissions: ['assign_interviews'] },
        { label: 'Analytics', path: '/admin/interviews/analytics', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR'], icon: 'fa-solid fa-chart-line', permissions: ['manage_interview_templates'] },
      ]
    },
    {
      label: 'Leads',
      roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'],
      icon: 'fa-solid fa-user-tag',
      moduleKey: 'leads',
      permissions: ['manage_leads', 'view_leads', 'create_leads', 'edit_leads', 'manage_event_apis', 'view_leads_analysis', 'view_counsellor_report'],
      submenu: [
        { label: 'Lead Dashboard', path: '/leads', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'], icon: 'fa-solid fa-gauge-high', permissions: ['view_leads', 'manage_leads'] },
        { label: 'Live Dashboard', path: '/leads/live', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'], icon: 'fa-solid fa-tower-broadcast', permissions: ['view_leads', 'manage_leads', 'view_lead_analytics'] },
        { label: 'Leads Analysis', path: '/leads-analysis', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-magnifying-glass-chart', permissions: ['view_leads_analysis'] },
        { label: 'Counsellor Report', path: '/counsellor-report', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-user-check', permissions: ['view_counsellor_report'] },
        { label: 'Admissions Dashboard', path: '/admissions-dashboard', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'], icon: 'fa-solid fa-chart-column', permissions: ['view_lead_analytics', 'manage_leads'] },
        { label: 'Follow-up Queue', path: '/follow-up-queue', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'], icon: 'fa-solid fa-list-check', permissions: ['view_leads', 'edit_leads'] },
        { label: 'Team Tags', path: '/lead-tags', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'], icon: 'fa-solid fa-at', permissions: ['view_leads', 'manage_leads', 'edit_leads', 'create_leads'] },
        { label: 'Follow-up Calendar', path: '/follow-ups', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'], icon: 'fa-solid fa-calendar-days', permissions: ['view_leads', 'edit_leads'] },
        { label: 'Seat Reservations', path: '/seat-reservations', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'], icon: 'fa-solid fa-ticket', permissions: ['manage_leads', 'view_leads', 'convert_leads'] },
        { label: 'Analytics', path: '/leads/analytics', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-chart-simple', permissions: ['manage_leads', 'view_lead_analytics'] },
        { label: 'My Performance', path: '/lead-my-performance', roles: ['STAFF'], icon: 'fa-solid fa-trophy', permissions: ['view_leads', 'edit_leads', 'create_leads'] },
        { label: 'Manager Board', path: '/lead-manager-board', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'], icon: 'fa-solid fa-clipboard-user', permissions: ['manage_leads', 'view_lead_analytics'] },
        { label: 'My Team', path: '/my-team', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-people-group', needsSales: 'manager' },
        { label: 'My Day', path: '/my-day', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-sun', needsSales: 'member' },
        { label: 'Sales Teams', path: '/sales-teams', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-sitemap', permissions: ['manage_sales_teams'] },
        { label: 'Demo Slots', path: '/demo-slots', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-calendar-check', permissions: ['manage_demo_slots'] },
        { label: 'Team Activity', path: '/team-activity', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-chart-column', permissions: ['view_lead_analytics'] },
        { label: 'Send Resources', path: '/leads/send-resources', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-paper-plane', permissions: ['manage_leads'] },
        { label: 'Sales Playbook', path: '/sales-playbook', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-book-open-reader', permissions: ['manage_leads'] },
        { label: 'Sales Content', path: '/sales-content', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'], icon: 'fa-solid fa-file-invoice', permissions: ['view_leads', 'create_leads'] },
        { label: 'Lead Sources', path: '/lead-sources', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-plug-circle-bolt', permissions: ['manage_leads'] },
        { label: 'Meta Sync', path: '/meta-sync', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-brands fa-meta', permissions: ['manage_leads'] },
        { label: 'Workflows', path: '/workflows', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-diagram-project', permissions: ['manage_leads'] },
        { label: 'CRM Automation', path: '/lead-automation', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-robot', permissions: ['manage_leads'] },
        { label: 'Lead Pipeline', path: '/lead-stages', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-stairs', permissions: ['manage_leads', 'manage_lead_stages'] },
        { label: 'Priority Settings', path: '/lead-priority-settings', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-ranking-star', permissions: ['manage_leads'] },
        { label: 'Qualification Questions', path: '/qualification-settings', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-circle-question', permissions: ['manage_leads'] },
        { label: 'Form Settings', path: '/lead-form-settings', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-pen-to-square', permissions: ['manage_leads'] },
        { label: 'Lead Alerts', path: '/lead-alerts', roles: ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF', 'INSTRUCTOR'], icon: 'fa-solid fa-bell', permissions: ['manage_lead_alerts'] },
        { label: 'Lead Assignment', path: '/lead-assignment-settings', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-user-check', permissions: ['manage_leads'] },
        { label: 'Lead Scoring', path: '/lead-scoring-settings', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-sliders', permissions: ['manage_leads'] },
        { label: 'Audit Logs', path: '/lead-audit-logs', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-clock-rotate-left', permissions: ['manage_leads'] },
        { label: 'Lead Archive', path: '/leads/archive', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-box-archive', permissions: ['archive_leads'] },
        { label: 'Outpero AI Calls', path: '/admin/outpero', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-robot', permissions: ['manage_leads'] },
        { label: 'Callyzer Calls', path: '/admin/callyzer', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-mobile-screen-button', permissions: ['manage_leads'] },
        { label: 'AI Call Config', path: '/ai-call-config', roles: ['SUPER_ADMIN', 'TENANT_ADMIN'], icon: 'fa-solid fa-phone-volume', permissions: ['manage_leads'] },
      ]
    },
  ];

  const hasAccessToMenu = (item: MenuItem): boolean => {
    if (!user) return false;
    if (item.path && HIDDEN_FROM_MENU.has(item.path)) return false;

    // The employee portal belongs to whoever is linked to an employee record, whatever their role;
    // the team screens also open for a manager, whatever their permissions.
    if (item.needsEmployee) return employee.isEmployee;
    if (item.needsSales) {
      // The Sales Teams screens are a CRM feature the platform administrator switches per institute.
      const salesModule = moduleForPath(item.path);
      if (salesModule && !isModuleEnabled(salesModule)) return false;
      return item.needsSales === 'any' ? sales.any : item.needsSales === 'manager' ? sales.manager : sales.member;
    }
    if (item.orTeam && employee.hasTeam) return true;

    const roleAllowed = !!(user.role && item.roles.includes(user.role));
    const perms = user.permissions || [];
    const hasItemPermission = !!item.permissions && item.permissions.some(p => perms.includes(p));

    // A permission no role has by default was ticked for this person on the Roles screen, so its
    // page shows whatever their base role is (Student, Instructor, a custom role...). Without this,
    // "Help & Support" given to an Instructor-based or Student-based role showed nothing.
    const givenOnRolesScreen = user.role !== 'SUPER_ADMIN' && !!item.permissions
      && item.permissions.some(p => GIVEN_ONLY_PERMISSIONS.has(p) && perms.includes(p));

    // A custom role (or STAFF) is decided by the permissions ticked in Roles, whatever the base
    // role — otherwise ticking "Leads" for an instructor-based role showed nothing. Student-only
    // items and items without permissions keep the role rule.
    const decidedByPermissions = user.role !== 'SUPER_ADMIN' && user.role !== 'STUDENT'
      && (!!user.customRoleId || user.role === 'STAFF')
      && !!item.permissions && item.permissions.length > 0
      && item.roles.some(r => r !== 'STUDENT');

    /*
     * A custom role on a STUDENT base — people are invited as students, then given a role on the Users screen. They
     * keep the student pages they had, and also get every staff page their role's permissions open. Before, the menu
     * judged them as a plain student: the role was saved and the server allowed its pages, but none of them showed.
     */
    const studentWithRole = user.role === 'STUDENT' && !!user.customRoleId;

    if (studentWithRole) {
      // The role decides: a page that needs a permission shows only if the role has it (staff pages and student
      // pages alike); a student page that needs none stays, as it does for every student.
      const needsPermission = !!item.permissions && item.permissions.length > 0;
      if (needsPermission ? !hasItemPermission : !roleAllowed) return false;
    } else if (givenOnRolesScreen) {
      // shown; the module gate below still applies
    } else if (decidedByPermissions) {
      if (!hasItemPermission) return false;
    } else {
      if (!roleAllowed) return false;
      // SUPER_ADMIN bypasses permission checks — role alone is the gate
      if (user.role !== 'SUPER_ADMIN' && perms.length > 0 && item.permissions && item.permissions.length > 0 && !hasItemPermission) return false;
    }

    if (user.role === 'STUDENT' && item.needsVisualizerGrant && !vzAllowed) return false;
    if (user.role === 'STUDENT' && item.path === '/thinking-lab' && !labAssigned) return false;

    // Platform-level module gate (applies to ALL roles — set by SUPER_ADMIN per tenant). Every page
    // belongs to a module by its path (config/tenantModules); an explicit moduleKey still wins.
    const moduleKey = item.moduleKey || moduleForPath(item.path);
    if (moduleKey && !isModuleEnabled(moduleKey)) {
      return false;
    }

    // For students, check if the feature is enabled by admin (tenant level)
    if (user.role === 'STUDENT' && item.featureKey && !isFeatureEnabled(item.featureKey)) {
      return false;
    }

    // Per-batch gate: a student's batch can further-restrict (turn OFF) any feature
    // the tenant allows. Batch can only subtract, never re-enable.
    if (user.role === 'STUDENT' && item.featureKey && !isBatchFeatureEnabled(item.featureKey as StudentFeatureKey)) {
      return false;
    }
    return true;
  };

  const roleFilteredItems = menuItems.filter(hasAccessToMenu);

  // CareerPilot participants get a focused career-only nav — no batch LMS clutter
  // (Attendance, Apply Leave, Assignments, Quizzes, My Tasks/My Work, Fees, etc.).
  const isCareerPilot = !!(user as any)?.isCareerPilot && user?.role === 'STUDENT';
  const CAREERPILOT_NAV = ['dashboard', 'learning plan', 'interview', 'playground', 'project builder', 'job tracker', 'ai mentor', 'resume', 'career profile'];
  const inCareerPilotNav = (label: string) => {
    const l = label.toLowerCase();
    return CAREERPILOT_NAV.some(k => l.includes(k));
  };
  /*
   * An LMS demo student: My Learning Plan and the features switched on for the demo, with the labels
   * and icons real students see (so they fall into the usual sections). Nothing else — the server
   * refuses every other page for a demo account anyway.
   */
  const demoMenu: MenuItem[] | null = isDemoUser(user)
    ? [
        { label: 'My Learning Plan', path: '/my-learning', roles: ['STUDENT'], icon: 'fa-solid fa-graduation-cap', featureKey: 'learningPlan' as keyof StudentFeatures },
        ...demoFeaturesOn(demoMe).map(f => ({ ...DEMO_MENU[f.key], roles: ['STUDENT'] })),
      ]
    : null;
  const filteredItems = demoMenu
    ? demoMenu
    : isCareerPilot
    ? roleFilteredItems.filter(i => inCareerPilotNav(i.label))
    : roleFilteredItems;

  /**
   * Profile gate (Student Rules): while a student's profile is not 100% (or a required agreement is
   * not accepted) every page except the profile is closed. The menu shows that instead of looking
   * usable: items are greyed out with a lock and lead to the profile page.
   */
  const gateLocked = user?.role === 'STUDENT' && profileBlocked;
  const lockedPath = (path?: string) => gateLocked && !!path && !profileGateOpenPath(path);
  const lockTitle = 'Complete your profile to 100% to open this';
  const linkProps = (path: string, cls: string) => lockedPath(path)
    ? { to: '/profile', className: `${cls} sidebar-link-locked`, 'aria-disabled': true, title: lockTitle }
    : { to: path, className: cls };
  const lockIcon = (path?: string) => lockedPath(path) ? <span className="sidebar-lock" aria-hidden="true"><i className="fa-solid fa-lock"></i></span> : null;

  const renderMenuItem = (item: MenuItem, isSubmenu = false) => {
    // A demo student's items were chosen by the LMS Demo switches; the usual per-item rules do not apply.
    if (!demoMenu && !hasAccessToMenu(item)) return null;

    if (item.submenu) {
      const visibleSubitems = item.submenu.filter(subitem => hasAccessToMenu(subitem));
      if (visibleSubitems.length === 0) return null;

      // Flatten: if only one subitem is visible (e.g. students see a single child),
      // render it as a direct menu link instead of an expandable group.
      if (visibleSubitems.length === 1) {
        const only = visibleSubitems[0];
        return (
          <li key={only.path} className={isSubmenu ? 'submenu-item' : ''}>
            <Link
              {...linkProps(only.path!, `sidebar-link ${isActive(only.path) ? 'active' : ''}`)}
              ref={isActive(only.path) ? activeRef : undefined}
              onClick={onMobileClose}
            >
              <span className="menu-icon"><i className={item.icon || only.icon}></i></span>
              <span className="sidebar-label">{item.label}</span>
              {lockIcon(only.path)}
            </Link>
          </li>
        );
      }

      const isExpanded = expandedGroups[item.label.toLowerCase()];
      return (
        <div key={item.label} className="menu-group">
          <button
            className={`sidebar-group-button ${isExpanded ? 'expanded' : ''}`}
            onClick={() => toggleGroup(item.label.toLowerCase())}
          >
            <span className="group-icon"><i className={item.icon}></i></span>
            <span className="group-label">{item.label}</span>
            <span className="group-chevron"><i className="fa-solid fa-chevron-right"></i></span>
          </button>
          {isExpanded && (
            <ul className="submenu">
              {visibleSubitems.map((subitem) => (
                <li key={subitem.path}>
                  <Link
                    {...linkProps(subitem.path!, `sidebar-link submenu-link ${isActive(subitem.path) ? 'active' : ''}`)}
                    ref={isActive(subitem.path) ? activeRef : undefined}
                    onClick={onMobileClose}
                  >
                    {subitem.icon && <span className="submenu-icon"><i className={subitem.icon}></i></span>}
                    <span className="sidebar-label">{subitem.label}</span>
                    {lockIcon(subitem.path)}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      );
    }

    return (
      <li key={item.path} className={isSubmenu ? 'submenu-item' : ''}>
        <Link
          {...linkProps(item.path!, `sidebar-link ${isActive(item.path) ? 'active' : ''}`)}
          ref={isActive(item.path) ? activeRef : undefined}
          onClick={onMobileClose}
        >
          <span className="menu-icon"><i className={item.icon}></i></span>
          <span className="sidebar-label">{item.label}</span>
          {lockIcon(item.path)}
        </Link>
      </li>
    );
  };

  // Group menu items by section for students
  const isStudent = user?.role === 'STUDENT';
  
  const supportItems = filteredItems.filter(i => ['Help & support'].includes(i.label));

  // ── Admin / staff navigation grouped into logical sections ───────────────────
  const ADMIN_SECTIONS: { title: string; labels: string[] }[] = [
    { title: 'OVERVIEW',                labels: ['Dashboard', 'Notifications'] },
    { title: 'PEOPLE',                  labels: ['Users', 'Roles', 'Batches', 'Concerns'] },
    { title: 'TEACHING',                labels: ['Learning Plans', 'LMS Demo', 'Quizzes', 'Assignments', 'Project Studio', 'Code Snippets', 'Attendance', 'Live Classes', 'Leave Requests', 'Certificates'] },
    { title: 'STUDENT LABS',            labels: ['AI Communication Lab', 'Communication Lab — Manage', 'Daily Lab Tracks', 'Code Playground', 'Resource Library', 'Project Library'] },
    /**
     * Thinking Lab gets its own heading rather than a line inside STUDENT LABS.
     *
     * It is now a browsable problem bank with difficulty, XP and per-problem progress,
     * not one drill among nine — and a student looking for "the coding problems" was
     * scanning a ten-item list for a label that did not say that. A group renders only
     * when it contains something the viewer may see, so a student sees one entry here
     * and an admin sees both.
     */
    { title: 'THINKING LAB',            labels: ['Thinking Lab', 'Thinking Lab Questions'] },
    { title: 'ASSESSMENTS & INTERVIEWS',labels: ['Skill Assessment', 'Assessment Candidates', 'AI Interviews', 'Scheduled Interviews', 'Interview Q&A Bank'] },
    { title: 'CAREER',                  labels: ['Resume Builder', 'Career Profiles', 'Project Builder', 'Job Tracker', 'AI Mentor'] },
    { title: 'CRM & GROWTH',            labels: ['Leads', 'College Data'] },
    { title: 'WEBSITE',                 labels: ['Website Analytics', 'Website Requests', 'Website Batches', 'Website Content'] },
    { title: 'DRIVES & INTERVIEWS',     labels: ['Placement Desk', 'Drives', 'Question Books'] },
    { title: 'BILLING',                 labels: ['Fees', 'Referrals'] },
    { title: 'EMPLOYEES',               labels: ['Employee Portal', 'Employees', 'HR Letters', 'Employee Activity', 'Expenses', 'Sales Incentives'] },
    { title: 'EVENTS',                  labels: ['Tech Battles', 'Hackathons', 'Event APIs'] },
    /**
     * Every CareerPilot screen, in the order an admin actually works through them:
     * set the role up, give it skills and evidence, check the paper, then run and watch it.
     *
     * All eighteen are listed deliberately. A label missing from here does not disappear —
     * it falls through to the "MORE" bucket at the bottom of the sidebar, which is where
     * eleven of these had ended up: the same product split across two places, one of them
     * called "MORE".
     */
    { title: 'CAREERPILOT', labels: [
      // Setup — the launch sequence, in order
      'CareerPilot Config', 'CareerPilot Career Roles', 'CareerPilot Skill Graph',
      'CareerPilot Role Blueprint', 'CareerPilot Skill Evidence', 'CareerPilot Assessment Preview',
      'CareerPilot Assessment Shape',
      // Content
      'CareerPilot Assessment', 'Assessment Coverage', 'Paper Designer', 'CareerPilot Pathways', 'CareerPilot Pathway Rules',
      'CareerPilot Missions', 'Content Builder', 'Orientation', 'Learning Studio', 'Mega Curriculum', 'Concept Bank', 'Company Questions', 'CareerPilot News',
      'Stage Curriculum', 'Skills by Stage', 'CareerPilot Question Drafting', 'CareerPilot Question Bank', 'CareerPilot Roadmap V2', 'CareerPilot Career Tracks',
      // Run and watch
      'CareerPilot Members', 'CareerPilot Trials', 'CareerPilot Demo Plans', 'CareerPilot Job Openings', 'Career Stage Tagging', 'XP & Rewards', 'CareerPilot Coins',
      'CareerPilot Journey', 'CareerPilot Drop-off', 'Activity', 'CareerPilot Help & Support',
    ] },
    { title: 'PLATFORM',                labels: ['Student Features', 'AI Spend', 'API Logs', 'Recording Diagnostics', 'Tenant Management'] },
    // Institute-wide setup in one place (owner decision 2026-11-10).
    { title: 'SETTINGS',                labels: ['Placement Partnership', 'Branding', 'Integrations', 'Platform Settings', 'WhatsApp Templates'] },
  ];
  const adminSectionLabels = new Set(ADMIN_SECTIONS.flatMap(s => s.labels));
  /** How each staff section heading reads and its icon. The UPPERCASE title stays the key (saved open/closed state). */
  const SECTION_LOOK: Record<string, { name: string; icon: string }> = {
    OVERVIEW: { name: 'Overview', icon: 'fa-house' },
    PEOPLE: { name: 'People', icon: 'fa-users' },
    TEACHING: { name: 'Teaching', icon: 'fa-chalkboard-user' },
    'STUDENT LABS': { name: 'Student Labs', icon: 'fa-flask' },
    'THINKING LAB': { name: 'Thinking Lab', icon: 'fa-brain' },
    'ASSESSMENTS & INTERVIEWS': { name: 'Assessments & Interviews', icon: 'fa-clipboard-check' },
    CAREER: { name: 'Career', icon: 'fa-briefcase' },
    'CRM & GROWTH': { name: 'CRM & Growth', icon: 'fa-chart-line' },
    WEBSITE: { name: 'Website', icon: 'fa-globe' },
    'DRIVES & INTERVIEWS': { name: 'Drives & Interviews', icon: 'fa-building' },
    BILLING: { name: 'Billing', icon: 'fa-indian-rupee-sign' },
    EMPLOYEES: { name: 'Employees', icon: 'fa-id-badge' },
    EVENTS: { name: 'Events', icon: 'fa-trophy' },
    CAREERPILOT: { name: 'CareerPilot', icon: 'fa-compass' },
    PLATFORM: { name: 'Platform', icon: 'fa-server' },
    SETTINGS: { name: 'Settings', icon: 'fa-gear' },
    MORE: { name: 'More', icon: 'fa-ellipsis' },
    SUPPORT: { name: 'Support', icon: 'fa-life-ring' },
  };

  /*
   * HEADINGS THAT FOLD (2026-12-01). Staff see ~17 headings and 100+ items, so each heading opens
   * and closes. What a person opened or closed is remembered (per person, this browser); a heading
   * they never touched is open only when it holds the page they are on. The current page's
   * heading always opens, so nobody lands on a page whose section is hidden.
   */
  const holdsCurrent = (items: MenuItem[]) => items.some(i => i.path === location.pathname || !!i.submenu?.some(s => s.path === location.pathname));
  const sectionItems = (labels: string[]) => labels.map(l => filteredItems.find(i => i.label === l)).filter(Boolean) as MenuItem[];
  const sectionOpen = (title: string, items: MenuItem[]) => (title in navSections ? navSections[title] : holdsCurrent(items));
  const setSection = (title: string, open: boolean) => setNavSections(prev => {
    const next = { ...prev, [title]: open };
    saveNavSections(next);
    return next;
  });
  const allAdminSections = (): { title: string; items: MenuItem[] }[] => [
    ...ADMIN_SECTIONS.map(sec => ({ title: sec.title, items: sectionItems(sec.labels) })),
    { title: 'MORE', items: adminMiscItems },
    { title: 'SUPPORT', items: supportItems },
  ].filter(s => s.items.length > 0);
  const setAllSections = (open: boolean) => {
    const next: Record<string, boolean> = {};
    for (const s of allAdminSections()) next[s.title] = open || holdsCurrent(s.items);
    saveNavSections(next);
    setNavSections(next);
  };
  /* Arriving on a page whose heading was closed opens that heading (closing it again still works). */
  useEffect(() => {
    if (user?.role === 'STUDENT') return;
    const reopen = allAdminSections().filter(s => navSections[s.title] === false && holdsCurrent(s.items)).map(s => s.title);
    if (!reopen.length) return;
    setNavSections(prev => {
      const next = { ...prev };
      for (const t of reopen) delete next[t];
      saveNavSections(next);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);
  const renderAdminSection = (title: string, items: MenuItem[], key = title) => {
    if (items.length === 0) return null;
    const open = sectionOpen(title, items);
    const id = `nav-sec-${key.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
    const look = SECTION_LOOK[title] || { name: title, icon: 'fa-folder' };
    const here = holdsCurrent(items);
    // Each section is a card (2026-12-07): icon, a readable name, how many pages it holds, a chevron that turns.
    return (
      <div key={key} className={`nav-section foldable nav-card${open ? ' open' : ''}${here ? ' here' : ''}`}>
        <button type="button" className="nav-section-toggle" aria-expanded={open} aria-controls={id} onClick={() => setSection(title, !open)}>
          <span className="nav-card-icon" aria-hidden="true"><i className={`fa-solid ${look.icon}`}></i></span>
          <span className="nav-section-label">{look.name}</span>
          <span className="nav-section-count" aria-label={`${items.length} pages`}>{items.length}</span>
          <i className="fa-solid fa-chevron-down nav-section-chevron" aria-hidden="true"></i>
        </button>
        {/* Always rendered: the icon-only menu has no headings and shows every section's icons. */}
        <ul id={id} className={open ? undefined : 'nav-folded'}>{items.map(item => renderMenuItem(item))}</ul>
      </div>
    );
  };
  const adminMiscItems = filteredItems.filter(i => !adminSectionLabels.has(i.label) && !supportItems.includes(i));

  // ── Student navigation grouped by the real daily flow ────────────────────────
  const homeItems = filteredItems.filter(i => ['Dashboard', 'My Course', 'My courses'].includes(i.label));
  // A demo student's Quizzes / Assignments / Coding Practice / Visualizer sit where a real student finds them (inside My Work and Daily Practice).
  const dailyPracticeItems = filteredItems.filter(i => ['AI Communication Lab', ...(demoMenu ? ['Coding Practice'] : [])].includes(i.label));
  /**
   * Thinking Lab stands on its own for students.
   *
   * It sat inside DAILY PRACTICE next to the communication drill, which undersold what it
   * now is: a browsable problem bank with difficulty, XP and per-problem progress, not one
   * exercise a day. A student looking for "the coding problems" was scanning a section
   * whose heading did not describe them.
   *
   * NOTE FOR ANYONE EDITING THE ADMIN GROUPS ABOVE: they do not feed this. Students and
   * admins render from two different structures, so a section added to ADMIN_SECTIONS
   * changes nothing here — which is exactly the mistake this comment exists to prevent.
   */
  const thinkingLabItems = filteredItems.filter(i => i.label === 'Thinking Lab');
  const learnItems = filteredItems.filter(i => ['My Learning Plan', 'My Tasks', 'My Work', 'My Project', 'Live Classes', 'Attendance', ...(demoMenu ? ['My Quizzes', 'My Assignments'] : [])].includes(i.label));
  const careerItems = filteredItems.filter(i => ['Code Playground', 'My Interviews', 'Resume Builder', 'Career Profile', 'AI Mentor', 'Job Tracker', 'Project Builder', 'Project Library', 'Resource Library', ...(demoMenu ? ['Code Visualizer'] : [])].includes(i.label));
  const accountItems = filteredItems.filter(i => ['Fee Details', 'Refer & Earn', 'Apply Leave'].includes(i.label));
  const placementItems = filteredItems.filter(i => ['Drives', 'Interview Experiences', 'Interview Question Books'].includes(i.label));
  const studentGrouped = new Set<any>([...homeItems, ...dailyPracticeItems, ...thinkingLabItems, ...learnItems, ...careerItems, ...accountItems, ...placementItems, ...supportItems]);
  const studentMiscItems = filteredItems.filter(i => !studentGrouped.has(i));

  return (
    <aside className={`sidebar ${isOpen ? 'open' : 'closed'} ${mobileOpen ? 'mobile-open' : ''}`}>
      {/* Sidebar Header - Logo */}
      <div className="sidebar-brand">
        {/* Rendered here rather than as a CSS background.
            A root-relative url('/assets/…') in CSS is resolved by css-loader as a module
            request against the stylesheet's own directory, not the web root, so the
            production build failed to compile — while tsc passed, because TypeScript never
            reads CSS. PUBLIC_URL keeps the asset served from public/ and keeps the path
            correct under any deploy base path, with nothing duplicated into src/. */}
        <img
          src={ownLogo || `${process.env.PUBLIC_URL}/assets/logo.png`}
          alt={ownLogo ? (tenantBrand?.branding?.portalTitle || tenantBrand?.name || 'Logo') : 'CodeBegun'}
          className="sidebar-brand-logo"
        />
        <div className="brand-icon" onClick={() => { if (mobileOpen) { onMobileClose?.(); } else { setIsOpen(!isOpen); } }} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { if (mobileOpen) onMobileClose?.(); else setIsOpen(!isOpen); } }}>
          <i className="fa-solid fa-bars"></i>
        </div>
        {!isStudent && <span className="brand-menu-label">Menu</span>}
      </div>

      {/* Search */}
      {isOpen && (
        <div className="sidebar-search">
          <i className="fa-solid fa-magnifying-glass"></i>
          <input type="text" placeholder="Search courses, topics..." />
        </div>
      )}

      {/* Navigation - grouped for students */}
      <nav className="sidebar-nav">
        {gateLocked && (
          <Link to="/profile" className="sidebar-gate-note" onClick={onMobileClose}>
            <span className="sidebar-gate-icon"><i className="fa-solid fa-lock"></i></span>
            <span className="sidebar-gate-text">
              {profileGate?.profileRule && !profileGate?.profileComplete
                ? <><b>Complete your profile to 100%</b> to unlock the menu{typeof profileGate?.percent === 'number' ? ` (now ${profileGate.percent}%)` : ''}.</>
                : <><b>Accept the terms</b> on your profile page to unlock the menu.</>}
              <span className="sidebar-gate-cta">Go to my profile →</span>
            </span>
          </Link>
        )}
        {isStudent ? (
          <>
            {homeItems.length > 0 && (
              <div className="nav-section">
                <span className="nav-section-label">HOME</span>
                <ul>{homeItems.map(item => renderMenuItem(item))}</ul>
              </div>
            )}
            {dailyPracticeItems.length > 0 && (
              <div className="nav-section">
                <span className="nav-section-label">DAILY PRACTICE</span>
                <ul>{dailyPracticeItems.map(item => renderMenuItem(item))}</ul>
              </div>
            )}
            {thinkingLabItems.length > 0 && (
              <div className="nav-section">
                <span className="nav-section-label">THINKING LAB</span>
                <ul>{thinkingLabItems.map(item => renderMenuItem(item))}</ul>
              </div>
            )}
            {learnItems.length > 0 && (
              <div className="nav-section">
                <span className="nav-section-label">MY LEARNING</span>
                <ul>{learnItems.map(item => renderMenuItem(item))}</ul>
              </div>
            )}
            {careerItems.length > 0 && (
              <div className="nav-section">
                <span className="nav-section-label">PREP &amp; CAREER</span>
                <ul>{careerItems.map(item => renderMenuItem(item))}</ul>
              </div>
            )}
            {placementItems.length > 0 && (
              <div className="nav-section">
                <span className="nav-section-label">PLACEMENTS</span>
                <ul>{placementItems.map(item => renderMenuItem(item))}</ul>
              </div>
            )}
            {accountItems.length > 0 && (
              <div className="nav-section">
                <span className="nav-section-label">MY ACCOUNT</span>
                <ul>{accountItems.map(item => renderMenuItem(item))}</ul>
              </div>
            )}
            {studentMiscItems.length > 0 && (
              <div className="nav-section">
                <span className="nav-section-label">MORE</span>
                <ul>{studentMiscItems.map(item => renderMenuItem(item))}</ul>
              </div>
            )}
            {supportItems.length > 0 && (
              <div className="nav-section">
                <span className="nav-section-label">SUPPORT</span>
                <ul>{supportItems.map(item => renderMenuItem(item))}</ul>
              </div>
            )}
          </>
        ) : (
          <>
            {/* SETTINGS renders last, below MORE, so it is always at the bottom of the menu. */}
            {isOpen && (
              <div className="nav-fold-all">
                <span className="nav-fold-all-title">Menu</span>
                <button type="button" onClick={() => setAllSections(true)} title="Open every section"><i className="fa-solid fa-angles-down" aria-hidden="true"></i> Expand</button>
                <button type="button" onClick={() => setAllSections(false)} title="Close every section"><i className="fa-solid fa-angles-up" aria-hidden="true"></i> Collapse</button>
              </div>
            )}
            {[...ADMIN_SECTIONS.filter(sec => sec.title !== 'SETTINGS'), null, ...ADMIN_SECTIONS.filter(sec => sec.title === 'SETTINGS')].map(sec => (
              sec ? renderAdminSection(sec.title, sectionItems(sec.labels)) : renderAdminSection('MORE', adminMiscItems, '__more')
            ))}
            {renderAdminSection('SUPPORT', supportItems)}
          </>
        )}
      </nav>
    </aside>
  );
};

export default Sidebar;