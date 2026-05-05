import { GreetingBanner } from "@/components/dashboard/greeting-banner";
import { KpiGrid } from "@/components/dashboard/kpi-cards";
import { DecisionDonutChart } from "@/components/dashboard/decision-donut-chart";
import { RecommendationList } from "@/components/dashboard/recommendation-list";
import { LicitacoesTable } from "@/components/dashboard/licitacoes-table";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { WorkspacePage } from "@/components/workspace/ops-components";
import { resolveOpportunityDisplaySessionDate } from "@/lib/opportunity-date-display";
import { requireCurrentUser } from "@/server/auth/session";
import { createRouteMemoryCache, getSharedRouteCache, setSharedRouteCache } from "@/server/http/route-cache";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";
import type { RecommendationItem } from "@/components/dashboard/recommendation-list";
import type { LicitacaoRow } from "@/components/dashboard/licitacoes-table";

export const dynamic = "force-dynamic";

type AnalysisItem = Awaited<ReturnType<typeof listOpportunityAnalyses>>[number];

const homeCache = createRouteMemoryCache<AnalysisItem[]>({ maxEntries: 200 });
const homeCacheTtlMs = 30 * 1000;

const MODALITY_MAP: Record<string, string> = {
  PE: "Pregão Eletrônico",
  PP: "Pregão Presencial",
  CP: "Concorrência Pública",
  CC: "Concorrência",
  TP: "Tomada de Preços",
  CV: "Convite",
  DE: "Dispensa Eletrônica",
  DL: "Dispensa de Licitação",
  DI: "Dispensa",
  IN: "Inexigibilidade",
  RDC: "RDC",
  SRP: "SRP",
  RP: "Registro de Preços",
};

function parseModalidade(editalNumber: string | null | undefined): string {
  const raw = editalNumber?.trim() ?? "";
  const match = raw.match(/^([A-Z]{2,3})\s+/);
  if (match?.[1] && MODALITY_MAP[match[1]]) return MODALITY_MAP[match[1]];
  if (match?.[1]) return match[1];
  return "Pregão Eletrônico";
}

function parseNumero(editalNumber: string | null | undefined): string {
  const raw = editalNumber?.trim() ?? "";
  const withoutPrefix = raw.replace(/^[A-Z]{2,3}\s+/, "");
  return withoutPrefix || raw || "—";
}

export default async function HomePage() {
  const user = await requireCurrentUser();

  const cacheKey = `home:v3:${user.id}`;
  const cachedItems = await getSharedRouteCache({ memoryCache: homeCache, key: cacheKey });
  const analyses = cachedItems?.value ?? await listOpportunityAnalyses(user.id).catch(() => undefined);

  if (analyses === undefined) {
    return <DatabaseUnavailableState />;
  }

  if (!cachedItems) {
    void setSharedRouteCache({ memoryCache: homeCache, key: cacheKey, value: analyses, ttlMs: homeCacheTtlMs });
  }

  // KPI counts — 3 categories
  const participar = analyses.filter(
    (a) => a.opportunityAssessment?.executiveStatus === "PRIORIZAR"
  ).length;
  const naoParticipar = analyses.filter(
    (a) => a.opportunityAssessment?.executiveStatus === "NAO_PRIORIZAR"
  ).length;
  // Em Análise = ENTRAR_COM_CAUTELA + sem decisão
  const emAnalise = analyses.filter(
    (a) =>
      a.opportunityAssessment?.executiveStatus === "ENTRAR_COM_CAUTELA" ||
      a.opportunityAssessment?.executiveStatus == null
  ).length;
  const analisadas = analyses.length;

  // Recommendations (last 8)
  const recommendations: RecommendationItem[] = analyses
    .slice(0, 8)
    .map((a) => {
      const s = a.opportunityAssessment?.executiveStatus;
      const badge =
        s === "PRIORIZAR"
          ? "PARTICIPAR"
          : s === "NAO_PRIORIZAR"
            ? "NAO_PARTICIPAR"
            : "EM_ANALISE";
      return {
        id: a.id,
        badge,
        title: a.caseName,
        agency: a.agency ?? "—",
        location: a.opportunityAssessment?.procurementObject?.slice(0, 40) ?? "—",
        value: a.opportunityAssessment?.estimatedTotalValueCents
          ? new Intl.NumberFormat("pt-BR", {
              style: "currency",
              currency: "BRL",
              maximumFractionDigits: 0
            }).format(a.opportunityAssessment.estimatedTotalValueCents / 100)
          : "—"
      };
    });

  // Table (last 10)
  const licitacoes: LicitacaoRow[] = analyses.slice(0, 10).map((a) => {
    const status = a.opportunityAssessment?.executiveStatus;
    const recomendacao =
      status === "PRIORIZAR"
        ? "PARTICIPAR"
        : status === "NAO_PRIORIZAR"
          ? "NAO_PARTICIPAR"
          : "EM_ANALISE";

    return {
      id: a.id,
      modalidade: parseModalidade(a.editalNumber),
      numero: parseNumero(a.editalNumber),
      orgao: a.agency ?? "—",
      objeto: a.opportunityAssessment?.procurementObject ?? a.caseName,
      valorEstimado: a.opportunityAssessment?.estimatedTotalValueCents
        ? new Intl.NumberFormat("pt-BR", {
            style: "currency",
            currency: "BRL",
            maximumFractionDigits: 0
          }).format(a.opportunityAssessment.estimatedTotalValueCents / 100)
        : "—",
      abertura:
        resolveOpportunityDisplaySessionDate(a) ??
        new Date(a.sessionDate).toLocaleDateString("pt-BR"),
      recomendacao
    };
  });

  return (
    <WorkspacePage className="max-w-[1760px] 2xl:max-w-[1880px]">
      <div className="space-y-6 p-6">
        <GreetingBanner
          userName={user.name}
          analisadas={analisadas}
          participar={participar}
          naoParticipar={naoParticipar}
          emAnalise={emAnalise}
        />

        <KpiGrid
          analisadas={analisadas}
          participar={participar}
          naoParticipar={naoParticipar}
          emAnalise={emAnalise}
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-1">
            <DecisionDonutChart participar={participar} naoParticipar={naoParticipar} emAnalise={emAnalise} />
          </div>
          <div className="lg:col-span-2">
            <RecommendationList items={recommendations} />
          </div>
        </div>

        <LicitacoesTable rows={licitacoes} />
      </div>
    </WorkspacePage>
  );
}
