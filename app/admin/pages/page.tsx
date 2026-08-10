import Link from "next/link";

import { AdminInternalContentConsole } from "@/components/admin/admin-internal-content-console";
import { AdminPagesConsole } from "@/components/admin/admin-pages-console";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { Button } from "@/components/ui/button";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";
import { getInternalContent } from "@/server/admin/internal-content-service";
import { listManagedPagesForAdmin } from "@/server/admin/managed-page-service";

export const dynamic = "force-dynamic";

export default async function AdminPagesPage() {
  await requireAdminPortalPageAccess("/admin/pages", "PAGES_EDIT");
  const [pages, internalContent] = await Promise.all([
    listManagedPagesForAdmin(),
    getInternalContent()
  ]);

  return (
    <div className="admin-page">
      <Breadcrumb
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Editor de páginas" }
        ]}
        className="mb-3"
      />
      <section className="hero-panel px-7 py-7">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="panel-label">CMS Admin</p>
            <h1 className="mt-2 text-3xl font-semibold md:text-[38px]">Editor de páginas e telas</h1>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              Edite páginas públicas e textos internos do Workspace sem deploy.
            </p>
          </div>
          <Button asChild variant="outline">
            <Link href="/admin">Voltar ao Admin</Link>
          </Button>
        </div>
      </section>

      <AdminInternalContentConsole initialContent={internalContent} />
      <AdminPagesConsole initialPages={pages} />
    </div>
  );
}
