| Screen/Area | Current Text | Problem | Suggested Text | Reason |
|---|---|---|---|---|
| Privacidade (`/privacidade`) | `Politica de privacidade` | Ortografia sem acento | `Política de Privacidade` | Texto legal exige padrão formal e correto. |
| Sidebar | `Licitacoes` | Ortografia sem acento | `Licitações` | Navegação principal deve ter PT-BR correto. |
| Sidebar | `Analise seu concorrente` | Construção fraca e sem acento | `Análise de concorrentes` | Nome de módulo mais claro e profissional. |
| Sidebar | `Relatorios` | Sem acento | `Relatórios` | Consistência de idioma. |
| Sidebar | `Configuracoes` | Sem acento | `Configurações` | Consistência de idioma. |
| Sidebar group label | `Operacao` | Sem acento | `Operação` | Consistência de idioma. |
| Onboarding header title (`/onboarding`) | `Workspace` | Inglês genérico e fora do contexto | `Onboarding` ou `Primeiros passos` | Evita ruído e melhora orientação do usuário. |
| Register form error | `N?o foi poss?vel criar a conta.` | Texto corrompido (mojibake) | `Não foi possível criar a conta.` | Corrige falha de encoding e confiança. |
| Register form error | `Falha de comunica??o ao criar a conta.` | Texto corrompido | `Falha de comunicação ao criar a conta.` | Corrige legibilidade e profissionalismo. |
| Register form footer | `J? possui acesso?` | Texto corrompido | `Já possui acesso?` | Corrige legibilidade e credibilidade. |
| Register form consent link | `Politica de Privacidade` | Sem acento | `Política de Privacidade` | Jurídico/compliance exige precisão textual. |
| Notifications summary | `nao lida(s) de ... notificacao(oes)` | Linguagem artificial e pouco humana | `{x} não lidas de {y} notificações` | Melhora compreensão imediata. |
| Notifications empty state | `Voce nao tem notificacoes no momento` | Sem acentos e tom robotizado | `Você não tem notificações no momento.` | Microcopy mais natural. |
| Opportunity intake hero | `Jogue o edital e deixe o sistema montar a leitura` | Tom informal/amador para SaaS B2B | `Envie o edital para iniciar a leitura automática.` | Linguagem mais profissional para consultoria. |
| Opportunity intake CTA | `Entrada rapida` | Sem acento | `Entrada rápida` | Consistência de idioma. |
| Opportunity intake card | `Preenchimento automatico` | Sem acento | `Preenchimento automático` | Consistência de idioma. |
| Opportunity intake section | `Revisao opcional` | Sem acento | `Revisão opcional` | Consistência de idioma. |
| Opportunity detail metrics | `Nivel de competicao` | Sem acentos | `Nível de competição` | Clareza executiva para decisão comercial. |
| Opportunity detail decision | `Decisao executiva` | Sem acento | `Decisão executiva` | Consistência de idioma. |
| Opportunity detail fallback | `Sem proxima acao automatica` | Sem acentos + frase fria | `Sem próxima ação automática. Revise o checklist e gere o relatório IA.` | Clareza do próximo passo. |
| Analysis tabs | `Visao geral` | Sem acento | `Visão geral` | Consistência de idioma. |
| Analysis tabs | `Relatorio` | Sem acento | `Relatório` | Consistência de idioma. |
| Analysis tabs | `Analise de concorrente` | Sem acento | `Análise de concorrente` | Terminologia central do produto. |
| Pricing grid (free plan) | `Analise de concorrente bloqueada` | Termo negativo e duro para venda | `Módulo de análise de concorrentes indisponível no plano teste` | Mantém limitação sem gerar percepção punitiva. |
| Monitoring detect response | `Portal generico (low)` | Mistura idioma + baixa clareza | `Portal genérico (baixa confiança)` | Melhor entendimento operacional para usuário BR. |
| Global AI error text | `Falha ao consultar OpenAI (OPENAI_HTTP_ERROR)...` | Muito técnico para usuário final | `Não foi possível consultar a IA agora. Tentamos uma resposta alternativa.` | Preserva transparência sem expor internals desnecessários. |
| Reports page title | `Relatorios executivos` | Sem acento | `Relatórios executivos` | Consistência de idioma. |
| Legal/privacy body | `usuarios`, `analise`, `nao` (sem acentos) | Linguagem legal com baixa qualidade formal | Usar acentuação completa em todo o conteúdo legal | Aumenta confiança em compliance e governança. |

### Terminology Improvements for Licitações Market
- Preferir `órgão licitante`, `edital`, `habilitação`, `viabilidade de participação`, `risco de desclassificação`.
- Evitar termos vagos como `nova revisão` quando o contexto é `nova oportunidade` ou `nova análise`.
- Manter padrão único entre módulos para `análise`, `relatório`, `sessão`, `conformidade`, `decisão`.
