import { AppError } from "@/server/errors/app-error";
import {
  isOfficialGazetteSourceEnabled,
  officialGazetteSourcePriority,
  type OfficialGazetteConnector,
  type OfficialGazetteOpportunityMetadata
} from "@/server/services/radar/official-gazette-connector";

type DoePlaceholderEntry = {
  source: "DOE_SP" | "DOE_MG";
  rawText: string;
};

type DoePlaceholderMetadata = OfficialGazetteOpportunityMetadata & {
  source: "DOE_SP" | "DOE_MG";
};

export const doeSpGazetteConnector: OfficialGazetteConnector<DoePlaceholderEntry, DoePlaceholderMetadata> = {
  source: "DOE_SP",
  priority: officialGazetteSourcePriority.DOE_SP,
  enabled: isOfficialGazetteSourceEnabled("DOE_SP"),
  async fetchEntries() {
    // TODO: Implement DOE_SP fetching after choosing a stable official endpoint/feed.
    return {
      entries: [],
      warnings: ["DOE_SP connector is configured but no stable official endpoint is implemented yet."]
    };
  },
  detectProcurementEntry(entry) {
    return /preg[aã]o|licita[cç][aã]o|concorr[eê]ncia|dispensa|inexigibilidade/i.test(entry.rawText);
  },
  extractMetadata() {
    throw new AppError({
      message: "Conector DOE_SP ainda não possui extração de metadados.",
      code: "DOE_SP_CONNECTOR_NOT_IMPLEMENTED",
      statusCode: 501,
      exposeMessage: true
    });
  },
  async saveOpportunity() {
    throw new AppError({
      message: "Conector DOE_SP ainda não salva oportunidades.",
      code: "DOE_SP_CONNECTOR_NOT_IMPLEMENTED",
      statusCode: 501,
      exposeMessage: true
    });
  }
};

export const doeMgGazetteConnector: OfficialGazetteConnector<DoePlaceholderEntry, DoePlaceholderMetadata> = {
  source: "DOE_MG",
  priority: officialGazetteSourcePriority.DOE_MG,
  enabled: isOfficialGazetteSourceEnabled("DOE_MG"),
  async fetchEntries() {
    // TODO: Implement DOE_MG fetching after choosing a stable official endpoint/feed.
    return {
      entries: [],
      warnings: ["DOE_MG connector is configured but no stable official endpoint is implemented yet."]
    };
  },
  detectProcurementEntry(entry) {
    return /preg[aã]o|licita[cç][aã]o|concorr[eê]ncia|dispensa|inexigibilidade/i.test(entry.rawText);
  },
  extractMetadata() {
    throw new AppError({
      message: "Conector DOE_MG ainda não possui extração de metadados.",
      code: "DOE_MG_CONNECTOR_NOT_IMPLEMENTED",
      statusCode: 501,
      exposeMessage: true
    });
  },
  async saveOpportunity() {
    throw new AppError({
      message: "Conector DOE_MG ainda não salva oportunidades.",
      code: "DOE_MG_CONNECTOR_NOT_IMPLEMENTED",
      statusCode: 501,
      exposeMessage: true
    });
  }
};

export const officialGazettePlaceholderConnectors = [
  doeSpGazetteConnector,
  doeMgGazetteConnector
].sort((left, right) => left.priority - right.priority);
