/**
 * Licitar Digital Integration — Public API
 *
 * Re-exports all modules for convenient importing.
 */

// Client
export { ldRequest, ldPriceBaseRequest, LdApiError } from "./client";

// Auth (lazy-loaded, not exported to avoid build issues)
// Use browser-client.ts directly for browser-based operations

// Config
export { getLdConfig, resetLdConfig } from "./config";
export type { LdConfig } from "./config";

// Endpoints
export {
  searchAuctions,
  searchAllAuctions,
  getSearchResume,
  dateToEpochMs,
  mapAuctionType,
} from "./endpoints/auction-notice";
export type { LdSearchResult, LdSearchFilters } from "./endpoints/auction-notice";

export { getCurrentUser, listEnvironmentsWithPermission } from "./endpoints/users";

export {
  getProvider,
  getAccountJourney,
  getImportantProcesses,
  listExpiringDocuments,
  getPendingInvites,
} from "./endpoints/providers";

export {
  listSupplyCategories,
  listAllSupplyCategories,
} from "./endpoints/categories";
export type { LdCategoriesResult } from "./endpoints/categories";

export { listUfs } from "./endpoints/regions";

// Types
export type {
  LdApiResponse,
  LdPaginationMeta,
  LdAuthCodeRequest,
  LdAuthResponse,
  LdUserSummary,
  LdUser,
  LdProvider,
  LdAuctionType,
  LdAuctionNoticeFilter,
  LdSearchAuctionNoticeRequest,
  LdAuctionNotice,
  LdSearchResume,
  LdSupplyCategory,
  LdUf,
  LdPlatform,
  LdNotificationsCount,
  LdEnvironmentProviders,
  LdEnvironmentsResponse,
  LdAccountJourney,
  LdExpiringDocument,
  LdClientConfig,
} from "./types";
