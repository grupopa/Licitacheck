import "dotenv/config";

import { PrismaClient, type PlanKey, type UserRole } from "@prisma/client";

import { DEFAULT_USER_ID } from "../lib/constants";
import { normalizeCnpj } from "../lib/cnpj";
import { toPrismaJsonValue } from "../lib/prisma-json";
import { hashPassword } from "../server/auth/password";
import { ensureBasePlansAndSettings } from "../server/billing/plan-service";
import { providerRecords, seedAnalyses } from "../server/data/mock-data";

const prisma = new PrismaClient();
const isProductionSeed = process.env.NODE_ENV === "production";

function getSeedPassword(envName: string, fallback: string) {
  const value = process.env[envName]?.trim();
  return value && value.length >= 16 ? value : fallback;
}

async function createSeedUser(input: {
  id?: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  planKey: PlanKey;
}) {
  const passwordHash = await hashPassword(input.password);
  const user = await prisma.user.create({
    data: {
      id: input.id,
      name: input.name,
      email: input.email,
      passwordHash,
      role: input.role,
      emailVerifiedAt: new Date()
    }
  });

  const plan = await prisma.plan.findUniqueOrThrow({
    where: {
      key: input.planKey
    }
  });

  const currentPeriodStart = new Date();
  const currentPeriodEnd = new Date(currentPeriodStart);
  const isFreeTrial = input.planKey === "FREE_TRIAL";
  currentPeriodEnd.setDate(currentPeriodEnd.getDate() + (isFreeTrial ? 7 : 30));

  await prisma.userSubscription.create({
    data: {
      userId: user.id,
      planId: plan.id,
      status: isFreeTrial ? "TRIALING" : "ACTIVE",
      currentPeriodStart,
      currentPeriodEnd
    }
  });

  return user;
}

async function main() {
  if (isProductionSeed && process.env.ALLOW_PRODUCTION_SEED !== "true") {
    throw new Error(
      "Refusing to run seed in production without ALLOW_PRODUCTION_SEED=true."
    );
  }

  const adminPassword = getSeedPassword(
    "SEED_ADMIN_PASSWORD",
    "Adm1n#LicitaCheck2026!"
  );
  const demoPassword = getSeedPassword(
    "SEED_DEMO_PASSWORD",
    "Demo#LicitaCheck2026!"
  );
  const customerPassword = getSeedPassword(
    "SEED_CUSTOMER_PASSWORD",
    "Cliente#LicitaCheck2026!"
  );

  await prisma.billingWebhookEvent.deleteMany();
  await prisma.billingCheckoutSession.deleteMany();
  await prisma.userSession.deleteMany();
  await prisma.emailVerificationToken.deleteMany();
  await prisma.radarPreference.deleteMany();
  await prisma.radarSearchCache.deleteMany();
  await prisma.requirementMatch.deleteMany();
  await prisma.generatedReport.deleteMany();
  await prisma.extractedRequirement.deleteMany();
  await prisma.uploadedDocument.deleteMany();
  await prisma.publicSourceCheck.deleteMany();
  await prisma.companyCheck.deleteMany();
  await prisma.analysis.deleteMany();
  await prisma.userSubscription.deleteMany();
  await prisma.siteSetting.deleteMany();
  await prisma.plan.deleteMany();
  await prisma.user.deleteMany();

  await ensureBasePlansAndSettings();

  const adminUser = await createSeedUser({
    name: "Administrador LicitaCheck",
    email: "admin@licitacheck.local",
    password: adminPassword,
    role: "ADMIN",
    planKey: "ENTERPRISE"
  });

  const demoUser = await createSeedUser({
    id: DEFAULT_USER_ID,
    name: "Equipe LicitaCheck",
    email: "demo@licitacheck.local",
    password: demoPassword,
    role: "CUSTOMER",
    planKey: "PRO"
  });

  const operationsUser = await createSeedUser({
    name: "OperaÃ§Ãµes Grupo PA",
    email: "cliente@licitacheck.local",
    password: customerPassword,
    role: "CUSTOMER",
    planKey: "FREE_TRIAL"
  });

  const owners = [demoUser.id, demoUser.id, operationsUser.id];

  for (const [index, analysisSeed] of seedAnalyses.entries()) {
    const analysisOwnerId = owners[index] ?? demoUser.id;
    const analysis = await prisma.analysis.create({
      data: {
        userId: analysisOwnerId,
        caseName: analysisSeed.caseName,
        agency: analysisSeed.agency,
        editalNumber: analysisSeed.editalNumber,
        sessionDate: new Date(analysisSeed.sessionDate),
        competitorCnpj: normalizeCnpj(analysisSeed.competitorCnpj),
        notes: analysisSeed.notes,
        status: analysisSeed.status,
        overallRisk: analysisSeed.overallRisk
      }
    });

    const normalizedCnpj = analysisSeed.competitorCnpj.replace(/\D/g, "");
    const providerRecord = providerRecords[normalizedCnpj];

    if (!providerRecord) {
      throw new Error(`Provider mock not found for CNPJ: ${analysisSeed.competitorCnpj}`);
    }

    const companyCheck = await prisma.companyCheck.create({
      data: {
        analysisId: analysis.id,
        cnpj: providerRecord.cnpj,
        companyName: providerRecord.companyName,
        tradeName: providerRecord.tradeName,
        legalNature: providerRecord.legalNature,
        primaryActivity: providerRecord.primaryActivity,
        registrationStatus: providerRecord.registrationStatus,
        address: providerRecord.address,
        riskSummary: providerRecord.riskSummary,
        redFlags: toPrismaJsonValue(providerRecord.redFlags),
        companyData: toPrismaJsonValue(providerRecord),
        checkedAt: new Date()
      }
    });

    await prisma.publicSourceCheck.createMany({
      data: providerRecord.publicSourceChecks.map((check) => ({
        analysisId: analysis.id,
        companyCheckId: companyCheck.id,
        source: check.source,
        status: check.status,
        summary: check.summary,
        findings: toPrismaJsonValue(check.findings),
        details: toPrismaJsonValue(check.details),
        checkedAt: new Date()
      }))
    });

    const requirementMap = new Map<string, string>();

    for (const requirement of analysisSeed.requirements) {
      const createdRequirement = await prisma.extractedRequirement.create({
        data: {
          analysisId: analysis.id,
          category: requirement.category,
          title: requirement.title,
          description: requirement.description,
          sourceSection: requirement.sourceSection,
          sourceExcerpt: requirement.sourceExcerpt,
          confidence: requirement.confidence,
          manualEdited: requirement.manualEdited ?? false,
          status: requirement.status ?? "REVIEWED"
        }
      });

      requirementMap.set(requirement.title, createdRequirement.id);
    }

    const documentMap = new Map<string, string>();

    for (const document of analysisSeed.documents) {
      const createdDocument = await prisma.uploadedDocument.create({
        data: {
          analysisId: analysis.id,
          originalName: document.originalName,
          storagePath: document.storagePath,
          mimeType: document.mimeType,
          bucket: document.bucket,
          category: document.category,
          extractionStatus: document.extractionStatus,
          classificationConfidence: document.classificationConfidence,
          extractedText: document.extractedText,
          parsedIssueDate: document.parsedIssueDate
            ? new Date(document.parsedIssueDate)
            : null,
          parsedExpiryDate: document.parsedExpiryDate
            ? new Date(document.parsedExpiryDate)
            : null,
          unreadable: document.unreadable ?? false,
          fileSizeBytes: document.fileSizeBytes,
          notes: document.notes
        }
      });

      documentMap.set(document.originalName, createdDocument.id);
    }

    for (const match of analysisSeed.matches) {
      const requirementId = requirementMap.get(match.requirementTitle);

      if (!requirementId) {
        throw new Error(`Requirement not found for match: ${match.requirementTitle}`);
      }

      await prisma.requirementMatch.create({
        data: {
          analysisId: analysis.id,
          requirementId,
          status: match.status,
          matchedDocumentIds: toPrismaJsonValue(
            match.matchedDocumentNames
              .map((documentName) => documentMap.get(documentName))
              .filter((documentId): documentId is string => Boolean(documentId))
          ),
          explanation: match.explanation,
          confidenceScore: match.confidenceScore,
          warnings: toPrismaJsonValue(match.warnings),
          lastEvaluatedAt: new Date()
        }
      });
    }

    await prisma.generatedReport.create({
      data: {
        analysisId: analysis.id,
        title: `RelatÃ³rio - ${analysisSeed.caseName}`,
        status: "READY",
        summary: analysisSeed.reportSummary,
        storagePath: `/analyses/${analysis.id}/report`,
        contentSnapshot: toPrismaJsonValue({
          generatedFromSeed: true,
          overallRisk: analysisSeed.overallRisk,
          ownerEmail:
            analysisOwnerId === demoUser.id ? demoUser.email : operationsUser.email
        }),
        generatedAt: new Date()
      }
    });
  }

  console.log("Seed concluÃ­do.");
  console.log("Admin:", adminUser.email, "(password from SEED_ADMIN_PASSWORD or secure default)");
  console.log("Demo:", demoUser.email, "(password from SEED_DEMO_PASSWORD or secure default)");
  console.log(
    "Cliente:",
    operationsUser.email,
    "(password from SEED_CUSTOMER_PASSWORD or secure default)"
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

