export default function AnalysesLoading() {
  return (
    <div className="space-y-4 p-4 lg:p-6">
      {/* Header skeleton */}
      <div className="space-y-2">
        <div className="h-4 w-16 animate-pulse rounded bg-white/10" />
        <div className="h-7 w-64 animate-pulse rounded bg-white/10" />
        <div className="h-4 w-96 animate-pulse rounded bg-white/10" />
      </div>

      {/* Metric cards skeleton */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-24 animate-pulse rounded-2xl border border-white/10 bg-[#0B1220]" />
        ))}
      </div>

      {/* List skeleton */}
      <div className="rounded-2xl border border-white/10 bg-[#0B1220] p-5">
        <div className="h-5 w-40 animate-pulse rounded bg-white/10" />
        <div className="mt-4 space-y-3">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="h-24 animate-pulse rounded-2xl border border-white/10 bg-[#111827]" />
          ))}
        </div>
      </div>
    </div>
  );
}
