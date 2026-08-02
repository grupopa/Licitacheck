import { formatCnpj } from "@/lib/cnpj";
import type {
  CompanyProfileResult,
  PncpProvider,
  PublicSourceResult
} from "@/server/infra/providers/interfaces/procurement-providers";
import { logger } from "@/server/infra/logging/logger";
import { fetchJson } from "@/server/infra/providers/shared/http-client";

type PncpSupplierResponse = {
  resultado: Array<{
    ativo: boolean;
    cnpj: string;
    codigoCnae?: number;
    nomeCnae?: string;
    nomeMunicipio?: string;
    naturezaJuridicaId?: number;
    naturezaJuridicaNome?: string;
    porteEmpresaId?: number;
    porteEmpresaNome?: string;
    nomeRazaoSocialFornecedor: string;
    habilitadoLicitar?: boolean;
    ufSigla?: string;
  }>;
  totalRegistros: number;
  totalPaginas: number;
  paginasRestantes: number;
};

type Dependencies = {
  fallbackProvider?: PncpProvider;
};

export class RealPncpProvider implements PncpProvider {
  private providerLogger = logger.child({
    scope: "real-pncp-provider"
  });

  constructor(private readonly dependencies: Dependencies = {}) {}

  async getCompanyProfile(cnpj: string): Promise<CompanyProfileResult | null> {
    const supplier = await this.getSupplier(cnpj);

    if (!supplier) {
      return this.dependencies.fallbackProvider?.getCompanyProfile(cnpj) ?? null;
    }

    const formattedCnpj = formatCnpj(supplier.cnpj);
    const registrationStatus = supplier.ativo
      ? supplier.habilitadoLicitar === false
        ? "Cadastro oficial localizado com alerta de habilitação"
        : "Cadastro oficial ativo"
      : "Cadastro oficial inativo";
    const redFlags =
      supplier.habilitadoLicitar === false
        ? ["Cadastro oficial indica empresa não habilitada a licitar na consulta atual."]
        : [];

    return {
      cnpj: formattedCnpj,
      companyName: supplier.nomeRazaoSocialFornecedor,
      tradeName: supplier.nomeRazaoSocialFornecedor,
      legalNature: supplier.naturezaJuridicaNome,
      primaryActivity: supplier.nomeCnae,
      registrationStatus,
      address: [supplier.nomeMunicipio, supplier.ufSigla].filter(Boolean).join("/"),
      riskSummary:
        redFlags.length > 0
          ? "Cadastro oficial localizado com alerta de habilitação para revisão."
          : "Cadastro oficial localizado em base pública do Compras.gov.br.",
      redFlags
    };
  }

  async getCompanyHistory(cnpj: string): Promise<PublicSourceResult> {
    const supplier = await this.getSupplier(cnpj);

    if (!supplier) {
      return (
        (await this.dependencies.fallbackProvider?.getCompanyHistory(cnpj)) ?? {
          source: "PNCP",
          status: "NOT_FOUND",
          summary: "CNPJ não localizado na consulta pública oficial do Compras.gov.br.",
          findings: ["Nenhum fornecedor foi retornado para o CNPJ informado."],
          details: {
            officialSource: "https://dadosabertos.compras.gov.br/modulo-fornecedor/1_consultarFornecedor"
          }
        }
      );
    }

    return {
      source: "PNCP",
      status: supplier.habilitadoLicitar === false ? "ALERT" : "CLEAR",
      summary:
        supplier.habilitadoLicitar === false
          ? "Fornecedor localizado em base pública oficial com alerta de habilitação a licitar."
          : "Fornecedor localizado em base pública oficial do Compras.gov.br com cadastro ativo.",
      findings: [
        `Razão social oficial localizada: ${supplier.nomeRazaoSocialFornecedor}.`,
        supplier.nomeCnae
          ? `Atividade principal identificada: ${supplier.nomeCnae}.`
          : "Atividade principal não informada na resposta pública.",
        [supplier.nomeMunicipio, supplier.ufSigla].filter(Boolean).length > 0
          ? `Município/UF identificado: ${[supplier.nomeMunicipio, supplier.ufSigla]
              .filter(Boolean)
              .join("/")}.`
          : "Município/UF não informado na resposta pública."
      ],
      details: {
        officialSource: "https://dadosabertos.compras.gov.br/modulo-fornecedor/1_consultarFornecedor",
        supplier
      }
    };
  }

  private async getSupplier(cnpj: string) {
    const normalized = cnpj.replace(/\D/g, "");
    const url =
      "https://dadosabertos.compras.gov.br/modulo-fornecedor/1_consultarFornecedor" +
      `?pagina=1&tamanhoPagina=10&ativo=true&cnpj=${normalized}`;

    try {
      const response = await fetchJson<PncpSupplierResponse>(url, {
        provider: "pncp"
      });

      return response.resultado[0] ?? null;
    } catch (error) {
      this.providerLogger.warn("PNCP supplier lookup failed, using fallback when available.", {
        cnpj: normalized,
        error
      });
      return null;
    }
  }
}
