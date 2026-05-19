/**
 * POST /api/tools/break-captcha
 *
 * Proxy para envio de Captcha da interface Monitor (C#) para o Google Gemini.
 * Exige validação de credentials do usuário no body da requisição para prevenção de abusos.
 */
import { NextResponse } from "next/server";
import { z } from "zod";

import { verifyPassword } from "@/server/auth/password";
import { normalizeEmailAddress, findUsersByInsensitiveEmail } from "@/server/auth/email-address";
import { serverEnv } from "@/server/config/env";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/logging/logger";
import { getRequestMetadata } from "@/server/auth/session";
import {
  assertLoginAttemptAllowed,
  clearLoginThrottle,
  recordFailedLoginAttempt
} from "@/server/security/auth-throttle";

const captchaLogger = logger.child({ scope: "break-captcha" });
const MAX_CAPTCHA_IMAGE_BYTES = 5 * 1024 * 1024;
const MULTIPART_IMAGE_KEYS = ["imageFile", "image", "captchaImage", "file"];
const TEXT_IMAGE_KEYS = ["imageBase64", "image", "captchaImage"];

const requestContract = {
  contentTypes: ["application/json", "multipart/form-data"],
  requiredFields: ["email", "password", "imageBase64 | imageFile"],
  optionalFields: ["instruction"],
  limits: {
    maxImageBytes: MAX_CAPTCHA_IMAGE_BYTES,
    acceptedImageMimePrefix: "image/"
  }
} as const;

const requestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  imageBase64: z.string().min(10),
  instruction: z.string().optional()
});

function validationError(message: string, details?: unknown, statusCode = 400) {
  return new AppError({
    message,
    code: "VALIDATION_ERROR",
    statusCode,
    details
  });
}

function parseRequiredTextField(formData: FormData, fieldName: string) {
  const entry = formData.get(fieldName);
  if (typeof entry !== "string") {
    throw validationError(`Campo obrigatorio ausente ou invalido: ${fieldName}.`, {
      field: fieldName,
      contract: requestContract
    });
  }

  const value = entry.trim();
  if (!value) {
    throw validationError(`Campo obrigatorio vazio: ${fieldName}.`, {
      field: fieldName,
      contract: requestContract
    });
  }

  return value;
}

function parseOptionalTextField(formData: FormData, fieldName: string) {
  const entry = formData.get(fieldName);
  if (typeof entry !== "string") {
    return undefined;
  }

  const value = entry.trim();
  return value.length > 0 ? value : undefined;
}

function extractImageBase64FromTextFields(formData: FormData) {
  for (const key of TEXT_IMAGE_KEYS) {
    const entry = formData.get(key);
    if (typeof entry === "string") {
      const value = entry.trim();
      if (value.length > 0) {
        return value;
      }
    }
  }

  return null;
}

function findImageFileInMultipart(formData: FormData) {
  for (const key of MULTIPART_IMAGE_KEYS) {
    const entry = formData.get(key);
    if (entry instanceof File && entry.size > 0) {
      return entry;
    }
  }

  return null;
}

async function extractImageBase64FromMultipart(formData: FormData) {
  const fromText = extractImageBase64FromTextFields(formData);
  if (fromText) {
    return fromText;
  }

  const imageFile = findImageFileInMultipart(formData);
  if (!imageFile) {
    throw validationError("Nenhuma imagem encontrada no payload multipart.", {
      hint: "Envie imageBase64 (texto) ou imageFile/image/captchaImage (arquivo).",
      contract: requestContract
    });
  }

  if (imageFile.size > MAX_CAPTCHA_IMAGE_BYTES) {
    throw validationError(
      "Imagem excede o limite permitido.",
      {
        maxImageBytes: MAX_CAPTCHA_IMAGE_BYTES,
        receivedBytes: imageFile.size
      },
      413
    );
  }

  if (imageFile.type && !imageFile.type.startsWith("image/")) {
    throw validationError("Arquivo enviado nao e uma imagem valida.", {
      acceptedMimePrefix: "image/",
      receivedMime: imageFile.type
    });
  }

  return Buffer.from(await imageFile.arrayBuffer()).toString("base64");
}

async function parseMultipartBody(request: Request) {
  let formData: FormData;

  try {
    formData = await request.formData();
  } catch {
    throw validationError("Falha ao ler multipart/form-data.", {
      hint: "Verifique se o boundary do multipart e os campos estao corretos.",
      contract: requestContract
    });
  }

  return requestSchema.parse({
    email: parseRequiredTextField(formData, "email"),
    password: parseRequiredTextField(formData, "password"),
    imageBase64: await extractImageBase64FromMultipart(formData),
    instruction: parseOptionalTextField(formData, "instruction")
  });
}

async function parseJsonBody(request: Request) {
  let rawBody: unknown;

  try {
    rawBody = await request.json();
  } catch {
    throw validationError("JSON invalido no body da requisicao.", {
      hint: "Envie um JSON valido com email, password e imageBase64.",
      contract: requestContract
    });
  }

  return requestSchema.parse(rawBody);
}

async function parseRequestBody(request: Request): Promise<z.infer<typeof requestSchema>> {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();

  if (contentType.includes("application/json")) {
    return parseJsonBody(request);
  }

  if (contentType.includes("multipart/form-data")) {
    return parseMultipartBody(request);
  }

  throw validationError(
    "Content-Type nao suportado para break-captcha.",
    {
      hint: "Use application/json ou multipart/form-data.",
      contract: requestContract
    },
    415
  );
}

export async function POST(request: Request) {
  try {
    const body = await parseRequestBody(request);

    // 1. Auth check with rate limiting
    const email = normalizeEmailAddress(body.email);
    const metadata = await getRequestMetadata();
    await assertLoginAttemptAllowed({ email, ipAddress: metadata.ipAddress });

    const candidates = await findUsersByInsensitiveEmail({ email, take: 2 });
    const user = candidates[0] ?? null;

    if (!user?.passwordHash) {
      await recordFailedLoginAttempt({ email, ipAddress: metadata.ipAddress });
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const isValid = await verifyPassword(body.password, user.passwordHash);
    if (!isValid || !user.emailVerifiedAt) {
      await recordFailedLoginAttempt({ email, ipAddress: metadata.ipAddress });
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    await clearLoginThrottle({ email, ipAddress: metadata.ipAddress });
    captchaLogger.info("Autorizacion de captcha bem-sucedida para o usuario", { userId: user.id });

    // 2. Montar prompt do Captcha
    const isDelegated = !body.instruction || body.instruction.trim() === "DELEGAR_LEITURA_VISUAL";
    const promptTexto = isDelegated
      ? "PASSO 1: A instrução não foi enviada via texto. Você DEVE e TEM QUER ler o texto escrito na barra azul/verde no topo do widget do captcha na propria imagem (ex: 'Clique em todos os itens que normalmente sao vistos ao ar livre'). Use essa leitura como sua instrução principal."
      : `A instrução do desafio é EXATAMENTE esta: "${body.instruction}"`;

    const prompt = `Você é um solucionador de hCaptcha. Esta é uma captura de tela do portal Gov.br.

Na imagem, há um widget de hCaptcha sobreposto.
Este widget contém:
  1. Uma barra com texto de instrução no TOPO (geralmente azul ou verde)
  2. Uma GRADE 3x3 de imagens logo abaixo
  3. Botões na parte inferior (Avançar/Verificar)

${promptTexto}

As 9 imagens da grade são numeradas assim (da esquerda para direita, de cima para baixo):
  1 | 2 | 3
  4 | 5 | 6
  7 | 8 | 9

Sua tarefa:
1. Localize a grade 3x3 na imagem
2. Identifique quais das 9 imagens correspondem ao que a instrução pede
3. Retorne SOMENTE um array JSON com os números das imagens corretas

Exemplo de resposta válida: [2, 5, 6, 8]
Não inclua explicações ou texto adicional. Apenas o array JSON exato.`;

    // 3. Chamada ao Google Gemini REST API (v1beta)
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${serverEnv.GEMINI_API_KEY}`;
    
    // Preparar JSON Base64 limpando headers se houver "data:image/png;base64,"
    const base64Data = body.imageBase64.replace(/^data:image\/\w+;base64,/, "");

    const geminiBody = {
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: "image/png", data: base64Data } }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.1,
        topK: 1,
        topP: 1,
        maxOutputTokens: 2048
      }
    };

    const response = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(geminiBody),
      signal: AbortSignal.timeout(15000)
    });

    const responseData = await response.json();

    if (!response.ok) {
      captchaLogger.error("Falha ao comunicar com o Gemini", { error: responseData });
      return NextResponse.json({ ok: false, error: "Falha na submissão de AI (Gemini).", details: responseData }, { status: 500 });
    }

    // 4. Extração simples do Array
    const textOutput = responseData?.candidates?.[0]?.content?.parts?.[0]?.text ?? "[]";
    let indexes: number[] = [];
    
    try {
      const match = textOutput.match(/\[(.*?)\]/);
      if (match) {
        // Envia os índices originais 1-9. O C# Desktop faz o `index - 1` na hora de calcular o X/Y e o Index do Iframe.
        indexes = JSON.parse(`[${match[1]}]`) as number[];
      }
    } catch {
      indexes = [];
    }

    captchaLogger.info("Captcha processado com sucesso", { indexes });
    return NextResponse.json({ ok: true, indexes });

  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/tools/break-captcha",
      fallbackMessage: "Falha ao processar a validação do captcha."
    });
  }
}
