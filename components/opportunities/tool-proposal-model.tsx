"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, FileText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AnalysisAssistantResult } from "@/types/assistant";

type ProposalOpportunityOption = {
  analysisId: string;
  caseName: string;
  agency: string;
};

type AssistantApiError = {
  error?: string;
  message?: string;
};

export function ToolProposalModel({
  opportunities
}: {
  opportunities: ProposalOpportunityOption[];
}) {
  const [analysisId, setAnalysisId] = useState(opportunities[0]?.analysisId ?? "");
  const [question, setQuestion] = useState(
    "Monte uma proposta executiva para este edital com escopo, premissas, riscos, cronograma e checklist final."
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisAssistantResult | null>(null);
  const [showProposalData, setShowProposalData] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [companyCnpj, setCompanyCnpj] = useState("");
  const [companyAddress, setCompanyAddress] = useState("");
  const [proposalHeader, setProposalHeader] = useState("PROPOSTA COMERCIAL");
  const [contactBlock, setContactBlock] = useState("");
  const [bankData, setBankData] = useState("");
  const [declarations, setDeclarations] = useState("");
  const [logoFileName, setLogoFileName] = useState<string | null>(null);

  const selected = opportunities.find((item) => item.analysisId === analysisId) ?? null;

  async function generateProposal() {
    if (!analysisId) {
      setError("Selecione uma licitacao para gerar proposta.");
      return;
    }

    setIsGenerating(true);
    setError(null);

    const proposalDataLines = [
      `Cabecalho da proposta: ${proposalHeader.trim() || "PROPOSTA COMERCIAL"}`,
      `Empresa: ${companyName.trim() || "Nao informado"}`,
      `CNPJ: ${companyCnpj.trim() || "Nao informado"}`,
      `Endereco: ${companyAddress.trim() || "Nao informado"}`,
      `Contato: ${contactBlock.trim() || "Nao informado"}`,
      `Dados bancarios: ${bankData.trim() || "Nao informado"}`,
      `Declaracoes obrigatorias: ${declarations.trim() || "Nao informado"}`,
      `Logo: ${logoFileName ? `arquivo informado (${logoFileName})` : "nao informado"}`
    ].join("\n");
    const mergedQuestion = [
      "Gere proposta de precos em formato de papel timbrado com cabecalho, identificacao da empresa, corpo tecnico/comercial e fechamento formal.",
      "Use os dados estruturais abaixo como base do template:",
      proposalDataLines,
      `Instrucoes complementares do usuario: ${question.trim()}`
    ].join("\n\n");

    try {
      const response = await fetch(`/api/analyses/${analysisId}/assistant`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          question: mergedQuestion,
          mode: "proposal"
        })
      });
      const payload = (await response.json().catch(() => null)) as
        | AnalysisAssistantResult
        | AssistantApiError
        | null;

      if (!response.ok || !payload || !("response" in payload)) {
        const errorMessage =
          (payload && "error" in payload && typeof payload.error === "string" && payload.error) ||
          (payload && "message" in payload && typeof payload.message === "string" && payload.message) ||
          "Falha ao gerar modelo de proposta.";
        setError(errorMessage);
        return;
      }

      setResult(payload);
    } catch {
      setError("Falha de comunicacao ao gerar proposta.");
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 dark:border-[#1E2A44] dark:bg-[#0F172A]">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF] dark:text-[#94A3B8]">
          Modelo de proposta automatica
        </p>
        <p className="mt-2 text-sm text-[#475467] dark:text-[#94A3B8]">
          Gere minuta de proposta com base no contexto real da licitacao selecionada.
        </p>

        <div className="mt-3 grid gap-3">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-[#94A3B8]">
              Licitacao
            </p>
            <select
              value={analysisId}
              onChange={(event) => setAnalysisId(event.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm dark:bg-[#111C31] dark:text-[#E2E8F0]"
            >
              {opportunities.length === 0 ? (
                <option value="">Sem licitacoes disponiveis</option>
              ) : (
                opportunities.map((item) => (
                  <option key={item.analysisId} value={item.analysisId}>
                    {item.caseName}
                  </option>
                ))
              )}
            </select>
            {selected ? (
              <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{selected.agency}</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-[#94A3B8]">
              Instrucoes da proposta
            </p>
            <Input
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Descreva o foco comercial/tecnico da proposta"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowProposalData((current) => !current)}
            >
              {showProposalData ? "Ocultar dados da proposta" : "Adicionar dados da proposta"}
            </Button>
          </div>

          {showProposalData ? (
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 dark:border-[#1E2A44] dark:bg-[#111C31]">
              <p className="text-sm font-semibold text-[#0B0F1A] dark:text-[#E2E8F0]">
                Base do papel timbrado e dados empresariais
              </p>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <Input
                  value={proposalHeader}
                  onChange={(event) => setProposalHeader(event.target.value)}
                  placeholder="Cabecalho da proposta"
                />
                <Input
                  value={companyName}
                  onChange={(event) => setCompanyName(event.target.value)}
                  placeholder="Razao social"
                />
                <Input
                  value={companyCnpj}
                  onChange={(event) => setCompanyCnpj(event.target.value)}
                  placeholder="CNPJ"
                />
                <Input
                  value={companyAddress}
                  onChange={(event) => setCompanyAddress(event.target.value)}
                  placeholder="Endereco completo"
                />
                <label className="space-y-2 md:col-span-2">
                  <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-[#94A3B8]">
                    Logo da empresa
                  </span>
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.svg,.webp"
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-[#E2E8F0] file:px-2.5 file:py-1.5 file:text-xs file:font-semibold dark:bg-[#0F172A] dark:text-[#E2E8F0] dark:file:bg-[#1E2A44] dark:file:text-[#E2E8F0]"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      setLogoFileName(file?.name ?? null);
                    }}
                  />
                </label>
                <label className="space-y-2 md:col-span-2">
                  <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-[#94A3B8]">
                    Contato e assinatura
                  </span>
                  <textarea
                    className="min-h-[84px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm dark:bg-[#0F172A] dark:text-[#E2E8F0]"
                    value={contactBlock}
                    onChange={(event) => setContactBlock(event.target.value)}
                    placeholder="Nome, cargo, telefone, email e cidade/data"
                  />
                </label>
                <label className="space-y-2 md:col-span-2">
                  <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-[#94A3B8]">
                    Dados bancarios
                  </span>
                  <textarea
                    className="min-h-[84px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm dark:bg-[#0F172A] dark:text-[#E2E8F0]"
                    value={bankData}
                    onChange={(event) => setBankData(event.target.value)}
                    placeholder="Banco, agencia, conta, chave PIX e favorecido"
                  />
                </label>
                <label className="space-y-2 md:col-span-2">
                  <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-[#94A3B8]">
                    Declaracoes
                  </span>
                  <textarea
                    className="min-h-[92px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm dark:bg-[#0F172A] dark:text-[#E2E8F0]"
                    value={declarations}
                    onChange={(event) => setDeclarations(event.target.value)}
                    placeholder="Inclua declaracoes exigidas para o modelo padrao"
                  />
                </label>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button onClick={generateProposal} disabled={isGenerating || !analysisId || question.trim().length < 8}>
              <FileText className="mr-2 h-4 w-4" />
              {isGenerating ? "Gerando..." : "Gerar proposta"}
            </Button>
            {analysisId ? (
              <Button asChild variant="outline">
                <Link href={`/opportunities/${analysisId}`} className="gap-2">
                  Abrir licitacao
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            ) : null}
          </div>
        </div>

        {error ? (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200">
            {error}
          </div>
        ) : null}
      </div>

      {result ? (
        <div className="space-y-3">
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 dark:border-[#1E2A44] dark:bg-[#0F172A]">
            <p className="text-sm font-semibold text-[#0B0F1A] dark:text-[#E2E8F0]">
              {result.response.headline}
            </p>
            <p className="mt-2 text-sm text-[#475467] dark:text-[#94A3B8]">{result.response.summary}</p>
            <p className="mt-2 text-xs text-[#667085] dark:text-[#94A3B8]">
              Provedor: {result.provider} {result.model ? `(${result.model})` : ""}
            </p>
          </div>

          {result.response.proposalDraft ? (
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 dark:border-[#1E2A44] dark:bg-[#0F172A]">
              <p className="text-sm font-semibold text-[#0B0F1A] dark:text-[#E2E8F0]">
                Rascunho de proposta
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#475467] dark:text-[#94A3B8]">
                {result.response.proposalDraft}
              </p>
            </div>
          ) : null}

          {result.response.proposalSections.length > 0 ? (
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 dark:border-[#1E2A44] dark:bg-[#0F172A]">
              <p className="text-sm font-semibold text-[#0B0F1A] dark:text-[#E2E8F0]">
                Secoes recomendadas
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[#475467] dark:text-[#94A3B8]">
                {result.response.proposalSections.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
