export const DEFAULT_SITE_SETTINGS = {
  marketingHeroTitle: "Decida melhor onde entrar e como reagir em licitacoes publicas",
  marketingHeroSubtitle:
    "Combine diligencia do concorrente, upload de edital com leitura automatica para participacao, historico real do PNCP e relatorios executivos em um unico fluxo operacional.",
  marketingHighlights: [
    "Consulta oficial por CNPJ com PNCP, CEIS/CNEP e TCU",
    "Envio de edital e termo com leitura automatica de itens, lotes, habilitacao e sinais de impugnacao",
    "Historico real do PNCP com comparacao por familias equivalentes, atas e homologacoes",
    "Relatorio executivo para decisao comercial, proposta e revisao administrativa"
  ],
  pricingFootnote:
    "Os planos podem ser ajustados conforme volume de análises, CNPJs e usuários. Recursos avançados podem depender da disponibilidade do módulo contratado. Análises adicionais podem ser contratadas conforme volume."
} as const;

const legacyPricingFootnotePattern =
  /\b(?:Basico|Básico|Intermediario|Intermediário|Avancado|Avançado)\b|5 revis(?:o|õ)es|IA local/i;

export function resolvePublicPricingFootnote(value: unknown) {
  const text = typeof value === "string" ? value.trim() : "";

  if (!text || legacyPricingFootnotePattern.test(text)) {
    return DEFAULT_SITE_SETTINGS.pricingFootnote;
  }

  return text;
}
