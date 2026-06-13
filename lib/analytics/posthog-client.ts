/**
 * PostHog Client Configuration
 * Wrapper para usar o PostHog já configurado no projeto com GDPR
 */

import posthog from "posthog-js";

export { posthog };

/**
 * Identifica usuário no PostHog
 */
export function identifyUser(
  userId: string,
  properties?: Record<string, any>
): void {
  posthog.identify(userId, {
    ...properties,
  });
}

/**
 * Reset usuário anônimo
 */
export function resetUser(): void {
  posthog.reset();
}

/**
 * Flush eventos pendentes
 */
export function flushAnalytics(): void {
  posthog.capture("$flush");
}