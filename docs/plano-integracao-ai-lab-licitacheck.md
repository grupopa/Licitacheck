# Plano de Integracao do AI Lab no LicitaCheck

## Objetivo

Implementar o AI Lab no LicitaCheck de forma controlada, modular e rastreavel, evitando reacoplamento ao legado e garantindo evolucao segura do produto.

A estrategia correta e:

1. definir contratos antes de expandir features;
2. isolar a integracao externa em uma camada propria;
3. integrar por etapas nos fluxos de negocio do produto;
4. ativar gradualmente com observabilidade, testes e rollback simples.

---

## Principios de implementacao

- Nao espalhar chamadas diretas ao servico externo pelo sistema.
- Toda comunicacao com o AI Lab deve passar por um gateway unico.
- O modelo interno do LicitaCheck nao deve depender do formato bruto da API externa.
- Cada capacidade deve ter fallback, log estruturado e tratamento de erro padronizado.
- O rollout deve ser gradual, com feature flags e validacao em producao.

---

## Fase 1. Definir escopo funcional do AI Lab

### Objetivo

Decidir exatamente o que entra na primeira versao para evitar escopo difuso.

### Entregaveis

- lista de capacidades da v1;
- lista do que fica fora da v1;
- criterios de aceite por capacidade.

### Escopo recomendado para v1

- analise de edital;
- chat contextual do AI Lab;
- analise de recurso administrativo;
- busca em base juridica;
- enriquecimento de oportunidades do radar.

### Fora do escopo inicial

- automacoes complexas sem observabilidade madura;
- features experimentais sem contrato estavel;
- fluxos que dependam de acoplamento direto com modelos antigos.

### Criterio de pronto

Documento curto aprovado com o que entra e o que nao entra.

---

## Fase 2. Definir contratos de integracao

### Objetivo

Congelar entradas, saidas e erros antes de codar em larga escala.

### Entregaveis

- contrato de requisicao e resposta para cada capacidade;
- taxonomia de erros padronizada;
- regra de fallback por endpoint;
- campos obrigatorios e opcionais bem definidos.

### Contratos minimos necessarios

#### 1. Analise de edital

Entrada:

- identificador da analise;
- documentos do edital;
- metadados da licitacao;
- contexto do usuario e plano.

Saida:

- resumo executivo;
- decisao sugerida;
- riscos;
- exigencias relevantes;
- metadados tecnicos da execucao.

#### 2. Chat contextual

Entrada:

- mensagem;
- rota atual;
- tipo de pagina;
- contexto da oportunidade ou analise.

Saida:

- resposta;
- confianca;
- limitacoes;
- fontes.

#### 3. Recurso administrativo

Entrada:

- documentos oficiais da licitacao;
- documentos do concorrente;
- dados da empresa usuaria.

Saida:

- decisao sobre viabilidade;
- irregularidades encontradas;
- fundamentos juridicos;
- recomendacoes;
- minuta, quando aplicavel.

#### 4. Busca juridica

Entrada:

- termo consultado;
- filtros opcionais;
- limite de resultados.

Saida:

- resultados;
- relevancia;
- resumo por item.

### Taxonomia de erros recomendada

- indisponivel;
- timeout;
- autenticacao invalida;
- sem credito ou sem permissao;
- payload invalido;
- resposta invalida do provedor;
- fallback acionado.

### Criterio de pronto

Contratos versionados e revisados antes da expansao de implementacao.

---

## Fase 3. Criar camada de integracao limpa

### Objetivo

Centralizar toda comunicacao com o AI Lab em uma camada unica e estavel.

### Entregaveis

- gateway unico de integracao;
- adaptadores entre payload externo e modelo interno;
- metodos semanticos estaveis para o dominio.

### Estrutura recomendada

- server/integrations/ai-lab/
- server/integrations/ai-lab/index.ts
- server/integrations/ai-lab/contracts.ts
- server/integrations/ai-lab/errors.ts
- server/integrations/ai-lab/adapters/
- server/integrations/ai-lab/operations/

### Regras

- servicos de negocio nao chamam o cliente HTTP legado diretamente;
- payload bruto fica restrito ao adapter;
- modelos internos usam nomes do LicitaCheck, nao nomes do provedor externo.

### Criterio de pronto

Nenhum fluxo principal depende de chamada direta ao cliente legado fora do gateway.

---

## Fase 4. Implementar autenticacao e gestao de chaves

### Objetivo

Garantir autenticacao segura, previsivel e observavel.

### Entregaveis

- estrategia de chave por usuario e chave server-to-server;
- provisionamento de chave;
- validacao de chave;
- fallback quando nao houver autenticacao disponivel.

### Regras recomendadas

- usar chave de usuario quando o fluxo exigir rastreabilidade por conta;
- usar chave de servidor apenas em fluxos administrativos ou controlados;
- registrar falhas de provisionamento e uso;
- nunca expor chave em logs.

### Criterio de pronto

Fluxo de provisionamento e uso validado ponta a ponta.

---

## Fase 5. Integrar AI Lab no fluxo de analise de edital

### Objetivo

Conectar o AI Lab ao fluxo principal de analise sem reintroduzir bagunca arquitetural.

### Entregaveis

- execucao da analise AI no pipeline correto;
- persistencia do snapshot consolidado;
- mapeamento do retorno em decisao util ao usuario;
- rerun seguro sem duplicacao.

### Fluxo recomendado

1. carregar metadados da licitacao;
2. selecionar documentos corretos;
3. montar payload padronizado;
4. executar analise pelo gateway;
5. adaptar resposta ao modelo interno;
6. persistir snapshot;
7. atualizar status da analise;
8. emitir notificacoes se necessario.

### Criterio de pronto

Uma analise completa roda do inicio ao fim e grava resultado consistente.

---

## Fase 6. Integrar AI Lab no radar e oportunidades

### Objetivo

Enriquecer oportunidades sem travar a experiencia do usuario.

### Entregaveis

- pre-analise rapida com dados do PNCP;
- analise aprofundada assincrona;
- atualizacao de status no radar;
- notificacao quando a analise terminar.

### Regra de produto

Primeiro mostrar valor rapido com dados basicos; depois aprofundar com AI Lab.

### Criterio de pronto

O radar exibe progresso e resultado sem bloquear a navegacao.

---

## Fase 7. Integrar AI Lab no modulo de recurso administrativo

### Objetivo

Gerar apoio juridico estruturado com rastreabilidade e separacao correta de documentos.

### Entregaveis

- pipeline separado para recurso;
- envio correto de edital e documentos do concorrente;
- resultado estruturado para persistencia interna;
- historico de execucao e reexecucao.

### Regras

- separar sempre documentos oficiais da licitacao dos documentos do concorrente;
- nao misturar esse fluxo com analise comum de edital;
- manter campos claros para decisao, minuta e fundamentos.

### Criterio de pronto

Fluxo de recurso validado com caso real ou fixture representativa.

---

## Fase 8. Expor APIs internas estaveis

### Objetivo

Separar dominio e transporte HTTP com contratos claros.

### Entregaveis

- endpoints de chat, busca, analise e status;
- schemas de validacao de entrada;
- codigos de erro consistentes;
- payloads previsiveis para o front-end.

### Endpoints esperados

- API de chat AI Lab;
- API de busca juridica;
- API de analise de edital;
- API de recurso;
- API de status e historico.

### Criterio de pronto

Contrato HTTP documentado e sem inconsistencias entre rotas.

---

## Fase 9. Integrar front-end em etapas

### Objetivo

Liberar valor rapido sem acoplamento visual confuso.

### Entregaveis

- chat global AI Lab com contexto da pagina;
- acoes rapidas nas telas principais;
- estados de carregamento, concluido e erro;
- fallback visual quando o servico estiver indisponivel.

### Telas prioritarias

- analyses;
- analyses/[id];
- radar e opportunities;
- tela administrativa do AI Lab.

### Criterio de pronto

UX funcional, clara e responsiva nas rotas prioritarias.

---

## Fase 10. Observabilidade e governanca operacional

### Objetivo

Operar o AI Lab em producao com previsibilidade.

### Entregaveis

- logs estruturados por operacao;
- metricas de latencia, sucesso e erro;
- metrica de custo por chamada;
- correlacao por analysisId, userId e executionId;
- alertas de degradacao.

### Eventos minimos a registrar

- inicio da chamada;
- sucesso;
- timeout;
- fallback;
- erro de autenticacao;
- erro de contrato;
- falha de persistencia.

### Criterio de pronto

Existem sinais suficientes para diagnosticar falha sem depender de adivinhacao.

---

## Fase 11. Testes e validacao de qualidade

### Objetivo

Evitar regressao, resposta inconsistente e integracao fragil.

### Entregaveis

- testes unitarios dos adapters;
- testes de contrato dos gateways;
- testes de integracao dos fluxos criticos;
- testes de regressao nos endpoints centrais.

### Cobertura minima recomendada

- adaptacao de resposta do AI Lab para modelo interno;
- fallback de erro;
- fluxo de chat;
- fluxo de analise de edital;
- fluxo de recurso;
- fluxo de enriquecimento do radar.

### Criterio de pronto

Suite verde para os fluxos essenciais antes de rollout amplo.

---

## Fase 12. Rollout gradual e corte final do legado

### Objetivo

Ativar o AI Lab com seguranca e remover o legado sem retorno descontrolado.

### Entregaveis

- feature flags por capacidade;
- ativacao gradual por ambiente ou grupo de usuarios;
- plano de rollback simples;
- remocao definitiva dos caminhos legados estaveis.

### Estrategia recomendada

1. ativar em ambiente interno;
2. ativar para administradores;
3. ativar para pequeno grupo de usuarios reais;
4. expandir gradualmente por capacidade;
5. remover fluxo legado apos estabilidade comprovada.

### Criterio de pronto

Trafego principal operando no fluxo novo com rollback simples e sem dependencia do legado antigo.

---

## Ordem recomendada de execucao

### Semana 1

- fase 1;
- fase 2;
- fase 3;
- fase 4.

### Semana 2

- fase 5;
- fase 6;
- fase 7.

### Semana 3

- fase 8;
- fase 9;
- fase 10.

### Semana 4

- fase 11;
- fase 12.

---

## Backlog tecnico inicial recomendado

### Bloco 1. Contrato e arquitetura

- criar contracts.ts para AI Lab;
- criar errors.ts para integracao;
- remover dependencias diretas do cliente legado nos fluxos principais;
- definir modelo interno de resposta para analise, chat, recurso e busca.

### Bloco 2. Pipeline de analise

- conectar gateway ao analysis-service;
- consolidar persistencia no snapshot interno;
- padronizar status e notificacoes.

### Bloco 3. Radar e oportunidades

- integrar pre-analise rapida;
- adicionar fila ou processamento assincrono para analise aprofundada;
- atualizar cards e detalhes com novo estado do AI Lab.

### Bloco 4. Recurso administrativo

- isolar pipeline de recurso;
- validar montagem de documentos;
- persistir minuta e fundamentos de forma rastreavel.

### Bloco 5. Front-end e operacao

- integrar chat e estados visuais;
- adicionar telemetria minima;
- validar rollout com feature flags.

---

## Resultado esperado

Ao final desse plano, o LicitaCheck tera uma integracao do AI Lab:

- limpa do ponto de vista arquitetural;
- segura do ponto de vista operacional;
- coerente com os fluxos reais do produto;
- preparada para evolucao sem reacumular lixo tecnico.
