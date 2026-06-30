import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  gerarMonitorRecebimento,
  type DadosRecebimento,
  type TipoRecebimento
} from "@/server/services/compliance/recebimento-monitor-service";

const itemEntregueSchema = z.object({
  descricao: z.string().min(1),
  quantidade: z.number().nonnegative(),
  unidade: z.string().min(1),
  conforme: z.boolean(),
  observacao: z.string().optional()
});

const recebimentoRequestSchema = z.object({
  numero_contrato: z.string().min(1, "Informe o número do contrato"),
  objeto_contrato: z.string().min(1, "Informe o objeto do contrato"),
  orgao_contratante: z.string().min(1, "Informe o órgão contratante"),
  cnpj_contratada: z.string().min(11).max(18),
  valor_contrato: z.number().nonnegative(),
  data_entrega: z.string().min(1, "Informe a data de entrega"),
  prazo_recebimento_provisorio_dias: z.number().int().positive().max(365),
  prazo_recebimento_definitivo_dias: z.number().int().positive().max(365),
  itens_entregues: z.array(itemEntregueSchema).optional(),
  tipo: z.enum(["provisorio", "definitivo"]).optional()
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = recebimentoRequestSchema.parse(await request.json());

    const { tipo: tipoSolicitado, ...dadosRaw } = body;
    const dados: DadosRecebimento = dadosRaw;

    const tiposParaCalcular: TipoRecebimento[] = tipoSolicitado
      ? [tipoSolicitado]
      : ["provisorio", "definitivo"];

    const resultados = tiposParaCalcular.map((tipo) =>
      gerarMonitorRecebimento(dados, tipo)
    );

    return NextResponse.json(
      {
        contrato: {
          numero: dados.numero_contrato,
          objeto: dados.objeto_contrato,
          orgao: dados.orgao_contratante,
          cnpj: dados.cnpj_contratada
        },
        recebimentos: resultados,
        userId: user.id
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/tools/recebimento",
      fallbackMessage: "Falha ao gerar monitor de recebimento contratual."
    });
  }
}
