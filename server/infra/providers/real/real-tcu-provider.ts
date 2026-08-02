import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/infra/logging/logger";
import type {
  PublicSourceResult,
  TcuProvider
} from "@/server/infra/providers/interfaces/procurement-providers";

type TcuCertificateRecord = {
  emissor?: string | null;
  tipo?: string | null;
  dataHoraEmissao?: string | null;
  descricao?: string | null;
  situacao?: string | null;
  observacao?: string | null;
  linkConsultaManual?: string | null;
  tempoGeracao?: number | null;
};

type TcuCertificateResponse = {
  razaoSocial?: string | null;
  nomeFantasia?: string | null;
  cnpj?: string | null;
  uf?: string | null;
  certidoes?: TcuCertificateRecord[];
  certidaoPDF?: string | null;
  seCnpjEncontradoNaBaseTcu?: boolean;
  dataHoraGeracaoInMillis?: number | null;
};

const TCU_PUBLIC_ENDPOINT =
  "https://certidoes-apf.apps.tcu.gov.br/api/rest/publico/certidoes";

export function mapTcuResponseToPublicSource(
  payload: TcuCertificateResponse
): PublicSourceResult {
  if (!payload.seCnpjEncontradoNaBaseTcu) {
    return {
      source: "TCU",
      status: "NOT_FOUND",
      summary:
        "O CNPJ informado não foi localizado na consulta pública oficial do TCU.",
      findings: [
        "A base consultada pelo TCU não retornou cadastro válido para o CNPJ informado.",
        "Confira a numeração do CNPJ antes de concluir a análise."
      ],
      details: {
        officialSource: TCU_PUBLIC_ENDPOINT,
        foundInTcuBase: false
      }
    };
  }

  const tcuCertificate =
    payload.certidoes?.find((item) => item.emissor?.toUpperCase() === "TCU") ?? null;

  if (!tcuCertificate) {
    return {
      source: "TCU",
      status: "MANUAL_REVIEW",
      summary:
        "A consulta oficial do TCU não retornou a certidão esperada para análise automática.",
      findings: [
        "A resposta pública não trouxe o registro principal do TCU para interpretação automática.",
        "Recomenda-se abrir a certidão consolidada no portal oficial para conferência."
      ],
      details: {
        officialSource: TCU_PUBLIC_ENDPOINT,
        foundInTcuBase: true,
        rawResponse: payload
      }
    };
  }

  const normalizedSituation = (tcuCertificate.situacao ?? "").trim().toUpperCase();
  const hasRestriction =
    normalizedSituation.length > 0 && normalizedSituation !== "NADA_CONSTA";
  const manualLink = tcuCertificate.linkConsultaManual ?? "https://certidoes-apf.apps.tcu.gov.br/";

  return {
    source: "TCU",
    status: hasRestriction ? "ALERT" : "CLEAR",
    summary: hasRestriction
      ? "A certidão consolidada oficial do TCU retornou ocorrência que exige revisão manual da situação do fornecedor."
      : "A certidão consolidada oficial do TCU foi emitida sem ocorrência na certidão de licitantes inidôneos.",
    findings: [
      `Situação informada pelo TCU: ${tcuCertificate.situacao ?? "não informada"}.`,
      tcuCertificate.descricao
        ? `Certidão consultada: ${tcuCertificate.descricao}.`
        : "A descrição da certidão não foi informada na resposta pública.",
      tcuCertificate.dataHoraEmissao
        ? `Emissão registrada em ${tcuCertificate.dataHoraEmissao}.`
        : "A data de emissão não foi informada na resposta pública.",
      tcuCertificate.observacao
        ? `Observação do TCU: ${tcuCertificate.observacao}.`
        : "Consulta manual adicional pode ser feita pelo link oficial do TCU."
    ],
    details: {
      officialSource: TCU_PUBLIC_ENDPOINT,
      manualLink,
      situation: tcuCertificate.situacao,
      emissionDateTime: tcuCertificate.dataHoraEmissao,
      generationTimeMs: tcuCertificate.tempoGeracao ?? null,
      rawResponse: payload
    }
  };
}

export class RealTcuProvider implements TcuProvider {
  private providerLogger = logger.child({
    scope: "real-tcu-provider"
  });

  async getRestrictions(cnpj: string): Promise<PublicSourceResult> {
    const normalized = cnpj.replace(/\D/g, "");
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      serverEnv.PROCUREMENT_HTTP_TIMEOUT_MS
    );

    try {
      const response = await fetch(`${TCU_PUBLIC_ENDPOINT}/${normalized}`, {
        headers: {
          accept: "application/json"
        },
        cache: "no-store",
        signal: controller.signal
      });

      if (response.status === 412) {
        return {
          source: "TCU",
          status: "NOT_FOUND",
          summary:
            "A consulta oficial do TCU rejeitou o CNPJ informado e não retornou certidão consolidada.",
          findings: [
            "O TCU respondeu com validação negativa para o CNPJ consultado.",
            "Confirme o CNPJ informado antes de concluir a análise."
          ],
          details: {
            officialSource: TCU_PUBLIC_ENDPOINT,
            httpStatus: 412
          }
        };
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const payload = (await response.json()) as TcuCertificateResponse;
      return mapTcuResponseToPublicSource(payload);
    } catch (error) {
      this.providerLogger.warn("Official TCU lookup failed.", {
        cnpj: normalized,
        error
      });

      return {
        source: "TCU",
        status: "MANUAL_REVIEW",
        summary:
          "A consulta oficial do TCU não pôde ser concluída automaticamente neste momento.",
        findings: [
          "Houve falha ou indisponibilidade temporária na emissão da certidão consolidada do TCU.",
          "Abra a certidão oficial do TCU para confirmação manual se a diligência for urgente."
        ],
        details: {
          officialSource: TCU_PUBLIC_ENDPOINT
        }
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}
