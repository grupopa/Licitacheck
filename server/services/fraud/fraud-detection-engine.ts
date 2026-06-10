import type {
  FraudCheckInput,
  FraudCheckResult,
  FraudFactor,
  CompanySnapshot,
  BidHistory,
  CartelDetection,
  ShellCompanyDetection,
  FraudSeverity,
} from "./types";

function normalizeAddress(addr?: string): string {
  if (!addr) return "";
  return addr
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cnpjRoot(cnpj: string): string {
  const digits = cnpj.replace(/\D/g, "");
  return digits.slice(0, 8);
}

function sameCnpjRoot(a: string, b: string): boolean {
  return cnpjRoot(a) === cnpjRoot(b) && cnpjRoot(a).length === 8;
}

function yearsSince(dateStr: string): number {
  const d = new Date(dateStr);
  const now = new Date();
  return (now.getTime() - d.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
}

function severityFromScore(score: number): FraudSeverity {
  if (score >= 80) return "critical";
  if (score >= 60) return "high";
  if (score >= 40) return "medium";
  return "low";
}

function avg(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function detectSharedAddress(
  target: CompanySnapshot,
  others: CompanySnapshot[]
): FraudFactor | null {
  const targetAddr = normalizeAddress(target.address);
  if (!targetAddr) return null;

  const matches = others.filter(
    (o) => normalizeAddress(o.address) === targetAddr && o.cnpj !== target.cnpj
  );
  if (matches.length === 0) return null;

  return {
    type: "shared_address",
    severity: matches.length >= 3 ? "critical" : "high",
    description: `${matches.length} empresa(s) compartilham o mesmo endereço`,
    evidence: [
      `Endereço: ${target.address}`,
      ...matches.map((m) => `${m.companyName} (${m.cnpj})`),
    ],
    confidence: Math.min(0.95, 0.6 + matches.length * 0.1),
  };
}

export function detectSharedPhone(
  target: CompanySnapshot,
  others: CompanySnapshot[]
): FraudFactor | null {
  if (!target.phone) return null;
  const normalized = target.phone.replace(/\D/g, "");
  if (normalized.length < 8) return null;

  const matches = others.filter(
    (o) =>
      o.phone?.replace(/\D/g, "") === normalized && o.cnpj !== target.cnpj
  );
  if (matches.length === 0) return null;

  return {
    type: "shared_phone",
    severity: "high",
    description: `${matches.length} empresa(s) compartilham o mesmo telefone`,
    evidence: [
      `Telefone: ${target.phone}`,
      ...matches.map((m) => `${m.companyName} (${m.cnpj})`),
    ],
    confidence: 0.85,
  };
}

export function detectSharedEmail(
  target: CompanySnapshot,
  others: CompanySnapshot[]
): FraudFactor | null {
  if (!target.email) return null;
  const norm = target.email.toLowerCase().trim();
  const matches = others.filter(
    (o) => o.email?.toLowerCase().trim() === norm && o.cnpj !== target.cnpj
  );
  if (matches.length === 0) return null;

  return {
    type: "shared_email",
    severity: "critical",
    description: `${matches.length} empresa(s) compartilham o mesmo e-mail`,
    evidence: [
      `E-mail: ${target.email}`,
      ...matches.map((m) => `${m.companyName} (${m.cnpj})`),
    ],
    confidence: 0.9,
  };
}

export function detectSameLegalRepresentative(
  target: CompanySnapshot,
  others: CompanySnapshot[]
): FraudFactor | null {
  if (!target.legalRepresentative) return null;
  const norm = target.legalRepresentative.toLowerCase().trim();
  if (norm.length < 3) return null;

  const matches = others.filter(
    (o) =>
      o.legalRepresentative?.toLowerCase().trim() === norm &&
      o.cnpj !== target.cnpj
  );
  if (matches.length === 0) return null;

  return {
    type: "same_legal_rep",
    severity: "critical",
    description: `${matches.length} empresa(s) têm o mesmo representante legal`,
    evidence: [
      `Representante: ${target.legalRepresentative}`,
      ...matches.map((m) => `${m.companyName} (${m.cnpj})`),
    ],
    confidence: 0.92,
  };
}

export function detectConsecutiveWins(
  targetCnpj: string,
  history: BidHistory[]
): FraudFactor | null {
  const wins = history.filter((h) => h.winnerCnpj === targetCnpj);
  if (wins.length < 3) return null;

  const sorted = [...wins].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  let maxStreak = 1;
  let currentStreak = 1;
  for (let i = 1; i < sorted.length; i++) {
    const diff =
      (new Date(sorted[i].date).getTime() -
        new Date(sorted[i - 1].date).getTime()) /
      (24 * 60 * 60 * 1000);
    if (diff < 180) {
      currentStreak++;
      maxStreak = Math.max(maxStreak, currentStreak);
    } else {
      currentStreak = 1;
    }
  }

  if (maxStreak < 3) return null;

  const agencies = new Set(wins.map((w) => w.agencyCnpj));
  const sameAgencyWins = wins.filter(
    (w) => agencies.size === 1 || wins.filter((x) => x.agencyCnpj === w.agencyCnpj).length >= 2
  );

  return {
    type: "consecutive_wins",
    severity: maxStreak >= 5 ? "critical" : "high",
    description: `${maxStreak} vitórias consecutivas em ${sorted.length} licitações`,
    evidence: [
      `${wins.length} vitórias no total`,
      `${agencies.size} órgão(s) diferente(s)`,
      ...sorted.slice(0, 5).map(
        (w) =>
          `${w.date.split("T")[0]} - ${w.agencyName ?? w.agencyCnpj} - R$ ${w.value.toLocaleString("pt-BR")}`
      ),
    ],
    confidence: Math.min(0.95, 0.5 + maxStreak * 0.1),
  };
}

export function detectSuspiciousRotation(
  targetCnpj: string,
  history: BidHistory[]
): FraudFactor | null {
  const agencyWins: Record<string, { winner: string; date: string }[]> = {};

  for (const h of history) {
    if (!h.winnerCnpj) continue;
    if (!agencyWins[h.agencyCnpj]) agencyWins[h.agencyCnpj] = [];
    agencyWins[h.agencyCnpj].push({ winner: h.winnerCnpj, date: h.date });
  }

  const suspiciousAgencies: string[] = [];

  for (const [agency, bids] of Object.entries(agencyWins)) {
    if (bids.length < 4) continue;
    const sorted = [...bids].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );

    const winners = sorted.map((b) => b.winner);
    const uniqueWinners = new Set(winners);

    if (uniqueWinners.size < 3) continue;

    let alternations = 0;
    for (let i = 1; i < winners.length; i++) {
      if (winners[i] !== winners[i - 1]) alternations++;
    }
    const alternationRate = alternations / (winners.length - 1);

    if (alternationRate > 0.7 && uniqueWinners.size >= 3) {
      suspiciousAgencies.push(agency);
    }
  }

  if (suspiciousAgencies.length === 0) return null;

  return {
    type: "suspicious_rotation",
    severity: "high",
    description: `Possível rotação de vitórias em ${suspiciousAgencies.length} órgão(s)`,
    evidence: [
      `Órgãos com padrão de rotação: ${suspiciousAgencies.join(", ")}`,
      "Empresas diferentes alternam vitórias no mesmo órgão",
    ],
    confidence: 0.7,
  };
}

export function detectAbnormalBidCluster(
  targetCnpj: string,
  history: BidHistory[]
): FraudFactor | null {
  const targetBids = history.filter(
    (h) => h.winnerCnpj === targetCnpj || h.items?.some(() => true)
  );
  if (targetBids.length < 3) return null;

  const values = targetBids.map((b) => b.value);
  const mean = avg(values);
  const stdDev = Math.sqrt(
    avg(values.map((v) => (v - mean) ** 2))
  );

  if (stdDev === 0) return null;

  const similarValueBids = targetBids.filter(
    (b) => Math.abs(b.value - mean) < stdDev * 0.3
  );

  if (similarValueBids.length < 3) return null;

  return {
    type: "abnormal_bid_cluster",
    severity: "medium",
    description: `${similarValueBids.length} licitações com valores anormalmente similares`,
    evidence: [
      `Média: R$ ${mean.toLocaleString("pt-BR")}`,
      `Desvio padrão: R$ ${stdDev.toLocaleString("pt-BR")}`,
      `${similarValueBids.length} licitações dentro de 30% da média`,
    ],
    confidence: 0.6,
  };
}

export function detectShellCompany(
  company: CompanySnapshot,
  relatedCompanies: CompanySnapshot[]
): ShellCompanyDetection {
  const factors: FraudFactor[] = [];
  const signals: string[] = [];

  if (
    company.registrationDate &&
    yearsSince(company.registrationDate) < 1
  ) {
    factors.push({
      type: "recent_registration",
      severity: "medium",
      description: `Empresa registrada há menos de 1 ano (${company.registrationDate.split("T")[0]})`,
      evidence: [`Data de registro: ${company.registrationDate}`],
      confidence: 0.5,
    });
    signals.push("registro_recente");
  }

  if (company.capitalSocial && company.capitalSocial < 10000) {
    factors.push({
      type: "shell_company_signal",
      severity: "medium",
      description: `Capital social muito baixo (R$ ${company.capitalSocial.toLocaleString("pt-BR")})`,
      evidence: [`Capital social: R$ ${company.capitalSocial.toLocaleString("pt-BR")}`],
      confidence: 0.4,
    });
    signals.push("capital_baixo");
  }

  const addr = normalizeAddress(company.address);
  if (relatedCompanies.length > 0) {
    const sameAddr = relatedCompanies.filter(
      (c) => normalizeAddress(c.address) === addr && c.cnpj !== company.cnpj
    );
    if (sameAddr.length > 0) {
      factors.push({
        type: "shared_address",
        severity: "high",
        description: `Compartilha endereço com ${sameAddr.length} outra(s) empresa(s)`,
        evidence: sameAddr.map((c) => `${c.companyName} (${c.cnpj})`),
        confidence: 0.8,
      });
      signals.push("endereco_compartilhado");
    }

    const sameRep = relatedCompanies.filter(
      (c) =>
        c.legalRepresentative?.toLowerCase().trim() ===
          company.legalRepresentative?.toLowerCase().trim() &&
        c.cnpj !== company.cnpj
    );
    if (sameRep.length > 0) {
      factors.push({
        type: "same_legal_rep",
        severity: "critical",
        description: `Representante legal idêntico a ${sameRep.length} outra(s) empresa(s)`,
        evidence: [
          company.legalRepresentative ?? "",
          ...sameRep.map((c) => `${c.companyName} (${c.cnpj})`),
        ],
        confidence: 0.9,
      });
      signals.push("representante_identico");
    }
  }

  if (
    company.registrationStatus &&
    !["ATIVA", "ATIVO"].includes(company.registrationStatus.toUpperCase())
  ) {
    factors.push({
      type: "shell_company_signal",
      severity: "high",
      description: `Situação cadastral: ${company.registrationStatus}`,
      evidence: [`Status: ${company.registrationStatus}`],
      confidence: 0.7,
    });
    signals.push("status_irregular");
  }

  const confidence =
    factors.length > 0
      ? Math.min(0.95, avg(factors.map((f) => f.confidence)))
      : 0;

  return {
    detected: factors.length >= 2,
    confidence,
    factors,
    signals,
  };
}

export function detectCartel(
  input: FraudCheckInput
): CartelDetection {
  const { targetCompany, relatedCompanies = [], bidHistory = [] } = input;
  const factors: FraudFactor[] = [];
  const involved = new Set<string>([targetCompany.cnpj]);

  const sharedAddr = detectSharedAddress(targetCompany, relatedCompanies);
  if (sharedAddr) {
    factors.push(sharedAddr);
    relatedCompanies
      .filter(
        (c) =>
          normalizeAddress(c.address) ===
          normalizeAddress(targetCompany.address)
      )
      .forEach((c) => involved.add(c.cnpj));
  }

  const sharedPhone = detectSharedPhone(targetCompany, relatedCompanies);
  if (sharedPhone) factors.push(sharedPhone);

  const sharedEmail = detectSharedEmail(targetCompany, relatedCompanies);
  if (sharedEmail) factors.push(sharedEmail);

  const sharedRep = detectSameLegalRepresentative(
    targetCompany,
    relatedCompanies
  );
  if (sharedRep) {
    factors.push(sharedRep);
    relatedCompanies
      .filter(
        (c) =>
          c.legalRepresentative?.toLowerCase().trim() ===
          targetCompany.legalRepresentative?.toLowerCase().trim()
      )
      .forEach((c) => involved.add(c.cnpj));
  }

  const consecutive = detectConsecutiveWins(
    targetCompany.cnpj,
    bidHistory
  );
  if (consecutive) factors.push(consecutive);

  const rotation = detectSuspiciousRotation(
    targetCompany.cnpj,
    bidHistory
  );
  if (rotation) factors.push(rotation);

  const abnormalCluster = detectAbnormalBidCluster(
    targetCompany.cnpj,
    bidHistory
  );
  if (abnormalCluster) factors.push(abnormalCluster);

  const confidence =
    factors.length > 0
      ? Math.min(0.98, avg(factors.map((f) => f.confidence)))
      : 0;

  let pattern: string | undefined;
  if (factors.length >= 3) {
    pattern = "cartel_completo";
  } else if (
    factors.some((f) => f.type === "shared_address") &&
    factors.some((f) => f.type === "suspicious_rotation")
  ) {
    pattern = "mesma_empresa_fachada";
  } else if (factors.some((f) => f.type === "consecutive_wins")) {
    pattern = "dominio_mercado";
  }

  return {
    detected: factors.length >= 2 && confidence >= 0.5,
    confidence,
    factors,
    involvedCompanies: Array.from(involved),
    pattern,
  };
}

export function checkSanctions(
  findings: FraudCheckInput["publicSourceFindings"]
): FraudFactor | null {
  if (!findings || findings.length === 0) return null;

  const restricted = findings.filter(
    (f) =>
      f.status === "RESTRICTED" ||
      f.status === "ALERT" ||
      f.summary.toLowerCase().includes("ceis") ||
      f.summary.toLowerCase().includes("cnep") ||
      f.summary.toLowerCase().includes("tcu")
  );

  if (restricted.length === 0) return null;

  return {
    type: "sanctioned_entity",
    severity: "critical",
    description: `${restricted.length} fonte(s) pública(s) sinalizam restrição/sanção`,
    evidence: restricted.map(
      (f) => `[${f.source}] ${f.status}: ${f.summary}`
    ),
    confidence: 0.9,
  };
}

export function detectFraud(input: FraudCheckInput): FraudCheckResult {
  const allFactors: FraudFactor[] = [];

  const cartel = detectCartel(input);

  const shellCompany = detectShellCompany(
    input.targetCompany,
    input.relatedCompanies ?? []
  );

  allFactors.push(...cartel.factors);
  allFactors.push(...shellCompany.factors);

  const sanctionFactor = checkSanctions(input.publicSourceFindings);
  if (sanctionFactor) allFactors.push(sanctionFactor);

  const scores = allFactors.map((f) => {
    const base =
      f.severity === "critical"
        ? 90
        : f.severity === "high"
          ? 70
          : f.severity === "medium"
            ? 45
            : 20;
    return base * f.confidence;
  });

  const overallRiskScore = Math.min(
    100,
    scores.length > 0 ? Math.round(avg(scores) * (1 + scores.length * 0.05)) : 0
  );

  const overallSeverity = severityFromScore(overallRiskScore);

  const recommendations: string[] = [];
  if (cartel.detected) {
    recommendations.push(
      "Investigar padrão de licitações: possível cartel ou empresa fachada"
    );
  }
  if (shellCompany.detected) {
    recommendations.push(
      "Verificar existência física e operacional da empresa"
    );
  }
  if (sanctionFactor) {
    recommendations.push(
      "Verificar restrições em fontes públicas (CEIS, CNEP, TCU)"
    );
  }
  if (overallRiskScore >= 70) {
    recommendations.push(
      "Recomendar due diligence aprofundada antes de participar"
    );
  }
  if (overallRiskScore < 30) {
    recommendations.push("Nenhum sinal significativo de fraude detectado");
  }

  return {
    overallRiskScore,
    overallSeverity,
    cartel,
    shellCompany,
    factors: allFactors,
    recommendations,
  };
}
