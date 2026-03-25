import { RadarOpportunityDetailPage } from "@/components/radar/radar-opportunity-detail-page";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function RadarDetailPage() {
  await requireCurrentUser();

  return <RadarOpportunityDetailPage />;
}

