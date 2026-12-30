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
    <section className="flex flex-col">
      <div className="pb-2.5 border-b border-neutral-800/80 mb-1 flex items-center justify-between gap-3">
        <h2 className="text-[10px] uppercase tracking-widest text-neutral-400 font-semibold">
          Sync Logs
        </h2>

        <div className="flex items-center gap-4 text-[10px] font-mono uppercase tracking-wider font-semibold">
          <button
            type="button"
            onClick={() => setFilter('all')}
            aria-pressed={filter === 'all'}
            className={`transition-colors cursor-pointer ${
              filter === 'all' ? 'text-white' : 'text-neutral-500 hover:text-neutral-300'
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setFilter('errors')}
            aria-pressed={filter === 'errors'}
            className={`transition-colors cursor-pointer ${
              filter === 'errors'
                ? 'text-[#f87171]'
                : errorCount > 0
                  ? 'text-[#f87171]/70 hover:text-[#f87171]'
                  : 'text-neutral-500 hover:text-neutral-300'
            }`}
          >
            Errors{errorCount > 0 ? ` ${errorCount}` : ''}
          </button>
        </div>
      </div>

      {error ? (
        <p className="mt-4 border-l-2 border-[#f87171] pl-3 font-mono text-[11px] text-[#f87171] leading-relaxed">
          {error}
        </p>
      ) : (
        <div className="flex-1 overflow-y-auto max-h-[420px] custom-scrollbar">
          {visibleLogs.length === 0 ? (
            <div className="py-4 text-xs font-mono text-neutral-600">
              {filter === 'errors' ? 'No errors' : 'No logs'}
            </div>
          ) : (
            <ul className="divide-y divide-neutral-900">
              {visibleLogs.map((log) => {
                const isOk = log.status === 'SUCCESS';
                return (
                  <li key={log.id} className="py-3 flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-mono text-neutral-200 truncate">
                        <span className="font-semibold">{log.operation_type}</span>
                        <span className="text-neutral-700 mx-1.5">&middot;</span>
                        <span className="text-neutral-400">{log.table_name}</span>
                      </span>
                      <span
                        className={`text-[10px] font-mono uppercase tracking-wider font-semibold shrink-0 ${
                          isOk ? 'text-[#4ade80]' : 'text-[#f87171]'
                        }`}
                      >
                        {log.status}
                      </span>
                    </div>

                    <div className="text-[10px] font-mono tabular-nums flex items-center justify-between gap-3">
                      {log.record_id ? (
                        <span className="text-neutral-500 truncate" title={log.record_id}>
                          {log.record_id}
                        </span>
                      ) : (
                        <span />
                      )}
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
                        className={`text-[11px] font-mono mt-0.5 leading-relaxed break-words ${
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
