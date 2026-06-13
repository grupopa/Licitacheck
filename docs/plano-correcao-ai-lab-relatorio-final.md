# Plano Definitivo — Correção do Fluxo de Relatório AI LAB

## Contexto do problema
No fluxo de `Analisar edital`, a análise executa, mas o sistema pode permanecer na pré-análise heurística e não exibir o relatório profissional do AI LAB.

## Evidência confirmada
Durante a investigação, a API de status retornou estado inconsistente:

```json
{
  "status": "completed",
  "pipelineStatus": "ANALYZED",
  "reportSource": "local_preliminary",
  "professionalReport": null
}
```

Isso indica que o backend pode marcar como concluído mesmo sem `professionalReport`.

---

## Objetivo
Garantir que:
1. `completed` só exista com relatório profissional real.
2. A UI não pare no preliminar enquanto o relatório final não estiver persistido.
3. O fluxo tenha reconciliação assíncrona robusta e observabilidade.

---

## Fase 1 — Contrato de status único (Backend)

### Regra obrigatória
- `processing`: análise em andamento.
- `completed_preliminary`: só pré-análise disponível.
- `completed`: relatório profissional disponível (`professionalReport` obrigatório).
- `failed`: erro terminal.

### Alterações
1. Ajustar lógica de status em `server/services/radar/radar-analysis-pipeline.ts`.
2. Ajustar mapeamento de lifecycle/report source em `lib/radar-analysis.ts`.
3. Garantir que `app/api/analysis/status/[id]/route.ts` não devolva `completed` com `professionalReport = null`.

### Critério de aceite
- Estado inválido `completed + professionalReport null` deixa de existir.

---

## Fase 2 — UI resiliente no detalhe

### Alterações
1. Em `components/radar/radar-opportunity-detail-page.tsx`, considerar finalizado apenas quando `professionalReport` existir.
2. Se vier `completed_preliminary`, manter polling e estado de espera.
3. Exibir mensagens claras:
   - "Pré-análise pronta"
   - "Aguardando relatório completo do AI LAB"
   - "Relatório completo disponível"

### Critério de aceite
- Usuário não fica preso em pré-análise quando relatório final ainda está chegando.

---

## Fase 3 — Reconciliação assíncrona do relatório AI LAB

### Alterações
1. Revisar polling e reconsulta do job AI LAB em:
   - `server/integrations/ai-lab/operations/pncp.ts`
   - `server/integrations/ai-lab/client.ts`
2. Persistir snapshot final no mesmo `analysisId` ao receber `professionalReport`.
3. Reemitir status para o frontend assim que relatório final for salvo.

### Critério de aceite
- Transição automática de `completed_preliminary` para `completed` quando AI LAB finaliza.

---

## Fase 4 — Observabilidade e guardrails

### Alterações
1. Logar sempre:
   - `analysisId`
   - `lifecycleStatus`
   - `pipelineStatus`
   - `reportSource`
   - `hasProfessionalReport`
2. Criar alerta para estado inválido:
   - `completed && professionalReport == null`
3. Pontos de instrumentação:
   - `server/services/radar/radar-analysis-pipeline.ts`
   - `app/api/analysis/status/[id]/route.ts`

### Critério de aceite
- Time consegue detectar e auditar qualquer regressão em minutos.

---

## Fase 5 — Testes de regressão obrigatórios

### Backend
1. `processing` -> `completed_preliminary` quando só heurística existe.
2. `processing/completed_preliminary` -> `completed` quando `professionalReport` existe.

### Frontend
1. Polling continua em preliminar.
2. UI troca automaticamente para relatório final quando disponível.
3. Sem refresh manual.

### Arquivos-alvo principais
- `lib/radar-analysis.ts`
- `components/radar/radar-opportunity-detail-page.tsx`
- `server/services/radar/radar-analysis-pipeline.ts`

---

## Rollout recomendado
1. Feature flag para "novo contrato de status".
2. Staging completo com dados reais anonimizados.
3. Produção em ondas: 10% -> 50% -> 100%.
4. Monitorar:
   - taxa de `completed_preliminary` prolongado,
   - ocorrência de `completed` inválido,
   - tempo médio até relatório final.

---

## O que não é causa raiz (somente ruído)
1. Erro de console `cdn-cgi/rum` por CORS (telemetria Cloudflare).
2. Warning `window.styleMedia is deprecated`.

Esses pontos não explicam o problema do relatório final.

---

## Definição de pronto (DoD)
1. Nunca mais existir `completed` com `professionalReport` nulo.
2. Usuário sempre ver transição automática preliminar -> final.
3. Logs e alertas cobrirem estados críticos.
4. Testes cobrirem contrato de status e comportamento da UI.
