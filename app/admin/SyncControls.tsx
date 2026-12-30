'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, Loader2, RefreshCw, Search, X } from 'lucide-react';
import { SegmentedGrid } from '@/app/components/ui/OverlayControls';
import { useDismissableOverlay } from '@/app/hooks/useDismissableOverlay';
import {
  type AdminEntitySearchItem,
  runFullSyncAction,
  runTargetedSyncAction,
  runViewRefreshAction,
  searchAdminEntitiesAction,
} from './actions';

type EntityType = 'battle' | 'emcee' | 'event';
type ActiveAction = 'full' | 'views' | 'targeted' | null;

const ENTITY_OPTIONS: readonly { value: EntityType; label: string }[] = [
  { value: 'battle', label: 'Battle' },
  { value: 'emcee', label: 'Emcee' },
  { value: 'event', label: 'Event' },
];

const PLACEHOLDERS: Record<EntityType, string> = {
  battle: 'Search battle by name/slug or paste UUID (e.g. loonie-vs-tipsy-d)',
  emcee: 'Search emcee by stage name/slug or paste UUID (e.g. loonie)',
  event: 'Search event by name/slug or paste UUID (e.g. ahon-14)',
};

export function SyncControls() {
  const [activeAction, setActiveAction] = useState<ActiveAction>(null);
  const [confirmFullSync, setConfirmFullSync] = useState(false);
  const [entityType, setEntityType] = useState<EntityType>('battle');
  const [identifier, setIdentifier] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Live Supabase search suggestions for targeted sync
  const [suggestions, setSuggestions] = useState<AdminEntitySearchItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const isBusy = activeAction !== null;

  const closeDropdown = useCallback(() => setIsDropdownOpen(false), []);

  useDismissableOverlay({
    isOpen: isDropdownOpen,
    onDismiss: closeDropdown,
    containerRef: searchBoxRef,
    dismissOnEscape: true,
    dismissOnOutsideClick: true,
  });

  // Debounced Supabase search when typing into the targeted sync input
  useEffect(() => {
    const query = identifier.trim();
    if (!isDropdownOpen || query.length < 2) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await searchAdminEntitiesAction(entityType, query);
        if (!cancelled) {
          setSuggestions(res.ok ? res.items : []);
          setActiveIndex(0);
        }
      } catch {
        if (!cancelled) setSuggestions([]);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [entityType, identifier, isDropdownOpen]);

  const handleFullSync = async () => {
    setConfirmFullSync(false);
    setActiveAction('full');
    setFeedback(null);
    try {
      const res = await runFullSyncAction({ publishedOnly: true });
      setFeedback({ ok: res.ok, text: res.message });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Full sync request failed',
      });
    } finally {
      setActiveAction(null);
    }
  };

  const handleRefreshViews = async () => {
    setActiveAction('views');
    setFeedback(null);
    try {
      const res = await runViewRefreshAction();
      setFeedback({ ok: res.ok, text: res.message });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'View refresh request failed',
      });
    } finally {
      setActiveAction(null);
    }
  };

  const handleTargetedSync = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = identifier.trim();
    if (!trimmed || isBusy) return;

    setIsDropdownOpen(false);
    setActiveAction('targeted');
    setFeedback(null);
    try {
      const res = await runTargetedSyncAction(entityType, trimmed);
      setFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        setIdentifier('');
        setSuggestions([]);
      }
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Targeted sync request failed',
      });
    } finally {
      setActiveAction(null);
    }
  };

  const handleSelectSuggestion = (item: AdminEntitySearchItem) => {
    setIdentifier(item.slug || item.id);
    setIsDropdownOpen(false);
    setSuggestions([]);
  };

  const handleEntityTypeChange = (next: EntityType) => {
    setEntityType(next);
    setSuggestions([]);
    setIsDropdownOpen(false);
    setActiveIndex(0);
  };

  const handleInputKeyDown = (ev: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isDropdownOpen || suggestions.length === 0) return;
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      setActiveIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
    } else if (ev.key === 'Enter' && suggestions[activeIndex]) {
      ev.preventDefault();
      handleSelectSuggestion(suggestions[activeIndex]);
    }
  };

  return (
    <div className="mt-5 pt-5 border-t border-neutral-800/80 space-y-5">
      {/* Batch Pipeline Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {!confirmFullSync ? (
            <button
              type="button"
              onClick={() => setConfirmFullSync(true)}
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-none text-[10px] uppercase tracking-wider font-semibold bg-neutral-200 hover:bg-white text-black border border-neutral-200 transition-colors disabled:opacity-45 cursor-pointer focus-visible:outline focus-visible:outline-neutral-500"
            >
              {activeAction === 'full' ? (
                <Loader2 className="w-3 h-3 animate-spin" strokeWidth={2} aria-hidden="true" />
              ) : (
                <RefreshCw className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
              )}
              <span>{activeAction === 'full' ? 'Reconciling...' : 'Full Reconcile Sync'}</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2 bg-[#eab308]/10 border border-[#eab308]/35 rounded-none px-3 py-1.5">
              <span className="text-[11px] text-[#eab308]">
                Reconcile all published records to Neo4j?
              </span>
              <button
                type="button"
                onClick={handleFullSync}
                disabled={isBusy}
                className="px-2.5 py-1 rounded-none text-[10px] uppercase tracking-wider font-semibold bg-[#eab308] hover:bg-[#facc15] text-black transition-colors cursor-pointer"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmFullSync(false)}
                disabled={isBusy}
                className="px-2 py-1 rounded-none text-[10px] uppercase tracking-wider font-semibold text-neutral-400 hover:text-white transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleRefreshViews}
            disabled={isBusy}
            title="Diff-based sync of Battle.view_count and Emcee/Team.total_views from Supabase"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-none text-[10px] uppercase tracking-wider font-semibold bg-neutral-950 hover:bg-neutral-900 text-neutral-200 hover:text-white border border-neutral-800 hover:border-neutral-700 transition-colors disabled:opacity-45 cursor-pointer focus-visible:outline focus-visible:outline-neutral-500"
          >
            {activeAction === 'views' ? (
              <Loader2 className="w-3 h-3 animate-spin" strokeWidth={2} aria-hidden="true" />
            ) : (
              <Eye className="w-3 h-3 text-neutral-400" strokeWidth={2} aria-hidden="true" />
            )}
            <span>{activeAction === 'views' ? 'Refreshing Views...' : 'Refresh View Counts'}</span>
          </button>
        </div>

        <span className="text-[9px] font-mono uppercase tracking-widest text-neutral-500">
          Scope: Published Archive
        </span>
      </div>

      {/* Targeted Record Sync */}
      <div className="pt-4 border-t border-neutral-900 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[9px] uppercase tracking-widest text-neutral-500 font-semibold">
            Targeted Record Sync
          </span>
          <span className="text-[10px] text-neutral-600">
            Search archive or paste any UUID/slug (deleted IDs prune from Neo4j)
          </span>
        </div>

        <form
          onSubmit={handleTargetedSync}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
        >
          <div className="sm:w-52 shrink-0">
            <SegmentedGrid
              options={ENTITY_OPTIONS}
              value={entityType}
              onChange={handleEntityTypeChange}
              cols={3}
              ariaLabel="Targeted sync entity type"
            />
          </div>

          <div ref={searchBoxRef} className="relative flex-1 min-w-0">
            <div className="flex items-center bg-neutral-950 border border-neutral-800 focus-within:border-neutral-600 px-2.5 py-1.5 rounded-none transition-colors">
              <Search
                className="w-3.5 h-3.5 text-neutral-600 mr-2 shrink-0"
                strokeWidth={2}
                aria-hidden="true"
              />
              <input
                type="text"
                value={identifier}
                onChange={(e) => {
                  const val = e.target.value;
                  setIdentifier(val);
                  if (val.trim().length >= 2) {
                    setIsDropdownOpen(true);
                  } else {
                    setIsDropdownOpen(false);
                    setSuggestions([]);
                  }
                }}
                onFocus={() => {
                  if (identifier.trim().length >= 2 && suggestions.length > 0) {
                    setIsDropdownOpen(true);
                  }
                }}
                onKeyDown={handleInputKeyDown}
                disabled={isBusy}
                placeholder={PLACEHOLDERS[entityType]}
                aria-label="Entity identifier or search query"
                className="w-full bg-transparent text-xs font-mono text-neutral-200 placeholder-neutral-600 focus:outline-none"
              />
              {isSearching && (
                <Loader2
                  className="w-3 h-3 text-neutral-500 animate-spin ml-1.5 shrink-0"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              )}
              {identifier && !isSearching && (
                <button
                  type="button"
                  onClick={() => {
                    setIdentifier('');
                    setSuggestions([]);
                    setIsDropdownOpen(false);
                  }}
                  aria-label="Clear identifier"
                  className="ml-1.5 text-neutral-600 hover:text-neutral-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                </button>
              )}
            </div>

            {isDropdownOpen && suggestions.length > 0 && (
              <div
                role="listbox"
                aria-label="Matching archive records"
                className="absolute left-0 right-0 top-full mt-1 z-40 bg-[#0d0d0d] border border-neutral-700 rounded-none shadow-2xl max-h-56 overflow-y-auto divide-y divide-neutral-900"
              >
                {suggestions.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={idx === activeIndex}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(ev) => {
                      ev.preventDefault();
                      handleSelectSuggestion(item);
                    }}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      idx === activeIndex
                        ? 'bg-neutral-800 text-white'
                        : 'text-neutral-300 hover:bg-neutral-900'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{item.label}</div>
                      <div className="text-[10px] font-mono text-neutral-500 truncate">
                        {item.slug ?? item.id}
                        {item.meta ? ` · ${item.meta}` : ''}
                      </div>
                    </div>
                    {item.status && (
                      <span
                        className={`px-1.5 py-0.5 border rounded-none text-[9px] font-mono uppercase shrink-0 ${
                          item.status === 'published'
                            ? 'border-[#4ade80]/30 text-[#4ade80]'
                            : 'border-[#eab308]/30 text-[#eab308]'
                        }`}
                      >
                        {item.status}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={isBusy || !identifier.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-none text-[10px] uppercase tracking-wider font-semibold bg-neutral-800 hover:bg-neutral-700 text-white border border-neutral-700 transition-colors disabled:opacity-40 cursor-pointer shrink-0 focus-visible:outline focus-visible:outline-neutral-500"
          >
            {activeAction === 'targeted' && (
              <Loader2 className="w-3 h-3 animate-spin" strokeWidth={2} aria-hidden="true" />
            )}
            <span>{activeAction === 'targeted' ? 'Syncing...' : 'Sync Record'}</span>
          </button>
        </form>
      </div>

      {/* Action Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-start justify-between gap-3 px-3.5 py-2.5 border rounded-none font-mono text-[11px] leading-relaxed ${
            feedback.ok
              ? 'bg-[#4ade80]/5 border-[#4ade80]/30 text-[#4ade80]'
              : 'bg-[#f87171]/5 border-[#f87171]/30 text-[#f87171]'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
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
