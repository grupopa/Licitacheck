import type {
  Analysis,
  CompanyCheck,
  ComplianceStatus,
  DocumentCategory,
  ExtractedRequirement,
  GeneratedReport,
  PublicSourceCheck,
  RequirementMatch,
  UploadedDocument
} from "@prisma/client";

export type RequirementWithMatch = ExtractedRequirement & {
  requirementMatch: RequirementMatch | null;
};

export type AnalysisDetail = Analysis & {
  companyCheck: CompanyCheck | null;
  publicSourceChecks: PublicSourceCheck[];
  uploadedDocuments: UploadedDocument[];
  extractedRequirements: RequirementWithMatch[];
  generatedReports: GeneratedReport[];
};

export type DashboardSnapshot = {
  totalAnalyses: number;
  pendingReviews: number;
  reportsGenerated: number;
  recentAnalyses: Array<{
    id: string;
    caseName: string;
    agency: string;
    editalNumber: string;
    overallRisk: string;
    status: string;
    sessionDate: Date;
    competitorCnpj: string;
    companyName?: string;
  }>;
};

export type DocumentClassificationResult = {
  category: DocumentCategory;
  confidence: number;
  notes: string[];
  issueDate?: Date;
  expiryDate?: Date;
};

export type ComplianceEvaluation = {
  requirementId: string;
  status: ComplianceStatus;
  matchedDocumentIds: string[];
  explanation: string;
  confidenceScore: number;
  warnings: string[];
};
