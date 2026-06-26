/**
 * MA Compras Connector — Maranhão state procurement platform.
 *
 * Uses the shared Compras Manager connector implementation.
 */

import { ComprasManagerConnector } from "./comprasManagerConnector";

const BASE_URL = "https://app2-compras.compras.ma.gov.br/pesquisa";
const API_URL = "https://api-manager-compras.compras.ma.gov.br/auction-notice/doSearchAuctionNotice";

export class MaComprasConnector extends ComprasManagerConnector {
  constructor() {
    super({
      id: "ma",
      name: "Portal de Compras Maranhão",
      uf: "MA",
      baseUrl: BASE_URL,
      apiUrl: API_URL,
      referer: "https://app2-compras.compras.ma.gov.br/",
      defaultOrgao: "Portal de Compras Maranhão",
      loggerId: "ma"
    });
  }
}

export const maComprasConnector = new MaComprasConnector();