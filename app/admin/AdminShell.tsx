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
      {/* Sticky Full-Width 0px Pulso Utility Header */}
      <header className="sticky top-0 z-50 bg-[#0d0d0d]/95 backdrop-blur-md border-b border-neutral-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-13 flex items-center justify-between gap-3">
          {/* Left: Brand + Admin Context */}
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/admin"
              className="text-sm font-bold text-[#EFEFEF] tracking-widest uppercase leading-none hover:text-white transition-colors"
            >
              pulso
            </Link>
            <span className="text-neutral-700 font-light select-none" aria-hidden="true">
              /
            </span>
            <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-neutral-400">
              Admin
            </span>
          </div>

          {/* Right: Identity + Actions */}
          <div className="flex items-center gap-2 min-w-0">
            {userEmail && (
              <div className="hidden md:flex items-center gap-2 pr-2 mr-1 border-r border-neutral-800 min-w-0">
                <span
                  className="text-[11px] font-mono text-neutral-500 truncate max-w-52"
                  title={userEmail}
                >
                  {userEmail}
                </span>
                <span className="px-1.5 py-0.5 bg-neutral-950 border border-neutral-800 rounded-none text-[9px] font-mono uppercase tracking-wider text-neutral-400 shrink-0">
                  {role}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing}
              title="Re-check Neo4j drift, keep-alive, and logs"
              aria-label="Refresh dashboard data"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 hover:border-neutral-700 hover:bg-neutral-900 text-neutral-300 hover:text-white rounded-none text-[10px] uppercase tracking-wider font-semibold transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline focus-visible:outline-neutral-500"
            >
              <RefreshCw
                className={`w-3 h-3 shrink-0 ${isRefreshing ? 'animate-spin' : ''}`}
                strokeWidth={2}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">{isRefreshing ? 'Refreshing' : 'Refresh'}</span>
            </button>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 hover:border-neutral-700 hover:bg-neutral-900 text-neutral-300 hover:text-white rounded-none text-[10px] uppercase tracking-wider font-semibold transition-colors focus-visible:outline focus-visible:outline-neutral-500"
            >
              <ArrowLeft className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span className="hidden sm:inline">Graph</span>
            </Link>

            <form action={signOut}>
              <button
                type="submit"
                aria-label="Sign out"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-neutral-950 border border-neutral-800 hover:border-[#f87171]/40 hover:bg-[#f87171]/10 text-neutral-400 hover:text-[#f87171] rounded-none text-[10px] uppercase tracking-wider font-semibold transition-colors cursor-pointer focus-visible:outline focus-visible:outline-neutral-500"
              >
                <LogOut className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
