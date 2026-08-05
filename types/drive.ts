import type { DocumentBucket, DocumentCategory, ExtractionStatus } from "@prisma/client";

export type DriveAnalysisFileItem = {
  source: "analysis";
  id: string;
  originalName: string;
  storagePath: string;
  mimeType: string;
  bucket: DocumentBucket;
  category: DocumentCategory;
  extractionStatus: ExtractionStatus;
  classificationConfidence: number;
  fileSizeBytes: number;
  uploadedAt: string;
  opportunityTitle: string | null;
};

export type DriveQualificationFileItem = {
  source: "qualification";
  id: string;
  originalName: string;
  storagePath: string;
  mimeType: string;
  bucket: DocumentBucket;
  category: DocumentCategory;
  fileSizeBytes: number;
  uploadedAt: string;
  opportunityTitle: null;
};

export type DriveFileItem = DriveAnalysisFileItem | DriveQualificationFileItem;

export type DriveFilters = {
  search?: string;
  bucket?: DocumentBucket;
  category?: DocumentCategory;
  extractionStatus?: ExtractionStatus;
  source?: "analysis" | "qualification";
};

export type DriveUploadInput = {
  file: File;
  bucket: DocumentBucket;
  category?: DocumentCategory;
};
