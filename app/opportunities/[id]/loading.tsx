import { WorkspaceHeader, WorkspacePage } from "@/components/workspace/ops-components";

export default function OpportunityDetailLoading() {
  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Decisao"
        title="Carregando analise..."
        description=""
        actions={null}
      />
      <div className="mx-auto max-w-5xl space-y-6 px-2 py-4 sm:px-0">
        <div className="overflow-hidden rounded-3xl border border-[#24324F] bg-[#0B1728] p-5 sm:p-7">
          <div className="grid gap-6 lg:grid-cols-[1fr_290px]">
            <div className="min-h-[260px] space-y-4">
              <div className="flex gap-2">
                <div className="h-10 w-10 animate-pulse rounded-full bg-white/10" />
                <div className="h-6 w-28 animate-pulse rounded-full bg-white/10" />
              </div>
              <div className="h-12 w-64 animate-pulse rounded-xl bg-white/10" />
              <div className="h-16 w-full animate-pulse rounded-xl bg-white/10" />
              <div className="flex gap-2">
                <div className="h-11 w-36 animate-pulse rounded-xl bg-white/10" />
                <div className="h-11 w-40 animate-pulse rounded-xl bg-white/10" />
              </div>
            </div>
            <div className="space-y-3">
              <div className="h-28 animate-pulse rounded-2xl bg-white/10" />
              <div className="h-28 animate-pulse rounded-2xl bg-white/10" />
              <div className="h-28 animate-pulse rounded-2xl bg-white/10" />
            </div>
          </div>
        </div>
      </div>
    </WorkspacePage>
  );
}
