import { redirect } from "next/navigation";
import { AdminMfaForm } from "@/components/auth/admin-mfa-form";
import { LicitacheckLogo } from "@/components/public/brand-logo";
import { prisma } from "@/server/infra/database/db";

export const metadata = {
  title: "Verificação de Segurança - LicitaCheck",
};

export default async function AdminMfaPage({
  searchParams
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;

  if (!token) {
    redirect("/admin-login");
  }

  // Double check if token is still valid visually for the user
  const dbToken = await prisma.adminMfaToken.findUnique({
    where: { id: token }
  });

  if (!dbToken || dbToken.expiresAt < new Date()) {
    redirect("/admin-login?error=Seu%20código%20expirou%20ou%20é%20inválido");
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4 bg-muted">
      <div className="w-full max-w-md space-y-8 rounded-xl border bg-background p-6 shadow-sm sm:p-10">
        <div className="flex flex-col items-center justify-center space-y-4 text-center">
          <LicitacheckLogo className="h-8" />
          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight">Verificação de Segurança</h1>
            <p className="text-sm text-muted-foreground">
              Para proteger o painel administrativo, enviamos um código de 6 dígitos para o seu e-mail.
            </p>
          </div>
        </div>
        
        <AdminMfaForm tokenId={token} />
      </div>
    </main>
  );
}
