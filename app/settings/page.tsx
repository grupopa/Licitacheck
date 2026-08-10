import { requireCurrentUser } from "@/server/auth/session";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { SettingsPage } from "@/components/settings/settings-page";

export default async function SettingsRoute() {
  await requireCurrentUser();
  return (
    <>
      <Breadcrumb
        items={[
          { label: "Configurações", href: "/settings" }
        ]}
        className="mb-3"
      />
      <SettingsPage />
    </>
  );
}
