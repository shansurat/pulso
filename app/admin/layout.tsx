import Link from 'next/link';
import { redirect } from 'next/navigation';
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
      <div className="min-h-screen bg-[#0a0a0a] text-[#A3A3A3] flex items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-white/[0.02] border border-white/10 rounded-xl p-6 text-center space-y-4">
          <h1 className="text-lg font-semibold text-white">Admin Access Required</h1>
          <p className="text-sm text-[#888888]">
            Signed in as <span className="text-[#EFEFEF]">{auth.email ?? 'unknown user'}</span> (role:{' '}
            <span className="text-[#EFEFEF]">{auth.role ?? 'user'}</span>), which does not have permission to manage Neo4j synchronization.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link
              href="/"
              className="px-4 py-2 rounded-md text-xs uppercase tracking-wider bg-white/[0.06] hover:bg-white/[0.12] text-[#EFEFEF] border border-white/10 transition-colors"
            >
              Back to Graph
            </Link>
            <form action={signOut}>
              <button
                type="submit"
                className="px-4 py-2 rounded-md text-xs uppercase tracking-wider bg-red-950/30 hover:bg-red-950/50 text-red-300 border border-red-500/20 transition-colors cursor-pointer"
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
