import { prisma } from "@/server/infra/database/db";
import {
  isOfficialGazetteSourceEnabled,
  officialGazetteSourcePriority,
  type OfficialGazetteConnector,
  type OfficialGazetteOpportunityMetadata
} from "@/server/services/radar/official-gazette-connector";
import {
  searchQueridoDiario,
  simpleHash,
  type QueridoDiarioPublication
} from "@/server/services/radar/querido-diario-connector";

type DoeSource = "DOE_SP" | "DOE_MG";

type DoeGazetteEntry = {
  source: DoeSource;
  state: string;
  rawText: string;
  publication: QueridoDiarioPublication;
};

type DoeGazetteMetadata = OfficialGazetteOpportunityMetadata & {
  source: DoeSource;
  state: string;
};

// Query base usada na busca ao Querido Diário. Cobre os principais termos de
// licitação; o filtro fino por modalidade acontece em detectModality.
const DOE_PROCUREMENT_QUERY =
  "licitação pregão edital concorrência dispensa";

const PROCUREMENT_PATTERN =
  /preg[aã]o|licita[cç][aã]o|concorr[eê]ncia|dispensa|inexigibilidade|edital|chamamento|credenciamento/i;

// Ordem importa: padrões mais específicos vêm antes dos genéricos.
const MODALITY_PATTERNS: Array<[RegExp, string]> = [
  [/preg[aã]o\s+eletr[ôo]nico/i, "Pregão Eletrônico"],
  [/preg[aã]o\s+presencial/i, "Pregão Presencial"],
  [/preg[aã]o/i, "Pregão"],
  [/concorr[eê]ncia/i, "Concorrência"],
  [/tomada\s+de\s+pre[cç]os/i, "Tomada de Preços"],
  [/dispensa/i, "Dispensa"],
  [/inexigibilidade/i, "Inexigibilidade"],
  [/chamamento\s+p[úu]blico/i, "Chamamento Público"],
  [/credenciamento/i, "Credenciamento"],
  [/concurso/i, "Concurso"],
  [/leil[aã]o/i, "Leilão"]
];

function detectModality(text: string): string | null {
  for (const [pattern, label] of MODALITY_PATTERNS) {
    if (pattern.test(text)) {
      return label;
    }
  }
  return null;
}

/**
 * Cria um conector de Diário Oficial Estadual sobre o Querido Diário.
 *
 * Cada conector busca publicações no Querido Diário, filtra pelo estado de
 * interesse (SP ou MG), classifica modalidade e persiste oportunidades no
 * formato oficial (`OfficialGazettePublication`).
 */
function createDoeConnector(
  source: DoeSource,
  stateCode: string
): OfficialGazetteConnector<DoeGazetteEntry, DoeGazetteMetadata> {
  return {
    source,
    priority: officialGazetteSourcePriority[source],
    enabled: isOfficialGazetteSourceEnabled(source),

    async fetchEntries(input) {
      const result = await searchQueridoDiario({
        query: DOE_PROCUREMENT_QUERY,
        state: stateCode,
        startDate: input.date,
        endDate: input.date,
        limit: input.maxEntries ?? 20
      });

      const publications = result.publications ?? [];
      const entries: DoeGazetteEntry[] = publications
        .filter((pub) => pub.state === stateCode)
        .map((pub) => ({
          source,
          state: stateCode,
          rawText: pub.text,
          publication: pub
        }));

      return { entries, warnings: result.warnings };
    },

    detectProcurementEntry(entry) {
      return PROCUREMENT_PATTERN.test(entry.rawText);
    },

    extractMetadata(entry) {
      const pub = entry.publication;
      const title = pub.title ?? null;
      const text = pub.text ?? "";
      const modality = detectModality([title ?? "", text].join(" "));
      const publicationDate = pub.publicationDate
        ? new Date(pub.publicationDate)
        : new Date();

      return {
        id: pub.id,
        source,
        title,
        agency: pub.diaryName ?? null,
        modality,
        processNumber: null,
        procurementNumber: null,
        objectSummary: title ?? text.slice(0, 200),
        publicationDate,
        rawText: text,
        rawSnippet: text.slice(0, 500),
        sourceUrl: pub.sourceUrl ?? null,
        directEditalUrl: pub.sourceUrl ?? null,
        externalUrl: pub.sourceUrl ?? null,
        confidence: "MEDIUM",
        editalAvailable: Boolean(pub.sourceUrl),
        state: entry.state
      };
    },

    async saveOpportunity(metadata, duplicateMatch) {
      // STRONG é a duplicata mais forte detectada: já existe a mesma
      // publicação no índice, então não reinserimos.
      if (duplicateMatch.kind === "STRONG") {
        return;
      }

      const contentHash = simpleHash(
        [metadata.source, metadata.objectSummary, metadata.rawSnippet].join("|")
      );

      await prisma.officialGazettePublication.upsert({
        where: {
          source_contentHash: {
            source: metadata.source,
            contentHash
          }
        },
        update: {
          title: metadata.title,
          text: metadata.rawText,
          publicationType: "BIDDING_NOTICE",
          updatedAt: new Date()
        },
        create: {
          source: metadata.source,
          sourceRawId: metadata.id,
          sourceUrl: metadata.sourceUrl,
          publicationDate: metadata.publicationDate.toISOString().slice(0, 10),
          diaryName: metadata.source,
          city: null,
          state: metadata.state,
          title: metadata.title,
          text: metadata.rawText,
          publicationType: "BIDDING_NOTICE",
          matchedTerms: [],
          rawPayload: {
            source: metadata.source,
            state: metadata.state,
            modality: metadata.modality,
            sourceUrl: metadata.sourceUrl
          },
          contentHash
        }
      });
    }
  };
}

export const doeSpGazetteConnector = createDoeConnector("DOE_SP", "SP");
export const doeMgGazetteConnector = createDoeConnector("DOE_MG", "MG");

export const officialGazettePlaceholderConnectors = [
  doeSpGazetteConnector,
  doeMgGazetteConnector
].sort((left, right) => left.priority - right.priority);
