import type { Metadata } from "next";

import { LegalDocumentPage, LegalSection, LegalList } from "@/components/public/legal-document-page";
import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";
import { publicContactEmail } from "@/lib/public-contact";
import { SITE_DESCRIPTION } from "@/lib/site-metadata";
import { getCurrentUser } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Política de Cookies",
  description:
    "Política de Cookies do LicitaCheck: quais cookies usamos, por que usamos e como você pode controlar suas preferências.",
  alternates: {
    canonical: "/politica-de-cookies"
  },
  openGraph: {
    title: "Política de Cookies | LicitaCheck",
    description: SITE_DESCRIPTION,
    url: "/politica-de-cookies"
  },
  twitter: {
    title: "Política de Cookies | LicitaCheck",
    description: SITE_DESCRIPTION
  }
};

export default async function CookiePolicyPage() {
  const currentUser = await getCurrentUser().catch(() => null);

  return (
    <LegalDocumentPage
      description="Esta política explica quais cookies e tecnologias similares o LicitaCheck utiliza, para que servem e como você pode gerenciar suas preferências."
      eyebrow="Privacidade e cookies"
      isAuthenticated={Boolean(currentUser)}
      title="Política de Cookies"
      version={serverEnv.LGPD_PRIVACY_POLICY_VERSION}
    >
      <LegalSection title="1. O que são cookies">
        <p>
          Cookies são pequenos arquivos de texto gravados no seu dispositivo pelo navegador quando
          você acessa um site. Eles permitem que o site reconheça seu dispositivo em visitas
          subsequentes, preserve preferências, mantenha sessões autenticadas e colete informações
          de uso para melhoria do serviço.
        </p>
        <p>
          Além de cookies no sentido estrito, utilizamos tecnologias similares como
          <strong> localStorage</strong> e <strong>sessionStorage</strong>, que funcionam de
          forma análoga, armazenando dados localmente no seu navegador sem envio automático ao
          servidor.
        </p>
      </LegalSection>

      <LegalSection title="2. Categorias de cookies que utilizamos">
        <p>
          Classificamos os cookies em quatro categorias, conforme sua finalidade e necessidade de
          consentimento:
        </p>

        <h3 className="mt-4 font-semibold text-foreground">2.1 Cookies essenciais</h3>
        <p>
          São indispensáveis para o funcionamento da plataforma. Não podem ser desativados porque
          sem eles o serviço simplesmente não funciona. Não exigem seu consentimento, pois a base
          legal é a execução do contrato (art. 7º, V, LGPD).
        </p>
        <div className="mt-3 overflow-x-auto rounded-lg border border-border">
          <table className="min-w-full text-sm">
            <thead className="bg-background">
              <tr>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Nome / Chave</th>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Finalidade</th>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Duração</th>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Tipo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <td className="px-4 py-2 font-mono text-xs text-muted-foreground">lck_session</td>
                <td className="px-4 py-2 text-muted-foreground">Autenticação e manutenção de sessão do usuário</td>
                <td className="px-4 py-2 text-muted-foreground">30 dias</td>
                <td className="px-4 py-2 text-muted-foreground">HTTP (HttpOnly, Secure, SameSite=Strict)</td>
              </tr>
              <tr>
                <td className="px-4 py-2 font-mono text-xs text-muted-foreground">licitacheck_oauth_state</td>
                <td className="px-4 py-2 text-muted-foreground">Proteção CSRF no fluxo OAuth (Google, Microsoft, Apple)</td>
                <td className="px-4 py-2 text-muted-foreground">Sessão</td>
                <td className="px-4 py-2 text-muted-foreground">HTTP (HttpOnly, Secure)</td>
              </tr>
              <tr>
                <td className="px-4 py-2 font-mono text-xs text-muted-foreground">licitacheck_oauth_code_verifier</td>
                <td className="px-4 py-2 text-muted-foreground">Verificação PKCE no fluxo OAuth</td>
                <td className="px-4 py-2 text-muted-foreground">Sessão</td>
                <td className="px-4 py-2 text-muted-foreground">HTTP (HttpOnly, Secure)</td>
              </tr>
              <tr>
                <td className="px-4 py-2 font-mono text-xs text-muted-foreground">licitacheck_oauth_provider</td>
                <td className="px-4 py-2 text-muted-foreground">Identifica o provedor OAuth selecionado</td>
                <td className="px-4 py-2 text-muted-foreground">Sessão</td>
                <td className="px-4 py-2 text-muted-foreground">HTTP (HttpOnly, Secure)</td>
              </tr>
              <tr>
                <td className="px-4 py-2 font-mono text-xs text-muted-foreground">licitacheck:cookie-consent:v2</td>
                <td className="px-4 py-2 text-muted-foreground">Armazena suas preferências de cookies para não exibir o banner repetidamente</td>
                <td className="px-4 py-2 text-muted-foreground">Indefinido (localStorage)</td>
                <td className="px-4 py-2 text-muted-foreground">localStorage</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h3 className="mt-6 font-semibold text-foreground">2.2 Cookies funcionais</h3>
        <p>
          Permitem salvar preferências do usuário entre sessões, como tema visual, configuração de
          sidebar e estado de painéis. Não são estritamente necessários, mas melhoram conforto e
          produtividade. Utilizados apenas com seu consentimento.
        </p>
        <div className="mt-3 overflow-x-auto rounded-lg border border-border">
          <table className="min-w-full text-sm">
            <thead className="bg-background">
              <tr>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Chave (localStorage)</th>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Finalidade</th>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Duração</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <td className="px-4 py-2 font-mono text-xs text-muted-foreground">lck:workspace-theme</td>
                <td className="px-4 py-2 text-muted-foreground">Tema visual do workspace (claro/escuro)</td>
                <td className="px-4 py-2 text-muted-foreground">Persistente</td>
              </tr>
              <tr>
                <td className="px-4 py-2 font-mono text-xs text-muted-foreground">lck:workspace-sidebar</td>
                <td className="px-4 py-2 text-muted-foreground">Estado da barra lateral (aberta/recolhida)</td>
                <td className="px-4 py-2 text-muted-foreground">Persistente</td>
              </tr>
              <tr>
                <td className="px-4 py-2 font-mono text-xs text-muted-foreground">lck:admin-theme</td>
                <td className="px-4 py-2 text-muted-foreground">Tema visual do painel administrativo</td>
                <td className="px-4 py-2 text-muted-foreground">Persistente</td>
              </tr>
              <tr>
                <td className="px-4 py-2 font-mono text-xs text-muted-foreground">lck:radar-prefs</td>
                <td className="px-4 py-2 text-muted-foreground">Preferências de filtros do radar de oportunidades</td>
                <td className="px-4 py-2 text-muted-foreground">Persistente</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h3 className="mt-6 font-semibold text-foreground">2.3 Cookies de desempenho e análise</h3>
        <p>
          Coletamos dados de uso da plataforma através do PostHog para entender como os usuários
          interagem com o sistema e melhorar a experiência. O PostHog é configurado para capturar
          apenas dados de uso (páginas acessadas, ações executadas), sem rastreamento
          identificado de usuários anônimos. Utilizados apenas com seu consentimento.
        </p>
        <div className="mt-3 overflow-x-auto rounded-lg border border-border">
          <table className="min-w-full text-sm">
            <thead className="bg-background">
              <tr>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Ferramenta</th>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Dados coletados</th>
                <th className="px-4 py-2 text-left font-semibold text-foreground">País de processamento</th>
                <th className="px-4 py-2 text-left font-semibold text-foreground">Política do terceiro</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <td className="px-4 py-2 text-muted-foreground">PostHog</td>
                <td className="px-4 py-2 text-muted-foreground">Páginas visitadas, interações, tempo de sessão (sem dados pessoais identificáveis para usuários anônimos)</td>
                <td className="px-4 py-2 text-muted-foreground">EUA / EU (configurável)</td>
                <td className="px-4 py-2 text-muted-foreground">
                  <a
                    href="https://posthog.com/privacy"
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-blue-600 underline"
                  >
                    posthog.com/privacy
                  </a>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <h3 className="mt-6 font-semibold text-foreground">2.4 Cookies de marketing e comunicação</h3>
        <p>
          Atualmente <strong>não utilizamos</strong> cookies de publicidade, remarketing, Meta
          Pixel, Google Ads ou rastreamento entre sites para fins de marketing. Se isso mudar no
          futuro, esta política será atualizada antes de qualquer implementação, e seu consentimento
          será solicitado novamente.
        </p>
      </LegalSection>

      <LegalSection title="3. Como gerenciar suas preferências">
        <p>Você tem controle total sobre cookies não essenciais:</p>
        <LegalList
          items={[
            "Ao acessar a plataforma pela primeira vez, um banner de consentimento é exibido com as opções: Aceitar todos, Rejeitar não essenciais e Configurar preferências.",
            'Você pode personalizar cada categoria individualmente clicando em "Configurar preferências".',
            'Para rever ou alterar sua escolha a qualquer momento, clique no ícone de cookies (ⓘ) no canto inferior esquerdo da tela.',
            "Também é possível limpar os dados de consentimento diretamente no seu navegador apagando o localStorage do domínio licitacheck.com.br.",
            "A revogação do consentimento não afeta o tratamento de dados realizado com base em outras bases legais (como execução de contrato)."
          ]}
        />
      </LegalSection>

      <LegalSection title="4. Controles no navegador">
        <p>
          Você também pode gerenciar ou bloquear cookies diretamente pelas configurações do seu
          navegador. Note que bloquear cookies essenciais pode impedir o funcionamento da
          plataforma. Consulte as instruções do seu navegador:
        </p>
        <LegalList
          items={[
            "Google Chrome: Configurações → Privacidade e segurança → Cookies e outros dados do site.",
            "Mozilla Firefox: Configurações → Privacidade e segurança → Cookies e dados do site.",
            "Safari: Preferências → Privacidade → Cookies e dados do site.",
            "Microsoft Edge: Configurações → Permissões do site → Cookies e dados do site."
          ]}
        />
      </LegalSection>

      <LegalSection title="5. Transferência internacional de dados">
        <p>
          O PostHog (categoria analytics) pode processar dados fora do Brasil, incluindo os EUA
          ou União Europeia, conforme a instância contratada. O LicitaCheck verifica que os
          fornecedores adotem salvaguardas adequadas (como cláusulas contratuais padrão ou
          certificações equivalentes) para proteger dados pessoais transferidos
          internacionalmente, em conformidade com o art. 33 da LGPD.
        </p>
        <p>
          Cookies e dados essenciais são processados em infraestrutura hospedada no Brasil ou
          com garantias contratuais equivalentes.
        </p>
      </LegalSection>

      <LegalSection title="6. Retenção dos dados de preferência">
        <p>
          Sua escolha de consentimento de cookies fica armazenada localmente no seu dispositivo
          (localStorage) enquanto você não a limpar. Não armazenamos a preferência de cookies em
          nossos servidores para usuários não autenticados. Para usuários autenticados, as
          preferências de consentimento ficam registradas em nosso banco de dados conforme descrito
          na Política de Privacidade, com registro de auditoria de cada mudança.
        </p>
      </LegalSection>

      <LegalSection title="7. Atualizações desta política">
        <p>
          Esta Política de Cookies pode ser atualizada para refletir mudanças nas tecnologias
          utilizadas, exigências legais ou novas funcionalidades. A versão vigente é sempre indicada
          no rodapé deste documento. Mudanças relevantes serão comunicadas no banner de cookies ou
          por e-mail para usuários cadastrados.
        </p>
      </LegalSection>

      <LegalSection title="8. Contato">
        <p>
          Para dúvidas sobre esta Política de Cookies ou sobre o tratamento de dados pessoais,
          entre em contato com nosso Responsável pelo Tratamento de Dados:
        </p>
        <p>
          E-mail:{" "}
          <a className="font-semibold text-blue-600" href={`mailto:${publicContactEmail}`}>
            {publicContactEmail}
          </a>
          .
        </p>
        <p>
          Você também pode exercer seus direitos de titular pelo Centro de Privacidade disponível
          na sua conta em <strong>Configurações → Privacidade</strong>.
        </p>
      </LegalSection>
    </LegalDocumentPage>
  );
}
