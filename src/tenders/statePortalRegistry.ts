/**
 * State Portal Registry — all 27 Brazilian state procurement portals.
 *
 * Each entry defines the portal's URL, expected connector type,
 * priority, and implementation status.
 */

import type { StatePortalEntry } from "./types";

export const STATE_PORTAL_REGISTRY: StatePortalEntry[] = [
  {
    uf: "AC",
    name: "Portal de Licitações do Governo do Acre",
    baseUrl: "https://licitacao.ac.gov.br/",
    type: "hybrid",
    priority: "media",
    enabled: false,
    notes: "Requires browser for dynamic content"
  },
  {
    uf: "AL",
    name: "Portal da Transparência de Alagoas",
    baseUrl: "https://transparencia.al.gov.br/portal/licitacoes-e-contratos",
    type: "api",
    priority: "alta",
    enabled: true,
    notes: "Verificar API JSON pública do portal"
  },
  {
    uf: "AP",
    name: "Compras Amapá / SIGA",
    baseUrl: "https://compras.portal.ap.gov.br/",
    type: "browser",
    priority: "media",
    enabled: false
  },
  {
    uf: "AM",
    name: "e-Compras Amazonas",
    baseUrl: "https://www.e-compras.am.gov.br/publico/",
    type: "hybrid",
    priority: "alta",
    enabled: false
  },
  {
    uf: "BA",
    name: "Comprasnet Bahia",
    baseUrl: "https://www.comprasnet.ba.gov.br/",
    type: "html",
    priority: "alta",
    enabled: false
  },
  {
    uf: "CE",
    name: "Portal Compras Ceará",
    baseUrl: "https://www.portalcompras.ce.gov.br/",
    type: "browser",
    priority: "media",
    enabled: false
  },
  {
    uf: "DF",
    name: "Portal de Compras DF",
    baseUrl: "https://portal.compras.df.gov.br/",
    type: "hybrid",
    priority: "media",
    enabled: false
  },
  {
    uf: "ES",
    name: "Portal de Compras ES",
    baseUrl: "https://compras.es.gov.br/",
    type: "browser",
    priority: "media",
    enabled: false
  },
  {
    uf: "GO",
    name: "SISLOG Goiás",
    baseUrl: "https://sislog.go.gov.br/",
    type: "browser",
    priority: "media",
    enabled: false
  },
  {
    uf: "MA",
    name: "Portal de Compras Maranhão",
    baseUrl: "https://www.compras.ma.gov.br/",
    type: "hybrid",
    priority: "media",
    enabled: false
  },
  {
    uf: "MT",
    name: "SIAG Mato Grosso",
    baseUrl: "https://aquisicoes.seplag.mt.gov.br/",
    type: "html",
    priority: "alta",
    enabled: true,
    notes: "Portal de aquisições com listagem pública"
  },
  {
    uf: "MS",
    name: "Compras MS",
    baseUrl: "https://www.compras.ms.gov.br/",
    type: "browser",
    priority: "media",
    enabled: false
  },
  {
    uf: "MG",
    name: "Compras MG",
    baseUrl: "https://compras.mg.gov.br/",
    type: "browser",
    priority: "alta",
    enabled: false,
    notes: "Muito importante para oportunidades ambientais/minerárias"
  },
  {
    uf: "PA",
    name: "Compras Pará",
    baseUrl: "https://www.compraspara.pa.gov.br/",
    type: "html",
    priority: "alta",
    enabled: false
  },
  {
    uf: "PB",
    name: "Central de Compras Paraíba",
    baseUrl: "https://centraldecompras.pb.gov.br/",
    type: "html",
    priority: "alta",
    enabled: false
  },
  {
    uf: "PR",
    name: "Compras Paraná / GMS",
    baseUrl: "https://www.administracao.pr.gov.br/Compras/Pagina/Compras-Parana-Consulta-de-Editais-e-Licitacoes",
    type: "browser",
    priority: "media",
    enabled: false
  },
  {
    uf: "PE",
    name: "PE-Integrado",
    baseUrl: "https://peintegrado.pe.gov.br/",
    type: "hybrid",
    priority: "alta",
    enabled: false
  },
  {
    uf: "PI",
    name: "Central de Compras SEAD-PI",
    baseUrl: "https://centraldecompras.sead.pi.gov.br/",
    type: "hybrid",
    priority: "media",
    enabled: false
  },
  {
    uf: "RJ",
    name: "SIGA-RJ / Portal de Compras RJ",
    baseUrl: "https://www.rj.gov.br/servico/acessar-portal-de-compras-siga1440",
    type: "browser",
    priority: "media",
    enabled: false
  },
  {
    uf: "RN",
    name: "Portal de Compras RN",
    baseUrl: "https://www.compras.rn.gov.br/",
    type: "browser",
    priority: "media",
    enabled: false
  },
  {
    uf: "RS",
    name: "CELIC-RS / Compras RS",
    baseUrl: "https://www.celic.rs.gov.br/",
    type: "hybrid",
    priority: "alta",
    enabled: false
  },
  {
    uf: "RO",
    name: "SUPEL Rondônia",
    baseUrl: "https://rondonia.ro.gov.br/supel/",
    type: "html",
    priority: "alta",
    enabled: true,
    notes: "Portal com publicações de licitações"
  },
  {
    uf: "RR",
    name: "SELC Roraima",
    baseUrl: "https://selc.rr.gov.br/",
    type: "hybrid",
    priority: "media",
    enabled: false
  },
  {
    uf: "SC",
    name: "Portal de Compras Santa Catarina",
    baseUrl: "https://sistemas.sc.gov.br/sea/portaldecompras/processos_publicados_portal.asp",
    type: "html",
    priority: "alta",
    enabled: true,
    notes: "Excelente para scraping, tem página de processos publicados com paginação"
  },
  {
    uf: "SP",
    name: "BEC-SP / Compras SP",
    baseUrl: "https://www.bec.sp.gov.br/",
    type: "browser",
    priority: "alta",
    enabled: false
  },
  {
    uf: "SE",
    name: "ComprasNet Sergipe",
    baseUrl: "https://www.comprasnet.se.gov.br/",
    type: "hybrid",
    priority: "media",
    enabled: false
  },
  {
    uf: "TO",
    name: "Portal de Compras Tocantins",
    baseUrl: "https://portaldecompras.to.gov.br/",
    type: "hybrid",
    priority: "media",
    enabled: false
  }
];

/**
 * Get portal entry by UF code.
 */
export function getPortalByUf(uf: string): StatePortalEntry | undefined {
  return STATE_PORTAL_REGISTRY.find((p) => p.uf === uf.toUpperCase());
}

/**
 * Get all enabled portals.
 */
export function getEnabledPortals(): StatePortalEntry[] {
  return STATE_PORTAL_REGISTRY.filter((p) => p.enabled);
}

/**
 * Get all UF codes in the registry.
 */
export function getAllUfs(): string[] {
  return STATE_PORTAL_REGISTRY.map((p) => p.uf);
}
