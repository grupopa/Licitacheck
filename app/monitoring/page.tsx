import { MonitoringList } from "@/components/monitoring/monitoring-list";
import { Breadcrumb } from "@/components/navigation/breadcrumb";

export const dynamic = "force-dynamic";

export default function MonitoringPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <Breadcrumb items={[{ label: "Monitoramento", href: "/monitoring" }]} className="mb-4" />
      <MonitoringList />
    </div>
  );
}
