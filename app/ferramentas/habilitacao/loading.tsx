export default function Loading() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-64 animate-pulse rounded bg-muted/50" />
      <div className="animate-pulse rounded-2xl border border-border/20 bg-card p-6">
        <div className="h-64 w-full rounded-lg bg-muted/30" />
      </div>
    </div>
  );
}
