/**
 * Licitar Digital API — Type Definitions
 *
 * Derived from HAR analysis of app2.licitardigital.com.br
 * API base: manager-api.licitardigital.com.br
 */

// ---------------------------------------------------------------------------
// Generic API response envelope
// ---------------------------------------------------------------------------

export interface LdApiResponse<T> {
  status: "success" | "error";
  data: T;
  meta?: LdPaginationMeta;
}

export interface LdPaginationMeta {
  count: number;
  limit: number;
  offset: number;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export interface LdAuthCodeRequest {
  clientId: string;
  code: string;
  state: string;
}

export interface LdAuthResponse {
  status: "success";
  data: {
    accessToken: string;
    typeAccess: "provider" | "organization" | "admin";
    companyId: number;
    user: LdUserSummary;
  };
}

export interface LdUserSummary {
  id: number;
  name: string;
  cpf: string;
  email: string;
  phone: string;
  adminProfile: string;
  createdAt: string;
  isVerifiedEmail: boolean;
  isVerifiedPhone: boolean;
  language: string;
}

// ---------------------------------------------------------------------------
// User (getMe)
// ---------------------------------------------------------------------------

export interface LdUser {
  id: number;
  nickname: string | null;
  name: string;
  cpf: string;
  email: string;
  phone: string;
  active: number;
  lgpdLegalBasis: {
    optional?: {
      allowSendProcessOpportunitiesByEmail?: boolean;
    };
  };
  typeUser: string;
  job: string | null;
  identityDoc: string | null;
  adminProfile: string;
  dateTimeInsert: string;
  dateTimeUpdate: string | null;
  language: string;
  country: string;
  phoneCountryCode: string;
  isVerifiedEmail: number;
  authorizationGroupUsers: unknown[];
  featureFlags: Record<string, boolean>;
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export interface LdProvider {
  id: number;
  userId: number;
  docType: "J" | "F";
  docNumberMei: string | null;
  docNumber: string;
  companyName: string;
  tradingName: string;
  zipCode: string;
  publicPlace: string;
  district: string;
  cityName: string;
  state: string;
  numberPlace: string;
  complementPlace: string;
  itsSimpleCompany: number;
  signupValid: number;
  signupValidDateTime: string;
  dateTimeInsert: string;
  dateTimeUpdate: string;
  ibgeCode: number;
  emailForNotifications: string;
  isNotificationsEnabled: number;
  emailForBilling: string;
  phoneNumber: string;
  phoneCountryCode: string;
  billingPhoneNumber: string;
  billingPhoneCountryCode: string;
  situation: string | null;
  externalId: string | null;
  signupValidExpiration: string | null;
  suspendedUntil: string | null;
  stateCompanyRegistrationNumber: string;
  country: string;
  socialSecurityCode: string | null;
  foreignRepresentativeCode: string | null;
  versionOfAcceptedTerms: string;
  isVerifiedEmail: number;
}

// ---------------------------------------------------------------------------
// Auction Notice (Search)
// ---------------------------------------------------------------------------

export type LdAuctionType = "R" | "D" | "E" | "C" | "I" | "L" | string;

export interface LdAuctionNoticeFilter {
  search?: string;
  state?: string;
  supliesProviders: number[];
  startDate: number;
  endDate?: number;
  startDatePublication: number;
  endDatePublication?: number;
  isMarketplace: number;
  auctionType?: string;
  organizationId?: number;
}

export interface LdSearchAuctionNoticeRequest {
  filter: LdAuctionNoticeFilter;
  offset: number;
}

export interface LdAuctionNotice {
  id: number;
  auctionType: LdAuctionType;
  auctionNumber: string | null;
  unenforceableNumber: string | null;
  accreditationNumber: string | null;
  auctionFinished: number;
  startDateTimeDispute: string | null;
  methodDispute: number;
  auctionFile: string | null;
  simpleDescription: string | null;
  auctionStartDate: string | null;
  auctionEndDate: string | null;
  organizationUnitId: number | null;
  presidentUserId: number | null;
  committeeMembers: string | null;
  biddingStageId: number | null;
  dateTimeInsert: string;
  dateTimeUpdate: string;
  legalSupportId: number | null;
  typeCancel: string | null;
  auctionCanceled: number;
  organizationUnitName: string | null;
  organizationId: number;
  organizationName: string | null;
  platform: string;
  urlOriginalIcon: string;
  isFavorite: boolean;
  hasProposal: boolean;
  isSuggestion: boolean;
}

export interface LdSearchResume {
  suggestionCount: number;
  favoriteCount: number;
  proposalCount: number;
}

// ---------------------------------------------------------------------------
// Supply Categories
// ---------------------------------------------------------------------------

export interface LdSupplyCategory {
  id: number;
  categoryName: string;
  supplyCategoryType: "service" | "product";
  dateTimeInsert: string;
  dateTimeUpdate: string;
  level: number;
  requiredTecnicalResponsible: number;
  masterId: number;
  externalId: string;
}

// ---------------------------------------------------------------------------
// Regions (UFs)
// ---------------------------------------------------------------------------

export interface LdUf {
  uf: string;
}

// ---------------------------------------------------------------------------
// Platform
// ---------------------------------------------------------------------------

export interface LdPlatform {
  id: string;
  name: string;
  domain: string;
  description: string;
  urlOriginalLogo: string;
  urlNegativeLogo: string;
  urlOriginalIcon: string;
  urlNegativeIcon: string;
  notificationEmail: string;
  primaryColor: string;
  fileSettings: {
    extensions: string[];
    maxUploadSizeProvider: string;
    maxUploadSizeOrganization: string;
  };
  billingSettings: {
    yearly: string;
    byAuction: Record<string, string>;
    paymentMethods: {
      pix: boolean;
      boleto: boolean;
      credit_card: boolean;
    };
    yearlyInstallments: string;
  };
  generalSettings: {
    images: Record<string, string>;
    general: Record<string, boolean>;
  };
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export interface LdNotificationsCount {
  status: "success";
  data: {
    count: number;
  };
}

// ---------------------------------------------------------------------------
// Environment / Permissions
// ---------------------------------------------------------------------------

export interface LdEnvironmentProviders {
  id: number;
  companyName: string;
  cityName: string;
}

export interface LdEnvironmentsResponse {
  status: "success";
  data: {
    providers: LdEnvironmentProviders[];
    organizations: unknown[];
  };
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export interface LdAccountJourney {
  hasSomeSupplyCategory: boolean;
  hasSomeLegalRepresentative: boolean;
  hasAllRequiredDocumentTypes: boolean;
  hasSomeLibraryDocument: boolean;
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

export interface LdExpiringDocument {
  data: unknown[];
  status: "success";
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface LdClientConfig {
  apiBaseUrl: string;
  priceBaseApiUrl: string;
  oauthClientId: string;
  oauthCode: string;
  oauthState: string;
  timeoutMs: number;
  maxRetries: number;
  rateLimitMs: number;
}
