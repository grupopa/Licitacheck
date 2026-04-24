import type { SourceStatus } from "@prisma/client";

import { formatCnpj } from "@/lib/cnpj";
import { serverEnv } from "@/server/config/env";

export type SicafCrcResult = {
  source: "SICAF";
  status: SourceStatus;
  summary: string;
  referenceUrl: string;
  reportPdf: Buffer | null;
};

export const SICAF_CRC_URL =
  "https://www3.comprasnet.gov.br/sicaf-web/public/pages/consultas/consultarCRC.jsf";

const SICAF_HCAPTCHA_SITEKEY = "3a6ab5a4-9b2c-4a9e-991a-f05c799e1e00";

function parseMessages(html: string) {
  return [...html.matchAll(/summary:"((?:\\.|[^"\\])*)"/g)]
    .map((entry) =>
      entry[1]
        .replace(/\\u([0-9A-Fa-f]{4})/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))
        .replaceAll("\\n", " ")
        .replaceAll('\\"', '"')
        .trim()
    )
    .filter((message) => message.length > 0);
}

function extractValue(html: string, pattern: RegExp) {
  const match = pattern.exec(html);
  return match?.[1]?.trim() || null;
}

function hasCaptchaError(messages: string[]) {
  return messages.some((message) => /captcha.+nao foi validado/i.test(message));
}

function hasNotFound(messages: string[]) {
  return messages.some((message) =>
    /(nao encontrado|nao foi encontrado|nao localizado|inexistente)/i.test(message)
  );
}

async function solve2Captcha(sitekey: string) {
  const apiKey = serverEnv.monitoringCaptchaApiKey;
  if (!apiKey) {
    return {
      token: null,
      summary:
        "MONITORING_CAPTCHA_API_KEY nao configurada. A consulta automatica no SICAF exige 2captcha."
    };
  }

  try {
    const created = await fetch("https://2captcha.com/in.php", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"
      },
      body: new URLSearchParams({
        key: apiKey,
        method: "hcaptcha",
        sitekey,
        pageurl: SICAF_CRC_URL,
        json: "1"
      }).toString(),
      cache: "no-store"
    });
    const createdPayload = (await created.json().catch(() => null)) as
      | { status?: number; request?: string }
      | null;

    if (createdPayload?.status !== 1 || !createdPayload.request) {
      return {
        token: null,
        summary: "2captcha nao aceitou a tarefa de captcha para o SICAF."
      };
    }

    for (let i = 0; i < 24; i += 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, 5_000));
      const resultUrl = new URL("https://2captcha.com/res.php");
      resultUrl.searchParams.set("key", apiKey);
      resultUrl.searchParams.set("action", "get");
      resultUrl.searchParams.set("id", createdPayload.request);
      resultUrl.searchParams.set("json", "1");
      const result = await fetch(resultUrl.toString(), {
        method: "GET",
        cache: "no-store"
      });
      const resultPayload = (await result.json().catch(() => null)) as
        | { status?: number; request?: string }
        | null;

      if (resultPayload?.status === 0 && resultPayload.request === "CAPCHA_NOT_READY") {
        continue;
      }

      if (resultPayload?.status === 1 && resultPayload.request) {
        return {
          token: resultPayload.request,
          summary: "Captcha resolvido automaticamente via 2captcha."
        };
      }

      return {
        token: null,
        summary: "2captcha retornou erro na resolucao do captcha do SICAF."
      };
    }

    return {
      token: null,
      summary: "Timeout aguardando resposta do 2captcha para o SICAF."
    };
  } catch {
    return {
      token: null,
      summary: "Falha de rede ao consultar 2captcha."
    };
  }
}

export async function requestSicafCrc(cnpj: string): Promise<SicafCrcResult> {
  let cookie = "";
  const request = async (url: string, method: "GET" | "POST", body?: string) => {
    const response = await fetch(url, {
      method,
      headers: {
        accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,application/pdf,*/*;q=0.8",
        ...(method === "POST"
          ? { "content-type": "application/x-www-form-urlencoded" }
          : undefined),
        ...(cookie ? { cookie } : undefined)
      },
      body,
      cache: "no-store"
    });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) {
      cookie = setCookie.split(";")[0]?.trim() ?? cookie;
    }
    return response;
  };

  try {
    const first = await request(SICAF_CRC_URL, "GET");
    if (!first.ok) {
      return {
        source: "SICAF",
        status: "MANUAL_REVIEW",
        summary: "Portal SICAF indisponivel para consulta automatica no momento.",
        referenceUrl: SICAF_CRC_URL,
        reportPdf: null
      };
    }

    const firstHtml = await first.text();
    const action = extractValue(firstHtml, /<form id="f"[^>]*action="([^"]+)"/i);
    const viewState = extractValue(
      firstHtml,
      /name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/i
    );
    const sitekey =
      extractValue(firstHtml, /sitekey:\s*'([^']+)'/i) ?? SICAF_HCAPTCHA_SITEKEY;

    if (!action || !viewState) {
      return {
        source: "SICAF",
        status: "MANUAL_REVIEW",
        summary: "Falha ao interpretar o formulario do SICAF.",
        referenceUrl: SICAF_CRC_URL,
        reportPdf: null
      };
    }

    const actionUrl = new URL(action, SICAF_CRC_URL).toString();
    const captcha = await solve2Captcha(sitekey);
    if (!captcha.token) {
      return {
        source: "SICAF",
        status: "MANUAL_REVIEW",
        summary: captcha.summary,
        referenceUrl: SICAF_CRC_URL,
        reportPdf: null
      };
    }

    const cnpjMasked = formatCnpj(cnpj);
    const submitBody = new URLSearchParams({
      f: "f",
      "f:j_idt47:tipoPessoaPesquisa": "PESSOA_JURIDICA",
      "f:j_idt47:cnpjPesquisa": cnpjMasked,
      "h-captcha-response": captcha.token,
      "g-recaptcha-response": captcha.token,
      "f:j_idt47:btnCarregarDadosRelatorio": "f:j_idt47:btnCarregarDadosRelatorio",
      "javax.faces.ViewState": viewState
    }).toString();

    const submitted = await request(actionUrl, "POST", submitBody);
    const submittedHtml = await submitted.text();
    const submittedMessages = parseMessages(submittedHtml);

    if (hasCaptchaError(submittedMessages)) {
      return {
        source: "SICAF",
        status: "MANUAL_REVIEW",
        summary: "SICAF rejeitou o captcha automaticamente.",
        referenceUrl: SICAF_CRC_URL,
        reportPdf: null
      };
    }

    if (hasNotFound(submittedMessages)) {
      return {
        source: "SICAF",
        status: "NOT_FOUND",
        summary: "CNPJ nao localizado na consulta CRC do SICAF.",
        referenceUrl: SICAF_CRC_URL,
        reportPdf: null
      };
    }

    const nextViewState =
      extractValue(submittedHtml, /name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/i) ??
      viewState;
    const reportBody = new URLSearchParams({
      f: "f",
      "f:j_idt47:tipoPessoaPesquisa": "PESSOA_JURIDICA",
      "f:j_idt47:cnpjPesquisa": cnpjMasked,
      "f:j_idt140:abrirRelatorio": "f:j_idt140:abrirRelatorio",
      "javax.faces.ViewState": nextViewState
    }).toString();

    const report = await request(actionUrl, "POST", reportBody);
    const contentType = (report.headers.get("content-type") ?? "").toLowerCase();
    const disposition = (report.headers.get("content-disposition") ?? "").toLowerCase();
    if (contentType.includes("application/pdf") || disposition.includes(".pdf")) {
      const reportPdf = Buffer.from(await report.arrayBuffer());
      if (reportPdf.byteLength > 0) {
        return {
          source: "SICAF",
          status: "CLEAR",
          summary: "CRC do SICAF obtido automaticamente.",
          referenceUrl: SICAF_CRC_URL,
          reportPdf
        };
      }
    }

    return {
      source: "SICAF",
      status: "MANUAL_REVIEW",
      summary: "Consulta SICAF concluida sem arquivo CRC. Realize validacao manual e upload.",
      referenceUrl: SICAF_CRC_URL,
      reportPdf: null
    };
  } catch {
    return {
      source: "SICAF",
      status: "MANUAL_REVIEW",
      summary: "Falha tecnica na consulta automatica do SICAF.",
      referenceUrl: SICAF_CRC_URL,
      reportPdf: null
    };
  }
}
