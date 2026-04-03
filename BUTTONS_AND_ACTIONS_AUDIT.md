| Screen/Area | Button/Action | Current Behavior | Expected Behavior | Status | Recommendation |
|---|---|---|---|---|---|
| Login | `Entrar` | Autentica e redireciona para dashboard | Manter | Working | Sem ajuste funcional. |
| Login | `Recuperar acesso` | Leva para recuperação de senha | Manter | Working | Sem ajuste funcional. |
| Register | `Criar conta` | Cadastro funciona, mas mensagens podem aparecer corrompidas | Cadastro + feedback textual íntegro | Partially Working | Corrigir strings corrompidas no formulário. |
| Onboarding | `Começar primeira análise` | Vai para `/analyses/new` | Deve respeitar plano e ir para fluxo permitido | Misleading | Tornar CTA condicional por plano. |
| Dashboard | `Nova análise` | Acessa `/analyses/new` (free trial é redirecionado) | Não prometer ação bloqueada | Misleading | Exibir `Nova oportunidade` para free trial. |
| Análises (wizard) | `Próxima etapa` (etapa CNPJ) | Em vários casos cria análise direto e pula etapa final | Sempre avançar para etapa `Observações` | Broken | Corrigir race de transição de botão/submit no wizard. |
| Análises (wizard) | `Criar análise` | Nem sempre aparece antes da criação | Deve ser o único gatilho de criação | Broken | Exigir submit explícito apenas na última etapa. |
| Análise > Documentos | `Selecionar arquivos` | Abre seletor de arquivo | Manter | Working | Sem ajuste funcional. |
| Análise > Documentos | `Arraste ou clique` | Executa exatamente a mesma ação do botão anterior | Ação complementar, não duplicada | Redundant | Manter 1 CTA principal + texto de suporte. |
| Oportunidades > Novo | `Gerar leitura automatica` | Habilita após upload e cria oportunidade | Manter | Working | Exibir confirmação mais explícita de próximo passo. |
| Oportunidades > Novo | `Selecionar arquivos` x `Arraste ou clique` | Ambos fazem o mesmo clique no input | Diferenciar ação ou remover duplicidade | Redundant | Consolidar em uma CTA principal. |
| Oportunidade detalhe | `Gerar relatorio IA` | Em ambiente atual retorna erro 503 (`AI_REPORT_UNAVAILABLE`) | Gerar relatório ou fallback operacional | Partially Working | Fallback não-IA e mensagem orientada a ação. |
| Oportunidade detalhe | `Reprocessar análise` | Reprocessa sem erro, pode demorar | Manter com feedback de progresso | Working | Exibir progresso estimado para operações longas. |
| Pipeline board | `Aprovar` | Atualiza etapa para `APROVADA` | Manter | Working | Sem ajuste funcional. |
| Pipeline board | `Rejeitar` | Atualiza etapa para `DESCARTADA` | Manter | Working | Sem ajuste funcional. |
| Pipeline board | Drag-and-drop cartão | Move etapa com persistência | Manter | Working | Adicionar toast de sucesso após movimento. |
| Monitoring modal | `Salvar conexao` com provider `API` sem URL | Lança exceção de frontend e não mostra validação de campo | Validar campo e exibir erro amigável sem crash | Broken | Tratar validação no form state; não usar `throw` para UX. |
| Monitoring cards | `Remover` conexão | Remove imediatamente | Confirmar antes de ação destrutiva | Partially Working | Adicionar modal de confirmação/undo. |
| Monitoring items | `Remover` item monitorado | Remove imediatamente | Confirmar antes de ação destrutiva | Partially Working | Adicionar modal de confirmação/undo. |
| Notifications | `Marcar todas como lidas` | Funciona e atualiza contadores | Manter | Working | Sem ajuste funcional. |
| Account | `Salvar conta` | Salva perfil e respeita validação (ex.: CNPJ inválido) | Manter | Working | Melhorar feedback textual pós-salvamento. |
| User menu | `Sair` | Encerra sessão e volta para login | Manter | Working | Tratar falha de logout com feedback ao usuário. |

## Duplicated Actions
- `Selecionar arquivos` e `Arraste ou clique` em:
  - `components/analyses/documents-panel.tsx`
  - `components/opportunities/new-opportunity-wizard.tsx`
- Ambos gatilham exatamente `inputRef.current?.click()`.

## Dead Buttons
- Não foi identificado botão totalmente morto nas rotas principais testadas.

## Misleading Buttons
- `Começar primeira análise` no onboarding e `Nova análise` em telas com possível usuário free trial:
  - Sugerem ação disponível, mas podem redirecionar para outro módulo.
- `Gerar relatorio IA`:
  - Rótulo sugere entrega imediata, mas falha sem alternativa quando provedor IA indisponível.

## Redundant Flows
- Várias entradas para análise de concorrente em contexto de plano que pode não permitir criação.
- Upload com duas CTAs equivalentes na mesma zona visual.

## Buttons That Perform the Same Thing
- `Selecionar arquivos` e `Arraste ou clique` (documentos e intake).
- Em termos práticos, a ação técnica é idêntica e não agrega valor como dois botões separados.
