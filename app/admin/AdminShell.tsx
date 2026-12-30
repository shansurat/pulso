'use client';

import { useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, LogOut, RefreshCw } from 'lucide-react';
import { signOut } from '../login/actions';

interface AdminShellProps {
  children: React.ReactNode;
  userEmail: string | null;
  role: string;
}

export function AdminShell({ children, userEmail, role }: AdminShellProps) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();

  const handleRefresh = () => {
    startRefresh(() => {
      router.refresh();
    });
  };

  return (
    <div className="min-h-screen bg-black text-neutral-300 font-sans flex flex-col">
      {/* Flat Sticky Top Bar */}
      <header className="sticky top-0 z-50 bg-black/95 backdrop-blur-md border-b border-neutral-800/80">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/admin"
              className="text-sm font-bold text-[#EFEFEF] tracking-widest uppercase leading-none hover:text-white transition-colors"
            >
              pulso
            </Link>
            <span className="text-neutral-700 font-light select-none" aria-hidden="true">
              /
            </span>
            <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-neutral-500">
              admin
            </span>
          </div>

          <div className="flex items-center gap-4 min-w-0">
            {userEmail && (
              <span
                className="hidden md:inline text-[11px] font-mono text-neutral-500 truncate max-w-64"
                title={`${userEmail} (${role})`}
              >
                {userEmail}
                <span className="text-neutral-700 mx-1.5">&middot;</span>
                <span className="uppercase text-[10px] text-neutral-500">{role}</span>
              </span>
            )}

            <div className="flex items-center gap-3 text-[10px] uppercase tracking-wider font-semibold">
              <button
                type="button"
                onClick={handleRefresh}
                disabled={isRefreshing}
                aria-label="Refresh"
                className="inline-flex items-center gap-1.5 text-neutral-400 hover:text-white transition-colors disabled:opacity-40 cursor-pointer focus-visible:outline focus-visible:outline-neutral-500"
              >
                <RefreshCw
                  className={`w-3 h-3 shrink-0 ${isRefreshing ? 'animate-spin' : ''}`}
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">Refresh</span>
              </button>

              <Link
                href="/"
                prefetch={false}
                className="inline-flex items-center gap-1.5 text-neutral-400 hover:text-white transition-colors focus-visible:outline focus-visible:outline-neutral-500"
              >
                <ArrowLeft className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span className="hidden sm:inline">Graph</span>
              </Link>

              <form action={signOut}>
                <button
                  type="submit"
                  aria-label="Sign out"
                  className="inline-flex items-center gap-1.5 text-neutral-500 hover:text-[#f87171] transition-colors cursor-pointer focus-visible:outline focus-visible:outline-neutral-500"
                >
                  <LogOut className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-8">
        {children}
      </main>
    </div>
  );
}
