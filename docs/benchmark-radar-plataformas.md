# Benchmark: Plataformas de Licitação — Features para o Radar (LicitaCheck)

> Pesquisa realizada em 24/05/2026. Fontes: sites oficiais, documentação pública, análise competitiva direta.

---

## Sumário

1. [Plataformas Brasileiras](#1-plataformas-brasileiras)
2. [Plataformas Internacionais](#2-plataformas-internacionais)
3. [Features Inovadoras & GovTech](#3-features-inovadoras--govtech)
4. [Recomendações para o Radar do LicitaCheck](#4-recomendações-para-o-radar-do-licitacheck)

---

## 1. Plataformas Brasileiras

### 1.1 PNCP — Portal Nacional de Contratações Públicas (gov.br/pncp)

**Tipo:** Portal oficial do governo federal, centraliza todas as contratações públicas do Brasil (Lei 14.133/2021).

**Features relevantes:**

| Feature | Descrição |
|---|---|
| **Painel PNCP em Números** | Dashboard com estatísticas gerais de contratações (União, estados, municípios). Gráficos e visão estruturada. |
| **Busca integrada** | Pesquisa por PCA (Plano de Contratações Anual), Editais, Atas de Registro de Preços e Contratos. |
| **Dados Abertos + API** | API REST documentada para integração por sistemas terceiros. Download de datasets completos. |
| **Catálogo Eletrônico de Padronização** | Catálogo CATMAT/CATSER integrado — busca por código padronizado de bens e serviços. |
| **Integração com sistemas estaduais** | Compras.gov.br, Contratos Gov.br, Contrata+Brasil, SICAF, CEIS, CNEP integrados. |
| **Planos de Contratação Anual (PCA)** | Visibilidade de compras planejadas para o ano seguinte — permite planejamento estratégico. |

**O que NÃO faz bem:** UX pesada (portal gov.br), busca pouco intuitiva, sem alertas personalizados, sem scoring de relevância, sem visualização em mapa, sem app mobile dedicado.

---

### 1.2 Compras.gov.br / ComprasNet (gov.br/compras)

**Tipo:** Sistema oficial de compras do governo federal — o maior do Brasil.

**Features relevantes:**

| Feature | Descrição |
|---|---|
| **Consulta Detalhada** | Busca avançada por UASG, modalidade, situação, item (CATMAT/CATSER), fornecedor. |
| **App Compras.gov.br** | Aplicativo mobile oficial (Android/iOS) — consulta, acompanhamento de pregões em tempo real. |
| **Alice** | Sistema de análise de licitações — usa dados abertos para detectar indícios de irregularidades. |
| **Pesquisa de Preços** | Base histórica de preços praticados para referência. |
| **Painéis de Compras** | Vários painéis temáticos: Compras COVID, Custeio Administrativo, Economia de Energia, Empresas Estrangeiras, Municípios, Viagens. |
| **Catálogo CATMAT/CATSER** | Catálogo unificado de materiais e serviços — referência para classificação de itens. |

**O que NÃO faz bem:** Sem recomendação inteligente, sem perfil de usuário, busca textual limitada, sem API pública abrangente, notificações apenas por e-mail.

---

### 1.3 Licitações-e (licitacoes-e.com.br)

**Tipo:** Plataforma privada de divulgação de licitações.

**Features observadas:**

- Agrega licitações de múltiplas fontes (federal, estadual, municipal)
- Alertas por e-mail personalizados por palavra-chave
- Busca avançada com filtros (UF, cidade, modalidade, órgão, período, valor)
- Painel de indicadores com gráficos de oportunidades por estado/modalidade

**Diferenciais competitivos:** Um dos agregadores mais antigos do Brasil. Interface web funcional mas visualmente datada.

---

### 1.4 BNC — Bolsa Nacional de Compras (bnc.com.br)

**Tipo:** Plataforma privada — uma das maiores do Brasil.

**Features observadas:**

- Busca por palavra-chave, órgão, modalidade, UF, cidade, data
- Alertas personalizados por e-mail
- Painel de licitações com filtros visuais
- Classificação por "urgência" (prazos próximos)
- Versão mobile (site responsivo)

**Diferenciais competitivos:** Marca consolidada, base grande de usuários. Interface limpa mas ainda basic.

---

### 1.5 Licitar Digital (licitardigital.com.br)

**Tipo:** Plataforma privada de inteligência em licitações.

**Features observadas:**

- Busca inteligente com interpretação de linguagem natural
- Alertas multicanal (e-mail e WhatsApp)
- Score de aderência por perfil da empresa
- Dashboard com indicadores visuais
- Exportação de dados (CSV/PDF)
- Suporte a CATMAT/CATSER

**Diferenciais:** Score de aderência, alertas WhatsApp, busca semântica. UX mais moderna que concorrentes tradicionais.

---

### 1.6 OfertaClick (ofertaclick.com.br)

**Tipo:** Plataforma privada de oportunidades.

**Features observadas:**

- Cadastro de perfil da empresa (CNPJ, CNAE)
- Recomendação automática de licitações com base no perfil
- Alertas por e-mail e WhatsApp
- Painel com indicadores (total de oportunidades, valor estimado, prazos)
- Módulo de "propostas" — gestão do processo de participação

**Diferenciais:** Recomendação por perfil CNAE, interface relativamente moderna.

---

### 1.7 Mercado Público (Chile — mercadopublico.cl)

**Tipo:** Plataforma oficial do governo chileno (ChileCompra) — referência na América Latina.

**Features relevantes:**

| Feature | Descrição |
|---|---|
| **Buscador por rubro/categoria** | Navegação por categorias de negócio (ex: "Construção de obras civis") com contagem de licitações. |
| **Tienda Convenio Marco** | Catálogo eletrônico de compras diretas sem licitação (similar a atas de registro de preço). |
| **Datos Abiertos** | Portal de dados abertos com datasets completos. |
| **Capacitación gratuita** | Programa de treinamento para fornecedores e compradores. |
| **Plan de Compra** | Previsibilidade de compras — roadmap de licitações futuras. |
| **Centro de Ayuda** | Base de conhecimento robusta. |
| **Economía Circular** | Seção dedicada a compras sustentáveis. |

**Diferenciais:** UX superior aos portais brasileiros, search com categorias visuais, planos de compra futuros. Referência em transparência.

---

## 2. Plataformas Internacionais

### 2.1 GovWin (EUA — govwin.com)

**Tipo:** Plataforma líder de inteligência em licitações governamentais (parte da Deltek).

**Features de destaque:**

| Feature | Descrição |
|---|---|
| **Oportunidades federais, estaduais e locais** | Cobertura de 90k+ agências. |
| **GovWin IQ** | Scoring preditivo — prevê chances de vitória com base em dados históricos e perfil. |
| **Capture Management** | Pipeline de oportunidades com estágios (identificar, qualificar, perseguir, propor). |
| **Team Building** | Identificação de parceiros/competidores em licitações. |
| **Market Intelligence** | Análise de mercado por segmento, agência, região — quem está comprando o quê. |
| **Alerts customizados** | Notificações por e-mail com matching baseado em perfil. |
| **Integração CRM** | Sync com Salesforce e outros CRMs. |

**Standout:** Market intelligence e predição de vitória são os diferenciais mais fortes. UX corporativa, rica em dados mas complexa.

---

### 2.2 BidNet / BidNet Direct (EUA — bidnetdirect.com)

**Tipo:** Plataforma de matching de bids governamentais.

**Features de destaque:**

| Feature | Descrição |
|---|---|
| **Targeted Bid Matching** | Matching automático por categoria e localização — "Get notified of bids that match your business". |
| **Regional Purchasing Groups** | Agrupamento regional (ex: Empire State Purchasing Group, Rocky Mountain E-Purchasing System) — cobertura de 90k+ agências. |
| **25k+ daily open bids** | Volume massivo de oportunidades. |
| **Vendor Tools** | Ferramentas para identificar parceiros de bidding. |
| **Simple UX** | Interface limpa e focada em ação — "Search → Find → Bid" — 3-passos. |
| **Resource Library** | Webinars, artigos, success stories — educação do usuário. |

**Standout:** UX extremamente simplificada (3-step), agrupamento regional inteligente, education-first approach com recursos formativos.

---

### 2.3 TED — Tenders Electronic Daily (UE — ted.europa.eu)

**Tipo:** Portal oficial de licitações da União Europeia — suplemento do Jornal Oficial da UE.

**Features de destaque:**

| Feature | Descrição |
|---|---|
| **Advanced Search + Expert Search** | Modos de busca: básico, avançado e expert (query language). |
| **Browse by CPV Code** | Navegação por código padronizado de produto/serviço (Common Procurement Vocabulary). |
| **Browse by Subject** | Navegação temática (Business opportunity, Business sector, Place of performance). |
| **Dashboard on contracts** | Painel estatístico sobre contratos publicados. |
| **Statistics on TED notices** | Estatísticas históricas. |
| **eForms** | Formulários eletrônicos padronizados. |
| **Developer Portal & API** | API pública, documentação para reuso de dados. |
| **ESPData — European Single Procurement Document** | Documento único de contratação europeu. |
| **Multilingual** | Suporte a 24 idiomas. |

**Standout:** Maturidade em dados abertos (API pública, eForms, estatísticas), buscas expert (query language), padronização cross-EU (CPV). UX genérica (portal institucional).

---

### 2.4 CanadaBuys (Canadá — canadabuys.canada.ca)

**Tipo:** Portal oficial de compras do governo canadense.

**Features de destaque:**

| Feature | Descrição |
|---|---|
| **Procura Chatbot** | Chatbot conversacional para ajudar fornecedores — "Want to do business with the Government of Canada but unsure of how to get started? Try our new Procura Chatbot." |
| **Buy Canadian Policy** | Seção dedicada a políticas de compras locais. |
| **Tender Opportunities Search** | Busca com notificações por e-mail. |
| **Supplier Registration** | Registro unificado. |
| **News & Events** | Calendário de webinars e eventos. |
| **Procurement Support for Businesses** | Suporte dedicado para empresas. |

**Standout:** Chatbot Procura é inovador — assistente conversacional para orientar fornecedores. Políticas de compras locais destacadas. UX clean e acessível.

---

### 2.5 Comparativo Internacional Rápido

| Plataforma | Scoring/Predição | Busca Avançada | API | Mobile | Chatbot/IA | Dashboard | Dados Abertos | Perfil Usuário |
|---|---|---|---|---|---|---|---|---|
| GovWin | ★★★★★ | ★★★★ | ★★★ | ★★★ | ★★ | ★★★★★ | ★★★ | ★★★★★ |
| BidNet | ★★★ | ★★★ | ★★ | ★★★ | ★ | ★★★ | ★★ | ★★★★ |
| TED | ★ | ★★★★★ | ★★★★★ | ★★ | ★ | ★★★★ | ★★★★★ | ★ |
| CanadaBuys | ★★ | ★★★ | ★★★ | ★★★ | ★★★★★ | ★★★ | ★★★ | ★★★ |
| PNCP (BR) | ★ | ★★ | ★★★ | ★ | ★ | ★★★ | ★★★★ | ★ |
| ComprasGov (BR) | ★ | ★★ | ★ | ★★★ | ★ | ★★★ | ★★★ | ★★ |
| ChileCompra | ★★ | ★★★ | ★★★ | ★★ | ★ | ★★★ | ★★★ | ★★★ |

---

## 3. Features Inovadoras & GovTech

### 3.1 Search & Filter UX

**Tendências observadas:**

| Feature | Inspiração | Descrição |
|---|---|---|
| **Busca com linguagem natural** | Licitar Digital, OfertaClick | Interpretar "pregão para compra de computadores em SP até 500k" automaticamente. |
| **Query language (expert mode)** | TED | `PUBLICATION_DATE >= 01/01/2026 AND CPV_CODE = 30200000` para usuários avançados. |
| **Navegação por categorias** | Mercado Público, BidNet | Cards de categorias com contagem de oportunidades (ex: "Construção: 81 licitações"). |
| **Filtro de qualidade de objeto** | LicitaCheck (já existe!) | Detecção de "objeto genérico" vs "objeto rico" — filtrar baixa qualidade. |
| **Autocomplete com CATMAT/CATSER** | ComprasGov (já existe!) | Sugestão de códigos padronizados durante a digitação. |
| **Filtro por distância geográfica** | LicitaCheck (já existe!) | "Licitações a até 100km da minha cidade". |
| **Saved search profiles** | BidNet | Salvar combinações de filtros como perfis reutilizáveis. |
| **Refine in results** | LicitaCheck (já existe!) | Busca textual dentro dos resultados já carregados. |
| **Value range slider** | GovWin | Slider duplo para faixa de valor estimado. |
| **Busca booleana** | TED | Operadores AND, OR, NOT nos termos de busca. |

### 3.2 Visual Dashboard & Data Visualization

**Tendências observadas:**

| Feature | Inspiração | Descrição |
|---|---|---|
| **PNCP em Números** | PNCP | Dashboard with total contracts, values, distribution by state. |
| **Market Intelligence Map** | GovWin | Mapa geográfico com densidade de oportunidades por região. |
| **Timeline de prazos** | ComprasGov Charts | Visualização em timeline das licitações (publicação → abertura → encerramento). |
| **Category donut charts** | GovWin | Gráficos de distribuição por categoria/modalidade. |
| **Heatmap de concorrência** | GovWin | Número médio de participantes por tipo de licitação. |
| **Spend analytics** | GovWin | Quanto cada órgão gasta por categoria — oportunidades recorrentes. |
| **Opportunity radar** (scatter plot) | Mercado Público | Gráfico de bolhas: valor vs prazo vs aderência. |
| **Activity feed** | BidNet | Feed de atividade recente (novas licitações, prazos críticos, análises concluídas). |

### 3.3 AI-Powered Features

**Tendências observadas:**

| Feature | Inspiração | Descrição |
|---|---|---|
| **Bid matching preditivo** | GovWin IQ | Score de probabilidade de vitória baseado em histórico da empresa + similaridade. |
| **Relevance ranking por IA** | LicitaCheck (já existe!) | Reordenamento dos resultados por relevância semântica. |
| **Interpretação de busca** | LicitaCheck (já existe!) | NLP para extrair UF, cidade, modalidade, termos da query textual. |
| **Recommendation layers** | LicitaCheck (já existe!) | Baseline + fit + AI + history + distance + timing — scoring multicamada. |
| **Análise de editais** | LicitaCheck (já existe!) | Extração de riscos, exigências, itens do PDF do edital. |
| **Chatbot Procura** | CanadaBuys | Assistente conversacional para onboarding de fornecedores. |
| **Detecção de duplicatas** | LicitaCheck (já existe!) | Identificar mesma licitação publicada em múltiplas fontes. |
| **Predictive deadlines** | GovWin | Previsão de quando licitações similares serão publicadas com base em históricos. |
| **Smart alerts** | OfertaClick, Licitar Digital | Alertas não só por keyword mas por perfil completo (CNAE, ticket, região). |

### 3.4 Alert & Notification Systems

**Melhores práticas observadas:**

| Feature | Inspiração | Descrição |
|---|---|---|
| **Alertas multicanal** | Licitar Digital, OfertaClick | E-mail + WhatsApp + Notificação push (mobile/web). |
| **Frequência configurável** | BidNet | Immediate, Daily digest, Weekly summary. |
| **Baseado em perfil, não só keyword** | GovWin, OfertaClick | Match por CNAE, ticket médio, região, histórico. |
| **Alertas de prazo crítico** | LicitaCheck (já existe!) | Notificar quando prazo estiver acabando (24h, 48h, 7 dias). |
| **Alertas de novas oportunidades** | LicitaCheck (já existe!) | Notificação quando nova licitação compatível aparece. |
| **Smart digest** | GovWin | Resumo diário/semanal com as melhores oportunidades ranqueadas. |
| **Webhook/API para integração** | TED, PNCP | Notificações via webhook para sistemas internos. |
| **In-app notification center** | BidNet | Central de notificações dentro da plataforma. |
| **Alert templates** | CanadaBuys | Alertas pré-configurados por categoria/nicho. |

### 3.5 Mobile Experience

**Melhores práticas observadas:**

| Feature | Inspiração | Descrição |
|---|---|---|
| **App nativo Compras.gov.br** | ComprasGov | Acompanhamento de pregões em tempo real no celular. |
| **Mobile-first responsive** | BidNet, CanadaBuys | Interfaces que funcionam bem em mobile sem app dedicado. |
| **Quick actions** | OfertaClick | Ações rápidas: favoritar, rejeitar, compartilhar, analisar edital. |
| **Push notifications** | Licitar Digital | Notificações push para prazos críticos e novas oportunidades. |
| **Swipe gestures** | Padrão mobile | Swipe para direita = favoritar, esquerda = rejeitar. |
| **Offline mode** | (padrão) | Cache de resultados recentes para consulta offline. |
| **QR Code / Deep linking** | (padrão) | Compartilhar licitação via link direto. |

### 3.6 Collaborative & Social Features

**Tendências emergentes:**

| Feature | Inspiração | Descrição |
|---|---|---|
| **Team sharing** | GovWin, BidNet | Compartilhar oportunidades com equipe. |
| **Comments/annotations** | GovWin | Anotar licitações com observações internas. |
| **Competitor tracking** | GovWin | Ver quem mais está participando de licitações similares. |
| **Partner matching** | BidNet | Encontrar parceiros para bidding conjunto. |
| **Approval workflows** | GovWin | Fluxo de aprovação para decidir participar ou não. |
| **Shared watchlists** | (padrão) | Listas compartilhadas de licitações de interesse. |

---

## 4. Recomendações para o Radar do LicitaCheck

### O que o LicitaCheck já tem de bom (preservar)

- **Scoring multicamada** (fit, IA, histórico, distância, timing) — superior à maioria dos concorrentes
- **Relevance ranking por IA** com interpretação de busca
- **Recomendação por perfil** (CNAE, keywords, ticket médio)
- **CATMAT/CATSER** integrado
- **Quick presets** (alta prioridade, prazo crítico, etc.)
- **Favoritos / Rejeitados** com gestão local
- **CSV export** — raro entre concorrentes
- **Prefetch em background** para refinar resultados offline
- **Ordenação flexível** (11 opções)
- **Análise de editais** com extração de riscos
- **Mapa geográfico** já existe em `/app/mapa`

### O que implementar (priorizado)

#### P0 — Impacto imediato na retenção

| # | Feature | Referência | Esforço |
|---|---|---|---|
| 1 | **Alertas multicanal** (WhatsApp + push web) + frequência configurável | Licitar Digital, OfertaClick | Médio |
| 2 | **Dashboard visual** com KPIs (total opportunities, avg value, top categories, deadline calendar) | GovWin, PNCP, BidNet | Médio |
| 3 | **Navegação por categorias** no topo (cards com contagem: Construção, TI, Saúde, etc.) | Mercado Público, BidNet | Baixo |
| 4 | **Timeline / Calendar view** de prazos | ComprasGov, padrão mercado | Médio |
| 5 | **Salvar perfis de busca** (reutilizar combinações de filtros) | BidNet | Baixo (já tem esboço) |

#### P1 — Diferenciação competitiva

| # | Feature | Referência | Esforço |
|---|---|---|---|
| 6 | **Market Intelligence** — "Quanto cada órgão gasta na sua categoria" | GovWin IQ | Alto |
| 7 | **Predição de oportunidades futuras** baseada em PCA e históricos | PNCP (PCA), GovWin | Alto |
| 8 | **Filtro por "qualidade do objeto"** (genérico vs rico, com edital vs sem) | LicitaCheck (já tem dados) | Baixo |
| 9 | **Gráfico de distribuição** por valor, modalidade, UF | GovWin, PNCP | Baixo |
| 10 | **Recomendação de parceiros** para bidding conjunto | BidNet, GovWin | Médio |
| 11 | **Modo "expert search"** com query language (e.g., `modalidade:pregao valor>500k SP`) | TED | Baixo |
| 12 | **Anotações/observações** em oportunidades salvas | GovWin | Baixo |
| 13 | **Centro de notificações in-app** (histórico de alertas) | Padrão mercado | Médio |

#### P2 — Visão de longo prazo

| # | Feature | Referência | Esforço |
|---|---|---|---|
| 14 | **Chatbot/assistente** para onboarding "O que quer vender?" | CanadaBuys (Procura) | Alto |
| 15 | **Competitor tracking** — ver quem participa de quais licitações | GovWin | Alto |
| 16 | **Approval workflows** para equipes | GovWin | Alto |
| 17 | **Integração CRM** (Pipedrive, Salesforce) | GovWin | Médio |
| 18 | **App mobile nativo** com push notifications | ComprasGov, OfertaClick | Alto |
| 19 | **Análise de concorrência** por licitação (histórico de participantes) | GovWin | Alto |
| 20 | **Planos de compra** previsão de licitações futuras | PNCP (PCA), ChileCompra | Médio |

### UX Patterns Recomendados

1. **Search bar inteligente** — Digitar "pregão impressora SP até maio" extrai automaticamente: `query=impressora`, `uf=SP`, `modalidade=Pregão`, `prazo=30d`. Mostrar chips dos filtros detectados.

2. **Dashboard com 4 cards de KPI** no topo:
   - Total de oportunidades (período)
   - Valor total estimado
   - Com maior aderência ao perfil
   - Prazos críticos (próximos 7 dias)

3. **Quick filters como pills horizontais** — "Em aberto", "Prazo crítico", "Alta prioridade", "Alto valor", "Minha região" — com contagem.

4. **Navegação híbrida** — Grid (cards) como padrão, List (tabela) como alternativa, **Calendar** (timeline de prazos) como terceiro modo de visualização.

5. **Detail page com abas** — Resumo | Análise IA | Documentos | Riscos | Concorrência — padrão já seguido.

6. **Export avançado** — CSV (já existe) + PDF de proposta + Compartilhar por link.

7. **Empty state inteligente** — Quando não há resultados, sugerir termos alternativos, expandir região, aumentar dias.

---

## Resumo dos Diferenciais por Plataforma

| Plataforma | Feature Única Mais Forte |
|---|---|
| **GovWin** | Market intelligence + predição de vitória + CRM integration |
| **BidNet** | 3-step UX simplificada + regional purchasing groups |
| **TED** | Dados abertos maduros + expert search + CPV taxonomy |
| **CanadaBuys** | Chatbot Procura + política de compras locais |
| **PNCP** | Centralização nacional + PCA (planejamento futuro) |
| **ComprasGov** | Catálogo CATMAT/CATSER + painéis temáticos + app mobile |
| **ChileCompra** | Navegação por categorias + plan de compra + capacitação |
| **Licitar Digital** | Score de aderência + alertas WhatsApp |
| **OfertaClick** | Recomendação por CNAE + perfil de empresa |
| **LicitaCheck (atual)** | Scoring multicamada + análise IA de editais + CATMAT integrado |

---

*Documento produzido para informar a próxima grande atualização da página Radar do LicitaCheck.*
