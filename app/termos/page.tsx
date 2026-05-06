import type { Route } from "next";
import { redirect } from "next/navigation";

export default function LegacyTermsRedirectPage() {
  redirect("/termos-de-uso" as Route);
}
