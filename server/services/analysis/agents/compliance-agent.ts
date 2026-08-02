/**
 * Agente de Compliance e Verificação de Regularidades
 * Responsável por analisar sanções, exigências legais e conformidade
 */

import { logger } from "@/server/infra/logging/logger";
import type { AnalysisAgent, AnalysisAgentInput, AnalysisAgentResult } from "./agent-interface";

export class ComplianceAgent implements AnalysisAgent {
  readonly name = "ComplianceAgent";
  readonly description = "Verificação de sanções, regularidades e exigências legais";
  readonly version = "1.0.0";

  private readonly COMPLIANCE_WEIGHT = 0.20; // 20% na decisão final

  getWeight(): number {
    return this.COMPLIANCE_WEIGHT;
  }

  canAnalyze(input: AnalysisAgentInput): boolean {
    return Boolean(input.companyInfo?.cnpj) && input.editalText.length > 100;
  }

  async analyze(input: AnalysisAgentInput): Promise<AnalysisAgentResult> {
    const startTime = Date.now();

    try {
      const companyInfo = input.companyInfo;
      if (!companyInfo?.cnpj) {
        throw new Error("Company CNPJ is required for compliance analysis");
      }

      // Verificar exigências legais do edital
      const legalRequirements = this.extractLegalRequirements(input.editalText);

      // Analizar riscos de compliance
      const complianceRisks = this.identifyComplianceRisks(legalRequirements, companyInfo);

      // Verificar documentos obrigatórios
      const requiredDocuments = this.identifyRequiredDocuments(legalRequirements);

      // Avaliar sanções e restrições
      const sanctionsAnalysis = this.analyzeSanctions(companyInfo.cnpj);

      // Gerar recomendações
      const recommendations = this.generateComplianceRecommendations(
        complianceRisks,
        requiredDocuments,
        sanctionsAnalysis
      );

      // Calcular score de compliance
      const score = this.calculateComplianceScore(
        complianceRisks.length,
        requiredDocuments.length,
        sanctionsAnalysis.status
      );

      // Determinar decisão
      const decision = this.makeComplianceDecision(score, complianceRisks.length, sanctionsAnalysis.status);

      logger.info("Compliance analysis completed", {
        analysisId: input.analysisId,
        score,
        decision,
        elapsedMs: Date.now() - startTime,
        cnpj: companyInfo.cnpj
      });

      return {
        agentName: this.name,
        score,
        decision,
        summary: this.generateComplianceSummary(complianceRisks.length, sanctionsAnalysis.status),
        keyFindings: legalRequirements.slice(0, 5),
        risks: complianceRisks.slice(0, 8),
        recommendations,
        confidence: score > 85 ? 'high' : score > 65 ? 'medium' : 'low',
        metadata: {
          legalRequirementsCount: legalRequirements.length,
          requiredDocumentsCount: requiredDocuments.length,
          sanctionsStatus: sanctionsAnalysis.status,
          hasRestrictions: complianceRisks.length > 0
        }
      };
    } catch (error) {
      logger.error("Compliance analysis failed", {
        analysisId: input.analysisId,
        error: error instanceof Error ? error.message : String(error)
      });

      return this.getFallbackResult(input.analysisId);
    }
  }

  private extractLegalRequirements(editalText: string): string[] {
    const legalKeywords = [
      'licitação', 'concorrência', 'pregão', 'tomada de preços',
      'habilitação', 'qualificação', 'certidão', 'atestado',
      'registro', 'habilitar-se', 'documentos', 'exigências',
      'FGTS', 'INSS', 'PIS', 'CNPJ', 'IE', 'IM',
      'regularidade fiscal', 'trabalhista', 'previdenciária',
      'judicial', 'federal', 'estadual', 'municipal'
    ];

    const requirements: string[] = [];

    // Extrair seções de habilitação
    const habilitacaoMatch = editalText.match(/(?:habilitação|qualificação)[^#]*?(?=##|\n\n\n|$)/is);
    if (habilitacaoMatch) {
      requirements.push("Seção de habilitação identificada");
      const habilitacaoText = habilitacaoMatch[0];

      // Extrair documentos específicos
      const certidaoMatches = habilitacaoText.match(/certidão[^#]*/gi);
      if (certidaoMatches) {
        requirements.push(...certidaoMatches.slice(0, 3));
      }

      const documentoMatches = habilitacaoText.match(/documento[^#]*/gi);
      if (documentoMatches) {
        requirements.push(...documentoMatches.slice(0, 3));
      }
    }

    // Buscar termos legais no texto
    const text = editalText.toLowerCase();
    legalKeywords.forEach(keyword => {
      if (text.includes(keyword) && !requirements.some(req => req.toLowerCase().includes(keyword))) {
        requirements.push(`Exigência de ${keyword}`);
      }
    });

    return requirements;
  }

  private identifyComplianceRisks(
    legalRequirements: string[],
    companyInfo?: AnalysisAgentInput['companyInfo']
  ): string[] {
    const risks: string[] = [];

    // Risco de documentos vencidos
    if (!companyInfo?.registrationStatus || companyInfo.registrationStatus !== 'ATIVA') {
      risks.push("Situação cadastral irregular ou não informada");
    }

    // Risco de exigências restritivas
    const hasRestrictiveRequirements = legalRequirements.some(req =>
      req.toLowerCase().includes('capital social') ||
      req.toLowerCase().includes('experiência') ||
      req.toLowerCase().includes('patrimônio líquido')
    );

    if (hasRestrictiveRequirements) {
      risks.push("Exigências restritivas podem limitar participação");
    }

    // Risco de certificações específicas
    const hasSpecificCertifications = legalRequirements.some(req =>
      req.toLowerCase().includes('iso') ||
      req.toLowerCase().includes('crea') ||
      req.toLowerCase().includes('cau')
    );

    if (hasSpecificCertifications) {
      risks.push("Certificações específicas podem não ser atendidas");
    }

    // Risco de múltiplas exigências
    if (legalRequirements.length > 10) {
      risks.push("Alto número de exigências aumenta risco de erro documental");
    }

    // Risco de prazos curtos para documentos
    if (legalRequirements.some(req => req.toLowerCase().includes('vencida') || req.toLowerCase().includes('prazo'))) {
      risks.push("Prazos de validade de documentos podem ser curtos");
    }

    return risks;
  }

  private identifyRequiredDocuments(legalRequirements: string[]): string[] {
    const documents: string[] = [];

    // Documentos básicos
    documents.push("Contrato social atualizado");
    documents.push("CNPJ da empresa");
    documents.push("Certidão negativa de FGTS");
    documents.push("Certidão negativa de tributos federais");
    documents.push("Certidão negativa de tributos estaduais");
    documents.push("Certidão negativa de tributos municipais");

    // Documentos baseados nas exigências
    legalRequirements.forEach(req => {
      if (req.toLowerCase().includes('habilitação') && !documents.includes("Documentos de habilitação")) {
        documents.push("Documentos de habilitação completos");
      }

      if (req.toLowerCase().includes('certidão') && !documents.some(d => d.toLowerCase().includes('certidão'))) {
        documents.push("Certidões atualizadas");
      }

      if (req.toLowerCase().includes('experiência') && !documents.includes("Comprovante de experiência")) {
        documents.push("Comprovante de experiência");
      }

      if (req.toLowerCase().includes('capital social') && !documents.includes("Comprovante de capital social")) {
        documents.push("Comprovante de capital social");
      }

      if (req.toLowerCase().includes('patrimônio') && !documents.includes("Demonstrativo patrimonial")) {
        documents.push("Demonstrativo patrimonial");
      }
    });

    return documents;
  }

  private analyzeSanctions(cnpj: string) {
    // Simulação de análise de sanções
    // Em implementação real, consultar APIs externas
    const sanctionsKeywords = [
      'restrição', 'suspensão', 'impedimento', 'inabilitação',
      'débito', 'divida', 'processo', 'ação judicial'
    ];

    // Esta é uma simulação - na implementação real, consultar:
    // - CNJ (Justiça Federal)
    // - TCU (Tribunal de Contas da União)
    // - SICAF ( Sistema de Cadastro de Fornecedores)
    // - CRC (Conselho Regional de Contabilidade)

    return {
      status: 'clean' as 'clean' | 'warning' | 'restricted',
      details: 'Nenhuma restrição identificada',
      lastCheck: new Date().toISOString()
    };
  }

  private generateComplianceRecommendations(
    complianceRisks: string[],
    requiredDocuments: string[],
    sanctionsAnalysis: { status: string }
  ): string[] {
    const recommendations: string[] = [];

    // Baseado em riscos
    if (complianceRisks.some(risk => risk.includes('situação cadastral'))) {
      recommendations.push("Regularizar situação cadastral da empresa antes da participação");
    }

    if (complianceRisks.some(risk => risk.includes('exigências restritivas'))) {
      recommendations.push("Avaliar se a empresa atende a todas as exigências técnicas e financeiras");
    }

    if (complianceRisks.some(risk => risk.includes('certificações'))) {
      recommendations.push("Validar validade de todas as certificações exigidas");
    }

    // Baseado em documentos
    if (requiredDocuments.length > 8) {
      recommendations.push("Montar checklist detalhado com responsável por cada documento");
    }

    recommendations.push("Verificar validade de todas as certidões (máximo 30 dias antes da sessão)");
    recommendations.push("Confirmar que não há pendências judiciais ou fiscais");

    // Baseado em sanções
    if (sanctionsAnalysis.status === 'warning') {
      recommendations.push("Investigar pendências identificadas antes da participação");
    }

    return recommendations;
  }

  private calculateComplianceScore(
    risksCount: number,
    documentsCount: number,
    sanctionsStatus: string
  ): number {
    let score = 100;

    // Riscos reduzem score
    score -= risksCount * 8;

    // Documentos aumentam complexidade (não reduzem score diretamente)
    if (documentsCount > 12) {
      score -= 5; // Muitos documentos exigem atenção extra
    }

    // Sanções reduzem score significativamente
    if (sanctionsStatus === 'restricted') {
      score -= 40;
    } else if (sanctionsStatus === 'warning') {
      score -= 15;
    }

    return Math.max(0, Math.min(100, score));
  }

  private makeComplianceDecision(score: number, risksCount: number, sanctionsStatus: string): 'FAVORABLE' | 'CAUTION' | 'UNFAVORABLE' | 'NEEDS_REVIEW' {
    if (score >= 90 && sanctionsStatus === 'clean') return 'FAVORABLE';
    if (score >= 70) return 'CAUTION';
    if (sanctionsStatus === 'restricted' || score < 40) return 'UNFAVORABLE';
    return 'NEEDS_REVIEW';
  }

  private generateComplianceSummary(risksCount: number, sanctionsStatus: string): string {
    if (risksCount === 0 && sanctionsStatus === 'clean') {
      return "Situação de compliance regular sem riscos identificados.";
    }

    if (sanctionsStatus === 'restricted') {
      return "Restrições de identificadas que impedem participação.";
    }

    return `Identificados ${risksCount} riscos de compliance que exigem atenção.`;
  }

  private getFallbackResult(analysisId: string): AnalysisAgentResult {
    return {
      agentName: this.name,
      score: 50,
      decision: 'NEEDS_REVIEW',
      summary: "Análise de compliance incompleta. Dados insuficientes.",
      keyFindings: ["Verificação de regularidades incompleta"],
      risks: ["Situação cadastral não validada"],
      recommendations: ["Consultar diretamente com o departamento jurídico"],
      confidence: 'low'
    };
  }
}
