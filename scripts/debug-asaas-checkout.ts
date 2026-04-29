import "dotenv/config";

type BillingCycle = "monthly" | "annual";
type PaymentMethod = "credit_card" | "pix" | "boleto";

const ASAAS_ENV = process.env.ASAAS_ENV === "production" ? "production" : "sandbox";
const ASAAS_BASE_URL =
  ASAAS_ENV === "production" ? "https://api.asaas.com/v3" : "https://api-sandbox.asaas.com/v3";
const ASAAS_API_KEY = process.env.ASAAS_API_KEY?.trim();
const execute = process.argv.includes("--execute");

const customer = {
  name: process.env.ASAAS_DEBUG_CUSTOMER_NAME?.trim() || "Cliente Teste LicitaCheck",
  email: process.env.ASAAS_DEBUG_CUSTOMER_EMAIL?.trim() || "teste@licitacheck.com.br",
  cpfCnpj: process.env.ASAAS_DEBUG_CUSTOMER_CPFCNPJ?.replace(/\D/g, "") || "12345678909",
  phone: process.env.ASAAS_DEBUG_CUSTOMER_PHONE?.replace(/\D/g, "") || "11999999999"
};

const cases: Array<{
  label: string;
  planKey: "STARTER" | "PRO" | "ENTERPRISE";
  planName: string;
  billingCycle: BillingCycle;
  paymentMethod: PaymentMethod;
  amountCents: number;
  installments?: number;
}> = [
  {
    label: "Essencial mensal PIX",
    planKey: "STARTER",
    planName: "Essencial",
    billingCycle: "monthly",
    paymentMethod: "pix",
    amountCents: 14900
  },
  {
    label: "Profissional anual cartão",
    planKey: "PRO",
    planName: "Profissional",
    billingCycle: "annual",
    paymentMethod: "credit_card",
    amountCents: 349000,
    installments: 6
  },
  {
    label: "Empresa anual boleto",
    planKey: "ENTERPRISE",
    planName: "Empresa",
    billingCycle: "annual",
    paymentMethod: "boleto",
    amountCents: 799000
  }
];

function centsToDecimal(cents: number) {
  return Number((cents / 100).toFixed(2));
}

function billingType(paymentMethod: PaymentMethod) {
  if (paymentMethod === "pix") {
    return "PIX";
  }

  if (paymentMethod === "boleto") {
    return "BOLETO";
  }

  return "CREDIT_CARD";
}

function buildPayload(input: (typeof cases)[number]) {
  const payload: Record<string, unknown> = {
    billingTypes: [billingType(input.paymentMethod)],
    chargeTypes:
      input.billingCycle === "monthly"
        ? ["RECURRENT"]
        : input.paymentMethod === "credit_card"
          ? ["DETACHED", "INSTALLMENT"]
          : ["DETACHED"],
    minutesToExpire: 60,
    externalReference: `debug_${input.planKey}_${input.billingCycle}_${input.paymentMethod}_${Date.now()}`,
    callback: {
      cancelUrl: process.env.ASAAS_CANCEL_URL || "https://www.licitacheck.com.br/pricing?billing=cancelled",
      expiredUrl: process.env.ASAAS_CANCEL_URL || "https://www.licitacheck.com.br/pricing?billing=cancelled",
      successUrl: process.env.ASAAS_SUCCESS_URL || "https://www.licitacheck.com.br/account?billing=success"
    },
    customerData: customer,
    items: [
      {
        name: `Plano ${input.planName} ${input.billingCycle === "annual" ? "Anual" : "Mensal"}`,
        description: "Assinatura LicitaCheck",
        quantity: 1,
        value: centsToDecimal(input.amountCents)
      }
    ]
  };

  if (input.billingCycle === "monthly") {
    payload.subscription = {
      cycle: "MONTHLY",
      nextDueDate: new Date().toISOString().slice(0, 10)
    };
  }

  if (input.installments) {
    payload.installment = {
      maxInstallmentCount: input.installments
    };
  }

  return payload;
}

async function main() {
  console.log(
    JSON.stringify(
      {
        execute,
        asaasEnv: ASAAS_ENV,
        endpoint: `${ASAAS_BASE_URL}/checkouts`,
        hasApiKey: Boolean(ASAAS_API_KEY)
      },
      null,
      2
    )
  );

  for (const item of cases) {
    const payload = buildPayload(item);
    console.log(JSON.stringify({ label: item.label, payload }, null, 2));

    if (!execute) {
      continue;
    }

    if (!ASAAS_API_KEY) {
      throw new Error("ASAAS_API_KEY is required when using --execute.");
    }

    const response = await fetch(`${ASAAS_BASE_URL}/checkouts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        access_token: ASAAS_API_KEY
      },
      body: JSON.stringify(payload)
    });
    const responsePayload = await response.json().catch(() => ({}));
    console.log(
      JSON.stringify(
        {
          label: item.label,
          status: response.status,
          ok: response.ok,
          id: responsePayload.id,
          url: responsePayload.url ?? responsePayload.link ?? responsePayload.invoiceUrl,
          errors: responsePayload.errors
        },
        null,
        2
      )
    );
  }
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
