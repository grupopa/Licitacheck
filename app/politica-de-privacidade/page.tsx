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
  title: "Política de Privacidade",
  description:
    "Política de Privacidade do LicitaCheck, com informações sobre tratamento de dados pessoais, cookies, segurança e direitos dos titulares.",
  alternates: {
    canonical: "/politica-de-privacidade"
  },
  openGraph: {
    title: "Política de Privacidade | LicitaCheck",
    description: SITE_DESCRIPTION,
    url: "/politica-de-privacidade"
  },
  twitter: {
    title: "Política de Privacidade | LicitaCheck",
    description: SITE_DESCRIPTION
  }
};

export default async function PrivacyPolicyPage() {
  const currentUser = await getCurrentUser().catch(() => null);
  const managedPageHtml = await getPublishedManagedPageHtml("privacy").catch(() => null);

  if (managedPageHtml) {
    return (
      <div className="min-h-screen bg-[#F7F4EE]">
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
      description="Esta política explica como o LicitaCheck trata dados pessoais na prestação de serviços de busca, análise e organização de licitações."
      eyebrow="LGPD e privacidade"
      isAuthenticated={Boolean(currentUser)}
      title="Política de Privacidade"
      version={serverEnv.LGPD_PRIVACY_POLICY_VERSION}
    >
      <LegalSection title="1. Quem é o LicitaCheck">
        <p>
          O LicitaCheck é uma plataforma SaaS B2G voltada à busca, análise, organização e
          acompanhamento de oportunidades de licitação. A plataforma auxilia empresas na triagem
          de editais, exigências de habilitação, riscos operacionais, relatórios e propostas.
        </p>
      </LegalSection>

      <LegalSection title="2. Dados pessoais coletados">
        <p>Podemos coletar e tratar os seguintes dados, conforme o uso da plataforma:</p>
        <LegalList
          items={[
            "Dados de cadastro, como nome, e-mail, empresa, telefone e CNPJ quando informado.",
            "Dados de autenticação, sessão, preferências da conta e registros de segurança.",
            "Dados de uso da plataforma, como páginas acessadas, ações executadas, datas, logs técnicos e interações com funcionalidades.",
            "Dados de editais, análises, relatórios, propostas, documentos e arquivos enviados pelo usuário.",
            "Dados necessários para suporte, atendimento comercial, cobrança e comunicações transacionais."
          ]}
        />
      </LegalSection>

      <LegalSection title="3. Finalidades do tratamento">
        <p>Os dados são tratados para:</p>
        <LegalList
          items={[
            "Criar, autenticar e proteger contas de usuários.",
            "Prestar os serviços contratados, incluindo análise de editais, relatórios, radar de oportunidades e organização de Minhas Licitações.",
            "Processar documentos enviados, extrair informações e apresentar resultados operacionais ao usuário.",
            "Enviar comunicações necessárias sobre conta, segurança, suporte, cobrança, alertas e uso da plataforma.",
            "Cumprir obrigações legais, regulatórias, contratuais e de auditoria.",
            "Melhorar a estabilidade, segurança, desempenho e usabilidade da plataforma."
          ]}
        />
      </LegalSection>

      <LegalSection title="4. Bases legais da LGPD">
        <p>
          O tratamento pode se apoiar, conforme o caso, em execução de contrato, procedimentos
          preliminares relacionados a contrato, cumprimento de obrigação legal ou regulatória,
          exercício regular de direitos, legítimo interesse e consentimento para finalidades
          opcionais, como preferências de comunicação ou recursos de melhoria quando aplicáveis.
        </p>
      </LegalSection>

      <LegalSection title="5. Cookies e tecnologias semelhantes">
        <p>
          Utilizamos cookies essenciais para autenticação, segurança, preservação de sessão e
          funcionamento da plataforma. Cookies não essenciais, de melhoria ou analytics, quando
          adotados, serão usados apenas conforme a escolha registrada pelo usuário no banner de
          consentimento.
        </p>
      </LegalSection>

      <LegalSection title="6. Compartilhamento com provedores necessários">
        <p>
          Podemos compartilhar dados com provedores que viabilizam a operação do serviço, sempre
          na medida necessária e com controles adequados. Isso inclui hospedagem, banco de dados,
          armazenamento, processamento de documentos, e-mail transacional, meios de pagamento,
          monitoramento técnico, analytics se existir e serviços de suporte.
        </p>
        <p>
          Quando o envio de e-mails ocorrer por Brevo, SMTP ou provedor equivalente, os dados
          mínimos necessários para entrega da mensagem poderão ser tratados por esses operadores.
        </p>
      </LegalSection>

      <LegalSection title="7. Segurança da informação">
        <p>
          Adotamos medidas técnicas e organizacionais para proteger os dados contra acesso não
          autorizado, perda, uso indevido, alteração indevida e indisponibilidade. Essas medidas
          incluem controles de acesso, registros de auditoria, proteção de sessão, validações de
          origem em APIs sensíveis e práticas de segurança compatíveis com a natureza do serviço.
        </p>
      </LegalSection>

      <LegalSection title="8. Direitos dos titulares">
        <p>
          Nos termos da LGPD, o titular pode solicitar confirmação de tratamento, acesso, correção,
          anonimização, bloqueio, eliminação, portabilidade, informações sobre compartilhamento,
          revisão de decisões quando aplicável e revogação de consentimento. Solicitações podem
          ser feitas pelo canal de contato abaixo.
        </p>
      </LegalSection>

      <LegalSection title="9. Encarregado pelo tratamento de dados">
        <p>
          Encarregado/DPO temporário: Responsável pelo Tratamento de Dados — LicitaCheck.
        </p>
        <p>
          E-mail de contato:{" "}
          <a className="font-semibold text-[#1D4ED8]" href={`mailto:${publicContactEmail}`}>
            {publicContactEmail}
          </a>
          .
        </p>
      </LegalSection>
    </LegalDocumentPage>
  );
}
