import { AdminCompaniesManager } from "@/components/admin/admin-companies-manager";
import { listAdminCompanies } from "@/server/admin/admin-control-query-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminCompaniesPage() {
  await requireAdminPortalPageAccess("/admin/empresas", "TEAM_MANAGE");
  const companies = await listAdminCompanies();
  const initialCompanies = companies.map((company) => ({
    id: company.id,
    cnpj: company.cnpj,
    companyName: company.companyName,
    tradeName: company.tradeName,
    primaryCnaeCode: company.primaryCnaeCode,
    primaryCnaeDescription: company.primaryCnaeDescription,
    secondaryCnaeCodes: company.secondaryCnaeCodes,
    secondaryCnaeDescriptions: company.secondaryCnaeDescriptions,
    keywordHints: company.keywordHints,
    user: {
      id: company.user.id,
      name: company.user.name,
      email: company.user.email
    },
    updatedAt: company.updatedAt.toISOString()
  }));

  return (
    <section className="space-y-5">
      <div className="rounded-[24px] border border-[#D7DEEA] bg-white px-6 py-6">
        <p className="panel-label">Base de clientes</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Empresas</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Gestão de CNPJ, CNAE e vínculo operacional por usuário responsável.
        </p>
      </div>
      <AdminCompaniesManager initialCompanies={initialCompanies} />
    </section>
  );
}
