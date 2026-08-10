/**
 * Perfil de Órgão Comprador
 *
 * GET /radar/orgao/[cnpj]
 * Mostra: perfil de gastos 3 anos, principais categorias,
 * contratos históricos e detalhes de despesas.
 */

import { requireCurrentUser } from "@/server/auth/session";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { OrgProfilePage } from "@/components/radar/org-profile-page";

export const dynamic = "force-dynamic";

export default async function OrgaoPage({
  params,
}: {
  params: Promise<{ cnpj: string }>;
}) {
  await requireCurrentUser();
  const { cnpj } = await params;
  const limpo = cnpj.replace(/\D/g, "");

  return (
    <>
      <Breadcrumb
        items={[
          { label: "Radar", href: "/radar" },
          { label: "Perfil do órgão" }
        ]}
        className="mb-3"
      />
      <OrgProfilePage cnpj={limpo} />
    </>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ cnpj: string }> }) {
  const { cnpj } = await params;
  const limpo = cnpj.replace(/\D/g, "");
  const formatado = limpo.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return {
    title: `Perfil do Órgão ${formatado} | LicitaCheck`,
    description: "Perfil completo de órgão comprador: gastos, contratos, categorias de compra.",
  };
}
