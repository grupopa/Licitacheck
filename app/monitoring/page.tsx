import { MonitoringList } from "@/components/monitoring/monitoring-list";

export const dynamic = "force-dynamic";

export default function MonitoringPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <MonitoringList />
    </div>
  );
}
