import type { Route } from "next";
import { redirect } from "next/navigation";

export default function LegacyAdminAuditPage() {
  redirect("/admin/logs" as Route);
}
