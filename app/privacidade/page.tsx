import type { Route } from "next";
import { redirect } from "next/navigation";

export default function LegacyPrivacyRedirectPage() {
  redirect("/politica-de-privacidade" as Route);
}
