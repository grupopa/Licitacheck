import type { Metadata } from "next";

import { LegalDocumentPage, LegalList, LegalSection } from "@/components/public/legal-document-page";
import { ManagedHtmlContent } from "@/components/public/managed-html-content";
import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";
import { publicContactEmail } from "@/lib/public-contact";
import { SITE_DESCRIPTION } from "@/lib/site-metadata";
import { getPublishedManagedPageHtml } from "@/server/admin/managed-page-service";
import { getCurrentUser } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Termos de Uso",
  description:
    "Termos de Uso do LicitaCheck para acesso e uso da plataforma de busca, análise e organização de licitações.",
  alternates: {
    canonical: "/termos-de-uso"
  },
  openGraph: {
    title: "Termos de Uso | LicitaCheck",
    description: SITE_DESCRIPTION,
    url: "/termos-de-uso"
  },
  twitter: {
    title: "Termos de Uso | LicitaCheck",
    description: SITE_DESCRIPTION
  }
};

export default async function TermsOfUsePage() {
  const currentUser = await getCurrentUser().catch(() => null);
  const managedPageHtml = await getPublishedManagedPageHtml("terms").catch(() => null);

  if (managedPageHtml) {
    return (
      <div className="min-h-screen bg-background">
        <SiteHeader isAuthenticated={Boolean(currentUser)} />
        <main className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-8">
          <ManagedHtmlContent html={managedPageHtml} />
        </main>
        <SiteFooter />
      </div>
    );
  }

  return (
    <LegalDocumentPage
      description="Estes termos regulam o acesso e uso do LicitaCheck por empresas, usuários autorizados e administradores de conta."
      eyebrow="Condições de uso"
      isAuthenticated={Boolean(currentUser)}
      title="Termos de Uso"
      version={serverEnv.LGPD_TERMS_VERSION}
    >
      <LegalSection title="1. Descrição do serviço">
        <p>
          O LicitaCheck é uma plataforma SaaS B2G que apoia empresas na busca, análise,
          organização e acompanhamento de licitações públicas. O serviço pode incluir radar de
          oportunidades, análise de editais, documentos de habilitação, sínteses executivas, propostas,
          alertas, integrações e recursos administrativos.
        </p>
      </LegalSection>

      <LegalSection title="2. Cadastro e acesso">
        <p>
          O usuário deve fornecer informações verdadeiras, manter suas credenciais protegidas e
          usar a conta apenas por pessoas autorizadas. A empresa contratante é responsável pelas
          ações realizadas em sua conta e por manter dados cadastrais atualizados.
        </p>
      </LegalSection>

      <LegalSection title="3. Uso adequado da plataforma">
        <p>Ao utilizar o LicitaCheck, o usuário concorda em:</p>
        <LegalList
          items={[
            "Usar a plataforma somente para finalidades lícitas e relacionadas à gestão de licitações.",
            "Não tentar acessar contas, dados, APIs, sistemas ou áreas administrativas sem autorização.",
            "Não enviar arquivos maliciosos, conteúdos ilícitos ou informações que violem direitos de terceiros.",
            "Não praticar engenharia reversa, scraping abusivo, sobrecarga deliberada ou tentativa de burlar controles de segurança."
          ]}
        />
      </LegalSection>

      <LegalSection title="4. Responsabilidade sobre documentos e decisões">
        <p>
          O usuário é responsável pelos editais, documentos, dados empresariais e demais materiais
          enviados à plataforma. Também é responsável pela decisão final de participar, desistir,
          apresentar proposta, impugnar, recorrer ou executar qualquer ato relacionado a uma
          licitação.
        </p>
      </LegalSection>

      <LegalSection title="5. Limitação de responsabilidade">
        <p>
          O LicitaCheck auxilia na análise e organização de informações, mas não substitui
          conferência jurídica, contábil, fiscal, técnica ou operacional especializada. Resultados,
          resumos, alertas e análises devem ser revisados pelo usuário antes de qualquer decisão
          ou envio a órgãos públicos, portais de compras ou terceiros.
        </p>
      </LegalSection>

      <LegalSection title="6. Planos, assinaturas e cancelamento">
        <p>
          Planos, limites de uso, valores, ciclos de cobrança, testes, upgrades, downgrades e
          cancelamentos seguem as condições comerciais vigentes no momento da contratação ou
          renovação. O acesso a recursos pagos pode depender de confirmação de pagamento e
          regularidade da assinatura.
        </p>
      </LegalSection>

      <LegalSection title="7. Propriedade intelectual">
        <p>
          A plataforma, marca, interface, fluxos, código, modelos, bases estruturadas e materiais do
          LicitaCheck são protegidos por direitos de propriedade intelectual. O usuário mantém seus
          direitos sobre documentos e dados enviados, concedendo ao LicitaCheck autorização para
          processá-los na medida necessária à prestação do serviço.
        </p>
      </LegalSection>

      <LegalSection title="8. Disponibilidade e manutenção">
        <p>
          Empregamos esforços razoáveis para manter a plataforma disponível e segura. Ainda assim,
          podem ocorrer indisponibilidades por manutenção, atualizações, incidentes, limitações de
          provedores externos, instabilidades de internet ou eventos fora do controle razoável do
          LicitaCheck.
        </p>
      </LegalSection>

      <LegalSection title="9. Suspensão e uso indevido">
        <p>
          O acesso poderá ser suspenso ou limitado em caso de inadimplência, risco à segurança,
          violação destes termos, uso abusivo, fraude, tentativa de acesso indevido ou exigência
          legal/regulatória.
        </p>
      </LegalSection>

      <LegalSection title="10. Legislação aplicável e foro">
        <p>
          Estes termos são regidos pela legislação brasileira. Fica eleito o foro competente no
          Brasil, observadas normas aplicáveis de competência e proteção legal obrigatória.
        </p>
        <p>
          Dúvidas sobre estes termos podem ser enviadas para{" "}
          <a className="font-semibold text-blue-600 dark:text-blue-400" href={`mailto:${publicContactEmail}`}>
            {publicContactEmail}
          </a>
          .
        </p>
      </LegalSection>
    </LegalDocumentPage>
  );
}
