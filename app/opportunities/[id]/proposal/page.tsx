import { notFound } from "next/navigation";

import { ProposalBuilder } from "@/components/proposals/proposal-builder";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { requireCurrentUser } from "@/server/auth/session";
import { getProposalWorkspace } from "@/server/services/proposal-service";

export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export default async function OpportunityProposalPage({ params }: Params) {
  const { id } = await params;
  const user = await requireCurrentUser();
  const workspace = await getProposalWorkspace(user.id, id).catch((error) => {
    if (error && typeof error === "object" && "code" in error) {
      return null;
    }

    return undefined;
  });

  if (workspace === undefined) {
    return <DatabaseUnavailableState />;
  }

  if (!workspace) {
    notFound();
  }

  return (
    <ProposalBuilder
      initialData={JSON.parse(JSON.stringify(workspace))}
      opportunityId={id}
    />
  );
}
