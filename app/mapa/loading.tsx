export default function MapaLoading() {
  return (
    <div className="space-y-4 p-4 lg:p-6">
      {/* Metric cards skeleton */}
      <div className="grid gap-4 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-20 animate-pulse rounded-2xl border border-border/20 bg-background" />
        ))}
      </div>

      {/* Map + sidebar skeleton */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 h-[560px] animate-pulse rounded-2xl border border-border/20 bg-background" />
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="h-20 animate-pulse rounded-2xl border border-border/20 bg-background" />
          ))}
        </div>
      </div>
    </div>
  );
}
