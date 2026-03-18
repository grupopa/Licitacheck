import type { SourceStatus, SourceType } from "@prisma/client";

import { formatCnpj } from "@/lib/cnpj";
import type { MockProviderRecord } from "@/server/data/mock-data";

const companyPrefixes = [
  "Atlas",
  "Nexo",
  "Horizonte",
  "Prime",
  "Vértice",
  "Padrão"
] as const;

const companySegments = [
  "Soluções",
  "Tecnologia",
  "Engenharia",
  "Logística",
  "Serviços",
  "Comercial"
] as const;

const companyMarkets = [
  "Empresariais",
  "Integradas",
  "Nacionais",
  "Aplicadas",
  "Especializadas",
  "Corporativas"
] as const;

const legalNatures = [
  "Sociedade Empresária Limitada",
  "Sociedade Anônima Fechada",
  "Empresário Individual",
  "Sociedade Limitada Unipessoal"
] as const;

const activities = [
  "Desenvolvimento e licenciamento de programas de computador customizáveis",
  "Comércio atacadista de máquinas, equipamentos e suprimentos",
  "Serviços de apoio administrativo para licitações e contratos",
  "Obras de engenharia civil e manutenção predial",
  "Fornecimento de materiais médico-hospitalares",
  "Serviços especializados de tecnologia da informação"
] as const;

const cityStates = [
  { city: "São Paulo", state: "SP" },
  { city: "Belo Horizonte", state: "MG" },
  { city: "Recife", state: "PE" },
  { city: "Curitiba", state: "PR" },
  { city: "Fortaleza", state: "CE" },
  { city: "Porto Alegre", state: "RS" }
] as const;

export function createGeneratedMockProviderRecord(cnpj: string): MockProviderRecord {
  const digits = cnpj.replace(/\D/g, "");
  const hash = createHash(digits);
  const legalNature = pickFrom(hash, legalNatures);
  const activity = pickFrom(hash + 3, activities);
  const location = pickFrom(hash + 7, cityStates);
  const prefix = pickFrom(hash + 11, companyPrefixes);
  const segment = pickFrom(hash + 13, companySegments);
  const market = pickFrom(hash + 17, companyMarkets);
  const companyName = `${prefix} ${segment} ${market} ${legalNature.includes("Anônima") ? "S.A." : "Ltda"}`;
  const tradeName = `${prefix} ${segment}`;
  const baseStatus = hash % 5;

  const pncpStatus = toSourceStatus(baseStatus === 0 ? "ALERT" : "CLEAR");
  const ceisStatus = toSourceStatus(baseStatus === 1 ? "ALERT" : "CLEAR");
  const tcuStatus = toSourceStatus(baseStatus === 2 ? "MANUAL_REVIEW" : "CLEAR");
  const sicafStatus = toSourceStatus(baseStatus >= 3 ? "MANUAL_REVIEW" : "CLEAR");

  const publicSourceChecks = [
    buildSourceResult("PNCP", pncpStatus, {
      clearSummary:
        "Consulta simulada local sem ocorrências contratuais críticas aparentes.",
      alertSummary:
        "Consulta simulada local indica histórico contratual que merece leitura complementar.",
      manualSummary:
        "Consulta simulada local recomenda revisão manual do histórico contratual."
    }),
    buildSourceResult("CEIS_CNEP", ceisStatus, {
      clearSummary:
        "Consulta simulada local sem sanções impeditivas aparentes.",
      alertSummary:
        "Consulta simulada local aponta anotação pretérita que merece validação oficial.",
      manualSummary:
        "Consulta simulada local sugere conferência manual sobre registros sancionatórios."
    }),
    buildSourceResult("TCU", tcuStatus, {
      clearSummary:
        "Consulta simulada local sem impedimentos ativos aparentes.",
      alertSummary:
        "Consulta simulada local identificou alerta que merece conferência em fonte oficial.",
      manualSummary:
        "Consulta simulada local não permite concluir o cenário sem revisão manual."
    }),
    buildSourceResult("SICAF", sicafStatus, {
      clearSummary:
        "Consulta simulada local sem pendências cadastrais críticas aparentes.",
      alertSummary:
        "Consulta simulada local indica observação cadastral a confirmar.",
      manualSummary:
        "Consulta simulada local recomenda revisão manual da situação cadastral."
    })
  ];

  const redFlags = publicSourceChecks
    .filter((item) => item.status !== "CLEAR")
    .map((item) => item.summary);

  if (redFlags.length === 0) {
    redFlags.push(
      "Consulta simulada local sem alertas relevantes, mas ainda requer validação em fontes oficiais."
    );
  }

  return {
    cnpj: formatCnpj(digits),
    companyName,
    tradeName,
    legalNature,
    primaryActivity: activity,
    registrationStatus: "Ativa",
    address: `Avenida ${segment}, ${100 + (hash % 900)}, ${location.city}/${location.state}`,
    riskSummary:
      "Perfil gerado de forma determinística para ambiente local. Use o resultado apenas como simulação até integrar fontes oficiais.",
    redFlags,
    publicSourceChecks
  };
}

function buildSourceResult(
  source: SourceType,
  status: SourceStatus,
  copy: {
    clearSummary: string;
    alertSummary: string;
    manualSummary: string;
  }
) {
  const summary =
    status === "CLEAR"
      ? copy.clearSummary
      : status === "ALERT"
        ? copy.alertSummary
        : copy.manualSummary;

  return {
    source,
    status,
    summary,
    findings: [
      "Resultado gerado por heurística determinística local para demonstrar o fluxo do MVP.",
      "Antes de qualquer conclusão administrativa, confirme o dado em fonte pública oficial."
    ],
    details: {
      mockGenerated: true
    }
  };
}

function pickFrom<T>(hash: number, values: readonly T[]) {
  return values[Math.abs(hash) % values.length];
}

function createHash(value: string) {
  return value.split("").reduce((accumulator, digit, index) => {
    return accumulator + Number(digit) * (index + 3);
  }, 0);
}

function toSourceStatus(value: "CLEAR" | "ALERT" | "MANUAL_REVIEW"): SourceStatus {
  return value;
}
