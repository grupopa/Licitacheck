export default function AdminLoading() {
  return (
    <div className="space-y-4 p-5">
      <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-background" />
      <div className="grid gap-4 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-background" />
        ))}
      </div>
    </div>
  );
}
