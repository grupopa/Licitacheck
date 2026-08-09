# LicitaCheck UX Architecture — VNext

Data: 09/08/2026  
Status: arquitetura de informação para migração incremental.

## Objetivo

Uma jornada operacional contínua:

`Encontrar → Decidir → Propor → Ganhar → Executar → Comprar → Entregar → Faturar → Receber → Aprender`

Cada tela expõe contexto, estado e próxima ação; módulos não parecem produtos diferentes.

## Navegação global

| Grupo | Item | Papel |
|---|---|---|
| Início | Command Center | prioridades transversais, não dashboard decorativo |
| Oportunidades | Radar | descoberta, busca e matching |
| Oportunidades | Pipeline | decisão, análise e avanço comercial |
| Comercial | Propostas | preparo, validação e envio |
| Operação | Execuções | workspaces pós-vitória |
| Operação | Compras | visão transversal de pedidos ativos |
| Operação | Entregas | visão transversal de entrega e aceite |
| Financeiro | Financeiro operacional | faturamento, a receber, recebido e margem |
| Recursos | Fornecedores | preço, prazo, pedidos e contato |
| Recursos | Agenda | prazos e eventos |
| Configurações | Configurações | conta, empresa, matching, notificações, integrações, equipe e plano/cobrança SaaS |

Não exibir Acceptance, itens, recebimentos, pagamentos e custos operacionais como módulos globais: são objetos contextuais de workspaces.

## Profundidade e breadcrumbs

1. Sidebar global.
2. Workspace do objeto.
3. Tabs contextuais agrupadas.

Breadcrumb informa localização em contexto profundo, sem criar quarto nível:

`Oportunidades › Pregão 90042/2026 › Execução › Pedido de Compra 0032`

Não usar breadcrumb em Home, Radar, Pipeline ou listas globais.

## Objetos e workspaces

| Objeto | Workspace | Resumo inicial | Navegação contextual |
|---|---|---|---|
| Oportunidade | Opportunity Workspace | processo, órgão, valor, sessão, aderência, decisão | Visão geral, análise, itens, proposta, documentos, histórico |
| Execução | Post-Win Workspace | instrumento, valor adjudicado, saldo, prazo, próxima ação | Visão geral, fornecimento, compras, entregas, faturamento, financeiro, histórico |
| Fornecedor | Supplier Workspace | contato, últimos preços, pedidos, pontualidade | Visão geral, preços, pedidos, documentos |
| Pedido de Compra | Purchase Workspace | fornecedor, valor, prazo, recebimento, próxima ação | Itens, recebimentos, histórico |
| Entrega | Delivery Workspace | órgão, prazo, saldo, aceite e próxima ação | Itens, aceite, ocorrências, histórico |

Objetos secundários aparecem inline ou em drawer quando preservam fluxo: `ExecutionItem`, `SupplyOrderItem`, `InboundReceipt`, `Acceptance`, `InvoiceItem`, `Receivable`, `Payment` e `OperationalCost`.

## Command Center

Resposta única: **o que exige ação agora?**

1. Agora: sessão/proposta hoje, prazo vencido, atraso, recebível vencido.
2. Próximas ações: ordem sem compra, aceite aguardando, faturamento elegível, recebível próximo.
3. Oportunidades: novas de alta aderência.
4. Operação: exceções de compras e entregas.
5. Financeiro: faturar, a receber, vencido, margem.

Cada sinal abre entidade ou ação existente. Métrica sem decisão fica fora da Home.

## Radar

Representação principal: lista/tabela densa e escaneável, não grid de cards.

Ordem de leitura: objeto → órgão → local → valor → sessão/prazo → aderência → próxima ação. Desktop reduz detalhes gradualmente conforme largura; mobile conserva objeto, prazo, estado e ação. Filtros: busca, quick filters, filtros avançados, chips ativos discretos e limpar filtros. Saved views ficam como extensão futura, sem backend novo.

## Pipeline, proposta e decisão

Pipeline mantém Kanban somente para decisão comercial; card compacto mostra identidade, prazo, valor e próxima ação. Opportunity Workspace evita telas paralelas de análise e proposta. Proposta organiza contexto, itens, pricing, condições, preview e validação; pendências são lista específica junto à ação de finalizar.

## Execução pós-vitória

Summary bar + progresso discreto + tabs, nunca nove cards.

`Ganhou ✓ · Instrumento ✓ · Ordem ✓ · Compra ✓ · Recebimento ✓ · Entrega atual · Faturamento — · Recebimento —`

Cor somente em exceção/estado atual. Próxima ação muda com lifecycle: criar compra, registrar recebimento, registrar entrega, registrar aceite, faturar ou registrar pagamento.

## Financeiro operacional

Separar visualmente resultado econômico de caixa:

- Resultado: receita, custos, lucro, margem.
- Caixa: faturado, recebido, a receber, vencido.

Margem positiva não sugere dinheiro recebido. Vencido recebe ênfase; valores saudáveis ficam neutros. Tabelas levam para Fatura, A Receber e Pagamento no contexto correto.

## Busca e teclado

`⌘K`/`Ctrl+K`: busca processo, oportunidade, órgão, fornecedor, pedido, entrega e NF conforme APIs existentes. Ações seguras futuras: abrir Radar, criar proposta, registrar entrega, registrar pagamento. Não simular busca universal sem dados. Teclado adicional só em workflows comprovados: Enter abre, Escape fecha overlay; `j/k` somente em lista que o suporte claramente.

## Papéis e mobile

Papéis alteram prioridade, não geram produtos diferentes. Gestor/diretoria veem prioridades e resultados; analista destaca descoberta e proposta; compras destaca pedidos e fornecedores; operação destaca entregas; financeiro destaca faturamento e cobrança.

Mobile: alertas, consulta, aprovação e registros rápidos. Desktop: Radar, análise, precificação, tabelas e consolidação financeira. Notebook 1366×768 é breakpoint de qualidade obrigatório.

## Guardrails de migração

- Rotas, serviços, APIs, regras e testes de domínio permanecem.
- Migrar domínio por domínio com feature parity.
- Não criar RBAC, saved views, search backend, dark mode ou analytics novos sem requisito operacional.
- Cada tela nova deve validar dados longos, estados vazios, erro recuperável, loading, keyboard e responsividade.
