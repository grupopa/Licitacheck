export type FraudSeverity = "critical" | "high" | "medium" | "low";

export type FraudFactorType =
  | "shared_address"
  | "shared_phone"
  | "shared_email"
  | "consecutive_wins"
  | "suspicious_rotation"
  | "same_legal_rep"
  | "recent_registration"
  | "suspicious_cnae_mismatch"
  | "sanctioned_entity"
  | "shell_company_signal"
  | "cartel_pattern"
  | "abnormal_bid_cluster";

export interface FraudFactor {
  type: FraudFactorType;
  severity: FraudSeverity;
  description: string;
  evidence: string[];
  confidence: number;
}

export interface CompanySnapshot {
  cnpj: string;
  companyName: string;
  tradeName?: string;
  address?: string;
  phone?: string;
  email?: string;
  legalRepresentative?: string;
  primaryActivity?: string;
  registrationStatus?: string;
  registrationDate?: string;
  capitalSocial?: number;
  cnaeCodes?: string[];
}

export interface BidHistory {
  opportunityId: string;
  agencyCnpj: string;
  agencyName?: string;
  modalidade: string;
  value: number;
  date: string;
  winnerCnpj?: string;
  items?: { description: string; value: number }[];
}

export interface FraudCheckInput {
  targetCompany: CompanySnapshot;
  relatedCompanies?: CompanySnapshot[];
  bidHistory?: BidHistory[];
  publicSourceFindings?: {
    source: string;
    status: string;
    summary: string;
  }[];
}

export interface CartelDetection {
  detected: boolean;
  confidence: number;
  factors: FraudFactor[];
  involvedCompanies: string[];
  pattern?: string;
}

export interface ShellCompanyDetection {
  detected: boolean;
  confidence: number;
  factors: FraudFactor[];
  signals: string[];
}

export interface FraudCheckResult {
  overallRiskScore: number;
  overallSeverity: FraudSeverity;
  cartel: CartelDetection;
  shellCompany: ShellCompanyDetection;
  factors: FraudFactor[];
  recommendations: string[];
}
