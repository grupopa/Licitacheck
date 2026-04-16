export type PortalMonitoringMode = "api" | "session_ajax" | "email" | "hybrid";

export type PortalPollingProfile =
  | "idle"
  | "session_live"
  | "critical_window"
  | "degraded_mode";

export type PortalLoginStrategy =
  | "api_token"
  | "playwright_form_login"
  | "manual_cookie_assist"
  | "none";

export type PortalFeatureFlags = {
  supportsChatMonitoring: boolean;
  supportsLoteMonitoring: boolean;
  supportsRankingPolling: boolean;
  supportsProcessStatusMonitoring: boolean;
};

export type PortalCatalogEntry = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string;
  brandColor: string;
  detectionPatterns: string[];
  supportedModes: PortalMonitoringMode[];
  supportsApi: boolean;
  supportsSessionMonitoring: boolean;
  supportsEmailFallback: boolean;
  priority: number;
  defaultPollingProfile: PortalPollingProfile;
  loginStrategy: PortalLoginStrategy;
  featureFlags: PortalFeatureFlags;
};

export const portalCatalog: PortalCatalogEntry[] = [
  {
    id: "bll",
    name: "BLL Compras",
    slug: "bll",
    logoUrl: "/portals/bll.png",
    brandColor: "#2563EB",
    detectionPatterns: ["bll.org.br", "bllcompras.com"],
    supportedModes: ["session_ajax", "hybrid"],
    supportsApi: false,
    supportsSessionMonitoring: true,
    supportsEmailFallback: false,
    priority: 1,
    defaultPollingProfile: "session_live",
    loginStrategy: "playwright_form_login",
    featureFlags: {
      supportsChatMonitoring: true,
      supportsLoteMonitoring: true,
      supportsRankingPolling: true,
      supportsProcessStatusMonitoring: true
    }
  },
  {
    id: "bnc",
    name: "BNC Compras",
    slug: "bnc",
    logoUrl: "/portals/bnc.png",
    brandColor: "#0EA5E9",
    detectionPatterns: ["bnc.org.br", "bncompras.com", "bnccompras.com"],
    supportedModes: ["session_ajax", "hybrid"],
    supportsApi: false,
    supportsSessionMonitoring: true,
    supportsEmailFallback: false,
    priority: 2,
    defaultPollingProfile: "session_live",
    loginStrategy: "playwright_form_login",
    featureFlags: {
      supportsChatMonitoring: true,
      supportsLoteMonitoring: true,
      supportsRankingPolling: true,
      supportsProcessStatusMonitoring: true
    }
  },
  {
    id: "comprasgov",
    name: "Compras.gov",
    slug: "comprasgov",
    logoUrl: "/portals/comprasgov.png",
    brandColor: "#0F766E",
    detectionPatterns: [
      "compras.gov.br",
      "comprasnet.gov.br",
      "www.comprasnet.gov.br",
      "www3.comprasnet.gov.br",
      "gov.br/compras",
      "cnetmobile.estaleiro.serpro.gov.br"
    ],
    supportedModes: ["api", "session_ajax", "hybrid", "email"],
    supportsApi: true,
    supportsSessionMonitoring: true,
    supportsEmailFallback: true,
    priority: 1,
    defaultPollingProfile: "session_live",
    loginStrategy: "manual_cookie_assist",
    featureFlags: {
      supportsChatMonitoring: true,
      supportsLoteMonitoring: true,
      supportsRankingPolling: true,
      supportsProcessStatusMonitoring: true
    }
  },
  {
    id: "licitardigital",
    name: "Licitar Digital",
    slug: "licitardigital",
    logoUrl: "/portals/licitardigital.png",
    brandColor: "#7C3AED",
    detectionPatterns: ["licitardigital.com.br", "licitar.digital"],
    supportedModes: ["api", "hybrid"],
    supportsApi: true,
    supportsSessionMonitoring: false,
    supportsEmailFallback: true,
    priority: 1,
    defaultPollingProfile: "idle",
    loginStrategy: "api_token",
    featureFlags: {
      supportsChatMonitoring: true,
      supportsLoteMonitoring: true,
      supportsRankingPolling: true,
      supportsProcessStatusMonitoring: true
    }
  },
  {
    id: "bbm",
    name: "BBMNET",
    slug: "bbm",
    logoUrl: "/portals/bbm.png",
    brandColor: "#1D4ED8",
    detectionPatterns: ["novobbmnet.com.br", "bbmnet.com.br"],
    supportedModes: ["session_ajax", "hybrid"],
    supportsApi: false,
    supportsSessionMonitoring: true,
    supportsEmailFallback: true,
    priority: 2,
    defaultPollingProfile: "session_live",
    loginStrategy: "playwright_form_login",
    featureFlags: {
      supportsChatMonitoring: true,
      supportsLoteMonitoring: true,
      supportsRankingPolling: false,
      supportsProcessStatusMonitoring: true
    }
  },
  {
    id: "comprasmg",
    name: "Compras MG",
    slug: "comprasmg",
    logoUrl: "/portals/comprasmg.png",
    brandColor: "#166534",
    detectionPatterns: ["compras.mg.gov.br"],
    supportedModes: ["api", "session_ajax", "hybrid", "email"],
    supportsApi: true,
    supportsSessionMonitoring: true,
    supportsEmailFallback: true,
    priority: 1,
    defaultPollingProfile: "idle",
    loginStrategy: "manual_cookie_assist",
    featureFlags: {
      supportsChatMonitoring: false,
      supportsLoteMonitoring: true,
      supportsRankingPolling: false,
      supportsProcessStatusMonitoring: true
    }
  }
];

export const genericPortalCatalogEntry: PortalCatalogEntry = {
  id: "generic",
  name: "Portal genérico",
  slug: "generic",
  logoUrl: "/portals/generic.svg",
  brandColor: "#64748B",
  detectionPatterns: [],
  supportedModes: ["session_ajax", "email", "hybrid"],
  supportsApi: false,
  supportsSessionMonitoring: true,
  supportsEmailFallback: true,
  priority: 99,
  defaultPollingProfile: "idle",
  loginStrategy: "manual_cookie_assist",
  featureFlags: {
    supportsChatMonitoring: false,
    supportsLoteMonitoring: true,
    supportsRankingPolling: false,
    supportsProcessStatusMonitoring: true
  }
};

export function getPortalById(portalId: string | null | undefined) {
  const normalized = (portalId ?? "").trim().toLowerCase();
  if (!normalized) {
    return genericPortalCatalogEntry;
  }

  return (
    portalCatalog.find((portal) => portal.id === normalized || portal.slug === normalized) ??
    genericPortalCatalogEntry
  );
}
