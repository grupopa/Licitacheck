import {
  buildUnifiedEvent,
  criticalKeywordList,
  normalizeMonitoringText,
  type MonitoringUserContext
} from "@/src/modules/monitoring-v2/models/unified-event.model";
import type { ParsedImapMessage } from "@/src/modules/monitoring-v2/email/imap-client";

const portalPatterns: Array<{ portal: string; test: (text: string) => boolean }> = [
  { portal: "compras.gov", test: (text) => text.includes("compras.gov") || text.includes("gov.br/compras") },
  { portal: "pncp", test: (text) => text.includes("pncp") },
  { portal: "bll", test: (text) => text.includes("bll") || text.includes("bolsa de licitacoes") },
  { portal: "bnc", test: (text) => text.includes("bnc") || text.includes("bolsa nacional") },
  { portal: "bbm", test: (text) => text.includes("bbm") || text.includes("licitacoes-e") }
];

export function parseEmailsToUnifiedEvents(input: {
  messages: ParsedImapMessage[];
  user: MonitoringUserContext;
}) {
  const keywords = [...criticalKeywordList, ...input.user.matchKeywords.map((value) => value.toLowerCase())];

  return input.messages
    .map((message) => {
      const combinedText = `${message.subject} ${message.bodyText}`.trim();
      const normalized = normalizeMonitoringText(combinedText);
      const portal = detectPortal(normalized);
      const matchedKeyword = keywords.find((keyword) => normalized.includes(keyword));
      const detectedBy = matchedKeyword
        ? input.user.matchKeywords.map((value) => value.toLowerCase()).includes(matchedKeyword)
          ? "keyword"
          : "unknown"
        : "unknown";

      return buildUnifiedEvent({
        source: "email",
        portal,
        eventType: "email",
        message: combinedText,
        detectedCompany: Boolean(matchedKeyword),
        detectedBy,
        timestamp: message.date,
        rawData: message
      });
    })
    .filter((event) => event.message.length > 0);
}

function detectPortal(normalizedText: string) {
  for (const pattern of portalPatterns) {
    if (pattern.test(normalizedText)) {
      return pattern.portal;
    }
  }

  return "email";
}
