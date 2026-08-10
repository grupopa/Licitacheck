import { requireCurrentUser } from "@/server/auth/session";
import { BusinessProfileMatchingPanel } from "@/components/radar/business-profile-matching-panel";

export default async function MatchingSettingsRoute() {
  await requireCurrentUser();

  return (
    <div className="bg-background rounded-xl border border-border shadow-sm p-6">
      <BusinessProfileMatchingPanel />
    </div>
  );
}
