import { AppError } from "@/server/errors/app-error";
import { serverEnv } from "@/server/config/env";
import {
  type OfficialGazetteConnector,
  type OfficialGazetteOpportunityMetadata
} from "@/server/services/radar/official-gazette-connector";

type QueridoDiarioEntry = {
  source: "QUERIDO_DIARIO";
  territoryId: string;
  date: string;
  rawText: string;
  rawPayload: unknown;
};

type QueridoDiarioMetadata = OfficialGazetteOpportunityMetadata & {
  source: "QUERIDO_DIARIO";
  territoryName?: string;
  state?: string;
};

export const queridoDiarioGazetteConnector: OfficialGazetteConnector<
  QueridoDiarioEntry,
  QueridoDiarioMetadata
> = {
  source: "QUERIDO_DIARIO",
  priority: 30,
  enabled: serverEnv.ENABLE_QUERIDO_DIARIO_CONNECTOR,

  async fetchEntries() {
    if (!serverEnv.ENABLE_QUERIDO_DIARIO_CONNECTOR) {
      return {
        entries: [],
        warnings: ["Querido Diario connector is disabled via ENABLE_QUERIDO_DIARIO_CONNECTOR."]
      };
    }

    return {
      entries: [],
      warnings: [
        "Querido Diario connector is enabled but the API integration is not yet implemented. " +
        "Configure territory IDs and implement municipal gazette fetching via https://queridodiario.ok.org.br/api."
      ]
    };
  },

  detectProcurementEntry(entry) {
    return /preg[aã]o|licita[cç][aã]o|concorr[eê]ncia|dispensa|inexigibilidade|edital|convoca[cç][aã]o/i.test(
      entry.rawText
    );
  },

  extractMetadata() {
    throw new AppError({
      message: "Conector Querido Diario ainda nao possui extracao de metadados implementada.",
      code: "QUERIDO_DIARIO_CONNECTOR_NOT_IMPLEMENTED",
      statusCode: 501,
      exposeMessage: true
    });
  },

  async saveOpportunity() {
    throw new AppError({
      message: "Conector Querido Diario ainda nao persiste oportunidades.",
      code: "QUERIDO_DIARIO_CONNECTOR_NOT_IMPLEMENTED",
      statusCode: 501,
      exposeMessage: true
    });
  }
};
