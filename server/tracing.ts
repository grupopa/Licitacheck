/**
 * OpenTelemetry tracing helpers for service instrumentation.
 * 
 * Usage:
 *   import { trace, span } from "@/server/tracing";
 * 
 *   // Automatic span with timing
 *   const result = await span("service.operation", async () => {
 *     return await doSomething();
 *   });
 * 
 *   // Manual span control
 *   const span = trace.getTracer("licitacheck").startSpan("operation");
 *   try {
 *     // ... work
 *     span.setStatus({ code: SpanStatusCode.OK });
 *   } catch (error) {
 *     span.setStatus({ code: SpanStatusCode.ERROR, message: error.message });
 *     throw error;
 *   } finally {
 *     span.end();
 *   }
 */

import { trace as otelTrace, context, SpanStatusCode, type Span } from "@opentelemetry/api";

const tracer = otelTrace.getTracer("licitacheck");

export { tracer as trace, SpanStatusCode };

/**
 * Create a span with automatic timing and error handling.
 */
export async function span<T>(
  name: string,
  fn: (span: Span) => Promise<T>,
  attributes?: Record<string, string | number | boolean>
): Promise<T> {
  return tracer.startActiveSpan(name, async (span) => {
    try {
      if (attributes) {
        span.setAttributes(attributes);
      }
      const result = await fn(span);
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (error) {
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: error instanceof Error ? error.message : "Unknown error",
      });
      span.recordException(error as Error);
      throw error;
    } finally {
      span.end();
    }
  });
}

/**
 * Create a synchronous span with automatic timing.
 */
export function spanSync<T>(
  name: string,
  fn: (span: Span) => T,
  attributes?: Record<string, string | number | boolean>
): T {
  return tracer.startActiveSpan(name, (span) => {
    try {
      if (attributes) {
        span.setAttributes(attributes);
      }
      const result = fn(span);
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (error) {
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: error instanceof Error ? error.message : "Unknown error",
      });
      span.recordException(error as Error);
      throw error;
    } finally {
      span.end();
    }
  });
}

/**
 * Add an event to the current span.
 */
export function addEvent(
  name: string,
  attributes?: Record<string, string | number | boolean>
): void {
  const span = otelTrace.getActiveSpan();
  if (span) {
    span.addEvent(name, attributes);
  }
}

/**
 * Add attributes to the current span.
 */
export function setAttributes(attributes: Record<string, string | number | boolean>): void {
  const span = otelTrace.getActiveSpan();
  if (span) {
    span.setAttributes(attributes);
  }
}
