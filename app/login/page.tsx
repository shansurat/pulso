import { login } from './actions';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string }>;
}) {
  const { message } = await searchParams;

  return (
    <div className="flex items-center justify-center min-h-screen bg-black text-white font-sans p-6">
      <div className="w-full max-w-sm bg-[#0d0d0d] border border-neutral-800 rounded-none p-7">
        <form className="flex flex-col w-full">
          <div className="flex flex-col items-center pb-6 mb-6 border-b border-neutral-800/80">
            <h1 className="text-base font-bold text-[#EFEFEF] tracking-widest uppercase leading-none mb-1.5">
              pulso
            </h1>
            <p className="text-neutral-500 text-[9px] font-mono tracking-[0.22em] uppercase">
              Admin Control Plane
            </p>
          </div>

          <label
            className="text-[9px] text-neutral-500 uppercase tracking-widest font-semibold mb-1.5"
            htmlFor="email"
          >
            Email Address
          </label>
          <input
            id="email"
            className="rounded-none px-3 py-2 bg-neutral-950 border border-neutral-800 mb-4 text-neutral-200 text-xs focus:text-white focus:outline-none focus:border-neutral-600 placeholder-neutral-600 transition-colors"
            name="email"
            placeholder="you@example.com"
            required
            type="email"
            autoComplete="email"
          />

          <label
            className="text-[9px] text-neutral-500 uppercase tracking-widest font-semibold mb-1.5"
            htmlFor="password"
          >
            Password
          </label>
          <input
            id="password"
            className="rounded-none px-3 py-2 bg-neutral-950 border border-neutral-800 mb-6 text-neutral-200 text-xs focus:text-white focus:outline-none focus:border-neutral-600 placeholder-neutral-600 transition-colors"
            name="password"
            placeholder="••••••••"
            required
            type="password"
            autoComplete="current-password"
          />

          <button
            formAction={login}
            className="w-full bg-neutral-200 hover:bg-white text-black border border-neutral-200 rounded-none py-2.5 text-[10px] font-semibold uppercase tracking-widest transition-colors cursor-pointer focus-visible:outline focus-visible:outline-neutral-500"
          >
            Sign In
          </button>

          {message && (
            <p className="mt-4 p-3 bg-[#f87171]/10 border border-[#f87171]/30 text-[#f87171] text-[11px] text-center rounded-none font-mono">
              {message}
            </p>
          )}

          <Link
            href="/"
            className="inline-flex items-center justify-center gap-1.5 text-[10px] text-neutral-500 hover:text-neutral-200 uppercase tracking-wider mt-6 pt-5 border-t border-neutral-900 transition-colors"
          >
            <ArrowLeft className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>Back to Graph</span>
          </Link>
        </form>
      </div>
    </div>
  );
}
