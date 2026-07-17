export default function Loading() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-64 animate-pulse rounded bg-neutral-50" />
      <div className="animate-pulse rounded-2xl border border-neutral-200/20 bg-white p-6">
        <div className="h-64 w-full rounded-lg bg-neutral-50" />
      </div>
    </div>
  );
}
