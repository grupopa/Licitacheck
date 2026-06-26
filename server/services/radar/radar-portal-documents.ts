import { Prisma } from "@prisma/client";

import { normalizeSafeExternalUrl } from "@/lib/security/url";
import type { PncpFileReference, RadarOpportunityDocumentLink } from "@/server/services/radar/radar-server-types";

export function extractPortalDocumentLinks(portalRawMetadata: Prisma.JsonValue | null | undefined): RadarOpportunityDocumentLink[] {
  if (!portalRawMetadata || typeof portalRawMetadata !== "object" || Array.isArray(portalRawMetadata)) {
    return [];
  }

  const metadata = portalRawMetadata as Record<string, unknown>;
  const documentRows = Array.isArray(metadata.documents) ? metadata.documents : [];
  const documentLinks = documentRows
    .map((row): RadarOpportunityDocumentLink | null => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        return null;
      }

      const document = row as Record<string, unknown>;
      const url = typeof document.url === "string" ? normalizeSafeExternalUrl(document.url) : null;
      if (!url) {
        return null;
      }

      const title =
        typeof document.nome === "string"
          ? document.nome
          : typeof document.tituloDocumento === "string"
            ? document.tituloDocumento
            : "Documento do portal";
      const type = typeof document.tipo === "string" ? document.tipo : "Portal";

      return {
        title,
        type,
        url,
        isPrimary: /edital/i.test(`${type} ${title}`)
      };
    })
    .filter((document): document is RadarOpportunityDocumentLink => document !== null);

  if (documentLinks.length > 0) {
    return documentLinks;
  }

  const editalLinks = Array.isArray(metadata.editalLinks) ? metadata.editalLinks : [];
  return editalLinks
    .map((url) => (typeof url === "string" ? normalizeSafeExternalUrl(url) : null))
    .filter((url): url is string => Boolean(url))
    .map((url, index) => ({
      title: index === 0 ? "Edital do portal" : `Anexo do portal ${index + 1}`,
      type: "Portal",
      url,
      isPrimary: index === 0
    }));
}

export function portalDocumentLinksToFileReferences(
  documents: RadarOpportunityDocumentLink[]
): PncpFileReference[] {
  return documents.map((document, index) => ({
    url: document.url,
    titulo: document.title,
    tipoDocumentoNome: document.type ?? "Portal",
    sequencialDocumento: index + 1
  }));
}

export function isLikelyDirectTenderDocumentUrl(url: string | null | undefined) {
  if (!url) {
    return false;
  }

  return /\.(pdf|zip|rar|docx?|xlsx?|odt|ods)(?:$|[?#])/i.test(url);
}
