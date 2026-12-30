'use client';

import { useMemo, useState } from 'react';
import type { SyncLogRow } from '../actions';
import { formatRelativeTime } from './formatTime';

interface SyncLogsCardProps {
  logs: SyncLogRow[];
  error?: string | null;
}

export function SyncLogsCard({ logs, error }: SyncLogsCardProps) {
  const [filter, setFilter] = useState<'all' | 'errors'>('all');

  const errorCount = useMemo(
    () => logs.filter((l) => l.status !== 'SUCCESS').length,
    [logs]
  );

  const visibleLogs = useMemo(
    () => (filter === 'errors' ? logs.filter((l) => l.status !== 'SUCCESS') : logs),
    [logs, filter]
  );

  return (
    <section className="bg-[#0d0d0d] border border-neutral-800 rounded-none flex flex-col">
      <div className="px-5 py-3 border-b border-neutral-800/80 flex items-center justify-between gap-2">
        <h2 className="text-[10px] uppercase tracking-widest text-neutral-300 font-semibold">
          Recent Sync Logs
        </h2>

        <div className="flex items-center bg-neutral-950 border border-neutral-800 p-0.5 rounded-none">
          <button
            type="button"
            onClick={() => setFilter('all')}
            aria-pressed={filter === 'all'}
            className={`px-2 py-0.5 rounded-none text-[9px] font-mono uppercase tracking-wider font-semibold transition-colors cursor-pointer ${
              filter === 'all'
                ? 'bg-neutral-800 text-white'
                : 'text-neutral-500 hover:text-neutral-300'
            }`}
          >
            All ({logs.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('errors')}
            aria-pressed={filter === 'errors'}
            className={`px-2 py-0.5 rounded-none text-[9px] font-mono uppercase tracking-wider font-semibold transition-colors cursor-pointer ${
              filter === 'errors'
                ? 'bg-neutral-800 text-[#f87171]'
                : errorCount > 0
                  ? 'text-[#f87171]/70 hover:text-[#f87171]'
                  : 'text-neutral-500 hover:text-neutral-300'
            }`}
          >
            Errors ({errorCount})
          </button>
        </div>
      </div>

      {error ? (
        <div className="p-5">
          <div className="px-3.5 py-2.5 bg-[#f87171]/5 border border-[#f87171]/30 rounded-none font-mono text-[11px] text-[#f87171] leading-relaxed">
            {error}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto max-h-[420px] custom-scrollbar">
          {visibleLogs.length === 0 ? (
            <div className="p-5 text-xs font-mono text-neutral-600">
              {filter === 'errors' ? 'No failed sync operations in recent logs.' : 'No sync logs found.'}
            </div>
          ) : (
            <ul className="divide-y divide-neutral-900">
              {visibleLogs.map((log) => {
                const isOk = log.status === 'SUCCESS';
                return (
                  <li key={log.id} className="px-5 py-3 flex flex-col gap-1 hover:bg-neutral-950/60 transition-colors">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono text-neutral-100 truncate">
                        <span className="font-semibold">{log.operation_type}</span>
                        <span className="text-neutral-600"> / </span>
                        <span className="text-neutral-400">{log.table_name}</span>
                      </span>
                      <span
                        className={`px-1.5 py-0.5 border rounded-none text-[9px] font-mono uppercase tracking-wider font-semibold shrink-0 ${
                          isOk
                            ? 'border-[#4ade80]/30 bg-[#4ade80]/10 text-[#4ade80]'
                            : 'border-[#f87171]/30 bg-[#f87171]/10 text-[#f87171]'
                        }`}
                      >
                        {log.status}
                      </span>
                    </div>

                    <div className="text-[10px] font-mono tabular-nums text-neutral-500 flex items-center justify-between gap-2">
                      <span className="truncate" title={log.record_id ?? 'Batch operation'}>
                        {log.record_id ? `id:${log.record_id}` : 'batch / all records'}
                      </span>
                      <span
                        className="shrink-0 text-neutral-600"
                        title={log.created_at}
                        suppressHydrationWarning
                      >
                        {formatRelativeTime(log.created_at)}
                      </span>
                    </div>

                    {log.error_message && (
                      <p
                        className={`text-[11px] font-mono mt-1 leading-relaxed break-words ${
                          isOk ? 'text-neutral-500' : 'text-[#f87171]'
                        }`}
                      >
                        {log.error_message}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
