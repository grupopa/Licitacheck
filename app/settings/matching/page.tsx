import { requireCurrentUser } from "@/server/auth/session";
import { BusinessProfileMatchingPanel } from "@/components/radar/business-profile-matching-panel";
import { Breadcrumb } from "@/components/navigation/breadcrumb";

export default async function MatchingSettingsRoute() {
  await requireCurrentUser();

  return (
    <div className="bg-background rounded-xl border border-border shadow-sm p-6">
      <Breadcrumb
        items={[
          { label: "Configurações", href: "/settings" },
          { label: "Perfil de match" }
        ]}
        className="mb-3"
      />
      <BusinessProfileMatchingPanel />
    </div>
  );
}
