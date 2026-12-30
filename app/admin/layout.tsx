import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { getAuthenticatedAdmin } from '@/lib/admin-auth';
import { signOut } from '../login/actions';
import { AdminShell } from './AdminShell';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const auth = await getAuthenticatedAdmin();

  if (!auth.authenticated) {
    redirect('/login');
  }

  if (!auth.isAdmin || !auth.admin) {
    return (
      <div className="min-h-screen bg-black text-neutral-300 flex items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-[#0d0d0d] border border-neutral-800 rounded-none p-6 space-y-5">
          <div className="flex items-center gap-2.5 border-b border-neutral-800/80 pb-3.5">
            <ShieldAlert className="w-4 h-4 text-[#f87171] shrink-0" strokeWidth={2} aria-hidden="true" />
            <h1 className="text-xs font-semibold uppercase tracking-widest text-white">
              Admin Access Required
            </h1>
          </div>

          <p className="text-xs leading-relaxed text-neutral-400">
            Signed in as{' '}
            <span className="font-mono text-neutral-100">{auth.email ?? 'unknown user'}</span>{' '}
            with role{' '}
            <span className="px-1.5 py-0.5 bg-neutral-950 border border-neutral-800 font-mono text-[10px] uppercase text-neutral-300">
              {auth.role ?? 'user'}
            </span>
            , which does not have permission to manage archive-to-graph synchronization.
          </p>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-800/80">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-none text-[10px] uppercase tracking-wider font-semibold bg-neutral-950 hover:bg-neutral-900 text-neutral-300 hover:text-white border border-neutral-800 hover:border-neutral-700 transition-colors"
            >
              <ArrowLeft className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>Back to Graph</span>
            </Link>
            <form action={signOut}>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-none text-[10px] uppercase tracking-wider font-semibold bg-[#f87171]/10 hover:bg-[#f87171]/20 text-[#f87171] border border-[#f87171]/30 transition-colors cursor-pointer"
              >
                Sign Out
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AdminShell userEmail={auth.admin.email} role={auth.admin.role}>
      {children}
    </AdminShell>
  );
}
