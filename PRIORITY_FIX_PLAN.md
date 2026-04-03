## Fix Immediately
Critical issues blocking real use

1. Corrigir crash no modal de conexão de monitoramento (`API`/`EMAIL` sem campos obrigatórios).
2. Corrigir bug de auto-submit no wizard de análise de concorrente (pulo da etapa final).
3. Alinhar CTAs com permissão do plano (evitar links para `/analyses/new` quando bloqueado).
4. Corrigir strings corrompidas no cadastro (`N?o`, `comunica??o`, `J?`).
5. Definir fallback operacional para `Gerar relatorio IA` quando provedor estiver indisponível.

## Fix Before First Customer Expansion
High-priority issues harming trust/usability

1. Padronizar copy PT-BR com acentuação correta em menus, títulos, status e mensagens.
2. Ajustar detecção de portal para incluir variações legadas relevantes (`comprasnet.gov.br`).
3. Corrigir título do header em `/onboarding` (evitar fallback `Workspace`).
4. Remover duplicidade de CTAs de upload e simplificar microinterações.
5. Adicionar confirmação para ações destrutivas em monitoramento (`Remover`).
6. Revisar mensagens de erro técnicas expostas ao usuário final (IA e integrações).

## Fix Later / Improvements
Non-blocking but valuable improvements

1. Revisar terminologia para aderência ao mercado de licitações (ex.: análise de viabilidade, habilitação, desclassificação).
2. Melhorar feedback de progresso em operações longas (`Reprocessar análise`, geração de relatório).
3. Tornar texto de notificações mais natural (evitar construções como `notificacao(oes)`).
4. Tornar pipeline mais transparente sobre etapas ocultas (`NOVA_OPORTUNIDADE`, `EM_TRIAGEM`).
5. Adicionar auditoria automatizada de copy (lint/check para acentuação e mojibake).

## Suggested Execution Order (Pragmatic)

1. **Stability sprint (1-2 dias)**: wizard + monitoring modal + CTA por plano.
2. **Trust sprint (1-2 dias)**: correções de copy crítica + fallback IA + mensagens de erro.
3. **Usability sprint (2-4 dias)**: simplificação de botões, confirmações destrutivas e consistência de navegação.
