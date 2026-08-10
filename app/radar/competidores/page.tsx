import { CompetitorIntelligence } from "@/components/radar/competitor-intelligence";
import { Breadcrumb } from "@/components/navigation/breadcrumb";

export const metadata = {
  title: "Inteligência de Concorrentes | LicitaCheck",
  description: "Analise concorrentes em licitações públicas: histórico de contratos, sanções, dependência do governo e mais.",
};

export default function CompetidoresPage() {
  return (
    <div className="container mx-auto px-4 py-8 max-w-5xl">
      <Breadcrumb
        items={[
          { label: "Radar", href: "/radar" },
          { label: "Concorrentes" }
        ]}
        className="mb-6"
      />
      <div className="mb-6">
        <h1 className="text-2xl font-bold">🔍 Inteligência de Concorrentes</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Pesquise por CNPJ e descubra o histórico completo de participação em licitações, contratos, sanções e perfil de competitividade.
        </p>
      </div>

      <CompetitorIntelligence />

      <div className="mt-8 p-4 rounded-lg border border-blue-500/30 bg-blue-500/10">
        <h3 className="text-sm font-semibold mb-2">💡 Fontes de dados</h3>
        <ul className="text-xs text-muted-foreground space-y-1">
          <li>• <strong>Contratos públicos:</strong> AI Lab (PNCP integrado)</li>
          <li>• <strong>Sanções CEIS/CNEP:</strong> Portal da Transparência</li>
          <li>• <strong>Sanções TCU:</strong> Lista de Licitantes Inidôneos</li>
          <li>• <strong>Setores e dependência:</strong> Cálculo automático baseado em histórico</li>
        </ul>
      </div>
    </div>
  );
}