import { NotificationsCenter } from "@/components/notifications/notifications-center";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  await requireCurrentUser();

  return (
    <>
      <Breadcrumb
        items={[
          { label: "Notificações", href: "/notifications" }
        ]}
        className="mb-3"
      />
      <NotificationsCenter />
    </>
  );
}
