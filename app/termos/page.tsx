import { ManagedHtmlContent } from "@/components/public/managed-html-content";
import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";
import { getPublishedManagedPageHtml } from "@/server/admin/managed-page-service";
import { getCurrentUser } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";

// Revalidate every 5 minutes — content changes infrequently via admin panel.
export const revalidate = 300;

export default async function TermsPage() {
  const currentUser = await getCurrentUser().catch(() => null);
  const managedPageHtml = await getPublishedManagedPageHtml("terms").catch(() => null);

  if (managedPageHtml) {
    return (
      <div className="min-h-screen">
        <SiteHeader isAuthenticated={Boolean(currentUser)} />
        <main className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-8">
          <ManagedHtmlContent html={managedPageHtml} />
        </main>
        <SiteFooter />
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">Juridico</p>
        <h1 className="mt-2 text-3xl font-semibold text-[#0B0F1A]">Termos de uso</h1>
        <p className="mt-2 text-sm text-[#475467]">Versao {serverEnv.LGPD_TERMS_VERSION}</p>

        <div className="mt-6 space-y-5 text-sm leading-7 text-[#334155]">
          <p>
            O LicitaCheck e uma plataforma SaaS para apoio a leitura e priorizacao de licitacoes
            publicas. O uso da conta pressupoe o cumprimento destes termos.
          </p>
          <p>
            O usuario e responsavel pela veracidade dos dados enviados e pela decisao final de
            participar ou nao de uma disputa. A plataforma oferece suporte informacional e nao
            substitui analise juridica especializada.
          </p>
          <p>
            O acesso pode ser suspenso em caso de uso abusivo, tentativa de fraude ou violacao de
            seguranca. A contratacao e cancelamento de planos seguem as regras comerciais vigentes
            na pagina de precos.
          </p>
          <p>
            Em caso de duvida sobre estes termos, utilize os canais oficiais de suporte exibidos na
            conta.
          </p>
        </div>
      </div>
    </main>
  );
}
