# LicitaCheck — Relatório para Investidor

> **Data:** Maio de 2026
> **Status:** MVP funcional, pronto para beta público
> **Plataforma:** SaaS B2B para inteligência em licitações públicas

---

## 1. Visão Geral do Produto

O **LicitaCheck** é uma plataforma SaaS vertical para empresas que vendem para o governo brasileiro. O produto cobre a jornada completa de uma licitação — desde a descoberta de oportunidades até a proposta, passando por análise documental, verificação de conformidade, precificação, monitoramento e relatórios.

**Proposta de valor:** "Decida em minutos se uma licitação merece sua atenção."

**Público-alvo:** Pequenas e médias empresas que participam de licitações públicas, escritórios de assessoria licitatória, e departamentos de vendas governamentais.

---

## 2. O Problema de Mercado

### 2.1. Tamanho do mercado de licitações no Brasil

- O mercado de compras públicas brasileiras movimenta **centenas de bilhões de reais por ano** (União, Estados e Municípios).
- São mais de **5.570 municípios** + 26 estados + DF + União, cada um com seus próprios portais de licitação.
- A digitalização com o **PNCP (Portal Nacional de Contratações Públicas)** e a **nova Lei de Licitações (14.133/2021)** está aumentando o volume de dados disponíveis — e a complexidade operacional para quem disputa.

### 2.2. Dores do cliente

| Dor | Impacto no negócio |
|---|---|
| **Editais longos e confusos** (50–500+ páginas) | Horas de leitura antes de saber se vale participar |
| **Requisitos ocultos** (certidões, atestados, qualificações) | Aparecem tarde e eliminam empresas desprevenidas |
| **Prazos apertados** | Decisão em cima da hora, erros e perda de oportunidades |
| **Oportunidades fora do perfil** | Tempo perdido analisando licitações que não se encaixam na operação |
| **Falta de controle de processo** | Planilhas soltas, e-mails perdidos, notas avulsas — nada centralizado |
| **Fragmentação de portais** (PNCP + 20+ portais estaduais + DOU + diários oficiais) | Monitorar tudo manualmente é inviável para PMEs |

### 2.3. Estrutura atual do mercado (concorrência)

- **Portais de busca de editais:** apenas agregam e notificam, sem análise inteligente
- **Sistemas de gestão interna:** genéricos, não entendem licitações
- **Consultorias e assessorias:** caras, baseadas em horas, sem escala
- **Planilhas manuais:** frágeis, propensas a erro, sem automação

O LicitaCheck se posiciona no espaço entre o portal de busca (commodity) e a consultoria (artesanal/cara), oferecendo **inteligência operacional automatizada**.

---

## 3. A Solução: Plataforma Completa

### 3.1. Módulos do Produto

#### **1. Radar de Oportunidades**
- Busca unificada em **PNCP + 12+ portais estaduais + DOU + diários oficiais**
- Agregação, normalização e deduplicação de editais de múltiplas fontes
- **Carga automática** por CNPJ do cliente: ao abrir, já exibe oportunidades na cidade do CNPJ em raio de 150 km
- Personalização por CNAE, palavras-chave, UFs e modalidades preferidas
- Importação em um clique para o pipeline de análise
- **Scoring multicamada:** baseline + fit + IA + histórico + distância + prazo
- Classificação automática: PRIORIZAR / ANALISAR / MONITORAR
- Busca por texto livre e por catálogo (CATMAT/CATSER)
- Alertas de novas oportunidades por e-mail e WhatsApp
- Digest semanal automático com as 20 melhores oportunidades

#### **2. Análise de Edital**
- Extração automática do objeto, prazos, valor estimado e condições
- **Upload de documentos** (PDF, DOCX, ZIP/RAR/7Z)
- **OCR integrado** (Tesseract.js) para PDFs escaneados — suporte a português e inglês
- Extração de requisitos por categoria (habilitação jurídica, regularidade fiscal, qualificação técnica, qualificação econômico-financeira)
- Classificação automática de documentos
- Verificação de CNPJ com consulta a fontes oficiais (TCU, CEIS/CNEP)
- Análise de risco com flag de "deal-breaker"

#### **3. Motor de Conformidade (Compliance)**
- Motor **determinístico** (não depende de IA) que cruza requisitos do edital com documentos do usuário
- Identifica exigências atendidas, pendentes e críticas
- Pontos de atenção destacados com linguagem clara
- Relatório executivo pronto para impressão

#### **4. AI LAB**
- Serviço separado de IA (Python/LLM, deploy independente no Railway)
- **Chat contextual** por edital: faça perguntas sem ler o documento inteiro
- **Análise RAG jurídica** baseada na Lei 14.133/2021
- Resumo executivo automático
- Análise de riscos e sugestões de próximos passos
- Suporte a múltiplos provedores: OpenAI, Google Gemini, Groq, Ollama (local)
- IA é **assistiva** — o motor determinístico é a fonte da verdade
- API Key individual provisionada no cadastro do usuário

#### **5. Pipeline de Oportunidades (Kanban)**
- Colunas: NOVA → TRIAGEM → ANÁLISE → APROVADA → DESCARTADA → ACOMPANHAMENTO → GANHA
- Visão executiva em lista
- Seleção múltipla para decisão em lote
- Métricas do pipeline

#### **6. Precificação Inteligente**
- Catálogo de materiais (CATMAT) e serviços (CATSER) do ComprasGov
- Referências de preço de múltiplas fontes: cotações manuais, varejo online, ComprasGov, PNCP, histórico interno
- Matching automático entre itens do edital e referências de preço
- Grupos de sugestão com estatísticas (mín, máx, média, mediana)
- Cenários de precificação: PODE_COMPETIR, COMPETITIVO_COM_CAUTELA, NÃO_RECOMENDADO
- Perfil de custo por usuário (frete, imposto, margem operacional, margem alvo)

#### **7. Propostas**
- Gerador de propostas estruturadas com dados do edital
- Itens com quantidade, preço unitário, marca, modelo
- Múltiplos templates
- Perfil da empresa (razão social, CNPJ, dados bancários, regime tributário)
- Exportação em PDF

#### **8. Agenda**
- Prazos de entrega de proposta, sessões de abertura, recursos
- Status: PLANEJADO, EM_ANDAMENTO, ANALISANDO, PROPOSTA, AGUARDANDO_SESSÃO
- Lembretes por e-mail

#### **9. Monitoramento v2**
- **Conexões a portais** com estratégias múltiplas: API, e-mail (IMAP), sessão (browser/Puppeteer)
- Monitoramento de mensagens e movimentações em processos
- Detecção de eventos por CNPJ, razão social, palavras-chave
- Classificação de severidade: CRÍTICO, ALTO, MÉDIO, BAIXO
- **Alertas multicanal:** in-app, e-mail e **WhatsApp** (webhook, Twilio ou Evolution API)
- Rastreamento de entregas de alerta (QUEUED, SENT, FAILED)
- Orquestrador de monitoramento contínuo
- Extensão Chrome para captura de sessão ComprasGov (`extensions/comprasgov-session-bridge/`)

#### **10. Lance Automático (em evolução)**
- Perfis de lance por oportunidade: DESABILITADO, ASSISTIDO, SIMULAÇÃO, AO_VIVO
- Simulação de rodadas com decremento, preço mínimo/teto/alvo
- Guardrails e governança
- Notas de estratégia e snapshots de simulação
- Análise competitiva do concorrente `rsystem`

#### **11. Dashboard Executivo**
- **6 KPIs principais:** novas oportunidades, prazos críticos, sessões hoje, propostas pendentes, monitoramentos ativos, documentos vencendo
- Prioridades ranqueadas com ações recomendadas
- Oportunidades recomendadas por AI-fit
- Agenda do dia
- Alertas de vencimento de documentos

#### **12. Central de Qualificação**
- Controle de validade de certidões e atestados
- Scoring de prontidão para sessões futuras
- Links para certidões por município

#### **13. Ferramentas Auxiliares**
- Calculadora de preços
- Modelo de proposta
- Processos homologados (benchmarking)

### 3.2. Camada SaaS Completa

- **Autenticação:** e-mail/senha, verificação de e-mail, OAuth (Google), recuperação de senha
- **Planos e assinaturas:** 4 tiers com limites de análises, recursos e assentos
- **Checkout:** integração primária com **Asaas** (PIX, boleto, cartão, recorrência mensal/anual)
- **Admin console:** gestão de planos, usuários, conteúdo do site, permissões, billing, LGPD
- **Notificações:** in-app, e-mail, WhatsApp
- **LGPD/Privacy:** consentimentos, solicitações de titulares (DSR), incidentes, retenção

### 3.3. Site Público e Aquisição

- Landing page profissional com posicionamento e CTA para teste grátis
- Página de preços integrada ao banco de dados
- FAQ
- Demonstração de análise com exemplo real
- SEO e OpenGraph configurados

---

## 4. Arquitetura Técnica

### 4.1. Stack Principal

| Camada | Tecnologia |
|---|---|
| Frontend | Next.js 16 (App Router) + React 19 + TypeScript 5.9 |
| Estilo | Tailwind CSS 3.4 + Radix UI + Lucide Icons |
| Backend/API | Next.js API Routes (27 endpoints) + Zod validação |
| ORM | Prisma 6.19 + PostgreSQL |
| Busca vetorial | pgvector + índices HNSW (embeddings 1536-dim) |
| Busca textual | GIN + pg_trgm (trigram) |
| Processamento de documentos | pdfjs-dist + tesseract.js (OCR) + mammoth (DOCX) + adm-zip |
| IA / LLM | AI Lab externo (Python) + OpenAI/Gemini/Groq/Ollama |
| Automação de navegador | Puppeteer + puppeteer-extra + stealth plugin |
| Pagamentos | Asaas (primário), Mercado Pago, Stripe |
| E-mail | Brevo API / SMTP / Nodemailer |
| WhatsApp | Webhook / Twilio / Evolution API |
| Orquestração | Restate SDK (execução durável) |
| Analytics | PostHog |
| Infraestrutura | Railway + Docker + PostgreSQL + Redis (WhatsApp) |

### 4.2. Banco de Dados

- **Schema Prisma:** 2.315 linhas
- **Modelos:** 71+ tabelas com 40+ enums
- **Modelo central:** `User` com 70+ relações
- **Entidade principal:** `Analysis` (150+ campos) + `RadarOpportunityIndex` (50+ campos, embedding vetorial)
- Índices avançados: HNSW, GIN trigram, B-tree otimizados
- Row-level security implementado
- Migrations versionadas e documentadas

### 4.3. Integrações Reais com Governo

| Fonte | Tipo | Status |
|---|---|---|
| **PNCP** (Portal Nacional de Contratações Públicas) | API REST nacional | ✅ Real, produção |
| **TCU** (Tribunal de Contas da União) | Consulta de sanções | ✅ Real, produção |
| **CEIS/CNEP** (Cadastro de Empresas Inidôneas) | Lista de impedidos | ⚠️ Requer token oficial |
| **SICAF** (Sistema de Cadastramento de Fornecedores) | Registro de fornecedor | 🔧 Assistido/manual |
| **DOU** (Diário Oficial da União) | Via InLabs | ✅ Integrado |
| **DOE-SP, DOE-MG** | Diários estaduais | ✅ Integrados |
| **Portais Estaduais** (12 implementados) | MG, SC, BA, PE, AM, RS, AL, MT, RO, PA, PB + stubs para mais 16 estados | ✅ 12 reais, 16 em expansão |
| **ComprasGov** (Dados Abertos) | Catálogo CATMAT/CATSER | ✅ Sync completo |
| **Licitanet** | Discovery | ✅ Integrado |
| **Portal da Transparência** | Transparência | ⚠️ Requer token |

### 4.4. Infraestrutura de Produção

- Deploy no **Railway** com PostgreSQL gerenciado + volume persistente
- Arquitetura de serviços separados: `web` + `worker`
- Startup script com `prisma migrate deploy` e retry
- Health check com ping de DB, storage e integrações
- Bootstrap automático de admin em produção
- Scripts de CI/CD via GitHub Actions (digest semanal, cron jobs)
- Dockerfile pronto para produção
- Monitoramento de logs sem vazamento de segredos

### 4.5. Segurança

- Senhas com **scrypt** (nativo Node.js) + salt aleatório
- Tokens de sessão armazenados como **SHA-256** (padrão opaque token)
- Rate limiting com lockout exponencial em todos os endpoints de autenticação
- **CSRF:** verificação de Origin/Referer/Sec-Fetch-Site
- Headers de segurança: CSP, HSTS, X-Frame-Options
- Webhooks verificados com **HMAC-SHA256** (Stripe) e timing-safe comparison (Asaas)
- Validação de todos os inputs com **Zod** antes do processamento
- Prisma ORM com queries parametrizadas (sem interpolação de SQL raw em produção)
- Criptografia de credenciais de conexões de monitoramento
- Sanitização de avisos de licitação para evitar alertas de phishing
- Rate limiting de IA por usuário

---

## 5. Modelo de Negócio

### 5.1. Planos e Preços

| Plano | Mensal | Anual (economia) | Análises/mês | IA | Exportar | Suporte | Assentos |
|---|---|---|---|---|---|---|---|
| **Teste Grátis** (7 dias) | Grátis | — | 3 | Não | Não | Não | 1 |
| **Essencial** (Starter) | R$149 | R$1.490 | 15 | Não | Sim | Não | 1 |
| **Profissional** (Pro) | R$349 | R$3.490 | 60 | Sim | Sim | Não | 3 |
| **Empresa** (Enterprise) | R$799 | R$7.990 | 180 | Sim | Sim | Prioritário | 10 |

- Pagamento via PIX, boleto ou cartão de crédito (Asaas)
- Upgrade automático via webhook de pagamento confirmado
- Teste grátis de 7 dias sem cartão de crédito

### 5.2. Vantagens Competitivas do Modelo

- **Receita recorrente** (SaaS) com planos em camadas
- **Expansão natural** por aumento de uso (mais análises, mais assentos)
- **Módulos premium** criam oportunidades de upsell (monitoramento avançado, lance automático, relatórios customizados)
- **Ciclo de venda consultivo:** teste grátis → conversão → upgrade por necessidade
- **Baixo churn potencial:** uma vez que o cliente estrutura seu fluxo de licitações na plataforma, a troca tem alto custo operacional
- **Mercado endereçável grande:** +5.570 municípios gerando licitações, milhares de empresas fornecedoras

---

## 6. Diferenciais Competitivos

### 6.1. Diferenciais Técnicos

1. **Agregação multi-fonte real** — Não é um scraper simples. Integração normalizada com PNCP, TCU, DOU, diários oficiais e 12+ portais estaduais.
2. **Motor de conformidade determinístico** — A IA é assistiva. O core de compliance é baseado em regras, garantindo confiabilidade e auditabilidade.
3. **Busca híbrida** — Combina busca textual (trigram), vetorial (embeddings/pgvector) e por similaridade de perfil (CNAE, palavras-chave).
4. **Pipeline de documentos completo** — Upload → extração (PDF/DOCX/ZIP) → OCR → classificação → extração de requisitos → relatório.
5. **Monitoramento multicanal** — API polling + IMAP + sessão browser + WhatsApp. Rastreamento de entrega com reprocessamento.
6. **Arquitetura escalável** — Serviços separados (web/worker), caching (memória → DB → live), orquestração durável (Restate).
7. **Segurança desde o dia 1** — Senhas scrypt, tokens opaque, rate limiting, CSRF, headers de segurança, validação Zod, LGPD.
8. **Multi-provedor de IA** — OpenAI, Gemini, Groq, Ollama. O cliente escolhe ou roda local.

### 6.2. Diferenciais de Negócio

1. **Plataforma vertical completa** — Não é um buscador de editais; é uma esteira de trabalho: achar → analisar → decidir → propor → monitorar.
2. **Foco em PMEs** — Interface pensada para o empresário/comprador, não para o especialista em licitações. Linguagem simples, fluxo guiado.
3. **Personalização automática** — O CNPJ do cliente personaliza radar, scoring, recomendações e digest semanal sem configuração manual complexa.
4. **Camada SaaS pronta** — Autenticação, planos, checkout, admin, permissões, notificações, LGPD. Não é um MVP "de garagem".
5. **LGPD-ready** — Consentimentos, DSR, incidentes, retenção. Pronto para clientes que exigem conformidade.
6. **Sem lock-in de IA externa** — Suporte a Ollama local significa que o cliente pode usar IA sem enviar dados para nuvem. Diferencial para órgãos e empresas com políticas restritivas de dados.
7. **Canais de alerta diversos** — In-app, e-mail e WhatsApp cobrem diferentes perfis de usuário e urgências.

---

## 7. Status Atual do Produto

### 7.1. O que está pronto (MVP funcional)

- ✅ Landing page pública com posicionamento e CTA
- ✅ Cadastro, login, verificação de e-mail, OAuth
- ✅ 4 planos com checkout (Asaas — PIX, boleto, cartão)
- ✅ Admin console completo
- ✅ Radar de oportunidades com PNCP real + multi-portal
- ✅ Análise de edital com extração, OCR, classificação
- ✅ Motor de conformidade determinístico
- ✅ AI LAB com chat contextual e análise RAG
- ✅ Pipeline Kanban de oportunidades
- ✅ Precificação com matching CATMAT/CATSER
- ✅ Propostas estruturadas com PDF
- ✅ Agenda de prazos e sessões
- ✅ Monitoramento v2 com WhatsApp
- ✅ Dashboard executivo com KPIs
- ✅ Digest semanal por e-mail
- ✅ Central de qualificação
- ✅ LGPD: consentimentos, DSR, incidentes
- ✅ Deploy no Railway com checklists de produção
- ✅ Extensão Chrome para captura de sessão ComprasGov
- ✅ Scripts operacionais (33 scripts)
- ✅ Documentação extensa (9 docs + README + CLAUDE.md)

### 7.2. Limitações Atuais

- SICAF ainda é workflow assistido/manual
- CEIS/CNEP depende de token oficial da API
- Recuperação de senha em desenvolvimento
- Sem isolamento de tenant/equipe além de per-owner
- Workers genéricos de fila ainda limitados
- Scans muito ruins podem precisar de revisão manual após OCR
- Ollama local não recomendado para primeiro beta público

---

## 8. Métricas e Tração

*(A preencher com dados reais de uso quando disponíveis)*

- [ ] Número de usuários cadastrados
- [ ] Taxa de conversão teste grátis → pago
- [ ] MRR / ARR
- [ ] Número de análises realizadas
- [ ] Número de oportunidades encontradas pelo radar
- [ ] Churn rate
- [ ] NPS
- [ ] CAC / LTV

---

## 9. Roadmap

### 9.1. Curto Prazo (1–3 meses)
- Consolidar hardening de segurança e produção
- Implementar recuperação de senha
- Expandir conectores de portais (16 stubs → reais)
- Evoluir monitoramento com fila, retry e SLA
- Métricas de uso e painel de tração

### 9.2. Médio Prazo (3–6 meses)
- Isolamento de tenant/organização com convites
- Billing com ciclo completo (pro-rata, retry, cancelamento, faturas)
- Upload e OCR em object storage de produção (S3)
- Jobs em background para OCR, extração, relatórios
- Automação de lances com mais cenários e operação assistida
- Go-to-market com casos reais por segmento

### 9.3. Longo Prazo (6–12 meses)
- Integração com sistemas de ERP/CRM
- App mobile para alertas e acompanhamento
- Marketplace de modelos de proposta por setor
- API pública para parceiros e integradores
- Expansão para outros países da América Latina

---

## 10. Por Que Investir no LicitaCheck

### 10.1. Tese de Investimento

1. **Mercado grande e fragmentado** — Compras públicas no Brasil são um mercado de centenas de bilhões, mas a operação para fornecedores ainda é artesanal.
2. **Janela regulatória** — A Lei 14.133/2021 e a digitalização (PNCP) estão mudando o jogo. Empresas precisam de ferramentas para acompanhar.
3. **Produto já em estágio avançado** — MVP funcional, com stack moderna, integrações reais e camada SaaS completa. Não é uma ideia no papel.
4. **Barreiras de entrada** — Integração com dezenas de portais, pipeline de documentos, motor de conformidade e conhecimento de domínio (licitações) criam vantagem competitiva duradoura.
5. **Modelo de receita escalável** — SaaS com planos em camadas + upsell de módulos premium.
6. **Baixo custo de servir** — Arquitetura em nuvem, automação de processos, sem necessidade de exército de consultores.
7. **Equipe** — Conhecimento profundo de licitações, engenharia de software e produto.

### 10.2. Uso do Investimento

| Área | Alocação |
|---|---|
| Expansão de conectores de portais (16 estados restantes) | 20% |
| Hardening de segurança, infraestrutura e DevOps | 20% |
| Evolução do motor de IA e RAG jurídico | 15% |
| Go-to-market, marketing e vendas | 25% |
| Time (engenharia + produto + customer success) | 20% |

---

## 11. Riscos e Mitigações

| Risco | Mitigação |
|---|---|
| Mudanças nas APIs de portais governamentais | Arquitetura de conectores com interface padronizada. Monitoramento proativo de quebras |
| Concorrência de players estabelecidos | Diferenciação via plataforma vertical completa (não apenas busca) e foco em PMEs |
| Dependência de infraestrutura externa (Railway, Asaas) | Multi-cloud possível. Backup de dados. Provider de pagamento alternativo (Stripe, Mercado Pago) |
| Baixa adoção inicial | Teste grátis sem barreira (sem cartão). Onboarding guiado. Segmentação por nicho |
| LGPD e regulação | LGPD-ready desde o início. Consentimentos, DSR, retenção configurável |
| Custo de IA | IA é assistiva/opcional. Modelo local (Ollama) como alternativa. Cache de respostas |

---

## 12. Informações para Contato

- **Site:** https://licitacheck.com.br
- **E-mail:** contato@licitacheck.com.br
- **Documentação técnica:** `README.md`, `CLAUDE.md`, `SECURITY.md`, `LAUNCH_CHECKLIST.md`
- **Documentação de produto:** `docs/` (9 documentos)
- **Código-fonte:** repositório privado

---

*Este relatório foi gerado com base na análise completa do código-fonte, documentação e arquitetura do LicitaCheck em Maio de 2026.*
