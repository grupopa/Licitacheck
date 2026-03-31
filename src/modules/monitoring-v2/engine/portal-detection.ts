import {
  genericPortalCatalogEntry,
  portalCatalog,
  type PortalCatalogEntry
} from "@/src/config/portal-catalog";

export type PortalDetectionResult = {
  portal: PortalCatalogEntry;
  confidence: "high" | "medium" | "low";
  reason: string;
};

function normalizeUrlInput(rawUrl: string) {
  const value = rawUrl.trim();
  if (!value) {
    return null;
  }

  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  return `https://${value}`;
}

function hostnameAndPath(urlValue: string) {
  try {
    const parsed = new URL(urlValue);
    return {
      hostname: parsed.hostname.toLowerCase(),
      pathname: parsed.pathname.toLowerCase(),
      href: parsed.href
    };
  } catch {
    return null;
  }
}

export function detectPortalFromUrl(rawUrl: string): PortalDetectionResult {
  const normalizedUrl = normalizeUrlInput(rawUrl);
  if (!normalizedUrl) {
    return {
      portal: genericPortalCatalogEntry,
      confidence: "low",
      reason: "URL vazia."
    };
  }

  const parsed = hostnameAndPath(normalizedUrl);
  if (!parsed) {
    return {
      portal: genericPortalCatalogEntry,
      confidence: "low",
      reason: "URL invalida."
    };
  }

  const candidate = portalCatalog.find((portal) =>
    portal.detectionPatterns.some((pattern) => {
      const normalizedPattern = pattern.toLowerCase();
      return (
        parsed.hostname.includes(normalizedPattern) ||
        parsed.href.toLowerCase().includes(normalizedPattern) ||
        parsed.pathname.includes(normalizedPattern)
      );
    })
  );

  if (!candidate) {
    return {
      portal: genericPortalCatalogEntry,
      confidence: "low",
      reason: "Portal nao identificado no catalogo."
    };
  }

  const confidence = parsed.hostname.includes(candidate.slug)
    ? "high"
    : parsed.href.toLowerCase().includes(candidate.slug)
      ? "medium"
      : "medium";

  return {
    portal: candidate,
    confidence,
    reason: `Detectado por padrao do portal ${candidate.name}.`
  };
}

