import { cache } from 'react';
import { createClient } from '@/utils/supabase/server';
import { getSupabaseServerClient } from '@/lib/supabase-admin';
import { isAdminRole } from '@/lib/roles';

export interface AuthenticatedAdmin {
  userId: string;
  email: string | null;
  role: string;
}

/**
 * Checks whether the current request belongs to an authenticated Supabase user
 * with an `admin` or `superadmin` role in `public.profiles`.
 * Memoized per-request via `React.cache` so layout, page, and server actions
 * share a single auth + profile lookup.
 */
export const getAuthenticatedAdmin = cache(async (): Promise<{
  authenticated: boolean;
  isAdmin: boolean;
  admin: AuthenticatedAdmin | null;
  email: string | null;
  role: string | null;
}> => {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      authenticated: false,
      isAdmin: false,
      admin: null,
      email: null,
      role: null,
    };
  }

  const adminDb = getSupabaseServerClient() ?? supabase;
  const { data: profile } = await adminDb
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  const role = typeof profile?.role === 'string' ? profile.role : 'user';
  const isAdmin = isAdminRole(role);

  return {
    authenticated: true,
    isAdmin,
    role,
    email: user.email ?? null,
    admin: isAdmin
      ? {
          userId: user.id,
          email: user.email ?? null,
          role,
        }
      : null,
  };
});

/**
 * Enforces admin authorization for Server Actions and admin handlers.
 * Throws if unauthenticated or missing `admin`/`superadmin` role.
 */
export async function requireAdminUser(): Promise<AuthenticatedAdmin> {
  const status = await getAuthenticatedAdmin();
  if (!status.authenticated) {
    throw new Error('Unauthorized: authentication required');
  }
  if (!status.isAdmin || !status.admin) {
    throw new Error('Forbidden: admin privileges required');
  }
  return status.admin;
}
