export type CertidaoTipo =
  | "FEDERAL"
  | "FGTS"
  | "CNDT"
  | "ESTADUAL"
  | "MUNICIPAL"
  | "FALENCIA"
  | "OUTRA";

export type CertidaoStatus =
  | "OK"
  | "IRREGULAR"
  | "VENCIDA"
  | "PENDENTE_UPLOAD"
  | "MANUAL"
  | "ERRO"
  | "NAO_ENCONTRADO";

export type CertidaoModo = "AUTOMATICO" | "ASSISTIDO" | "UPLOAD";

export type CertidaoAcao = "BAIXAR" | "EMITIR" | "ENVIAR" | "VALIDAR";

export interface CertidaoResult {
  tipo: CertidaoTipo;
  status: CertidaoStatus;
  modo: CertidaoModo;
  validade: string | null;
  emissor: string | null;
  url_emissao: string | null;
  pdf_url?: string | null;
  pdf_base64?: string | null;
  mensagem: string;
  instrucao?: string | null;
  acao: CertidaoAcao;
  fonte: string;
  metadata?: Record<string, any>;
}

export interface CertidoesWorkerResult {
  cnpj: string;
  empresa?: string | null;
  estado?: string | null;
  municipio?: string | null;
  score_regularidade: number;
  score_label?: "Regularidade alta" | "Atenção necessária" | "Risco de habilitação";
  certidoes: CertidaoResult[];
}
