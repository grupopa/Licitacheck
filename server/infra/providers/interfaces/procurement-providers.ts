import type { SourceStatus, SourceType } from "@prisma/client";

export type PublicSourceResult = {
  source: SourceType;
  status: SourceStatus;
  summary: string;
  findings: string[];
  details: Record<string, unknown>;
};

export type CompanyProfileResult = {
  cnpj: string;
  companyName: string;
  tradeName?: string;
  legalNature?: string;
  primaryActivity?: string;
  registrationStatus?: string;
  address?: string;
  riskSummary?: string;
  redFlags: string[];
};

export interface PncpProvider {
  getCompanyProfile(cnpj: string): Promise<CompanyProfileResult | null>;
  getCompanyHistory(cnpj: string): Promise<PublicSourceResult>;
}

export interface CeisCnepProvider {
  getSanctions(cnpj: string): Promise<PublicSourceResult>;
}

export interface TcuProvider {
  getRestrictions(cnpj: string): Promise<PublicSourceResult>;
}

export interface SicafProvider {
  getRegistrationStatus(cnpj: string): Promise<PublicSourceResult>;
}

export type ProcurementProviderRegistry = {
  pncpProvider: PncpProvider;
  ceisCnepProvider: CeisCnepProvider;
  tcuProvider: TcuProvider;
  sicafProvider: SicafProvider;
};
