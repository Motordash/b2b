import type { User } from '@b2b/types';
import { erpCustomerMode, provisionCheckoutCustomer } from '@b2b/types';
import { callService } from './service-calls';
import type { Env } from '../types';

export function profileEmails(env: Env) {
  return env.ENVIRONMENT === 'development' ? (env.ERP_CUSTOMER_PROFILE_EMAILS || '').split(',').map(email => email.trim()).filter(Boolean) : [];
}

export function usesErpProfile(env: Env, email: string, role?: string) {
  if (erpCustomerMode(env) === 'live') return !role || role === 'customer';
  return profileEmails(env).includes(email);
}

export function buildUserResponse(user: any) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    company_name: user.company_name,
    first_name: user.first_name,
    last_name: user.last_name,
    phone: user.phone,
    btw_number: user.btw_number,
    btw_verified_name: user.btw_verified_name,
    btw_verified_address: user.btw_verified_address,
    btw_verified_at: user.btw_verified_at,
    btw_number_validated: user.btw_number_validated,
    address_street: user.address_street,
    address_house_number: user.address_house_number,
    address_postal_code: user.address_postal_code,
    address_city: user.address_city,
    address_country: user.address_country,
    stripe_customer_id: user.stripe_customer_id,
    is_verified: user.is_verified,
    is_active: user.is_active,
    created_at: user.created_at,
    updated_at: user.updated_at,
    ...(user.profile_source && {profile_source: user.profile_source, can_edit_company: user.can_edit_company}),
  };
}

export function isErpCustomerPilot(env: Env, email: string) {
  return usesErpProfile(env, email) || (env.ENVIRONMENT === 'development' && email === env.ERP_CUSTOMER_PILOT_EMAIL);
}

export async function ensureErpCustomer(env: Env, user: User, operation?: {
  action: 'read' | 'update' | 'admin-update' | 'admin-read'; fields?: Record<string, string>;
}) {
  const admin = operation?.action === 'admin-read' || operation?.action === 'admin-update';
  if (!isErpCustomerPilot(env, user.email) ||
      (user.role !== 'customer' && (!admin || erpCustomerMode(env) === 'live'))) return;
  if (!user.stripe_customer_id) throw new Error('Stripe customer acknowledgement missing');
  if (!operation && erpCustomerMode(env) === 'live') {
    const identity = {customer: user.stripe_customer_id, buyer: user.id};
    const verified = await callService<typeof identity, typeof identity & {verified: boolean}>(env.STRIPE_SERVICE,
      env.SERVICE_SECRET, {path: '/customers/verify-erp-account', method: 'POST', body: identity});
    if (!verified.ok || !verified.data?.verified || verified.data.buyer !== user.id ||
        verified.data.customer !== user.stripe_customer_id) throw new Error('Stripe customer ownership is unconfirmed');
  }
  const profile = await provisionCheckoutCustomer(env, {
    user_id: user.id,
    stripe_customer_id: user.stripe_customer_id,
    company_name: user.company_name,
    first_name: user.first_name,
    last_name: user.last_name,
    email: user.email,
    phone: user.phone,
    tax_id: user.btw_number,
    street: user.address_street,
    house_number: user.address_house_number,
    postal_code: user.address_postal_code,
    city: user.address_city,
    country: user.address_country,
  }, operation && {action: operation.action === 'admin-read' ? 'read' : operation.action, fields:operation.fields});
  if (!usesErpProfile(env, user.email)) return;
  if (profile?.profile_source !== 'erpnext' || typeof profile.can_edit_company !== 'boolean')
    throw new Error('ERP profile acknowledgement missing');
  const businessFields = ['company_name', 'first_name', 'last_name', 'phone', 'btw_number',
    'btw_number_validated', 'btw_verified_name', 'btw_verified_address', 'btw_verified_at',
    'address_street', 'address_house_number', 'address_city', 'address_postal_code', 'address_country',
    'profile_source', 'can_edit_company'];
  Object.assign(user, Object.fromEntries(businessFields.map(key => [key, profile[key]])));
}
