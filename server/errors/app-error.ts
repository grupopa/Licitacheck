export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly exposeMessage: boolean;
  readonly details?: unknown;

  constructor(input: {
    message: string;
    code: string;
    statusCode?: number;
    exposeMessage?: boolean;
    details?: unknown;
  }) {
    super(input.message);
    this.name = "AppError";
    this.code = input.code;
    this.statusCode = input.statusCode ?? 500;
    this.exposeMessage = input.exposeMessage ?? this.statusCode < 500;
    this.details = input.details;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
