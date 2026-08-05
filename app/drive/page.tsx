import { requireCurrentUser } from "@/server/auth/session";
import { DrivePage } from "@/components/drive/drive-page";

export const dynamic = "force-dynamic";

export default async function DriveRoutePage() {
  const user = await requireCurrentUser();
  return <DrivePage />;
}
