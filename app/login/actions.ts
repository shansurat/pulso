'use server'

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/utils/supabase/server';
import { getSupabaseServerClient } from '@/lib/supabase-admin';
import { isAdminRole } from '@/lib/roles';

export async function login(formData: FormData) {
  const supabase = await createClient();

  const credentials = {
    email: formData.get('email') as string,
    password: formData.get('password') as string,
  };

  const { data, error } = await supabase.auth.signInWithPassword(credentials);

  if (error || !data.user) {
    redirect('/login?message=Could not authenticate user');
  }

  const adminDb = getSupabaseServerClient() ?? supabase;
  const { data: profile } = await adminDb
    .from('profiles')
    .select('role')
    .eq('id', data.user.id)
    .maybeSingle();

  if (!isAdminRole(profile?.role)) {
    await supabase.auth.signOut();
    redirect('/login?message=Admin privileges required');
  }

  revalidatePath('/', 'layout');
  redirect('/admin');
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}
