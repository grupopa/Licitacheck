/**
 * Licitar Digital — User Endpoints
 *
 * Get authenticated user profile and permissions.
 */

import { ldRequest } from "../client";
import type { LdEnvironmentsResponse, LdUser } from "../types";

// ---------------------------------------------------------------------------
// Get current user
// ---------------------------------------------------------------------------

/**
 * Get the authenticated user's profile.
 *
 * POST /users/getMe (no body required, auth via Bearer token).
 */
export async function getCurrentUser(): Promise<LdUser> {
  return ldRequest<LdUser>({
    method: "POST",
    path: "/users/getMe",
    body: {},
  });
}

/**
 * Get environments (providers/organizations) the user has permission to access.
 */
export async function listEnvironmentsWithPermission(): Promise<LdEnvironmentsResponse> {
  return ldRequest<LdEnvironmentsResponse>({
    method: "POST",
    path: "/users/listEnvironmentsWithPermission",
    body: {},
  });
}
