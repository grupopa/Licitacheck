export default function Loading() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-64 animate-pulse rounded bg-muted" />
      <div className="animate-pulse rounded-2xl border border-border/20 bg-background p-6">
        <div className="h-48 w-full rounded-lg bg-muted" />
      </div>
    </div>
  );
}
