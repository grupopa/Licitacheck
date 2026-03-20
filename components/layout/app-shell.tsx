import { AppShellClient } from "@/components/layout/app-shell-client";
import { getCurrentUser } from "@/server/auth/session";

export async function AppShell({ children }: { children: React.ReactNode }) {
  const currentUser = await getCurrentUser().catch(() => null);

  return (
    <AppShellClient
      user={
        currentUser
          ? {
              name: currentUser.name,
              planName: currentUser.subscription.plan.name,
              planKey: currentUser.subscription.plan.key,
              isAdmin: currentUser.role === "ADMIN"
            }
          : null
      }
    >
      {children}
    </AppShellClient>
  );
}
