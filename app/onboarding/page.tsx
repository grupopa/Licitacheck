import { BRAZIL_STATES } from "@/lib/brazil-geo";
import { RadarTimeToValueWizard } from "@/components/radar/radar-time-to-value-wizard";
import {
  WorkspacePage,
  WorkspaceHeader,
  SectionCard
} from "@/components/workspace/ops-components";
import { requireCurrentUser } from "@/server/auth/session";
import { getInternalContent } from "@/server/admin/internal-content-service";
import { prisma } from "@/server/infra/database/db";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const user = await requireCurrentUser();
  const internalContent = await getInternalContent();
  const onboardingCopy = internalContent.onboarding;
  const [businessProfile, radarPreference] = await Promise.all([
    prisma.userBusinessProfile.findUnique({
      where: {
        userId: user.id
      },
      select: {
        cnpj: true,
        companyName: true,
        tradeName: true,
        primaryCnaeCode: true,
        primaryCnaeDescription: true,
        secondaryCnaeDescriptions: true,
        keywordHints: true
      }
    }),
    prisma.radarPreference.findUnique({
      where: {
        userId: user.id
      },
      select: {
        keywords: true,
        ufs: true,
        modalities: true,
        city: true,
        daysBack: true
      }
    })
  ]);

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow={onboardingCopy.eyebrow}
        title={onboardingCopy.title}
        description={onboardingCopy.advancedDescription}
      />

      {onboardingCopy.showActivation ? (
        <SectionCard
          title={onboardingCopy.activationAdvancedTitle}
          subtitle={onboardingCopy.activationAdvancedSubtitle}
        >
          <RadarTimeToValueWizard
            states={BRAZIL_STATES}
            initialBusinessProfile={
              businessProfile
                ? {
                    cnpj: businessProfile.cnpj,
                    companyName: businessProfile.companyName,
                    tradeName: businessProfile.tradeName,
                    primaryCnaeCode: businessProfile.primaryCnaeCode,
                    primaryCnaeDescription: businessProfile.primaryCnaeDescription,
                    secondaryCnaeDescriptions: businessProfile.secondaryCnaeDescriptions,
                    keywordHints: businessProfile.keywordHints
                  }
                : null
            }
            initialPreferences={
              radarPreference
                ? {
                    keywords: radarPreference.keywords ?? "",
                    ufs: radarPreference.ufs,
                    modalities: radarPreference.modalities,
                    city: radarPreference.city ?? "",
                    daysBack: radarPreference.daysBack
                  }
                : null
            }
          />
        </SectionCard>
      ) : null}
    </WorkspacePage>
  );
}