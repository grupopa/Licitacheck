import type { Route } from "next";
import { redirect } from "next/navigation";

export default function LegacyAdminTeamPage() {
  redirect("/admin/usuarios" as Route);
}
