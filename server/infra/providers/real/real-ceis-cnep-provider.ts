import type {
  CeisCnepProvider,
  PublicSourceResult
} from "@/server/infra/providers/interfaces/procurement-providers";
import { logger } from "@/server/infra/logging/logger";
import { fetchJson } from "@/server/infra/providers/shared/http-client";

type SanctionRecord = {
  dataInicioSancao?: string;
  dataFimSancao?: string;
  orgaoSancionador?: {
    nome?: string;
    esfera?: string;
    poder?: string;
  };
  tipoSancao?: {
    descricaoResumida?: string;
    descricaoPortal?: string;
  };
};

type Dependencies = {
  apiToken: string;
};

export class RealCeisCnepProvider implements CeisCnepProvider {
  private providerLogger = logger.child({
    scope: "real-ceis-cnep-provider"
  });

  constructor(private readonly dependencies: Dependencies) {}

  async getSanctions(cnpj: string): Promise<PublicSourceResult> {
    const normalized = cnpj.replace(/\D/g, "");

    try {
      const [ceis, cnep] = await Promise.all([
        this.getSanctionsByEndpoint("https://api.portaldatransparencia.gov.br/api-de-dados/ceis", normalized),
        this.getSanctionsByEndpoint("https://api.portaldatransparencia.gov.br/api-de-dados/cnep", normalized)
      ]);

      const totalRecords = ceis.length + cnep.length;
      const activeRecords = [...ceis, ...cnep].filter((item) => isActiveSanction(item)).length;

      if (totalRecords === 0) {
        return {
          source: "CEIS_CNEP",
          status: "CLEAR",
          summary: "Nenhuma sanção foi localizada na consulta oficial CEIS/CNEP.",
          findings: ["A consulta oficial não retornou sanções para o CNPJ informado."],
          details: {
            officialSource: "https://api.portaldatransparencia.gov.br/",
            ceisRecords: 0,
            cnepRecords: 0
          }
        };
      }

      return {
        source: "CEIS_CNEP",
        status: activeRecords > 0 ? "RESTRICTED" : "ALERT",
        summary:
          activeRecords > 0
            ? "Foram localizadas sanções com vigência aparente na consulta oficial CEIS/CNEP."
            : "Foram localizados registros históricos de sanções na consulta oficial CEIS/CNEP.",
        findings: [...formatSanctionFindings("CEIS", ceis), ...formatSanctionFindings("CNEP", cnep)],
        details: {
          officialSource: "https://api.portaldatransparencia.gov.br/",
          ceisRecords: ceis.length,
          cnepRecords: cnep.length,
          activeRecords
        }
      };
    } catch (error) {
      this.providerLogger.warn("Official CEIS/CNEP lookup failed.", {
        cnpj: normalized,
        error
      });

      return {
        source: "CEIS_CNEP",
        status: "MANUAL_REVIEW",
        summary:
          "A consulta oficial CEIS/CNEP não pôde ser concluída automaticamente. Requer revisão manual.",
        findings: [
          "A integração oficial retornou erro ou indisponibilidade temporária.",
          "Verifique o token da API do Portal da Transparência e repita a consulta."
        ],
        details: {
          officialSource: "https://api.portaldatransparencia.gov.br/"
        }
      };
    }
  }

  private async getSanctionsByEndpoint(url: string, cnpj: string) {
    const query = `${url}?codigoSancionado=${cnpj}&pagina=1`;

    return fetchJson<SanctionRecord[]>(query, {
      provider: "portal-transparencia",
      headers: {
        accept: "*/*",
        "chave-api-dados": this.dependencies.apiToken
      }
    });
  }
}

function isActiveSanction(item: SanctionRecord) {
  if (!item.dataFimSancao) {
    return true;
  }

  const end = parsePortalDate(item.dataFimSancao);

  if (!end) {
    return true;
  }

  return end >= startOfToday();
}

function parsePortalDate(value?: string) {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);

  if (!Number.isNaN(parsed.getTime())) {
    return parsed;
  }

  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);

  if (!match) {
    return null;
  }

  return new Date(`${match[3]}-${match[2]}-${match[1]}T00:00:00.000Z`);
}

function startOfToday() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function formatSanctionFindings(origin: "CEIS" | "CNEP", records: SanctionRecord[]) {
  if (records.length === 0) {
    return [`Nenhum registro foi retornado para ${origin}.`];
  }

  return records.slice(0, 3).map((record) => {
    const sanction =
      record.tipoSancao?.descricaoResumida ??
      record.tipoSancao?.descricaoPortal ??
      "Sanção sem descrição detalhada";
    const agency = record.orgaoSancionador?.nome ?? "Órgão não informado";
    const start = record.dataInicioSancao ?? "Data inicial não informada";
    const end = record.dataFimSancao ?? "Sem data final informada";

    return `${origin}: ${sanction}. Órgão: ${agency}. Início: ${start}. Fim: ${end}.`;
  });
}
