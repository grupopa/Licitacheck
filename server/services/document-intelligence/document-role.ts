import { normalizeSearchText } from "@/lib/text";
import type {
  DetectedEditalSections,
  DocumentIntelligenceQuality
} from "@/server/services/document-intelligence";

export type DocumentRole =
  | "main_edital"
  | "termo_referencia"
  | "etp"
  | "dfd"
  | "aviso"
  | "extrato"
  | "minuta_contrato"
  | "modelo_proposta"
  | "declaracao_modelo"
  | "item_spreadsheet"
  | "technical_annex"
  | "irrelevant"
  | "unknown";

export type DocumentRoleClassification = {
  role: DocumentRole;
  confidence: number;
  reasons: string[];
  isLikelyMainAnalysisDocument: boolean;
  missingForDeepAnalysis: string[];
};

export type DocumentRoleCandidate<T = unknown> = {
  item: T;
  fileName?: string | null;
  url?: string | null;
  text?: string | null;
  sections?: DetectedEditalSections | null;
  quality?: DocumentIntelligenceQuality | null;
};

export type BestDocumentSelection<T = unknown> = {
  status:
    | "metadata_only"
    | "deep_analysis_ready"
    | "deep_analysis_partial"
    | "main_edital_not_found"
    | "user_uploaded_edital"
    | "extraction_failed"
    | "insufficient_document";
  primary: (DocumentRoleCandidate<T> & { classification: DocumentRoleClassification }) | null;
  supporting: Array<DocumentRoleCandidate<T> & { classification: DocumentRoleClassification }>;
  classifications: Array<DocumentRoleCandidate<T> & { classification: DocumentRoleClassification }>;
  action: "none" | "upload_correct_edital";
  warnings: string[];
};

const roleLabels: Record<DocumentRole, string> = {
  main_edital: "edital principal",
  termo_referencia: "termo de referencia",
  etp: "estudo tecnico preliminar",
  dfd: "documento de formalizacao da demanda",
  aviso: "aviso",
  extrato: "extrato",
  minuta_contrato: "minuta de contrato",
  modelo_proposta: "modelo de proposta",
  declaracao_modelo: "modelo de declaracao",
  item_spreadsheet: "planilha de itens",
  technical_annex: "anexo tecnico",
  irrelevant: "irrelevante",
  unknown: "desconhecido"
};

function add(score: Map<DocumentRole, number>, role: DocumentRole, points: number) {
  score.set(role, (score.get(role) ?? 0) + points);
}

function hasAny(value: string, patterns: RegExp[]) {
  return patterns.some((pattern) => pattern.test(value));
}

export function classifyDocumentRole(input: {
  fileName?: string | null;
  url?: string | null;
  text?: string | null;
  sections?: DetectedEditalSections | null;
  quality?: DocumentIntelligenceQuality | null;
}): DocumentRoleClassification {
  const file = normalizeSearchText(`${input.fileName ?? ""} ${input.url ?? ""}`);
  const text = normalizeSearchText(input.text ?? "");
  const merged = `${file} ${text}`;
  const sectionKeys = new Set((input.sections ?? []).map((section) => section.key));
  const score = new Map<DocumentRole, number>();
  const reasons: string[] = [];

  if (hasAny(file, [/\bedital\b/, /\binstrumento convocatorio\b/])) {
    add(score, "main_edital", 24);
    reasons.push("Nome do arquivo sugere edital.");
  }
  if (hasAny(text, [/\bedital de pregao eletronico\b/, /\bedital de concorrencia\b/, /\binstrumento convocatorio\b/])) {
    add(score, "main_edital", 34);
    reasons.push("Texto contem cabecalho forte de edital.");
  }
  if (hasAny(text, [/\blicitacao\b/, /\bsessao publica\b/, /\brecebimento de propostas\b/, /\bcriterio de julgamento\b/])) {
    add(score, "main_edital", 18);
    reasons.push("Texto contem sinais operacionais de licitacao.");
  }
  if (sectionKeys.has("habilitation")) add(score, "main_edital", 16);
  if (sectionKeys.has("technicalQualification")) add(score, "main_edital", 9);
  if (sectionKeys.has("judgmentCriteria")) add(score, "main_edital", 7);
  if (sectionKeys.has("clarifications")) add(score, "main_edital", 7);
  if (sectionKeys.has("sanctions")) add(score, "main_edital", 7);
  if ((input.sections?.length ?? 0) >= 8) {
    add(score, "main_edital", 14);
    reasons.push("Multiplas secoes de edital foram detectadas.");
  }

  if (hasAny(merged, [/termo de referencia/, /\btr\b/])) add(score, "termo_referencia", 28);
  if (hasAny(text, [/especificacoes tecnicas/, /obrigacoes da contratada/, /prazo de entrega/, /local de entrega/])) {
    add(score, "termo_referencia", 16);
    add(score, "technical_annex", 8);
  }
  if (sectionKeys.has("termsOfReference")) add(score, "termo_referencia", 18);
  if (sectionKeys.has("technicalSpecs")) add(score, "technical_annex", 14);

  if (hasAny(merged, [/estudo tecnico preliminar/, /\betp\b/, /necessidade da contratacao/, /solucao escolhida/])) add(score, "etp", 45);
  if (hasAny(merged, [/documento de formalizacao da demanda/, /\bdfd\b/])) add(score, "dfd", 45);
  if (hasAny(merged, [/aviso de licitacao/, /aviso de contratacao direta/])) add(score, "aviso", 38);
  if (hasAny(merged, [/extrato de publicacao/, /\bextrato\b/])) add(score, "extrato", 35);
  if (hasAny(merged, [/minuta de contrato/, /clausula primeira/, /contrato administrativo/])) add(score, "minuta_contrato", 35);
  if (hasAny(merged, [/modelo de proposta/, /proposta comercial/])) add(score, "modelo_proposta", 28);
  if (hasAny(merged, [/modelo de declaracao/, /anexo declaracao/, /\bdeclaro que\b/])) add(score, "declaracao_modelo", 34);
  if (hasAny(merged, [/planilha/, /xlsx/, /csv/, /catmat/, /catser/]) && !sectionKeys.has("habilitation")) {
    add(score, "item_spreadsheet", 24);
  }

  if ((input.quality?.score ?? 100) < 25 || (Boolean(input.text?.trim()) && text.length < 250)) {
    add(score, "aviso", 6);
    reasons.push("Documento curto ou com baixa cobertura textual.");
  }
  if ((score.get("aviso") ?? 0) > 0 && !sectionKeys.has("habilitation") && !sectionKeys.has("technicalSpecs")) {
    add(score, "main_edital", -24);
  }

  const [role, rawScore] = [...score.entries()].sort((left, right) => right[1] - left[1])[0] ?? ["unknown", 0];
  const confidence = Math.max(0.05, Math.min(0.98, rawScore / 100));
  const missingForDeepAnalysis: string[] = [];

  if (!sectionKeys.has("habilitation") && !/\bhabilitacao\b/.test(text)) missingForDeepAnalysis.push("habilitacao");
  if (!sectionKeys.has("technicalQualification") && !/qualificacao tecnica/.test(text)) missingForDeepAnalysis.push("qualificacao_tecnica");
  if (!sectionKeys.has("deliveryDeadline") && !/prazo de entrega|prazo de execucao/.test(text)) missingForDeepAnalysis.push("prazo_entrega");
  if (!sectionKeys.has("deliveryLocation") && !/local de entrega|local de execucao/.test(text)) missingForDeepAnalysis.push("local_entrega");

  return {
    role,
    confidence,
    reasons: reasons.length > 0 ? reasons : [`Classificado como ${roleLabels[role]} por sinais deterministico-textuais.`],
    isLikelyMainAnalysisDocument:
      role === "main_edital" ||
      role === "termo_referencia" ||
      role === "technical_annex",
    missingForDeepAnalysis
  };
}

export function selectBestDocumentForDeepAnalysis<T>(
  candidates: Array<DocumentRoleCandidate<T>>
): BestDocumentSelection<T> {
  const classifications = candidates.map((candidate) => ({
    ...candidate,
    classification: classifyDocumentRole(candidate)
  }));
  const main = classifications
    .filter((candidate) => candidate.classification.role === "main_edital")
    .sort((left, right) => right.classification.confidence - left.classification.confidence);
  const tr = classifications
    .filter((candidate) => candidate.classification.role === "termo_referencia")
    .sort((left, right) => right.classification.confidence - left.classification.confidence);
  const technical = classifications
    .filter((candidate) => candidate.classification.role === "technical_annex" || candidate.classification.role === "item_spreadsheet")
    .sort((left, right) => right.classification.confidence - left.classification.confidence);
  const highMain = main.find((candidate) => candidate.classification.confidence >= 0.7);
  const mediumMain = main.find((candidate) => candidate.classification.confidence >= 0.45);

  if (highMain) {
    return {
      status: "deep_analysis_ready",
      primary: highMain,
      supporting: [...tr, ...technical].slice(0, 2),
      classifications,
      action: "none",
      warnings: []
    };
  }
  if (mediumMain && tr.length > 0) {
    return {
      status: "deep_analysis_ready",
      primary: mediumMain,
      supporting: tr.slice(0, 1),
      classifications,
      action: "none",
      warnings: ["Edital principal com confianca media; termo de referencia disponivel como apoio."]
    };
  }
  if (tr[0]) {
    return {
      status: "deep_analysis_partial",
      primary: tr[0],
      supporting: technical.slice(0, 1),
      classifications,
      action: "upload_correct_edital",
      warnings: ["Analise parcial com termo de referencia; regras de habilitacao podem estar no edital principal."]
    };
  }
  if (technical[0]) {
    return {
      status: "deep_analysis_partial",
      primary: technical[0],
      supporting: [],
      classifications,
      action: "upload_correct_edital",
      warnings: ["Analise parcial com anexo tecnico; regras juridicas e habilitacao podem estar ausentes."]
    };
  }

  return {
    status: "main_edital_not_found",
    primary: null,
    supporting: [],
    classifications,
    action: "upload_correct_edital",
    warnings: ["Nenhum edital principal confiavel foi identificado entre os documentos disponiveis."]
  };
}
