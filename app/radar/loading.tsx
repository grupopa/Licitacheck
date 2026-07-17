export default function RadarLoading() {
  return (
    <div className="space-y-4 p-4 lg:p-6">
      <div className="rounded-3xl border border-neutral-200 bg-neutral-100 p-5">
        <div className="h-5 w-48 animate-pulse rounded bg-neutral-50" />
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-12 animate-pulse rounded-2xl bg-neutral-50" />
          ))}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {Array.from({ length: 9 }).map((_, index) => (
          <div key={index} className="h-44 animate-pulse rounded-2xl border border-neutral-200 bg-white" />
        ))}
      </div>
    </div>
  );
}
