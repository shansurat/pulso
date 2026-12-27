import type { SyncLogRow } from '../actions';
import { formatRelativeTime } from './formatTime';

export function SyncLogsCard({ logs }: { logs: SyncLogRow[] }) {
  return (
    <div className="bg-white/[0.02] border border-white/5 rounded-xl p-6 flex flex-col h-full">
      <h2 className="text-sm font-medium text-[#A3A3A3] uppercase tracking-wider mb-4">
        Recent Sync Logs
      </h2>
      <div className="flex-1 overflow-y-auto max-h-[400px] pr-2">
        {logs.length === 0 ? (
          <p className="text-sm text-[#888888]">No sync logs found.</p>
        ) : (
          <ul className="space-y-3">
            {logs.map((log) => (
              <li
                key={log.id}
                className="text-sm bg-white/[0.01] border border-white/5 p-3 rounded-lg flex flex-col gap-1"
              >
                <div className="flex justify-between items-start">
                  <span className="font-medium text-[#EFEFEF]">
                    {log.operation_type} <span className="text-[#A3A3A3]">on</span> {log.table_name}
                  </span>
                  <span
                    className={`text-xs px-2 py-1 rounded-full ${
                      log.status === 'SUCCESS'
                        ? 'bg-green-950/30 text-green-400'
                        : 'bg-red-950/30 text-red-400'
                    }`}
                  >
                    {log.status}
                  </span>
                </div>
                <div className="text-xs text-[#888888] flex justify-between">
                  <span>
                    {log.record_id ? `Record: ${log.record_id.slice(0, 8)}...` : 'Batch / All records'}
                  </span>
                  <span>{formatRelativeTime(log.created_at)}</span>
                </div>
                {log.error_message && (
                  <p
                    className={`text-xs mt-1 ${
                      log.status === 'SUCCESS' ? 'text-[#888888]' : 'text-red-400'
                    }`}
                  >
                    {log.error_message}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
