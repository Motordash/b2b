import type { Env } from '../types';

export function usesErpProfile(env: Env, email: string) {
  return Boolean(email) && env.ENVIRONMENT === 'development' &&
    (env.ERP_CUSTOMER_PROFILE_EMAILS || '').split(',').some(entry => entry.trim() === email);
}
