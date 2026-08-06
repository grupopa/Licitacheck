import type { Metadata } from "next";

import { LegalDocumentPage, LegalList, LegalSection } from "@/components/public/legal-document-page";
import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";
import { getCurrentUser } from "@/server/auth/session";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Política de Privacidade — Extensão Sniper Comprasnet",
  description:
    "Política de privacidade da extensão Sniper Comprasnet por Licitacheck: como tratamos os dados no navegador e na comunicação com o Comprasnet.",
  alternates: { canonical: "/privacidade-extensao" },
  openGraph: {
    title: "Política de Privacidade — Extensão Sniper Comprasnet | LicitaCheck",
    description: "Como a extensão Sniper Comprasnet trata dados no navegador."
  }
};

export default async function ExtensionPrivacyPage() {
  const currentUser = await getCurrentUser().catch(() => null);

  return (
    <>
      <SiteHeader isAuthenticated={Boolean(currentUser)} />
      <LegalDocumentPage
        description="Esta política explica como a extensão Sniper Comprasnet (para Google Chrome e navegadores compatíveis) trata dados no navegador do usuário durante o uso em disputas do pregão eletrônico do Comprasnet."
        eyebrow="LGPD e privacidade"
        isAuthenticated={Boolean(currentUser)}
        title="Política de Privacidade — Extensão Sniper Comprasnet"
        version="1.0"
      >
        <LegalSection title="1. Responsável">
          <p>
            O controlador responsável pelo tratamento dos dados é a{" "}
            <strong>ALTATERRA ENGENHARIA &amp; TECNOLOGIA</strong>, CNPJ 66.437.101/0001-32,
            operadora da plataforma LicitaCheck. Esta política aplica-se exclusivamente à
            extensão de navegador &quot;Sniper Comprasnet por Licitacheck&quot;.
          </p>
        </LegalSection>

        <LegalSection title="2. Dados coletados e processados">
          <p>
            A extensão opera localmente no navegador do usuário. Os dados abaixo são
            processados para permitir o funcionamento:
          </p>
          <LegalList
            items={[
              "Token de sessão hCaptcha: capturado automaticamente da página do Comprasnet na aba ativa para autenticar requisições que exigem captcha (listar participações e histórico de lances). Permanece apenas na memória do navegador enquanto a aba está aberta.",
              "Dados de disputa (itens em disputa, melhor lance, contagem): lidos diretamente da API pública do Comprasnet para exibição no painel lateral. Não são armazenados pela extensão além da sessão.",
              "Configurações do usuário (offset de disparo, tentativas, teto, toggles): armazenadas localmente via chrome.storage.local no dispositivo do usuário. Não são enviadas a servidores terceiros.",
              "Chave de API do Licitacheck: inserida voluntariamente pelo usuário, armazenada localmente via chrome.storage.local e enviada apenas à API do Licitacheck para validar a licença e baixar presets de estratégia.",
              "Relatório pós-disputa (resultado, lances enviados, duração): enviado à API do Licitacheck apenas se o usuário tiver chave ativa e a disputa encerrar. Conta apenas com o número de controle PNCP — sem dados pessoais do usuário.",
              "Heartbeat (chave, compraIdSerpro, armed): enviado à API do Licitacheck apenas para confirmar que a licença está ativa. Não contém dados pessoais."
            ]}
          />
        </LegalSection>

        <LegalSection title="3. Onde os dados são processados">
          <p>
            Toda a comunicação da extensão acontece entre o navegador do usuário e:
          </p>
          <LegalList
            items={[
              "Comprasnet (cnetmobile.estaleiro.serpro.gov.br) — para ler itens em disputa, enviar lances e obter a hora oficial. Mesma origem da aba aberta pelo usuário.",
              "Licitacheck (URL configurável pelo usuário, padrão https://app.licitacheck.com.br) — para validar a licença (API key), baixar o preset de estratégia e enviar o relatório pós-disputa."
            ]}
          />
          <p>
            A extensão não envia dados a nenhum outro servidor, serviço de analytics,
            rede publicitária ou terceiro. Não há rastreamento de uso, telemetria embutida
            ou coleta de comportamento de navegação.
          </p>
        </LegalSection>

        <LegalSection title="4. Armazenamento local">
          <p>
            As configurações e a chave de API ficam armazenadas apenas no navegador do
            usuário (chrome.storage.local). Elas não são sincronizadas com a nuvem do
            Google nem enviadas para o Licitacheck exceto o necessário para validar a
            licença. O usuário pode limpar os dados a qualquer momento removendo a extensão
            ou limpando os dados de navegação.
          </p>
        </LegalSection>

        <LegalSection title="5. Permissões solicitadas">
          <LegalList
            items={[
              "storage — Salvar configurações e a chave de API localmente.",
              "sidePanel — Abrir o painel lateral com a interface.",
              "webRequest — Capturar o token hCaptcha da sessão ativa para autenticar requisições.",
              "tabs — Detectar quando a aba atual está em uma disputa do Comprasnet.",
              "notifications — Alertar o usuário quando o sniper dispara ou vence um item.",
              "scripting — Injetar o script de captura de token na página do Comprasnet.",
              "alarms — Agendar sync de relógio e polling de itens.",
              "host_permissions (https://*/*, http://*/*) — Necessário para requisitar o Comprasnet e a API Licitacheck (URL configurável pelo usuário)."
            ]}
          />
        </LegalSection>

        <LegalSection title="6. Compartilhamento com terceiros">
          <p>
            A extensão não compartilha dados com terceiros. Não vendemos, alugamos nem
            cedemos dados coletados pela extensão. A única comunicação externa é a
            necessária para o funcionamento (Comprasnet e Licitacheck, como descrito na
            seção 3).
          </p>
        </LegalSection>

        <LegalSection title="7. Direitos do titular">
          <p>
            Você pode, a qualquer momento: (i) remover a extensão do navegador, (ii) limpar
            os dados locais armazenados por ela, (iii) revogar a chave de API do Licitacheck
            na plataforma. Para exercer outros direitos previstos na LGPD (acesso,
            correção, exclusão), entre em contato pelo e-mail dsnp@altaterra.com.br.
          </p>
        </LegalSection>

        <LegalSection title="8. Menores de idade">
          <p>
            A extensão destina-se ao uso por adultos que participam de licitações públicas.
            Não é direcionada a menores de 18 anos e não coleta conscientemente dados de
            menores.
          </p>
        </LegalSection>

        <LegalSection title="9. Alterações da política">
          <p>
            Esta política pode ser atualizada periodicamente. A versão vigente estará
            sempre disponível nesta página com a data de versão indicada.
          </p>
        </LegalSection>

        <LegalSection title="10. Contato">
          <p>
            Em caso de dúvidas sobre esta política, entre em contato pelo e-mail
            dsnp@altaterra.com.br.
          </p>
        </LegalSection>
      </LegalDocumentPage>
      <SiteFooter />
    </>
  );
}