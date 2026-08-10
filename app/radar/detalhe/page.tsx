import { RadarOpportunityDetailPage } from "@/components/radar/radar-opportunity-detail-page";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function RadarDetailPage() {
  await requireCurrentUser();

  return (
    <>
      <Breadcrumb
        items={[
          { label: "Radar", href: "/radar" },
          { label: "Detalhe da oportunidade" }
        ]}
        className="mb-3"
      />
      <RadarOpportunityDetailPage />
    </>
  );
}

