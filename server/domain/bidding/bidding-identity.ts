/**
 * Bidding Identity Value Object — Core domain concept.
 *
 * Implements equality and presentation operations.
 * This is the canonical representation used by all modules.
 */

import type {
  BiddingIdentity,
  BiddingIdentityCandidate,
  BiddingIdentityConfidence,
  BiddingIdentityInput,
  BiddingIdentitySource,
} from "./bidding-identity.types";
import { findPattern } from "./bidding-identity.patterns";

// ─── Modality Normalization ─────────────────────────────────────────────────

const MODALITY_MAP: Array<[RegExp, string]> = [
  [/pregao/i, "Pregão"],
  [/dispensa/i, "Dispensa"],
  [/concorrencia/i, "Concorrência"],
  [/inexigibilidade/i, "Inexigibilidade"],
  [/leilao/i, "Leilão"],
  [/concurso/i, "Concurso"],
  [/credenciamento/i, "Credenciamento"],
  [/dialogo competitivo/i, "Diálogo Competitivo"],
  [/chamamento publico/i, "Chamamento Público"],
];

function isElectronic(input: BiddingIdentityInput): boolean {
  const joined = [
    input.modalidade,
    input.modalidadeNome,
    input.modalidadeContratacao,
    input.modoDisputa,
    input.modoDisputaNome,
    input.tipo,
    input.tipoInstrumentoConvocatorioNome,
  ].map(compact).join(" ");
  return /eletron/i.test(normalizeText(joined));
}

function normalizeModalityAndType(input: BiddingIdentityInput): {
  modality: string | null;
  type: string | null;
} {
  const raw = firstString(
    input.modalidadeContratacao,
    input.modalidade,
    input.modalidadeNome,
    input.tipoInstrumentoConvocatorioNome,
    input.tipo
  );
  if (!raw) return { modality: null, type: null };

  const normalized = normalizeText(raw);
  const electronic = isElectronic(input);
  const presencial = /presencial/i.test(normalized) || /presencial/i.test(normalizeText(firstString(input.modoDisputaNome, input.modoDisputa) ?? ""));

  let modality: string | null = null;
  for (const [pattern, label] of MODALITY_MAP) {
    if (pattern.test(normalized)) {
      modality = label;
      break;
    }
  }
  if (!modality) {
    modality = raw.replace(/\s*-\s*/g, " ").replace(/\s+/g, " ").trim();
  }

  let type = modality;
  if (modality === "Pregão") {
    type = electronic ? "Pregão Eletrônico" : presencial ? "Pregão Presencial" : modality;
  } else if (modality === "Dispensa") {
    type = electronic ? "Dispensa Eletrônica" : normalized.includes("de licitacao") ? "Dispensa de Licitação" : modality;
  } else if (modality === "Concorrência") {
    type = electronic ? "Concorrência Eletrônica" : presencial ? "Concorrência Presencial" : modality;
  }

  return { modality, type: type.replace(/\s*-\s*/g, " ").replace(/\s+/g, " ").trim() };
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function compact(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(Math.trunc(value));
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim();
}

function firstString(...values: unknown[]): string | null {
  return values.map(compact).find(Boolean) ?? null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function normalizeText(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

function stripHtml(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&ordm;|&#186;|&#xBA;/gi, "º")
    .replace(/&deg;|&#176;/gi, "°");
}

function parseBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  const normalized = normalizeText(compact(value));
  if (["sim", "true", "s"].includes(normalized)) return true;
  if (["nao", "false", "n"].includes(normalized)) return false;
  return null;
}

function parseNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const text = compact(value);
  if (!text) return null;
  const compacted = text.replace(/[^\d,.-]/g, "");
  const lastComma = compacted.lastIndexOf(",");
  const lastDot = compacted.lastIndexOf(".");
  const decimalIndex = Math.max(lastComma, lastDot);
  const normalized =
    decimalIndex >= 0
      ? `${compacted.slice(0, decimalIndex).replace(/[^\d-]/g, "") || "0"}.${compacted.slice(decimalIndex + 1).replace(/[^\d]/g, "")}`
      : compacted.replace(/[^\d-]/g, "");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function readApiValue(input: BiddingIdentityInput, key: string): unknown {
  const record = asRecord(input);
  if (!record) return null;
  const value = record[key];
  if (value !== undefined && value !== null && compact(value)) return value;
  return null;
}

function readSourceReferenceHints(sourceReferences: unknown): {
  titles: string[];
  objects: string[];
  apiRecords: Record<string, unknown>[];
} {
  const titles: string[] = [];
  const objects: string[] = [];
  const apiRecords: Record<string, unknown>[] = [];
  if (!Array.isArray(sourceReferences)) return { titles, objects, apiRecords };

  for (const item of sourceReferences) {
    const record = asRecord(item);
    if (!record) continue;
    const normalized = asRecord(record.pncp_normalized);
    const raw = asRecord(record.pncp_raw);
    if (raw) apiRecords.push(raw);
    if (normalized) apiRecords.push(normalized);
    const title = firstString(record.pncpVisibleTitle, normalized?.pncpVisibleTitle);
    if (title) titles.push(title);
    const objectText = firstString(normalized?.objeto, normalized?.objetoCompra, raw?.objetoCompra);
    if (objectText) objects.push(objectText);
  }
  return { titles, objects, apiRecords };
}

function formatLabel(kind: string, number: string, year: string | null): string {
  return `${kind} nº ${number}${year ? `/${year}` : ""}`;
}

// ─── Value Object ───────────────────────────────────────────────────────────

export class BiddingIdentityVO {
  readonly value: BiddingIdentity;

  private constructor(value: BiddingIdentity) {
    this.value = Object.freeze(value);
  }

  // ─── Factory ─────────────────────────────────────────────────────────────

  static resolve(input: BiddingIdentityInput): BiddingIdentityVO {
    const hints = readSourceReferenceHints(input.sourceReferences);
    const fallbackYear = firstString(input.anoCompra, readApiValue(input, "anoCompra"));
    const pncpControlNumber = firstString(
      input.pncpControlNumber,
      readApiValue(input, "numeroControlePNCP"),
      readApiValue(input, "numeroControlePncp"),
      readApiValue(input, "procurementId")
    );
    const pncpVisibleTitle = firstString(input.pncpVisibleTitle, ...hints.titles);
    const disputeMode = firstString(input.modoDisputa, input.modoDisputaNome);
    const priceRegistration = parseBoolean(input.priceRegistration) ?? parseBoolean(input.registroPreco);
    const buyerName = firstString(input.buyerName, readApiValue(input, "buyerName"));
    const buyerUnit = firstString(input.buyerUnit, readApiValue(input, "buyerUnit"));
    const location = firstString(input.location, readApiValue(input, "location"));
    const proposalStartAt = firstString(input.proposalStartAt, readApiValue(input, "proposalStartAt"));
    const proposalEndAt = firstString(input.proposalEndAt, readApiValue(input, "proposalEndAt"));
    const estimatedValue = parseNumber(input.estimatedValue) ?? parseNumber(readApiValue(input, "estimatedValue"));
    const { modality, type } = normalizeModalityAndType(input);
    const rawCandidates: BiddingIdentityCandidate[] = [];

    // 1. PNCP title (highest priority for label)
    for (const text of [pncpVisibleTitle, input.pncpVisibleTitle, ...hints.titles].map(compact).filter(Boolean)) {
      const match = findPattern(text, "pncp_title", fallbackYear, type);
      if (!match) continue;
      rawCandidates.push({
        value: formatLabel(match.labelKind, match.number, match.year),
        source: "pncp_title",
        confidence: match.confidence,
        reason: match.reason,
      });
      return new BiddingIdentityVO({
        source: "pncp_title",
        confidence: match.confidence,
        pncpControlNumber,
        publicBiddingNumber: match.number,
        publicBiddingYear: match.year,
        publicBiddingModality: modality,
        publicBiddingType: type,
        disputeMode,
        priceRegistration,
        pncpVisibleTitle,
        buyerName,
        buyerUnit,
        location,
        proposalStartAt,
        proposalEndAt,
        estimatedValue,
        rawCandidates,
      });
    }

    // 2. Structured API fields (numeroCompra + anoCompra)
    const apiNumber = firstString(
      input.numeroCompra,
      input.numeroEdital,
      input.numeroInstrumento,
      input.numeroContratacao,
      readApiValue(input, "numeroCompra"),
      readApiValue(input, "numeroEdital"),
      readApiValue(input, "numeroInstrumento"),
      readApiValue(input, "numeroContratacao")
    );
    if (apiNumber && fallbackYear && /^\d{1,6}$/.test(String(apiNumber).trim())) {
      const match = findPattern(
        `${type ?? "Edital"} nº ${apiNumber}/${fallbackYear}`,
        "pncp_structured_data",
        fallbackYear,
        type
      );
      const number = match?.number ?? String(apiNumber).trim();
      const year = match?.year ?? fallbackYear;
      rawCandidates.push({
        value: formatLabel(match?.labelKind ?? type ?? "Edital", number, year),
        source: "pncp_structured_data",
        confidence: "high",
        reason: "numeroCompra e anoCompra estruturados no PNCP",
      });
      return new BiddingIdentityVO({
        source: "pncp_structured_data",
        confidence: "high",
        pncpControlNumber,
        publicBiddingNumber: number,
        publicBiddingYear: year,
        publicBiddingModality: modality,
        publicBiddingType: type,
        disputeMode,
        priceRegistration,
        pncpVisibleTitle,
        buyerName,
        buyerUnit,
        location,
        proposalStartAt,
        proposalEndAt,
        estimatedValue,
        rawCandidates,
      });
    }

    // 3. PNCP HTML
    if (input.pncpHtml) {
      const htmlText = stripHtml(input.pncpHtml).slice(0, 6000);
      const match = findPattern(htmlText, "pncp_html", fallbackYear, type);
      if (match) {
        rawCandidates.push({
          value: formatLabel(match.labelKind, match.number, match.year),
          source: "pncp_html",
          confidence: match.confidence,
          reason: match.reason,
        });
        return new BiddingIdentityVO({
          source: "pncp_html",
          confidence: match.confidence,
          pncpControlNumber,
          publicBiddingNumber: match.number,
          publicBiddingYear: match.year,
          publicBiddingModality: modality,
          publicBiddingType: type,
          disputeMode,
          priceRegistration,
          pncpVisibleTitle,
          buyerName,
          buyerUnit,
          location,
          proposalStartAt,
          proposalEndAt,
          estimatedValue,
          rawCandidates,
        });
      }
    }

    // 4. Object text — only promote match when year exists or modality confirms the kind
    for (const text of [input.objectText, input.objeto, readApiValue(input, "objetoCompra"), ...hints.objects].map(compact).filter(Boolean)) {
      const match = findPattern(text, "object_text", fallbackYear, type);
      if (!match) continue;
      rawCandidates.push({
        value: formatLabel(match.labelKind, match.number, match.year),
        source: "object_text",
        confidence: match.confidence,
        reason: match.reason,
      });
      // Only promote when year exists (confident match) or modality confirms the kind
      if (!match.year && !(type && match.inferredType === type)) continue;
      return new BiddingIdentityVO({
        source: "object_text",
        confidence: match.confidence,
        pncpControlNumber,
        publicBiddingNumber: match.number,
        publicBiddingYear: match.year,
        publicBiddingModality: modality,
        publicBiddingType: type,
        disputeMode,
        priceRegistration,
        pncpVisibleTitle,
        buyerName,
        buyerUnit,
        location,
        proposalStartAt,
        proposalEndAt,
        estimatedValue,
        rawCandidates,
      });
    }

    // 5. Attachment text
    for (const text of [...(input.attachmentTexts ?? []), ...(input.documentTexts ?? []), input.extractedEditalText].map(compact).filter(Boolean)) {
      const match = findPattern(text.slice(0, 12000), "attachment_text", fallbackYear, type);
      if (!match) continue;
      rawCandidates.push({
        value: formatLabel(match.labelKind, match.number, match.year),
        source: "attachment_text",
        confidence: match.confidence,
        reason: match.reason,
      });
      return new BiddingIdentityVO({
        source: "attachment_text",
        confidence: match.confidence,
        pncpControlNumber,
        publicBiddingNumber: match.number,
        publicBiddingYear: match.year,
        publicBiddingModality: modality,
        publicBiddingType: type,
        disputeMode,
        priceRegistration,
        pncpVisibleTitle,
        buyerName,
        buyerUnit,
        location,
        proposalStartAt,
        proposalEndAt,
        estimatedValue,
        rawCandidates,
      });
    }

    // 6. Fallback (no public number identified)
    return new BiddingIdentityVO({
      source: modality || pncpControlNumber ? "fallback" : "fallback",
      confidence: modality || pncpControlNumber ? "medium" : "low",
      pncpControlNumber,
      publicBiddingNumber: null,
      publicBiddingYear: fallbackYear,
      publicBiddingModality: modality,
      publicBiddingType: type,
      disputeMode,
      priceRegistration,
      pncpVisibleTitle,
      buyerName,
      buyerUnit,
      location,
      proposalStartAt,
      proposalEndAt,
      estimatedValue,
      rawCandidates,
    });
  }

  // ─── Presentation ─────────────────────────────────────────────────────────

  get displayLabel(): string {
    const { value } = this;
    if (value.publicBiddingNumber && value.publicBiddingYear && value.publicBiddingType) {
      return `${value.publicBiddingType} nº ${value.publicBiddingNumber}/${value.publicBiddingYear}`;
    }
    if (value.publicBiddingNumber) {
      return `${value.publicBiddingType ?? "Edital"} nº ${value.publicBiddingNumber}`;
    }
    if (value.publicBiddingType) {
      return `${value.publicBiddingType}: número não identificado`;
    }
    if (value.publicBiddingModality) {
      return `${value.publicBiddingModality}: número não identificado`;
    }
    return "Número público não identificado";
  }

  get isIdentified(): boolean {
    return this.value.publicBiddingNumber !== null;
  }

  get resolutionSummary(): string {
    const { value } = this;
    const confidenceLabel =
      value.confidence === "high" ? "alta" : value.confidence === "medium" ? "média" : "baixa";
    const sourceLabel = value.source;
    if (value.publicBiddingNumber) {
      return `Identificado como ${this.displayLabel} via ${sourceLabel} (confiança ${confidenceLabel}).`;
    }
    return `Número público não identificado. Fonte: ${sourceLabel}.`;
  }

  // ─── Equality ─────────────────────────────────────────────────────────────

  /**
   * Compares identities by their canonical keys.
   * Two identities are equal if they share the same PNCP control number
   * or the same (number, year, modality) combination.
   */
  equals(other: BiddingIdentityVO | BiddingIdentity): boolean {
    const otherValue = other instanceof BiddingIdentityVO ? other.value : other;

    if (this.value.pncpControlNumber && otherValue.pncpControlNumber) {
      return this.value.pncpControlNumber === otherValue.pncpControlNumber;
    }

    return (
      this.value.publicBiddingNumber === otherValue.publicBiddingNumber &&
      this.value.publicBiddingYear === otherValue.publicBiddingYear &&
      this.value.publicBiddingModality === otherValue.publicBiddingModality
    );
  }

  // ─── Compatibility ────────────────────────────────────────────────────────

  /** Legacy alias for publicBiddingLabel — TEMP-COMPAT until all consumers migrate */
  get publicBiddingLabel(): string | null {
    return this.isIdentified ? this.displayLabel : null;
  }

  /** Legacy alias for publicBiddingNumber — TEMP-COMPAT */
  get publicBiddingNumber(): string | null {
    return this.value.publicBiddingNumber;
  }

  /** Legacy alias for publicBiddingYear — TEMP-COMPAT */
  get publicBiddingYear(): string | null {
    return this.value.publicBiddingYear;
  }

  /** Legacy alias for publicBiddingModality — TEMP-COMPAT */
  get publicBiddingModality(): string | null {
    return this.value.publicBiddingModality;
  }

  /** Legacy alias for publicBiddingType — TEMP-COMPAT */
  get publicBiddingType(): string | null {
    return this.value.publicBiddingType;
  }

  /** Legacy alias for source — TEMP-COMPAT */
  get source(): BiddingIdentitySource {
    return this.value.source;
  }

  /** Legacy alias for confidence — TEMP-COMPAT */
  get confidence(): BiddingIdentityConfidence {
    return this.value.confidence;
  }

  /** Legacy alias for rawCandidates — TEMP-COMPAT */
  get rawCandidates(): BiddingIdentityCandidate[] {
    return this.value.rawCandidates;
  }
}
