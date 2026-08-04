/**
 * Licitar Digital — Provider Endpoints
 *
 * Get provider (company) data, documents, and dashboard info.
 */

import { ldRequest } from "../client";
import type {
  LdAccountJourney,
  LdExpiringDocument,
  LdProvider,
} from "../types";

// ---------------------------------------------------------------------------
// Get provider
// ---------------------------------------------------------------------------

/**
 * Get provider (company) details.
 *
 * @param providerId - Provider ID (pass 0 for current user's provider)
 */
export async function getProvider(providerId = 0): Promise<LdProvider> {
  return ldRequest<LdProvider>({
    method: "POST",
    path: "/providers/getProvider",
    body: { id: providerId },
  });
}

/**
 * Get the current user's account journey (onboarding status).
 */
export async function getAccountJourney(): Promise<LdAccountJourney> {
  return ldRequest<LdAccountJourney>({
    method: "POST",
    path: "/provider-dashboard/getAccountJourney",
    body: {},
  });
}

/**
 * Get important processes for the provider dashboard.
 */
export async function getImportantProcesses(): Promise<unknown[]> {
  return ldRequest<unknown[]>({
    method: "POST",
    path: "/provider-dashboard/getImportantProcess",
    body: {},
  });
}

/**
 * List documents that are almost expiring or already expired.
 */
export async function listExpiringDocuments(): Promise<LdExpiringDocument> {
  return ldRequest<LdExpiringDocument>({
    method: "POST",
    path: "/document-type-provider/listDocumentsAlmostExpiringOrExpired",
    body: {},
  });
}

/**
 * Get pending invitation verifications for the provider.
 */
export async function getPendingInvites(): Promise<unknown[]> {
  return ldRequest<unknown[]>({
    method: "POST",
    path: "/process-invites/getProviderPendingInvitesVerification",
    body: {},
  });
}
