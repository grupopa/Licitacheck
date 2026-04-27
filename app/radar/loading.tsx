export default function RadarLoading() {
  return (
    <div className="space-y-4 p-4 lg:p-6">
      <div className="rounded-3xl border border-white/10 bg-[#0B1220] p-5">
        <div className="h-5 w-48 animate-pulse rounded bg-white/10" />
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-12 animate-pulse rounded-2xl bg-white/10" />
          ))}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {Array.from({ length: 9 }).map((_, index) => (
          <div key={index} className="h-44 animate-pulse rounded-2xl border border-white/10 bg-[#111827]" />
        ))}
      </div>
    </div>
  );
}
