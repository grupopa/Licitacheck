# LicitaCheck Design System — VNext

Data: 09/08/2026  
Status: referência de fundação para migração incremental.

## Princípios

1. Operação antes de ornamentação.
2. Informação densa, nunca congestionada.
3. Cor comunica estado, risco ou ação — nunca decoração.
4. Uma ação primária por contexto.
5. Estados concluídos são discretos; pendências ganham atenção.
6. Nenhum gradiente decorativo, glassmorphism, glow, ilustração genérica ou card repetitivo.

## Tipografia

- Família UI: Inter (`--font-sans`).
- Família display: não usar em superfície operacional; Inter cria ritmo mais estável em dados.
- Números: `tabular-nums` em moeda, quantidades, percentuais, datas e tabelas.
- Escala: 12/16 rótulo, 14/20 corpo, 16/24 seção, 20/28 página, 24/32 título excepcional.
- Peso: 400 texto, 500 ênfase, 600 título e ação. Sem títulos hero.

## Cor e superfícies

| Token semântico | Uso |
|---|---|
| `background` | canvas neutro |
| `card` | surface elevada somente quando agrupamento exigir |
| `foreground` | texto primário |
| `muted-foreground` | contexto secundário |
| `border` | divisão estrutural, não moldura universal |
| `primary` | ação principal, link ativo e foco contextual |
| `status-neutral` | rascunho, inativo, sem início |
| `status-info` | emitido, em andamento, contexto |
| `status-success` | concluído, aceito, quitado |
| `status-warning` | pendência, parcial, vencimento próximo |
| `status-critical` | vencido, rejeitado, bloqueio e risco |

Base é neutra. Superfícies grandes permanecem sem cor semântica. Vermelho representa exceção crítica; verde não deve preencher listas de trabalho concluído.

## Espaçamento, radius e sombra

- Escala: 4, 6, 8, 12, 16, 20, 24, 32.
- Cabeçalho de página: 16–24 px de separação, nunca hero spacing.
- Linha de tabela: 40 px compacta, 44 px padrão, 48 px somente quando múltiplas linhas forem necessárias.
- Radius: 4 px controles; 6–8 px surfaces; 10 px dialog/drawer. Sem pills exceto filtros ativos e status muito curto.
- Sombra: nenhuma para agrupamento comum; `shadow-sm` apenas para popover, menu e dialog.

## Botões e ações

- `primary`: única ação que move workflow atual.
- `secondary`: ação relevante, mas não dominante.
- `ghost`: navegação, contexto e ações frequentes de baixo risco.
- `destructive`: ação irreversível, sempre com copy de consequência.
- Ícone isolado exige tooltip e `aria-label`.
- Menu `…` agrupa ações secundárias; ações impossíveis ficam desabilitadas com motivo quando ajudarem entendimento.

## Forms

- Labels sempre visíveis; placeholder nunca substitui label.
- Campos relacionados em grupos de 2–3 colunas desktop, uma coluna mobile.
- Validação inline, específica e próxima ao campo.
- Respostas deriváveis chegam preenchidas; campo manual só permanece quando domínio realmente exigir.
- Modal para ação breve; drawer para edição contextual; workspace para workflow complexo.

## Dados, tabelas e listas

- Texto à esquerda; moeda, quantidade e percentual à direita; datas alinhadas consistentemente; ações na extremidade direita.
- Cabeçalho sticky quando lista rola. Colunas essenciais permanecem antes de detalhes.
- Uma ação rápida por linha no máximo; demais no menu contextual.
- Desktop usa tabela ou lista densa. Mobile reduz para identidade, prazo/estado e próxima ação; não converte automaticamente cada tabela em card.
- Virtualização só em volumes que comprovadamente precisem dela.

## Status

Fonte de verdade visual: helper único que retorna `label`, `tone` e semântica. Todo status deve combinar texto com cor; cor nunca atua sozinha.

| Intenção | Exemplos |
|---|---|
| neutral | Rascunho, inativo |
| info | Emitida, enviada, em trânsito |
| success | Ativa, aceita, recebida, quitada, concluída |
| warning | Pendente, parcial, hoje, em breve |
| critical | Vencido, cancelado, rejeitado, bloqueado |

`DRAFT` é sempre neutral. Componentes usam dot + texto quando estado não precisa de contenção; badge só para leitura rápida em tabela, filtro ou summary.

## Formatação

- Moeda: `R$ 1.234,56`; valores são sempre cents na entrada do helper.
- Data: `09/08/2026`; data/hora: `09/08/2026 às 14:30`.
- Contexto temporal pode adicionar `Hoje` ou `Amanhã`, sem omitir data quando decisão exigir precisão.
- Quantidade inclui unidade quando disponível; percentuais mostram precisão adequada ao domínio.

## Navegação e cabeçalho

- Sidebar é nível global. Workspace é nível de objeto. Tabs agrupam subdomínios. Máximo de três níveis visuais.
- Breadcrumb apenas em contexto profundo; não em Home, Radar ou listas rasas.
- Cabeçalho: breadcrumb opcional, título, contexto essencial, ação primária e menu secundário. Sem banners hero.

## Estados

- Loading: skeleton com geometria da tela final, sem shimmer decorativo.
- Empty: título curto, explicação operacional e ação útil.
- Error: problema, impacto e recuperação explícita; toast não substitui estado recuperável.
- Success: confirmação breve e calma, sem gamificação.

## Charts e motion

- Recharts somente para decisão que tabela não expõe melhor. Linhas, barras e empilhadas primeiro; sem gauges, 3D ou donuts decorativos.
- Motion CSS: 150–200 ms, `opacity` e `transform`; respeitar `prefers-reduced-motion`.

## Responsividade e acessibilidade

- Referências: 1920×1080, 1440×900, 1366×768, 768×1024, 375×812.
- Desktop prioriza operação. Notebook não pode perder CTA, filtros ou colunas essenciais.
- Mobile prioriza consulta, alerta, aprovação e registro rápido conforme mapa de prioridade.
- Contraste WCAG AA, foco visível, semântica HTML, labels, tecla Escape para overlays e mensagens de erro associadas aos campos.
