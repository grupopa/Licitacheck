export default function MonitoringLoading() {
  return (
    <div className="space-y-4 p-4 lg:p-6">
      {/* Header skeleton */}
      <div className="space-y-2">
        <div className="h-4 w-24 animate-pulse rounded bg-neutral-50" />
        <div className="h-7 w-72 animate-pulse rounded bg-neutral-50" />
        <div className="h-4 w-80 animate-pulse rounded bg-neutral-50" />
      </div>

      {/* Cards skeleton */}
      <div className="grid gap-4 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="h-36 animate-pulse rounded-2xl border border-neutral-200 bg-white" />
        ))}
      </div>
    </div>
  );
}
