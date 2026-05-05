# 📧 Sistema de Digest Semanal de Oportunidades

## ✅ Como funciona

O sistema envia automaticamente **toda segunda-feira às 8h** um e-mail com as **15 melhores oportunidades** para cada usuário que:

1. ✅ Tem um CNPJ cadastrado no perfil
2. ✅ Ativou o digest semanal nas configurações
3. ✅ Tem preferências configuradas no Radar

### 📊 Como as oportunidades são selecionadas

O sistema analisa oportunidades dos **últimos 45 dias** e pontua cada uma:

- **+3 a +5 pontos**: Match com palavras-chave do CNAE
- **+6 pontos**: Localização na cidade preferida
- **+3 pontos**: Data de abertura futura
- **+1 ponto**: Tem valor estimado

As **20 oportunidades com maior score** são enviadas por e-mail, organizadas como agenda de segunda a sexta com ate 4 oportunidades por dia.

---

## 🚀 Configuração do Agendamento Automático

### Opção 1: GitHub Actions (Grátis e Recomendado)

1. Crie o arquivo `.github/workflows/weekly-digest.yml`:

```yaml
name: Enviar Digest Semanal

on:
  schedule:
    # Todo domingo às 18h (horário de Brasília = 21h UTC)
    - cron: '0 21 * * 0'
  workflow_dispatch: # Permite executar manualmente

jobs:
  send-digest:
    runs-on: ubuntu-latest
    steps:
      - name: Enviar digest
        run: |
          curl -X POST https://seu-app.railway.app/api/radar/digest \
            -H "X-Cron-Secret: ${{ secrets.CRON_SECRET }}" \
            -H "Content-Type: application/json"
```

2. Configure o secret `CRON_SECRET` no GitHub:
   - Vá em **Settings → Secrets → Actions**
   - Adicione `CRON_SECRET` com um valor aleatório forte
   - Adicione a mesma variável `CRON_SECRET` no Railway

### Opção 2: Cron-job.org (Grátis)

1. Acesse https://cron-job.org/en/
2. Crie uma conta gratuita
3. Crie um novo cron job:
   - **URL**: `https://seu-app.railway.app/api/radar/digest`
   - **Method**: POST
   - **Schedule**: `0 8 * * 1` (Segunda às 8h)
   - **Headers**: Adicione `X-Cron-Secret: seu-secret-aqui`

### Opção 3: EasyCron (Grátis até 20 jobs)

1. Acesse https://www.easycron.com
2. Crie uma conta gratuita
3. Crie um novo cron:
   - **URL**: `https://seu-app.railway.app/api/radar/digest`
   - **Cron Expression**: `0 8 * * 1`
   - **HTTP Method**: POST
   - **HTTP Headers**: `X-Cron-Secret: seu-secret-aqui`

---

## 🔐 Variáveis de Ambiente

Adicione no Railway (Settings → Variables):

```env
# Secret para autenticar chamadas do cron
CRON_SECRET=seu-secret-forte-aleatorio-aqui
```

**Dica**: Gere um secret forte usando:
```bash
openssl rand -hex 32
```

---

## 🧪 Testando o Sistema

### 1. Teste via linha de comando (desenvolvimento local):

```bash
# Simular envio (não envia e-mails de verdade)
npm run tsx scripts/send-weekly-opportunity-digest.ts -- --dry-run

# Enviar para um usuário específico
npm run tsx scripts/send-weekly-opportunity-digest.ts -- --user-id=USER_ID_AQUI

# Forçar envio mesmo que já tenha enviado esta semana
npm run tsx scripts/send-weekly-opportunity-digest.ts -- --force
```

### 2. Teste via API (produção):

```bash
# Simular envio
curl -X POST "https://seu-app.railway.app/api/radar/digest?dry-run=true" \
  -H "X-Cron-Secret: seu-secret-aqui"

# Enviar para um usuário específico
curl -X POST "https://seu-app.railway.app/api/radar/digest?user-id=USER_ID" \
  -H "X-Cron-Secret: seu-secret-aqui"

# Forçar envio
curl -X POST "https://seu-app.railway.app/api/radar/digest?force=true" \
  -H "X-Cron-Secret: seu-secret-aqui"
```

---

## 📝 Exemplo de E-mail Enviado

```
Assunto: Radar semanal de oportunidades - 13/01/2025

Olá, João Silva.

Baseado no seu CNPJ e preferências do Radar, selecionamos 20 oportunidades
da semana, separadas por dia util para facilitar priorizacao.
relevantes para sua empresa esta semana.

Palavras-chave monitoradas:
obra, construção, engenharia, reforma, manutenção

────────────────────────────────

1. CONCORRÊNCIA Nº 001/2025
   Órgão: Prefeitura Municipal de São Paulo
   Local: São Paulo/SP
   Modalidade: Concorrência
   Abertura: 20/01/2025 14:00
   Valor estimado: R$ 150.000,00
   
   [Ver no LicitaCheck] [Portal oficial]

2. PREGÃO ELETRÔNICO Nº 045/2025
   ...

────────────────────────────────

Você recebeu este e-mail porque ativou o digest semanal.
Para desativar, acesse Configurações no LicitaCheck.
```

---

## 🎯 Como Configurar para Usuário

O usuário precisa:

1. **Acessar Configurações** (`/account`)
2. **Informar o CNPJ** da empresa
3. **Ativar o checkbox** "Ativar envio semanal de oportunidades"
4. **Informar o e-mail** (opcional, usa o e-mail da conta se não informar)
5. **Configurar preferências no Radar** (palavras-chave e localização)

---

## 📊 Monitoramento

Verifique os logs no Railway para acompanhar:

```
[api:digest] Iniciando envio de digests...
[radar:digest] Enviando para user@empresa.com.br
[radar:digest] 20 oportunidades selecionadas
[radar:digest] E-mail enviado com sucesso
[api:digest] Envio concluído { sent: 5, skipped: 2, failed: 0 }
```

---

## ❓ Perguntas Frequentes

**Q: Com que frequência é enviado?**  
A: Todo domingo às 18h (horário de Brasília).

**Q: Posso alterar o horário?**  
A: Sim! Ajuste o cron expression no serviço de agendamento.

**Q: Como desativar?**  
A: O usuário pode desmarcar o checkbox nas Configurações.

**Q: O que acontece se não houver oportunidades?**  
A: Não envia e-mail. Só envia se encontrar pelo menos 1 oportunidade relevante.

**Q: Posso enviar para apenas um usuário de teste?**  
A: Sim! Use `?user-id=USER_ID` na chamada da API.

---

## 🔧 Solução de Problemas

### Digest não está sendo enviado

1. ✅ Verifique se `CRON_SECRET` está configurado no Railway
2. ✅ Verifique se o cron job está ativo no serviço escolhido
3. ✅ Verifique os logs do Railway para erros
4. ✅ Teste manualmente via API para isolar o problema

### E-mails não chegam

1. ✅ Verifique se o Resend está configurado (`RESEND_API_KEY`)
2. ✅ Verifique o domínio verificado no Resend
3. ✅ Verifique se o e-mail do usuário está correto
4. ✅ Verifique a caixa de spam

### Oportunidades não aparecem no digest

1. ✅ Verifique se o CNPJ está cadastrado
2. ✅ Verifique se há preferências no Radar
3. ✅ Verifique se existem oportunidades recentes no banco
4. ✅ Use `--dry-run` para debug sem enviar e-mails

---

Pronto! Agora o sistema está completo e documentado. 🎉
