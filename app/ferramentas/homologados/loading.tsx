export default function Loading() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-64 animate-pulse rounded bg-neutral-50" />
      <div className="animate-pulse rounded-2xl border border-neutral-200/20 bg-white p-6">
        <div className="space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-12 rounded-lg bg-neutral-50" />
          ))}
        </div>
      </div>
    </div>
  );
}
