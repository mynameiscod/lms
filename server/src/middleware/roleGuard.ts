import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../types';
import Role from '../models/Role';

// All available permissions grouped by feature module
export const PERMISSION_GROUPS: Record<string, { label: string; permissions: { key: string; label: string }[] }> = {
  users: {
    label: 'Users & Roles',
    permissions: [
      { key: 'manage_tenant_users', label: 'Manage Users (Create, Edit, Delete, Invite)' },
      { key: 'change_student_status', label: 'Change Student Status (Active / Inactive / Discontinued)' },
      { key: 'manage_roles', label: 'Manage Roles & Permissions' },
      { key: 'manage_instructors', label: 'Manage Instructors' },
      { key: 'view_enrolled_students', label: 'View Enrolled Students' },
    ]
  },
  courses: {
    label: 'Courses & Content',
    permissions: [
      { key: 'create_courses', label: 'Create Courses / Subjects / Chapters' },
      { key: 'edit_courses', label: 'Edit Courses / Subjects / Chapters' },
      { key: 'delete_courses', label: 'Delete Courses / Subjects / Chapters' },
      { key: 'view_courses', label: 'View Courses' },
      { key: 'manage_own_courses', label: 'Manage Own Courses' },
      { key: 'create_lessons', label: 'Create Lessons' },
      { key: 'manage_enrollments', label: 'Manage Enrollments' },
      { key: 'enroll_courses', label: 'Enroll in Courses' },
      { key: 'view_public_courses', label: 'View Public Courses' },
      { key: 'access_resources', label: 'Access Course Resources' },
    ]
  },
  batches: {
    label: 'Batches',
    permissions: [
      { key: 'manage_tenant_courses', label: 'Manage Batches (Create, Edit, Delete)' },
    ]
  },
  attendance: {
    label: 'Attendance',
    permissions: [
      { key: 'mark_attendance', label: 'Mark Attendance' },
      { key: 'view_attendance', label: 'View Own Attendance' },
      { key: 'manage_student_rules', label: 'Student Rules (QR attendance, inactivity alerts, profile gate)' },
      { key: 'manage_agreements', label: 'Terms & Agreements (write, roll out, see signatures)' },
    ]
  },
  quizzes: {
    label: 'Quizzes',
    permissions: [
      { key: 'create_quiz', label: 'Create Quizzes' },
      { key: 'edit_quiz', label: 'Edit Quizzes' },
      { key: 'delete_quiz', label: 'Delete Quizzes' },
      { key: 'view_quiz', label: 'View / Take Quizzes' },
    ]
  },
  // CodeBegun's predefined quiz + assignment for every topic (2026-12-01). Using makes the institute's own copy.
  topic_library: {
    label: 'Topic Library',
    permissions: [
      { key: 'use_topic_library', label: 'Topic Library: browse the ready-made quiz and assignment for every topic, and use them in your batches' },
    ]
  },
  questions: {
    label: 'Question Bank',
    permissions: [
      { key: 'create_question', label: 'Create Questions' },
      { key: 'edit_question', label: 'Edit Questions' },
      { key: 'delete_question', label: 'Delete Questions' },
    ]
  },
  assignments: {
    label: 'Assignments',
    permissions: [
      { key: 'manage_assignments', label: 'Manage Assignments (Create, Edit, Delete)' },
      { key: 'submit_assignments', label: 'Submit Assignments' },
      { key: 'grade_assignments', label: 'Grade Assignments' },
      { key: 'grade_submissions', label: 'Grade & Review Submissions' },
      { key: 'view_grades', label: 'View Grades' },
    ]
  },
  interviews: {
    label: 'Mock Interviews',
    permissions: [
      { key: 'manage_interviews', label: 'Manage Interview Questions & Bank' },
      { key: 'take_interviews', label: 'Take Mock Interviews' },
      { key: 'manage_interview_templates', label: 'Create & Manage Interview Templates' },
      { key: 'assign_interviews', label: 'Assign Interviews to Students' },
      { key: 'evaluate_interviews', label: 'Evaluate & Review Interview Attempts' },
      { key: 'attempt_interviews', label: 'Attempt Assigned Interviews' },
    ]
  },
  exams: {
    label: 'Exams (Offline / External Marks)',
    permissions: [
      { key: 'manage_exams', label: 'Record, Edit & Delete Exam Marks' },
      { key: 'view_exams', label: 'View Exam Records' },
    ]
  },
  reports: {
    label: 'Reports & Analytics',
    permissions: [
      { key: 'view_reports', label: 'View Reports (Quiz, Attendance, Student)' },
      { key: 'view_analytics', label: 'View Analytics Dashboard' },
      { key: 'view_tenant_analytics', label: 'View Tenant Analytics' },
    ]
  },
  admin: {
    label: 'Administration',
    permissions: [
      { key: 'manage_tenant', label: 'Manage Tenant Settings' },
      { key: 'manage_tenant_settings', label: 'Manage Organization Settings' },
      { key: 'manage_tenants', label: 'Manage All Tenants (Super Admin)' },
      { key: 'manage_all_users', label: 'Manage All Users (Super Admin)' },
      { key: 'manage_system_settings', label: 'System Settings (Super Admin)' },
    ]
  },
  fees: {
    label: 'Fee Management',
    permissions: [
      { key: 'view_fees', label: 'View Fees, Dues & Receipts' },
      { key: 'manage_billing', label: 'Record Payments, Set Fees & Send Reminders' },
      { key: 'manage_referrals', label: 'Refer & Earn: reward rules, referrals and paying out withdrawals' },
    ]
  },
  leads: {
    label: 'Lead Management',
    permissions: [
      { key: 'manage_leads', label: 'Full Lead Management (Admin)' },
      { key: 'view_leads', label: 'View Leads' },
      { key: 'create_leads', label: 'Create Leads' },
      { key: 'edit_leads', label: 'Edit Leads' },
      { key: 'delete_leads', label: 'Delete Leads' },
      { key: 'assign_leads', label: 'Assign Leads to Users' },
      { key: 'export_leads', label: 'Export / Import Leads' },
      { key: 'view_lead_analytics', label: 'View Lead Analytics & Reports' },
      // Leads Analysis (2026-12-24): System Admins have these; only a super admin gives them to other roles.
      { key: 'view_leads_analysis', label: 'Leads Analysis: see every campaign\'s full report (leads, connected, lost reasons, lead quality)' },
      { key: 'export_leads_analysis', label: 'Leads Analysis: download the report (Excel / PDF)' },
      { key: 'view_leads_analysis_spend', label: 'Leads Analysis: see ad spend and cost per lead / per admission' },
      { key: 'view_counsellor_report', label: 'Counsellor Report: every counsellor\'s new and old leads, connected, notes, lost reasons and all probables (with Excel)' },
      { key: 'manage_lead_stages', label: 'Manage Lead Stages & Form Config' },
      { key: 'convert_leads', label: 'Convert Leads to Students' },
      { key: 'archive_leads', label: 'Archive Leads, Restore, and Delete Leads Archived 3+ Years' },
      // Teams belong to one institute (each institute sets up its own), so an institute admin gives this.
      { key: 'manage_sales_teams', label: "Sales Teams: set up teams and managers, and see every team's daily reports" },
      { key: 'manage_lead_alerts', label: 'Lead Alerts: switch alerts on/off (app, push, email, WhatsApp), escalation times, quiet hours, delivery log' },
      { key: 'manage_demo_slots', label: 'Book a Demo: set up demo slots, see bookings and mark attendance' },
      { key: 'view_website_analytics', label: 'Website analytics: website dashboard (visitors, sources, funnel, live now) and most popular clicks' },
      { key: 'view_website_performance', label: 'Website performance: page speed (Core Web Vitals), JavaScript errors, and their alerts' },
    ]
  },
  college_data: {
    label: 'College Data',
    permissions: [
      { key: 'view_college_data', label: 'College Data: see colleges, student contacts, contact history and reports' },
      { key: 'manage_college_data', label: 'College Data: add colleges, import contacts (Excel, paste, JSON, API keys), edit, undo uploads, log contact, convert to lead' },
      { key: 'send_college_messages', label: 'College Data: send WhatsApp to college contacts (schedule, continue, pause, cancel)' },
      { key: 'export_college_data', label: 'College Data: download contacts as CSV (every download is recorded)' },
    ]
  },
  // What the public website shows, given to roles on its own (2026-12-01; was inside Lead Management).
  website: {
    label: 'Website',
    permissions: [
      { key: 'manage_website_batches', label: 'Website Batches: set the next batch date and seats left shown on your website' },
      { key: 'manage_website_content', label: 'Website Content: placement numbers, hiring companies and placed students shown on your website' },
      { key: 'view_job_applications', label: 'Website Requests: Join Our Team — job applications from the website (for HR)' },
      { key: 'view_hiring_requests', label: 'Website Requests: Hire From Us — companies asking to hire from you (for the placement team)' },
      { key: 'view_internship_requests', label: 'Website Requests: Internship — internship applications from the website' },
      { key: 'view_campus2career_requests', label: 'Website Requests: Campus2Career — callback requests from Campus2Career course pages' },
      { key: 'view_project_requests', label: 'Website Requests: Academic Projects — project guidance enquiries from the website' },
    ]
  },
  marketing: {
    label: 'Marketing Intelligence',
    permissions: [
      { key: 'manage_marketing', label: 'Marketing Intelligence Dashboard' },
      { key: 'manage_event_apis', label: 'Event APIs: registration forms for the website, and their data' },
    ]
  },
  codingSnippets: {
    label: 'Coding Snippet Assessments',
    permissions: [
      { key: 'manage_snippets', label: 'Create & Manage Snippet Assessments' },
      { key: 'grade_snippets', label: 'Grade Snippet Submissions' },
      { key: 'view_snippets', label: 'View & Submit Snippet Assessments' },
    ]
  },
  thinkingLab: {
    label: 'Logical Thinking Lab',
    permissions: [
      { key: 'manage_thinking_lab', label: 'Manage Thinking Lab Question Bank' },
      { key: 'add_thinking_bank_questions', label: 'Thinking Lab Questions: add and edit questions as drafts (an approver publishes them)' },
      { key: 'use_thinking_lab', label: 'Attempt Thinking Lab Drills' },
    ]
  },
  speakingPractice: {
    label: 'Speaking Practice',
    permissions: [
      { key: 'manage_speaking', label: 'Manage Speaking Practice Prompts' },
      { key: 'use_speaking', label: 'Attempt Speaking Practice' },
    ]
  },
  communicationLab: {
    label: 'AI Communication Lab',
    permissions: [
      { key: 'manage_communication_lab', label: 'Manage Communication Challenges & Monitor Students' },
      { key: 'add_communication_questions', label: 'Communication Lab: add and edit challenges as drafts (a manager approves them)' },
      { key: 'view_communication_progress', label: 'View Communication Coach Progress (who practised, steadiness, readiness)' },
      { key: 'use_communication_lab', label: 'Practise Communication Challenges' },
    ]
  },
  resourceLibrary: {
    label: 'Resource Library',
    permissions: [
      { key: 'manage_resources', label: 'Manage Resource / Project Library' },
      { key: 'view_resources', label: 'View & Download Resources' },
    ]
  },
  careerPilot: {
    label: 'CareerPilot (AI Career Suite)',
    permissions: [
      { key: 'manage_career_pilot', label: 'Manage CareerPilot & Review Profiles' },
      { key: 'use_ai_mentor', label: 'Use AI Mentor' },
      { key: 'use_job_tracker', label: 'Use Job Tracker' },
      { key: 'use_project_builder', label: 'Use Project Builder' },
      { key: 'use_career_profile', label: 'Use Career Profile Builder' },
    ]
  },
  certificates: {
    label: 'Certificates',
    permissions: [
      { key: 'manage_certificates', label: 'Issue & Manage Certificates' },
      { key: 'view_certificates', label: 'View Own Certificates' },
    ]
  },
  placement: {
    label: 'Placement & Alumni',
    permissions: [
      { key: 'manage_placement', label: 'Manage Placement Drives & Partners' },
      { key: 'manage_placement_status', label: 'Update Student Placement Status' },
      { key: 'view_placement', label: 'View Placement Drives & Apply' },
      // Students' details (phone, email, marks, resume) go out to a Google Sheet: placement staff have it
      // through manage_placement; a super admin can give it to any role (owner decision 2026-12-09).
      { key: 'manage_sheet_sync', label: 'Google Sheets Sync — send student details to Google Sheets' },
    ]
  },
  aiSpend: {
    label: 'AI Spend',
    permissions: [
      { key: 'view_ai_spend', label: 'View AI Spend Dashboard' },
    ]
  },
  techBattles: {
    label: 'Tech Battles (Public Competitions)',
    permissions: [
      { key: 'manage_battles', label: 'Create, Edit, Delete & Broadcast Battles' },
      { key: 'view_battles', label: 'View Battles, Registrations & Leaderboards' },
      { key: 'review_battle_registrations', label: 'Approve / Reject Registrations' },
      { key: 'export_battle_data', label: 'Export Registration Data (contains public PII)' },
    ]
  },
  /**
   * Separate from techBattles because they are different products with different risk.
   * A battle is an online exam; a hackathon takes MONEY from the public and holds the
   * phone number and email of every member of every team. Exporting that is its own
   * permission for the same reason it is on battles.
   */
  hackathons: {
    label: 'Hackathons (Public Registrations)',
    permissions: [
      { key: 'manage_hackathons', label: 'Create, Edit & Close Hackathons (sets the fee)' },
      { key: 'view_hackathons', label: 'View Hackathons & Registrations' },
      { key: 'export_hackathon_data', label: 'Export Registration Data (contains public PII)' },
    ]
  },
  careerPassport: {
    label: 'CareerPilot',
    permissions: [
      { key: 'manage_passport', label: 'Manage ALL of CareerPilot (every feature below, and anything added later)' },
      // One feature each, so a role can run the member list without touching the assessment bank. manage_passport still
      // opens all of them. The platform administrator decides which features an institute has at all.
      { key: 'manage_passport_members', label: 'CareerPilot: edit members (create, edit, deactivate), activity and analytics' },
      { key: 'manage_passport_setup', label: 'CareerPilot: setup, coins, rewards and news' },
      { key: 'manage_passport_pathways', label: 'CareerPilot: pathways, pathway rules and missions' },
      { key: 'manage_passport_career_map', label: 'CareerPilot: career roles, skill graph, role blueprints, stage curriculum' },
      { key: 'manage_passport_assessment', label: 'CareerPilot: assessment shape, coverage, question drafting and bank' },
      { key: 'manage_passport_content', label: 'CareerPilot: learning content, mega curriculum, concepts, company questions' },
      // Separate from manage_passport on purpose: changing a category's weight rewrites how
      // EVERY member's career score is computed, and deleting one can strand content. That
      // is a different level of trust from writing a question, so it can be withheld from
      // someone who is otherwise allowed to edit the bank.
      { key: 'manage_passport_categories', label: 'Edit CareerPilot Scoring Categories (changes how every score is computed)' },
      { key: 'view_passport_members', label: 'View CareerPilot Members' },
      // Its own permission because it hands out member phone numbers and emails in BULK
      // for outreach — a different risk from looking one person up on a support call.
      // A marketing or telecalling person needs this and nothing else.
      { key: 'view_passport_funnel', label: 'View CareerPilot Drop-off Funnel (bulk member contacts)' },
      { key: 'convert_passport_member', label: 'Grant Membership Without Payment' },
      // Writing a routing rule only affects who joins next; APPLYING it moves members who
      // are already part-way through a plan onto a different one, rewriting work they can
      // see. Same reasoning as scoring categories above — editing content and rewriting
      // what existing members are doing are different levels of trust.
      { key: 'reroute_passport_members', label: 'Re-route Existing CareerPilot Members Between Pathways' },
      { key: 'use_passport', label: 'Use CareerPilot (Member Surfaces)' },
    ]
  },
  /*
   * Each of these acts on something every institute shares, so only a super admin can put them on
   * a role (SUPER_ADMIN_GRANTED below). They used to be either buried in the CareerPilot list or not
   * grantable at all (the role NAME was checked), which is why a super admin could not find them.
   */
  sharedPlatform: {
    label: 'Shared Across Every Institute (only a super admin can give these)',
    permissions: [
      { key: 'manage_job_openings', label: 'Company Job Openings: post jobs that every CareerPilot member sees' },
      { key: 'manage_thinking_bank', label: 'Thinking Lab Questions: approve, publish and delete in the shared question bank' },
      { key: 'manage_demo_accounts', label: 'Demo Accounts: demo plans, and give, reset or end a demo on a member' },
      { key: 'manage_careerpilot_limits', label: 'CareerPilot Limits: mock interview and Thinking Lab limits for every institute' },
      { key: 'manage_skill_catalogue', label: 'Skill Catalogue: add, edit and delete shared skills, and the skills set for each stage' },
      { key: 'view_member_activity', label: "Member Activity Trail: see everything a member did, on their profile" },
      { key: 'manage_lms_demo', label: 'LMS Demo: demo courses, length, AI limit, and give, extend or end a student demo' },
      { key: 'manage_question_books', label: 'Question Books: manage books, and choose which books LMS students and CareerPilot members get' },
    ]
  },
  /*
   * Features below used to borrow another feature's permission (Problem Bank opened with
   * "Create Courses", WhatsApp Templates with "Organization Settings", ...), so a role could
   * not be given one of them alone. Each now has its own key. Routes accept the new key OR
   * the borrowed ones, so no existing role loses access.
   */
  placementProgram: {
    label: 'Placement Program',
    permissions: [
      { key: 'manage_placement_program', label: 'Run the Placement Program (candidates, interviews, agreements, cheques)' },
      { key: 'manage_placement_partners', label: 'Manage Placement Partners (hiring-company outreach)' },
    ]
  },
  placementDesk: {
    label: 'Placement Desk',
    permissions: [
      { key: 'manage_placement_desk', label: 'Placement Desk — enter companies, drives, candidates and outcomes' },
      { key: 'view_placement_desk', label: 'Placement Desk — view drives and reports (read only)' },
    ]
  },
  talentPool: {
    label: 'Talent Pool',
    permissions: [
      { key: 'manage_talent_pool', label: 'Talent Pool — placement offices, share candidates, change statuses' },
      { key: 'view_talent_pool', label: 'Talent Pool — see offices and the status tracker (read only)' },
    ]
  },
  interviewHub: {
    label: 'Interview Hub',
    permissions: [
      { key: 'manage_interview_hub', label: 'Manage Interview Experiences & Question Books' },
    ]
  },
  whatsapp: {
    label: 'WhatsApp',
    permissions: [
      { key: 'manage_whatsapp_templates', label: 'Create WhatsApp Templates & Send Broadcasts' },
      // Reading a thread also needs access to the placement/lead records it is opened from.
      { key: 'chat_whatsapp', label: 'Read & Reply to WhatsApp Conversations' },
    ]
  },
  practice: {
    label: 'Practice & Coding',
    permissions: [
      { key: 'manage_practice_pass', label: 'Manage Practice Pass (daily tasks & thresholds)' },
      { key: 'manage_problem_bank', label: 'Manage Problem Bank & Problem Sets' },
      { key: 'manage_visualizer', label: 'Manage Code Visualizer Library & Access' },
      { key: 'manage_project_studio', label: 'Manage Project Studio (guided projects, reviews & progress)' },
    ]
  },
  learningPlans: {
    label: 'Learning Plans',
    permissions: [
      { key: 'manage_learning_plans', label: 'Content Library, Curriculum Builder, Enrollments & Batch Offerings' },
      { key: 'view_student_skill_profile', label: "See a student's skill profile and adaptive plan (their weak skills) — sensitive" },
    ]
  },
  liveClasses: {
    label: 'Live Classes',
    permissions: [
      { key: 'manage_live_classes', label: 'Schedule & Host Live Classes, Recording Diagnostics' },
    ]
  },
  skillAssessment: {
    label: 'Skill Assessment',
    permissions: [
      { key: 'manage_skill_assessment', label: 'Manage Skill Assessment, Schedules & Candidates' },
    ]
  },
  employees: {
    label: 'Employees',
    permissions: [
      { key: 'view_employees', label: 'View the employee directory and profiles' },
      { key: 'manage_employees', label: 'Add and edit employees, record hikes, create logins, set up employee lists' },
      { key: 'view_employee_sensitive', label: 'See salary, PAN, Aadhaar and bank details' },
      { key: 'review_employee_activity', label: 'See all employees daily activity and sign it off' },
      { key: 'manage_hr_letters', label: 'Prepare and send offer letters (and set up letter templates)' },
      { key: 'approve_hr_letters', label: 'Approve offer letters before they are sent' },
      { key: 'manage_incentives', label: 'Sales incentives: set up programs, plans, teams and who takes part' },
      { key: 'approve_incentives', label: 'Sales incentives: approve or reject admissions, move or split credit, add admissions by hand' },
    ]
  },
  expenses: {
    label: 'Company Expenses',
    permissions: [
      { key: 'view_expenses', label: 'View the company expense ledger, reports and employee claims' },
      { key: 'approve_expenses', label: 'Approve or reject company expenses and employee claims' },
      { key: 'manage_expenses', label: 'Record company expenses, recurring items and salaries, mark paid, set categories and rules, export' },
    ]
  },
  employee_portal: {
    label: 'Employee Portal',
    permissions: [
      { key: 'use_employee_portal', label: 'Use the employee portal (own profile, daily activity, expenses)' },
    ]
  },
  mcp: {
    label: 'ChatGPT / MCP Access',
    permissions: [
      { key: 'mcp_connect', label: 'Connect an AI assistant to CodeBegun LMS' },
      { key: 'mcp_students_read', label: 'Read permitted student records through MCP' },
      { key: 'mcp_batches_read', label: 'Read permitted batches through MCP' },
      { key: 'mcp_attendance_write', label: 'Create and update permitted attendance through MCP' },
      { key: 'mcp_attendance_read', label: 'Read permitted attendance through MCP' },
      { key: 'mcp_assessments_read', label: 'Read permitted exams and assessments through MCP' },
      { key: 'mcp_leads_read', label: 'Read permitted CRM leads through MCP' },
      { key: 'mcp_calls_read', label: 'Read permitted Outpero call summaries through MCP' },
      { key: 'mcp_counselor_recordings_read', label: 'Access permitted human counselor Callyzer calls and recordings through MCP' },
      { key: 'mcp_recordings_read', label: 'Access permitted call recordings and transcripts through MCP' },
      { key: 'mcp_finance_read', label: 'Read permitted financial information through MCP' },
      { key: 'mcp_placements_read', label: 'Read permitted placement records through MCP' },
      { key: 'mcp_reports_read', label: 'Read permitted aggregated reports through MCP' },
      { key: 'mcp_export', label: 'Export permitted data through MCP' },
      { key: 'mcp_write', label: 'Allow approved MCP write operations (additional checks required)' },
    ],
  },
  operations: {
    label: 'Operations & Monitoring',
    permissions: [
      { key: 'view_admin_dashboard', label: 'Admin Dashboard — institute-wide numbers (revenue, leads, placements)' },
      { key: 'manage_leave_requests', label: 'Approve / Reject Student Leave Requests' },
      { key: 'manage_concerns', label: 'View & Respond to Student Concerns' },
      { key: 'view_activity_logs', label: 'View API Logs & Student Activity' },
    ]
  },
  /**
   * Help & Support (CareerPilot). Deliberately NOT in FEATURE_PERMISSIONS: no role gets these by
   * default, because an agent reads members' tickets and, in the support HQ tenant, every
   * college's. A college admin sees their own college's tickets without either (services/supportAccess.ts).
   */
  support: {
    label: 'Help & Support',
    permissions: [
      { key: 'support_agent', label: 'Support agent — work tickets: reply, internal notes, assign, change status' },
      { key: 'support_manager', label: 'Support manager — everything an agent does, plus FAQs, SLA settings and analytics' },
    ]
  },
};

/** Every key added for a feature that used to borrow another's — admins get them all by default. */
export const FEATURE_PERMISSIONS = [
  'manage_placement_program', 'manage_placement_partners', 'manage_interview_hub', 'manage_whatsapp_templates',
  'manage_practice_pass', 'manage_problem_bank', 'manage_visualizer', 'manage_project_studio', 'manage_learning_plans',
  'manage_live_classes', 'manage_skill_assessment', 'manage_leave_requests', 'manage_concerns', 'view_activity_logs',
  'chat_whatsapp', 'manage_event_apis', 'view_admin_dashboard', 'manage_placement_desk', 'view_placement_desk',
  'manage_talent_pool', 'view_talent_pool', 'manage_sheet_sync',
  'view_employees', 'manage_employees', 'view_employee_sensitive', 'review_employee_activity', 'manage_hr_letters', 'approve_hr_letters', 'manage_incentives', 'approve_incentives',
  'view_expenses', 'approve_expenses', 'manage_expenses', 'use_employee_portal',
  'view_college_data', 'manage_college_data', 'send_college_messages', 'export_college_data',
  'view_student_skill_profile',
];

// Flatten all permission keys
/**
 * Permissions only a super admin can put on a role. They act beyond one institute, so an
 * institute admin who manages roles must not be able to hand them out — or take them away.
 */
export const SUPER_ADMIN_GRANTED = [
  'manage_job_openings', 'manage_thinking_bank', 'manage_demo_accounts', 'manage_skill_catalogue', 'view_member_activity',
  'manage_careerpilot_limits', 'manage_lms_demo', 'manage_question_books',
  // Students' personal details leave the platform: only a super admin decides which roles may (2026-12-09).
  'manage_sheet_sync',
  // Campaign results and ad money: a super admin decides which roles see them (2026-12-24).
  'view_leads_analysis', 'export_leads_analysis', 'view_leads_analysis_spend',
  // Every counsellor's work and notes (2026-12-31): a super admin decides which roles see it.
  'view_counsellor_report',
];

/**
 * The platform administrator's own keys. They are never on a role: holding "Manage All Tenants"
 * is being a super admin, so that is done by making the person one. Before this an institute
 * admin could tick them (they were not in SUPER_ADMIN_GRANTED) and the tenant list, tenant
 * edits and plan limits would open for that role. They are hidden from the Roles screen and
 * dropped from every non-super-admin's permissions, including roles saved earlier.
 */
export const PLATFORM_ONLY = ['manage_tenants', 'manage_all_users', 'manage_system_settings'];

export const ALL_PERMISSIONS = Object.values(PERMISSION_GROUPS)
  .flatMap(group => group.permissions.map(p => p.key));

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  SUPER_ADMIN: ALL_PERMISSIONS, // Super admin gets everything
  TENANT_ADMIN: [
    // Users & Roles
    'manage_tenant_users', 'manage_roles', 'manage_instructors', 'view_enrolled_students', 'change_student_status',
    // Courses & Content
    'create_courses', 'edit_courses', 'delete_courses', 'view_courses',
    'manage_own_courses', 'create_lessons', 'manage_enrollments', 'enroll_courses',
    'view_public_courses', 'access_resources',
    // Batches
    'manage_tenant_courses',
    // Attendance
    'mark_attendance', 'view_attendance',
    // Quizzes
    'create_quiz', 'edit_quiz', 'delete_quiz', 'view_quiz',
    'use_topic_library',
    // Questions
    'create_question', 'edit_question', 'delete_question',
    // Assignments
    'manage_assignments', 'grade_assignments', 'grade_submissions', 'view_grades',
    // Interviews
    'manage_interviews', 'take_interviews',
    'manage_interview_templates', 'assign_interviews', 'evaluate_interviews', 'attempt_interviews',
    // Reports
    'view_reports', 'view_analytics', 'view_tenant_analytics',
    // Admin
    'manage_tenant', 'manage_tenant_settings',
    // Fees / billing
    'manage_billing',
    // Leads (full access)
    'manage_leads', 'view_leads', 'create_leads', 'edit_leads', 'delete_leads',
    'assign_leads', 'export_leads', 'view_lead_analytics', 'view_leads_analysis', 'export_leads_analysis', 'view_leads_analysis_spend', 'view_counsellor_report', 'manage_lead_stages', 'convert_leads', 'archive_leads', 'manage_sales_teams', 'manage_lead_alerts', 'manage_demo_slots', 'view_website_analytics', 'view_website_performance', 'manage_website_batches', 'manage_website_content', 'view_job_applications', 'view_hiring_requests', 'view_internship_requests', 'view_campus2career_requests', 'view_project_requests',
    // Marketing
    'manage_marketing',
    // Coding Snippets
    'manage_snippets', 'grade_snippets', 'view_snippets',
    // Thinking Lab
    'manage_thinking_lab', 'use_thinking_lab', 'add_thinking_bank_questions',
    // Speaking Practice
    'manage_speaking', 'use_speaking',
    // AI Communication Lab
    'manage_communication_lab', 'view_communication_progress', 'use_communication_lab', 'add_communication_questions',
    // Resource Library
    'manage_resources', 'view_resources',
    // CareerPilot
    'manage_career_pilot', 'use_ai_mentor', 'use_job_tracker', 'use_project_builder', 'use_career_profile',
    // Certificates
    'manage_certificates', 'view_certificates',
    // Placement & Alumni
    'manage_placement', 'manage_placement_status', 'view_placement',
    // AI Spend
    'view_ai_spend',
    // CareerPilot — full control, including granting membership without payment
    'manage_passport', 'manage_passport_members', 'manage_passport_setup', 'manage_passport_pathways', 'manage_passport_career_map', 'manage_passport_assessment', 'manage_passport_content', 'manage_passport_categories', 'view_passport_members', 'view_passport_funnel', 'convert_passport_member', 'reroute_passport_members', 'use_passport',
    // Tech Battles — full control, including exporting public registrant PII
    'manage_battles', 'view_battles', 'review_battle_registrations',
    // Hackathons — run the event, but exporting registrant PII stays with admins
    'manage_hackathons', 'view_hackathons', 'export_battle_data',
    // Hackathons — full control, including setting the fee and exporting registrant PII
    'manage_hackathons', 'view_hackathons', 'export_hackathon_data',
    // Exams — record and correct offline/external marks
    'manage_exams', 'view_exams',
    // Fees — view as well as record
    'view_fees',
    // LMS Refer & Earn
    'manage_referrals',
    // Features that now have a permission of their own
    ...FEATURE_PERMISSIONS,
  ],
  INSTRUCTOR: [
    // Courses
    'create_courses', 'edit_courses', 'manage_own_courses', 'view_courses',
    'create_lessons', 'manage_enrollments', 'enroll_courses',
    'view_enrolled_students', 'access_resources',
    // Attendance
    'mark_attendance', 'view_attendance',
    // Quizzes
    'create_quiz', 'edit_quiz', 'delete_quiz', 'view_quiz',
    'use_topic_library',
    // Questions
    'create_question', 'edit_question', 'delete_question',
    // Assignments
    'manage_assignments', 'grade_assignments', 'grade_submissions', 'view_grades',
    // Interviews
    'manage_interviews', 'take_interviews',
    'manage_interview_templates', 'assign_interviews', 'evaluate_interviews',
    // Reports
    'view_reports',
    // Coding Snippets
    'manage_snippets', 'grade_snippets', 'view_snippets',
    // Thinking Lab
    'manage_thinking_lab', 'use_thinking_lab', 'add_thinking_bank_questions',
    // Speaking Practice
    'manage_speaking', 'use_speaking',
    // AI Communication Lab
    'manage_communication_lab', 'view_communication_progress', 'use_communication_lab', 'add_communication_questions',
    // Resource Library
    'manage_resources', 'view_resources',
    // Certificates
    'view_certificates',
    // Placement & Alumni
    'view_placement',
    // Tech Battles — run competitions, but exporting registrant PII stays with admins
    'manage_battles', 'view_battles', 'review_battle_registrations',
    // Exams — instructors conduct them, so they enter and correct the marks
    'manage_exams', 'view_exams',
    // The same features instructors already reached through "Create Courses"
    'manage_interview_hub', 'manage_practice_pass', 'manage_problem_bank', 'manage_visualizer', 'manage_project_studio',
    'manage_learning_plans', 'manage_live_classes', 'manage_skill_assessment', 'manage_leave_requests',
    'manage_concerns', 'view_activity_logs',
  ],
  ATTENDANCE_ADMIN: [
    'mark_attendance', 'view_attendance', 'view_reports',
  ],
  STAFF: [
    // Attendance
    'mark_attendance', 'view_attendance', 'view_reports',
    // Users (limited)
    'manage_tenant_users', 'view_enrolled_students',
    // Courses (limited)
    'create_courses', 'view_courses',
    // Leads — Manager level: view all team leads, assign, analytics
    'view_leads', 'create_leads', 'edit_leads', 'assign_leads',
    'view_lead_analytics', 'export_leads', 'convert_leads',
    // CareerPilot — read-only. Config, pathways, missions, the assessment bank
    // and free membership grants stay with TENANT_ADMIN.
    'view_passport_members',
    // Tech Battles — process registrations only. Creating, deleting, broadcasting to
    // the public and exporting PII all stay above STAFF.
    'view_battles', 'review_battle_registrations',
    // Exams — read-only. A mark decides whether a student passed, so entering and
    // correcting one stays with instructors and admins.
    'view_exams',
  ],
  STUDENT: [
    'enroll_courses', 'view_courses', 'view_public_courses', 'access_resources',
    'submit_assignments', 'view_grades', 'view_attendance', 'view_quiz',
    'take_interviews', 'attempt_interviews',
    // Coding Snippets
    'view_snippets',
    // Thinking Lab
    'use_thinking_lab',
    // Speaking Practice
    'use_speaking',
    // AI Communication Lab
    'use_communication_lab',
    // Resource Library
    'view_resources',
    // CareerPilot
    'use_ai_mentor', 'use_job_tracker', 'use_project_builder', 'use_career_profile',
    // Certificates
    'view_certificates',
    // Placement & Alumni
    'view_placement',
    // CareerPilot — member surfaces (entitlements still gate paid features)
    'use_passport',
  ],
  GUEST: ['view_public_courses'],
  // A placement office login. It holds no permission at all: authMiddleware lets it reach only the
  // Talent Portal (see middleware/placementPartnerScope.ts), whatever any route's own guard says.
  PLACEMENT_PARTNER: [],
};

/**
 * The permissions a signed-in user actually holds — the one answer roleGuard enforces.
 *
 * A custom role REPLACES the base role's permissions — it is the authoritative
 * list for that user. This used to merge base + custom, which meant a custom role
 * could only ever ADD access: ticking "1 / 4" in Roles & Permissions still left
 * the user with everything their base role had. It also disagreed with
 * getMyPermissions(), which already replaced — so the UI showed one set of
 * permissions while the API enforced a larger one.
 *
 * Exported so a handler serving two audiences (an author and a student) decides by the same rule.
 */
export const permissionsOf = async (user: { role: string; customRoleId?: any; tenantId?: any }): Promise<string[]> => {
  if (user.role === 'SUPER_ADMIN') return ALL_PERMISSIONS;
  return (await rolePermissions(user)).filter((p) => !PLATFORM_ONLY.includes(p));
};

const rolePermissions = async (user: { role: string; customRoleId?: any; tenantId?: any }): Promise<string[]> => {
  // A super admin can do everything, always — a custom role on their account never narrows that.
  if (user.role === 'SUPER_ADMIN') return ALL_PERMISSIONS;
  // A placement office never holds a permission — not from a custom role, not from a Roles-screen edit.
  if (user.role === 'PLACEMENT_PARTNER') return [];
  const base = ROLE_PERMISSIONS[user.role] || [];
  if (user.customRoleId) {
    try {
      const customRole = await Role.findById(user.customRoleId);
      return customRole ? customRole.permissions : base;
    } catch {
      return base;
    }
  }
  /*
   * A built-in role (TENANT_ADMIN, INSTRUCTOR, STAFF…) as edited on the Roles screen. Ticking a
   * permission on the institute's role of that name gives it to everyone with that base role, which
   * is what an admin expects from the screen. It only ADDS to the built-in defaults: the code relies
   * on those, and a role record saved with fewer boxes must not quietly take them away.
   */
  if (!user.tenantId) return base;
  try {
    const named: any = await Role.findOne({ tenantId: user.tenantId, name: user.role }).select('permissions').lean();
    return named?.permissions?.length ? Array.from(new Set([...base, ...named.permissions])) : base;
  } catch {
    return base;
  }
};

/**
 * For checks that used to compare role NAMES ("is this an admin or instructor?"). A user on a
 * custom role is decided by the permissions ticked on that role, so the Roles screen can grant
 * or withhold the feature; everyone else keeps the role-name rule they had.
 */
export const allowedByRoleOrPermission = async (
  user: { role: string; customRoleId?: any } | undefined, roles: string[], permissions: string[],
): Promise<boolean> => {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  if (user.customRoleId) return (await permissionsOf(user)).some((p) => permissions.includes(p));
  return roles.includes(user.role);
};

export const roleGuard = (requiredPermissions: string[]) => {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ 
        success: false, 
        message: 'User not authenticated' 
      });
    }

    const userPermissions = await permissionsOf(req.user);

    const hasPermission = requiredPermissions.some(perm => 
      userPermissions.includes(perm)
    );

    if (!hasPermission) {
      return res.status(403).json({ 
        success: false, 
        message: 'Access denied - insufficient permissions' 
      });
    }

    next();
  };
};
