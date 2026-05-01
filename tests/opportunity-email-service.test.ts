import { describe, expect, it } from "vitest";

import { opportunityEmailInternals } from "@/server/services/radar/radar-opportunity-email-service";

describe("opportunity email service", () => {
  it("uses one dedup key across delivery modes for the same edital version", () => {
    const first = opportunityEmailInternals.buildDedupKey({
      userId: "user-1",
      mode: "immediate",
      windowKey: "2026-04-21T08",
      opportunityId: "12345678000195-1-000001/2026",
      contentHash: "hash-a"
    });
    const digest = opportunityEmailInternals.buildDedupKey({
      userId: "user-1",
      mode: "weekly",
      windowKey: "2026-04-20",
      opportunityId: "12345678000195-1-000001/2026",
      contentHash: "hash-a"
    });

    expect(digest).toBe(first);
  });

  it("allows resend only when the meaningful edital hash changes", () => {
    const first = opportunityEmailInternals.buildDedupKey({
      userId: "user-1",
      mode: "weekly",
      windowKey: "2026-04-20",
      opportunityId: "12345678000195-1-000001/2026",
      contentHash: "hash-a"
    });
    const same = opportunityEmailInternals.buildDedupKey({
      userId: "user-1",
      mode: "weekly",
      windowKey: "2026-04-20",
      opportunityId: "12345678000195-1-000001/2026",
      contentHash: "hash-a"
    });
    const updated = opportunityEmailInternals.buildDedupKey({
      userId: "user-1",
      mode: "weekly",
      windowKey: "2026-04-20",
      opportunityId: "12345678000195-1-000001/2026",
      contentHash: "hash-b"
    });

    expect(same).toBe(first);
    expect(updated).not.toBe(first);
  });

  it("builds timezone-safe Sao Paulo daily and weekly windows", () => {
    const daily = opportunityEmailInternals.buildWindow(
      "daily",
      new Date("2026-04-21T11:30:00.000Z")
    );
    const weekly = opportunityEmailInternals.buildWindow(
      "weekly",
      new Date("2026-04-21T11:30:00.000Z")
    );

    expect(daily.key).toBe("2026-04-21");
    expect(daily.startsAt.toISOString()).toBe("2026-04-20T11:00:00.000Z");
    expect(daily.endsAt.toISOString()).toBe("2026-04-21T11:00:00.000Z");
    expect(weekly.key).toBe("2026-04-20");
    expect(weekly.startsAt.toISOString()).toBe("2026-04-13T11:00:00.000Z");
    expect(weekly.endsAt.toISOString()).toBe("2026-04-20T11:00:00.000Z");
  });

  it("hashes equivalent content deterministically", () => {
    const left = opportunityEmailInternals.buildContentHash({
      b: "second",
      a: {
        d: 4,
        c: 3
      }
    });
    const right = opportunityEmailInternals.buildContentHash({
      a: {
        c: 3,
        d: 4
      },
      b: "second"
    });

    expect(right).toBe(left);
  });

  it("builds the compact daily digest format with fallback labels", () => {
    const email = opportunityEmailInternals.buildDailyDigestEmail({
      recipientName: "Cliente Teste",
      userId: "user-1",
      windowKey: "2026-04-21",
      items: [
        {
          opportunityId: "opp-1",
          editalId: "001/2026",
          title: "Edital 001/2026",
          agency: "Prefeitura Municipal de Teste",
          location: "Sao Paulo/SP",
          modality: "Pregão Eletrônico",
          deadline: null,
          estimatedValue: null,
          summary: "Aquisição de computadores para unidades administrativas.",
          score: 0.88,
          urgency: "HIGH",
          reason: "Alta aderência ao perfil cadastrado.",
          attentionPoints: ["Prazo curto para envio de proposta.", "Validar especificações técnicas."],
          decisionAction: "PRIORIZAR",
          officialUrl: "https://pncp.gov.br/app/editais",
          processUrl: null,
          radarUrl: "https://app.exemplo/radar/detalhe?controle=opp-1",
          contentHash: "hash-1",
          significantUpdatedAt: null,
          sourceUpdatedAt: null
        }
      ]
    });

    expect(email.subject).toContain("LicitaCheck | Resumo diario de oportunidades");
    expect(email.text).toContain("LicitaCheck | Resumo diario de oportunidades");
    expect(email.text).toContain("- Total analisados: 1");
    expect(email.text).toContain("Valor estimado: Não informado");
    expect(email.text).toContain("Prazo: Ver edital");
    expect(email.text).toContain("Recomendacao: Priorizar");
    expect(email.html).toContain("Prefeitura Municipal de Teste");
    expect(email.html).toContain("preferencias de recebimento");
  });

  it("keeps a small operational fallback selection for manual digest dispatch", () => {
    const rows = opportunityEmailInternals.selectFallbackDispatchRows({
      allowFallbackSelection: true,
      maxItems: 15,
      scoredRows: [
        {
          entry: {
            candidate: {
              dataEncerramentoProposta: new Date("2026-04-26T12:00:00.000Z")
            },
            profileFitReasons: ["Servico alinhado ao perfil"]
          } as never,
          decision: {
            confidence: 0.41
          } as never
        },
        {
          entry: {
            candidate: {
              dataEncerramentoProposta: new Date("2026-04-25T12:00:00.000Z")
            },
            profileFitReasons: []
          } as never,
          decision: {
            confidence: 0.18
          } as never
        },
        {
          entry: {
            candidate: {
              dataEncerramentoProposta: new Date("2026-04-24T12:00:00.000Z")
            },
            profileFitReasons: ["Termo salvo pelo cliente"]
          } as never,
          decision: {
            confidence: 0.27
          } as never
        }
      ]
    });

    expect(rows).toHaveLength(2);
    expect(rows[0]?.decision.confidence).toBe(0.41);
    expect(rows[1]?.decision.confidence).toBe(0.27);
  });

  it("does not use fallback selection when manual fallback is disabled", () => {
    const rows = opportunityEmailInternals.selectFallbackDispatchRows({
      allowFallbackSelection: false,
      maxItems: 15,
      scoredRows: [
        {
          entry: {
            candidate: {
              dataEncerramentoProposta: new Date("2026-04-26T12:00:00.000Z")
            },
            profileFitReasons: ["Servico alinhado ao perfil"]
          } as never,
          decision: {
            confidence: 0.41
          } as never
        }
      ]
    });

    expect(rows).toHaveLength(0);
  });
});
