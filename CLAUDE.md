# CLAUDE.md — LicitaCheck

## Projeto

Este repositório é o LicitaCheck, um SaaS brasileiro para busca, análise e gestão de licitações públicas.

O objetivo do sistema é ajudar empresas a encontrar editais, analisar documentos, identificar riscos e decidir rapidamente se devem participar ou não de uma licitação.

O produto deve funcionar como um analista de licitações experiente, entregando conclusões claras, objetivas e acionáveis.

---

## Regra principal

Antes de criar qualquer coisa nova, procure no projeto se já existe algo parecido.

Não duplique módulos, engines, serviços, rotas ou componentes.

Preserve o que já funciona.

Quando houver duas implementações para a mesma função, consolide em uma única solução limpa.

Não criar prova de conceito solta. Toda alteração deve entrar no fluxo real do produto.

---

## Stack provável do projeto

O projeto usa:

- Node.js
- TypeScript
- Next.js
- Prisma
- PostgreSQL
- Railway
- Brevo para e-mails
- PNCP como uma das fontes principais
- PDF.js / pdfjs-dist para leitura de PDFs
- scripts com tsx

Nunca expor, commitar ou imprimir segredos de `.env`.

---

## Produto

O LicitaCheck deve ter módulos como:

- Radar de oportunidades
- Busca de editais
- Pipeline de análise
- Análise de edital
- Análise de habilitação
- Análise de itens e especificações
- Kanban de licitações
- Relatórios
- Digest por e-mail
- Monitoramento de portais e movimentações

O sistema deve parecer um SaaS premium, empresarial e confiável.

Evite linguagem de “IA genérica” na interface. Priorize valor de negócio.

---

## Diferença importante

Existem dois contextos diferentes:

1. LicitaCheck SaaS  
Produto comercial amplo para clientes.

2. Robô interno de busca/download de editais  
Ferramenta interna com filtros próprios por perfil.

Não misturar regras pessoais do robô interno dentro do SaaS sem autorização.

No SaaS, não excluir automaticamente áreas como ERP, saúde, gestão escolar ou outros nichos apenas porque não servem para um perfil interno.

---

## Análise de editais

A análise deve extrair informações reais do edital e dos anexos, não gerar texto genérico.

Sempre tentar identificar:

- órgão
- modalidade
- número do processo
- número do pregão, dispensa ou concorrência
- objeto
- itens ou lotes
- valor estimado
- critério de julgamento
- portal da disputa
- data de publicação
- início de recebimento de propostas
- fim de recebimento de propostas
- data e hora da sessão pública
- data da disputa
- prazo para impugnação
- prazo para esclarecimentos
- prazo de entrega
- local de entrega
- vigência contratual
- garantia
- obrigações de instalação, treinamento ou suporte

Nunca confundir início de cadastro de proposta com data da sessão.

A data operacional mais importante normalmente é a sessão pública, disputa ou fim de recebimento de propostas.

Se houver divergência entre PNCP e edital, mostrar a divergência.

---

## Habilitação

Separar documentos comuns de exigências específicas.

Documentos comuns:

- contrato social
- CNPJ
- regularidade federal
- regularidade estadual
- regularidade municipal
- FGTS
- trabalhista
- falência/concordata
- balanço patrimonial
- declarações legais

Destacar exigências incomuns ou restritivas, como:

- CREA
- CAU
- alvará sanitário
- Anvisa
- registro em conselho profissional
- atestado técnico com quantitativo mínimo
- atestado exigindo fornecimento e instalação
- equipe técnica específica
- certificação ISO
- carta do fabricante
- assistência autorizada
- catálogo técnico
- amostra
- vistoria técnica
- capital social mínimo
- patrimônio líquido mínimo
- índices contábeis específicos

---

## Decisão da análise

Toda análise deve terminar com uma decisão clara:

- PARTICIPAR
- PARTICIPAR COM ATENÇÃO
- NÃO PARTICIPAR
- PEDIR ESCLARECIMENTO
- IMPUGNAR
- ANÁLISE INSUFICIENTE

A decisão deve considerar:

- aderência do objeto
- valor estimado
- risco documental
- risco de entrega
- prazo
- exigências incomuns
- especificação restritiva
- margem provável
- viabilidade operacional

Evitar respostas vagas.

Não usar excesso de frases como:

- talvez
- pode ser que
- recomenda-se verificar
- consulte o edital
- é importante analisar

Quando a informação estiver no edital, afirmar com segurança.

Quando não estiver, dizer claramente: “Não localizado no edital analisado.”

---

## Linguagem desejada nas análises

Usar linguagem direta, comercial e útil.

Exemplos:

- PARTICIPAR — objeto compatível e risco documental normal.
- PARTICIPAR COM ATENÇÃO — prazo de entrega curto e exige instalação.
- NÃO PARTICIPAR — exigência técnica incompatível com o perfil informado.
- IMPUGNAR — especificação indica possível direcionamento de marca.
- PEDIR ESCLARECIMENTO — edital não informa local de entrega com clareza.
- RISCO ALTO — exige atestado com quantitativo mínimo e instalação comprovada.

O sistema deve decidir, não apenas listar informações.

---

## PDF e extração de texto

A leitura de PDF é crítica.

Ao mexer nisso, garantir:

- extração de texto de PDFs normais
- normalização com `.normalize('NFKC')`
- tratamento de ligaduras e caracteres quebrados
- detecção de páginas vazias
- detecção de PDF protegido ou criptografado
- OCR apenas quando necessário
- OCR com detecção de orientação quando possível
- logs claros de falha
- fallback quando PDF.js falhar
- não travar a análise inteira por erro em uma página

Erro conhecido:

`Setting up fake worker failed: Cannot find module pdf.worker.mjs`

Corrigir a causa raiz no uso de PDF.js em ambiente Next/server, sem criar gambiarra frágil.

---

## Performance

O sistema deve ser rápido.

Meta: análise inicial em até 30 segundos quando possível.

Estratégia correta:

1. Usar metadados do PNCP ou portal para preencher rapidamente objeto, órgão, datas, valor e modalidade.
2. Baixar anexos em paralelo.
3. Extrair texto dos documentos.
4. Fazer análise profunda apenas do que precisa de edital: habilitação, entrega, sanções, especificações e obrigações.
5. Atualizar resultado conforme novas informações forem processadas.

Não depender da leitura completa do PDF para mostrar dados que já vêm do PNCP.

---

## PNCP e fontes

O PNCP é importante, mas não cobre tudo.

A busca deve tratar:

- acentos
- plural e singular
- variações de termos
- sinônimos
- caixa alta e baixa

Quando a API do PNCP tiver baixa aderência, usar fallback por HTML ou estratégia alternativa já existente.

Não quebrar a integração atual com PNCP.

Futuras fontes podem incluir:

- ComprasGov
- BLL
- BNC
- Licitanet
- ComprasMG
- portais municipais
- diários oficiais
- APIs estaduais

Cada fonte deve ter adapter próprio e normalizar os dados para um formato comum.

---

## Radar de oportunidades

O radar deve mostrar oportunidades úteis.

Cada card deve exibir:

- objeto resumido
- órgão
- UF ou município
- modalidade
- valor estimado
- data da sessão
- fonte
- score de aderência
- motivo do score
- status de análise
- botão para ver detalhes
- botão para adicionar ao pipeline

Não enviar tudo automaticamente para análise pesada.

Primeiro mostrar detalhes rápidos. Depois o usuário decide adicionar ao pipeline.

---

## Pipeline

O pipeline deve seguir etapas claras:

1. oportunidade encontrada
2. detalhes carregados
3. documentos baixados
4. texto extraído
5. análise inicial
6. análise profunda
7. decisão final
8. checklist de ações
9. acompanhamento

Em caso de erro, mostrar mensagem específica:

- Falha ao baixar anexo
- PDF protegido
- Nenhum texto extraído
- OCR necessário
- Link externo exige download manual
- Data da sessão não localizada

Evitar mensagem genérica de erro interno quando for possível explicar.

---

## Kanban

O Kanban deve ser limpo, profissional e responsivo.

Colunas sugeridas:

- Radar
- Em análise
- Aguardando documentos
- Preparar proposta
- Enviada
- Disputa
- Ganha
- Perdida
- Arquivada

Cards devem mostrar:

- órgão
- objeto resumido
- data da sessão
- valor
- risco
- decisão
- próxima ação
- responsável
- status documental

O layout deve se adaptar ao tamanho do monitor.

---

## Relatórios

Relatórios devem ter aparência premium e consultiva.

Estrutura recomendada:

1. decisão final
2. resumo executivo
3. dados da licitação
4. datas críticas
5. objeto e itens
6. habilitação
7. exigências incomuns
8. entrega e execução
9. riscos
10. oportunidades
11. pedidos de esclarecimento ou impugnação
12. checklist de próximas ações

Também deve existir versão curta para e-mail ou WhatsApp.

---

## E-mails

O projeto usa envio de e-mails, possivelmente com Brevo.

Ao alterar e-mails:

- preservar templates existentes
- não expor credenciais
- manter logs claros
- permitir teste manual
- manter compatibilidade com Railway
- não quebrar digest de oportunidades

---

## UI e UX

A interface deve parecer SaaS premium.

Prioridades:

- visual limpo
- cards bem organizados
- hierarquia clara
- badges de risco, decisão e prazo
- tabelas legíveis
- botões objetivos
- responsividade
- menos poluição visual
- menos texto genérico

Evitar layout amador ou excesso de informação em um único card.

---

## Monitoramento

O sistema deve permitir monitorar licitações após o usuário decidir participar.

O monitoramento pode acompanhar:

- chat do portal
- mensagens do pregoeiro
- convocações
- diligências
- pedidos de documentação
- intenção de recurso
- adjudicação
- homologação

Alertas desejados:

- painel
- som no navegador
- e-mail
- WhatsApp

Não modificar monitoramento ComprasGov existente sem necessidade. Para novos portais, criar adapters separados.

---

## Segurança

Nunca expor:

- chaves de API
- tokens
- senhas
- cookies
- credenciais de portal
- arquivos `.env`
- dados sensíveis de clientes

Não registrar segredos em logs.

---

## Padrão de trabalho esperado

Ao receber uma tarefa:

1. Inspecionar o código existente.
2. Identificar o fluxo real usado pelo sistema.
3. Implementar no lugar correto.
4. Evitar duplicidade.
5. Corrigir a causa raiz.
6. Manter compatibilidade com o que já funciona.
7. Testar TypeScript, build e fluxo afetado quando possível.
8. Entregar alteração funcional, não apenas explicação.

Não criar “próximos passos” sem implementar quando a tarefa pedir execução.

---

## Problemas conhecidos

Atenção especial para:

- análise lenta
- datas de sessão extraídas errado
- confusão entre início de propostas e fim de propostas
- falha de PDF.js worker
- PDFs normais retornando texto vazio
- relatórios genéricos
- dois motores de análise gerando conclusões conflitantes
- radar mostrando oportunidade sem dado útil
- pipeline pesado antes de mostrar dados básicos

---

## Objetivo final

O LicitaCheck deve reduzir tempo, erro e risco para quem participa de licitações.

O cliente deve conseguir:

1. encontrar oportunidades;
2. entender rapidamente se vale a pena;
3. analisar edital e anexos;
4. saber documentos necessários;
5. identificar riscos;
6. preparar proposta;
7. acompanhar no Kanban;
8. monitorar mensagens e movimentações;
9. receber alertas;
10. tomar decisão com segurança.

O sistema precisa ser direto, rápido, confiável e com aparência profissional.