/**
 * Admin Routes - Direct Database Operations
 *
 * Handles admin operations for user management using direct D1 database access.
 * No service bindings needed - everything goes through @b2b/db package.
 */

import { Hono } from 'hono';
import type { Env } from '../../types';
import { callService } from '../../utils/service-calls';
import { checkErpConnection, erpCheckoutMode, erpCustomerMode, searchAdminCustomerAccounts, CustomerProfileError, type EmailQueueMessage, type User } from '@b2b/types';
import { buildUserResponse, ensureErpCustomer, profileEmails, usesErpProfile } from '../../utils/erp-profile';
import { adminMiddleware, type AuthenticatedUser } from '../../middleware/auth';
import { createDb } from '@b2b/db';
import {
  getUsers,
  getUserByEmail,
  getUserById,
  updateUser,
  verifyUser,
  deactivateUser,
  updateUserPassword,
} from '@b2b/db/operations/users';
import { deleteUserSessions } from '@b2b/db/operations/sessions';
import { hashPassword } from '../../utils/password';
import { notifyUserVerified } from '../../services/notifications.service';
import invoicesRoutes from './invoices.routes';

const admin = new Hono<{ Bindings: Env; Variables: { user: AuthenticatedUser } }>();

// Apply admin middleware to all routes
admin.use('*', adminMiddleware);

interface StripeConnections {
  environment: string;
  erp: boolean;
  account: boolean;
  signingSecretConfigured: boolean;
  liveEnabled: boolean;
}

export async function connectionReport(env: Env, installation = false) {
  const [gatewayErp, response] = await Promise.all([
    checkErpConnection(env, 'gateway', installation),
    callService<never, StripeConnections>(env.STRIPE_SERVICE, env.SERVICE_SECRET, {
      path: installation ? '/checkout/installation' : '/checkout/connections', method: 'GET',
    }).catch(() => null),
  ]);
  const stripe = response?.ok && response.data?.environment === env.ENVIRONMENT ? response.data : null;
  const liveEnabled = erpCheckoutMode(env) === 'live';
  const checks = {
    gatewayErp,
    stripeErp: stripe?.erp === true,
    stripeAccount: stripe?.account === true,
    signingSecretConfigured: stripe?.signingSecretConfigured === true,
    switchesMatch: stripe?.liveEnabled === liveEnabled,
  };
  return {environment: env.ENVIRONMENT, liveEnabled, checks};
}

admin.get('/checkout/connections', async c => {
  const report = await connectionReport(c.env);
  c.header('Cache-Control', 'no-store');
  return c.json(report, Object.values(report.checks).every(Boolean) ? 200 : 503);
});

// ============================================================================
// LIST USERS
// ============================================================================

admin.get('/users', async (c) => {
  try {
    const url = new URL(c.req.url);
    const page = parseInt(url.searchParams.get('page') || '1', 10);
    const limit = parseInt(url.searchParams.get('limit') || '50', 10);
    const search = (url.searchParams.get('search') || '').trim();
    if (search.length > 120) return c.json({code: 'admin/search-too-long'}, 422);

    if (!Number.isSafeInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 50)
      return c.json({code: 'admin/invalid-pagination'}, 422);

    const db = createDb(c.env.DB);
    const offset = (page - 1) * limit;

    const native = new Map<string, User>();
    const live = erpCustomerMode(c.env) === 'live';
    if (search && !live) {
      // Only the configured cohort needs native names for inclusion in the paginated search.
      await Promise.all(profileEmails(c.env).map(async email => {
        const account = await getUserByEmail(db, email);
        if (!account) return;
        await ensureErpCustomer(c.env, account, {action:'admin-read'});
        native.set(account.id, account);
      }));
    }
    const term = search.toLowerCase();
    const matches = [...native.values()].filter(account =>
      [account.company_name, account.first_name, account.last_name].some(value => value?.toLowerCase().includes(term)));
    const nativeSearch = live && search
      ? {allCustomers: true, accounts: [], matches: await searchAdminCustomerAccounts(c.env, search)}
      : {accounts: [...native.keys()], matches: matches.map(account => account.id)};
    const result = await getUsers(db, {limit, offset, search, nativeSearch});
    const usersResponse = await Promise.all(result.users.map(async user => {
      const current = native.get(user.id) || user;
      if (!native.has(user.id) && usesErpProfile(c.env, user.email, user.role)) {
        // A pre-migration account may not have an ERP contact yet. Never provision on a list read.
        try {
          await ensureErpCustomer(c.env, current, {action:'admin-read'});
        } catch {
          return {...buildUserResponse(user), profile_source: 'registration', can_edit_company: false};
        }
      }
      return buildUserResponse(current);
    }));

    const registrations = usersResponse.filter(user => user.profile_source === 'registration').length;
    if (registrations) console.warn('[Admin] ERP profiles not confirmed:', registrations);
    c.header('Cache-Control', 'private, no-store');

    return c.json({
      users: usersResponse,
      pagination: {
        page,
        limit,
        total: result.total,
        totalPages: Math.ceil(result.total / limit),
      },
    });
  } catch {
    console.error('[Admin] User list unavailable');
    return c.json({code: 'admin/fetch-users-failed'}, 500);
  }
});

// ============================================================================
// GET USER BY ID
// ============================================================================

admin.get('/users/:userId', async (c) => {
  try {
    const userId = c.req.param('userId');

    console.log('🎯 [Admin] Fetching user details for:', userId);

    const db = createDb(c.env.DB);
    const user = await getUserById(db, userId);

    if (!user) {
      return c.json(
        {
          error: 'User not found',
          code: 'admin/user-not-found',
        },
        404
      );
    }

    if (usesErpProfile(c.env, user.email, user.role)) await ensureErpCustomer(c.env, user, {action:'admin-read'});
    const userResponse = buildUserResponse(user);

    console.log('✅ [Admin] User details fetched for:', user.email);

    return c.json({ user: userResponse });
  } catch (error: any) {
    console.error('❌ [Admin] Error fetching user:', error);
    return c.json(
      {
        error: 'Failed to fetch user',
        code: 'admin/fetch-user-failed',
        message: error.message,
      },
      500
    );
  }
});

// ============================================================================
// UPDATE USER
// ============================================================================

admin.put('/users/:userId', async (c) => {
  try {
    const userId = c.req.param('userId');
    const body = await c.req.json();

    console.log('🎯 [Admin] Updating user:', userId);

    const db = createDb(c.env.DB);

    // Check user exists
    const existingUser = await getUserById(db, userId);
    if (!existingUser) {
      return c.json(
        {
          error: 'User not found',
          code: 'admin/user-not-found',
        },
        404
      );
    }

    // Build update data (only allowed fields)
    const updateData: Record<string, any> = {};

    if (erpCustomerMode(c.env) === 'live' && (body.role !== undefined ||
        (body.is_verified !== undefined && body.is_verified !== false && body.is_verified !== 0)))
      return c.json({error: 'Use the customer approval action'}, 422);
    if (body.role !== undefined) updateData.role = body.role;
    if (body.company_name !== undefined) updateData.company_name = body.company_name;
    if (body.first_name !== undefined) updateData.first_name = body.first_name;
    if (body.last_name !== undefined) updateData.last_name = body.last_name;
    if (body.phone !== undefined) updateData.phone = body.phone;
    if (body.btw_number !== undefined) updateData.btw_number = body.btw_number;
    if (body.address_street !== undefined) updateData.address_street = body.address_street;
    if (body.address_house_number !== undefined)
      updateData.address_house_number = body.address_house_number;
    if (body.address_city !== undefined) updateData.address_city = body.address_city;
    if (body.address_postal_code !== undefined)
      updateData.address_postal_code = body.address_postal_code;
    if (body.address_country !== undefined) updateData.address_country = body.address_country;
    if (body.is_active !== undefined) updateData.is_active = body.is_active;
    if (body.is_verified !== undefined) updateData.is_verified = body.is_verified;

    let updatedUser;
    if (usesErpProfile(c.env, existingUser.email, existingUser.role)) {
      const accountKeys = ['is_active', 'is_verified', 'role'];
      const keys = Object.keys(updateData);
      const accountChange = keys.some(key => accountKeys.includes(key));
      const profileChange = keys.some(key => !accountKeys.includes(key));
      if (accountChange && profileChange)
        return c.json({code:'admin/mixed-profile-update', message:'Sla accountstatus en bedrijfsgegevens afzonderlijk op.'}, 422);
      if (accountChange) {
        const saved = await updateUser(db, userId, updateData);
        if (!saved) throw new Error('Account update failed');
        try {
          await ensureErpCustomer(c.env, saved, {action:'admin-read'});
        } catch {
          // A successful revocation must still be acknowledged during an ERP outage.
          const {id, email, role, is_active, is_verified, updated_at} = saved;
          return c.json({message:'Account updated successfully', profile_unavailable:true,
            user:{id, email, role, is_active, is_verified, updated_at}});
        }
        updatedUser = saved;
      } else {
        await ensureErpCustomer(c.env, existingUser, profileChange
          ? {action:'admin-update', fields:updateData} : {action:'admin-read'});
        updatedUser = existingUser;
      }
    } else {
      updatedUser = await updateUser(db, userId, updateData);
      if (!updatedUser) throw new Error('Account update failed');
    }
    const userResponse = buildUserResponse(updatedUser);

    console.log('✅ [Admin] User updated:', updatedUser.email);

    return c.json({
      message: 'User updated successfully',
      user: userResponse,
    });
  } catch (error: any) {
    if (error instanceof CustomerProfileError) return c.json({code:'admin/profile-rejected'}, error.status);
    console.error('❌ [Admin] Error updating user:', error);
    return c.json(
      {
        error: 'Failed to update user',
        code: 'admin/update-failed',
        message: error.message,
      },
      500
    );
  }
});

// ============================================================================
// VERIFY USER
// ============================================================================

admin.post('/users/:userId/verify', async (c) => {
  try {
    const userId = c.req.param('userId');

    console.log('🎯 [Admin] Verifying user:', userId);

    const db = createDb(c.env.DB);

    // Check user exists
    const existingUser = await getUserById(db, userId);
    if (!existingUser) {
      return c.json(
        {
          error: 'User not found',
          code: 'admin/user-not-found',
        },
        404
      );
    }

    if (existingUser.is_verified === 1) {
      return c.json(
        {
          error: 'User is already verified',
          code: 'admin/already-verified',
        },
        400
      );
    }

    // Never approve a portal customer whose Stripe or ERP identity is still pending.
    if (erpCustomerMode(c.env) === 'live') {
      if (existingUser.role !== 'customer') return c.json({error: 'Invalid account role'}, 403);
      await ensureErpCustomer(c.env, existingUser);
    }
    const verifiedUser = await verifyUser(db, userId);

    if (!verifiedUser) {
      return c.json(
        {
          error: 'Failed to verify user',
          code: 'admin/verify-failed',
        },
        500
      );
    }

    console.log('✅ [Admin] User verified:', verifiedUser.email);

    // Report a queue failure without rolling back an already approved account.
    try {
      const emailMessage: EmailQueueMessage = {
        type: 'account-verified',
        email: verifiedUser.email,
        firstName: verifiedUser.first_name ?? undefined,
        companyName: verifiedUser.company_name ?? undefined,
        timestamp: new Date().toISOString(),
      };
      await c.env.EMAIL_QUEUE.send(emailMessage);
      console.log('✅ [Admin] Verification email queued');
    } catch (emailError) {
      console.error('[Admin] Verification email queue failed');
      return c.json({code:'admin/approved-email-pending',
        message:'Klant goedgekeurd. De bevestigingsmail kon niet worden klaargezet.'}, 503);
    }

    // Keep the request alive until the notification attempt completes.
    await notifyUserVerified(c.env, {
      email: verifiedUser.email,
      firstName: verifiedUser.first_name ?? undefined,
      lastName: verifiedUser.last_name ?? undefined,
      companyName: verifiedUser.company_name ?? undefined,
      phone: verifiedUser.phone ?? undefined,
      btwNumber: verifiedUser.btw_number ?? undefined,
    });

    // Map to response format
    const userResponse = {
      id: verifiedUser.id,
      email: verifiedUser.email,
      role: verifiedUser.role,
      company_name: verifiedUser.company_name,
      first_name: verifiedUser.first_name,
      last_name: verifiedUser.last_name,
      phone: verifiedUser.phone,
      btw_number: verifiedUser.btw_number,
      stripe_customer_id: verifiedUser.stripe_customer_id,
      is_active: verifiedUser.is_active,
      is_verified: verifiedUser.is_verified,
      address_street: verifiedUser.address_street,
      address_house_number: verifiedUser.address_house_number,
      address_city: verifiedUser.address_city,
      address_postal_code: verifiedUser.address_postal_code,
      address_country: verifiedUser.address_country,
      created_at: verifiedUser.created_at,
      updated_at: verifiedUser.updated_at,
    };

    return c.json({
      message: 'User verified successfully',
      user: userResponse,
    });
  } catch (error: any) {
    console.error('❌ [Admin] Error verifying user:', error);
    return c.json(
      {
        error: 'Failed to verify user',
        code: 'admin/verify-failed',
        message: error.message,
      },
      500
    );
  }
});

// ============================================================================
// DEACTIVATE USER
// ============================================================================

admin.delete('/users/:userId', async (c) => {
  try {
    const userId = c.req.param('userId');

    console.log('🎯 [Admin] Deactivating user:', userId);

    const db = createDb(c.env.DB);

    // Check user exists
    const existingUser = await getUserById(db, userId);
    if (!existingUser) {
      return c.json(
        {
          error: 'User not found',
          code: 'admin/user-not-found',
        },
        404
      );
    }

    // Prevent self-deactivation
    const currentUser = c.get('user');
    if (currentUser.userId === userId) {
      return c.json(
        {
          error: 'Cannot deactivate your own account',
          code: 'admin/self-deactivation',
        },
        400
      );
    }

    // Deactivate user
    await deactivateUser(db, userId);

    // Invalidate all sessions
    await deleteUserSessions(db, userId);

    console.log('✅ [Admin] User deactivated:', existingUser.email);

    return c.json({
      message: 'User deactivated successfully',
    });
  } catch (error: any) {
    console.error('❌ [Admin] Error deactivating user:', error);
    return c.json(
      {
        error: 'Failed to deactivate user',
        code: 'admin/deactivate-failed',
        message: error.message,
      },
      500
    );
  }
});

// ============================================================================
// RESET USER PASSWORD
// ============================================================================

admin.post('/users/:userId/reset-password', async (c) => {
  try {
    const userId = c.req.param('userId');
    const body = await c.req.json();

    if (!body.password) {
      return c.json(
        {
          error: 'Password is required',
          code: 'admin/validation-error',
        },
        400
      );
    }

    console.log('🎯 [Admin] Resetting password for user:', userId);

    const db = createDb(c.env.DB);

    // Check user exists
    const existingUser = await getUserById(db, userId);
    if (!existingUser) {
      return c.json(
        {
          error: 'User not found',
          code: 'admin/user-not-found',
        },
        404
      );
    }

    // Hash and update password
    const passwordHash = await hashPassword(body.password);
    await updateUserPassword(db, userId, passwordHash);

    // Invalidate all sessions (force re-login)
    await deleteUserSessions(db, userId);

    console.log('✅ [Admin] Password reset for:', existingUser.email);

    return c.json({
      message: 'Password reset successfully',
    });
  } catch (error: any) {
    console.error('❌ [Admin] Error resetting password:', error);
    return c.json(
      {
        error: 'Failed to reset password',
        code: 'admin/reset-password-failed',
        message: error.message,
      },
      500
    );
  }
});

// ============================================================================
// INVOICES ROUTES
// ============================================================================
admin.route('/invoices', invoicesRoutes);

export default admin;
