import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardLoading() {
  return (
    <div className="space-y-6">
      <div className="hero-panel px-7 py-7">
        <Skeleton className="h-3 w-28 rounded-full" />
        <Skeleton className="mt-4 h-11 w-96 max-w-full" />
        <Skeleton className="mt-3 h-5 w-[32rem] max-w-full" />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Skeleton className="h-48 rounded-[30px]" />
        <Skeleton className="h-48 rounded-[30px]" />
        <Skeleton className="h-48 rounded-[30px]" />
        <Skeleton className="h-48 rounded-[30px]" />
      </div>

      <div className="surface-strong p-7">
        <div className="mb-6 flex items-center justify-between">
          <div className="space-y-3">
            <Skeleton className="h-3 w-24 rounded-full" />
            <Skeleton className="h-8 w-56" />
          </div>
          <Skeleton className="h-11 w-36 rounded-full" />
        </div>
        <div className="space-y-3">
          <Skeleton className="h-14 rounded-2xl" />
          <Skeleton className="h-14 rounded-2xl" />
          <Skeleton className="h-14 rounded-2xl" />
          <Skeleton className="h-14 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}
