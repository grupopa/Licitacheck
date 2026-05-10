import { redirect } from "next/navigation";

import { DEFAULT_DASHBOARD_PATH } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default function HomePage() {
  redirect(DEFAULT_DASHBOARD_PATH);
}
