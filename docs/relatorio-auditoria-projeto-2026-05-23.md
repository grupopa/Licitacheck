# Relatorio de auditoria tecnica - LicitaCheck

Data: 2026-05-23

## Resumo executivo

O LicitaCheck esta em um estagio avancado de MVP/produto: ha uma base ampla em Next.js, TypeScript, Prisma/PostgreSQL, integrações de licitacoes, IA, billing, painel admin, LGPD, monitoramento e testes automatizados. O projeto demonstra boa intencao arquitetural, com separacao entre `app/`, `server/`, `lib/`, `src/modules`, `prisma/` e `tests/`.

O estado atual, porem, tem bloqueadores tecnicos para producao confiavel. O principal problema e que o projeto nao passa em `typecheck`, nao passa em `lint` e tem falhas em testes. Alem disso, a configuracao do Next permite ignorar erros de TypeScript no build por padrao, o que pode mascarar problemas reais em deploy.

Classificacao geral: **amarelo puxando para vermelho**. O produto tem muita estrutura pronta, mas precisa de uma rodada focada de estabilizacao antes de novas features.

## Estado critico

### 1. TypeScript quebrado bloqueia confiabilidade de build

Comando executado:

```bash
npm run typecheck
```

Resultado: falhou.

Principais erros encontrados:

- `app/api/analyses/[id]/ai-lab-report.pdf/route.ts:113`: `Buffer` nao aceito como `BodyInit` em `NextResponse`.
- `server/services/ai/ai-lab-client.ts:598`: `Buffer` usado em `Blob` com tipo incompativel.
- `server/services/ai/ai-lab-client.ts:1182`, `1350`, `1617`: `AiLabDocumentSelection` nao atribuivel a `Record<string, unknown>`.
- `lib/radar-analysis.ts:105-146`: acesso a propriedades de valores `unknown` sem estreitamento de tipo suficiente.
- `server/services/radar/company-mention-whatsapp-service.ts:14`: import inexistente `@/server/db/prisma-client`.
- `server/services/radar/company-mention-whatsapp-service.ts:53`: propriedade `monitoringWhatsappEnabled` nao existe em `serverEnv`; o export existente usa outro nome/padrao.
- `server/services/radar/radar-opportunity-email-service.ts:1696`: uso de `metadata.item`, mas o tipo exposto tem `items`.
- `server/services/radar/radar-opportunity-service.ts:4415`: envio de `pncpId` para uma funcao cujo contrato nao aceita essa propriedade.
- `tests/radar-analysis.test.ts`: fixtures/testes usam `pipelineStatus`, mas o tipo atual nao aceita esse campo.

Impacto: alto. Mesmo que o app suba, ha trechos sem garantia estatica e risco de quebra em rotas de IA, radar e WhatsApp.

### 2. Build esta configurado para esconder erro de TypeScript

Arquivo: `next.config.ts`

O projeto define:

```ts
const ignoreBuildTypeErrors =
  (process.env.NEXT_BUILD_IGNORE_TYPE_ERRORS ?? "true").toLowerCase() !== "false";
```

E usa:

```ts
typescript: {
  ignoreBuildErrors: ignoreBuildTypeErrors
}
```

Impacto: critico. O padrao atual ignora erro de TypeScript no build a menos que `NEXT_BUILD_IGNORE_TYPE_ERRORS=false` seja configurado. Isso reduz a chance de o pipeline impedir deploy quebrado.

Recomendacao: inverter o padrao para nao ignorar erros e exigir `npm run validate` em CI/CD.

### 3. Lint falha com muitos erros de React/Next

Comando executado:

```bash
npm run lint
```

Resultado: falhou com **47 erros e 7 warnings**.

Padroes principais:

- `react-hooks/set-state-in-effect` em varios componentes.
- `react-hooks/refs` por acesso a `ref.current` durante render.
- `react-hooks/purity` por `Math.random()` e `Date.now()` durante render.
- warnings de dependencias faltantes em `useEffect`.

Arquivos com ocorrencias relevantes:

- `components/account/account-security-sessions.tsx`
- `components/admin/admin-ai-lab-panel.tsx`
- `components/admin/admin-pages-console.tsx`
- `components/admin/admin-whatsapp-manager.tsx`
- `components/ai-lab/global-ai-lab-host.tsx`
- `components/analyses/analysis-assistant-panel.tsx`
- `components/analyses/analysis-chat-panel.tsx`
- `components/public/subscribe-plan-button.tsx`
- `components/radar/radar-opportunities-panel.tsx`
- `components/radar/radar-opportunity-detail-page.tsx`

Impacto: alto. Nem todos sao bugs fatais, mas com `--max-warnings=0` o lint vira barreira de qualidade e hoje esta rompida.

### 4. Testes automatizados falham

Comando executado:

```bash
npm test
```

Resultado: **3 arquivos falharam, 4 testes falharam, 321 passaram**.

Falhas:

- `tests/opportunity-email-service.test.ts`: assunto esperado nos e-mails diverge da implementacao atual.
- `tests/pdf-text-pipeline.test.ts`: fallback Poppler falha por ausencia de `pdftotext`.
- `tests/document-pipeline-real-pdf-regression.test.ts`: extracao real de PDF falha por ausencia de `pdftotext`.

Observacao: as falhas de PDF parecem parcialmente ambientais no macOS local, pois o Dockerfile instala `poppler-utils`. Mesmo assim, o teste local deveria detectar dependencia ausente com mensagem clara, usar mock, ou documentar setup obrigatorio.

### 5. Migrations estao fragmentadas

Foi encontrado:

- `prisma/migrations/`: 1 migration formal.
- `prisma/manual-migrations/`: 15 migrations manuais.
- Script dedicado: `scripts/run-manual-migrations.ts`.

Impacto: alto. Em ambiente de producao, migrations manuais aumentam risco de drift entre banco, Prisma schema e codigo. Isso e especialmente sensivel em SaaS com billing, LGPD, usuarios e analises.

Recomendacao: consolidar estrategia. Usar `prisma migrate deploy` como caminho principal e manter migrations manuais apenas para extensoes/indices especiais muito bem documentados e idempotentes.

### 6. Segredos default em docker-compose

Arquivo: `docker-compose.yml`

Exemplos:

- `POSTGRES_PASSWORD=postgres`
- `AUTHENTICATION_API_KEY=licitacheck-evo-2026`

Impacto: medio/alto. Para desenvolvimento local e aceitavel, mas se esse compose for reutilizado em servidor ou homologacao, vira risco direto. O arquivo precisa deixar explicito que esses valores nao sao de producao ou usar variaveis de ambiente.

### 7. Container roda como root em producao

Arquivo: `Dockerfile`

Ha comentario indicando:

```Dockerfile
# SECURITY NOTE: Container runs as root because Railway volume mounts happen
```

Impacto: medio/alto. Entendivel pelo contexto Railway, mas deve ficar no backlog de hardening. Rodar como root aumenta impacto caso exista RCE, falha em Chromium/Puppeteer, upload malicioso ou dependencia comprometida.

## Pontos positivos

- Stack moderna e coerente: Next.js App Router, TypeScript strict, Prisma, PostgreSQL, Vitest.
- Boa quantidade de testes: 56 arquivos de teste e 325 testes executados.
- Separacao razoavel entre UI, servicos, providers, billing, auth, seguranca e monitoramento.
- Existem controles de seguranca importantes:
  - throttling de auth e IA;
  - validacao de ambiente em `server/config/env.ts`;
  - protecao de cron com segredo;
  - tokens para webhooks de monitoramento e Asaas;
  - headers de seguranca e CSP em `proxy.ts`;
  - modelos e fluxo LGPD.
- O Dockerfile ja instala dependencias operacionais importantes, como Chromium e Poppler.
- Ha documentacao de lancamento e auditorias anteriores no repositorio.

## Melhorias prioritarias

### Prioridade 0 - Antes de qualquer deploy novo

1. Corrigir todos os erros de `npm run typecheck`.
2. Alterar `next.config.ts` para nao ignorar TypeScript por padrao.
3. Corrigir ou alinhar os 4 testes quebrados.
4. Corrigir lint ou ajustar conscientemente regras que nao serao usadas.
5. Rodar `npm run validate` limpo.

### Prioridade 1 - Estabilizacao de producao

1. Criar CI obrigatorio com:
   - `npm ci`
   - `npm run prisma:validate`
   - `npm run typecheck`
   - `npm run lint`
   - `npm test`
   - `npm run build`
2. Padronizar migrations.
3. Criar checklist de variaveis obrigatorias por ambiente: dev, staging, prod.
4. Garantir que `CRON_SECRET`, webhooks, billing e IA falhem fechado em producao.
5. Auditar rotas publicas e endpoints trusted no `proxy.ts`.

### Prioridade 2 - Qualidade e manutencao

1. Dividir areas muito grandes, especialmente servicos de radar/monitoramento com milhares de linhas.
2. Padronizar nomes camelCase/export de `serverEnv`.
3. Melhorar testes de contrato entre AI Lab, Radar e relatorios PDF.
4. Documentar dependencias nativas locais: Poppler, Chromium, Tesseract.
5. Remover ou organizar arquivos temporarios/debug soltos na raiz:
   - `debug_dom.html`
   - `ia_error_debug.txt`
   - `tmp_comprasgov_api_docs.json`
   - arquivos HTML de captura
   - dumps JSON de API, se nao forem fixtures versionadas.

## Riscos por area

### Auth e seguranca

Estado: bom com ressalvas.

Ha sessoes, validacao de usuario, admin guard, throttling e bloqueio de usuarios. O risco principal nao esta no desenho de auth, mas no tamanho da superficie de API e no fato de o projeto nao estar compilando/lintando limpo.

### Billing

Estado: medio.

Asaas e Stripe aparecem com webhooks e validacao de token/assinatura. O risco maior e drift de tipos/migrations e deploy com erro mascarado. Billing deve ter testes de contrato e payloads reais versionados.

### IA e PDF

Estado: critico funcional.

Varias falhas de TypeScript estao em AI Lab, PDF e radar analysis. Alem disso, o pipeline de PDF depende de binarios externos. Essa area deve ser estabilizada antes de prometer relatorios automaticos em producao.

### Radar e oportunidades

Estado: alto risco de regressao.

E uma area central do produto e aparece em erros de typecheck, testes e servicos grandes. Recomenda-se congelar features novas ate o fluxo radar -> analise -> relatorio passar validacao end-to-end.

### Monitoramento/WhatsApp

Estado: medio/alto.

Ha boa estrutura de monitoramento v2, mas existe pelo menos um arquivo quebrando typecheck por import/propriedade inexistente. Tambem ha credenciais default no compose para Evolution API.

## Plano recomendado de 7 dias

Dia 1:
- Corrigir typecheck inteiro.
- Remover o padrao de ignorar erro TypeScript no build.

Dia 2:
- Corrigir testes de e-mail e PDF.
- Documentar setup local para Poppler/Tesseract/Chromium.

Dia 3:
- Corrigir lint bloqueante nos componentes mais acessados: radar, analises, pricing, admin.

Dia 4:
- Organizar migrations e criar procedimento unico para deploy de banco.

Dia 5:
- Criar CI/CD obrigatorio e bloquear deploy se `validate` falhar.

Dia 6:
- Fazer auditoria de rotas publicas/trusted e webhooks.

Dia 7:
- Rodar teste manual end-to-end: cadastro, login, radar, importacao, analise, upload de edital, relatorio, checkout e webhook em sandbox.

## Veredito

O LicitaCheck nao parece um projeto pequeno ou descartavel; ele ja tem muita base de produto real. O problema atual e menos "falta de feature" e mais "estabilizacao de engenharia".

O estado critico esta em:

1. Typecheck quebrado.
2. Build podendo ignorar erro de tipo.
3. Lint quebrado.
4. Testes falhando.
5. Migrations fragmentadas.

Resolvidos esses pontos, o projeto fica em condicao muito melhor para evoluir produto, vendas e operacao sem acumular risco invisivel.
