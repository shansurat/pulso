'use client';

import { useState, useTransition } from 'react';
import { refreshGraphCacheAction, triggerKeepAliveAction } from './actions';

export function HealthControls() {
  const [isPending, startTransition] = useTransition();
  const [statusMessage, setStatusMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const handleKeepAlive = () => {
    startTransition(async () => {
      const res = await triggerKeepAliveAction();
      setStatusMessage({ ok: res.ok, text: res.message });
    });
  };

  const handleRefreshCache = () => {
    startTransition(async () => {
      const res = await refreshGraphCacheAction();
      setStatusMessage({ ok: res.ok, text: res.message });
    });
  };

  return (
    <div className="mt-5 pt-4 border-t border-white/5 flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleKeepAlive}
          disabled={isPending}
          className="px-3 py-1.5 rounded-md text-xs font-medium bg-white/[0.06] hover:bg-white/[0.12] text-[#EFEFEF] border border-white/10 transition-colors disabled:opacity-50 cursor-pointer"
        >
          {isPending ? 'Working...' : 'Send Keep-Alive Ping'}
        </button>
        <button
          type="button"
          onClick={handleRefreshCache}
          disabled={isPending}
          className="px-3 py-1.5 rounded-md text-xs font-medium bg-white/[0.04] hover:bg-white/[0.1] text-[#A3A3A3] hover:text-[#EFEFEF] border border-white/10 transition-colors disabled:opacity-50 cursor-pointer"
        >
          {isPending ? 'Working...' : 'Rebuild Graph Cache'}
        </button>
      </div>

      {statusMessage && (
        <p className={`text-xs ${statusMessage.ok ? 'text-green-400' : 'text-amber-400'}`}>
          {statusMessage.text}
        </p>
      )}
    </div>
  );
}
