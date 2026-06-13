/**
 * Kit Generator Types
 * Sistema de geração de kit de participação
 */

export interface ChecklistItem {
  /** Tipo do documento */
  tipo: string;
  /** Status: pronto, pendente, vencido */
  status: "pronto" | "pendente" | "vencido";
  /** Dados do documento encontrado */
  documento?: {
    id: string;
    nome: string;
    vencidoEm: Date;
    diasParaVencer: number;
  };
  /** Avisos para exibir ao usuário */
  avisos: string[];
}

export interface KitManifest {
  /** ID único do kit */
  kitId: string;
  /** Data/hora de geração */
  geradoEm: string;
  /** Quem gerou */
  geradoPor: {
    usuarioId: string;
    nome: string;
    email: string;
  };
  /** Empresa */
  empresa: {
    id: string;
    nome: string;
  };
  /** Oportunidade */
  oportunidade: {
    id: string;
    numero: string;
    titulo: string;
    orgao: string;
    dataEncerramento: string;
    linkOficial: string;
  };
  /** Proposta incluída */
  proposta: {
    id: string;
    versao: number;
    finalizada: boolean;
    atualizadaEm: string;
  };
  /** Checklist de documentos */
  documentos: ChecklistItem[];
  /** Checksums para integridade */
  checksums: {
    proposta: string;
    manifesto: string;
  };
  /** Assinatura HMAC */
  assinatura: string;
  /** Versão do gerador */
  versaoKit: string;
}

export interface KitGenerationResult {
  /** Se a geração foi bem sucedida */
  sucesso: boolean;
  /** ID do kit gerado */
  kitId?: string;
  /** Nome do arquivo para download */
  fileName?: string;
  /** Buffer do ZIP (para download) */
  buffer?: Buffer;
  /** Checklist com status dos documentos */
  checklist?: ChecklistItem[];
  /** Avisos importantes */
  avisos?: string[];
  /** Erro se falhou */
  erro?: string;
}

export interface KitGenerationRequest {
  /** ID da oportunidade */
  oportunidadeId: string;
  /** ID do usuário */
  usuarioId: string;
  /** Se deve incluir documentos no ZIP */
  incluirDocumentos: boolean;
}

/** Tipos de documento obrigatórios por modalidade */
export const DOCUMENTOS_POR_MODALIDADE: Record<string, string[]> = {
  pregao: [
    "CNPJ",
    "CERTIDAO_FEDERAL",
    "CERTIDAO_ESTADUAL",
    "CERTIDAO_MUNICIPAL",
    "FGTS",
    "CNDT",
    "FALENCIA_CONCORDATA",
    "DECLARACAO",
    "CONTRATO_SOCIAL",
  ],
  concorrencia: [
    "CNPJ",
    "CERTIDAO_FEDERAL",
    "CERTIDAO_ESTADUAL",
    "CERTIDAO_MUNICIPAL",
    "FGTS",
    "CNDT",
    "FALENCIA_CONCORDATA",
    "DECLARACAO",
    "CONTRATO_SOCIAL",
    "BALANCO_PATRIMONIAL",
    "ATESTADO_CAPACIDADE_TECNICA",
  ],
  convite: [
    "CNPJ",
    "CERTIDAO_FEDERAL",
    "FGTS",
    "CNDT",
    "DECLARACAO",
    "CONTRATO_SOCIAL",
  ],
} as const;