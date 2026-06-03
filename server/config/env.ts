import { config as loadEnv } from "dotenv";
import { z } from "zod";

const projectEnv = loadEnv().parsed ?? {};

if (!process.env.DATABASE_URL && process.env.NODE_ENV !== "production") {
  loadEnv({ path: ".env.example" });
}

const allowBuildWithoutDatabaseUrl = process.env.ALLOW_BUILD_WITHOUT_DATABASE_URL === "true";
const buildDatabaseUrlPlaceholder = "postgresql://build:build@localhost:5432/build?schema=public";

if (allowBuildWithoutDatabaseUrl && !process.env.DATABASE_URL) {
  process.env.DATABASE_URL = buildDatabaseUrlPlaceholder;
}

if (allowBuildWithoutDatabaseUrl && !process.env.PRISMA_CLIENT_ENGINE_TYPE) {
  process.env.PRISMA_CLIENT_ENGINE_TYPE = "library";
}

const cloudStorageMountPath = process.env.CLOUD_STORAGE_MOUNT_PATH?.trim() || "/data";
const defaultLocalStorageDir =
  process.env.LOCAL_STORAGE_DIR ||
  (process.env.RAILWAY_VOLUME_MOUNT_PATH
    ? `${process.env.RAILWAY_VOLUME_MOUNT_PATH}/uploads`
    : `${cloudStorageMountPath}/uploads`);
const defaultOcrCacheDir =
  process.env.OCR_CACHE_DIR ||
  (process.env.RAILWAY_VOLUME_MOUNT_PATH
    ? `${process.env.RAILWAY_VOLUME_MOUNT_PATH}/ocr-cache`
    : `${cloudStorageMountPath}/ocr-cache`);
const defaultEmailFileDir =
  process.env.EMAIL_FILE_DIR ||
  (process.env.RAILWAY_VOLUME_MOUNT_PATH
    ? `${process.env.RAILWAY_VOLUME_MOUNT_PATH}/emails`
    : `${cloudStorageMountPath}/emails`);

const truthyBooleanValues = new Set(["true", "1", "yes", "y", "on"]);
const falsyBooleanValues = new Set(["false", "0", "no", "n", "off", ""]);

function parseBooleanEnv(defaultValue: boolean) {
  return z
    .preprocess((value) => {
      if (typeof value === "boolean") {
        return value;
      }

      if (typeof value === "number") {
        return value !== 0;
      }

      if (typeof value === "string") {
        const normalized = value.trim().toLowerCase();

        if (truthyBooleanValues.has(normalized)) {
          return true;
        }

        if (falsyBooleanValues.has(normalized)) {
          return false;
        }
      }

      return value;
    }, z.boolean())
    .default(defaultValue);
}

function projectPreferredEnv(key: string) {
  return Object.prototype.hasOwnProperty.call(projectEnv, key) ? projectEnv[key] : process.env[key];
}

function emptyStringAsUndefined(value: unknown) {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }

  return value;
}

const optionalUrlEnv = z.preprocess(emptyStringAsUndefined, z.string().trim().url().optional());
const optionalEmailEnv = z.preprocess(emptyStringAsUndefined, z.string().trim().email().optional());
const optionalPasswordEnv = z.preprocess(
  emptyStringAsUndefined,
  z.string().trim().min(8).optional()
);
const optionalTextEnv = z.preprocess(emptyStringAsUndefined, z.string().trim().optional());
const optionalMultilineEnv = z.preprocess(emptyStringAsUndefined, z.string().optional());

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required."),
  APP_BASE_URL: z.string().trim().url().default("http://localhost:3000"),
  APP_AUTH_BASE_URL: optionalUrlEnv,
  APP_ADMIN_BASE_URL: optionalUrlEnv,
  UPSTASH_REDIS_REST_URL: optionalUrlEnv,
  UPSTASH_REDIS_REST_TOKEN: z.string().trim().optional(),
  REDIS_URL: optionalUrlEnv,
  CLOUD_STORAGE_MOUNT_PATH: z.string().trim().optional(),
  RAILWAY_VOLUME_MOUNT_PATH: z.string().trim().optional(),
  LOCAL_STORAGE_DIR: z
    .string()
    .trim()
    .min(1)
    .default(defaultLocalStorageDir)
    .refine(
      (value) => !value.includes(".."),
      "LOCAL_STORAGE_DIR must not include parent directory traversal."
    ),
  STORAGE_DRIVER: z.enum(["local"]).default("local"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  MAX_UPLOAD_FILE_SIZE_BYTES: z.coerce.number().int().positive().default(25 * 1024 * 1024),
  MAX_UPLOAD_FILES_PER_REQUEST: z.coerce.number().int().min(1).max(10).default(5),
  ALLOWED_UPLOAD_EXTENSIONS: z
    .string()
    .default(".pdf,.txt,.docx")
    .transform((value) =>
      value
        .split(",")
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean)
    ),
  ALLOWED_UPLOAD_MIME_TYPES: z
    .string()
    .default(
      "application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    .transform((value) =>
      value
        .split(",")
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean)
    ),
  REAL_PNCP_PROVIDER_ENABLED: parseBooleanEnv(true),
  REAL_TCU_PROVIDER_ENABLED: parseBooleanEnv(true),
  REAL_TRANSPARENCIA_PROVIDER_ENABLED: parseBooleanEnv(false),
  TRANSPARENCIA_API_TOKEN: z.string().trim().optional(),

  OPPORTUNITY_ASSESSMENT_V2_ENABLED: parseBooleanEnv(false),
  OPPORTUNITY_ASSESSMENT_V2_SHADOW: parseBooleanEnv(false),

  ENABLE_COMPRASGOV_CONNECTOR: parseBooleanEnv(true),
  ENABLE_QUERIDO_DIARIO_CONNECTOR: parseBooleanEnv(false),
  QUERIDO_DIARIO_API_URL: z.string().url().default("https://api.queridodiario.ok.org.br"),
  ENABLE_PRODEMGE_CONNECTOR: parseBooleanEnv(false),
  ENABLE_TCE_MG_CONNECTOR: parseBooleanEnv(false),

  PROCUREMENT_HTTP_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
  AUTH_SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(180).default(30),
  AUTH_COOKIE_DOMAIN: z.string().trim().optional(),
  AUTH_SECRET: optionalTextEnv,
  NEXTAUTH_SECRET: optionalTextEnv,
  NEXTAUTH_URL: optionalUrlEnv,
  GOOGLE_CLIENT_ID: optionalTextEnv,
  GOOGLE_CLIENT_SECRET: optionalTextEnv,
  MICROSOFT_CLIENT_ID: optionalTextEnv,
  MICROSOFT_CLIENT_SECRET: optionalTextEnv,
  MICROSOFT_TENANT_ID: optionalTextEnv.default("common"),
  APPLE_CLIENT_ID: optionalTextEnv,
  APPLE_CLIENT_SECRET: optionalTextEnv,
  APPLE_TEAM_ID: optionalTextEnv,
  APPLE_KEY_ID: optionalTextEnv,
  APPLE_PRIVATE_KEY: optionalMultilineEnv,
  AUTH_NEW_SESSION_ALERT_EMAIL_ENABLED: parseBooleanEnv(true),
  AUTH_NEW_SESSION_ALERT_LOOKBACK_DAYS: z.coerce.number().int().min(1).max(365).default(90),
  EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  EMAIL_DELIVERY_MODE: z.enum(["file", "smtp", "brevo_api"]).default("file"),
  EMAIL_FROM: z.string().trim().optional(),
  BREVO_API_KEY: z.string().trim().optional(),
  EMAIL_FILE_DIR: z
    .string()
    .trim()
    .min(1)
    .default(defaultEmailFileDir)
    .refine(
      (value) => !value.includes(".."),
      "EMAIL_FILE_DIR must not include parent directory traversal."
    ),
  SMTP_HOST: z.string().trim().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: parseBooleanEnv(false),
  SMTP_USER: z.string().trim().optional(),
  SMTP_PASSWORD: z.string().trim().optional(),
  BILLING_PROVIDER: z.enum(["asaas", "stripe"]).default("asaas"),
  ASAAS_ENV: z
    .enum(["sandbox", "production"])
    .default("sandbox")
    .refine(
      (value) => {
        // Skip validation during Next.js build — env vars are not available at build time.
        if (allowBuildWithoutDatabaseUrl) return true;
        if (process.env.NODE_ENV === "production" && value === "sandbox") {
          return false;
        }
        return true;
      },
      {
        message:
          "ASAAS_ENV must be 'production' when NODE_ENV is 'production'. Set ASAAS_ENV=production in your environment."
      }
    ),
  ASAAS_API_KEY: z.string().trim().optional(),
  ASAAS_WEBHOOK_TOKEN: z.string().trim().optional(),
  ASAAS_WALLET_ID: z.string().trim().optional(),
  ASAAS_SUCCESS_URL: optionalUrlEnv,
  ASAAS_CANCEL_URL: optionalUrlEnv,
  STRIPE_CHECKOUT_ENABLED: parseBooleanEnv(false),
  STRIPE_SECRET_KEY: z.string().trim().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().trim().optional(),
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: z.string().trim().optional(),
  AI_ANALYSIS_ENABLED: parseBooleanEnv(false),
  AI_PROVIDER: z.enum(["openai", "deepseek", "groq", "gemini", "ollama"]).default("deepseek"),
  OLLAMA_BASE_URL: z.string().trim().min(1).default("http://127.0.0.1:11434/api"),
  OLLAMA_MODEL: z.string().trim().min(1).default("qwen3:8b"),
  OLLAMA_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(45000),
  OLLAMA_KEEP_ALIVE: z.string().trim().min(1).default("10m"),
  GEMINI_BASE_URL: z
    .string()
    .trim()
    .min(1)
    .default("https://generativelanguage.googleapis.com/v1beta"),
  GEMINI_API_KEY: z.string().trim().optional(),
  GEMINI_MODEL: z.string().trim().min(1).default("gemini-2.5-flash"),
  GEMINI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(15000),
  GEMINI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(64).max(2048).default(256),
  GROQ_BASE_URL: z.string().trim().min(1).default("https://api.groq.com/openai/v1"),
  GROQ_API_KEY: z.string().trim().optional(),
  GROQ_MODEL: z.string().trim().min(1).default("llama-3.3-70b-versatile"),
  GROQ_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(20000),
  DEEPSEEK_BASE_URL: z.string().trim().min(1).default("https://api.deepseek.com/v1"),
  DEEPSEEK_API_KEY: z.string().trim().optional(),
  DEEPSEEK_MODEL: z.string().trim().min(1).default("deepseek-chat"),
  DEEPSEEK_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),
  OPENAI_BASE_URL: z.string().trim().min(1).default("https://api.openai.com/v1"),
  OPENAI_API_KEY: z.string().trim().optional(),
  OPENAI_MODEL: z.string().trim().min(1).default("gpt-4o-mini"),
  OPENAI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),
  OPENAI_DOCUMENT_READER_ENABLED: parseBooleanEnv(true),
  OPENAI_DOCUMENT_READER_MAX_PAGES: z.coerce.number().int().min(1).max(40).default(12),
  OPENAI_DOCUMENT_READER_RENDER_SCALE: z.coerce.number().min(1).max(3).default(1.4),
  OPENAI_DOCUMENT_READER_MAX_FILE_SIZE_BYTES: z.coerce.number().int().min(1024 * 256).max(1024 * 1024 * 64).default(20 * 1024 * 1024),
  OPENAI_DOCUMENT_READER_MIN_CHARACTERS: z.coerce.number().int().min(0).max(2000).default(220),
  // AI Lab — serviço externo de análise de edital e recurso
  AI_LAB_BASE_URL: z.string().trim().url().default("https://licitacoes-ai-lab-production.up.railway.app"),
  AI_LAB_API_KEY: z.string().trim().optional(),
  AI_LAB_ADMIN_KEY: z.string().trim().optional(),
  AI_LAB_ENABLED: parseBooleanEnv(false),
  AI_LAB_CHAT_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120000).default(30000),
  CHAT_AI_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(1),
  CHAT_AI_RETRY_BACKOFF_MS: z.coerce.number().int().min(150).max(5000).default(600),
  AI_ORCHESTRATION_CACHE_MAX_ENTRIES: z.coerce.number().int().min(10).max(5000).default(400),
  REPORT_AI_CACHE_TTL_SECONDS: z.coerce.number().int().min(10).max(86400).default(900),
  CHAT_AI_RESPONSE_CACHE_TTL_SECONDS: z.coerce.number().int().min(5).max(86400).default(180),
  ASSISTANT_AI_RESPONSE_CACHE_TTL_SECONDS: z.coerce.number().int().min(5).max(86400).default(300),
  DOCUMENT_VALIDITY_ALERT_WINDOW_DAYS: z.coerce.number().int().min(1).max(120).default(30),
  DOCUMENT_VALIDITY_ALERT_MAX_USERS: z.coerce.number().int().min(1).max(5000).default(300),
  DOCUMENT_VALIDITY_ALERT_EMAIL_ENABLED: parseBooleanEnv(true),
  DOCUMENT_VALIDITY_ALERT_WHATSAPP_ENABLED: parseBooleanEnv(false),
  CHAT_CONTEXT_MAX_CHUNKS: z.coerce.number().int().min(2).max(16).default(8),
  CHAT_CONTEXT_CHUNK_MAX_CHARS: z.coerce.number().int().min(500).max(4000).default(1600),
  LGPD_TERMS_VERSION: z.string().trim().min(1).default("2026-03-27"),
  LGPD_PRIVACY_POLICY_VERSION: z.string().trim().min(1).default("2026-03-27"),
  LGPD_MARKETING_CONSENT_VERSION: z.string().trim().min(1).default("2026-03-27"),
  LGPD_RADAR_PERSONALIZATION_VERSION: z.string().trim().min(1).default("2026-03-27"),
  LGPD_DSR_SLA_DAYS: z.coerce.number().int().min(1).max(60).default(15),
  LGPD_DSR_RETENTION_DAYS: z.coerce.number().int().min(30).max(3650).default(730),
  LGPD_CLEANUP_ENABLED: parseBooleanEnv(true),
  RADAR_AI_QUERY_PARSER_ENABLED: parseBooleanEnv(true),
  RADAR_AI_RERANK_ENABLED: parseBooleanEnv(true),
  RADAR_AI_RERANK_MAX_ITEMS: z.coerce.number().int().min(2).max(80).default(24),
  RADAR_AI_TIMEOUT_MS: z.coerce.number().int().min(1500).max(45000).default(6500),
  CRON_SECRET: z.string().trim().optional(),
  ADMIN_BOOTSTRAP_EMAIL: optionalEmailEnv,
  ADMIN_BOOTSTRAP_PASSWORD: optionalPasswordEnv,
  ADMIN_BOOTSTRAP_NAME: z.string().trim().optional(),
  AUTH_AUTO_VERIFY_ON_EMAIL_FAILURE: parseBooleanEnv(false),
  MONITORING_V2_ENABLED: parseBooleanEnv(true),
  MONITORING_SECRET_KEY: z.string().trim().optional(),
  MONITORING_WEBHOOK_SECRET: z.string().trim().optional(),
  MONITORING_COMPRASGOV_CLOUD_ENABLED: parseBooleanEnv(false),
  MONITORING_COMPRASGOV_CLOUD_REST_BASE_URL: z
    .string()
    .trim()
    .url()
    .default("https://production-sfo.browserless.io"),
  MONITORING_COMPRASGOV_CLOUD_TOKEN: z.string().trim().optional(),
  MONITORING_COMPRASGOV_PROXY_LIST: z.string().trim().optional(),
  MONITORING_CAPTCHA_API_KEY: z.string().trim().optional(),
  MONITORING_COMPRASGOV_CLOUD_SESSION_TTL_MS: z
    .coerce
    .number()
    .int()
    .min(60_000)
    .max(60 * 60 * 1000)
    .default(10 * 60 * 1000),
  MONITORING_ORCHESTRATOR_MAX_EVENTS: z.coerce.number().int().min(1).max(1000).default(200),
  MONITORING_API_POLL_INTERVAL_MS: z.coerce.number().int().min(1000).max(60000).default(5000),
  MONITORING_ALERT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  MONITOR_R2_PUBLIC_BASE_URL: z
    .string()
    .trim()
    .url()
    .default("https://pub-af28644b33d9451192297bf1a89b2a6c.r2.dev"),
  MONITOR_R2_MANIFEST_PATH: z
    .string()
    .trim()
    .min(1)
    .default("/monitor/beta/versions-manifest.json"),
  MONITOR_R2_FETCH_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(5000),
  MONITOR_R2_CACHE_TTL_MS: z.coerce.number().int().min(10000).max(3600000).default(5 * 60 * 1000),
  MONITORING_EMAIL_FETCH_MAX: z.coerce.number().int().min(1).max(200).default(50),
  MONITORING_EVENT_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  MONITORING_WHATSAPP_ENABLED: parseBooleanEnv(false),
  MONITORING_WHATSAPP_PROVIDER: z.enum(["webhook", "twilio", "evolution"]).default("webhook"),
  MONITORING_WHATSAPP_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
  MONITORING_WHATSAPP_RECIPIENTS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(/[,;\n]+/g)
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 20)
    ),
  MONITORING_WHATSAPP_WEBHOOK_URL: z.string().trim().optional(),
  MONITORING_WHATSAPP_WEBHOOK_TOKEN: z.string().trim().optional(),
  MONITORING_WHATSAPP_TWILIO_ACCOUNT_SID: z.string().trim().optional(),
  MONITORING_WHATSAPP_TWILIO_AUTH_TOKEN: z.string().trim().optional(),
  MONITORING_WHATSAPP_TWILIO_FROM: z.string().trim().optional(),
  MONITORING_WHATSAPP_TWILIO_STATUS_CALLBACK_URL: optionalUrlEnv,
  MONITORING_WHATSAPP_EVOLUTION_BASE_URL: optionalUrlEnv,
  MONITORING_WHATSAPP_EVOLUTION_APIKEY: z.string().trim().optional(),
  MONITORING_WHATSAPP_EVOLUTION_INSTANCE: z.string().trim().optional(),
  OCR_ENABLED: parseBooleanEnv(true),
  OCR_LANGUAGES: z.string().trim().min(1).default("por"),
  OCR_LANG_PATH: z.string().trim().optional(),
  OCR_CACHE_DIR: z
    .string()
    .trim()
    .min(1)
    .default(defaultOcrCacheDir)
    .refine(
      (value) => !value.includes(".."),
      "OCR_CACHE_DIR must not include parent directory traversal."
    ),
  OCR_MAX_PAGES_PER_DOCUMENT: z.coerce.number().int().min(0).max(200).default(0),
  OCR_RENDER_SCALE: z.coerce.number().min(1).max(4).default(1.2),
  OCR_TRIGGER_MIN_CHARACTERS: z.coerce.number().int().min(0).max(1000).default(40)
});

const parsed = serverEnvSchema.safeParse({
  NODE_ENV: process.env.NODE_ENV,
  DATABASE_URL:
    process.env.DATABASE_URL ||
    (allowBuildWithoutDatabaseUrl ? buildDatabaseUrlPlaceholder : undefined),
  APP_BASE_URL: process.env.APP_BASE_URL,
  APP_AUTH_BASE_URL: process.env.APP_AUTH_BASE_URL,
  APP_ADMIN_BASE_URL: process.env.APP_ADMIN_BASE_URL,
  UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
  UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
  REDIS_URL: process.env.REDIS_URL,
  CLOUD_STORAGE_MOUNT_PATH: process.env.CLOUD_STORAGE_MOUNT_PATH,
  RAILWAY_VOLUME_MOUNT_PATH: process.env.RAILWAY_VOLUME_MOUNT_PATH,
  LOCAL_STORAGE_DIR: process.env.LOCAL_STORAGE_DIR,
  STORAGE_DRIVER: process.env.STORAGE_DRIVER,
  LOG_LEVEL: process.env.LOG_LEVEL,
  MAX_UPLOAD_FILE_SIZE_BYTES: process.env.MAX_UPLOAD_FILE_SIZE_BYTES,
  MAX_UPLOAD_FILES_PER_REQUEST: process.env.MAX_UPLOAD_FILES_PER_REQUEST,
  ALLOWED_UPLOAD_EXTENSIONS: process.env.ALLOWED_UPLOAD_EXTENSIONS,
  ALLOWED_UPLOAD_MIME_TYPES: process.env.ALLOWED_UPLOAD_MIME_TYPES,
  REAL_PNCP_PROVIDER_ENABLED: process.env.REAL_PNCP_PROVIDER_ENABLED,
  REAL_TCU_PROVIDER_ENABLED: process.env.REAL_TCU_PROVIDER_ENABLED,
  REAL_TRANSPARENCIA_PROVIDER_ENABLED: process.env.REAL_TRANSPARENCIA_PROVIDER_ENABLED,
  TRANSPARENCIA_API_TOKEN: process.env.TRANSPARENCIA_API_TOKEN,
  ENABLE_COMPRASGOV_CONNECTOR: process.env.ENABLE_COMPRASGOV_CONNECTOR,
  ENABLE_QUERIDO_DIARIO_CONNECTOR: process.env.ENABLE_QUERIDO_DIARIO_CONNECTOR,
  QUERIDO_DIARIO_API_URL: process.env.QUERIDO_DIARIO_API_URL,
  ENABLE_PRODEMGE_CONNECTOR: process.env.ENABLE_PRODEMGE_CONNECTOR,
  ENABLE_TCE_MG_CONNECTOR: process.env.ENABLE_TCE_MG_CONNECTOR,
  PROCUREMENT_HTTP_TIMEOUT_MS: process.env.PROCUREMENT_HTTP_TIMEOUT_MS,
  AUTH_SESSION_TTL_DAYS: process.env.AUTH_SESSION_TTL_DAYS,
  AUTH_COOKIE_DOMAIN: process.env.AUTH_COOKIE_DOMAIN,
  AUTH_SECRET: process.env.AUTH_SECRET,
  NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
  NEXTAUTH_URL: process.env.NEXTAUTH_URL,
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
  MICROSOFT_CLIENT_ID: process.env.MICROSOFT_CLIENT_ID,
  MICROSOFT_CLIENT_SECRET: process.env.MICROSOFT_CLIENT_SECRET,
  MICROSOFT_TENANT_ID: process.env.MICROSOFT_TENANT_ID,
  APPLE_CLIENT_ID: process.env.APPLE_CLIENT_ID,
  APPLE_CLIENT_SECRET: process.env.APPLE_CLIENT_SECRET,
  APPLE_TEAM_ID: process.env.APPLE_TEAM_ID,
  APPLE_KEY_ID: process.env.APPLE_KEY_ID,
  APPLE_PRIVATE_KEY: process.env.APPLE_PRIVATE_KEY,
  AUTH_NEW_SESSION_ALERT_EMAIL_ENABLED: process.env.AUTH_NEW_SESSION_ALERT_EMAIL_ENABLED,
  AUTH_NEW_SESSION_ALERT_LOOKBACK_DAYS: process.env.AUTH_NEW_SESSION_ALERT_LOOKBACK_DAYS,
  EMAIL_VERIFICATION_TTL_HOURS: process.env.EMAIL_VERIFICATION_TTL_HOURS,
  EMAIL_DELIVERY_MODE: process.env.EMAIL_DELIVERY_MODE,
  EMAIL_FROM: process.env.EMAIL_FROM,
  BREVO_API_KEY: process.env.BREVO_API_KEY,
  EMAIL_FILE_DIR: process.env.EMAIL_FILE_DIR,
  SMTP_HOST: process.env.SMTP_HOST,
  SMTP_PORT: process.env.SMTP_PORT,
  SMTP_SECURE: process.env.SMTP_SECURE,
  SMTP_USER: process.env.SMTP_USER,
  SMTP_PASSWORD: process.env.SMTP_PASSWORD,
  BILLING_PROVIDER: process.env.BILLING_PROVIDER,
  ASAAS_ENV: process.env.ASAAS_ENV,
  ASAAS_API_KEY: process.env.ASAAS_API_KEY,
  ASAAS_WEBHOOK_TOKEN: process.env.ASAAS_WEBHOOK_TOKEN,
  ASAAS_WALLET_ID: process.env.ASAAS_WALLET_ID,
  ASAAS_SUCCESS_URL: process.env.ASAAS_SUCCESS_URL,
  ASAAS_CANCEL_URL: process.env.ASAAS_CANCEL_URL,
  STRIPE_CHECKOUT_ENABLED: process.env.STRIPE_CHECKOUT_ENABLED,
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
  STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
  AI_ANALYSIS_ENABLED: projectPreferredEnv("AI_ANALYSIS_ENABLED"),
  AI_PROVIDER: projectPreferredEnv("AI_PROVIDER"),
  OLLAMA_BASE_URL: projectPreferredEnv("OLLAMA_BASE_URL"),
  OLLAMA_MODEL: projectPreferredEnv("OLLAMA_MODEL"),
  OLLAMA_TIMEOUT_MS: projectPreferredEnv("OLLAMA_TIMEOUT_MS"),
  OLLAMA_KEEP_ALIVE: projectPreferredEnv("OLLAMA_KEEP_ALIVE"),
  GEMINI_BASE_URL: projectPreferredEnv("GEMINI_BASE_URL"),
  GEMINI_API_KEY: projectPreferredEnv("GEMINI_API_KEY"),
  GEMINI_MODEL: projectPreferredEnv("GEMINI_MODEL"),
  GEMINI_TIMEOUT_MS: projectPreferredEnv("GEMINI_TIMEOUT_MS"),
  GEMINI_MAX_OUTPUT_TOKENS: projectPreferredEnv("GEMINI_MAX_OUTPUT_TOKENS"),
  GROQ_BASE_URL: projectPreferredEnv("GROQ_BASE_URL"),
  GROQ_API_KEY: projectPreferredEnv("GROQ_API_KEY"),
  GROQ_MODEL: projectPreferredEnv("GROQ_MODEL"),
  GROQ_TIMEOUT_MS: projectPreferredEnv("GROQ_TIMEOUT_MS"),
  DEEPSEEK_BASE_URL: projectPreferredEnv("DEEPSEEK_BASE_URL"),
  DEEPSEEK_API_KEY: projectPreferredEnv("DEEPSEEK_API_KEY"),
  DEEPSEEK_MODEL: projectPreferredEnv("DEEPSEEK_MODEL"),
  DEEPSEEK_TIMEOUT_MS: projectPreferredEnv("DEEPSEEK_TIMEOUT_MS"),
  OPENAI_BASE_URL: projectPreferredEnv("OPENAI_BASE_URL"),
  OPENAI_API_KEY: projectPreferredEnv("OPENAI_API_KEY"),
  OPENAI_MODEL: projectPreferredEnv("OPENAI_MODEL"),
  OPENAI_TIMEOUT_MS: projectPreferredEnv("OPENAI_TIMEOUT_MS"),
  OPENAI_DOCUMENT_READER_ENABLED: projectPreferredEnv("OPENAI_DOCUMENT_READER_ENABLED"),
  OPENAI_DOCUMENT_READER_MAX_PAGES: projectPreferredEnv("OPENAI_DOCUMENT_READER_MAX_PAGES"),
  OPENAI_DOCUMENT_READER_RENDER_SCALE: projectPreferredEnv("OPENAI_DOCUMENT_READER_RENDER_SCALE"),
  OPENAI_DOCUMENT_READER_MAX_FILE_SIZE_BYTES: projectPreferredEnv("OPENAI_DOCUMENT_READER_MAX_FILE_SIZE_BYTES"),
  OPENAI_DOCUMENT_READER_MIN_CHARACTERS: projectPreferredEnv("OPENAI_DOCUMENT_READER_MIN_CHARACTERS"),
  AI_LAB_BASE_URL: projectPreferredEnv("AI_LAB_BASE_URL"),
  AI_LAB_API_KEY: projectPreferredEnv("AI_LAB_API_KEY"),
  AI_LAB_ADMIN_KEY: projectPreferredEnv("AI_LAB_ADMIN_KEY"),
  AI_LAB_ENABLED: projectPreferredEnv("AI_LAB_ENABLED"),
  AI_LAB_CHAT_TIMEOUT_MS: projectPreferredEnv("AI_LAB_CHAT_TIMEOUT_MS"),
  CHAT_AI_MAX_RETRIES: projectPreferredEnv("CHAT_AI_MAX_RETRIES"),
  CHAT_AI_RETRY_BACKOFF_MS: projectPreferredEnv("CHAT_AI_RETRY_BACKOFF_MS"),
  AI_ORCHESTRATION_CACHE_MAX_ENTRIES: projectPreferredEnv("AI_ORCHESTRATION_CACHE_MAX_ENTRIES"),
  REPORT_AI_CACHE_TTL_SECONDS: projectPreferredEnv("REPORT_AI_CACHE_TTL_SECONDS"),
  CHAT_AI_RESPONSE_CACHE_TTL_SECONDS: projectPreferredEnv("CHAT_AI_RESPONSE_CACHE_TTL_SECONDS"),
  ASSISTANT_AI_RESPONSE_CACHE_TTL_SECONDS: projectPreferredEnv("ASSISTANT_AI_RESPONSE_CACHE_TTL_SECONDS"),
  DOCUMENT_VALIDITY_ALERT_WINDOW_DAYS: process.env.DOCUMENT_VALIDITY_ALERT_WINDOW_DAYS,
  DOCUMENT_VALIDITY_ALERT_MAX_USERS: process.env.DOCUMENT_VALIDITY_ALERT_MAX_USERS,
  DOCUMENT_VALIDITY_ALERT_EMAIL_ENABLED: process.env.DOCUMENT_VALIDITY_ALERT_EMAIL_ENABLED,
  DOCUMENT_VALIDITY_ALERT_WHATSAPP_ENABLED: process.env.DOCUMENT_VALIDITY_ALERT_WHATSAPP_ENABLED,
  CHAT_CONTEXT_MAX_CHUNKS: process.env.CHAT_CONTEXT_MAX_CHUNKS,
  CHAT_CONTEXT_CHUNK_MAX_CHARS: process.env.CHAT_CONTEXT_CHUNK_MAX_CHARS,
  LGPD_TERMS_VERSION: process.env.LGPD_TERMS_VERSION,
  LGPD_PRIVACY_POLICY_VERSION: process.env.LGPD_PRIVACY_POLICY_VERSION,
  LGPD_MARKETING_CONSENT_VERSION: process.env.LGPD_MARKETING_CONSENT_VERSION,
  LGPD_RADAR_PERSONALIZATION_VERSION: process.env.LGPD_RADAR_PERSONALIZATION_VERSION,
  LGPD_DSR_SLA_DAYS: process.env.LGPD_DSR_SLA_DAYS,
  LGPD_DSR_RETENTION_DAYS: process.env.LGPD_DSR_RETENTION_DAYS,
  LGPD_CLEANUP_ENABLED: process.env.LGPD_CLEANUP_ENABLED,
  RADAR_AI_QUERY_PARSER_ENABLED: process.env.RADAR_AI_QUERY_PARSER_ENABLED,
  RADAR_AI_RERANK_ENABLED: process.env.RADAR_AI_RERANK_ENABLED,
  RADAR_AI_RERANK_MAX_ITEMS: process.env.RADAR_AI_RERANK_MAX_ITEMS,
  RADAR_AI_TIMEOUT_MS: process.env.RADAR_AI_TIMEOUT_MS,
  CRON_SECRET: process.env.CRON_SECRET,
  ADMIN_BOOTSTRAP_EMAIL: process.env.ADMIN_BOOTSTRAP_EMAIL,
  ADMIN_BOOTSTRAP_PASSWORD: process.env.ADMIN_BOOTSTRAP_PASSWORD,
  ADMIN_BOOTSTRAP_NAME: process.env.ADMIN_BOOTSTRAP_NAME,
  AUTH_AUTO_VERIFY_ON_EMAIL_FAILURE: process.env.AUTH_AUTO_VERIFY_ON_EMAIL_FAILURE,
  MONITORING_V2_ENABLED: process.env.MONITORING_V2_ENABLED,
  MONITORING_SECRET_KEY: process.env.MONITORING_SECRET_KEY,
  MONITORING_WEBHOOK_SECRET: process.env.MONITORING_WEBHOOK_SECRET,
  MONITORING_COMPRASGOV_CLOUD_ENABLED: process.env.MONITORING_COMPRASGOV_CLOUD_ENABLED,
  MONITORING_COMPRASGOV_CLOUD_REST_BASE_URL:
    process.env.MONITORING_COMPRASGOV_CLOUD_REST_BASE_URL,
  MONITORING_COMPRASGOV_CLOUD_TOKEN: process.env.MONITORING_COMPRASGOV_CLOUD_TOKEN,
  MONITORING_COMPRASGOV_PROXY_LIST: process.env.MONITORING_COMPRASGOV_PROXY_LIST,
  MONITORING_CAPTCHA_API_KEY: process.env.MONITORING_CAPTCHA_API_KEY,
  MONITORING_COMPRASGOV_CLOUD_SESSION_TTL_MS:
    process.env.MONITORING_COMPRASGOV_CLOUD_SESSION_TTL_MS,
  MONITORING_ORCHESTRATOR_MAX_EVENTS: process.env.MONITORING_ORCHESTRATOR_MAX_EVENTS,
  MONITORING_API_POLL_INTERVAL_MS: process.env.MONITORING_API_POLL_INTERVAL_MS,
  MONITORING_ALERT_TIMEOUT_MS: process.env.MONITORING_ALERT_TIMEOUT_MS,
  MONITORING_EMAIL_FETCH_MAX: process.env.MONITORING_EMAIL_FETCH_MAX,
  MONITORING_EVENT_RETENTION_DAYS: process.env.MONITORING_EVENT_RETENTION_DAYS,
  MONITORING_WHATSAPP_ENABLED: process.env.MONITORING_WHATSAPP_ENABLED,
  MONITORING_WHATSAPP_PROVIDER: process.env.MONITORING_WHATSAPP_PROVIDER,
  MONITORING_WHATSAPP_TIMEOUT_MS: process.env.MONITORING_WHATSAPP_TIMEOUT_MS,
  MONITORING_WHATSAPP_RECIPIENTS: process.env.MONITORING_WHATSAPP_RECIPIENTS,
  MONITORING_WHATSAPP_WEBHOOK_URL: process.env.MONITORING_WHATSAPP_WEBHOOK_URL,
  MONITORING_WHATSAPP_WEBHOOK_TOKEN: process.env.MONITORING_WHATSAPP_WEBHOOK_TOKEN,
  MONITORING_WHATSAPP_TWILIO_ACCOUNT_SID: process.env.MONITORING_WHATSAPP_TWILIO_ACCOUNT_SID,
  MONITORING_WHATSAPP_TWILIO_AUTH_TOKEN: process.env.MONITORING_WHATSAPP_TWILIO_AUTH_TOKEN,
  MONITORING_WHATSAPP_TWILIO_FROM: process.env.MONITORING_WHATSAPP_TWILIO_FROM,
  MONITORING_WHATSAPP_TWILIO_STATUS_CALLBACK_URL:
    process.env.MONITORING_WHATSAPP_TWILIO_STATUS_CALLBACK_URL,
  MONITORING_WHATSAPP_EVOLUTION_BASE_URL: process.env.MONITORING_WHATSAPP_EVOLUTION_BASE_URL,
  MONITORING_WHATSAPP_EVOLUTION_APIKEY: process.env.MONITORING_WHATSAPP_EVOLUTION_APIKEY,
  MONITORING_WHATSAPP_EVOLUTION_INSTANCE: process.env.MONITORING_WHATSAPP_EVOLUTION_INSTANCE,
  OCR_ENABLED: process.env.OCR_ENABLED,
  OCR_LANGUAGES: process.env.OCR_LANGUAGES,
  OCR_LANG_PATH: process.env.OCR_LANG_PATH,
  OCR_CACHE_DIR: process.env.OCR_CACHE_DIR,
  OCR_MAX_PAGES_PER_DOCUMENT: process.env.OCR_MAX_PAGES_PER_DOCUMENT,
  OCR_RENDER_SCALE: process.env.OCR_RENDER_SCALE,
  OCR_TRIGGER_MIN_CHARACTERS: process.env.OCR_TRIGGER_MIN_CHARACTERS
});

if (!parsed.success) {
  throw new Error(
    `Invalid server environment configuration: ${parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ")}`
  );
}

type ParsedServerEnv = z.infer<typeof serverEnvSchema>;

const runtimeGuardIssues = collectRuntimeGuardIssues(parsed.data);

if (!allowBuildWithoutDatabaseUrl && runtimeGuardIssues.length > 0) {
  console.warn(
    `[env] Runtime integration guard warnings (feature may be degraded but app will boot): ${runtimeGuardIssues.join(
      "; "
    )}`
  );
}

export const serverEnv = {
  ...parsed.data,
  appAuthBaseUrl: parsed.data.APP_AUTH_BASE_URL || parsed.data.APP_BASE_URL,
  appAdminBaseUrlConfigured: Boolean(parsed.data.APP_ADMIN_BASE_URL?.trim()),
  appAdminBaseUrl:
    parsed.data.APP_ADMIN_BASE_URL ||
    parsed.data.APP_AUTH_BASE_URL ||
    parsed.data.APP_BASE_URL,
  upstashRedisRestUrl: parsed.data.UPSTASH_REDIS_REST_URL || undefined,
  upstashRedisRestToken: parsed.data.UPSTASH_REDIS_REST_TOKEN || undefined,
  redisUrl: parsed.data.REDIS_URL || undefined,
  authCookieDomain: parsed.data.AUTH_COOKIE_DOMAIN || undefined,
  localStorageRoot: parsed.data.LOCAL_STORAGE_DIR.replace(/^[.][/\\]?/, ""),
  emailFileRoot: parsed.data.EMAIL_FILE_DIR.replace(/^[.][/\\]?/, ""),
  ocrCacheRoot: parsed.data.OCR_CACHE_DIR.replace(/^[.][/\\]?/, ""),
  transparenciaApiToken: parsed.data.TRANSPARENCIA_API_TOKEN || undefined,
  emailFrom: parsed.data.EMAIL_FROM || undefined,
  brevoApiKey: parsed.data.BREVO_API_KEY || undefined,
  smtpHost: parsed.data.SMTP_HOST || undefined,
  smtpUser: parsed.data.SMTP_USER || undefined,
  smtpPassword: parsed.data.SMTP_PASSWORD || undefined,
  billingProvider: parsed.data.BILLING_PROVIDER,
  asaasApiKey: parsed.data.ASAAS_API_KEY || undefined,
  asaasWebhookToken: parsed.data.ASAAS_WEBHOOK_TOKEN || undefined,
  asaasWalletId: parsed.data.ASAAS_WALLET_ID || undefined,
  asaasBaseUrl:
    parsed.data.ASAAS_ENV === "production"
      ? "https://api.asaas.com/v3"
      : "https://api-sandbox.asaas.com/v3",
  asaasSuccessUrl: parsed.data.ASAAS_SUCCESS_URL || undefined,
  asaasCancelUrl: parsed.data.ASAAS_CANCEL_URL || undefined,
  stripeSecretKey: parsed.data.STRIPE_SECRET_KEY || undefined,
  stripeWebhookSecret: parsed.data.STRIPE_WEBHOOK_SECRET || undefined,
  stripePublishableKey: parsed.data.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || undefined,
  geminiApiKey: parsed.data.GEMINI_API_KEY || undefined,
  groqApiKey: parsed.data.GROQ_API_KEY || undefined,
  deepseekApiKey: parsed.data.DEEPSEEK_API_KEY || undefined,
  openaiApiKey: parsed.data.OPENAI_API_KEY || undefined,
  cronSecret: parsed.data.CRON_SECRET || undefined,
  monitoringSecretKey: parsed.data.MONITORING_SECRET_KEY || undefined,
  monitoringWebhookSecret: parsed.data.MONITORING_WEBHOOK_SECRET || undefined,
  monitoringComprasGovCloudEnabled: parsed.data.MONITORING_COMPRASGOV_CLOUD_ENABLED,
  monitoringComprasGovCloudRestBaseUrl:
    parsed.data.MONITORING_COMPRASGOV_CLOUD_REST_BASE_URL,
  monitoringComprasGovCloudToken:
    parsed.data.MONITORING_COMPRASGOV_CLOUD_TOKEN || undefined,
  monitoringComprasGovProxyList:
    parsed.data.MONITORING_COMPRASGOV_PROXY_LIST || undefined,
  monitoringCaptchaApiKey: parsed.data.MONITORING_CAPTCHA_API_KEY || undefined,
  monitoringComprasGovCloudSessionTtlMs:
    parsed.data.MONITORING_COMPRASGOV_CLOUD_SESSION_TTL_MS,
  monitoringWhatsappProvider: parsed.data.MONITORING_WHATSAPP_PROVIDER,
  monitoringWhatsappTimeoutMs: parsed.data.MONITORING_WHATSAPP_TIMEOUT_MS,
  monitoringWhatsappRecipients: parsed.data.MONITORING_WHATSAPP_RECIPIENTS,
  monitoringWhatsappWebhookUrl: parsed.data.MONITORING_WHATSAPP_WEBHOOK_URL || undefined,
  monitoringWhatsappWebhookToken: parsed.data.MONITORING_WHATSAPP_WEBHOOK_TOKEN || undefined,
  monitoringWhatsappTwilioAccountSid:
    parsed.data.MONITORING_WHATSAPP_TWILIO_ACCOUNT_SID || undefined,
  monitoringWhatsappTwilioAuthToken:
    parsed.data.MONITORING_WHATSAPP_TWILIO_AUTH_TOKEN || undefined,
  monitoringWhatsappTwilioFrom: parsed.data.MONITORING_WHATSAPP_TWILIO_FROM || undefined,
  monitoringWhatsappTwilioStatusCallbackUrl:
    parsed.data.MONITORING_WHATSAPP_TWILIO_STATUS_CALLBACK_URL || undefined,
  monitoringWhatsappEvolutionBaseUrl:
    parsed.data.MONITORING_WHATSAPP_EVOLUTION_BASE_URL || undefined,
  monitoringWhatsappEvolutionApiKey:
    parsed.data.MONITORING_WHATSAPP_EVOLUTION_APIKEY || undefined,
  monitoringWhatsappEvolutionInstance:
    parsed.data.MONITORING_WHATSAPP_EVOLUTION_INSTANCE || undefined,
  ocrLangPath: parsed.data.OCR_LANG_PATH || undefined,
  allowedUploadExtensions: new Set([...parsed.data.ALLOWED_UPLOAD_EXTENSIONS, ".docx"]),
  allowedUploadMimeTypes: new Set([
    ...parsed.data.ALLOWED_UPLOAD_MIME_TYPES,
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ])
};

export type ServerEnv = typeof serverEnv;

function collectRuntimeGuardIssues(env: ParsedServerEnv) {
  const issues: string[] = [];
  const isProduction = env.NODE_ENV === "production";

  const isAppBaseUrlLocalhost = isLocalhostLikeUrl(env.APP_BASE_URL);

  if (!isBlank(env.UPSTASH_REDIS_REST_URL) !== !isBlank(env.UPSTASH_REDIS_REST_TOKEN)) {
    issues.push(
      "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must be configured together for shared production cache."
    );
  }

  if (env.EMAIL_DELIVERY_MODE === "smtp") {
    if (isBlank(env.EMAIL_FROM)) {
      issues.push("EMAIL_FROM is required when EMAIL_DELIVERY_MODE=smtp.");
    }
    if (isBlank(env.SMTP_HOST) || isBlank(env.SMTP_USER) || isBlank(env.SMTP_PASSWORD)) {
      issues.push(
        "SMTP_HOST, SMTP_USER and SMTP_PASSWORD are required when EMAIL_DELIVERY_MODE=smtp."
      );
    }
  }

  if (env.EMAIL_DELIVERY_MODE === "brevo_api") {
    if (isBlank(env.EMAIL_FROM)) {
      issues.push("EMAIL_FROM is required when EMAIL_DELIVERY_MODE=brevo_api.");
    }
    if (isBlank(env.BREVO_API_KEY)) {
      issues.push("BREVO_API_KEY is required when EMAIL_DELIVERY_MODE=brevo_api.");
    }
  }

  if (isProduction && env.AUTH_AUTO_VERIFY_ON_EMAIL_FAILURE) {
    issues.push(
      "AUTH_AUTO_VERIFY_ON_EMAIL_FAILURE=true in production auto-verifies accounts when e-mail delivery fails. Set to false to require e-mail confirmation."
    );
  }

  if (isProduction && isBlank(env.CRON_SECRET)) {
    issues.push(
      "CRON_SECRET is required in production to protect scheduled job endpoints."
    );
  }

  if (env.AUTH_NEW_SESSION_ALERT_EMAIL_ENABLED) {
    if (isProduction && env.EMAIL_DELIVERY_MODE === "file") {
      issues.push(
        "AUTH_NEW_SESSION_ALERT_EMAIL_ENABLED=true in production requires EMAIL_DELIVERY_MODE=smtp or brevo_api."
      );
    }
  }

  if (hasAnyConfigured(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET)) {
    if (isBlank(env.GOOGLE_CLIENT_ID) || isBlank(env.GOOGLE_CLIENT_SECRET)) {
      issues.push("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be configured together for Google OAuth.");
    }
  }

  if (hasAnyConfigured(env.MICROSOFT_CLIENT_ID, env.MICROSOFT_CLIENT_SECRET)) {
    if (isBlank(env.MICROSOFT_CLIENT_ID) || isBlank(env.MICROSOFT_CLIENT_SECRET)) {
      issues.push(
        "MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET must be configured together for Microsoft OAuth."
      );
    }
  }

  if (
    hasAnyConfigured(
      env.APPLE_CLIENT_ID,
      env.APPLE_TEAM_ID,
      env.APPLE_KEY_ID,
      env.APPLE_PRIVATE_KEY
    )
  ) {
    if (
      isBlank(env.APPLE_CLIENT_ID) ||
      isBlank(env.APPLE_TEAM_ID) ||
      isBlank(env.APPLE_KEY_ID) ||
      isBlank(env.APPLE_PRIVATE_KEY)
    ) {
      issues.push(
        "APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID and APPLE_PRIVATE_KEY must be configured together for Apple OAuth."
      );
    }
  }

  if (env.STRIPE_CHECKOUT_ENABLED) {
    if (isBlank(env.STRIPE_SECRET_KEY)) {
      issues.push("STRIPE_SECRET_KEY is required when STRIPE_CHECKOUT_ENABLED=true.");
    }
    if (isBlank(env.STRIPE_WEBHOOK_SECRET)) {
      issues.push("STRIPE_WEBHOOK_SECRET is required when STRIPE_CHECKOUT_ENABLED=true.");
    }
    if (isBlank(env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY)) {
      issues.push(
        "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is required when STRIPE_CHECKOUT_ENABLED=true."
      );
    }
    if (isProduction && isAppBaseUrlLocalhost) {
      issues.push(
        "STRIPE_CHECKOUT_ENABLED=true requires APP_BASE_URL with your public HTTPS domain."
      );
    }
  }

  if (env.BILLING_PROVIDER === "asaas") {
    if (isBlank(env.ASAAS_API_KEY)) {
      issues.push("ASAAS_API_KEY is required when BILLING_PROVIDER=asaas.");
    }
    if (isBlank(env.ASAAS_WEBHOOK_TOKEN)) {
      issues.push("ASAAS_WEBHOOK_TOKEN is recommended when BILLING_PROVIDER=asaas.");
    }
    if (isProduction && isAppBaseUrlLocalhost) {
      issues.push("BILLING_PROVIDER=asaas requires APP_BASE_URL with your public HTTPS domain.");
    }
  }

  if (env.BILLING_PROVIDER === "stripe" && !env.STRIPE_CHECKOUT_ENABLED) {
    issues.push("BILLING_PROVIDER=stripe requires STRIPE_CHECKOUT_ENABLED=true.");
  }

  if (env.AI_ANALYSIS_ENABLED) {
    if (env.AI_PROVIDER === "openai") {
      if (isBlank(env.OPENAI_API_KEY)) {
        issues.push("OPENAI_API_KEY is required when AI_PROVIDER=openai and AI_ANALYSIS_ENABLED=true.");
      }

      if (isProduction && isLocalhostLikeUrl(env.OPENAI_BASE_URL)) {
        issues.push(
          "OPENAI_BASE_URL points to localhost in production. Use a reachable OpenAI-compatible endpoint or disable AI."
        );
      }
    }

    if (env.AI_PROVIDER === "groq") {
      if (isBlank(env.GROQ_API_KEY)) {
        issues.push("GROQ_API_KEY is required when AI_PROVIDER=groq and AI_ANALYSIS_ENABLED=true.");
      }

      if (isProduction && isLocalhostLikeUrl(env.GROQ_BASE_URL)) {
        issues.push(
          "GROQ_BASE_URL points to localhost in production. Use a reachable Groq endpoint or disable AI."
        );
      }
    }

    if (env.AI_PROVIDER === "deepseek") {
      if (isBlank(env.DEEPSEEK_API_KEY)) {
        issues.push("DEEPSEEK_API_KEY is required when AI_PROVIDER=deepseek and AI_ANALYSIS_ENABLED=true.");
      }

      if (isProduction && isLocalhostLikeUrl(env.DEEPSEEK_BASE_URL)) {
        issues.push(
          "DEEPSEEK_BASE_URL points to localhost in production. Use a reachable DeepSeek endpoint or disable AI."
        );
      }
    }

    if (env.AI_PROVIDER === "gemini") {
      if (isBlank(env.GEMINI_API_KEY)) {
        issues.push("GEMINI_API_KEY is required when AI_PROVIDER=gemini and AI_ANALYSIS_ENABLED=true.");
      }

      if (isProduction && isLocalhostLikeUrl(env.GEMINI_BASE_URL)) {
        issues.push(
          "GEMINI_BASE_URL points to localhost in production. Use a reachable Gemini endpoint or disable AI."
        );
      }
    }

    if (env.AI_PROVIDER === "ollama" && isProduction && isLocalhostLikeUrl(env.OLLAMA_BASE_URL)) {
      issues.push(
        "OLLAMA_BASE_URL points to localhost in production. Use a reachable Ollama endpoint or disable AI."
      );
    }
  }

  if (env.AI_LAB_ENABLED) {
    if (isBlank(env.AI_LAB_API_KEY) && isBlank(env.AI_LAB_ADMIN_KEY)) {
      issues.push(
        "AI_LAB_API_KEY or AI_LAB_ADMIN_KEY is required when AI_LAB_ENABLED=true for server-to-server calls."
      );
    }

    if (isProduction && isLocalhostLikeUrl(env.AI_LAB_BASE_URL)) {
      issues.push(
        "AI_LAB_BASE_URL points to localhost in production. Use the public AI Lab service URL."
      );
    }
  }

  if (env.OPENAI_DOCUMENT_READER_ENABLED && isBlank(env.OPENAI_API_KEY)) {
    issues.push(
      "OPENAI_API_KEY is required when OPENAI_DOCUMENT_READER_ENABLED=true."
    );
  }

  if (env.DOCUMENT_VALIDITY_ALERT_EMAIL_ENABLED) {
    if (env.NODE_ENV === "production" && env.EMAIL_DELIVERY_MODE === "file") {
      issues.push(
        "DOCUMENT_VALIDITY_ALERT_EMAIL_ENABLED=true in production requires EMAIL_DELIVERY_MODE=smtp or brevo_api."
      );
    }
  }

  if (env.DOCUMENT_VALIDITY_ALERT_WHATSAPP_ENABLED && !env.MONITORING_WHATSAPP_ENABLED) {
    issues.push(
      "DOCUMENT_VALIDITY_ALERT_WHATSAPP_ENABLED=true requires MONITORING_WHATSAPP_ENABLED=true."
    );
  }

  if (env.MONITORING_V2_ENABLED) {
    if (isBlank(env.MONITORING_SECRET_KEY)) {
      issues.push("MONITORING_SECRET_KEY is recommended to encrypt monitoring credentials.");
    }

    if (isBlank(env.MONITORING_WEBHOOK_SECRET)) {
      issues.push(
        "MONITORING_WEBHOOK_SECRET is required when MONITORING_V2_ENABLED=true to authenticate webhook calls."
      );
    }

    if (
      env.MONITORING_COMPRASGOV_CLOUD_ENABLED &&
      isBlank(env.MONITORING_COMPRASGOV_CLOUD_TOKEN)
    ) {
      issues.push(
        "MONITORING_COMPRASGOV_CLOUD_TOKEN is required when MONITORING_COMPRASGOV_CLOUD_ENABLED=true."
      );
    }

    if (env.MONITORING_WHATSAPP_ENABLED) {
      if (env.MONITORING_WHATSAPP_PROVIDER === "webhook") {
        if (isBlank(env.MONITORING_WHATSAPP_WEBHOOK_URL)) {
          issues.push(
            "MONITORING_WHATSAPP_WEBHOOK_URL is required when MONITORING_WHATSAPP_PROVIDER=webhook."
          );
        }
      }

      if (env.MONITORING_WHATSAPP_PROVIDER === "twilio") {
        if (
          isBlank(env.MONITORING_WHATSAPP_TWILIO_ACCOUNT_SID) ||
          isBlank(env.MONITORING_WHATSAPP_TWILIO_AUTH_TOKEN) ||
          isBlank(env.MONITORING_WHATSAPP_TWILIO_FROM)
        ) {
          issues.push(
            "MONITORING_WHATSAPP_TWILIO_ACCOUNT_SID, MONITORING_WHATSAPP_TWILIO_AUTH_TOKEN e MONITORING_WHATSAPP_TWILIO_FROM are required when MONITORING_WHATSAPP_PROVIDER=twilio."
          );
        }
      }

      if (env.MONITORING_WHATSAPP_PROVIDER === "evolution") {
        if (
          isBlank(env.MONITORING_WHATSAPP_EVOLUTION_BASE_URL) ||
          isBlank(env.MONITORING_WHATSAPP_EVOLUTION_APIKEY) ||
          isBlank(env.MONITORING_WHATSAPP_EVOLUTION_INSTANCE)
        ) {
          issues.push(
            "MONITORING_WHATSAPP_EVOLUTION_BASE_URL, MONITORING_WHATSAPP_EVOLUTION_APIKEY e MONITORING_WHATSAPP_EVOLUTION_INSTANCE are required when MONITORING_WHATSAPP_PROVIDER=evolution."
          );
        }
      }
    }
  }

  return issues;
}

function isBlank(value: string | undefined | null) {
  return !value || value.trim().length === 0;
}

function hasAnyConfigured(...values: Array<string | undefined | null>) {
  return values.some((value) => !isBlank(value));
}

function isLocalhostLikeUrl(value: string) {
  try {
    const parsedUrl = new URL(value);
    const hostname = parsedUrl.hostname.toLowerCase().trim();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "0.0.0.0";
  } catch {
    return true;
  }
}
