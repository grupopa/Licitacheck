import { requireCurrentUser } from "@/server/auth/session";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { PostWinWorkspace } from "./postwin-workspace";

export const dynamic = "force-dynamic";

export default async function PostWinPage() {
  await requireCurrentUser();

  return (
    <>
      <Breadcrumb
        items={[
          { label: "Operação", href: "/postwin" },
          { label: "Pós-licitação" }
        ]}
        className="mb-3"
      />
      <PostWinWorkspace />
    </>
  );
}
