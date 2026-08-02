import type {
  AlertaLicitacaoItem,
  AlertaLicitacaoSearchOutput,
} from "@/server/integrations/ai-lab/contracts";
import { searchRadarAlerta } from "@/server/integrations/ai-lab";
import type { PncpSearchItem } from "@/server/services/radar/radar-server-types";

type SearchAlertaInput = {
  query?: string;
  uf?: string;
  pageSize?: number;
};

export async function searchAlertaLicitacao(
  input: SearchAlertaInput
): Promise<AlertaLicitacaoItem[]> {
  const result: AlertaLicitacaoSearchOutput = await searchRadarAlerta({
    palavra_chave: input.query,
    uf: input.uf,
    licitacoesPorPagina: input.pageSize ?? 50,
  });

  return result.licitacoes ?? [];
}

export function mapAlertaLicitacaoToRadarItem(
  item: AlertaLicitacaoItem
): PncpSearchItem {
  const year =
    String(item.abertura_datetime).slice(0, 4) ||
    String(new Date().getFullYear());

  return {
    numeroControlePNCP: `AL-${item.id_licitacao}`,
    anoCompra: Number(year),
    sequencialCompra: item.id_licitacao,
    objetoCompra: item.objeto || item.titulo || "",
    modalidadeNome: item.tipo || "",
    orgaoEntidade: {
      cnpj: "",
      razaoSocial: item.orgao || "",
    },
    unidadeOrgao: {
      ufSigla: item.uf || "",
      municipioNome: item.municipio || "",
      codigoUnidade: "",
      nomeUnidade: item.orgao || "",
    },
    numeroCompra: item.processo || "",
    processo: item.processo || "",
    dataPublicacaoPncp: item.abertura_datetime || "",
    dataAberturaProposta: item.abertura_datetime || "",
    dataEncerramentoProposta: "",
    situacaoCompraNome: "",
    valorTotalEstimado: null,
    linkSistemaOrigem: item.link || "",
    linkProcessoEletronico: item.linkExterno || "",
  };
}
