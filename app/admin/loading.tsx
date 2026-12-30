export default function AdminLoading() {
  return (
    <div className="w-full space-y-10 animate-pulse">
      {/* Sync skeleton */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <div className="h-2.5 w-12 bg-neutral-900" />
          <div className="h-2.5 w-16 bg-neutral-900" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 border-y border-neutral-800/80 sm:divide-x divide-neutral-800/80">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="py-4 sm:px-4 first:sm:pl-0 last:sm:pr-0 space-y-2">
              <div className="h-2 w-14 bg-neutral-900" />
              <div className="h-5 w-24 bg-neutral-900" />
            </div>
          ))}
        </div>
        <div className="flex gap-2 mt-4">
          <div className="h-8 w-24 bg-neutral-900" />
          <div className="h-8 w-28 bg-neutral-900" />
        </div>
      </section>

      {/* Health skeleton */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <div className="h-2.5 w-14 bg-neutral-900" />
          <div className="h-2.5 w-20 bg-neutral-900" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-neutral-800/80 lg:divide-x divide-neutral-800/80">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="py-4 lg:px-4 first:lg:pl-0 last:lg:pr-0 space-y-2">
              <div className="h-2 w-20 bg-neutral-900" />
              <div className="h-5 w-16 bg-neutral-900" />
            </div>
          ))}
        </div>
      </section>

      {/* Topology + Logs skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 pt-2">
        <div className="space-y-3">
          <div className="h-2.5 w-16 bg-neutral-900" />
          <div className="border-t border-neutral-800/80 divide-y divide-neutral-900">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="py-2.5 flex justify-between">
                <div className="h-3 w-20 bg-neutral-900" />
                <div className="h-3 w-12 bg-neutral-900" />
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-3">
          <div className="h-2.5 w-20 bg-neutral-900" />
          <div className="border-t border-neutral-800/80 divide-y divide-neutral-900">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="py-2.5 flex justify-between">
                <div className="h-3 w-36 bg-neutral-900" />
                <div className="h-3 w-14 bg-neutral-900" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
