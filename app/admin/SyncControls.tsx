'use client';

import { useState, useTransition } from 'react';
import {
  runFullSyncAction,
  runTargetedSyncAction,
  runViewRefreshAction,
} from './actions';

export function SyncControls() {
  const [isPending, startTransition] = useTransition();
  const [confirmFullSync, setConfirmFullSync] = useState(false);
  const [publishedOnly, setPublishedOnly] = useState(true);
  const [entityType, setEntityType] = useState<'battle' | 'emcee' | 'event'>('battle');
  const [identifier, setIdentifier] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleFullSync = () => {
    setConfirmFullSync(false);
    startTransition(async () => {
      const res = await runFullSyncAction({ publishedOnly });
      setFeedback({ ok: res.ok, text: res.message });
    });
  };

  const handleRefreshViews = () => {
    startTransition(async () => {
      const res = await runViewRefreshAction();
      setFeedback({ ok: res.ok, text: res.message });
    });
  };

  const handleTargetedSync = (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) return;
    startTransition(async () => {
      const res = await runTargetedSyncAction(entityType, identifier);
      setFeedback({ ok: res.ok, text: res.message });
      if (res.ok) setIdentifier('');
    });
  };

  return (
    <div className="mt-5 pt-4 border-t border-white/5 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {!confirmFullSync ? (
          <button
            type="button"
            onClick={() => setConfirmFullSync(true)}
            disabled={isPending}
            className="px-3.5 py-2 rounded-md text-xs font-medium bg-white/[0.08] hover:bg-white/[0.14] text-[#FFFFFF] border border-white/15 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isPending ? 'Syncing...' : 'Full Reconcile Sync'}
          </button>
        ) : (
          <div className="flex items-center gap-2 bg-amber-950/30 border border-amber-500/25 rounded-md px-3 py-1.5">
            <span className="text-xs text-amber-300">Reconcile Neo4j from Supabase?</span>
            <button
              type="button"
              onClick={handleFullSync}
              disabled={isPending}
              className="px-2.5 py-1 rounded text-xs font-semibold bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 transition-colors cursor-pointer"
            >
              Confirm
            </button>
            <button
              type="button"
              onClick={() => setConfirmFullSync(false)}
              disabled={isPending}
              className="px-2 py-1 rounded text-xs text-[#A3A3A3] hover:text-white transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={handleRefreshViews}
          disabled={isPending}
          className="px-3.5 py-2 rounded-md text-xs font-medium bg-white/[0.04] hover:bg-white/[0.1] text-[#EFEFEF] border border-white/10 transition-colors disabled:opacity-50 cursor-pointer"
        >
          {isPending ? 'Working...' : 'Refresh View Counts'}
        </button>

        <label className="flex items-center gap-2 text-xs text-[#888888] select-none cursor-pointer ml-auto">
          <input
            type="checkbox"
            checked={publishedOnly}
            onChange={(e) => setPublishedOnly(e.target.checked)}
            disabled={isPending}
            className="rounded border-white/20 bg-transparent"
          />
          <span>Published only</span>
        </label>
      </div>

      <form onSubmit={handleTargetedSync} className="flex flex-wrap items-center gap-2">
        <select
          value={entityType}
          onChange={(e) => setEntityType(e.target.value as 'battle' | 'emcee' | 'event')}
          disabled={isPending}
          aria-label="Entity type"
          className="bg-[#0a0a0a] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-[#EFEFEF] focus:outline-none focus:border-white/25"
        >
          <option value="battle">Battle</option>
          <option value="emcee">Emcee</option>
          <option value="event">Event</option>
        </select>

        <input
          type="text"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          disabled={isPending}
          placeholder="Paste UUID or slug (e.g. loonie-vs-tipsy-d)"
          className="flex-1 min-w-[220px] bg-[#0a0a0a] border border-white/10 rounded-md px-3 py-1.5 text-xs text-[#EFEFEF] placeholder-[#555555] focus:outline-none focus:border-white/25"
        />

        <button
          type="submit"
          disabled={isPending || !identifier.trim()}
          className="px-3 py-1.5 rounded-md text-xs font-medium bg-white/[0.06] hover:bg-white/[0.12] text-[#EFEFEF] border border-white/10 transition-colors disabled:opacity-40 cursor-pointer"
        >
          Sync Record
        </button>
      </form>

      {feedback && (
        <p className={`text-xs ${feedback.ok ? 'text-green-400' : 'text-red-400'}`}>
          {feedback.text}
        </p>
      )}
    </div>
  );
}
