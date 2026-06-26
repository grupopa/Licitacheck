/**
 * Licitar Digital Connector.
 *
 * Reuses the shared Compras Manager integration used by similar portals.
 */

import { ComprasManagerConnector } from "./comprasManagerConnector";

const BASE_URL = "https://app2.licitardigital.com.br/pesquisa";
const API_URL = "https://api-manager-compras.licitardigital.com.br/auction-notice/doSearchAuctionNotice";

export class LicitarDigitalConnector extends ComprasManagerConnector {
  constructor() {
    super({
      id: "licitardigital",
      name: "Licitar Digital",
      baseUrl: BASE_URL,
      apiUrl: API_URL,
      referer: "https://app2.licitardigital.com.br/",
      defaultOrgao: "Licitar Digital",
      loggerId: "licitardigital"
    });
  }
}

export const licitarDigitalConnector = new LicitarDigitalConnector();
