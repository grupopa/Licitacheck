"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FactualAnalysisScreen } from "@/components/analyses/factual-analysis-screen";
import { OpportunityAssistantSection } from "@/components/opportunities/opportunity-assistant-section";
import type { AnalysisDetailView } from "@/types/view-models";

interface OpportunityDetailTabsProps {
  analysis: AnalysisDetailView;
  professionalReport: Record<string, any> | null;
  documentUnavailableMessage: string | null;
  documentPreparationState: string | null;
  agency: string;
  object: string;
  modality?: string | null | undefined;
  estimatedValue: string | null;
  sessionDate?: string | null | undefined;
  defaultTab: string;
}

export function OpportunityDetailTabs({
  analysis,
  professionalReport,
  documentUnavailableMessage,
  documentPreparationState,
  agency,
  object,
  modality,
  estimatedValue,
  sessionDate,
  defaultTab,
}: OpportunityDetailTabsProps) {
  const hasReport = Boolean(professionalReport);

  return (
    <Tabs defaultValue={defaultTab} className="w-full">
      <TabsList className="grid w-full" style={{ gridTemplateColumns: hasReport ? "1fr 1fr" : "1fr" }}>
        <TabsTrigger value="relatorio">Relatório IA</TabsTrigger>
        {hasReport ? <TabsTrigger value="assistente">Assistente</TabsTrigger> : null}
      </TabsList>

      <TabsContent value="relatorio" className="mt-4">
        <FactualAnalysisScreen
          analysis={analysis}
          professionalReport={professionalReport}
          documentUnavailableMessage={documentUnavailableMessage}
          documentPreparationState={documentPreparationState}
        />
      </TabsContent>

      {hasReport ? (
        <TabsContent value="assistente" className="mt-4">
          <OpportunityAssistantSection
            analysisId={analysis.id}
            agency={agency}
            object={object}
            modality={modality ?? null}
            estimatedValue={estimatedValue}
            sessionDate={sessionDate ?? null}
          />
        </TabsContent>
      ) : null}
    </Tabs>
  );
}