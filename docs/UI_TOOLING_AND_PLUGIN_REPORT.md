# UI Tooling Audit

Data: 09/08/2026  
Escopo: fundações para transformação global de UI/UX do LicitaCheck.

## Veredito

A stack atual cobre os requisitos de interface sem nova dependência obrigatória. O trabalho deve consolidar padrões existentes antes de adicionar bibliotecas.

## Skills e capacidades disponíveis

| Capability | Disponível | Uso nesta transformação |
|---|---:|---|
| Product design | Sim | Arquitetura de informação, prioridade e revisão anti-template |
| Design system | Sim | Tokens, componentes base, estados e consistência |
| UX audit | Sim | Fluxos, navegação, acessibilidade e responsividade |
| Tables/data | Sim | Listas densas, tabelas operacionais e hierarquia de colunas |
| Anti-AI design | Sim | Eliminar gradientes, excesso de cards, cor e ornamentação |
| Browser preview | Sim | Screenshot, inspeção, console, rede e breakpoints |
| Playwright | Sim | E2E e futura regressão visual |

## Stack de UI instalada

| Categoria | Solução atual | Decisão |
|---|---|---|
| Framework | Next.js App Router + React 19 | Manter |
| Estilo | Tailwind CSS 3 + CSS variables | Manter e consolidar tokens |
| Primitivos acessíveis | Radix UI | Manter; já cobre dialog, popover, tabs, tooltip, menu, select e scroll |
| Componentes | shadcn/ui | Manter; consolidar APIs e variantes |
| Ícones | Lucide React | Família única; manter |
| Forms | React Hook Form + Zod | Manter |
| Toast | Sonner | Manter para confirmações breves |
| Virtualização | `@tanstack/react-virtual` | Usar em listas grandes somente após medição |
| Charts | Recharts | Manter; gráfico apenas quando habilitar decisão |
| E2E | Playwright | Expandir cenários críticos e screenshots depois da migração |
| Teste unitário | Vitest | Manter |

## Ferramentas ausentes ou não configuradas

| Capability | Estado | Decisão | Motivo |
|---|---|---|---|
| Data grid completo | Ausente | Não instalar | Tabela base + virtualização cobrem necessidades atuais; avaliar somente com colunas redimensionáveis, pinning e edição em massa comprovadamente necessários |
| Command palette library | Ausente | Não instalar | `components/layout/command-palette.tsx` já existe; consolidar experiência antes de trocar implementação |
| Motion library | Ausente | Não instalar | Transições CSS e `tailwindcss-animate` bastam para motion funcional e leve |
| Date picker | Não identificado | Não instalar | Campos de data nativos reduzem bundle e preservam acessibilidade onde workflow permitir |
| Storybook | Ausente | Adiar | Custo de manutenção não deve bloquear consolidação; validar via rota real e Playwright |
| Axe-core | Ausente | Adiar instalação | Browser inspection + testes semânticos primeiro; adicionar `@axe-core/playwright` quando primeiro conjunto de páginas migradas estiver estável |
| Visual regression configurada | Ausente | Configurar com Playwright após protótipos | Screenshots devem refletir design final, não estado legado |
| Lighthouse CI | Ausente | Adiar | Rodar profiling browser nas superfícies migradas antes de criar pipeline novo |

## Achados confirmados

1. `app/globals.css` concentra tokens e estilos legados extensos; fundações novas devem usar tokens semânticos, não valores arbitrários.
2. `components/shared/status-badge.tsx` cobre apenas enums de análise e não resolve domínios Post-Win/Financeiro.
3. `lib/format.ts` já centraliza datas, mas formatação monetária ainda aparece em múltiplas superfícies.
4. `components/shared/breadcrumb.tsx` existe; falta adoção contextual e política de profundidade.
5. Shell, command palette, sidebar, header e primitives já existem; transformação deve refinar e consolidar, não substituir por sistemas paralelos.
6. Playwright possui base E2E, mas não há referência de screenshot ou auditoria automatizada de acessibilidade.

## Próxima decisão técnica

Nenhuma instalação agora. Prioridade: documentar tokens e arquitetura; centralizar status, BRL, datas e números; refinar shell; validar quatro domínios de estresse em navegador.
