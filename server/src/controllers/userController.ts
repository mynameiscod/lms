import { isPureMember, canUseCareerPilot } from '../services/accountProduct';
import { Response, Request } from 'express';
import { assertSeats, LimitError } from '../services/tenantLimits';
import mongoose from 'mongoose';
import { UserService } from '../services/userService';
import { AuthenticatedRequest } from '../types';
import { EmailService } from '../services/emailService';
import crypto from 'crypto';
import Batch from '../models/Batch';
import Enrollment from '../models/Enrollment';
import Course from '../models/Course';
import User from '../models/User';
import Role from '../models/Role';
import Employee from '../models/Employee';
import AssessmentSubmission from '../models/AssessmentSubmission';
import StudentProfile from '../models/StudentProfile';
import { computeProfileCompleteness } from '../utils/profileCompleteness';
import { collectStudentStats, EMPTY_STATS } from '../services/userExportService';
import { ROLE_PERMISSIONS, permissionsOf } from '../middleware/roleGuard';
import csvParser from 'csv-parser';
import * as XLSX from 'xlsx';
import { LMS_USERS_FILTER } from '../services/learnerAudience';
import * as lifecycle from '../services/studentLifecycleService';

const userService = new UserService();
const emailService = new EmailService();

// Helper function to check batch capacity
const checkBatchCapacity = async (batchId: string, tenantId: string): Promise<{ batch: any; isFull: boolean; enrolledCount: number; capacity: number }> => {
  const batch = await Batch.findById(batchId);
  if (!batch) {
    throw new Error('Batch not found');
  }
  const enrolledCount = await User.countDocuments({ batchId, tenantId, isActive: true, role: 'STUDENT' });
  const capacity = batch.capacity || 30;
  return { batch, isFull: enrolledCount >= capacity, enrolledCount, capacity };
};

// Helper function to auto-enroll student in batch's course
const autoEnrollInBatchCourse = async (userId: string, batchId: string, tenantId: string): Promise<void> => {
  try {
    console.log(`   📚 Auto-enrolling student in batch course...`);
    console.log(`      User ID: ${userId}, Batch ID: ${batchId}`);
    
    const batch = await Batch.findById(batchId);
    if (!batch) {
      console.log(`   ⚠️ Batch not found: ${batchId}`);
      return;
    }
    
    console.log(`      Batch found: ${batch.name}`);
    console.log(`      Batch courseId: ${batch.courseId}`);
    
    if (!batch.courseId) {
      console.log(`   ⚠️ Batch has no associated course`);
      return;
    }
    
    // Check if already enrolled
    const existing = await Enrollment.findOne({ userId, courseId: batch.courseId, tenantId });
    if (existing) {
      console.log(`   ℹ️ Student already enrolled in course`);
      return;
    }
    
    // Create enrollment
    const enrollment = new Enrollment({ 
      userId, 
      courseId: batch.courseId, 
      tenantId,
      status: 'enrolled',
      progress: 0,
      enrolledAt: new Date()
    });
    await enrollment.save();
    
    // Increment course enrollment count
    await Course.findByIdAndUpdate(batch.courseId, { $inc: { enrollmentCount: 1 } });
    
    console.log(`   ✅ Auto-enrolled in batch course (Course ID: ${batch.courseId})`);
  } catch (error: any) {
    console.error(`   ❌ Failed to auto-enroll in batch course:`, error.message);
  }
};

/*
 * Account-level guards (security fix 2026-10-09).
 * - A user record is only reachable inside the caller's OWN institute (the token's, never a header),
 *   except for a super admin.
 * - Only a super admin may create or promote a SUPER_ADMIN, or touch one.
 * - A password hash never leaves the server.
 */
const ROLES = ['SUPER_ADMIN', 'TENANT_ADMIN', 'INSTRUCTOR', 'STAFF', 'STUDENT', 'GUEST', 'ATTENDANCE_ADMIN', 'PLACEMENT_OFFICER'];
const isSuper = (req: AuthenticatedRequest) => (req.user as any)?.role === 'SUPER_ADMIN';
const callerTenant = (req: AuthenticatedRequest) => String((req.user as any)?.tenantId || '');

/** May the caller give this role? Unknown roles never; SUPER_ADMIN only by a super admin. */
const roleAllowed = (req: AuthenticatedRequest, role: string) => ROLES.includes(role) && (role !== 'SUPER_ADMIN' || isSuper(req));

/** The target user, if the caller may act on them — otherwise null (answered as 404, so ids are not probeable). */
async function targetInOwnTenant(req: AuthenticatedRequest, userId: string) {
  if (!mongoose.isValidObjectId(userId)) return null;
  const u: any = await User.findById(userId).select('tenantId role').lean();
  if (!u) return null;
  if (isSuper(req)) return u;
  if (String(u.tenantId) !== callerTenant(req)) return null;
  if (u.role === 'SUPER_ADMIN') return null;
  return u;
}

/**
 * May the caller change this person's profile or photo? Their own, always. Someone else's only in the
 * same institute and with a user-management permission (until 2026-12-09 any staff member could, and a
 * changed phone number redirects WhatsApp login codes).
 */
export async function mayEditProfileOf(req: AuthenticatedRequest, userId: string): Promise<boolean> {
  const me: any = req.user;
  if (!me) return false;
  if (String(me.id) === String(userId)) return true;
  if (me.role === 'STUDENT' || me.role === 'GUEST') return false;
  if (!(await targetInOwnTenant(req, userId))) return false;
  if (me.role === 'SUPER_ADMIN' || (me.role === 'TENANT_ADMIN' && !me.customRoleId)) return true;
  const perms = await permissionsOf({ role: me.role, customRoleId: me.customRoleId, tenantId: me.tenantId });
  return perms.includes('manage_tenant_users') || perms.includes('manage_tenant');
}

const stripSecrets = (u: any) => {
  if (!u) return u;
  const o = typeof u.toObject === 'function' ? u.toObject() : { ...u };
  delete o.password; delete o.resetToken; delete o.resetTokenExpires;
  return o;
};

export const createUser = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { email, firstName, lastName, password, role, customRoleId } = req.body;

    if (!email || !firstName || !lastName || !password) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields',
        error: 'Email, firstName, lastName, and password are required'
      });
    }
    if (!roleAllowed(req, role || 'STUDENT')) {
      return res.status(403).json({ success: false, message: 'You cannot create a user with that role.' });
    }
    // The institute's plan (max students / staff), set by the platform administrator.
    try { await assertSeats(isSuper(req) ? String(req.tenantId) : callerTenant(req), role || 'STUDENT'); }
    catch (e: any) { if (e instanceof LimitError) return res.status(403).json({ success: false, code: e.code, message: e.message }); throw e; }

    const user = await userService.createUser(
      email,
      firstName,
      lastName,
      password,
      role || 'STUDENT',
      // A super admin creates in the institute they have open; everyone else only in their own.
      isSuper(req) ? req.tenantId! : callerTenant(req),
      undefined,
      customRoleId || undefined
    );

    // Generate reset token for password setup
    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetTokenExpires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
    await userService.setResetToken(user._id.toString(), resetToken, resetTokenExpires);

    // Generate setup link and send welcome email
    const setupLink = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/setup-password?token=${resetToken}&email=${email}`;
    let emailSent = false;
    let emailError = null;
    try {
      await emailService.sendWelcomeEmail(email, firstName, setupLink);
      emailSent = true;
      console.log(`   ✅ Welcome email sent to ${email}`);
    } catch (err: any) {
      console.log(`   ❌ Email sending failed for ${email}: ${err.message}`);
      emailError = err.message;
    }

    res.status(201).json({
      success: true,
      message: emailSent
        ? 'User created successfully. Welcome email sent.'
        : 'User created but email could not be sent.',
      data: stripSecrets(user),
      emailSent,
      emailError,
      setupLink: !emailSent ? setupLink : undefined
    });
  } catch (error: any) {
    res.status(400).json({
      success: false,
      message: error.message,
      error: error.message
    });
  }
};

export const getUsers = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { search, role, scope } = req.query as { search?: string; role?: string; scope?: string };
    /* ?scope=lms — the admin Users screen lists LMS users only; CareerPilot-only members have their
       own screen. Other callers (pickers, reports) get everyone, as before. */
    const scopeFilter = scope === 'lms' ? LMS_USERS_FILTER : {};

    let users;
    if (search || role || scope === 'lms') {
      const filter: any = { tenantId: req.tenantId, ...scopeFilter };
      if (role) filter.role = role;
      if (search) {
        const re = { $regex: search, $options: 'i' };
        filter.$or = [{ name: re }, { email: re }];
      }
      users = scope === 'lms' && !search && !role
        ? await User.find(filter)   // the full records the Users screen renders, as the unscoped branch returns
        : await User.find(filter).select('_id firstName lastName email role batchId').lean();
    } else {
      users = await userService.getUsersByTenant(req.tenantId!);
    }

    // Attach profile completeness % per user (for the admin Users list)
    try {
      const ids = (users as any[]).map(u => u._id);
      const profiles = await StudentProfile.find({ tenantId: req.tenantId, userId: { $in: ids } }).lean();
      const byUser: Record<string, number> = {};
      for (const p of profiles) byUser[String((p as any).userId)] = computeProfileCompleteness(p);
      // Which logins belong to an employee, so the Users list can say so.
      const emps: any[] = await Employee.find({ tenantId: req.tenantId, userId: { $in: ids } }).select('userId employeeCode').lean();
      const empOf = new Map(emps.map(e => [String(e.userId), e.employeeCode]));
      users = (users as any[]).map(u => ({ ...(u.toObject ? u.toObject() : u), completeness: byUser[String(u._id)] ?? 0, employeeCode: empOf.get(String(u._id)) }));
      users = await lifecycle.withAccess(String(req.tenantId), users as any[]) as any;
    } catch { /* non-fatal — return users without completeness */ }

    res.json({ success: true, message: 'Users fetched successfully', data: users });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message || 'Failed to fetch users' });
  }
};

// Export the tenant's users as an .xlsx (respects the same role/search filters as the list)
/**
 * The Users export.
 *
 * ── WHAT CHANGED AND WHY ───────────────────────────────────────────────────────────────────
 *
 * It used to be seven columns: name, email, phone, role, batch, status, joined. That answers
 * "who is enrolled" and nothing else, so anyone asking "who is falling behind" had to open the
 * attendance page, the assignments page and the quiz page and reconcile three lists by hand.
 *
 * It now carries attendance, assignment and quiz figures per student, gathered by aggregation
 * rather than a loop -- see services/userExportService.ts for why that distinction matters on
 * this database.
 *
 * ── THE SPREADSHEET IS THE PRODUCT ─────────────────────────────────────────────────────────
 *
 * Three sheets, because they answer different questions:
 *
 *   Students   every student, one row, every figure. The sheet people will actually use.
 *   All Users  staff and admins too, with the original seven columns. Nobody wants attendance
 *              for an admin account, and blank columns next to their names would read as
 *              missing data rather than as not-applicable.
 *   Summary    the cohort at a glance, plus the counts the percentages came from.
 *
 * ── AND BLANK IS NOT ZERO ──────────────────────────────────────────────────────────────────
 *
 * A student never marked present or absent shows an empty attendance cell, not 0%. A student
 * with no graded work shows an empty average, not 0. Writing zero there would put "has done
 * nothing" and "nobody has marked their work" in the same column, and someone would act on it.
 */
export const exportUsers = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { search, role, status, batchId, scope } = req.query as {
      search?: string; role?: string; status?: string; batchId?: string; scope?: string;
    };

    /* The export honours the same filters the screen was showing. An admin who filtered to one
       batch and pressed Export expects that batch, not all 184 people. */
    const filter: any = { tenantId: req.tenantId, ...(scope === 'lms' ? LMS_USERS_FILTER : {}) };
    if (role) filter.role = role;
    if (batchId) filter.batchId = batchId;
    if (status === 'active') filter.isActive = { $ne: false };
    if (status === 'inactive') filter.isActive = false;
    if (search) {
      const re = { $regex: search, $options: 'i' };
      filter.$or = [{ firstName: re }, { lastName: re }, { name: re }, { email: re }, { phone: re }];
    }

    const users = await User.find(filter)
      .select('firstName lastName name email phone role batchId isActive createdAt lastLogin passport.graduationYear')
      .sort({ createdAt: -1 }).lean();

    const batches = await Batch.find({ tenantId: req.tenantId }).select('name').lean();
    const batchMap: Record<string, string> = {};
    batches.forEach((b: any) => { batchMap[String(b._id)] = b.name; });

    const fullName = (u: any) =>
      [u.firstName, u.lastName].filter(Boolean).join(' ') || u.name || '';
    const day = (d: any) => (d ? new Date(d).toISOString().split('T')[0] : '');

    /* Roles are stored UPPERCASE ('STUDENT'), per the User schema enum. Comparing against
       'student' silently yields an empty Students sheet rather than an error. */
    const students = users.filter((u: any) => String(u.role).toUpperCase() === 'STUDENT');
    const stats = await collectStudentStats(
      String(req.tenantId), students.map((u: any) => String(u._id)),
    );

    /* Graduation year: the student's profile (Education → Degree) first, since that is what they
       filled in about their degree; the CareerPilot sign-up's answer when the profile has none. */
    const gradProfiles = await StudentProfile.find({ tenantId: req.tenantId, userId: { $in: students.map((u: any) => u._id) } })
      .select('userId education.degree.graduationYear').lean();
    const gradYear: Record<string, number> = {};
    for (const p of gradProfiles as any[]) {
      const y = p?.education?.degree?.graduationYear;
      if (y) gradYear[String(p.userId)] = y;
    }
    const graduationYearOf = (u: any) => gradYear[String(u._id)] || u.passport?.graduationYear || '';

    const wb = XLSX.utils.book_new();
    const fit = (ws: any, headers: string[], rows: any[][]) => {
      ws['!cols'] = headers.map((h, i) => ({
        wch: Math.min(38, Math.max(h.length + 2, ...rows.map(r => String(r[i] ?? '').length + 2), 10)),
      }));
      /* Freeze the header row and the name column: this sheet is wide, and scrolling right
         without them means reading numbers with no idea whose they are. */
      ws['!freeze'] = { xSplit: 1, ySplit: 1 };
    };

    /* ── Sheet 1: Students ───────────────────────────────────────────────────────────── */
    const sHeaders = [
      'Name', 'Email', 'Phone', 'Batch', 'Graduation Year', 'Status', 'Joined On', 'Last Login', 'Profile %',
      'Attendance %', 'Present', 'Absent', 'Leave', 'Days Marked', 'First Marked', 'Last Marked',
      'Assignments Attempted', 'Submitted', 'Graded', 'Passed', 'Avg Score %', 'Last Submission',
      'Quiz Attempts', 'Quizzes Completed', 'Quizzes Passed', 'Quiz Avg %', 'Quiz Best %',
      'Last Quiz',
    ];
    const sRows = students.map((u: any) => {
      const st = stats.get(String(u._id)) || EMPTY_STATS;
      const at = st.attendance, asg = st.assignments, qz = st.quizzes;
      return [
        fullName(u), u.email || '', u.phone || '',
        u.batchId ? (batchMap[String(u.batchId)] || '') : '',
        graduationYearOf(u),
        u.isActive === false ? 'Inactive' : 'Active',
        day(u.createdAt), day(u.lastLogin),
        st.profileComplete ?? '',
        /* '' rather than 0 when nothing was ever marked -- see the note above. */
        at.rate ?? '', at.total ? at.present : '', at.total ? at.absent : '',
        at.total ? at.leave : '', at.total || '',
        day(at.firstMarked), day(at.lastMarked),
        asg.attempted || '', asg.submitted || '', asg.graded || '', asg.passed || '',
        asg.avgScore ?? '', day(asg.lastSubmittedAt),
        qz.attempts || '', qz.completed || '', qz.passed || '',
        qz.avgScore ?? '', qz.bestScore ?? '', day(qz.lastAttemptAt),
      ];
    });
    const wsStudents = XLSX.utils.aoa_to_sheet([sHeaders, ...sRows]);
    fit(wsStudents, sHeaders, sRows);
    XLSX.utils.book_append_sheet(wb, wsStudents, 'Students');

    /* ── Sheet 2: everyone ───────────────────────────────────────────────────────────── */
    const aHeaders = ['Name', 'Email', 'Phone', 'Role', 'Batch', 'Status', 'Joined On', 'Last Login'];
    const aRows = users.map((u: any) => ([
      fullName(u), u.email || '', u.phone || '', u.role || '',
      u.batchId ? (batchMap[String(u.batchId)] || '') : '',
      u.isActive === false ? 'Inactive' : 'Active',
      day(u.createdAt), day(u.lastLogin),
    ]));
    const wsAll = XLSX.utils.aoa_to_sheet([aHeaders, ...aRows]);
    fit(wsAll, aHeaders, aRows);
    XLSX.utils.book_append_sheet(wb, wsAll, 'All Users');

    /* ── Sheet 3: summary ────────────────────────────────────────────────────────────── */
    const byRole: Record<string, number> = {};
    users.forEach((u: any) => { byRole[u.role || 'unknown'] = (byRole[u.role || 'unknown'] || 0) + 1; });
    const active = users.filter((u: any) => u.isActive !== false).length;

    const withAttendance = students.filter((u: any) => (stats.get(String(u._id))?.attendance.total || 0) > 0);
    const withGraded = students.filter((u: any) => stats.get(String(u._id))?.assignments.avgScore != null);
    const mean = (xs: number[]) =>
      xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null;

    const filtersUsed = [
      role ? `role = ${role}` : null,
      status ? `status = ${status}` : null,
      batchId ? `batch = ${batchMap[String(batchId)] || batchId}` : null,
      search ? `search = "${search}"` : null,
    ].filter(Boolean);

    const summary: any[][] = [
      ['Users Export', ''],
      ['Generated', new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC'],
      /* Stated explicitly, because a filtered export that does not say so gets read as the
         whole cohort and the numbers quietly mean something else. */
      ['Filters applied', filtersUsed.length ? filtersUsed.join('; ') : 'none - all users'],
      ['', ''],
      ['Total in this file', users.length],
      ['Active', active],
      ['Inactive', users.length - active],
      ['', ''],
      ['By role', ''],
      ...Object.entries(byRole).map(([r, c]) => [r, c]),
      ['', ''],
      ['Students', students.length],
      ['  with any attendance marked', withAttendance.length],
      ['  with no attendance at all', students.length - withAttendance.length],
      ['  with at least one graded assignment', withGraded.length],
      ['', ''],
      ['Cohort averages', 'counted over students who HAVE the data'],
      ['  mean attendance %',
        mean(withAttendance.map((u: any) => stats.get(String(u._id))!.attendance.rate as number)) ?? 'n/a'],
      ['  mean assignment score %',
        mean(withGraded.map((u: any) => stats.get(String(u._id))!.assignments.avgScore as number)) ?? 'n/a'],
      ['', ''],
      ['Note', 'A blank cell means no record exists, which is not the same as zero.'],
      ['', 'Attendance % counts present / (present + absent). Approved leave is excluded.'],
      ['', 'Assignment average covers graded work only, so unmarked work does not count as 0.'],
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summary);
    wsSummary['!cols'] = [{ wch: 38 }, { wch: 52 }];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition',
      `attachment; filename=users_export_${new Date().toISOString().split('T')[0]}.xlsx`);
    res.end(buf);
  } catch (error: any) {
    res.status(500).json({ success: false, message: 'Failed to export users', error: error.message });
  }
};

export const getUserById = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userId } = req.params;
    // Your own record always; someone else's only for staff of the same institute (students never).
    const self = String((req.user as any)?.id) === String(userId);
    const callerRole = (req.user as any)?.role;
    if (!self && (callerRole === 'STUDENT' || callerRole === 'GUEST')) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    if (!self && !(await targetInOwnTenant(req, userId))) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    const user = await userService.getUserById(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // A CareerPilot participant is anyone linked to an assessment submission
    // (funnel candidate, or an existing student who joined via the assessment).
    // Drives the focused, career-only experience on the client (no batch LMS clutter).
    const isCareerPilot = !!(await AssessmentSubmission.exists({ candidateUserId: userId }));
    // Which product this session is. A pure member is CareerPilot whatever the token says; an account that is both
    // follows the door it came in by (the token), and falls back to the LMS.
    const tokenProduct = self ? (req.user as any)?.product : undefined;
    const product = isPureMember(user) ? 'careerpilot' : (tokenProduct === 'careerpilot' && canUseCareerPilot(user) ? 'careerpilot' : 'lms');
    const data = { ...stripSecrets(user), isCareerPilot, product };

    res.json({
      success: true,
      message: 'User fetched successfully',
      data
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to fetch user'
    });
  }
};

export const updateUserRole = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userId } = req.params;
    const { role, customRoleId } = req.body;

    if (!role) {
      return res.status(400).json({
        success: false,
        message: 'Role is required'
      });
    }
    if (!roleAllowed(req, role)) {
      return res.status(403).json({ success: false, message: 'You cannot give that role.' });
    }
    if (!(await targetInOwnTenant(req, userId))) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    // A campaign-limited person (services/leadAccess.ts) cannot change their own role: that would lift the limit.
    if ((req as any).leadCampaignLimited && String(userId) === String(req.user!.id)) {
      return res.status(403).json({ success: false, message: 'You cannot change your own role.' });
    }

    const updateData: any = { role };
    // Allow setting or clearing customRoleId
    updateData.customRoleId = customRoleId || null;

    const user = await User.findByIdAndUpdate(userId, updateData, { new: true });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({
      success: true,
      message: 'User role updated successfully',
      data: stripSecrets(user)
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to update user role'
    });
  }
};

export const deleteUser = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userId } = req.params;
    if (!(await targetInOwnTenant(req, userId))) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    const user = await userService.deleteUser(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({
      success: true,
      message: 'User deleted successfully',
      data: stripSecrets(user)
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to delete user'
    });
  }
};

export const deactivateUser = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userId } = req.params;
    if (!(await targetInOwnTenant(req, userId))) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    const user = await userService.deactivateUser(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({
      success: true,
      message: 'User deactivated successfully',
      data: stripSecrets(user)
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to deactivate user'
    });
  }
};

export const activateUser = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userId } = req.params;
    if (!(await targetInOwnTenant(req, userId))) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    const user = await userService.activateUser(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({
      success: true,
      message: 'User activated successfully',
      data: stripSecrets(user)
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to activate user'
    });
  }
};

// Onboarding Endpoints

export const inviteStudent = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { email, firstName, lastName, batchId, role, customRoleId, mobileNumber } = req.body;

    console.log('\n👤 [INVITE STUDENT] Received invitation request');
    console.log('   Email:', email);
    console.log('   Name:', firstName, lastName);
    console.log('   Batch ID:', batchId);

    if (!email || !firstName || !lastName) {
      console.log('   ❌ Validation failed: Missing required fields\n');
      return res.status(400).json({
        success: false,
        message: 'Missing required fields',
        error: 'Email, firstName, and lastName are required'
      });
    }

    // Check batch capacity before adding student
    if (batchId) {
      try {
        const { isFull, enrolledCount, capacity } = await checkBatchCapacity(batchId, req.tenantId!);
        if (isFull) {
          console.log(`   ❌ Batch is full (${enrolledCount}/${capacity})\n`);
          return res.status(400).json({
            success: false,
            message: `Batch is full. Current enrollment: ${enrolledCount}/${capacity}. Cannot add more students.`
          });
        }
        console.log(`   📊 Batch capacity: ${enrolledCount}/${capacity}`);
      } catch (err: any) {
        console.log(`   ❌ Batch capacity check failed: ${err.message}`);
        return res.status(400).json({
          success: false,
          message: err.message
        });
      }
    }

    // Check if user already exists
    const existingUser = await userService.getUserByEmail(email);
    let user;
    
    if (existingUser) {
      // Check if user is inactive (was deleted) - reactivate them
      if (!existingUser.isActive) {
        console.log('   🔄 Reactivating previously deleted user...');
        existingUser.isActive = true;
        existingUser.firstName = firstName;
        existingUser.lastName = lastName;
        if (batchId) {
          existingUser.batchId = batchId;
          existingUser.batchJoinedDate = new Date();
          // A deleted student coming back is a new admission: a fresh access window.
          (existingUser as any).lmsJoinedAt = new Date();
          (existingUser as any).accessUntil = undefined;
        }
        await existingUser.save();
        user = existingUser;
        console.log('   ✅ User reactivated:', user._id);
        
        // Auto-enroll in batch course if batch has a course
        if (batchId) {
          await autoEnrollInBatchCourse(user._id.toString(), batchId, req.tenantId!);
        }
      } else {
        // User exists and is active
        console.log('   ❌ User already exists and is active\n');
        return res.status(400).json({
          success: false,
          message: 'User already exists'
        });
      }
    } else {
      // Create new user with temporary password
      console.log('   Step 1: Creating user...');
      const tempPassword = crypto.randomBytes(8).toString('hex');
      user = await userService.createUser(
        email,
        firstName,
        lastName,
        tempPassword,
        role || 'STUDENT',
        req.tenantId!,
        batchId,
        customRoleId || undefined
      );
      console.log('   ✅ User created:', user._id);
      
      // Auto-enroll in batch course if batch has a course
      if (batchId) {
        await autoEnrollInBatchCourse(user._id.toString(), batchId, req.tenantId!);
      }
    }

    // Generate reset token for password setup
    console.log('   Step 2: Generating reset token...');
    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetTokenExpires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    await userService.setResetToken(user._id.toString(), resetToken, resetTokenExpires);
    console.log('   ✅ Reset token generated (expires: 24 hours)');

    // Generate setup link
    const setupLink = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/setup-password?token=${resetToken}&email=${email}`;
    console.log('   ✅ Setup link generated');

    // Send welcome email
    console.log('   Step 3: Attempting to send welcome email...');
    let emailSent = false;
    let emailError = null;
    try {
      await emailService.sendWelcomeEmail(email, firstName, setupLink, mobileNumber);
      emailSent = true;
      console.log('   ✅ Welcome email sent successfully');
    } catch (err: any) {
      console.log('   ❌ Warning: Email sending failed, but user was created');
      console.error('   Email Error:', err.message);
      emailError = err.message;
      
      // Parse common Gmail errors for user-friendly messages
      if (err.message.includes('Daily user sending limit exceeded')) {
        emailError = 'Gmail daily sending limit exceeded. Please try again tomorrow or use a different email service.';
      } else if (err.message.includes('Invalid login') || err.message.includes('authentication')) {
        emailError = 'Email authentication failed. Please check SMTP credentials.';
      } else if (err.message.includes('ECONNREFUSED') || err.message.includes('ETIMEDOUT')) {
        emailError = 'Unable to connect to email server. Please check network settings.';
      } else if (/ratelimit|rate limit|too many|4\.7\.1/i.test(err.message)) {
        emailError = 'Email provider rate limit reached — too many emails sent in a short window. The account is ready; share the setup link below, or resend the welcome email in a few minutes.';
      }
    }

    console.log('   🎉 Student invitation process complete\n');
    
    // Return response with email status
    const response: any = {
      success: true,
      message: emailSent 
        ? 'Student invited successfully. Welcome email sent.'
        : 'Student created but email could not be sent.',
      data: { 
        userId: user._id, 
        email: user.email,
        setupLink: !emailSent ? setupLink : undefined // Only include link if email failed
      },
      emailSent,
      emailError
    };
    
    res.status(201).json(response);
  } catch (error: any) {
    console.log('   ❌ INVITATION FAILED');
    console.error('   Error:', error.message);
    console.log('👤 [INVITE STUDENT] Process failed\n');
    res.status(400).json({
      success: false,
      message: error.message,
      error: error.message
    });
  }
};

/**
 * POST /users/:userId/resend-invite — a fresh password-setup link for someone already invited.
 *
 * Inviting the same email again is refused ("User already exists") and the first link lives only
 * 24 hours, so without this an admin had no way to help someone who missed it. The link is the same
 * kind the invite sends (/setup-password, 24 hours); their current password keeps working until
 * they use it. The link comes back to the admin as well, to share on WhatsApp if the email is lost.
 * `lastLoginAt` (kept since this change) lets the screen warn before resending to someone who has
 * already logged in; for older accounts it is unknown, so the screen just sends.
 */
export const resendInvite = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId) || !(await targetInOwnTenant(req, userId))) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    const user: any = await User.findById(userId).select('email firstName phone isActive role lastLoginAt lmsLastActiveAt').lean();
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (!user.isActive) {
      return res.status(400).json({ success: false, message: 'This account is deactivated. Activate it first, then resend the invite.' });
    }
    if (user.role === 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, message: 'Not allowed for this account.' });
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    await userService.setResetToken(String(user._id), resetToken, new Date(Date.now() + 24 * 60 * 60 * 1000));
    const setupLink = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/setup-password?token=${resetToken}&email=${encodeURIComponent(user.email)}`;

    let emailSent = false;
    let emailError: string | null = null;
    try {
      await emailService.sendWelcomeEmail(user.email, user.firstName || '', setupLink, user.phone || undefined);
      emailSent = true;
    } catch (err: any) {
      emailError = err?.message || 'Email could not be sent';
    }

    res.json({
      success: true,
      message: emailSent ? `A new login link was emailed to ${user.email}.` : 'The link was made, but the email could not be sent.',
      data: { email: user.email, setupLink, expiresInHours: 24, lastLoginAt: user.lastLoginAt || user.lmsLastActiveAt || null },
      emailSent,
      emailError,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message || 'Failed to resend the invite' });
  }
};

export const getMyPermissions = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = await User.findById(req.user.id).select('role customRoleId tenantId');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // The same rule every API check uses, so what the menu shows is what the server allows.
    const permissions: string[] = await permissionsOf({ role: user.role, customRoleId: user.customRoleId, tenantId: user.tenantId });
    // The role itself too, so an open session picks up a role given (or changed) after it logged in.
    let customRoleName: string | null = null;
    if (user.customRoleId) {
      const RoleModel = (await import('../models/Role')).default;
      const r: any = await RoleModel.findById(user.customRoleId).select('name').lean();
      customRoleName = r?.name || null;
    }
    res.json({ success: true, data: { permissions, role: user.role, customRoleId: user.customRoleId ? String(user.customRoleId) : null, customRoleName } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const setupPassword = async (req: Request, res: Response) => {
  try {
    const { email, token, password } = req.body;

    if (!email || !token || !password) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields',
        error: 'Email, token, and password are required'
      });
    }

    // Validate password length
    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long'
      });
    }

    // Find user and validate token
    const user = await userService.getUserByEmail(email);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Block inactive/deactivated users
    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: 'This account has been deactivated. Please contact your administrator.'
      });
    }

    if (!user.resetToken || user.resetToken !== token) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired token'
      });
    }

    if (user.resetTokenExpires && new Date() > user.resetTokenExpires) {
      return res.status(400).json({
        success: false,
        message: 'Token has expired'
      });
    }

    // Update password and clear reset token
    await userService.updatePassword(user._id.toString(), password);
    await userService.clearResetToken(user._id.toString());

    res.json({
      success: true,
      message: 'Password setup successful. You can now login.',
      data: { email: user.email }
    });
  } catch (error: any) {
    res.status(400).json({
      success: false,
      message: error.message,
      error: error.message
    });
  }
};

export const updateProfile = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userId } = req.params;
    const { phone, bio, avatar, linkedin, github, profileComplete } = req.body;
    // Your own profile, or same-institute staff (students never edit someone else). A changed phone
    // number redirects WhatsApp login codes, so this must not be open to any logged-in user.
    if (!(await mayEditProfileOf(req, userId))) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const updateData: any = {};
    if (phone !== undefined) updateData.phone = phone;
    if (bio !== undefined) updateData.bio = bio;
    if (avatar !== undefined) updateData.avatar = avatar;
    if (linkedin !== undefined) updateData.linkedin = linkedin;
    if (github !== undefined) updateData.github = github;
    if (profileComplete !== undefined) updateData.profileComplete = profileComplete;

    const user = await userService.updateUser(userId, updateData);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({
      success: true,
      message: 'Profile updated successfully',
      data: stripSecrets(user)
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to update profile'
    });
  }
};

// Bulk upload students from CSV
export const bulkUploadStudents = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { students, batchId } = req.body;

    console.log('\n📤 [BULK UPLOAD] Received bulk upload request');
    console.log('   Number of students:', students?.length || 0);
    console.log('   Batch ID:', batchId);

    if (!batchId) {
      return res.status(400).json({
        success: false,
        message: 'Batch ID is required for bulk upload'
      });
    }

    if (!students || !Array.isArray(students) || students.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No students data provided'
      });
    }
    // The whole upload must fit in the institute's plan — never half an upload.
    try { await assertSeats(String(req.tenantId), 'STUDENT', students.length); }
    catch (e: any) { if (e instanceof LimitError) return res.status(403).json({ success: false, code: e.code, message: e.message }); throw e; }

    // Verify batch exists and check capacity
    const batch = await Batch.findById(batchId);
    if (!batch) {
      return res.status(404).json({
        success: false,
        message: 'Batch not found'
      });
    }

    // Check batch capacity
    const { enrolledCount, capacity } = await checkBatchCapacity(batchId, req.tenantId!);
    const availableSlots = capacity - enrolledCount;
    console.log(`   📊 Batch capacity: ${enrolledCount}/${capacity} (${availableSlots} slots available)`);

    if (availableSlots <= 0) {
      return res.status(400).json({
        success: false,
        message: `Batch is full. Current enrollment: ${enrolledCount}/${capacity}. Cannot add more students.`
      });
    }

    if (students.length > availableSlots) {
      return res.status(400).json({
        success: false,
        message: `Cannot add ${students.length} students. Only ${availableSlots} slot(s) available in this batch (${enrolledCount}/${capacity}).`
      });
    }

    const results = {
      successful: [] as any[],
      failed: [] as any[],
      total: students.length
    };

    for (const studentData of students) {
      const { email, firstName, lastName } = studentData;

      // Validate required fields
      if (!email || !firstName || !lastName) {
        results.failed.push({
          email: email || 'N/A',
          firstName: firstName || 'N/A',
          lastName: lastName || 'N/A',
          error: 'Missing required fields (email, firstName, lastName)'
        });
        continue;
      }

      // Validate email format
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        results.failed.push({
          email,
          firstName,
          lastName,
          error: 'Invalid email format'
        });
        continue;
      }

      try {
        // Check if user already exists
        const existingUser = await userService.getUserByEmail(email);
        let user;

        if (existingUser) {
          if (!existingUser.isActive) {
            // Reactivate previously deleted user
            existingUser.isActive = true;
            existingUser.firstName = firstName;
            existingUser.lastName = lastName;
            existingUser.batchId = batchId;
            existingUser.batchJoinedDate = new Date();
            // A deleted student coming back is a new admission: a fresh access window.
            (existingUser as any).lmsJoinedAt = new Date();
            (existingUser as any).accessUntil = undefined;
            await existingUser.save();
            user = existingUser;
          } else {
            results.failed.push({
              email,
              firstName,
              lastName,
              error: 'User already exists'
            });
            continue;
          }
        } else {
          // Create new user
          const tempPassword = crypto.randomBytes(8).toString('hex');
          user = await userService.createUser(
            email,
            firstName,
            lastName,
            tempPassword,
            'STUDENT',
            req.tenantId!,
            batchId
          );
        }

        // Auto-enroll in batch course if batch has a course
        await autoEnrollInBatchCourse(user._id.toString(), batchId, req.tenantId!);

        // Generate reset token for password setup
        const resetToken = crypto.randomBytes(32).toString('hex');
        const resetTokenExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days for bulk

        await userService.setResetToken(user._id.toString(), resetToken, resetTokenExpires);

        // Generate setup link
        const setupLink = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/setup-password?token=${resetToken}&email=${email}`;

        // Try to send email (don't fail the whole operation if email fails)
        let emailSent = false;
        try {
          await emailService.sendWelcomeEmail(email, firstName, setupLink);
          emailSent = true;
        } catch (emailErr: any) {
          console.log(`   ⚠️ Email failed for ${email}: ${emailErr.message}`);
        }

        results.successful.push({
          email,
          firstName,
          lastName,
          userId: user._id,
          emailSent
        });

      } catch (err: any) {
        results.failed.push({
          email,
          firstName,
          lastName,
          error: err.message || 'Failed to create user'
        });
      }
    }

    console.log(`   ✅ Bulk upload complete: ${results.successful.length} success, ${results.failed.length} failed\n`);

    res.status(200).json({
      success: true,
      message: `Bulk upload completed. ${results.successful.length} students added, ${results.failed.length} failed.`,
      data: results
    });

  } catch (error: any) {
    console.error('   ❌ Bulk upload error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Bulk upload failed',
      error: error.message
    });
  }
};

// Download CSV template for bulk upload
export const downloadBulkTemplate = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const csvContent = 'email,firstName,lastName\njohn.doe@example.com,John,Doe\njane.smith@example.com,Jane,Smith';
    
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="student_upload_template.csv"');
    res.send(csvContent);
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: 'Failed to generate template'
    });
  }
};

// ─── Student status ──────────────────────────────────────────────────────────
// Active / Inactive (never really attended) / Discontinued (joined, then stopped) / Completed
// (finished the course). Inactive and Discontinued set isActive=false, so every report, reminder
// and Non-Attendees count that already skips inactive accounts leaves them out; Completed keeps
// login until the access window ends. Rules live in services/studentLifecycleService.ts.
export const STUDENT_STATUSES = lifecycle.STUDENT_STATUSES;
const lifecycleFail = (res: Response, error: any, fallback: string) =>
  res.status(error instanceof lifecycle.LifecycleError ? error.status : 500).json({ success: false, message: error?.message || fallback });

export const setStudentStatus = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { status, date, reason, note } = req.body || {};
    const user = await lifecycle.setStatus(String(req.tenantId), req.params.userId, { status, date, reason, note, source: 'users' }, String(req.user?.id || req.userId || ''));
    res.json({ success: true, message: `Student marked ${status}`, data: stripSecrets(user) });
  } catch (error: any) { lifecycleFail(res, error, 'Failed to change status'); }
};

/** One status for several students at once. */
export const setStudentStatusMany = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userIds, status, date, reason, note } = req.body || {};
    const data = await lifecycle.setStatusMany(String(req.tenantId), userIds, { status, date, reason, note, source: 'users_bulk' }, String(req.user?.id || req.userId || ''));
    res.json({ success: true, message: `${data.updated} student(s) updated`, data });
  } catch (error: any) { lifecycleFail(res, error, 'Failed to change status'); }
};

/** Extend / change a student's LMS access end date ({ until: 'YYYY-MM-DD' | null, reason }). */
export const setStudentAccess = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { until, reason } = req.body || {};
    const user = await lifecycle.setAccess(String(req.tenantId), req.params.userId, until || null, reason, String(req.user?.id || req.userId || ''));
    const [row] = await lifecycle.withAccess(String(req.tenantId), [stripSecrets(user)]);
    res.json({ success: true, message: until ? 'Access extended' : 'Access back to the default window', data: row });
  } catch (error: any) { lifecycleFail(res, error, 'Failed to change access'); }
};
