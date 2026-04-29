# Billing com Asaas

O LicitaCheck usa uma camada interna multi-provider para cobrança. Em produção brasileira, use `BILLING_PROVIDER=asaas`; Stripe continua disponível como provider secundário com `BILLING_PROVIDER=stripe`.

## Variáveis de ambiente

```env
BILLING_PROVIDER=asaas
ASAAS_ENV=sandbox
ASAAS_API_KEY=
ASAAS_WEBHOOK_TOKEN=
ASAAS_SUCCESS_URL=https://seu-dominio.com/account?billing=success
ASAAS_CANCEL_URL=https://seu-dominio.com/pricing?billing=cancelled
```

`ASAAS_ENV=sandbox` usa `https://api-sandbox.asaas.com/v3`. `ASAAS_ENV=production` usa `https://api.asaas.com/v3`.

## Webhook

Configure no painel Asaas:

- URL: `https://www.licitacheck.com.br/api/billing/asaas/webhook`
- Token: um valor forte, diferente da API key, com 32 a 255 caracteres
- Eventos necessários: `PAYMENT_CREATED`, `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_OVERDUE`, `PAYMENT_DELETED`, `PAYMENT_REFUNDED`

O endpoint valida o token recebido no header `asaas-access-token`, registra o evento em `BillingWebhookEvent` e ignora duplicatas já processadas.

## Checkout

O frontend chama `POST /api/billing/checkout` com:

```json
{
  "planKey": "PRO",
  "billingCycle": "annual",
  "paymentMethod": "credit_card"
}
```

O valor nunca vem do frontend. O backend calcula preço a partir do plano e ciclo:

- Essencial mensal: R$ 149,00
- Profissional mensal: R$ 349,00
- Empresa mensal: R$ 799,00
- Essencial anual: R$ 1.490,00
- Profissional anual: R$ 3.490,00
- Empresa anual: R$ 7.990,00

## Meios de pagamento

- Mensal: cartão por padrão, com PIX e boleto disponíveis no seletor
- Anual: PIX à vista, boleto à vista ou cartão parcelado sem juros
- Parcelamento anual: Essencial até 3x, Profissional até 6x, Empresa até 12x

## Teste manual de payload

Para inspecionar os payloads sem criar cobranças:

```bash
npx tsx scripts/debug-asaas-checkout.ts
```

Para criar checkouts reais no ambiente configurado, defina dados de teste e use `--execute`:

```bash
ASAAS_DEBUG_CUSTOMER_NAME="Cliente Teste" \
ASAAS_DEBUG_CUSTOMER_EMAIL="cliente@example.com" \
ASAAS_DEBUG_CUSTOMER_CPFCNPJ="12345678909" \
ASAAS_DEBUG_CUSTOMER_PHONE="11999999999" \
npx tsx scripts/debug-asaas-checkout.ts --execute
```

O script cobre: Essencial mensal PIX, Profissional anual cartão e Empresa anual boleto.

## Ativação

Webhooks `PAYMENT_RECEIVED` e `PAYMENT_CONFIRMED` ativam o plano do usuário automaticamente. O período é calculado internamente:

- `monthly`: +1 mês
- `annual`: +1 ano

Eventos de vencimento marcam a assinatura como `PAST_DUE`; cancelamento, estorno ou chargeback marcam como `CANCELED`.

## Voltar para Stripe

Mantenha as variáveis Stripe configuradas e altere:

```env
BILLING_PROVIDER=stripe
STRIPE_CHECKOUT_ENABLED=true
```

A rota pública de checkout permanece a mesma.
