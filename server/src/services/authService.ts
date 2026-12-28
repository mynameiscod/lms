import { canUseLms, WRONG_DOOR_LMS } from './accountProduct';
import jwt from 'jsonwebtoken';
import { ALL_MODULES } from '../config/tenantModules';
import { assertSeats } from './tenantLimits';
import { onboardTenant } from './tenantOnboardingService';
import mongoose from 'mongoose';
import User, { IUser } from '../models/User';
import Tenant from '../models/Tenant';
import Role from '../models/Role';
import { ROLE_PERMISSIONS, permissionsOf } from '../middleware/roleGuard';
import { jwtSecret } from '../config/secrets';

export class AuthService {
  async registerOrganizationFull(
    email: string,
    firstName: string,
    lastName: string,
    password: string,
    organizationName: string,
    options?: {
      studentFeatures?: Record<string, boolean>;
      modules?: Record<string, boolean>;
      type?: string;
      subscriptionPlan?: string;
    }
  ): Promise<IUser> {
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      throw new Error('User already exists with this email');
    }

    const slug = organizationName.toLowerCase().replace(/\s+/g, '-');
    const existingTenant = await Tenant.findOne({ $or: [{ slug }, { name: organizationName }] });
    if (existingTenant) {
      throw new Error('An organization with this name already exists');
    }

    const placeholderAdminId = new mongoose.Types.ObjectId();
    const tenantData: Record<string, any> = {
      name: organizationName,
      slug,
      adminId: placeholderAdminId,
      isActive: true,
      subscriptionPlan: options?.subscriptionPlan || 'free',
      type: options?.type || 'institute',
    };
    if (options?.studentFeatures) tenantData.studentFeatures = options.studentFeatures;
    // A new institute starts with every module OFF; the platform administrator switches on what it pays for.
    tenantData.modules = {
      ...Object.fromEntries(ALL_MODULES.map((k) => [k, false])),
      ...(options?.modules || {}),
    };

    const tenant = new Tenant(tenantData);
    await tenant.save();

    const user = new User({
      email,
      firstName,
      lastName,
      password,
      tenantId: tenant._id,
      role: 'TENANT_ADMIN'
    });
    await user.save();

    await Tenant.findByIdAndUpdate(tenant._id, { adminId: user._id });
    // Default setup (lead pipeline etc.) so the new institute does not start with empty screens.
    await onboardTenant(String(tenant._id)).catch((e) => console.error('[onboarding] setup failed', e?.message));

    return user;
  }

  async register(
    email: string,
    firstName: string,
    lastName: string,
    password: string,
    tenantIdentifier: string,
    studentFeatures?: Record<string, boolean>
  ): Promise<IUser> {
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      throw new Error('User already exists');
    }

    let tenantId: mongoose.Types.ObjectId;
    let isNewTenant = false;

    // Check if tenantIdentifier is a valid ObjectId
    if (mongoose.Types.ObjectId.isValid(tenantIdentifier)) {
      const tenant = await Tenant.findById(tenantIdentifier);
      if (tenant) {
        tenantId = tenant._id as mongoose.Types.ObjectId;
      } else {
        throw new Error('Tenant not found');
      }
    } else {
      // Treat it as a tenant name/slug - look up or create
      const slug = tenantIdentifier.toLowerCase().replace(/\s+/g, '-');
      let tenant = await Tenant.findOne({ 
        $or: [{ slug }, { name: tenantIdentifier }] 
      });

      // Self-registration can only JOIN an existing institute. Creating one is a SaaS-admin
      // action (register-organization); this used to create an institute for any unknown name
      // and make the caller its TENANT_ADMIN.
      if (!tenant) {
        throw new Error('Institute not found. Use the sign-up link your institute gave you.');
      }
      tenantId = tenant._id as mongoose.Types.ObjectId;
    }

    // If user is creating a new tenant, make them TENANT_ADMIN
    // Otherwise, they're joining an existing tenant as STUDENT
    const userRole = isNewTenant ? 'TENANT_ADMIN' : 'STUDENT';

    // A deactivated institute takes no new sign-ups.
    const joining: any = await Tenant.findById(tenantId).select('isActive').lean();
    if (!joining || joining.isActive === false) {
      throw new Error('This institute is not accepting sign-ups.');
    }
    // …nor one whose plan is full.
    await assertSeats(String(tenantId), userRole);

    const user = new User({
      email,
      firstName,
      lastName,
      password,
      tenantId,
      role: userRole
    });

    await user.save();

    // Update tenant's adminId to the new user if they created the tenant
    if (isNewTenant) {
      await Tenant.findByIdAndUpdate(tenantId, { adminId: user._id });
    }

    return user;
  }

  async login(email: string, password: string): Promise<any> {
    const user = await User.findOne({ email });

    if (!user) {
      throw new Error('Invalid credentials');
    }

    // Check if user account is active
    if (!user.isActive) {
      throw new Error('Your account has been deactivated. Please contact your administrator.');
    }

    const isValidPassword = await user.comparePassword(password);

    if (!isValidPassword) {
      throw new Error('Invalid credentials');
    }

    // CareerPilot members live in CareerPilot only. Letting one in here put the LMS in front of a member.
    if (!canUseLms(user)) throw new Error(WRONG_DOOR_LMS);

    // A student's LMS access window has ended (365 days from first joining unless an admin extended it).
    try {
      const life = await import('./studentLifecycleService');
      const a = await life.accessEnded(user);
      if (a.ended && a.until) throw new Error(life.accessEndedMessage(a.until));
    } catch (e: any) { if (/access ended/i.test(e?.message || '')) throw e; /* lookup failed: let them in */ }

    const tenant = await Tenant.findById(user.tenantId);
    // A deactivated institute is locked out entirely (the platform administrator is not).
    if (user.role !== 'SUPER_ADMIN' && tenant && (tenant as any).isActive === false) {
      throw new Error('Your institute\'s account is not active. Please contact the platform administrator.');
    }

    // So "Resend invite" can tell whether this person ever got in. Never blocks the login.
    User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } }).catch(() => undefined);

    const secret = jwtSecret();
    const expiresIn = process.env.JWT_EXPIRES_IN || '7d';

    // Type assertion to bypass TypeScript strict checks
    const token = jwt.sign(
      { 
        id: user._id, 
        email: user.email, 
        role: user.role, 
        tenantId: user.tenantId,
        product: 'lms'
      },
      secret as string,
      { expiresIn } as any
    );

    // Resolve effective permissions
    // The same rule every API check uses (roleGuard.permissionsOf), so the menu never disagrees with the server.
    const permissions: string[] = await permissionsOf({ role: user.role, customRoleId: user.customRoleId, tenantId: user.tenantId });
    let customRoleName: string | null = null;
    if (user.customRoleId) {
      const RoleModel = (await import('../models/Role')).default;
      const r: any = await RoleModel.findById(user.customRoleId).select('name').lean();
      customRoleName = r?.name || null;
    }

    return { 
      token, 
      user: {
        _id: user._id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        tenantId: user.tenantId,
        customRoleId: user.customRoleId || null,
        customRoleName,
        isActive: user.isActive,
        // Student screens (attendance, batch work) key off this. Without it a student who
        // logged in and went straight to My Attendance saw 0 classes until a page reload.
        batchId: (user as any).batchId || null,
        product: 'lms',
        permissions
      },
      tenant 
    };
  }
}