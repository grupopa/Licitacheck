import { describe, expect, it } from "vitest";

import { opportunityEmailInternals } from "@/server/services/radar/radar-opportunity-email-service";

describe("opportunity email service", () => {
  it("keeps separate dedup keys for each delivery cadence", () => {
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

    expect(digest).not.toBe(first);
  });

  it("allows resend when the digest window or meaningful edital hash changes", () => {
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
    const nextWindow = opportunityEmailInternals.buildDedupKey({
      userId: "user-1",
      mode: "weekly",
      windowKey: "2026-04-27",
      opportunityId: "12345678000195-1-000001/2026",
      contentHash: "hash-a"
    });

    expect(same).toBe(first);
    expect(updated).not.toBe(first);
    expect(nextWindow).not.toBe(first);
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
    expect(daily.startsAt.toISOString()).toBe("2026-04-21T03:00:00.000Z");
    expect(daily.endsAt.toISOString()).toBe("2026-04-22T03:00:00.000Z");
    expect(weekly.key).toBe("2026-04-20");
    expect(weekly.startsAt.toISOString()).toBe("2026-04-20T03:00:00.000Z");
    expect(weekly.endsAt.toISOString()).toBe("2026-04-25T03:00:00.000Z");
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

  it("builds the compact daily reminder format with fallback labels", () => {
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

    expect(email.subject).toContain("LicitaCheck | Lembrete de hoje");
    expect(email.text).toContain("LicitaCheck | Lembrete de oportunidades de hoje");
    expect(email.text).toContain("- Total analisados: 1");
    expect(email.text).toContain("Valor estimado: Não informado");
    expect(email.text).toContain("Data-chave: Ver edital");
    expect(email.text).toContain("Recomendacao: Priorizar");
    expect(email.html).toContain("Prefeitura Municipal de Teste");
    expect(email.html).toContain("antes que o dia operacional comece");
  });

  it("builds the weekly agenda grouped by business day", () => {
    const baseItem = {
      editalId: "001/2026",
      title: "Edital 001/2026",
      location: "Sao Paulo/SP",
      modality: "Pregão Eletrônico",
      estimatedValue: null,
      summary: "Aquisição de computadores para unidades administrativas.",
      score: 0.88,
      urgency: "HIGH" as const,
      reason: "Alta aderência ao perfil cadastrado.",
      attentionPoints: ["Prazo curto para envio de proposta."],
      decisionAction: "PRIORIZAR" as const,
      officialUrl: "https://pncp.gov.br/app/editais",
      processUrl: null,
      radarUrl: "https://app.exemplo/radar/detalhe?controle=opp-1",
      contentHash: "hash-1",
      significantUpdatedAt: null,
      sourceUpdatedAt: null
    };
    const email = opportunityEmailInternals.buildWeeklyDigestEmail({
      recipientName: "Cliente Teste",
      userId: "user-test-1",
      windowKey: "2026-04-20",
      items: [
        {
          ...baseItem,
          opportunityId: "opp-1",
          agency: "Prefeitura Municipal de Teste",
          deadline: "2026-04-20T13:00:00.000Z"
        },
        {
          ...baseItem,
          opportunityId: "opp-2",
          agency: "Secretaria Estadual de Teste",
          deadline: "2026-04-21T13:00:00.000Z"
        }
      ]
    });

    expect(email.subject).toContain("LicitaCheck | Oportunidades da semana");
    expect(email.text).toContain("Segunda-feira");
    expect(email.text).toContain("Terca-feira");
    expect(email.text).toContain("pauta comercial");
    expect(email.html).toContain("Oportunidades da semana");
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
