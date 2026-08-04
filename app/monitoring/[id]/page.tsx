import { MonitoringDetail } from "@/components/monitoring/monitoring-detail";

export const dynamic = "force-dynamic";

export default async function MonitoringDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <MonitoringDetail monitoringId={id} />
    </div>
  );
}
