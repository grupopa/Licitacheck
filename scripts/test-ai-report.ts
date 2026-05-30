import { adaptAiLabProfessionalReportToReportInsight } from "../server/services/ai/ai-lab-client";

const mockResult = {
  pdfAvailable: true,
  professionalReport: {
    conclusao_executiva: { resumo: "Muito bom", recomendacao: "Participar" },
    dados_principais: { orgao: "Prefeitura", valor: "10.000" },
    habilitacao_exigida: ["Atestado", "Balanço"],
  }
};

const insight = adaptAiLabProfessionalReportToReportInsight(mockResult as any, "123");
console.log(insight.fullReport);
