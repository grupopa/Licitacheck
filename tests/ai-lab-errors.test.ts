import { describe, expect, it } from "vitest";

import {
  AiLabError,
  AiLabErrorType,
  createAiLabErrorFromHttp,
  createAiLabErrorFromException,
} from "@/server/infra/clients/ai-lab/errors";

describe("AiLabError", () => {
  it("creates error with correct properties", () => {
    const error = new AiLabError(
      AiLabErrorType.INVALID_AUTH,
      "Auth failed",
      false,
    );

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(AiLabError);
    expect(error.name).toBe("AiLabError");
    expect(error.type).toBe(AiLabErrorType.INVALID_AUTH);
    expect(error.message).toBe("Auth failed");
    expect(error.retryable).toBe(false);
    expect(error.cause).toBeUndefined();
  });

  it("creates error with cause", () => {
    const cause = new Error("original");
    const error = new AiLabError(
      AiLabErrorType.NETWORK_ERROR,
      "Network error",
      true,
      cause,
    );

    expect(error.cause).toBe(cause);
  });

  it("serializes to JSON", () => {
    const error = new AiLabError(AiLabErrorType.TIMEOUT, "Timed out", true);
    const json = error.toJSON();
    expect(json.name).toBe("AiLabError");
    expect(json.type).toBe(AiLabErrorType.TIMEOUT);
    expect(json.message).toBe("Timed out");
    expect(json.retryable).toBe(true);
  });
});

describe("createAiLabErrorFromHttp", () => {
  it("maps 401 to INVALID_AUTH", () => {
    const error = createAiLabErrorFromHttp(401, "Unauthorized");
    expect(error.type).toBe(AiLabErrorType.INVALID_AUTH);
    expect(error.retryable).toBe(false);
  });

  it("maps 403 to INVALID_AUTH", () => {
    const error = createAiLabErrorFromHttp(403, "Forbidden");
    expect(error.type).toBe(AiLabErrorType.INVALID_AUTH);
    expect(error.retryable).toBe(false);
  });

  it("maps 400 to INVALID_PAYLOAD", () => {
    const error = createAiLabErrorFromHttp(400, "Bad Request");
    expect(error.type).toBe(AiLabErrorType.INVALID_PAYLOAD);
    expect(error.retryable).toBe(false);
  });

  it("maps 404 to SERVICE_UNAVAILABLE", () => {
    const error = createAiLabErrorFromHttp(404, "Not Found");
    expect(error.type).toBe(AiLabErrorType.SERVICE_UNAVAILABLE);
    expect(error.retryable).toBe(false);
  });

  it("maps 429 to QUOTA_EXCEEDED", () => {
    const error = createAiLabErrorFromHttp(429, "Too Many Requests");
    expect(error.type).toBe(AiLabErrorType.QUOTA_EXCEEDED);
    expect(error.retryable).toBe(true);
  });

  it("maps 500 to UNKNOWN (default)", () => {
    const error = createAiLabErrorFromHttp(500, "Internal Server Error");
    expect(error.type).toBe(AiLabErrorType.UNKNOWN);
    expect(error.retryable).toBe(true);
  });

  it("maps 502 to SERVICE_UNAVAILABLE", () => {
    const error = createAiLabErrorFromHttp(502, "Bad Gateway");
    expect(error.type).toBe(AiLabErrorType.SERVICE_UNAVAILABLE);
    expect(error.retryable).toBe(true);
  });

  it("maps 503 to SERVICE_UNAVAILABLE", () => {
    const error = createAiLabErrorFromHttp(503, "Service Unavailable");
    expect(error.type).toBe(AiLabErrorType.SERVICE_UNAVAILABLE);
    expect(error.retryable).toBe(true);
  });

  it("maps unknown status to UNKNOWN", () => {
    const error = createAiLabErrorFromHttp(418, "I'm a teapot");
    expect(error.type).toBe(AiLabErrorType.UNKNOWN);
    expect(error.retryable).toBe(false);
  });
});

describe("createAiLabErrorFromException", () => {
  it("wraps generic Error as NETWORK_ERROR", () => {
    const original = new Error("something broke");
    const error = createAiLabErrorFromException(original);
    expect(error.type).toBe(AiLabErrorType.NETWORK_ERROR);
    expect(error.message).toBe("something broke");
    expect(error.cause).toBe(original);
  });

  it("wraps AbortError as TIMEOUT", () => {
    const original = new DOMException("aborted", "AbortError");
    const error = createAiLabErrorFromException(original);
    expect(error.type).toBe(AiLabErrorType.TIMEOUT);
    expect(error.retryable).toBe(true);
  });

  it("wraps TimeoutError as TIMEOUT", () => {
    const original = new DOMException("timed out", "TimeoutError");
    const error = createAiLabErrorFromException(original);
    expect(error.type).toBe(AiLabErrorType.TIMEOUT);
    expect(error.retryable).toBe(true);
  });

  it("returns same AiLabError if already AiLabError", () => {
    const original = new AiLabError(AiLabErrorType.TIMEOUT, "test", true);
    const result = createAiLabErrorFromException(original);
    expect(result).toBe(original);
  });

  it("wraps non-Error as UNKNOWN", () => {
    const error = createAiLabErrorFromException("string error");
    expect(error.type).toBe(AiLabErrorType.UNKNOWN);
    expect(error.message).toBe("Unknown error occurred");
  });

  it("adds context when provided", () => {
    const original = new Error("oops");
    const error = createAiLabErrorFromException(original, "during upload");
    expect(error.message).toBe("during upload: oops");
  });
});
