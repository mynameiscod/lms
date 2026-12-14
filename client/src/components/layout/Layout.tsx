import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useTenantModules } from '../../contexts/TenantModulesContext';
import { moduleForPath, MODULE_DEFS } from '../../config/tenantModules';
import Navbar from './Navbar';
import Sidebar from './Sidebar';
import './Layout.css';
import './StudentCoreRemaining.css';
import './AdminCore.css';
import './CareerPilotAdmin.css';
import { useStaffHeartbeat } from '../../hooks/useStaffHeartbeat';
import { useIsLmsStudent } from '../studentUi';
import { DemoProvider, DemoStrip, DemoContent, isDemoUser } from '../lmsDemo/DemoShell';
import ProfileGateWarning from '../ProfileGateWarning';

interface LayoutProps {
  children: React.ReactNode;
}

const STUDENT_CORE_REMAINING_ROUTES = [
  '/student/fee-details', '/student/college', '/student/my-applications', '/student/alumni-directory',
  '/notifications', '/my-interviews', '/student/interviews', '/my-leave', '/playground', '/project-builder',
  '/job-tracker', '/ai-mentor', '/resource-library', '/hms-classes', '/ai-communication-lab', '/thinking-lab',
  '/logic-gym', '/resume-builder', '/career-profile', '/profile', '/interview-questions', '/refer-and-earn',
];

/** Redesigned for LMS students on the student kit: the older per-route repaint must not touch them (CareerPilot still gets it). */
const LMS_REDESIGNED = ['/student/fee-details', '/notifications', '/my-leave', '/project-builder', '/job-tracker', '/resource-library', '/hms-classes', '/career-profile', '/resume-builder'];

const routeKeyFor = (pathname: string) => {
  const match = STUDENT_CORE_REMAINING_ROUTES.find(route => pathname === route || pathname.startsWith(`${route}/`));
  if (!match) return '';
  return match.replace(/^\//, '').replace(/\//g, '-').replace(/[^a-z0-9-]/gi, '') || 'student-core';
};

const surfaceRouteKeyFor = (pathname: string, fallback: string) => pathname
  .replace(/^\//, '').replace(/\//g, '-').replace(/:[^/]+/g, '').replace(/[^a-z0-9-]/gi, '') || fallback;

const Layout: React.FC<LayoutProps> = ({ children }) => {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { pathname } = useLocation();
  const { user } = useAuth();
  const { isModuleEnabled, loading: modulesLoading } = useTenantModules();
  // A page whose module the platform administrator switched off is not shown, even by typed URL.
  const pageModule = moduleForPath(pathname);
  // A demo account's pages are decided by the LMS Demo switches and the server (lmsDemoScope), not the institute's module list.
  const pageBlocked = !isDemoUser(user) && !!pageModule && !modulesLoading && !isModuleEnabled(pageModule);
  const blockedLabel = MODULE_DEFS.find((d) => d.key === pageModule)?.label;
  const isCareerPilotAdmin = pathname.startsWith('/admin/passport') || pathname.startsWith('/admin/careerpilot');
  const isAdminCore = Boolean(user && user.role !== 'STUDENT' && !isCareerPilotAdmin);
  const lmsStudent = useIsLmsStudent();
  const studentCoreRouteKey = routeKeyFor(pathname);
  // Not for a demo student: those older per-route overrides cap widths and repaint pages that have their own current design.
  const isRemainingStudentCore = Boolean(studentCoreRouteKey) && !isAdminCore && !isCareerPilotAdmin && !isDemoUser(user) && !(lmsStudent && LMS_REDESIGNED.includes(pathname));
  const adminCoreRouteKey = isAdminCore ? surfaceRouteKeyFor(pathname, 'dashboard') : '';
  // Working time for Team Activity: a note once a minute while a staff member is really using the app.
  useStaffHeartbeat(isAdminCore, pathname);
  const careerPilotRouteKey = isCareerPilotAdmin ? surfaceRouteKeyFor(pathname, 'careerpilot-admin') : '';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileSidebarOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // An LMS demo student: the normal student layout, with a demo strip on top, the demo's own menu
  // (Sidebar), and the end-of-demo screen once it is over.
  const demo = isDemoUser(user);

  const handleMenuToggle = () => {
    if (window.innerWidth <= 768) setMobileSidebarOpen(open => !open);
    else setSidebarCollapsed(collapsed => !collapsed);
  };

  const page = (
    <div className={`layout ${sidebarCollapsed ? 'sidebar-collapsed' : ''} ${isCareerPilotAdmin ? 'careerpilot-admin-layout' : ''} ${isRemainingStudentCore ? 'student-core-remaining-layout' : ''} ${isAdminCore ? 'admin-core-layout' : ''}`}>
      <Navbar onHamburgerClick={handleMenuToggle} />
      <div className="layout-body">
        {mobileSidebarOpen && <div className="sidebar-mobile-overlay" onClick={() => setMobileSidebarOpen(false)} style={{ cursor: 'pointer' }} />}
        <Sidebar mobileOpen={mobileSidebarOpen} onMobileClose={() => setMobileSidebarOpen(false)} />
        <main
          className={`main-content ${isRemainingStudentCore ? 'student-core-remaining-surface' : ''} ${isAdminCore ? 'admin-core-surface' : ''} ${isCareerPilotAdmin ? 'careerpilot-admin-surface' : ''}`}
          data-student-core-route={isRemainingStudentCore ? studentCoreRouteKey : undefined}
          data-admin-core-route={adminCoreRouteKey || undefined}
          data-careerpilot-admin-route={careerPilotRouteKey || undefined}
          onClick={mobileSidebarOpen ? () => setMobileSidebarOpen(false) : undefined}
        >{pageBlocked ? (
          <div style={{ maxWidth: 520, margin: '80px auto', textAlign: 'center', color: '#475569' }} role="alert">
            <i className="fa-solid fa-lock" style={{ fontSize: 34, color: '#94a3b8' }} aria-hidden="true" />
            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#0f172a', margin: '14px 0 6px' }}>{blockedLabel || 'This feature'} is not enabled for your institute</h2>
            <p style={{ fontSize: 14, margin: 0 }}>Contact the platform administrator to switch it on.</p>
          </div>
        ) : demo ? <div className="dsh-page"><DemoStrip /><DemoContent>{children}</DemoContent></div> : <>{user?.role === 'STUDENT' && <ProfileGateWarning />}{children}</>}</main>
      </div>
    </div>
  );
  return demo ? <DemoProvider>{page}</DemoProvider> : page;
};

export default Layout;
