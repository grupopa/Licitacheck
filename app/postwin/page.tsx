import { requireCurrentUser } from "@/server/auth/session";
import { PostWinWorkspace } from "./postwin-workspace";

export const dynamic = "force-dynamic";

export default async function PostWinPage() {
  await requireCurrentUser();

  return <PostWinWorkspace />;
}
