"use client";

import type { CSSProperties, ReactNode } from "react";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

type ReportViewportProfile = "compact" | "standard" | "wide" | "ultrawide";

export type ReportMatrixStats = {
  rowCount: number;
  averageRequirementLength: number;
  maxRequirementLength: number;
  averageDocumentLength: number;
  maxDocumentLength: number;
  averageAnalysisLength: number;
  maxAnalysisLength: number;
  averageWarningCount: number;
};

function resolveReportViewportProfile(width: number) {
  if (width >= 1700) {
    return "ultrawide" satisfies ReportViewportProfile;
  }

  if (width >= 1440) {
    return "wide" satisfies ReportViewportProfile;
  }

  if (width >= 1180) {
    return "standard" satisfies ReportViewportProfile;
  }

  return "compact" satisfies ReportViewportProfile;
}

function getViewportStyle(
  profile: ReportViewportProfile,
  matrixStats?: ReportMatrixStats
) {
  const matrixColumns = resolveMatrixColumns(profile, matrixStats);

  return {
    "--report-col-category": `${matrixColumns.category}%`,
    "--report-col-requirement": `${matrixColumns.requirement}%`,
    "--report-col-status": `${matrixColumns.status}%`,
    "--report-col-documents": `${matrixColumns.documents}%`,
    "--report-col-analysis": `${matrixColumns.analysis}%`
  } as CSSProperties;
}

function resolveMatrixColumns(
  profile: ReportViewportProfile,
  matrixStats?: ReportMatrixStats
) {
  const widths =
    profile === "ultrawide"
      ? {
          category: 14,
          requirement: 22,
          status: 10,
          documents: 18,
          analysis: 36
        }
      : profile === "wide"
        ? {
            category: 15,
            requirement: 22,
            status: 11,
            documents: 18,
            analysis: 34
          }
        : profile === "standard"
          ? {
              category: 16,
              requirement: 22,
              status: 12,
              documents: 18,
              analysis: 32
            }
          : {
              category: 17,
              requirement: 22,
              status: 12,
              documents: 18,
              analysis: 31
            };

  if (!matrixStats || matrixStats.rowCount === 0) {
    return widths;
  }

  if (
    matrixStats.averageRequirementLength > 135 ||
    matrixStats.maxRequirementLength > 240
  ) {
    widths.requirement += 3;
    widths.category -= 1;
    widths.status -= 1;
    widths.documents -= 1;
  }

  if (matrixStats.averageDocumentLength > 28 || matrixStats.maxDocumentLength > 72) {
    widths.documents += 3;
    widths.category -= 1;
    widths.status -= 1;
    widths.analysis -= 1;
  }

  if (matrixStats.averageAnalysisLength > 180 || matrixStats.maxAnalysisLength > 320) {
    widths.analysis += 5;
    widths.category -= 1;
    widths.status -= 1;
    widths.documents -= 1;
    widths.requirement -= 2;
  }

  if (matrixStats.averageWarningCount > 1.4) {
    widths.analysis += 1;
    widths.status -= 0.5;
    widths.category -= 0.5;
  }

  const minimums =
    profile === "compact"
      ? {
          category: 13,
          requirement: 20,
          status: 10,
          documents: 15,
          analysis: 26
        }
      : {
          category: 13,
          requirement: 20,
          status: 10,
          documents: 14,
          analysis: 27
        };

  const normalized = normalizeColumns(widths, minimums);

  return {
    category: normalized.category,
    requirement: normalized.requirement,
    status: normalized.status,
    documents: normalized.documents,
    analysis: normalized.analysis
  };
}

function normalizeColumns(
  widths: Record<string, number>,
  minimums: Record<string, number>
) {
  const normalized = { ...widths };

  for (const [key, min] of Object.entries(minimums)) {
    normalized[key] = Math.max(normalized[key], min);
  }

  const total = Object.values(normalized).reduce((sum, value) => sum + value, 0);

  if (Math.abs(total - 100) < 0.001) {
    return normalized;
  }

  const factor = 100 / total;

  for (const key of Object.keys(normalized)) {
    normalized[key] = Number((normalized[key] * factor).toFixed(2));
  }

  const adjustedTotal = Object.values(normalized).reduce((sum, value) => sum + value, 0);
  const delta = Number((100 - adjustedTotal).toFixed(2));

  normalized.analysis = Number((normalized.analysis + delta).toFixed(2));

  return normalized;
}

export function ReportViewportShell({
  children,
  className,
  matrixStats
}: {
  children: ReactNode;
  className?: string;
  matrixStats?: ReportMatrixStats;
}) {
  const [profile, setProfile] = useState<ReportViewportProfile>("standard");

  useEffect(() => {
    const updateProfile = () => {
      const viewportWidth = Math.min(
        window.innerWidth,
        window.screen?.availWidth ?? window.innerWidth
      );

      setProfile(resolveReportViewportProfile(viewportWidth));
    };

    updateProfile();
    window.addEventListener("resize", updateProfile);

    return () => {
      window.removeEventListener("resize", updateProfile);
    };
  }, []);

  return (
    <div
      data-report-viewport={profile}
      className={cn("report-shell", className)}
      style={getViewportStyle(profile, matrixStats)}
    >
      {children}
    </div>
  );
}
