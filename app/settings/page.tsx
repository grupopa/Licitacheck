import { requireCurrentUser } from "@/server/auth/session";
import { SettingsPage } from "@/components/settings/settings-page";

export default async function SettingsRoute() {
  await requireCurrentUser();
  return <SettingsPage />;
}
