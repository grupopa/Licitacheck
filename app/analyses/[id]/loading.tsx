import { Skeleton } from "@/components/ui/skeleton";

export default function AnalysisLoading() {
  return (
    <div className="space-y-6">
      <div className="surface-strong p-7">
        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="space-y-4">
            <Skeleton className="h-3 w-20 rounded-full" />
            <Skeleton className="h-11 w-[30rem] max-w-full" />
            <Skeleton className="h-5 w-[28rem] max-w-full" />
          </div>
          <div className="grid gap-3 rounded-[28px] border border-white/60 p-5">
            <Skeleton className="h-10 rounded-2xl" />
            <Skeleton className="h-10 rounded-2xl" />
            <Skeleton className="h-10 rounded-2xl" />
          </div>
        </div>
      </div>

      <div className="surface-strong p-7">
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-11 w-36 rounded-[18px]" />
          <Skeleton className="h-11 w-36 rounded-[18px]" />
          <Skeleton className="h-11 w-36 rounded-[18px]" />
          <Skeleton className="h-11 w-36 rounded-[18px]" />
        </div>
        <div className="mt-6 grid gap-4 xl:grid-cols-4">
          <Skeleton className="h-36 rounded-[28px]" />
          <Skeleton className="h-36 rounded-[28px]" />
          <Skeleton className="h-36 rounded-[28px]" />
          <Skeleton className="h-36 rounded-[28px]" />
        </div>
        <Skeleton className="mt-6 h-[360px] rounded-[28px]" />
      </div>
    </div>
  );
}
