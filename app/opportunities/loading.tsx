export default function OpportunitiesLoading() {
  return (
    <div className="space-y-4 p-4 lg:p-6">
      <div className="grid gap-4 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, columnIndex) => (
          <div key={columnIndex} className="rounded-2xl border border-white/10 bg-[#0B1220]/80 p-4">
            <div className="h-4 w-28 animate-pulse rounded bg-white/10" />
            <div className="mt-4 space-y-3">
              {Array.from({ length: 3 }).map((__, cardIndex) => (
                <div key={cardIndex} className="rounded-2xl border border-white/10 bg-[#111827]/80 p-3">
                  <div className="h-3 w-16 animate-pulse rounded bg-white/10" />
                  <div className="mt-3 h-4 w-11/12 animate-pulse rounded bg-white/10" />
                  <div className="mt-2 h-4 w-8/12 animate-pulse rounded bg-white/10" />
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <div className="h-10 animate-pulse rounded bg-white/10" />
                    <div className="h-10 animate-pulse rounded bg-white/10" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
