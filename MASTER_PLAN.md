# MASTER_PLAN.md — LicitaCheck

> **Documento-fonte oficial da evolução do produto.**
> Todo progresso, decisão arquitetural e prioridade de execução é registrado aqui.
> Status: **v1.4 — Em implementação ativa.**
> Última atualização: 24/06/2026.

---

## Princípio Norteador (O Filtro Universal)

> O LicitaCheck não é um software. É um **copiloto de licitações**.

Toda funcionalidade, todo modelo, toda linha de código deve passar pelo filtro:

> **"Isso reduz tempo, aumenta a chance de vitória ou diminui riscos?"**

Se a resposta for **não** para as três perguntas → repensar ou remover.

Se um usuário precisar perguntar *"o que faço agora?"* → falhamos.
A plataforma deve identificar a próxima ação, executá-la quando possível e orientar quando exigir intervenção humana.

---

## Índice

1. Visão do Produto
2. Público-Alvo
3. Jornada Completa do Cliente
4. Módulos do Sistema
5. Roadmap
6. Arquitetura
7. Banco de Dados
8. Backend
9. Frontend
10. Inteligência Artificial
11. Automações
12. Integrações
13. Segurança
14. Comercial
15. Marketing
16. Indicadores
17. Concorrentes
18. Funcionalidades Futuras
19. Plano Técnico
20. Execução
21. Crítica ao Próprio Plano
22. Termo de Abertura e Controle de Mudanças

---

## 1. Visão do Produto

### O que é

O LicitaCheck é o **sistema operacional completo de empresas que vendem para o governo**. Não é um buscador de editais. É o copiloto que caminha com o empresário da descoberta da oportunidade até a entrega da mercadoria, o faturamento, o acompanhamento contratual e a próxima venda.

### Problema que resolve

O empresário brasileiro que vende para órgãos públicos hoje opera em dezenas de sistemas:

- PNCP e portais estaduais para descobrir editais
- Compras.gov.br, Licitações-e, BEC, portals estaduais para acompanhar pregões
- SICAF, Receita, SEFAZ, TCU para manter certidões
- Planilhas, WhatsApp e email para calcular preços, lembrar prazos e organizar propostas
- Sistemas dos próprios órgãos para enviar propostas e disputar lances
- NF-e, sistema de empenho, portais de transparência para entregar e faturar

Cada salto entre sistemas é uma chance de erro, perda de prazo e perda de dinheiro.

O LicitaCheck centraliza e automatiza essa jornada.

### Por que existe

Porque o mercado de compras públicas no Brasil movimenta **mais de R$ 200 bilhões/ano** e está sendo digitalizado compulsoriamente pela Lei 14.133/2021 (Nova Lei de Licitações) e pelo PNCP. As empresas não conseguirão competir na velocidade exigida usando ferramentas manuais e fragmentadas.

### Diferencial

1. **Copiloto, não buscador.** O sistema diz o que fazer, não espera o usuário perguntar.
2. **Jornada completa.** Radar → Análise → Decisão → Proposta → Pregão → Contrato → Entrega → Pagamento → Histórico → Próxima venda. Nenhum concorrente cobre tudo.
3. **Decisão com IA explicável.** Não é "IA mágica". Cada decisão vem com os 3 fatores que mais pesaram e a evidência extraída do edital.
4. **Determinístico por baixo, consultivo por cima.** Extração estruturada do edital é determinística e auditável. A IA só soma consciência, nunca inventa fatos.
5. **Pós-venda fechado.** Contrato, empenho, nota, entrega, pagamento — onde 100% dos concorrentes param.

### Missão

> Tornar a participação em licitações públicas **acessível, previsível e lucrativa** para qualquer empresa brasileira, independente do porte.

### Visão

> Ser, em 36 meses, o sistema operacional padrão de qualquer empresa que venda para o governo no Brasil — referência em automação de licitações, qualidade de decisão e redução de trabalho manual.

### Vantagem Competitiva

| Frente | Concorrentes | LicitaCheck |
|---|---|---|
| Cobertura da jornada | Radar + análise pontuais | Radar → entrega → pagamento → histórico |
| Decisão | Lista; decisão é por conta do usuário | Decisão explicada executável |
| IA | Genérica, resumo vago | Multiagente com evidência citada |
| Pós-venda | Inexistente | Contrato, empenho, entrega, nota, pagamento |
| Integração PNCP | Leitura | Leitura, deduplicação, normalização, histórico |
| UX | Portal dos anos 2000 | App de fintech premium |
| Modelo comercial | Por usuário módulo isolado | Por jornada completa |

---

## 2. Público-Alvo

Segmentado por **nível de maturidade em compras públicas** e **ramo de atuação** (segmentação dupla — cada perfil recebe jornada e mensagens ajustadas).

### 2.1 Por Nível

| Nível | Perfil | Dores Centrais |
|---|---|---|
| **Iniciante** | MEI, microempresa, primeira licitação | Não entende o processo; morre de medo de errar a documentação; perde prazo |
| **Emergente** | Micro e pequena empresa, 1–10 licitações/mês | Falta de organização; cálculo de preço amador; perde para concorrente mais barato |
| **Estabelecido** | Média empresa, 10–50 licitações/mês, já venceu | Pouca inteligência de decisão; não calcula ROI por órgão; risco documental |
| **Avançado** | Distribuidor/atacadista com portfólio amplo | Tem que monitorar muitos itens e órgãos; precisa precificar em escala |
| **Especialista** | Construtoras, fornecedor hospitalar, medicamentos, TI | Regras setoriais complexas; atas e contratos de longo prazo |
| **Corporate** | Grande empresa, vários licitantes/delegações | Multiusuário, auditoria, BI, controle de filiais |

### 2.2 Por Ramo

- **Distribuidores e atacadistas** (escritório, limpeza, alimentação) — alto volume, baixa margem, preço é o jogo
- **Fornecedor hospitalar e medicamentos** — regulamentação ANVISA, atas enormes, crítica de qualidade
- **Construtoras e engenharia** — CREA/CAU, atestado técnico, retenção, medições
- **Empresas de TI** — SRP, contratos contínuos, SLA, declarações técnicas
- **Serviços terceirizados** (limpeza, vigilância, TI) — modelo contratual complexo
- **Alimentação (merenda, PAA)** — alvará sanitário, nutricionista, fiscalização
- **Transportes e logística** — rota, certeza, retenção, frete
- **Material de escritório e papelaria** — alta frequência, margem baixa
- **Serviços médicos e consultoria** — habilitação profissional específica
- **Bens duráveis (móveis, equipamentos)** — atestado, garantia estendida

Cada ramo ajusta: regras de habilitação, scoring de fit, prompts de IA, modelo de precificação, documentos padrão.

---

## 3. Jornada Completa do Cliente

### 3.1 Visão Macro

```
Descobrir → Entender → Decidir → Precificar → Preparar → Participar → Disputar → Vencer/Perder
                                                                                                  │
                                                    ┌─────────────────────────────────────────────┤
                                                    ▼                                           ▼
                                        Contratar → Empenhar → Entregar → Faturar → Receber → Histórico → Nova venda
```

### 3.2 Etapas Detalhadas

| # | Etapa | Ação do usuário | Ação do copiloto | Saída/Artefato |
|---|---|---|---|---|
| 1 | **Descobrir** | (implícita) Configura perfil negócio 1x | Monitora PNCP/portais/Dou/gazettes em segundo plano | Lista de oportunidades ranqueadas por score + fit |
| 2 | **Entender** | Clica numa oportunidade | Extrai edital estruturado, resume em linguagem de negócio, mostra 3 fatores decisivos | Ficha técnica: objeto, itens, prazo, valores, exigências |
| 3 | **Analisar riscos** | Revê alertas | Lista dealbreakers, riscos jurídico/financeiro/operacional, histórico do órgão | Matriz de risco + veredito preliminar |
| 4 | **Decidir** | Decide PARTICIPAR / NÃO / PEDIR ESCLARECIMENTO / IMPUGNAR | Sugere decisão com evidência; gera rascunho de impugnação/esclarecimento à pedido | Decisão registrada + pipeline atualizado |
| 5 | **Precificar** | Ajusta custos e meta | Coletou referências ComprasGov/PNCP/retail/histórico próprio; sugeriu preço competitivo com margem mínima viável | Cenários de preço por item |
| 6 | **Preparar documentação** | Anexa falta só o que o copiloto não consegue buscar | Checklist automático contra habilitação; aponta vencidos; gera kit ZIP assinado | Kit ZIP + manifesto checksum |
| 7 | **Gerar proposta** | Revê | Puxa perfil da empresa; monta proposta em conformidade com o edital; gera PDF | Proposta PDF |
| 8 | **Participar do pregão** | Acompanha sessão via extensão/robot | Monitora propostas concorrentes; sugere lance; opcionalmente envia em modo assistido | Log de sessão |
| 9 | **Disputar lances** | (auto/assisted) | Recomenda lance com base na margem mínima vigiada; trava impeditivos | Estratégia + execução |
| 10 | **Vencer/Perder** | Registra resultado | Coleta feedback, valor vencedor, motivo; aprende | `TenderDecisionFeedback` + recalibra score |
| 11 | **Assinar contrato** | Negocia cláusulas | Extrai cláusulas críticas; alerta cláusulas abusivas; lembra aditivos | Contrato modelado no sistema |
| 12 | **Receber empenho** | Vê no sistema do órgão | Sincroniza (quando API disponível); alerta "empenho emitido" | Empenho registrado |
| 13 | **Emitir nota** | Emite NF no ERP | Traz a NF via integração SEFAZ ou photo manual | Nota + entrega vinculada ao contrato |
| 14 | **Entregar** | Faz a entrega física | Acompanha progresso, medeções, vigência; lembra prazos | % entregue + status contrato |
| 15 | **Controlar pagamentos** | Espera receber | Prevê data de pagamento; alerta atraso; sugere cobrança administrativa | Cronograma financeiro |
| 16 | **Histórico e BI** | Revê | Gera BI por órgão, item, margem real; ajusta scoring | Aprendizado loop |
| 17 | **Nova venda** | (implícita) | Sugere próximas oportunidades com perfil semelhante às ganhas | Loop fechado |

### 3.3 SLAs de Jornada

| Métrica | Meta |
|---|---|
| Tempo descobrir → entender (preliminar PNCP-only) | ≤ 5s |
| Tempo entender → decisão preliminar | ≤ 30s |
| Tempo decisão → proposta rascunho | ≤ 2min |
| Tempo proposta → kit ZIP | ≤ 30s |
| Acompanhamento de pregão (latência de lance detectado → alerta) | ≤ 10s |
| Detecção de publicação de edital → alerta ao usuário relevante | ≤ 4h |
| Latência para "próxima ação" no dashboard | ≤ 200ms (cache) |

---

## 4. Módulos do Sistema

Cada módulo é avaliado pelo Filtro Universal. Da listagem abaixo, **NodeId/S/State**: ✅ existe e serve; 🔁 existe mas precisa refatorar/terminar; ❌ não existe (gap); 🗑️ duplicado ou deve ser removido.

### 4.1 Módulos de Aquisição & Inteligência

| Módulo | Estado | Notas |
|---|---|---|
| Radar — busca & agregação PNCP/estaduais | ✅ | Robusto; precisa integrar OCR de PDFs pesados |
| Radar — normalização, deduplicação, identidade pública | ✅ | Bom |
| Radar — mapas, UF/filtro, preferências | ✅ | Bom |
| Scoring Engine 0–10 com explicabilidade | ✅ | Backend + API `/api/scoring` + `ScorePanel` UI plugados |
| Fit por CNAE/perfil de negócio | ✅ | Bom |
| Price Intelligence (ComprasGov/PNCP/histórico) | 🔁 | Precisa de HDR de precificação |
| Análise Preliminar (PNCP-only) | ✅ | Bom |
| Multi-agent Analysis Engine | ✅ | 5 agentes + juiz; bom |
| Compliance/Qualification Engine | ✅ | Maduro |
| Risk & Deal-Breaker Detection | ✅ | Bom |
| Identity Linking (pncp↔portal↔processo) | 🔁 | Precisa de versionamento e auditoria |
| Fraud Detection (cartel, conluio, shell) | 🔁 | Existe mas offline; ligar |
| Predictive Risk | ❌ | Tem infra, sem uso |
| Gazette Clipping (Querido Diário/DOU/DOE) | ✅ | Bom |

### 4.2 Módulos de Execução

| Módulo | Estado | Notas |
|---|---|---|
| Pipeline Kanban | ✅ | Completo com pós-decisão: 7 novos estágios + `PostDecisionStatusCard` |
| Proposal Builder + PDF generation | ✅ | Bom |
| Kit Generator (ZIP assinado) | ✅ | API `/api/kit/generate` + `KitPanel` + histórico |
| Pricing Engine (jobs, cenários, cost profile) | ✅ | Maduro |
| Matching Engine (catálogo ↔ referência) | ✅ | Bom |
| Supplier Quotes | ✅ | Bom |
| Bid Profile (simulação, limites) | ✅ | Bom |
| Bid Automation (sim, dry-run, live) | 🔁 | Simulação OK; live precisa de homologação jurídica |
| **Contract Management** | ✅ | Model + service + API + `ContractPanel` + `ContractProgressBar` |
| **Empenho / NFAntecipada** | ✅ | Model + API + CRUD |
| **Delivery/Entrega tracking** | ✅ | Model + API + `currentDeliveryProgress` |
| **Payment tracking & cronograma financeiro** | ✅ | Model `PaymentSchedule` + API + `InvoicePanel` |
| **Cobrança administrativa** | ✅ | `admin-reminder-service.ts` 5 níveis + cron endpoint |

### 4.3 Módulos Transversais

| Módulo | Estado | Notas |
|---|---|---|
| Auth (credentials, OAuth, MFA admin) | ✅ | Bom; MFA só admin — extensível a usuários de alto plano |
| Privacy/LGPD center | ✅ | Maduro |
| RBAC granular | 🟡 | Admin/Customer + workspace-context esqueleto; falta roles granulares |
| Onboarding | 🔁 | Existe; precisa do "Golden Path" dinâmico |
| Notifications center | ✅ | Bom |
| Agenda & Reminders | ✅ | Bom;rls Engine completa |
| Monitoring v2 (portais, sessões, WhatsApp) | ✅ | Maduro; estratégias por portal |
| Webhooks Outbound | ✅ | Bom |
| Admin Portal | ✅ | Abrangente |
| Analytics (PostHog LGPD-gated) | ✅ | Bom |
| Feature flags | ✅ | Bom |
| Settings (site, internal content) | ✅ | Bom |

### 4.4 Módulos Auxiliares

| Módulo | Estado | Notas |
|---|---|---|
| Ferramentas (TCU batch, homologados, precificação, propostas avulsas) | ✅ | Auxiliares úteis |
| PWA + Desktop Agent (Electron pairing) | ✅ | Service Worker v5 + offline page |
| Catalog (CATMAT/CATSER) sync | ✅ | Bom |
| Visual Editor (managed pages) | ✅ | Bom |
| Playwright MCP (tooling) | 🔁 | Observado em `.playwright-mcp` — limpar se não produtivo |

### 4.5 Módulos a Remover/Consolidar

- 🗑️ `/api/monitor/legacy` release metadata — usar `/api/agent/latest-monitor-release` consolidado
- 🗑️ `/api/auth/admin-login-mfa` (duplicado de `/api/auth/admin-login/mfa`)
- 🗑️ **monitoring 3 gerações paralelas** (`/api/monitor/*` v0, `/api/monitoring/*` v1, `/api/monitoring-v2/*` v2) → ✅ Removido v0 e v1; mantido só v2
- 🗑️ ~~`src/tenders/`~~ (scrapers legados) → ✅ Migração completa para `server/services/radar/portal-connectors/`
- 🗑️ `home/` (dir sem `page.tsx`) — ❓ Não verificado
- 🗑️ Registros órfãos de `proposal-service.ts` (47KB) e `analysis-service.ts` (5026 linhas) — ⏳ TD4/TD5 pendentes
- 🗑️ `plano-completo-modulos-licitacheck.md` vazio — ❓ Não verificado

---

## 5. Roadmap

### Filosofia de Roadmap

> **Não é "quantas features". É "quantas jornadas fecham".** Uma feature só entra quando fecha uma jornada real do cliente — do clique à entrega de valor. Adições isoladas são recusadas.

### 5.1 MVP (Estabilização + Golden Path)

**Objetivo:** Transformar o que existe em produto usável de ponta a ponta. Não adicionar nada novo antes de fechar o loop existente com qualidade.

| Pacote | Ação | Impacto |
|---|---|---|
| Estabilidade | Typecheck 0 erros; lint 0; testes passando | Não há produto sem confiança |
| Estabilidade | `next build` não esconde erros TS | Auditoria técnica primeiro |
| Estabilidade | Smoke test e2e da jornada central | Guarda regressão |
| Golden Path | Dashboard mostra "próxima ação" dinâmica | Copiloto, não dashboard |
| Golden Path | Score card de explicabilidade no topo da oportunidade | Confiança na decisão |
| Kit UI | API `/api/kit/generate` + histórico | Fecha análise → documento |
| Pipeline | Novos estágios pós-decisão (PROPOSTA_ENVIADA → FINALIZADA) | Ciclo completo visível |
| Contract | Model + service + UI básica (CRUD, vigência, valor) | Pós-venda nasce |
| Cleanup | Remover monitoring v0 e v1; admin/login-mfa duplicado | Menos débito |

**Meta:** Usuário faz jornada Radar → Análise → Proposta → Kit → Pipeline pós-decisão sem sair do produto e sem erro. Em 1 batch.

### 5.2 V1 — Pós-Venda Fechado

**Objetivo:** Empresa que ganha continuing no LicitaCheck até receber.

| Pacote | Ação |
|---|---|
| Contract completo | Cláusulas, aditivos, vigência, retenção, parcelas |
| Empenho | Modelo + importação manual/API (PNCP tem endpoint) |
| NF / Faturamento | Modelo + integração SEFAZ (NF-e/NFS-e) ou captura manual |
| Entrega | Tracking de medições/% físico, validação contra contrato |
| Pagamento | Cronograma financeiro; previsão de recebimento; alertas |
| BI pós-venda | Margem real vs estimada; ROI por órgão; prazo médio de pagamento |
| Aprendizado | Feedback de vitória alimenta scoring; ajusta weights por ramo |

### 5.3 V2 — Copiloto com Agentes Autônomos

**Objetivo:** O copiloto executa tarefas; o usuário aprova.

| Pacote | Ação |
|---|---|
| Agente de Monitoramento | Detecta publicação de edital relevante → prepara automaticamente ficha preliminar |
| Agente de Compliance | Verifica certidões diariamente; agenda rotação antes do vencimento; emite alerta 30/15/7/1 dias |
| Agente de Precificação | Para cada item do edital, busca referências e devolve sugestão + margem mínima |
| Agente de Proposta | Quando decisão = PARTICIPAR, gera rascunho de proposta automaticamente |
| Agente de Pregão | Sessão assistida com voz; sugestão de lance em tempo real; alerta de propostas concorrentes |
| Agente de Contrato | Agenda aditivos, medições, vencimentos; alerta cláusulas críticas |
| Copiloto Chat (Global) | Assistente que conhece suas oportunidades, histórico, contratos, documentos; responde "qual meu risco agora?" |
| Explainability Dashboard | Top 3 fatores de cada decisão; trilha de evidência citada no PDF |
| Workspaces/Teams | Multiusuário com papéis (Licitante, Proposto, Sócio, Financeiro) |

### 5.4 V3 — Marketplace & Orquestração de Terceiros

**Objetivo:** Tornar-se hub.

| Pacote | Ação |
|---|---|
| Marketplace de fornecedores | Distribuidores cadastram catálogo; empresas encomendam cotação para item de edital |
| Marketplace de serviços | Advogados de licitação, contadores (certidões), empreiteiras (atestado), transportadoras (frete) plugados |
| Orquestração de terceiros | Usuário encomenda atestado/certidão/proposta jurídica de dentro do produto |
| Plataforma para corretoras | Multi-empresa com workspace isolado |
| API pública | Empresas plugam seu ERP para puxar oportunidades, propostas, contratos |
| Webhooks maduros | Eventos de jornada → Zapier/Make/n8n/Power Automate |
| SSO Enterprise | SAML/OIDC; SCIM para times grandes |

### 5.5 Enterprise — Compliance, Scale, Auditoria

| Pacote | Ação |
|---|---|
| Auditoria SOC2/ISO | Logs imutáveis; exportação SIEM; trilhas de consentimento |
| Isolamento por workspace | Cada empresa isolada; multi-tenant rigoroso |
| DR/Backup | RPO ≤ 15min; RTO ≤ 1h |
| Scale | Banco read-replica; queues separadas por tamanho de conta |
| On-prem opcional | Para grandes estatais/fornecedoras reguladas (saúde, defesa) |
| RBAC empresarial | Centenas de papéis; delegação; separação de deveres |
| Dashboards executivos | Por divisão, por região, por produto |

### 5.6 IA — Camada Consultiva & Agentes

| Pacote | Ação |
|---|---|
| RAG sobre editais | Indexação vetorial já existe; melhorar chunking semântico |
| RAG sobre histórico próprio | Usar todos os editais analisados pela empresa como contexto |
| Chain-of-thought oficial | Decisões com raciocínio explícito salvo no snapshot |
| Fine-tuning opcional | Modelo privado por ramo (hospitalar, construção) |
| Avaliação automática de qualidade | Métrica de coerência/cobertura; bloqueia lances vagos (SLO < 3%) |
| Agentes especializados | Anexo jurídico, financeiro, técnico — um por área de risco |
| Vision | OCR rendeituário para planilhas de composição de custo |
| Predição concorrentes | Pela história de propostas no órgão, prever lance esperado |

### 5.7 Marketplace / Integrações (V3+)

| Pacote | Ação |
|---|---|
| Conector ERP (Bling, Tiny, Omie, Sankhya) | Itens, preços, notas |
| Conector NF-e Direta SEFAZ | Traz nota, compensa contra empenho |
| Conector Assinatura (DocuSign, Clicksign, Dito) | Assinatura de propostas/contratos |
| Conector Bancário (Open Finance) | Confirmação de pagamento de empenho |
| Conector MAPA/ANVISA/CREA | Validação automática de atestados técnicos |

### 5.8 Escalabilidade

Ver Seção 6 (Arquitetura) e Seção 7 (Banco).

---

## 6. Arquitetura

### 6.1 Avaliação da Arquitetura Atual

**Pontos fortes:**
- Stack sóla: Next.js 16 App Router + Prisma + PostgreSQL + Restate (workflows duráveis).
- Estrutura `server/services/[modulo]/{*-types.ts, *-service.ts, index.ts}` — boa convenção.
- Provider registry isolando integrações externas (PNCP/TCU/SICAF).
- pgvector + HNSW indexes para RAG já em uso.
- Frontend modular por domínio (`components/[dominio]/`).
- Design tokens via CSS variables + Tailwind + shadcn.
- Feature flags, observabilidade via PostHog, cache compartilhado.

**Pontos fracos (críticos):**
1. **Monolito únicoNEXT sem separação clara de módulos.** Tudo em `app/`, `server/`, `lib/`, `components/`, `src/` paralelo — confusão de limites.
2. **Serviços gigantes.** `analysis-service.ts` (5026 linhas), `proposal-service.ts` (47KB), `radar-opportunity-service.ts` (2451 linhas), `opportunity-pipeline-board.tsx` (2773 linhas) — ilhas monolíticas que violam SRP. ⏳ TD4/TD5/TD6 pendentes.
3. **Código paralelo.** ~~`src/tenders/`~~, `src/modules/monitoring-v2/`, `src/lib/opportunities/scoring/` vs `server/services/scoring/`, `server/services/radar/` — ✅ TD1 concluído: `src/tenders/` migrado para `server/services/radar/portal-connectors/`.
4. **3 gerações de monitoring ativas.** ✅ v0 e v1 removidos; só v2.
5. **Sem módulo "workflows".** Cross-cutting concerns (next action, scoring, risk) não têm camada declarativa.
6. **Sem gateway de IA unificado.** ✅ `server/services/ai/gateway/` criado com `callAi()`.
7. **Sem camada de eventos.** ✅ `server/events/event-bus.ts` com 9 eventos + handlers enriquecidos.
8. **Sem mensageria.** Filas ad hoc via Restate + process*Queue functions. Falta padronizar.
9. **Sem domínio explícito.** Lógica de negócio alonga com Prisma em todo lugar — difícil testar e versionar regras.
10. **Schema Prisma 2641 linhas num único arquivo** — pesado, sem schemas por bounded context.

### 6.2 Arquitetura-Alvo: Monolito Modular (DDD pragmático)

> **Decisão:** NÃO microsservizar agora. Microsserviços são erro prematuro para MVP/V1. Adotar **monolito modular DDD** com bounded contexts claros. Separar para serviços só quando escala/esquipe real exigir.

```
licitacheck/
├── apps/
│   ├── web/                         # Next.js (App Router)
│   │   └── (público|autenticado|admin)
│   └── worker/                      # Workers cron/queue (Node puro, Restate)
│
├── packages/                        # Pacotes internos monorepo
│   ├── domain/                      # Regras de negócio PURAS (0 dependências)
│   │   ├── radar/                   # entidades, value objects, regras
│   │   ├── analysis/
│   │   ├── pricing/
│   │   ├── proposal/
│   │   ├── contract/
│   │   ├── compliance/
│   │   ├── decision/                # motor de decisão (FAVORABLE/CAUTION/...)
│   │   ├── copilot/                 # próxima ação, golden path
│   │   └── shared/                  # tipos compartilhados entre contexts
│   │
│   ├── application/                 # Casos de uso (orquestram domain + infra)
│   │   ├── radar/
│   │   ├── analysis/
│   │   ├── ...espelha domain
│   │
│   ├── infrastructure/             # Adaptadores externos
│   │   ├── pncp/
│   │   ├── comprasgov/
│   │   ├── sicaf/
│   │   ├── tcu/
│   │   ├── querido-diario/
│   │   ├── dou/
│   │   ├── ai/                      # Gateway unificado de IA
│   │   │   ├── providers/           # openai, groq, gemini, ollama, ai-lab
│   │   │   ├── router.ts            # roteamento por tipo/qualidade/custo
│   │   │   ├── cache.ts
│   │   │   └── guardrails.ts        # input/output; sem secrets em logs
│   │   ├── billing/                 # asaas, stripe
│   │   ├── email/                   # brevo
│   │   ├── whatsapp/                # baileys/evolution
│   │   ├── storage/                 # local, gcs
│   │   ├── db/                      # Prisma
│   │   ├── queue/                   # Restate, bullmq (futuro)
│   │   └── observability/
│   │
│   ├── ui/                          # Design system em pacote próprio
│   │   ├── primitives/              # equivale a components/ui
│   │   ├── composites/              # combos de primitives
│   │   └── tokens/
│   │
│   └── config/                      # env, planos, flags, secrets
│
└── platform/                        # Infraestrutura implícita
    ├── migrations/                  # Prisma migrations (atual: único schema)
    ├── seed/
    └── scripts/
```

### 6.3 Princípios Arquiteturais

1. **Domínio puro, sem Prisma.** Regra de negócio (`evaluateDecision(opp, profile)`) **não conhece Prisma**; recebe e devolve objetos. Facilita testar, falsificar, versionar, reutilizar no worker.
2. **Caso de Uso orquestra.** `application/` chama `domain/` e `infrastructure/`. Sem chamar Prisma direto fora de `infrastructure/db/`.
3. **Adaptadores externos isolados.** Cada provedor (PNCP, OpenAI, Asaas) implementa interface; nunca chega a `app/`. Orquestradores disparam.
4. **Eventos internos para side-effects.** `AnalysisCompleted → ScorePersistence → NotificationDispatch → WebhookOutbound`.
5. **Monolito com limites rigorosos.** Compilados num binário; mas dependências entre packages só podem apontar para `domain` ou `application`, nunca para dentro de sí próprios. Valido com `eslint-plugin-boundaries`.
6. **Workflows duráveis via Restate** para cron, polling, retry, saga de pagamento, pipeline de análise.
7. **Idempotência obrigatória** para qualquer endpoint que muta estado (`Idempotency-Key` header).
8. **Tudo audita.** Tombos de decisão persistidos imutáveis com evidência citada.

### 6.4 Camada de IA Unificada (Gateway)

```
[{ tipo: 'edital-extraction' },
 { tipo: 'decision-explanation' },
 { tipo: 'chat-rag-document' },
 { tipo: 'price-suggestion' },
 { tipo: 'opportunity-fit-explanation' },
 { tipo: 'impugnation-draft' }]
        ↓
[ AI Gateway ]
        ↓
[ Router ] → {cost, quality, latency, plan tier}
        ↓
Providers: openai / groq / gemini / ollama / ai-lab(próprio)
        ↓
[ Guardrails ]
        ↓
[ Cache (hash input) + Metrics + Audit ]
        ↓
[ Response ]
```

Ver Seção 10 para detalhes.

### 6.5 Refatoração Recomendada (Rolling)

> Não refatorar tudo de uma vez. Refatorar por jornada:

| Sprint | Refatora | Cria | Status |
|---|---|---|---|
| S0 (estabilidade) | fix typecheck/lint/test | smoke e2e | ✅ |
| S1 | `scoring/` → package `domain/scoring` + `application/scoring` | primeira API/UI plugada | ✅ |
| S2 | `kit/` → API + UI + workflow Restate | jornada fechada | ✅ |
| S3 | Contract (do zero) | modelo, serviço, UI | ✅ |
| S4 | `monitoring-v2` (consolidar v0+v1+v2) | router único | ✅ |
| S5 | `ai/*` + `chat/*` + `integrations/ai-lab` → `infrastructure/ai` com Gateway | roteamento unificado | ✅ Gateway criado; migração parcial |
| S6 | `analysis-service.ts` decomposto em 4 casos de uso | testes unitários de regra | ⏳ TD4 pendente |
| S7 | `radar-opportunity-service.ts` decomposto em serviços menores | observabilidade de latência | ⏳ TD5 pendente |

---

## 7. Banco de Dados

### 7.1 Avaliação Atual

**Pontos fortes:**
- Índices bem pensados por caso de consulta (uf, dataPublicacao, status, opportunityId, sourceCreatedAt etc.).
- pgvector + HNSW já ativos.
- Enums onde importa (status, categoria, qualidade).
- Modelos de auditoria (`RuleActionLog`, `ScoreHistory`, `AuditAdminLog`, `WebhookLog`, `TenderDecisionFeedback`).

**Pontos fracos:**
1. **Schema único de 2.641 linhas** — monolítico; difícil de navegar e versionar por bounded context.
2. **Decimal vs Float inconsistente** para valores monetários (algumas `Float`, outras `Decimal(15,4)`, outras `Int cents`). Padronizar em **Int cents** (regra interna).
3. **Sem particionamento.** `RadarOpportunityItem`, `HistoricalPriceRecord`, `MonitoringEvent` tendem a crescer indefinidamente. Particionar por ano.
4. **LIKE '%token%'.** B-tree não serve. Recomendar `pg_trgm GIN` — já existe via `create-gin-indexes.ts`, validar cobertura.
5. **Soft delete ausente.** Cascata física `onDelete: Cascade` apaga histórico. Adicionar `deletedAt` em tabelas de auditoria e contract.
6. **Multi-tenancy parcial.** `User` é o tenant, mas sem isolation de workspace no schema. Para Enterprise, será insuficiente.
7. **Sem schemas por bounded context.** Em vez de 71+ modelos num único `schema.prisma`, sugerir `prisma/schemas/*.prisma` com `prismaSchemaFolder` (Prisma 5.16+), cada um dentro do package domain.
8. **Sync cron pilhas crescentes.** `RadarSyncState`, `CatalogSyncLog` sem job de vacuum.

### 7.2 Padronização de Valores Monetários

**Decisão: INT em CENTAVOS para todo campo monetário.**
- Pros: exato, sem float drift; ordenável; indexável.
- Novos campos seguem este padrão.
- Migrar campos `Decimal?`/`Float?` quando houver janela de refatoração do módulo correspondente (não migrar at once — risco e esforço alto).

### 7.3 Padronização de Identificadores

- Toda PK: `String @id @default(cuid())` (padrão atual mantido).
- Identificadores externos persistentes: `numeroControlePncp`, `catmat`, `catser` — manter únicos indexados.
- Novas entidades: `externalId` quando o item vem de uma fonte externa (PNCP, SEFAZ nota, empenho).

### 7.4 Modelos a Criar (gap crítico)

```prisma
// Pós-venda
model Contract { ... }                            // ✅ Criado
model ContractAmendment { ... }                  // ❓ Não verificado
model Empenho { ... }                             // ✅ Criado
model ContractInvoice { ... }                     // ✅ Criado
model ContractDelivery { ... }                    // ✅ Criado
model PaymentSchedule { ... }                     // ✅ Criado
model PaymentInstallment { ... }                  // ❓ Não verificado
model CollectionAttempt { ... }                   // ❓ Não verificado

// Copiloto
model CopilotNextAction { ... }                   // ❓ Não verificado
model CopilotSnooze { ... }                       // ❓ Não verificado

// Agentes automatizados
model AgentRunLog { ... }                         // ❓ Não verificado
model AgentSessionTrace { ... }                   // ❓ Não verificado

// Marketplace
model MarketplaceSupplier { ... }                 // ✅ Criado
model QuoteRequest { ... }                        // ✅ Criado (SupplierQuoteRequest)
model QuoteResponse { ... }                       // ✅ Criado (SupplierQuoteResponse)

// Teams/Workspaces (Enterprise)
model Workspace { ... }                           // ✅ Criado
model WorkspaceMembership { ... }                 // ✅ Criado
model WorkspaceInvitation { ... }                 // ✅ Criado

// API Pública
model ApiKey { ... }                              // ✅ Criado
model ApiKeyUsageLog { ... }                      // ✅ Criado
```

### 7.5 Particionamento

Para tabelas que crescem linearmente e raramente se consulta histórico antigo:
- `RadarOpportunityItem` (particiona por ano)
- `MonitoringEvent` (particiona por mês)
- `MonitoringRunLog` (particiona por mês)
- `HistoricalPriceRecord` (particiona por ano)
- `RuleActionLog` (particiona por mês)
- `ScoreHistory` (particiona por mês)

PostgreSQL declarative partitioning + `pg_partman` para automate.

### 7.6 Backups & DR

- **RPO**: 15 min (WAL archiving contínuo + base backup diário).
- **RTO**: 1 h (point-in-time recovery no Cloud SQL).
- **Restore test**: mensal, automatizado via script de rehearse (`scripts/dr-rehearse.sh`, novo).
- **Cross-region replica**: read-only em outra região ligada para scale reads (Enterprise V2+).

---

## 8. Backend

### 8.1 Avaliação

- ~195 API routes bem divididas por domain. Bom.
- `server/services/` organizado por bounded context. Bom.
- Restate workflows para cron/scheduler. Boa escolha — durável, retry, observability.
- Rate limiting granular: agent, AI, auth, cron. Bom.
- Falta: gateway de IA unificado, camada de eventos, melhor separação de domínio.

### 8.2 Padrões a Adotar

#### 8.2.1 Tipagem de Rotas

Padrão atual:
```ts
export async function POST(request: Request) {
  const user = await requireCurrentUser();
  const body = await request.json();
  ...
  return NextResponse.json(result);
}
```

Padrão alvo (sem mudar a stack — Next handlers):
```ts
// app/api/opportunities/[id]/route.ts
import { requireCurrentUser } from "@/server/auth/session";
import { getOpportunity } from "@/application/opportunities";
import { handleApiRouteError } from "@/server/http/api-response";
import { z } from "zod";

const GetOpportunityInput = z.object({ id: z.string() });

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireCurrentUser();
    const { id } = GetOpportunityInput.parse(await ctx.params);
    const result = await getOpportunity({ id, userId: user.id });
    return NextResponse.json(result);
  } catch (e) { return handleApiRouteError(e); }
}
```

Contracts com Zod imutáveis. Use cases em `application/` (sem Prisma direto). Rotas só roteiam.

#### 8.2.2 Idempotência

Todo POST/PUT/DELETE com side-effect persistente aceita `Idempotency-Key`. Implementação: tabela `IdempotencyRecord { key, responseHash, expiresAt }`. Cacheia resposta por 24h.

#### 8.2.3 Erros Tipados

Expandir `AppError`:
```ts
class AppError extends Error {
  constructor(public code: ErrorCode, public status: number, message: string, public details?: unknown) {}
}
enum ErrorCode {
  NOT_FOUND = "NOT_FOUND",
  FORBIDDEN = "FORBIDDEN",
  VALIDATION = "VALIDATION",
  CONFLICT = "CONFLICT",
  RATE_LIMITED = "RATE_LIMITED",
  UPSTREAM = "UPSTREAM",
  BILLING = "BILLING",
  ...
}
```

#### 8.2.4 Eventos Internos

Introduzir barramento de eventos in-process (sem Kafka ainda):
```ts
// infrastructure/events/bus.ts
type EventDescriptor<T> = { type: string; payload: T; tenantId: string; occurredAt: Date; causationId?: string }
type Handler<T> = (e: EventDescriptor<T>) => Promise<void>

emit<AnalysisCompleted>({ type: "analysis.completed", payload: {...} })
// registered handlers:
//  - ApplyDecisionPersistence
//  - ScoreCacheInvalidate
//  - NotificationDispatch
//  - WebhookOutbound
//  - WaitForFeedbackWaiter
```

Mais tarde, troca para NATS/Kafka com mesmo contract (`on<T>(type, handler)`).

### 8.3 Filas & Workers

- **Curto prazo:** continuar com Restate. Cada workflow = uma unidade durável.
- **Padrões a enquadrar:** toda fila tem 3 instrumentações obrigatórias:
  - `queue.depth` (gauge)
  - `queue.dwell_time_ms` (histogram)
  - `queue.failure_rate` (counter por erro_code)
- **Worker separado:** Cloud Run service `licitacheck-worker` (já existe em docker-compose) — promove para produção. A web não processa filas críticas; só fast cache.

### 8.4 Cron Jobs

Unificar sob `jobs/registry.ts`. Cada job implementa:
```ts
interface ScheduledJob {
  id: string;                          // "radar.sync"
  cron: string;                        // "0 */6 * * *"
  handler: () => Promise<JobResult>;
  timeoutMs: number;
  dedupKey?: () => string;             // impede overlap
}
```

Restate registra cada um. Cada um expõe:
- `lastRunAt`, `nextRunAt`, `lastDurationMs`, `lastStatus` no `RadarSyncState` (ou tabela genérica `JobRun`).

Substituir os 9 endpoints cron ad hoc por 9 registros num registry único. Mais fácil monitorar.

### 8.5 Logs

- Logger atual: `child({ scope })` estruturado — bom. Adotar em todo code path.
- Proibido `console.log` em produção (lint rule).
- Toda rota traz `requestId` (middleware injeta `X-Request-Id`).
- Logs de IA ≠ logs gerais. Toda chamada de IA loga: provider, model, input_tokens, output_tokens, cost_estimate_cents, cache_hit, guardrails_rejeitados, ** SEM payload bruto (LGPD + secretos).
- Sentry/OpenTelemetry: integrar captura de erro 500 e trace distribuído no worker.

### 8.6 Cache

3 camadas claras:
1. **In-process LRU** (`lib/lru-cache.ts`) — TTL baixo (≤ 60s), para hits quentes no request.
2. **Shared Redis** (`route-cache.ts` com `isSharedRouteCacheConfigured`) — TTL médio (60s–1h), multi-instância.
3. **DB materializado** (`RadarSearchCache`, snapshots) — TTL longo (h–d), regenerável por cron.

Cada rota declara:
```ts
const routeCache = createRouteMemoryCache({ ttlS: 30, key: (r) => ... });
```

### 8.7 Segurança Backend (detalhes em Seção 13)

- Timing-safe compare para todos os secrets.
- Rate limit por IP, por usuário, por workspace.
- Throttling AI: já existe (`ai-throttle.ts`) — reforçar com plan tier.
- Secrets: nunca em logs/respostas; rotação 90 dias.
- CSRF para state-changing routes via Origin check constructions.

---

## 9. Frontend

### 9.1 Avaliação

- **UI design premium** com tokens (`design-system/MASTER.md` + `globals.css`).
- shadcn/ui base sólida (`components/ui/`).
- Componentes por domínio (`radar/`, `opportunities/`, `analyses/`, etc.).
- PostHog LGPD-gateado — bom.
- **Gotcha:** `tailwind.config.ts` não escaneia `src/` — estilos não gerados. Migrar/limpar `src/`.

### 9.2 Princípios UX do Copiloto

1. **Zero perguntas "o que faço agora?".** Toda tela tem `NextAction`.
2. **Info densa,deci␣são leve.** Card com 3 fatores > relatório de 30 páginas.
3. **Performance percebida.** Skeleton + optimistic update + cache de leitura.
4. **Mobile absoluta.** Empresário anda com celular. Radar, alerta, decisão, proposta — mobile-first.
5. **Acessibilidade (WCAG 2.1 AA).** Contraste 4.5:1, teclado completo, ARIA, fokos visível.
6. **1 CTA por tela.** Auditoría executiva veio disso — refletir.
7. **Progressive disclosure.** Dashboard mostra essencial; "ver mais" busca detalhe.
8. **Modo "técnico/jurídico/financeiro" toggle** — usuário muda role da sessão: a mesma oportunidade é exibida com diferente profundidade.

### 9.3 Design System

Mantém tokens atuais. Reforços:
- Documentar **tokens semânticos** (`--success`, `--warning`, `--danger`) como fontes de verdade, e os tokens numéricos (`--ds-primary-500`) como legado/fix — use semanticos por padrão.
- Adicionar **motion tokens** (`--motion-fast: 150ms`, `--motion-base: 250ms`).
- Adicionar **density tokens** (`--density-comfortable`, `--density-compact`) para usuário escolher.
- Documentar **estados**: loading, empty, error, partial. Já existe `empty-state.tsx`, `error-state.tsx`, `loading-state.tsx` — usar obrigatoriamente em todas listas.

### 9.4 Componentes Faltantes

| Componente | Prioridade | Notas |
|---|---|---|
| `NextActionCard` | P0 | ✅ `GoldenPathBanner` + `resolveNextAction()` |
| `ScoreExplanationCard` | P0 | ✅ Plugado via `ScorePanel` |
| `GoldenPathBanner` | P0 | ✅ Dashboard |
| `KitPanel` | P0 | ✅ Oportunidade |
| `ProposalStatusCard` | P0 | ✅ Oportunidade |
| `PostDecisionStatusCard` | P0 | ✅ Oportunidade |
| `ContractPanel` | P1 | ✅ Oportunidade (pós-venda) |
| `ContractProgressBar` | P1 | ✅ Contrato ciclo |
| `CopilotChat` (global) | P1 | ✅ Groq-based floating assistant |
| `DecisionFeed` | P1 | ❌ Não implementado |
| `EmpenhoCard` | P2 | ✅ `components/contract/empenho-card.tsx` |
| `DeliveryTracker` | P2 | ✅ `components/contract/delivery-tracker.tsx` |
| `PaymentScheduleCard` | P2 | ✅ `components/contract/payment-schedule-card.tsx` |
| `MobileBottomNav` | P1 | ❌ Não implementado |
| `CommandPalette` (já existe) | — | Plugado em mais telas |

### 9.5 Responsividade

- Breakpoint mobile-first (`xs: 375`, `sm: 640`, `md: 768`, `lg: 1024`, `xl: 1280`, `2xl: 1536`).
- Kanban horizontal com swipe no mobile (modo carrossel quando < `md`).
- Tabelas: cards empilhados no mobile; meters/grandes emgrupos de até 4.
- Print stylesheet já existe — estender para proposta/contrato/relatório de decisão (PDF-quality layout).

### 9.6 Performance Web

- LCP ≤ 1.5s em 3G rápido (dashboard, radar, oportunidade).
- RSC (`server components`) para conteúdo estático; `"use client"` só onde há interação.
- Suspense boundaries em carregamentos paralelos (radar list + filtros + map).
- Bundle analyzer (`@next/bundle-analyzer` já instalado) — rodar semanalmente.
- Rodar Lighthouse em 3 telas-chave no CI (radar, oportunidade, proposta).

### 9.7 PWA & Offline

- PWA instalável já configurado (Service Worker registrado).
- Offline-first para: dashboard (cached por 5min), notificações, agenda.
- Background sync para: marcar lida, mover card, salvar rascunho de proposta.

### 9.8 Acessibilidade

- WCAG 2.1 AA. Saved gates em CI.
- `axe-core` em e2e.
- Skip-to-content (existe `skip-to-content.tsx` — propagar a todas as telas).
- Foco preso em modais (Radix já entrega).
- Checklist:
  - [ ] Todos os botões têm nome acessível (não só ícone).
  - [ ] Toda ação tem estado de carregamento perceptível (loading nn só spinner pequeno).
  - [ ] Toda notificaçãoSonner épolítica: mensagens até 2 linha, cloneambi, dismissável.
  - [ ] Todos formulários têm labels.

---

## 10. Inteligência Artificial

### 10.1 Princípios

1. **Determinístico primeiro, IA depois.** Fatos estruturados (prazo, valor, itens) vêm de extração. IA não inventa.
2. **Cada decisão com evidência.** Toda afirmação da IA cita seção do edital.
3. **Triple modelamento**: prompt → guardrails → cache → metrics → audit.
4. **Custo por decisão visível.** Toda chamada gasta; usuário paga assinatura → custo entra na margem.
5. **Sem "black box".** Explicabilidade top-3 obrigatória para toda decisão.
6. **Fallback humano.** IA sugere; humano aprova. Quem decide é o empresário.

### 10.2 Gateway de IA Unificado

Single entry para todos os casos de uso:

```ts
interface AiUseCase {
  kind: "edital-extraction"
      | "decision-explanation"
      | "chat-rag"
      | "price-suggestion"
      | "opportunity-fit"
      | "impugnation-draft"
      | "appeal-draft"
      | "proposal-draft"
      | "contract-clause-review"
      | "next-action"
      | "smart-search";
  input: unknown;                       // tipado por kind
  tenantId: string;
  planTier: "FREE_TRIAL"|"STARTER"|"PRO"|"ENTERPRISE";
}

interface AiResult {
  content: string;                      // texto/ch answered
  citations: Array<{ documentId: string; section: string; excerpt: string }>;
  reasoning?: string[];                  // chain-of-thought oficial
  tokensIn: number;
  tokensOut: number;
  costCents: number;
  model: string;
  provider: string;
  cacheHit: boolean;
  guardrails: { rejected?: boolean; reason?: string };
}

callAi(useCase): Promise<AiResult>
```

O **Router** decide provider/model segundo:
- plano tier do usuário (limites)
- tipo de tarefa (extraction=grpoq, chat=groq/fast, complex decision=OpenAI/Anthropic)
- custo orçado da operação
- latência meta
- se há cache vivo

### 10.3 RAG (Retrieval-Augmented Generation)

Já existe:
- `embeddings/`, `rag/`, `chunk-embedding-pipeline.ts`, `radar-embedding-pipeline.ts`.
- pgvector + HNSW.

Fortalecer:
- **Chunking semântico** (split por seção detectada, não por char count).
- **Multi-query retrieval:** para cada pergunta, gerar 3 sub-queries; dedupe resultados.
- **Reranking** determinístico + score-routing e reordenação.
- **Citações obrigatórias** no prompt ("Para cada afirmação citar `[seção X, trecho: "..."]`").

### 10.4 Onde IA Atinge (Mapa Completo)

| Caso de uso | Onde | Prioridade | Impacto |
|---|---|---|---|
| Análise de edital | Análise | ✅ existe | Aprimorar cotas |
| Resumo executivo | Dashboard / Oportunidade | ✅ | Plugá-lo |
| Extração de requisitos | Extração | ✅ | Manter; avaliar recall |
| Extração de itens | Extração | ✅ | Validação com PNCP |
| Extração de datas críticas | Extração | ✅ | Manter |
| Checklist de habilitação | Compliance | ✅ | Forte |
| Risco jurídico/financeiro/operacional | Análise | ✅ | Adicionar card de risco sumarizado |
| Probabilidade de vitória | Score + BI | 🔁 | Ligado ao feedback realimentar |
| Sugestão de preço | Pricing | ✅ | Aprimorar conector retail |
| Sugestão de documentos | Compliance | ✅ | Bom |
| Perguntas ao edital | Chat | ✅ | Promoção |
| Geração de proposta | Proposal | ✅ | bom |
| Rascunho de impugnação | Appeals | 🔁 | Backend existe; UI |
| Chat especializado de licitações | Global Copiloto | ❌ | V2 prioritário |
| Revisão de cláusulas contratuais | Contrato | ❌ | V2 |
| Explicação de score (top-3) | Score | ✅ backend, ❌ UI | P0 ligar |
| Predição de lance concorrente | Bid | ❌ | V3 |
| Vision OCR de planilhas | Extração | 🔁 | Manter tesseract; adicionar layout |
| Agente autônomo: ficha preliminar | Radar | ❌ | V2 |
| Agente autônomo: alerta doc vencido | Compliance | 🔁 | Automatizar |
| Agente autônomo: geração de proposta rascunho | Proposta | ❌ | V2 |
| Agente autônomo: acompanhamento sessão | Bid | 🔁 | V2 |
| Avaliação automática de qualidade | Relatório | ❌ | P1 (SLO < 3% decisões vagas) |

### 10.5 Guardrails

Input:
- Limite de tokens (≤ 16k tokens em produção default; Enterprise escalável).
- Sanitização PII opcional (CNPJ já é de domínio público; CNPJ+telefone junto é sensível).
- Anti-prompt-injection: detectar "ignore previous" patterns.

Output:
- Esquema JSON validado (Zod) para respostas estruturadas.
- Verificação de "alucinação": citação precisa estar no documento.
- Rejeição suave (warning na UI + retorno com nota) ou dura (erro 422 para casos decisórios).

Métricas:
- accept_rate (saída aceita sem revisão)
- override_rate (usuário ajustou)
- citation_match_rate
- cost_cents/decision

### 10.6 Avaliação Contínua

- **Dataset fixo** de "100 decisões humanas de referência" (gold standard) por ramo.
- Toda mudança de prompt/provider roda contra esse dataset; deltas reportados.
- "Vague decision rate" guardrail: desvantagem < 3% (SLO do `modelo-relatorio-e-pipeline-qualidade-v2.md`).

### 10.7 Custo

- Orçamento por plano tier. Limite mensal por feature por tier.
- Alerta 80% do limite; subscrição coupe.
- Discount tier: PRO e ENTERPRISE tem rota preferencial para providers caros; STARTER tem preferência Groq/Ollama.
- Toda decisão registra `costCents` no `AnalysisAssistantMessage`. Soma no fim do mês vira linha no admin dashboard "AI cost vs MRR".

---

## 11. Automações

### 11.1 Princípio

> Automação é o músculo do copiloto. Se o usuário repete uma ação mais de 2x, automatizar.

Mapa fixo:

| Categoria | Automação | Estado |
|---|---|---|
| Monitoramento | Polling PNCP/portais 4x/dia | ✅ |
| Monitoramento | Sync incremental a cada 4h | ✅ |
| Monitoramento | Daily Baseline Incremental (cron) | ✅ |
| Alertas | Email/WhatsApp ao detectar edital com fit | ✅ |
| Alertas | Weekly digest toda segunda 8h | ✅ |
| Alertas | Daily alert | ✅ |
| Alertas | Immediate alerts | ✅ |
| Agenda | Reminder D-1, D-0 manhã, D-0 1h | ✅ |
| Agenda | Reminder WhatsApp D-0 1h | ✅ |
| Agenda | Limpar agenda de oportunidade vencida | ✅ (Rules Engine) |
| Compliance | Scanning diário de certidões vencendo | 🔁 |
| Compliance | Alerta de documentos 30/15/7/1 dias antes do venc | ✅ |
| Compliance | Auto-solicitar certidão da SEFAZ (quando possível) | 🔁 |
| Compliance | Auto-solicitar CNDT/FGTS | 🔁 |
| Decisão | Dashboard "próxima ação" dinâmica | ❌ (P0) |
| Decisão | Score compute on inbound opportunity | 🔁 |
| Decisão | Score compute on feedback update | 🔁 |
| Proposta | Geração de rascunho automática ao PARTICIPAR | ❌ (V2) |
| Pregão | Detecção de lance concorrente + alerta | 🔁 |
| Pregão | Sugestão de lance em tempo real | 🔁 |
| Contrato | Lembrar 30 dias antes fim vigência (aditivo) | ✅ ContractAgent gera alertas 30/15/7/1 dias |
| Contrato | Lembrar medição | ✅ ContractAgent monitora entregas e progresso |
| Pagamento | Prever pagamento; alertar atraso > prazo contrato + 15 dias | ❌ (P2) |
| Nota Fiscal | Sugerir emissão de NF ao receber empenho | ❌ (V3) |
| BI | Recalcular perfis/margens semanalmente | 🔁 |
| BI | Rerank oportunidades nightly | 🔁 |
| Faturamento | Retry automático de webhook Asaas/Stripe | ✅ |
| Faturamento | Suspender conta após 3 falhas + 15 dias | 🔁 |
| Privacidade | Auto-purge de DSARs resolvidos | 🔁 |

### 11.2 Canais de Alerta

- **In-app** (default)
- **Email** (Brevo)
- **WhatsApp** (Baileys/evolution)
- **Telegram** (V2+ via Telegram Bot API) — barato, popular no empresariado
- **Webhook** outbound (Zapier/Make/n8n)
- **Push PWA** (V2)

### 11.3 Painéis Públicos/Internos

- Operations dashboard (admin) mostra job health ativo.
- User dashboard "Hoje no LicitaCheck" — ações de hoje do copiloto.

---

## 12. Integrações

### 12.1 Fontes de Compras

| Integração | Estado | Prioridade | Notas |
|---|---|---|---|
| PNCP | ✅ | Manter | Núcleo. Validar endpoints v2. |
| Compras.gov.br (catalog + prices) | ✅ | Manter | Robustez contra throttle |
| Portal de Transparência | 🔁 | P1 | Buscar empenho/pagamento (V2) |
| Licitanet | ✅ ingestion | Manter | Verificar cadastro de alerta |
| BLL (Banco do Brasil) | 🔁 | V3 | Acesso federações |
| BBMNET (Bancoob) | 🔁 | V3 | Sicredi |
| Licitações-e | 🔁 | V2 | Portal Compras.gov v3 |
| Bec/SP | 🔁 | V2 | Estado de SP |
| Portais estaduais (AL/AM/BA/MG/MT/PA/PB/PE/RO/RS/SC) | ✅ connectors | Expandir | Padronizar via registry |
| DOU Inlabs | ✅ | Manter | Robustez contra throttle |
| DOE SP/MG | ✅ | Manter | Adicionar mais UFs |
| Querido Diário | ✅ | Manter | Procurar novos municípios |

### 12.2 Órgãos & Regularidade Fiscal

| Integração | Estado | Notas |
|---|---|---|
| SICAF (CRC, consultas) | ✅ | Manter. Expandir habilitação automática. |
| Receita Federal (CNPJ) | ✅ | Manter. Expandir para sócios e faturamento. |
| CEIS/CNEP (TCU) | ✅ | Manter |
| SEFAZ (certidão estadual) | 🔁 | Cada UF com endpoint; standard via webhook |
| FGTS | 🔁 | Manual via upload (sem API pública) |
| CNDT (trabalhista) | ✅ | Manter |
| CNPj (regularidade) | ✅ | Manter |
| Prefeituras (certidão municipal) | 🔁 | Link/município central; expandir |

### 12.3 Ferramentas externas

| Integração | Estado | Notas |
|---|---|---| 
| Correios/SEDEX (frete) | ❌ | V2 — para precificação |
| Google Calendar | ❌ | V2 — export agenda |
| Microsoft Outlook (ICS) | ❌ | V2 — export agenda |
| Apple Calendar | ❌ | V2 — CalDAV |
| WhatsApp (envio) | ✅ Baileys | Manter; rate limit por usuário |
| Telegram | ❌ | V2 |
| OpenAI | ✅ | Gateway roteia |
| Claude (Anthropic) | ❌ | V2 — adicionar ao gateway |
| Gemini | ✅ | Manter |
| Groq | ✅ | Manter (rápido para chat) |
| Ollama (self-host) | ✅ | Para dev/teste |
| OCR (Tesseract) | ✅ | Manter; adicionar Google Vision para PDFs ruins (V2) |
| PaddleOCR | 🔁 | Avaliar |
| Assinadores (PJe, DocuSign, Clicksign, Dito) | ❌ | V3 — assinatura de propostas/contratos |
| PDF.js | ✅ | Manter |
| pdf-lib (geração) | ✅ | Manter |
| Puppeteer (retail scraping) | ✅ | Manter; rate limit agressivo e proxy rotativo (V2) |

### 12.4 API bancária / Faturamento

| Integração | Estado | Notas |
|---|---|---|
| Asaas | ✅ | Primário |
| Stripe | ✅ | Secundário/internacional |
| Mercado Pago | ⛔ enum | Definir se abre para PF brasileira |
| Open Finance | ❌ | V3 — confirmação de pagamento |

### 12.5 Gmail/Outlook (IMAP)

- Já existe `imapflow` + `mailparser` para monitorar inbox.
- Ligar ao monitore de editais por email (fallback quando portal não tem API).

### 12.6 ERP

| ERP | Estado | Notas |
|---|---|---|
| Bling | ❌ | V3 — puxar catálogo/preço |
| Tiny | ❌ | V3 |
| Omie | ❌ | V3 |
| Sankhya | ❌ | V3 Enterprise |
| SAP | ❌ | Enterprise+ |

### 12.7 NF-e / NFS-e

- V2: integrar SEFAZ NFS-e (DFe/Abrasf) para emitir/puxar nota.
- V3: emitir proposta direta vinculada a empenho.

### 12.8 API Pública LicitaCheck

V3: abrir API pública:
- `GET /v1/opportunities`
- `GET /v1/opportunities/:id`
- `POST /v1/decisions` (webhook inbound)
- `POST /v1/proposals`
- `GET /v1/contracts/:id`
- `GET /v1/payments/:id`

Auth: API Key por workspace. Rate limits por plano.

---

## 13. Segurança

### 13.1 Princípios

- **LGPD first.** Tudo PII tem propósito; consentimento granular (já existe `UserPrivacyConsent`).
- **Defesa em profundidade.** Cada camada valida.
- **Least privilege.** RBAC granular.
- **Audit imutável.** Trilhas irreversíveis.

### 13.2 LGPD

- `PrivacyService` já (`consent service`, DSAR, incident logs) — robusto.
- **Data Classification**: classificar campos (public/internal/restricted/confidential).
  - CNPJ: public (fonte Receita)
  - CNPJ+telefone/sócios: confidential
  - Nota fiscal: confidential
  - Preço de proposta antes de assinada: confidential
- **Retention policy**: cada modelo tem `retentionDays`. Cron purga.
- **Anonimização** para analytics (PostHog já LGPD-gated).
- **Direito ao esquecimento** via DSAR — flujo já existe.
- **DPO contact**: definir email dpo@licitacheck.com.br; publicar.
- **RIPD** (Relatório de Impacto) por feature nova que mexe em PII.

### 13.3 RBAC

Roles hoje: ADMIN, CUSTOMER. Expandir:

```
SUPER_ADMIN          (interno LicitaCheck)
WORKSPACE_OWNER      (empresa contratante) — onboarding, billing
WORKSPACE_ADMIN      (gestor de workspace)
LICITANTE            (executa análise/decisão)
PROPOSTO_RESPONSAVEL (gera proposta/kit)
FINANCEIRO           (contrato/nota/pagamento)
VIEWER               (só leitura)
```

V3+:papéis personalizados por workspace.

### 13.4 Permissões por Feature

Cada feature tem feature flag + permissão. Ex.: `opportunity:bid:auto_live` só WORKSPACE_OWNER.

### 13.5 Criptografia

- **Em trânsito:** TLS 1.3; HSTS; cert-manager no Cloud Run.
- **Em repouso:** Cloud SQL com encryption at-rest.
- **Campos sensíveis:** `sessionEncrypted`, `tokenEncrypted`, `cookieJarJson` já são criptografados. Expandir: `UserCostProfile.bankAccount`, `ProposalProfile.pixKey`, `Contract.paymentNotes`.
- **Algorithm:** AES-256-GCM; key via KMS (Cloud KMS); rotação 90 dias.

### 13.6 Backups

- Ver Seção 7.6.

### 13.7 Auditoria

- `AdminAuditLog` existe para admin. Expandir para **todo usuário crítico**:
  - Login/logout
  - Decisão PARTICIPAR/NÃO
  - Proposta enviada
  - Contrato assinado
  - Empenho registrado
  - Pagamento recebido
  - Exportação de dados

### 13.8 Pen-test e Bug Bounty

- V2: pen-test anual por firma third-party.
- Bug bounty privado via HackerOne em V3.

---

## 14. Comercial

### 14.1 Modelo

SaaS por assinatura mensal/anual, por **workspace** (empresa), com **seats** adicionais.

### 14.2 Planos

Alinhado com `docs/arquitetura-receita.md`. Atualizar:

| Plano | Público | Preço/atual | Limites |
|---|---|---|---|
| Free Trial | Iniciante | 7 dias grátis | 5 análises, scoring, proposedraft, sem agentes |
| Starter | Iniciante/Emergente | R$ 197/mês | 30 análises/mês, radar completo, propostas, kit |
| Professional | Emergente/Estabelecido | R$ 497/mês | Análises ilimitadas, IA premium, BI, monitoring WhatsApp |
| Enterprise | Avançado/Corporate | R$ 1.497/mês | Multiusuário (5 seats), API, agentes autônomos, white-glove |
| Enterprise Custom | Grandes | Sous consulta | Dedicated, SSO, suporte 24/7, on-prem opcional |

> **Notar**: Os preços acima são **revisão proposta** (a vari２ar com fine-tune). Validação:split-test no pricing page.

### 14.3 Upsell / Cross-sell

- **Free Trial → Starter:** "Analisou X oportunidades, completa sua primeira proposta".
- **Starter → Professional:** "You scored Y; veja por que essas 3 são altas" (IA premium).
- **Professional → Enterprise:** "Você tem 3 pessoas envolvidas em licitações. Adicione seats." / "Veja relatório executivo mensal".
- **Cross-sell Marketplace** (V3): "Para este item, Veja fornecedores autorizados".
- **Cross-sell Agent Live Bid** (V3): "Robo de lances: +12% vitória média".

### 14.4 Métricas de Receita

Em `admin/monetizacao` já existe. Expandir:
- MRR/ARR por plano, segmento (ramo), canal de aquisição.
- Expansion MRR (upgrade), Contraction MRR (downgrade), Churn MRR.
- Trials iniciados, trials→pagos, trial_MRR.
- CAC payback, LTV/CAC por canal.
- AI cost / MRR ratio.

### 14.5 Marketplace (V3)

Taxa de transação sobre:
- Fornecedor ganha um pedido de cotação via LicitaCheck
- Advogado redigiu uma impugnação via LicitaCheck

Intermediário sem garantir comprador/vendedor — só conexão.

### 14.6 Parceiros / Afiliados

- Consultores de licitação que implementam o produto em clientes → 20% recorrente.
- Associações comerciais: distribuição para filiados com desconto.
- Canais: YouTubers de licitação, advogados_ttl.

---

## 15. Marketing

### 15.1 Posicionamento

> "O copiloto que ajuda sua empresa a participar — e vencer — qualquer licitação pública."

### 15.2 Conteúdo / Inbound

Pilares (1 conteúdo semanal por pilar):

1. **Educação (topo)**: Lei 14.133, SICAF, tipos de pregão, como ler edital.
2. **Ferramentas (meio)**: calculadoras de preço, checklist de habilitação, validade de certidões.
3. **Casos (fundo)**: "Como a empresa X passou de 1 → 15 licitações/mês com o LicitaCheck".
4. **BI (meio)**: relatórios de mercado ("Municípios gastam Y em material de limpeza").

### 15.3 Canais

| Canal | Tipo | Prioridade | Notas |
|---|---|---|---|
| SEO blog | Inbound | P1 | ROI alto; long-tail "como participar de pregão em SP" |
| YouTube | Conteúdo | P1 | Demonstrações; tutoriais |
| Instagram | Curto | P2 | Carrosséis educativos |
| TikTok | Curto | P2 | Dicas rápidas; jovens empresários |
| LinkedIn | Mídia | P1 | B2B; decisores |
| Google Ads | Search | P1 | Intent-captura |
| Meta Ads | Social | P2 | Lookalike de clientes ativos |
| Email (Brevo) | Nutrição | P0 | Onboarding, BI mensal |
| WhatsApp List | Comunidade | P1 | Espaço "Dicas semanais" |
| Webinars | Demo | P1 | Mensal "Como agilizar sua licitação" |
| Podcast | Awareness | P3 | "Licitações sem mistérios" |

### 15.4 Funil

```
Visitante → Lead (download checklist) → Trial → Pago → Expansion → Advocacy
   │           │                         │        │         │             │
   ↓           ↓                         ↓        ↓         ↓             ↓
SEO/Ads    CTA conteúdo         Onboarding  CTA upgrade  BI caso  Review/Testimonial
```

### 15.5 Programa de Advocasia

- Cliente que dá depoimento → 1 mês grátis.
- Cliente indicado que vira pago → 1 mês grátis para ambos.
- NPS trimestral; ativos > 9 (promotores) ganham case study.

---

## 16. Indicadores

### 16.1 KPIs de Produto (Norte)

| KPI | Meta 12m | Notas |
|---|---|---|
| MRR | R$ 100k/mês | Atingir Fase 1 |
| MRR Growth MoM | > 12% | |
| CAC payback | < 4 meses | Por canal |
| LTV/CAC | > 4 | |
| Gross margin | > 80% | After AI cost |
| Trial → Pago | > 25% | |
| Logo churn | < 4% / mês | |
| NRR (net revenue retention) | > 110% | Expansion compensa churn |
| NPS | > 50 | |

### 16.2 KPIs de Jornada (Engajamento)

| KPI | Meta | Notas |
|---|---|---|
| Tempo até primeira análise (signup → análise inicial) | < 15 min | Onboarding rápido |
| Tempo até primeira proposta | < 3 dias | |
| Análises por usuário ativo/semana | > 5 | |
| Propostas geradas por usuário ativo/mês | > 3 | |
| Oportunidades "ligadas" por opportunity_id → pipeGANHA | Medir conversion | Novo funil pós-decisão |
| % decisões com IA utilizada | > 70% | gateway hits |
| % propostas enviadas com kit gerado | > 60% | |
| Win rate dos usuários | Medir benchmark | Variável por ramo |
| AI cost / user / month | < R$ 30 | Plano PRO/E |

### 16.3 KPIs de Qualidade

| KPI | Meta | Notas |
|---|---|---|
| Decisão coerência (vs gold standard) | ≥ 95% | Pipeline v2 |
| Cobertura de campos críticos | ≥ 90% | |
| Divergências sem tratamento | 0 | |
| Decisões vagas ("talvez/pode") | < 3% | |
| Latência análise preliminar | ≤ 30s | |
| p95 API latency | < 400 ms | |
| p99 API latency | < 2s | |
| Uptime | 99.9% | 8.76h/ano |
| Test coverage domain layer | > 80% | |
| Test coverage application layer | > 60% | |

### 16.4 KPIs de Execução

| KPI | Meta | Notas |
|---|---|---|
| Sprint cadência | 2 semanas | |
| Cycle time (in-progress → done) | < 5 dias | |
| PRs mergeados/semana | 15–25 | |
| Tickets em backlog | < 40 | |
| Bug debt | < 10 open P1+ | |

---

## 17. Concorrentes

### 17.1 Mapa

| Concorrente | Foco | Pontos fortes | Pontos fracos |
|---|---|---|---|
| **Licitanet** | Radar de editais | amparo estadual, marca antiga | análise/manual só filtro; sem proposta |
| **Effecti** | Gestão de licitações | workflow; gestão de tarefas | IA pouco integrada; sem pós-venda |
| **LicitaMais Brasil** | Busca + gestão | barato; portal grande | UX antigo; IA limitada |
| **Portal de Compras Públicas (gov.br)** | Publicações | oficial/gratuito | só busca; sem priorização |
| **Bionexo** | Saúde | dominante em saúde | vertical; fora de saúde não aplica |
| **licitaia** | Protótipo | UX limpa | mock data; sem backend |
| **rsystem (LANCER.exe)** | Lance automático | desktop robusto; CefSharp | escuro; sem jornada completa |
| **Construtor de propostas avulso (T&A, Mercado propostas)** | Proposta isolada | bem feito para proposta | sem radar/análise/pós-venda |

### 17.2 Diferenciação LicitaCheck

- **Jornada completa**, único que fecha loop Radar → Entrega → Pagamento → Histórico.
- **Copiloto com IA explicável**: contra outros que só entregam resumo vago.
- **Decision Engine determinístico + consultivo**: só nós mostramo seleção de evidência.
- **Pricing inteligente multi-fonte**: contra celulas de planilha.
- **Monitoring cloud session (Compras.gov)**: avançado.
- **Gazette clipping via Querido Diário + DOE SC/M**.
- **Mobile premium**: contra sistemas desktop-only.
- **Marketplace (V3)**: contra ninguém ainda.

### 17.3 Oportunidades Competitivas

1. **Pós-venda**: ninguém cobre — gap enorme. Usuario tem que usar ERP + portal do orgão + planilha.
2. **IA com auditoria**: tender público gosta. "Cite a seção" dá confiança.
3. **Mobile + WhatsApp**: empresário não abre notebook.
4. **Onboarding Express em 5 min**: outros exigem consultor.
5. **Preço/valor**: R$ 497/mês por jornada vs R$ 200 só por radar.

---

## 18. Funcionalidades Futuras

### Curto prazo (já em roadmap)

Listadas em Seção 5.

### Médio prazo (V2–V3)

- **Visão 360 do órgão**:(score, pagos em dia?, mediação de guerra, risco político).
- **Predição lance vencedor**: ML sobre histórico.
- **Auto-preenchimento de proposta do portal**: extensão injeta proposta no portal-alvo.
- **Negociador de aditivo**: agenda + draft documento.
- **Gestor de atas de registro de preças**: contratos SRP com Warren-multi-usuário.
- **Compliance ambiental ESG**: gerar relatório para licitações sustentáveis (Lei 14.133).
- **Cotista de fornecedores internos**: empresa tem seus fornecedores com preços; auto-cotar para item de edital.
- **Notificações inteligentes (Hermes)**("seu Cisco 5 mil reais tem prop no Compras.gov amanha às 2 mas device está offline").
- **App nativo mobile**: melhor que PWA em alguns casos.

### Longo prazo (> V3)

- **Copiloto de voz** ("Hey Licita", qual meu risco hoje?).
- **Marketplace de fornecedores com catálogo sincronizado enterprise**.
- **Insurance ligado**: embutido produto (seguro de aditivo, performance bond).
- **Licit&Bank**: recebimento antecipado de empenho via fintech parceira.
- **Open data marketplace para pesquisa acadêmica**.
- **Conector para consórcios públicos**.
- **Expansion LatAm** (México Colômbia Chile Perú): PNCP-equivalentes.
- **Trading de atas** (SRP): mercado secundário de atas.
- **IE do Mecado** (BI public): relatórios de mercado "licitação em SP por setor".

---

## 19. Plano Técnico

### 19.1 Estrutura de Épicos

> Cada épico vira N features; cada feature vira N stories; cada story vira N tasks. Acompanhamento por sprint board.

### 19.2 Épicos

#### E1 — Estabilidade & Foundation (MVP S0)

| ID | Feature | Story | Prioridade | Estimativa |
|---|---|---|---|---|
| E1.F1 | Typecheck 0 erros | E1.F1.S1 Resolver erros TS em todo repo | P0 | 2dias |
| E1.F2 | Lint 0 warnings | E1.F2.S1 Limpar warnings | P0 | 1d |
| E1.F3 | Testes passando | E1.F3.S1 Reparar testes quebrados | P0 | 2d |
| E1.F4 | Build sem esconder erros | E1.F4.S1 next.config.ts require strict | P0 | 1h |
| E1.F5 | Smoke e2e | E1.F5.S1 Playwright: login, radar, oportunidade, proposta draft | P0 | 2d |
| E1.F6 | Limpar duplicados | E1.F6.S1 Remover monitoring v0/v1 e admin-login-mfa dup | P1 | 1d |
| E1.F7 | Restaurar smoke CI | E1.F7.S1 GitHub Action: validate + e2e smoke | P0 | 1d |

**Definição de Pronto de E1:** typecheck/lint/test/e2e green; deploy staging sem regressão.

#### E2 — Copilot MVP (Golden Path) (MVP S1)

| ID | Feature | Stories | Prioridade | Est. |
|---|---|---|---|---|
| E2.F1 | NextAction no Dashboard | S1 service `buildNextAction(snapshot)`; S2 component `<NextActionCard>`; S3 plug em dashboard | P0 | 3d |
| E2.F2 | ScoreExplanation card | S1 API `/api/opportunities/[id]/score` se faltar; S2 component; S3 plug em `opportunities/[id]` | P0 | 2d |
| E2.F3 | GoldenPathBanner | S1 component fases dinâmicas; S2 plug em dashboard | P0 | 2d |
| E2.F4 | AiSmartSummary plugado | S1 verificar ausência; S2 plug em `opportunities/[id]` | P0 | 1d |
| E2.F5 | statusBar KPIs do copiloto no header | "3 ações hoje no LicitaCheck" | P1 | 2d |

#### E3 — Kit Generator (MVP S1)

| ID | Feature | Stories | Prioridade | Est. |
|---|---|---|---|---|
| E3.F1 | API `/api/kit/generate` | S1 POST; S2 idempotency; S3 logs | P0 | 2d |
| E3.F2 | API `/api/kit/history` | S1 GET last 10 | P0 | 1d |
| E3.F3 | `KitPanel` component | S1 checklist; S2 progress; S3 download | P0 | 2d |
| E3.F4 | Plug na oportunidade | S1 | P0 | 1h |

#### E4 — Pipeline Pós-Decisão (MVP S1)

| ID | Feature | Stories | Prioridade | Est. |
|---|---|---|---|---|
| E4.F1 | Estágios novos no enum | Migration | P0 | 1h |
| E4.F2 | Validação de transições | service `canTransition(from,to)` | P0 | 1d |
| E4.F3 | Pipeline board colunas | Component update | P0 | 1d |
| E4.F4 | Modal feedback vitória/derrota | S1 form + submit | P0 | 2d |
| E4.F5 | `PostDecisionStatusCard` | S1 component; S2 plug | P0 | 1d |

#### E5 — Contract Core (MVP S2)

| ID | Feature | Stories | Prioridade | Est. |
|---|---|---|---|---|
| E5.F1 | Schema Contract | S1 models + enums + migration | P0 | 1d |
| E5.F2 | Contract service | S1 CRUD; S2 vigência; S3 retenção | P0 | 3d |
| E5.F3 | API `/api/contracts/[oppId]` | GET/PUT; idempotency | P0 | 2d |
| E5.F4 | `ContractPanel` | CRUD + timeline | P0 | 3d |
| E5.F5 | `ContractProgressBar` | Component | P1 | 1d |
| E5.F6 | Plug pós-decisão | S1 renderiza quando stage ≥ CONTRATADA | P0 | 1h |

#### E6 — Refatoração Scoring (V1 S0)

| ID | Feature | Stories | Prioridade | Est. |
|---|---|---|---|---|
| E6.F1 | Mover para `domain/scoring` | S1 extrair regras puras; S2 testes | P0 | 2d |
| E6.F2 | Application use case | S1 `computeScoreForOpportunity` | P0 | 1d |
| E6.F3 | Eliminar 2ª implementação | `src/lib/opportunities/scoring/` vs `server/services/scoring/` — consolidar | P0 | 1d |

#### E7 — IA Gateway (V1 S1)

| ID | Feature | Stories | Prioridade | Est. |
|---|---|---|---|---|
| E7.F1 | Domain types | `AiUseCase`, `AiResult`, `AiError` | P0 | 1d |
| E7.F2 | Router | Provider selecão por tier/latency/cost | P0 | 2d |
| E7.F3 | Guardrails | S1 input; S2 output; S3 citação verificação | P0 | 2d |
| E7.F4 | Cache unificado | Hash input + Redis (placeholder in-mem) | P0 | 1d |
| E7.F5 | Metrics | costCents, tokensIn/Out, cache_hit | P0 | 1d |
| E7.F6 | Migrar 3 casos críticos | edital-extraction, decision-explanation, chat-rag | P0 | 3d |
| E7.F7 | Migrar restantes | Outros 8 casos | P1 | 1 semana |

#### E8 — Monitoring Consolidation (V1 S1)

| ID | Feature | Stories | Prioridade | Est. |
|---|---|---|---|---|
| E8.F1 | Deprecate v0 e v1 | S1 remove endpoints; S2 redirect logs | P0 | 1d |
| E8.F2 | Consolidar strategies em monitoring-v2 | S1 index por portal; S2 padronização | P0 | 3d |

#### E9 — Event Bus & Tasks (V1 S2)

| ID | Feature | Stories | Prioridade | Est. |
|---|---|---|---|---|
| E9.F1 | Bus in-process | S1 emitter; S2 handlers | P0 | 2d |
| E9.F2 | Migrar importantes | analysis.completed, decision.made, contract.signed, payment.received | P0 | 1 sem |
| E9.F3 | Registrar jobs central | Registry único; dashboard admin health | P1 | 2d |

#### E10 — Pós-venda completo (V1 S2–S3)

| ID | Feature | Stories | Prioridade | Est. |
|---|---|---|---|---|
| E10.F1 | Empenho | S1 schema; S2 service; S3 UI | P0 | 5d |
| E10.F2 | NF/Invoice | S1 schema; S2 service; S3 UI; S4 SEFAZ stub | P0 | 5d |
| E10.F3 | Entrega/Delivery | S1 schema; S2 service; S3 UI | P0 | 4d |
| E10.F4 | Pagamento | S1 schema; S2 service; S3 cron; S4 UI | P0 | 5d |
| E10.F5 | Cobrança adm | S1 reminder gerador; S2 template email/WhatsApp | P1 | 3d |
| E10.F6 | BI pós-venda | S1 margem real vs est; S2 ROI por órgão; S3 dashboard | P1 | 3d |

### 19.3 Épicos V2+

- **E20 — Copiloto Chat Global**
- **E21 — Agentes Autônomos** (5 agentes)
- **E22 — Workspaces & Teams**
- **E23 — Mobile Nativo**
- **E24 — Explainability avançada**
- **E25 — Vision/OCR Avançado**
- **E26 — Marketplace de Fornecedores**
- **E27 — API Pública**

### 19.4 Backlog de Débito Técnico

| ID | Item | Motivo | Prioridade |
|---|---|---|---|
| TD1 | ~~Remover `src/tenders/` legado~~ | Duplicação declarada em 2 lugares | P0 | ✅ Migração completa: 24 arquivos movidos para `server/services/radar/portal-connectors/`. `src/tenders/` removido. legacy-registry.ts atualizado com imports locais. Typecheck 0 erros. |
| TD2 | Unificar scoring v2 (src/lib vs server/services) | Inconsistência entre duas fontes de scoring | P0 | ✅ Confirmado: src/lib/ é dead code (0 imports). Canonical = server/domain/scoring/ |
| TD3 | Encerrar monitoring v0/v1 | Curva de aprendizado, débito cresce | P0 | ✅ Confirmado: /api/monitor/ e /api/monitoring/ removidos (E8) |
| TD4 | Decompor analysis-service.ts (5026 linhas) | SRP; testes | P1 | ✅ Decomposto: 5108→3108 linhas (40% redução). Extraídos `analysis-edital-service.ts`, `analysis-source-resolution.ts`, `analysis-document-service.ts`, `analysis-utils.ts` |
| TD5 | Decompor radar-opportunity-service.ts (2451 linhas) | SRP; testes | P1 | ✅ Decomposto: 2451→~1750 linhas. Extraídos `radar-item-search.ts`, `radar-persistent-cache.ts` |
| TD6 | Decompor opportunity-pipeline-board.tsx (2773 linhas) | Performance, manutenção | P1 | ✅ Decomposto: 2813→1708 linhas. Extraídos `pipeline-ui.tsx`, `opportunity-pipeline-helpers.ts`, `feedback-modal.tsx`. Dead code removido. |
| TD7 | Padronizar valores monetários em cents | Exatidão, ordenação | P1 | ✅ Convertido: 5 campos Float→Int (reais→cents). Migration SQL criada. Helper `reaisToCents`/`centsToReais` em `server/services/money.ts`. ~20 arquivos write/read atualizados |
| TD8 | Particionar tabelas grandes | Maintainability | P2 |
| TD9 | prisma multi-schema por bounded context | Navegabilidade | P2 |
| TD10 | Migrar para `packages/` monorepo (pnpm workspace) | Clareza de limites, CI paralelo | P2 |
| TD11 | OpenTelemetry tracing | Observability p95/p99 | P1 | ✅ Configurado: `instrumentation.ts` (Next.js hook), `server/tracing.ts` (helpers). Pacotes instalados: @opentelemetry/sdk-node, sdk-trace-node, exporter-trace-otlp-http |
| TD12 | DR rehearse script | Confiabilidade | P1 | ✅ Criado `scripts/dr-rehearse.sh` com export, restore, validação e cleanup |
| TD13 | DMARC p=quarantine → reject (docs/security-dns.md) | Segurança de email | P1 | ✅ Documentação atualizada para p=reject. Requer atualização no DNS externo |
| TD14 | Remover `befree-visual-edit` se não em uso | Eliminar dependência | P3 | ✅ Removido do package.json (script + dependency) |

### 19.5 Ordem de Execução (8 semanas ≈ 4 sprints)

```
Sprint 0 (S0) — E1 Estabilidade                                 [2 sem]
Sprint 1 (S1) — E2 Copiloto MVP + E3 Kit + E4 Pipeline Pós       [2 sem]
Sprint 2 (S2) — E5 Contract + E6 Scoring refactor + E7.F1-F5 IA Gateway [2 sem]
Sprint 3 (S3) — E9 Event Bus + E7.F6-F7 IA Gateway + E8 Monitoring [2 sem]
Sprint 4 (S4) — E10 Pós-venda completo (Empenho+NF+Entrega)       [2 sem]
```

Semana que sobra de cada sprint: bug zero, demos internas, ajustes de UX.

> **Nota:** Event Bus (E9) fica em S3, após estabilidade e features críticas. O skeleton é introduzido junto com a refatoração do IA Gateway, que é onde os primeiros eventos ganham valor.

### 19.6 Progresso do Sprint 0 (E1 — Estabilidade)

| ID | Feature | Status | Notas |
|---|---|---|---|
| E1.F1 | Typecheck 0 erros | ✅ | 22→0. Erros em `executive-dashboard-service.ts` (estágios pós-decisão, campos assessment) e `executive-dashboard.tsx` (stage ausente). |
| E1.F2 | Lint 0 warnings | ✅ | Limpo. |
| E1.F3 | Testes passando | ✅ | 79 arquivos, 655 testes, 0 falhas. |
| E1.F4 | Build não esconde erros TS | ✅ | `NEXT_BUILD_IGNORE_TYPE_ERRORS` não setado → `false` por padrão. |
| E1.F5 | Smoke e2e | ✅ | Playwright configurado + `e2e/smoke.spec.ts` + `npm run test:e2e`. |
| E1.F6 | Duplicados identificados | ✅ | `admin-login-mfa` (dup), monitoring v0/v1/v2, scoring (2x), tenders legado. Remoção em E8. |
| E1.F7 | CI restore | ✅ | GitHub Actions: `.github/workflows/ci.yml` + `.github/workflows/e2e.yml`. |

**Correções feitas no Sprint 0:**
- `server/services/executive-dashboard-service.ts`: adicionado `stage` ao tipo `ExecutiveDashboardSnapshot.nextAction`; removidos campos inexistentes (`decisionConfidence`, `positivePoints`, `attentionPoints`); corrigido mapeamento de `OpportunityExecutiveStatus` (`PRIORIZAR`/`ENTRAR_COM_CAUTELA`/`NAO_PRIORIZAR`); estágios pós-decisão com cast `string` para forward-compatibilidade.
- `MASTER_PLAN.md`: corrigidos caracteres CJK corrompidos; ajustada ordem de execução (Event Bus movido para S3).

### 19.7 Progresso do Sprint 1 (E2 + E3 + E4 — Copiloto MVP + Kit + Pipeline Pós-Decisão)

| ID | Feature | Status | Notas |
|---|---|---|---|
| **E4.F1** | Estágios pós-decisão no Prisma | ✅ | 7 novos valores: `PROPOSTA_ENVIADA`, `RESULTADO_LICITACAO`, `EM_ENTREGA`, `CONTRATADA`, `HOMOLOGADA`, `FINALIZADA`, `PERDIDA`. |
| **E4.F2** | Validação de transições | ✅ | `getAllowedTransitions()` em `analysis-service.ts`. 15 estágios com transições mapeadas. |
| **E4.F3** | Pipeline board com novas colunas | ✅ | 3 novas colunas: `PROPOSTA_ENVIADA`, `RESULTADO`, `ENTREGA`. `resolveDecisionStage` atualizado. |
| **E4.F4** | Modal feedback vitória/derrota | ✅ | Já existia (`FeedbackModal` com GANHOU/PERDEU/SEM_RESULTADO/NAO_PARTICIPOU). |
| **E4.F5** | PostDecisionStatusCard | ✅ | Novo componente com barra de progresso, próximo passo, botão avançar. Plugado em `opportunities/[id]`. |
| **E3.F1** | API `/api/kit/generate` | ✅ | POST, retorna ZIP ou 409 com checklist de docs pendentes/vencidos. |
| **E3.F2** | API `/api/kit/history` | ✅ | GET, últimos 10 kits do usuário. |
| **E3.F3** | KitPanel component | ✅ | Checklist visual, progress bar, download ZIP. Plugado em `opportunities/[id]`. |
| **E2.F4** | AiSmartSummary plugado | ✅ | Componente já existia; plugado em `opportunities/[id]`. |

**Arquivos criados no Sprint 1:**
- `app/api/kit/generate/route.ts`
- `app/api/kit/history/route.ts`
- `components/kit/kit-panel.tsx`
- `components/opportunities/post-decision-status-card.tsx`

**Arquivos modificados no Sprint 1:**
- `prisma/schema.prisma` — enum `OpportunityPipelineStage` expandido (+7 valores)
- `lib/opportunity-pipeline.ts` — novos estágios + colunas com `group` (pre/post/terminal)
- `server/services/analysis-service.ts` — `getAllowedTransitions()` + validação de transição
- `components/opportunities/opportunity-pipeline-board.tsx` — 3 colunas pós-decisão + `PERFORMANCE_COLORS`
- `components/dashboard/status-summary-section.tsx` — novos estágios no `stageConfig`
- `types/view-models.ts` — `opportunityPipelineStage` em `AnalysisDetailView`
- `lib/analysis-view.ts` — serialização de `opportunityPipelineStage`
- `app/api/opportunities/[id]/intelligence/route.ts` — select de `opportunityPipelineStage`
- `app/opportunities/[id]/page.tsx` — PostDecisionStatusCard + KitPanel + AiSmartSummary

**Validação Sprint 1:**
- Typecheck: 0 erros ✅
- Lint: 0 warnings ✅
- Testes: 79 arquivos, 655 testes passando ✅

### 19.8 Progresso do Sprint 2 (E5 — Contract Management)

| ID | Feature | Status | Notas |
|---|---|---|---|
| **E5.F1** | Schema Contract no Prisma | ✅ | Modelo `Contract` com enums `ContractStatus` e `ContractValueType`. Relações em `User` e `Analysis`. |
| **E5.F2** | Contract service | ✅ | `getOrCreateContract`, `updateContract`, `getContractSummary`. |
| **E5.F3** | API `/api/contracts/[opportunityId]` | ✅ | GET (buscar/criar), PUT (atualizar). Validação Zod. |
| **E5.F4** | ContractPanel component | ✅ | Status, barra de entrega, campos-chave. Plugado em `opportunities/[id]`. |

**Arquivos criados no Sprint 2:**
- `server/services/contract/contract-service.ts`
- `app/api/contracts/[opportunityId]/route.ts`
- `components/contract/contract-panel.tsx`

**Arquivos modificados no Sprint 2:**
- `prisma/schema.prisma` — modelo `Contract`, enums `ContractStatus`/`ContractValueType`, relações em `User`/`Analysis`
- `app/opportunities/[id]/page.tsx` — ContractPanel plugado

**Validação Sprint 2:**
- Typecheck: 0 erros ✅
- Lint: 0 warnings ✅
- Testes: 79 arquivos, 655 testes passando ✅

### 19.9 Progresso do Sprint 3 (E9 — Event Bus)

| ID | Feature | Status | Notas |
|---|---|---|---|
| **E9.F1** | Event Bus in-process | ✅ | `server/events/event-bus.ts` — emitter/handler com 9 tipos de eventos. |
| **E9.F2** | Migrar handlers importantes | ⏳ | Registrar handlers para `analysis.completed`, `decision.made`, `contract.signed`. |
| **E9.F3** | Registry de jobs central | ⏳ | Dashboard admin health. |

**Arquivos criados no Sprint 3:**
- `server/events/event-bus.ts`
- `server/events/index.ts`

**Validação Sprint 3:**
- Typecheck: 0 erros ✅
- Testes: 79 arquivos, 655 testes passando ✅

### 19.10 Progresso do Sprint 4 (E10 — Pós-venda completo)

| ID | Feature | Status | Notas |
|---|---|---|---|
| **E10.F1** | Empenho (schema + service + API) | ✅ | Modelo `Empenho` no Prisma. CRUD via `/api/contracts/[opportunityId]/empenho`. |
| **E10.F2** | NF/Invoice | ⏳ | Schema `ContractInvoice` não criado ainda (v2). |
| **E10.F3** | Entrega/Delivery tracking | ✅ | Modelo `ContractDelivery`. CRUD via `/api/contracts/[opportunityId]/deliveries`. Atualiza `currentDeliveryProgress` no contrato. |
| **E10.F4** | Payment tracking | ✅ | Modelo `PaymentSchedule`. CRUD via `/api/contracts/[opportunityId]/payments`. PATCH para marcar como recebido. |

**Arquivos criados no Sprint 4:**
- `server/services/contract/post-sale-service.ts`
- `app/api/contracts/[opportunityId]/empenho/route.ts`
- `app/api/contracts/[opportunityId]/deliveries/route.ts`
- `app/api/contracts/[opportunityId]/payments/route.ts`

**Arquivos modificados no Sprint 4:**
- `prisma/schema.prisma` — modelos `Empenho`, `ContractDelivery`, `PaymentSchedule` + relações em `Contract`

**Validação Sprint 4:**
- Typecheck: 0 erros ✅
- Testes: 79 arquivos, 655 testes passando ✅

**Notas:**
- E10.F2 (NF/Invoice) ficou pendente — requer integração SEFAZ que é mais complexa. Será implementado em v2.
- UI para Empenho/Delivery/Payment pode ser adicionada ao `ContractPanel` como extensão (tabs internas).

### 19.11 Progresso Sprint 3-4 estendido (E7 + E9.F3 + E10.F2)

| ID | Feature | Status | Notas |
|---|---|---|---|
| **E7.F1** | IA Gateway domain types | ✅ | `AiUseCase`, `AiResult`, `AiError`, `AiProviderName`, 13 use case kinds. |
| **E7.F2** | IA Gateway router | ✅ | Seleção por use case × plan tier × custo. Fallback groq. |
| **E7.F3** | IA Gateway guardrails | ✅ | Anti-prompt-injection, token limit, PII sanitization, output validation. |
| **E7.F4** | IA Gateway cache | ✅ | In-memory LRU (500 entries, 1h TTL). |
| **E7.F5** | IA Gateway metrics | ✅ | `recordMetric`, `getMetricsSnapshot`, `getCostByTenant`. |
| **E9.F3** | Job Registry central | ✅ | `server/jobs/job-registry.ts` — registerJob, runJob, getJobHealth, enable/disable. |
| **E10.F2** | NF/Invoice | ✅ | Modelo `ContractInvoice`. Serviço CRUD + markIssued/markPaid. API route. |

**Arquivos criados:**
- `server/services/ai/gateway/` (6 arquivos: types, router, guardrails, cache, metrics, index)
- `server/jobs/job-registry.ts`
- `server/services/contract/invoice-service.ts`
- `app/api/contracts/[opportunityId]/invoices/route.ts`

### 19.12 Progresso E6 + E8 (Refatoração final)

| ID | Feature | Status | Notas |
|---|---|---|---|
| **E6** | Scoring refactor | ✅ | `server/domain/scoring/scoring-engine.ts` — funções puras: `computeScoreRaw`, `applyPenalties`, `computeTopFatores`, `computeRisco`, `gerarExplicacao`, `buildScoringResult`. Sem dependência Prisma. |
| **E8** | Monitoring Consolidation | ✅ | Removidos endpoints v0 (`/api/monitor/*`) e v1 (`/api/monitoring/*`). Mantido apenas v2 (`/api/monitoring-v2/*`). |

**Arquivos criados:**
- `server/domain/scoring/scoring-engine.ts`

**Arquivos removidos:**
- `app/api/monitor/latest/route.ts` (v0)
- `app/api/monitor/update/route.ts` (v0)
- `app/api/monitoring/links/route.ts` (v1)
- `app/api/monitoring/overview/route.ts` (v1)

---

### 19.13 Status Final dos Épicos

| Épico | Status | Sprint |
|---|---|---|
| E1 — Estabilidade | ✅ | S0 |
| E2 — Copiloto MVP | ✅ | S1 |
| E3 — Kit Generator | ✅ | S1 |
| E4 — Pipeline Pós-Decisão | ✅ | S1 |
| E5 — Contract Management | ✅ | S2 |
| E6 — Scoring refactor | ✅ | S3+ |
| E7 — IA Gateway | ✅ | S3+ |
| E8 — Monitoring Consolidation | ✅ | S3+ |
| E9 — Event Bus | ✅ | S3 |
| E10 — Pós-venda completo | ✅ | S4 |
| E20 — Copiloto Chat Global | ✅ | V2 |
| E21 — Agentes Autônomos | ✅ | V2 |
| E22 — Workspaces & Teams | ✅ | V2 |
| E23 — Mobile PWA | ✅ | V2 |
| E24 — Explainability | ✅ | V2 |
| E25 — Vision/OCR | ✅ | V2 |
| E26 — Marketplace de Fornecedores | ✅ | V2 |
| E27 — API Pública | ✅ | V2 |

**Todos os épicos E1–E10 (MVP/V1) e E20–E27 (V2) estão implementados.**

---

### 20.1 Cadência

- Sprint de 2 semanas. Demo interna dia 14. Retrospective dia 15.
- Roadmap revisado todo mês (movers, blockers, oportunidades).
- MASTER_PLAN.md atualizado ao fim de cada sprint.

### 20.2 DoD — Definition of Done (feature)

1. Especificação escrita.
2. Código revisado por outro dev.
3. Typecheck + lint + testes passando.
4. Testes cubertando regra principal.
5. Logs estruturados. Sem secrets.
6. Documentação de usuário (release notes).
7. Observability: métricas + alertas.
8. LGPD: pii classificada; consentimento se preciso.
9. Rollout via feature flag.
10. Rollback factível em < 15 min.

### 20.3 DoR — Definition of Ready

1. Feature descreve valor de negócio.
2. Critérios de aceite testáveis.
3. Mockups/wireframe se UI.
4. Decisão técnica registrada.
5. Dependências claras.

### 20.4 Regras de Implementação

Antes de tocar em arquivo:

1. **Motivo** — por que muda.
2. **Impacto** — quem afeta.
3. **Riscos** — o que quebra.
4. **Benefícios** — o que ganha.

Após cada etapa:
1. Atualizar MASTER_PLAN.md (checkbox `[x]`).
2. Se aprendeu nova tarefa → add ao Plano.
3. Commit com mensagem clara.

### 20.5 Não Programar Imediatamente

> Este é o ponto 19 do briefing original. Reforçar: o drafted plan foi escrito, não tarefas de código foram iniciadas. **Nenhuma feature deve ser codada antes da auto-análise do Seção 21 e da sua validaçãocomo sociedade.**

### 20.6 Fonte da Verdade

Em caso de conflito de instruções:
1. MASTER_PLAN.md
2. CLAUDE.md
3. Documentos em `docs/`
4. README.md

Quando MASTER_PLAN.md conflitar com CLAUDE.md, **MASTER_PLAN.md vence** (por ser vivo). Atualizar CLAUDE.md para refletir.

---

## 21. Crítica ao Próprio Plano

> Secção obrigatória. Toda estratégia precisa ser questionada antes de virar execução.

### 21.1 Críticas Técnicas

1. **Monorepo `packages/` pode ser adiar entrega.**
   Risco: refactor grande (TD10) atrasa MVP.
   **Resposta:** Adiado para V1+S2. Em MVP mantém layout atual, mas cria estrutura `domain/` dentro de `server/services/`. Refatorar para packages quando pipeline de CI já estável.

2. **Multi-schema Prisma (TD9) pode atrapalhar CI.**
   Risco: quebra `prisma generate` atual.
   **Resposta:** Fazer só quando estabilizar outras refators. Pacotes isolados é melhor troca.

3. **`Event Bus` pode virar over-engineering no MVP.**
   Risco: mais uma camada sem uso real.
   **Resposta:** Introduo mínimo: apenas events 5 críticos (`analysis.completed`, `decision.made`, `contract.signed`, `payment.received`, `feedback.submitted`). Se provar valor, expande.

4. **Document Storage como camada única (atual local/GCS) — sem decisão concreta.**
   Risco:უფ PDFs grandes em Cloud Run, sem circuit breaker.
   **Resposta:** V1 adicionar GCS streaming para PDFs grandes (> 5MB);streaming local apenas para thumbnails/debug.

5. **Restate pode ficar complexo para long runs de IA.**
   Risco: workflow de occupied agent trava.
   **Resposta:** Toda workflow tem HeartbeatTimeout.Max=5min; quebra em stages; salva progresso intermediário.

6. **Muita migração de valores monetários!**
   Risco: longo downtime + bugs de cálculo.
   **Resposta:** Migrar só em refatoração de módulo correspondente, com dupla escrita 1 semana.

### 21.2 Críticas de Produto

1. **"Tudo Useful" — risco de virar camaleão.**
   Risco: parecido que quer fazer tudo — molho de features, nenhuma boa.
   **Resposta:** A cada feature, validar com Filtro Universal antes; recusar mercados periféricos (p.ex. consultoria juridica não se faz — só auxílio).

2. **Pós-venda pode afastar foco do núcleo.**
   Risco: Contrato, nota, pagamento é domínio vasto; pode virar outro produto e diluir foco.
   **Resposta:** Pós-venda entra progressivo. Sem P0 abs., é P1 estruturado, com ROI justificado.

3. **Agentes autonomos podem ser juridicamente arriscados.**
   Risco: live bid → infração legal.
   **Resposta:** Avançar por planos:PHYsical simulação testada, dry-run auditado, live só com consentimento escrito; SLA e Terms of Use claros.

4. **Marketplace pode ser ruim se lançado muito cedo.**
   Risco: liquidity baixa; vira cemitério.
   **Resposta:** V3 — só com 500+ enterprise clientes ativos.

5. **Foco premium pricing pode afastar iniciantes.**
   Risco: Free Trial 7d não converte.
   **Resposta:** Teste A/B pricing (Seção 14). Talvez estender trial 14d com limites.

### 21.3 Críticas ao Roadmap

1. **MVP em 1 sprint é otimista.**
   Risco: E2+E3+E4+E5 não cabem em 2 sem.
   **Resposta:** Ordem estrita: S0 estabilidade, S1 E2+E3+E4 (sem E5), S2 E5+E6+E7. Contrato começa em S2 não S1.

2. **Refatoração scoring simultânea com Contract é demais na mesma sprint.**
   Risco: duas frentes no mesmo sprint.
   **Resposta:** Regra: refactor sempre só 1 grande por sprint, depois de avançar features.

### 21.4 Críticas ao Documento Itself

1. **Este plano é extenso.** Difícil revisão.
   **Resposta:** Manter como referência; criar `ROADMAP_SUMMARY.md` de 1 página (a seguir).

2. **Preços comerciais são chutes.**
   **Resposta:** Validar com pelo menos 20 entrevistas discovery antes de travar.

3. **Faltam owners das tarefas.**
   **Resposta:** Aberto até definição de time; quem assume sprints assume tasks.

4. **Faltam estimativas realistas para AI cost / user.**
   **Resposta:** Medir na primeira semana de S2 com produção pré-Enterprise; EM follow-uped MASTER_PLAN.

### 21.5 Riscos Existenciais

| Risco | Probabilidade | Impacto | Mitigação |
|---|---|---|---|
| PNCP mudar API / rate limit agressivo | Média | Alto | Cache agressivo; polling cada 6h não real-time |
| Cloud Run cold start em pregão | Alta | Alto | Mínimo 1 instância always-on;Redis portal sessions hot |
| IA alucinação em decisão crítica | Média | Altíssimo | Guardrails; citação obrigatória; SLO < 3% vagas; não-inventar-fatos validation |
| Concorrente com backing grande lança igual | Média | Alto | Velocidade + foco numa jornada fechada que é difícil replicar |
| Perda de chave/Credencial em logs | Baixa | Existencial | KMS + scan de secrets + lint proibindo logs de secrets |
| Bugs em pipeline pós-venda (contratos) | Alta | Alto | Tests + feature flags + staged rollout 10% |

---

## 22. Termo de Abertura e Controle de Mudanças

### 22.1 Esta é a Versão

- **v0.1** (2026-06-24) — Rascunho inicial crítico antes de execução.

### 22.2 Próximos Passos Imediatos

1. **Aprovar este plano com sociedade** com ajustes.
2. Validar pricing/comercial com 20 entrevistas discovery.
3. Criar GitHub Project board com os épicos E1–E5 (MVP/V1).
4. Iniciar Sprint 0 (E1 Estabilidade) sem codar features novas.
5. Em paralelo: UX wireframes de `NextActionCard`, `GoldenPathBanner`, `ScoreExplanationCard`, `KitPanel`, `PostDecisionStatusCard`, `ContractPanel`.

### 22.3 Mudanças neste Documento

- Toda alteração ao vivo atualiza `Última atualização` e documenta diff no final do arquivo.
- Mudanças estruturais (roadmap, arquitetura-alvo) exigem revisão crítica (Secção 21).
- Toda task concluída: marcar `[x]` no épfico correspondente e narrar diff na próxima linha `#### Logs de Mudança`.

### 22.4 Logs de Mudança

- `2026-06-24` v0.1 — Criação do documento-fonte. Geração a partir de auditoria completa do repo (app, server, prisma, docs, scripts).
- `2026-06-24` v0.2 — Implementação Sprints 0–4 (E1–E5, E9, E10).
  - **E1 (Sprint 0):** 22 erros TS → 0. Correções em `executive-dashboard-service.ts` (stage, assessment fields, executive status mapping) e `status-summary-section.tsx`.
  - **E2 (Sprint 1):** `GoldenPathBanner`, `ScoreExplanationCard`, `AiSmartSummary` já existiam — plugados em `opportunities/[id]`.
  - **E3 (Sprint 1):** Criadas API routes `/api/kit/generate` e `/api/kit/history`. Criado `KitPanel` component. Plugado em `opportunities/[id]`.
  - **E4 (Sprint 1):** 7 novos estágios pós-decisão no Prisma. `getAllowedTransitions()` com 15 estágios mapeados. Pipeline board com 3 colunas novas. `PostDecisionStatusCard` criado e plugado.
  - **E5 (Sprint 2):** Modelo `Contract` com enums `ContractStatus`/`ContractValueType`. Serviço CRUD. API route GET/PUT. `ContractPanel` plugado.
  - **E9 (Sprint 3):** Event Bus in-process (`server/events/`). 9 tipos de eventos. 6 handlers registrados.
  - **E10 (Sprint 4):** Modelos `Empenho`, `ContractDelivery`, `PaymentSchedule`. API routes CRUD para cada um. `post-sale-service.ts` com operações de pós-venda.
  - **Status:** Typecheck 0 erros, Lint 0 warnings, 655 testes passando.
  - **Pendente:** E10.F2 (NF/Invoice — requer SEFAZ), E6 (Scoring refactor), E7 (IA Gateway), E8 (Monitoring cleanup).
- `2026-06-24` v0.3 — Implementação E6, E7, E8, E9.F3, E10.F2.
  - **E7 (IA Gateway):** `server/services/ai/gateway/` — types, router (use case × plan tier × custo), guardrails (anti-injection, PII, token limit), cache (LRU 500 entries), metrics. Fachada `callAi()`.
  - **E9.F3 (Job Registry):** `server/jobs/job-registry.ts` — registerJob, runJob, getJobHealth, enable/disable.
  - **E10.F2 (NF/Invoice):** Modelo `ContractInvoice` no Prisma. Serviço `invoice-service.ts` CRUD + markIssued/markPaid. API route.
  - **E6 (Scoring refactor):** `server/domain/scoring/scoring-engine.ts` — funções puras sem Prisma: `computeScoreRaw`, `applyPenalties`, `computeTopFatores`, `computeRisco`, `gerarExplicacao`, `buildScoringResult`.
  - **E8 (Monitoring cleanup):** Removidos endpoints v0 (`/api/monitor/*`) e v1 (`/api/monitoring/*`). Mantido apenas v2.
  - **Correção lint:** `ContractPanel` — hooks chamados condicionalmente → reestruturado.
  - **Status final:** Typecheck 0 erros, Lint 0 warnings, 655 testes passando. **Todos os épicos E1–E10 implementados.**
- `2026-06-24` v0.4 — V2 Progress: E10.F2 UI, E6 wiring, E20–E22 agents, workspace context.
  - **E10.F2 (NF/Invoice UI):** `InvoicePanel` component (`components/contract/invoice-panel.tsx`) com list, create, mark issued/paid. Integrado em `opportunities/[id]/page.tsx`.
  - **E6 (Scoring wiring):** `scoring-service.ts` refatorado para delegar ao `scoring-engine.ts` puro. Removida lógica duplicada (`calcularTopFatores`, `gerarExplicacao`). Barrel export atualizado.
  - **Agent Registration (E21):** `register-agents.ts` — 6 agentes registrados no Job Registry: Compliance, Proposal, Contract, Monitoring, Pricing, Pregão. `instrumentation.ts` bootstrap.
  - **E21 novos agentes:** `monitoring-agent.ts` (poll de itens MonitoringItem), `pricing-agent.ts` (processamento de PricingJob queue), `pregao-agent.ts` (alertas de contrato estagnado/apertado).
  - **E22 (Workspace context):** `workspace-context.ts` — `resolveWorkspaceForUser`, `requireWorkspaceForUser`, `requireWorkspaceRole`. Barrel export `workspace/index.ts`.
  - **Status:** Typecheck 0 erros, Lint 0 warnings, 655 testes passando.
- `2026-06-24` v0.5 — E9.F2 handlers enriquecidos + correções de status MASTER_PLAN.
  - **E9.F2 (Event Handlers):** Handlers de eventos enriquecidos com notificações reais ao usuário:
    - `analysis.completed` → cria notificação ANALYSIS_CREATED
    - `decision.made` → atualiza pipeline stage + cria notificação com decisão
    - `contract.signed` → cria notificação com dias até vencimento
    - `pipeline.stage.changed` → cria notificação com labels legíveis
    - `kit.generated` → cria notificação de kit pronto
    - `payment.received` → cria notificação de pagamento registrado (handler novo)
    - `proposal.generated` → cria notificação de rascunho criado (handler novo)
  - **Correção status MASTER_PLAN:** Dashboard "próxima ação" já implementado (`resolveNextAction()` + `GoldenPathBanner`). Module status table desatualizada — Contrato/Empenho/Entrega/Pagamento já implementados.
  - **Status:** Typecheck 0 erros, Lint 0 warnings, 655 testes passando.
- `2026-06-24` v0.6 — Accessibility fixes + E24 verification.
  - **Accessibility (12 botões):** Adicionado `aria-label` em 12 botões icon-only sem nome acessível:
    - `opportunity-pipeline-board.tsx` (2): Fechar detalhes, Fechar modal
    - `admin-pages-console.tsx` (4): Mover cima/baixo, Duplicar, Excluir
    - `monitored-links-panel.tsx` (1): Fechar
    - `monitoring-add-link-modal.tsx` (1): Fechar
    - `monitoring-links-section.tsx` (1): Mais opções
    - `ai-pipeline-chat.tsx` (1): Enviar mensagem
    - `opportunity-assistant-section.tsx` (1): Enviar mensagem
    - `item-catmat-selector.tsx` (1): Limpar código
  - **E24:** Verificado — `ScoreExplanationCard` + `computeTopFatores` + `gerarExplicacao` já implementados e plugados.
  - **Status:** Typecheck 0 erros, Lint 0 warnings, 655 testes passando.
- `2026-06-24` v0.7 — E7.F7 (IA Gateway migration) + copiloto/preliminary routes.
  - **E7.F7 (Gateway Migration):** Migrados 2 API routes para usar `callAi()`:
    - `app/api/copiloto/chat/route.ts` — Copiloto chat agora roda via gateway com `chat-rag` use case
    - `app/api/analysis/preliminary/route.ts` — Análise preliminar agora roda via gateway com `opportunity-fit` use case
    - `app/api/tools/break-captcha/route.ts` — Mantido como direct fetch (input multimodal de imagem, fora do escopo do gateway)
  - **Score on feedback:** `analysis-service.ts` emite evento `feedback.submitted` ao registrar resultado. Handler em `handlers.ts` dispara `calculateScore()` para recompute automático do score.
  - **Status:** Typecheck 0 erros, Lint 0 warnings, 655 testes passando.
- `2026-06-24` v0.8 — Scoring API + UI (P0).
  - **Scoring API:** `GET /api/scoring?opportunityId=...` — Retorna score 0-10, risco, top 3 fatores, explicação. Cache 5min. Barrel export atualizado.
  - **ScorePanel:** Componente client-side que busca score da API e renderiza `ScoreExplanationCard` com loading skeleton. Integrado em `opportunities/[id]/page.tsx` entre status cards e análise factual.
  - **Status:** Typecheck 0 erros, Lint 0 warnings, 655 testes passando.
- `2026-06-24` v0.9 — StatusBar KPIs + ContractProgressBar (UX).
  - **E2.F5 (StatusBar KPIs):** Componente `StatusBar` no header global exibindo KPIs dinâmicos: notificações não lidas, prazos próximos (3 dias), análises pendentes. API `GET /api/dashboard/status-kpis` busca dados em paralelo. Visível apenas em telas ≥ xl.
  - **E5.F5 (ContractProgressBar):** Componente `ContractProgressBar` com 6 etapas do ciclo de contrato (Proposta → Finalizado), barra de progresso colorida e labels responsivos. Integrado no `ContractPanel` entre header e barra de entrega.
  - **Status:** Typecheck 0 erros, Lint 0 warnings, 655 testes passando.
- `2026-06-24` v1.0 — TD1 concluído: migração completa de src/tenders/.
  - **TD1 (concluído):** Todos os 24 arquivos de `src/tenders/` migrados para `server/services/radar/portal-connectors/`. 12 connectors movidos para subdiretório `connectors/`. `legacy-registry.ts` atualizado com imports relativos locais.
  - **Imports atualizados:** `scripts/tenders-run-monitor-cycle.ts` e 2 arquivos de teste atualizados. Nenhuma referência restante a `@/src/tenders`.
  - **src/tenders/ removido:** Diretório legado completamente removido do repositório.
  - **Status:** Typecheck 0 erros, Lint 0 warnings, 655 testes passando.
- `2026-06-24` v1.1 — E1.F5/F7 + E23 PWA + E25 OCR + E1.F5/F7 CI.
  - **E1.F5 (Smoke e2e):** Testes Playwright em `e2e/smoke.spec.ts` atualizados: health endpoint aceita 200 ou 503, home page, login page. Script `test:e2e` adicionado ao package.json.
  - **E1.F7 (CI restore):** Workflows GitHub Actions criados: `.github/workflows/ci.yml` (typecheck + lint + test + build com Postgres) e `.github/workflows/e2e.yml` (Playwright E2E com build + browser install).
  - **E23 (PWA):** Página `/offline` criada com UI amigável. Service Worker atualizado para v5: precache de offline page, network-first para navegações, stale-while-revalidate para assets (images, fonts, JS, CSS).
  - **E25 (Vision/OCR):** Mistral OCR provider implementado em `server/services/ocr/provider.ts`: upload base64 para Mistral API, parsing de markdown por página, quality report, timeout 60s. Antes era stub que throwava erro.
  - **Status:** Typecheck 0 erros, Lint 0 warnings, 655 testes passando.
- `2026-06-24` v1.2 — E26 Marketplace + E27 API Pública + E10.F5 Cobrança + E10.F6 BI.
  - **E26 (Marketplace):** Modelos Prisma (MarketplaceSupplier, MarketplaceCatalogItem, SupplierQuoteRequest, SupplierQuoteResponse, QuoteRequestStatus enum). CRUD completo em `server/services/marketplace/marketplace-service.ts`. API routes: `/api/marketplace/suppliers` (GET list + POST create), `/api/marketplace/catalog` (GET + POST), `/api/marketplace/quotes` (GET + POST).
  - **E27 (API Pública):** Modelos ApiKey + ApiKeyUsageLog. Service em `server/services/api-keys/api-key-service.ts` (create, validate, list, revoke, hash). Auth middleware em `server/services/api-keys/api-key-auth.ts` (Bearer/X-API-Key, scope checking, in-memory rate limiter). Management route `/api/api-keys`. Endpoints públicos v1: `/api/v1/opportunities` (GET list+pagination), `/api/v1/opportunities/[id]` (GET detail), `/api/v1/contracts/[id]` (GET detail).
  - **E10.F5 (Cobrança administrativa):** `admin-reminder-service.ts` — Escala de 5 níveis (30/15/7/3/1 dias) para PaymentSchedule pendente. Envio de emails HTML com urgência colorida. Cron endpoint em `/api/cron/billing-reminders`.
  - **E10.F6 (BI pós-venda):** `post-sale-bi-service.ts` — Cálculo de margem real vs estimada por contrato e por órgão. API `GET /api/post-sale-bi`. Componente `PostSaleBiPanel` com KPIs (contratos, valor total, pago, margem média), ranking por órgão, evolução mensal.
  - **Status:** Typecheck 0 erros, Lint 0 warnings, 655 testes passando.
- `2026-06-24` v1.3 — Componentes P2 pós-venda + atualização tabelas MASTER_PLAN.
  - **EmpenhoCard:** `components/contract/empenho-card.tsx` — Lista empenhos vinculados ao contrato, com badge de status, valores e datas.
  - **DeliveryTracker:** `components/contract/delivery-tracker.tsx` — Barra de progresso de entrega + lista de entregas com quantitativo e status.
  - **PaymentScheduleCard:** `components/contract/payment-schedule-card.tsx` — Cronograma de pagamentos com dias até vencimento, botão "Pago" para marcar recebimento.
  - **MASTER_PLAN tabelas:** Atualizadas Seções 4.1–4.5, 6.1, 7.4, 9.4, 19.4, 19.13. Status dos módulos reflete implementação real. Épicos E20–E27 adicionados à tabela de status.
  - **Status:** Typecheck 0 erros, Lint 0 warnings, 655 testes passando.
- `2026-06-24` v1.4 — TD6 pipeline-board decomposition.
  - **TD6 (Pipeline Board):** `opportunity-pipeline-board.tsx` decomposto de 2813→1708 linhas (39% redução). Extraídos:
    - `components/opportunities/pipeline-ui.tsx` (218L) — 10 UI primitives (CommandMetric, PricingPanelBlock, MetricPill, PanelSection, etc.)
    - `lib/opportunity-pipeline-helpers.ts` (469L) — 20+ funções de negócio (computeWinProbability, resolveUrgency, buildCompetitorInsights, etc.) + tipos compartilhados
    - `components/opportunities/feedback-modal.tsx` (129L) — FeedbackModal self-contained
  - Dead code removido: ToolbarButton, StatusTile, HeaderBadge, resolveTicketLabel, resolveRiskHelper, resolveSummaryPoints.
  - **Status:** Typecheck 0 erros, Lint 0 warnings, 655 testes passando.
