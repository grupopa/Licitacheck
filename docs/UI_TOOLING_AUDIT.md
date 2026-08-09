# UI Tooling Audit

Data: 09/08/2026  
Escopo: fundações da transformação global de UI/UX.

## Veredito

A stack instalada cobre a transformação sem nova dependência obrigatória. Prioridade: consolidar primitives existentes antes de ampliar tooling.

## Confirmado

- Next.js, React, Tailwind CSS, shadcn/ui e Radix cobrem shell, componentes e acessibilidade base.
- Lucide cobre iconografia funcional.
- React Hook Form e Zod cobrem formulários.
- Sonner cobre feedback transitório.
- Recharts e `@tanstack/react-virtual` cobrem visualização e listas volumosas.
- Playwright está configurado para E2E e regressão visual futura.

## Decisões

- Não instalar data grid, command palette, motion library, Storybook ou biblioteca de gráficos.
- Reutilizar command palette, breadcrumb, primitives e formatter já existentes.
- Adiar automação de acessibilidade com `@axe-core/playwright` até telas migradas estabilizarem.
- Validar em navegador antes de considerar qualquer superfície concluída.

Relatório detalhado: [UI_TOOLING_AND_PLUGIN_REPORT.md](UI_TOOLING_AND_PLUGIN_REPORT.md).
