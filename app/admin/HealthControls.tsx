'use client';

import { useState } from 'react';
import { Activity, DatabaseZap, Loader2, RotateCcw, X } from 'lucide-react';
import {
  refreshGraphCacheAction,
  resetNeo4jConnectionAction,
  triggerKeepAliveAction,
} from './actions';

type HealthAction = 'keepalive' | 'cache' | 'reconnect' | null;

export function HealthControls() {
  const [activeAction, setActiveAction] = useState<HealthAction>(null);
  const [statusMessage, setStatusMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const isBusy = activeAction !== null;

  const handleKeepAlive = async () => {
    setActiveAction('keepalive');
    setStatusMessage(null);
    try {
      const res = await triggerKeepAliveAction();
      setStatusMessage({ ok: res.ok, text: res.message });
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Keep-alive request failed',
      });
    } finally {
      setActiveAction(null);
    }
  };

  const handleRefreshCache = async () => {
    setActiveAction('cache');
    setStatusMessage(null);
    try {
      const res = await refreshGraphCacheAction();
      setStatusMessage({ ok: res.ok, text: res.message });
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Cache rebuild request failed',
      });
    } finally {
      setActiveAction(null);
    }
  };

  const handleReconnectDriver = async () => {
    setActiveAction('reconnect');
    setStatusMessage(null);
    try {
      const res = await resetNeo4jConnectionAction();
      setStatusMessage({ ok: res.ok, text: res.message });
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Driver reset failed',
      });
    } finally {
      setActiveAction(null);
    }
  };

  return (
    <div className="mt-5 pt-4 border-t border-neutral-800/80 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleKeepAlive}
          disabled={isBusy}
          title="Writes a heartbeat to Neo4j AuraDB and pings Supabase + Redis"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-none text-[10px] uppercase tracking-wider font-semibold bg-neutral-800 hover:bg-neutral-700 text-white border border-neutral-700 transition-colors disabled:opacity-45 cursor-pointer focus-visible:outline focus-visible:outline-neutral-500"
        >
          {activeAction === 'keepalive' ? (
            <Loader2 className="w-3 h-3 animate-spin" strokeWidth={2} aria-hidden="true" />
          ) : (
            <Activity className="w-3 h-3 text-[#4ade80]" strokeWidth={2} aria-hidden="true" />
          )}
          <span>{activeAction === 'keepalive' ? 'Pinging...' : 'Send Keep-Alive Ping'}</span>
        </button>

        <button
          type="button"
          onClick={handleRefreshCache}
          disabled={isBusy}
          title="Invalidates 6h cache, recomputes 3D layout snapshot from Neo4j, and revalidates /"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-none text-[10px] uppercase tracking-wider font-semibold bg-neutral-950 hover:bg-neutral-900 text-neutral-300 hover:text-white border border-neutral-800 hover:border-neutral-700 transition-colors disabled:opacity-45 cursor-pointer focus-visible:outline focus-visible:outline-neutral-500"
        >
          {activeAction === 'cache' ? (
            <Loader2 className="w-3 h-3 animate-spin" strokeWidth={2} aria-hidden="true" />
          ) : (
            <DatabaseZap className="w-3 h-3 text-neutral-400" strokeWidth={2} aria-hidden="true" />
          )}
          <span>{activeAction === 'cache' ? 'Rebuilding...' : 'Rebuild Graph Cache'}</span>
        </button>

        <button
          type="button"
          onClick={handleReconnectDriver}
          disabled={isBusy}
          title="Recycles the cached Neo4j Bolt connection pool and forces fresh routing discovery"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-none text-[10px] uppercase tracking-wider font-semibold bg-neutral-950 hover:bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800 hover:border-neutral-700 transition-colors disabled:opacity-45 cursor-pointer focus-visible:outline focus-visible:outline-neutral-500"
        >
          {activeAction === 'reconnect' ? (
            <Loader2 className="w-3 h-3 animate-spin" strokeWidth={2} aria-hidden="true" />
          ) : (
            <RotateCcw className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
          )}
          <span>{activeAction === 'reconnect' ? 'Reconnecting...' : 'Reconnect Driver'}</span>
        </button>
      </div>

      {statusMessage && (
        <div
          className={`flex items-start justify-between gap-3 px-3.5 py-2.5 border rounded-none font-mono text-[11px] leading-relaxed ${
            statusMessage.ok
              ? 'bg-[#4ade80]/5 border-[#4ade80]/30 text-[#4ade80]'
              : 'bg-[#eab308]/5 border-[#eab308]/30 text-[#eab308]'
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            aria-label="Dismiss status message"
            className="opacity-60 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
