import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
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
        <div className="max-w-sm w-full border border-neutral-800 bg-[#0a0a0a] rounded-none p-6 space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-neutral-800/80">
            <span className="w-1.5 h-1.5 bg-[#f87171]" aria-hidden="true" />
            <h1 className="text-[10px] font-mono uppercase tracking-widest text-white font-semibold">
              Access Denied
            </h1>
          </div>

          <p className="text-xs leading-relaxed text-neutral-400">
            <span className="font-mono text-neutral-100">{auth.email ?? 'unknown'}</span>{' '}
            <span className="font-mono text-neutral-500">({auth.role ?? 'user'})</span> lacks admin permissions.
          </p>

          <div className="flex items-center justify-between pt-3 border-t border-neutral-900">
            <Link
              href="/"
              prefetch={false}
              className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-semibold text-neutral-400 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>Graph</span>
            </Link>
            <form action={signOut}>
              <button
                type="submit"
                className="text-[10px] uppercase tracking-wider font-semibold text-[#f87171] hover:text-white transition-colors cursor-pointer"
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
