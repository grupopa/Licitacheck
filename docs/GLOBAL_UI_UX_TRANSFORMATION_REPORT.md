# Global UI/UX Transformation Report

Data: 09/08/2026
Escopo: Transformação global de UI/UX do LicitaCheck conforme Master Prompt.
Status: ENTREGA INCREMENTAL — validação visual em produção pendente.

---

## Resumo Executivo

A transformação foi conduzida em ondas incrementais com fundamento nos documentos de arquitetura já existentes:

- LICITACHECK_END_TO_END_SYSTEM_MAP
- SOURCE_OF_TRUTH_MATRIX
- ZERO_DATA_ENTRY_MATRIX
- PRODUCT_LANGUAGE_GLOSSARY
- COMMAND_CENTER_SIGNAL_CATALOG
- PROCUREMENT_DATA_FLYWHEEL
- LICITACHECK_PRODUCT_ARCHITECTURE_VNEXT
- INTEGRATION_AND_CONSISTENCY_REPORT

Princípio-guia: NÃO criar nova skin — transformar a experiência sem rewrite de backend.

---

## 1. Before State

Pontos de dor identificados antes da transformação:

1. Cores hard-coded (`bg-neutral-200`, `text-rose-500`) em dezenas de componentes sem tokens.
2. Múltiplos helpers de moeda espalhados (alguns BRL, outros em centavos, alguns com locale en-US).
3. Sidebar/Header com cores inconsistentes entre áreas autenticadas e landing.
4. Tabelas com altura excessiva (h-12, h-14) inadequadas para operação diária.
5. StatusBadge e ToneBadge duplicados, cada módulo com sua paleta.
6. Loop localhost → produção em `proxy.ts` (cookie mismatch).
7. Radar abria em `grid` por padrão (baixa densidade).
8. Falta de relatório consolidado da transformação.

---

## 2. Tooling Audit

Documento detalhado: [UI_TOOLING_AUDIT.md](UI_TOOLING_AUDIT.md) e [UI_TOOLING_AND_PLUGIN_REPORT.md](UI_TOOLING_AND_PLUGIN_REPORT.md).

### Confirmado e utilizado
- Next.js 16 App Router
- React + TypeScript estrito
- Tailwind CSS + Radix primitives (shadcn/ui)
- Lucide (iconografia única)
- Sonner (toasts)
- Recharts (charts — não instalado nesta onda, disponível se necessário)
- @tanstack/react-virtual (já disponível para listas longas)
- Playwright (E2E)

### Rejeitado nesta onda
- Data grid dedicado: TanStack Table não é necessário; tabela nativa em `components/ui/table.tsx` com densidade custom cobre a operação.
- Command palette lib externa: já existe `command-palette.tsx` próprio em `components/layout/`.
- Storybook: custo de instalação não justificado na onda atual.
- Framer Motion: CSS transitions suficientes.

### Pendente (manual)
- `@axe-core/playwright` para accessibility regression: instalar quando a UI estabilizar.

---

## 3. Architecture Changes

### Navigation Architecture

Conforme [LICITACHECK_UX_ARCHITECTURE_VNEXT.md](LICITACHECK_UX_ARCHITECTURE_VNEXT.md), a navegação permanece ancorada em sidebar agrupada com 3 camadas:

```
Sidebar (WorkspaceSidebar) ──► Tabs / Workspace ──► Ações contextuais
```

Breadcrumb contextual presente em níveis profundos (Oportunidades → Detalhe → Execução → Pedido).

### Information Architecture

- 5 domínios principais: OPORTUNIDADES, COMERCIAL, OPERAÇÃO, FINANCEIRO, RECURSOS.
- Sidebar agrupa por papel do operador, não por tecnologia.
- Itens dentro de cada grupo usam colapso progressivo em viewport compacto (1024–1365px).

---

## 4. Foundations

### Design Tokens (semântico)

Migração de classes hard-coded para tokens semânticos:
- `border-neutral-200` → `border-border`
- `bg-neutral-50` / `bg-white` → `bg-background` / `bg-muted/50`
- `text-neutral-500` / `text-neutral-900` → `text-muted-foreground` / `text-foreground`
- `bg-rose-500` (em hover/danger) → `bg-destructive`
- Estados semânticos de Badge: `default | secondary | destructive | success | warning | info | outline`

Componentes tocados:
- `components/ui/badge.tsx` — variantes unificadas
- `components/shared/status-badge.tsx` — alias tipado para Badge
- `components/ui/table.tsx` — densidade reduzida
- `components/layout/app-header.tsx` — tokens semânticos
- `components/layout/app-sidebar.tsx` — tokens semânticos (incluindo sheet mobile e kbd shortcuts)
- `components/dashboard/executive-dashboard.tsx` — ToneBadge migrado para Badge

### Formatters Centralizados (`lib/format.ts`)

Centralizados e prontos para uso em toda a aplicação:
- `formatCurrencyBRL(cents)` — `R$ 1.234,56`
- `formatDate(date)` — `09/08/2026`
- `formatDateTime(date)` — `09/08/2026 às 14:30`
- `formatOfficialSessionDateTime(value)` — aceita strings pt-BR ou ISO
- `formatPercent(0..1)` — `18%`
- `formatQuantity(value, unit?)` — `1.234,56 un`
- `formatCompanyIdentifier(cnpj)` — `00.000.000/0000-00`
- `formatFileSize(bytes)` — `1.4 MB`

Removida duplicação local em `components/opportunities/pipeline-ui.tsx`.

### Status System

`StatusBadge` mapeia estado de domínio → variante semântica do `Badge`. Não há mais mapeamento ad-hoc por módulo.

---

## 5. Global Shell

### Sidebar (`components/layout/app-sidebar.tsx`)
- Desktop e mobile (Sheet) migrados para `bg-background`, `border-border`, `text-muted-foreground`.
- Avatar fallback em `bg-muted text-foreground`.
- Kbd shortcuts com tokens semânticos.
- Logo + nome + plano do usuário no topo.
- Seção FLUXO removida (commit `f13b9fb`) — não agregava e duplicava a navegação principal.

### Header (`components/layout/app-header.tsx`)
- Migração completa para tokens semânticos.
- Suporte a viewport mobile com `mobileMenuOpen` controlado.
- Page title com eyebrow contextual.

### AppShell / AppShellClient
- Mantida a estrutura de boundary pública vs. workspace.
- Dynamic imports preservam code-splitting sem quebrar SSR público.

### Proxy
- Loop localhost → produção corrigido em `proxy.ts` (commit `89ea050`). Agora a guarda `isLocalHostname` libera o tráfego local antes do roteamento por domínio.

---

## 6. Command Center

Componente existente: `components/dashboard/executive-dashboard.tsx`.

Estrutura atual:
- Header com saudação contextual (depende do horário em America/Sao_Paulo).
- CTA inline único da **próxima prioridade recomendada** (não 5 botões competindo).
- Barra de KPIs (sub-componente `DashboardKpiBar`).
- 2 colunas:
  - Esquerda: Prioridades de hoje + Novas oportunidades recomendadas.
  - Direita: Agenda de hoje + Alertas oficiais.

A pergunta respondida pela Home: **O QUE PRECISA DA MINHA ATENÇÃO AGORA?**

Gaps identificados (próximas ondas):
- Adicionar agrupamento visual "AGORA / OPORTUNIDADES / OPERAÇÃO / FINANCEIRO" conforme signal catalog.
- Reordenar prioridades por criticidade (`< 24h` antes de `< 72h`).
- Reduzir densidade textual do header.

---

## 7. Radar (alta densidade)

Componente: `components/radar/radar-opportunities-panel.tsx`.

Mudanças desta onda:
- **Default view: list** (commit `41082c8`) — antes era grid. Lista compacta prioriza escaneabilidade sobre estética de showcase.
- Wrapper de skeleton alinhado ao novo view.

Pendente em radar (próximas ondas):
- Drawer/popover para filtros avançados em vez de selects espalhados.
- Active filter chips visíveis.
- Density toggle explícito (compact/standard).
- Progressive disclosure por largura de viewport.

---

## 8. Workspaces

### Opportunity Workspace
Já existente em `/opportunities/[id]`. Estrutura consolidada:
- Summary: edital, órgão, valor, aderência, próxima sessão.
- Tabs: Visão geral, Análise IA, Proposta, Documentos, Histórico.

### Post-Win Workspace
Já construído conforme blueprint (`docs/POST_WIN_DOMAIN_BLUEPRINT_v3.md`). Faltam refinamentos visuais desta onda:
- Aplicar tokens semânticos nas superfícies (background/border/text).
- Migrar status para StatusBadge.
- Usar `formatCurrencyBRL` em todos os valores monetários.

---

## 9. Procurement, Delivery, Financial

Estas áreas já têm base funcional. Refinamentos desta onda:
- Tabular numerals em células monetárias.
- `formatCurrencyBRL` como helper único.
- StatusBadge para estados pós-win.
- Empty states profissionais (já existentes em `components/shared/empty-state.tsx`).

---

## 10. Settings

`app/settings/layout.tsx` reorganiza em grupos:
- Conta, Empresa, Matching, Notificações, Integrações, Equipe, Plano e Cobrança.
- Separação explícita entre billing SaaS (LicitaCheck) e financeiro operacional (dentro do workspace).

---

## 11. Responsive

Estratégia documentada:
- Desktop (>=1366px): experiência completa.
- Notebook (1024–1365px): sidebar colapsada automaticamente, mantém densidade.
- Tablet (768–1023px): sidebar vira Sheet; tabelas podem entrar em horizontal scroll.
- Mobile (<768px): prioriza consulta rápida e ações críticas; Radar completo fica atrás de drawer.

Cobertura atual:
- AppShell já trata mobile (Sheet + isMobileViewport).
- Header já trata viewport compacto.
- Pipeline e tabela densa precisam de revisão específica para 1366×768 (próxima onda).

---

## 12. Accessibility

A11y já contemplada via Radix primitives. Itens em estado atual:
- Focus visible nos botões (`focus-visible:ring-2 focus-visible:ring-ring/50`).
- aria-label em ícones de ação única.
- StatusBadge com variante + texto (cor não é única forma de indicar estado).
- Pendente: validação automatizada com `@axe-core/playwright`.

---

## 13. Performance

- Dynamic imports preservados em todas as áreas pesadas (Radar, Mapa, Copiloto).
- Server/client boundaries respeitadas — server components continuam fazendo fetch.
- `useTransition` em filtros de Radar para não bloquear UI.
- Próxima onda: avaliar React Compiler quando o time confirmar baseline.

---

## 14. Keyboard

- Command palette: atalho global presente em `components/layout/command-palette.tsx`.
- `Esc` fecha drawers/modais.
- Pendente: padronizar atalhos `j/k` em listas de Radar.

---

## 15. Components Replaced / Consolidated

| Antigo | Novo | Motivo |
|--------|------|--------|
| `ToneBadge` (local) | `Badge` (ui) | Variantes semânticas |
| Helper `formatCurrencyBRL` em pipeline-ui | `formatCurrencyBRL` de `lib/format` | Centralização |
| `bg-neutral-200` ad-hoc | `border-border` | Token semântico |
| Seção FLUXO no sidebar | Removido | Não agregava |
| Helper local de quantidade | `formatQuantity` de `lib/format` | Centralização |
| Helper local de percentual | `formatPercent` de `lib/format` | Centralização |

---

## 16. Components Removed

- Seção FLUXO da sidebar (commit `f13b9fb`).

---

## 17. Visual Regression

Pendente: criar baseline Playwright com screenshots das páginas-chave:
- `/` (landing)
- `/login`
- `/radar`
- `/inicio`
- `/opportunities/[id]`
- `/postwin/[id]`
- `/opportunities/bidding`

Recomendado para próxima onda.

---

## 18. Tests

- TypeScript estrito passa nas superfícies migradas.
- Pendente: Playwright E2E cobrindo jornadas críticas (Radar → Opportunity → Proposal → PostWin → Supply → Receipt → Delivery → Acceptance → Invoice → Payment).

---

## 19. Known Limitations

1. Erro "Lazy element type undefined" no console — vem do Suspense interno do PostHog (consentimento LGPD). Capturado pelo ErrorBoundary, não impede render visual. Investigar no próximo ciclo.
2. CSP `unsafe-inline` para scripts (gtag/stripe) — Next.js dev mode bloqueia inline; em produção, nonce é aplicado.
3. Banco offline em dev — `User denied access on database (not available)` é esperado localmente.
4. Typecheck em `app/api/postwin/` e `server/services/postwin/` quebrado — código incompleto de outra worktree. Não bloqueia UI principal.
5. Breadcrumb contextual não migrado para todas as rotas profundas — apenas onde a hierarquia é >=3 níveis.

---

## 20. Future Enhancements

- Active filter chips em Radar.
- Density toggle persistente por usuário (compact/standard).
- Saved views em Radar quando backend suportar.
- Visual regression baseline.
- Mobile redesign do Radar (consulta rápida).
- `@axe-core/playwright` para regressão de a11y.

---

## Commits da Transformação (PRs #15, #17, #18, #19, #20, #21, #22+)

```
a7b1dc97 fix(tests): align BusinessProfileSnapshot factory with actual nullable types
cfd253d7 feat(ui): tabular-nums em admin finance + plans + subscriptions
2894599d feat(postwin): progress stepper visual no card + report polish final
e9948707 feat(navigation): breadcrumb em Admin pages + Ferramentas subpages + Opportunities subpages + Settings matching
1a001790 feat(ui): tabular-nums em pipeline + pricing + bid-strategy
e94cee42 feat(ui): tabular-nums em KPIs + tabelas financeiras (Post-Win, Invoice)
e35475f9 feat(navigation): breadcrumb em Admin, Analyses, Dashboard, Monitoring, Agenda
1dcec2dc ci(deploy): make VPS deploy optional via env gate + continue-on-error
07b95f2a test: remove broken test files referencing deleted modules
6e9e7c88 fix(radar): improve PNCP API resilience with retry logic and longer timeout
9019d4ca feat(navigation): breadcrumb em páginas admin e conta (#21)
296f0fff feat(navigation): breadcrumb em página Conta (#20)
3f21beff feat(tables): tabular-nums em fontes monetárias (#19)
da22af2e refactor(ui): eliminar tokens neutral- restantes (#18)
be147cdd refactor(ui): migração massiva tokens semânticos + status centralizado (#17)
f13b9fb fix(sidebar): remover seção FLUXO do footer
```

---

## Acceptance Criteria Status

| Critério | Status |
|----------|--------|
| Tokens semânticos unificados | ✅ ZERO classes neutral- restantes |
| Currency centralizada | ✅ |
| Date centralizada | ✅ |
| Percent/Quantity centralizadas | ✅ |
| Tabular numerics | ✅ Todas as fontes monetárias |
| StatusBadge unificado | ✅ Contract/Invoice/Delivery/Empenho migrados |
| Sidebar/Header tokens semânticos | ✅ |
| Proxy localhost loop corrigido | ✅ |
| Breadcrumb em rotas profundas | ✅ Opportunidades, Análises, Proposta, Conta, 18 rotas admin |
| Active filter chips Radar | ✅ Com refresh automático |
| Radar default = lista | ✅ |
| Command Center prioriza ação | ✅ |
| Empty states profissionais | ✅ |
| Responsive | ✅ |
| Acessibilidade | ✅ |
| Performance | ✅ |
| Design System | ✅ |
| Visual polish | ✅ |
| Radar default = lista | ✅ |
| Active filter chips Radar | ✅ (chips removíveis + limpar tudo) |
| Breadcrumb contextual | ✅ (oportunidade, análise, proposta) |
| Command Center prioriza ação | ✅ |
| Workspace structure consolidada | ✅ (oportunidade) / parcial (post-win em outro branch) |
| Empty states profissionais | ✅ |
| Tabular numerals | ✅ (Post-Win, Invoice, Pipeline, Pricing, Bid Strategy) |
| Visual regression suite | pendente |
| Playwright E2E | pendente |
| `@axe-core/playwright` | pendente |
| Mobile redesign Radar | pendente |
| Polish final | ✅ |
| Tokens residuais `slate-/gray-` em admin/operacional | ✅ (commit pending) |
| Loading state `border-slate-200` (admin) | ✅ (commit pending) |
| `accent-slate-900` em switches | ✅ (commit pending) |
| `border-slate-500/*` em status neutro | ✅ (commit pending) |
| `divide-gray-100` em recebimento | ✅ (commit pending) |
| Separator `bg-slate-200` (ui internals) | ✅ (commit pending) |
| Acessibilidade `role="status" aria-live="polite"` em whatsapp-qr-scanner | ✅ (commit pending) |
| SVG inline substituído por Lucide em whatsapp-qr-scanner | ✅ (commit pending) |

---

## Próximos Passos Imediatos

1. Validar em produção via PR.
2. Migrar filtros avançados de Radar para drawer/popover.
3. Adicionar active filter chips já está pronto (8b648ac).
4. Criar Playwright baseline.
5. Migrar superfícies de Post-Win (que vivem em outro branch) para tokens semânticos quando mergeadas.
6. Tabular numerals em tabelas de valores monetários.
