/**
 * Bidding Identity Types — Canonical domain model for public bidding identity.
 *
 * This module defines the canonical form of a bidding identity as a Value Object.
 * All fields are explicitly typed; required vs optional is defined here.
 */

// ─── Sources ────────────────────────────────────────────────────────────────

export type BiddingIdentitySource =
  | "pncp_structured_data"
  | "pncp_title"
  | "pncp_html"
  | "object_text"
  | "attachment_text"
  | "api_fields"
  | "manual"
  | "fallback";

export type BiddingIdentityConfidence = "high" | "medium" | "low";

// ─── Canonical Model (Value Object) ─────────────────────────────────────────

/**
 * Canonical bidding identity.
 *
 * Required fields:
 * - source: how the identity was resolved
 * - confidence: reliability of the resolution
 *
 * Optional fields:
 * - pncpControlNumber: unique PNCP identifier (null when not from PNCP)
 * - publicBiddingNumber: edital/pregão number
 * - publicBiddingYear: year of the edital
 * - publicBiddingModality: base modality (Pregão, Dispensa, etc.)
 * - publicBiddingType: specific type (Pregão Eletrônico, etc.)
 * - disputeMode: dispute mode (Eletrônico, Presencial, etc.)
 * - priceRegistration: whether it's SRP
 * - pncpVisibleTitle: visible title from PNCP
 * - buyerName: buyer agency name
 * - buyerUnit: buyer unit name
 * - location: location
 * - proposalStartAt: proposal opening date
 * - proposalEndAt: proposal closing date
 * - estimatedValue: estimated total value in cents
 */
export type BiddingIdentity = {
  // ── Required ──────────────────────────────────────────────────────────────
  source: BiddingIdentitySource;
  confidence: BiddingIdentityConfidence;

  // ── Identifiers ──────────────────────────────────────────────────────────
  pncpControlNumber: string | null;
  publicBiddingNumber: string | null;
  publicBiddingYear: string | null;
  publicBiddingModality: string | null;
  publicBiddingType: string | null;

  // ── Dispute ──────────────────────────────────────────────────────────────
  disputeMode: string | null;
  priceRegistration: boolean | null;

  // ── Buyer ────────────────────────────────────────────────────────────────
  pncpVisibleTitle: string | null;
  buyerName: string | null;
  buyerUnit: string | null;
  location: string | null;

  // ── Timing ───────────────────────────────────────────────────────────────
  proposalStartAt: string | null;
  proposalEndAt: string | null;

  // ── Financial ────────────────────────────────────────────────────────────
  estimatedValue: number | null;

  // ── Audit ────────────────────────────────────────────────────────────────
  rawCandidates: BiddingIdentityCandidate[];
};

/**
 * Candidate evaluated during resolution.
 */
export type BiddingIdentityCandidate = {
  value: string;
  source: BiddingIdentitySource | string;
  confidence: BiddingIdentityConfidence;
  reason: string;
};

// ─── Input (Canonical) ──────────────────────────────────────────────────────

/**
 * Canonical input for resolving a bidding identity.
 *
 * Required: at least one of the source fields must be non-null.
 * The resolver will try each source in priority order.
 */
export type BiddingIdentityInput = {
  // ── Structured PNCP data (highest priority) ─────────────────────────────
  pncpControlNumber?: string | null;
  numeroControlePNCP?: string | null;
  numeroControlePncp?: string | null;
  numeroCompra?: string | number | null;
  anoCompra?: string | number | null;
  sequencialCompra?: string | number | null;
  numeroEdital?: string | number | null;
  numeroInstrumento?: string | number | null;
  numeroContratacao?: string | number | null;
  numeroProcesso?: string | number | null;
  title?: string | null;

  // ── Title/HTML ──────────────────────────────────────────────────────────
  pncpVisibleTitle?: string | null;
  pncpHtml?: string | null;

  // ── Object text ─────────────────────────────────────────────────────────
  objectText?: string | null;
  objeto?: string | null;

  // ── Modality ────────────────────────────────────────────────────────────
  modalidade?: string | null;
  modalidadeNome?: string | null;
  modalidadeContratacao?: string | null;
  modalidadeId?: number | string | null;
  modoDisputa?: string | null;
  modoDisputaNome?: string | null;
  tipo?: string | null;
  tipoInstrumentoConvocatorioNome?: string | null;
  tipoInstrumentoConvocatorioCodigo?: string | number | null;

  // ── Dispute ─────────────────────────────────────────────────────────────
  registroPreco?: boolean | string | null;
  priceRegistration?: boolean | string | null;

  // ── Buyer ───────────────────────────────────────────────────────────────
  buyerName?: string | null;
  buyerUnit?: string | null;
  location?: string | null;

  // ── Timing ──────────────────────────────────────────────────────────────
  proposalStartAt?: string | null;
  proposalEndAt?: string | null;

  // ── Financial ───────────────────────────────────────────────────────────
  estimatedValue?: unknown;

  // ── Attachments ─────────────────────────────────────────────────────────
  attachmentTexts?: Array<string | null | undefined> | null;
  documentTexts?: Array<string | null | undefined> | null;
  extractedEditalText?: string | null;

  // ── Source references ───────────────────────────────────────────────────
  sourceReferences?: unknown;
  pncpApiData?: Record<string, unknown> | null;
  rawPncpData?: Record<string, unknown> | null;
  normalizedContract?: Record<string, unknown> | null;
};

// ─── Result ──────────────────────────────────────────────────────────────────

export type BiddingIdentityResolutionResult = {
  identity: BiddingIdentity;
  displayLabel: string;
  isIdentified: boolean;
  resolutionSummary: string;
};
