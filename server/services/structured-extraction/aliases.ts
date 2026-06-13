import { normalizeSearchText } from "@/lib/text";
import type { StructuredFieldKey } from "@/server/services/structured-extraction/types";

export const FIELD_ALIASES: Record<StructuredFieldKey, string[]> = {
  tipo_procedimento: ["pregao eletronico", "dispensa eletronica", "concorrencia", "inexigibilidade", "aviso de dispensa"],
  numero_processo: ["processo administrativo", "processo", "numero do processo", "proc."],
  numero_compra: ["compra", "comprasgov", "edital", "pregao", "dispensa", "aviso de dispensa"],
  uasg: ["uasg", "unidade compradora"],
  orgao: ["orgao", "contratante", "prefeitura", "secretaria", "unidade compradora", "municipio"],
  objeto: ["objeto", "do objeto", "objeto da contratacao", "descricao do objeto", "objeto da licitacao"],
  valor_estimado: ["valor total estimado", "valor estimado", "valor maximo", "preco estimado", "valor global", "valor total global"],
  criterio_julgamento: ["criterio de julgamento", "tipo de julgamento", "menor preco", "maior desconto", "tecnica e preco"],
  plataforma: ["compras.gov.br", "comprasnet", "bll", "bbmnet", "licitar digital", "portal de compras", "sistema eletronico"],
  data_publicacao: ["data de publicacao", "publicacao", "publicado em", "divulgacao"],
  propostas_inicio: ["periodo de propostas", "recebimento de propostas", "envio de propostas", "cadastro de propostas", "inicio das propostas", "inicio de recebimento"],
  propostas_fim: ["periodo de propostas", "fim de recebimento de propostas", "data limite", "encerramento de propostas", "ate"],
  lances_inicio: ["periodo de lances", "etapa de lances", "inicio dos lances", "inicio da disputa", "periodo de disputa"],
  lances_fim: ["periodo de lances", "fim dos lances", "encerramento da disputa", "fim da disputa", "periodo de disputa"],
  abertura_inicio: ["abertura", "data de abertura", "abertura das propostas", "abertura da sessao publica"],
  sessao_inicio: ["sessao publica", "abertura da sessao", "data da sessao", "inicio da disputa", "periodo de lances"],
  sessao_fim: ["fim da sessao", "encerramento da sessao", "periodo de lances", "fim da disputa"],
  esclarecimentos_prazo: ["esclarecimentos", "pedido de esclarecimento", "solicitacao de esclarecimento"],
  impugnacao_prazo: ["impugnacao", "pedido de impugnacao", "impugnar"],
  exclusivo_me_epp: ["exclusivo para me/epp", "participacao exclusiva", "beneficio me/epp", "preferencia para me/epp"],
  modo_disputa: ["modo de disputa", "aberto e fechado", "aberto", "fechado", "dispensa com lances"],
  itens_lotes: ["item unico", "lote unico", "itens", "lotes", "grupos"],
  prazo_execucao: ["prazo de execucao", "inicio da execucao", "ordem de servico", "prazo de conclusao"],
  prazo_vigencia: ["prazo de vigencia", "vigencia do contrato", "vigencia contratual"],
  local_execucao: ["local de execucao", "local da prestacao", "local de entrega", "endereco", "municipio"],
  pagamento_resumo: ["pagamento", "parcela unica", "liquidacao", "recebimento definitivo"],
  habilitacao_resumo: ["habilitacao", "qualificacao tecnica", "regularidade fiscal", "sicaf"],
  observacoes_relevantes: ["subcontratacao", "visita tecnica", "garantia", "prazo curto", "exclusivo", "pagamento"],
  submission_method: ["modalidade de proposta", "forma de envio", "meio de envio", "forma de apresentacao", "como enviar proposta", "como submeter"],
  submission_url: ["portal de submissao", "sistema de proposta", "sistema eletronico de proposta", "endereço eletronico", "endereco eletronico", "link de envio", "url de envio", "portal de propostas"],
  submission_email: ["email para envio", "e-mail para envio", "endereco eletronico para envio", "endereço eletrônico para envio", "envio por e-mail", "envio por email", "proposta por email", "proposta por e-mail", "mendix@compras", "email de proposta"]
};

export function normalizeForMatch(value: string) {
  return normalizeSearchText(value);
}

export function aliasHits(field: StructuredFieldKey, text: string) {
  const normalized = normalizeForMatch(text);
  return FIELD_ALIASES[field].filter((alias) => normalized.includes(normalizeForMatch(alias)));
}

export function hasAlias(field: StructuredFieldKey, text: string) {
  return aliasHits(field, text).length > 0;
}
