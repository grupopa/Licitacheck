export const terminalRadarOpportunityStatusTokens = [
  "encerrad",
  "finalizad",
  "homologad",
  "cancelad",
  "revogad",
  "anulad",
  "suspend",
  "fracassad",
  "desert"
];

export function isTerminalRadarOpportunityStatus(input: {
  queryTextNormalized?: string | null;
  situacaoNormalized?: string | null;
}) {
  const searchable = `${input.queryTextNormalized ?? ""} ${input.situacaoNormalized ?? ""}`;
  return terminalRadarOpportunityStatusTokens.some((token) => searchable.includes(token));
}
