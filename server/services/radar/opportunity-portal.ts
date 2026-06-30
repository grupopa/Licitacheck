/**
 * opportunity-portal.ts
 *
 * Utilitário compartilhado para extrair o nome do portal de origem
 * a partir da URL do processo. Usado tanto pelo sync quanto pelo proxy.
 */

/**
 * Deriva um nome legível do portal a partir do linkSistemaOrigem/linkProcesso.
 * Retorna null se o URL não corresponder a um portal conhecido ou for PNCP.
 */
export function derivePortalNameFromUrl(url?: string | null): string | null {
  if (!url) return null;
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    if (hostname.includes("compras.mg.gov")) return "ComprasMG";
    if (hostname.includes("comprasnet.ba.gov")) return "ComprasBA";
    if (hostname.includes("compras.rs.gov") || hostname.includes("celic.rs.gov")) return "ComprasRS";
    if (hostname.includes("bllcompras.com") || hostname.includes("bll.org")) return "BLL";
    if (hostname.includes("bnc") || hostname.includes("bolsa nacional")) return "BNC";
    if (hostname.includes("licitanet")) return "Licitanet";
    if (hostname.includes("licitamaisbrasil")) return "Licitamais";
    if (hostname.includes("portaldecompraspublicas")) return "Portal de Compras Públicas";
    if (hostname.includes("m2atecnologia")) return "M2A Tecnologia";
    if (hostname.includes("compras.rj.gov") || hostname.includes("compras.rj")) return "ComprasRJ";
    if (hostname.includes("comprasgovernamentais") || hostname.includes("comprasnet")) return "ComprasGov";
    if (hostname.includes("licitacao") && hostname.endsWith(".com.br")) return "Portal Municipal";
    if (hostname.includes("compras.") && hostname.includes(".gov")) {
      // Generic state portal: extract state from subdomain
      const match = hostname.match(/compras\.([a-z]{2})\.gov/);
      if (match) return `Compras${match[1].toUpperCase()}`;
      return "Portal Estadual";
    }
    if (hostname.includes("pncp.gov")) return null; // PNCP is default
    // Skip generic prefixes like "www"
    const hostnameParts = hostname.split(".");
    for (const part of hostnameParts) {
      if (part && part.length >= 4 && part !== "www" && part !== "http" && part !== "https") {
        return part.charAt(0).toUpperCase() + part.slice(1);
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Lista de portais estaduais conhecidos para verificação rápida.
 */
export const KNOWN_PORTALS = [
  "ComprasMG",
  "ComprasBA",
  "ComprasRS",
  "BLL",
  "BNC",
  "Licitanet",
  "Licitamais",
  "Portal de Compras Públicas",
  "M2A Tecnologia",
  "ComprasRJ",
  "ComprasGov",
  "Portal Estadual",
  "Portal Municipal"
] as const;