/**
 * OpenTelemetry Instrumentation for Next.js
 *
 * This file initializes tracing for the application.
 * Currently disabled for webpack compatibility.
 *
 * To enable tracing:
 * 1. Remove this file's content and replace with the full implementation
 * 2. Or use the standalone server tracing from server/tracing.ts
 */

// Tracing is currently disabled for webpack compatibility.
// Use server/tracing.ts for manual span creation in services.

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { initializeServer } = await import("./server/init");
    initializeServer();
  }
}
