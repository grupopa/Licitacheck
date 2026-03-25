import { NotificationsCenter } from "@/components/notifications/notifications-center";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  await requireCurrentUser();

  return <NotificationsCenter />;
}
