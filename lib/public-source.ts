export type PublicSourceKey = "PNCP" | "CEIS_CNEP" | "TCU" | "SICAF";

export type PublicSourceMode = "official_auto" | "assisted";

export type PublicSourceLink = {
  label: string;
  url: string;
};

export type PublicSourceConfig = {
  mode: PublicSourceMode;
  modeLabel: string;
  modeVariant: "success" | "warning";
  portalLabel: string;
  queryHint: string;
  evidenceHint: string;
  links: PublicSourceLink[];
};

const PUBLIC_SOURCE_CONFIG: Record<PublicSourceKey, PublicSourceConfig> = {
  PNCP: {
    mode: "official_auto",
    modeLabel: "Oficial automático",
    modeVariant: "success",
    portalLabel: "Compras.gov.br / PNCP",
    queryHint:
      "Consulta executada automaticamente em base pública oficial do ecossistema Compras.gov.br.",
    evidenceHint:
      "Se precisar complementar a diligência, registre print, PDF ou nota interna na área de evidências do caso.",
    links: [
      {
        label: "Abrir portal oficial",
        url: "https://www.gov.br/pncp/pt-br"
      }
    ]
  },
  CEIS_CNEP: {
    mode: "official_auto",
    modeLabel: "Oficial automático",
    modeVariant: "success",
    portalLabel: "Portal da Transparência",
    queryHint:
      "Consulta executada automaticamente pela API oficial do Portal da Transparência para CEIS e CNEP.",
    evidenceHint:
      "Se precisar documentar a diligência, anexe exportação, print ou parecer interno na área de evidências do caso.",
    links: [
      {
        label: "Abrir portal oficial",
        url: "https://portaldatransparencia.gov.br/sancoes/consulta?cadastro=1&ordenarPor=nomeSancionado&direcao=asc"
      }
    ]
  },
  TCU: {
    mode: "official_auto",
    modeLabel: "Oficial automático",
    modeVariant: "success",
    portalLabel: "Certidões APF / TCU",
    queryHint:
      "Consulta executada automaticamente a partir do endpoint público usado pela própria página oficial do TCU.",
    evidenceHint:
      "Se quiser documentar a diligência com prova adicional, anexe o PDF ou a captura do resultado em Documentos > Proposta / catálogo / evidências.",
    links: [
      {
        label: "Abrir certidões TCU",
        url: "https://certidoes-apf.apps.tcu.gov.br/"
      },
      {
        label: "Ver serviço oficial",
        url: "https://portal.tcu.gov.br/carta-de-servicos/certidoes/consulta-situacao-"
      }
    ]
  },
  SICAF: {
    mode: "assisted",
    modeLabel: "Consulta assistida",
    modeVariant: "warning",
    portalLabel: "SICAF / Compras.gov.br",
    queryHint:
      "As consultas públicas do SICAF exigem interação humana no portal oficial e podem requerer captcha ou autenticação adicional.",
    evidenceHint:
      "Após a diligência manual, anexe o CRC, a consulta de restrição ou a captura do resultado em Documentos > Proposta / catálogo / evidências.",
    links: [
      {
        label: "Abrir restrição SICAF",
        url: "https://www3.comprasnet.gov.br/sicaf-web/public/pages/consultas/consultarRestricaoContratarAdministracaoPublica.jsf"
      },
      {
        label: "Abrir CRC SICAF",
        url: "https://www3.comprasnet.gov.br/sicaf-web/public/pages/consultas/consultarCRC.jsf"
      }
    ]
  }
};

export function getPublicSourceConfig(source: PublicSourceKey) {
  return PUBLIC_SOURCE_CONFIG[source];
}
