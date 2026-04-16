import Link from "next/link";

import { AdminPagesConsole } from "@/components/admin/admin-pages-console";
import { Button } from "@/components/ui/button";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";
import { listManagedPagesForAdmin } from "@/server/admin/managed-page-service";

export const dynamic = "force-dynamic";

export default async function AdminPagesPage() {
  await requireAdminPortalPageAccess("/admin/pages", "PAGES_EDIT");
  const pages = await listManagedPagesForAdmin();

  return (
    <div className="space-y-5">
      <section className="hero-panel px-7 py-7">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="panel-label">CMS Admin</p>
            <h1 className="mt-2 text-3xl font-semibold md:text-[38px]">Editor HTML de páginas</h1>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              Publique conteúdo HTML das páginas principais sem deploy, com controle de rascunho e
              publicação.
            </p>
          </div>
          <Button asChild variant="outline">
            <Link href="/admin">Voltar ao Admin</Link>
          </Button>
        </div>
      </section>

      <AdminPagesConsole initialPages={pages} />
    </div>
  );
}
