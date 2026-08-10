import { requireCurrentUser } from "@/server/auth/session";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { DrivePage } from "@/components/drive/drive-page";

export const dynamic = "force-dynamic";

export default async function DriveRoutePage() {
  const user = await requireCurrentUser();
  return (
    <>
      <Breadcrumb
        items={[
          { label: "Drive", href: "/drive" }
        ]}
        className="mb-3"
      />
      <DrivePage />
    </>
  );
}
