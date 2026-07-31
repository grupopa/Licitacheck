/**
 * errors.ts
 *
 * Taxonomia de erros para integração com o AI Lab.
 * Cada erro tem um tipo, mensagem, indicador de retry, e causa opcional.
 */

export enum AiLabErrorType {
  SERVICE_UNAVAILABLE = "SERVICE_UNAVAILABLE",
  TIMEOUT = "TIMEOUT",
  INVALID_AUTH = "INVALID_AUTH",
  QUOTA_EXCEEDED = "QUOTA_EXCEEDED",
  INVALID_PAYLOAD = "INVALID_PAYLOAD",
  INVALID_RESPONSE = "INVALID_RESPONSE",
  FALLBACK_TRIGGERED = "FALLBACK_TRIGGERED",
  NETWORK_ERROR = "NETWORK_ERROR",
  UNKNOWN = "UNKNOWN",
}

export class AiLabError extends Error {
  public readonly type: AiLabErrorType;
  public readonly retryable: boolean;
  public readonly cause?: Error;

  constructor(
    type: AiLabErrorType,
    message: string,
    retryable: boolean = false,
    cause?: Error
  ) {
    super(message);
    this.name = "AiLabError";
    this.type = type;
    this.retryable = retryable;
    this.cause = cause;
  }

  toJSON() {
    return {
      name: this.name,
      type: this.type,
      message: this.message,
      retryable: this.retryable,
    };
  }
}

/**
 * Mapeia HTTP status codes para AiLabErrorType
 */
export function mapHttpStatusToErrorType(status: number): AiLabErrorType {
  switch (status) {
    case 401:
    case 403:
      return AiLabErrorType.INVALID_AUTH;
    case 429:
      return AiLabErrorType.QUOTA_EXCEEDED;
    case 400:
      return AiLabErrorType.INVALID_PAYLOAD;
    case 404:
    case 502:
    case 503:
    case 504:
      return AiLabErrorType.SERVICE_UNAVAILABLE;
    default:
      return AiLabErrorType.UNKNOWN;
  }
}

/**
 * Cria AiLabError a partir de um erro HTTP
 */
export function createAiLabErrorFromHttp(
  status: number,
  message: string,
  cause?: Error
): AiLabError {
  const type = mapHttpStatusToErrorType(status);
  const retryable = status === 429 || status >= 500;
  return new AiLabError(type, message, retryable, cause);
}

/**
 * Cria AiLabError a partir de um erro genérico
 */
export function createAiLabErrorFromException(
  error: unknown,
  context?: string
): AiLabError {
  if (error instanceof AiLabError) {
    return error;
  }

  if (error instanceof Error) {
    const message = context
      ? `${context}: ${error.message}`
      : error.message;

    if (error.name === "AbortError" || error.name === "TimeoutError") {
      return new AiLabError(AiLabErrorType.TIMEOUT, message, true, error);
    }

    return new AiLabError(AiLabErrorType.NETWORK_ERROR, message, true, error);
  }

  return new AiLabError(
    AiLabErrorType.UNKNOWN,
    context || "Unknown error occurred",
    false
  );
}
