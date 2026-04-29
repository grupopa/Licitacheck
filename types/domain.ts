import type {
  Analysis,
  AnalysisKind,
  CompanyCheck,
  ComplianceStatus,
  DocumentCategory,
  ExtractedRequirement,
  EditalParsedDocument,
  GeneratedReport,
  OpportunityAssessment,
  PublicSourceCheck,
  RequirementMatch,
  UploadedDocument
} from "@prisma/client";

export type RequirementWithMatch = ExtractedRequirement & {
  requirementMatch: RequirementMatch | null;
};

export type UploadedDocumentWithoutText = Omit<UploadedDocument, "extractedText"> & {
  extractedText?: string | null;
};

export type AnalysisDetail = Analysis & {
  companyCheck: CompanyCheck | null;
  opportunityAssessment: OpportunityAssessment | null;
  publicSourceChecks: PublicSourceCheck[];
  uploadedDocuments: UploadedDocumentWithoutText[];
  extractedRequirements: RequirementWithMatch[];
  generatedReports: GeneratedReport[];
  editalParsedDocuments?: EditalParsedDocument[];
};

export type DashboardSnapshot = {
  totalAnalyses: number;
  pendingReviews: number;
  reportsGenerated: number;
  recentAnalyses: Array<{
    id: string;
    kind: AnalysisKind;
    caseName: string;
    agency: string;
    editalNumber: string;
    overallRisk: string;
    status: string;
    sessionDate: Date;
    competitorCnpj: string | null;
    companyName?: string;
    procurementObject?: string;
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
