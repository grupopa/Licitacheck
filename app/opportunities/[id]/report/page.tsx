import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export default async function OpportunityReportRedirectPage({ params }: Params) {
  const { id } = await params;
  redirect(`/opportunities/${id}?scrollToReport=true`);
}
